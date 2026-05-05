package engine

import (
	"context"
	"fmt"
	"strings"
	"sync"
	"time"

	classifierpkg "github.com/NlCK01/prometheus-xp/internal/agent/classifier"
	exploitpkg "github.com/NlCK01/prometheus-xp/internal/agent/exploit"
	reconpkg "github.com/NlCK01/prometheus-xp/internal/agent/recon"
	reportpkg "github.com/NlCK01/prometheus-xp/internal/agent/report"
	"github.com/NlCK01/prometheus-xp/internal/llm"
	"github.com/NlCK01/prometheus-xp/internal/pipeline"
	"github.com/NlCK01/prometheus-xp/internal/scope"
	"github.com/NlCK01/prometheus-xp/internal/swarm"
	"github.com/NlCK01/prometheus-xp/internal/swarm/agents"
	"github.com/NlCK01/prometheus-xp/internal/swarm/blackboard"
	"github.com/NlCK01/prometheus-xp/internal/swarm/tuning"
	"github.com/NlCK01/prometheus-xp/internal/tools"
	"github.com/google/uuid"
)

// RunSwarm executes a campaign using the stigmergic swarm (blackboard +
// scheduler) rather than the sequential 5-phase runner.
//
// It is intentionally API-compatible with Run so the CLI can flip between
// them via --swarm. The swarm path terminates via two conditions:
//
//   - the campaign context is cancelled (SIGINT, deadline, etc.), OR
//   - the per-campaign time budget elapses, after which the runner writes
//     CAMPAIGN_COMPLETE and waits for the report agent to finish.
//
// Budget is currently time-based: DefaultSwarmTimeBudget below. A future
// revision will watch for blackboard quiescence instead.
func (r *Runner) RunSwarm(ctx context.Context, cc CampaignConfig, onEvent EventCallback) error {
	start := time.Now()
	campaignID := cc.CampaignID
	if campaignID == uuid.Nil {
		campaignID = uuid.New()
	}
	var activityMu sync.Mutex
	lastActivity := time.Now()
	markActivity := func() {
		activityMu.Lock()
		lastActivity = time.Now()
		activityMu.Unlock()
	}
	timeSinceActivity := func() time.Duration {
		activityMu.Lock()
		defer activityMu.Unlock()
		return time.Since(lastActivity)
	}

	scopeSlices := cc.Scope
	if cc.ScopeIncludeResolvedHostIPs {
		var err error
		scopeSlices, err = MergeResolvedHostIPsIntoScope(cc.Target, cc.Scope)
		if err != nil {
			return err
		}
	}
	scopeDef, err := buildScope(scopeSlices)
	if err != nil {
		return fmt.Errorf("invalid scope: %w", err)
	}

	campaign := pipeline.Campaign{
		ID:        campaignID,
		Name:      fmt.Sprintf("swarm-%s-%s", SanitizeCampaignFileSlug(cc.Target), time.Now().Format("20060102-150405")),
		Target:    cc.Target,
		Objective: cc.Objective,
		Status:    pipeline.StatusPlanned,
		Mode:      pipeline.CampaignMode(cc.Mode),
		Scope: pipeline.ScopeDefinition{
			AllowedDomains: scopeDef.AllowedDomains,
			AllowedCIDRs:   scopeDef.AllowedCIDRs,
		},
		CreatedAt: time.Now(),
	}

	emit := func(eventType pipeline.EventType, agent, detail string) {
		markActivity()
		if onEvent != nil {
			onEvent(pipeline.CampaignEvent{
				ID:         uuid.New(),
				CampaignID: campaignID,
				Timestamp:  time.Now(),
				EventType:  eventType,
				AgentName:  agent,
				Detail:     detail,
			})
		}
	}
	recordLLMPrompt := func(agentName, stepKey, label string, req llm.CompletionRequest) {
		markActivity()
		if onEvent != nil {
			onEvent(pipeline.NewLLMPromptEvent(campaignID, agentName, stepKey, label, req))
		}
	}
	recordLLMResponse := func(agentName, stepKey, label string, resp *llm.CompletionResponse, callErr error) {
		markActivity()
		if onEvent != nil {
			onEvent(pipeline.NewLLMResponseEvent(campaignID, agentName, stepKey, label, resp, callErr))
		}
	}

	// Build LLM provider (shared by all agents for now; per-agent providers
	// are a drop-in via llm.NewAgentProvider once benchmarking proves it
	// pays off for cost/latency).
	orchestratorCfg := r.cfg.Orchestrator
	if cc.Provider != "" {
		orchestratorCfg.Provider = cc.Provider
	}
	if cc.APIKey != "" {
		orchestratorCfg.APIKey = cc.APIKey
	}
	rawProvider, err := llm.NewProvider(orchestratorCfg)
	if err != nil {
		return fmt.Errorf("failed to create LLM provider: %w", err)
	}
	// Wrap the provider with a cost meter so every Complete call feeds
	// both the live-spend events and the final ROI footer.
	meter := llm.NewMeter(orchestratorCfg.Model)
	provider := meter.Wrap(rawProvider)

	emit(pipeline.EventStateChange, "engine", "Swarm campaign initialized")

	// Live cost meter: on a ticker, emit current $ spend so --follow
	// surfaces it without each agent having to self-report.
	meterCtx, meterCancel := context.WithCancel(ctx)
	defer meterCancel()
	go func() {
		t := time.NewTicker(DefaultSwarmCostEmitInterval)
		defer t.Stop()
		var prevU llm.Usage
		var prevSpent float64
		prevOK := false
		for {
			select {
			case <-meterCtx.Done():
				return
			case <-t.C:
			}
			u, spent := meter.Snapshot()
			// While the swarm is idle, spend/tokens flatline for a long stretch
			// (default budget is ~20m). Skip identical snapshots so the ticker
			// does not spam the terminal with duplicate [cost] lines.
			if prevOK && spent == prevSpent &&
				u.InputTokens == prevU.InputTokens &&
				u.OutputTokens == prevU.OutputTokens &&
				u.CacheReadInputTokens == prevU.CacheReadInputTokens &&
				u.CacheCreationInputTokens == prevU.CacheCreationInputTokens {
				continue
			}
			prevOK = true
			prevU, prevSpent = u, spent
			emit(pipeline.EventMilestone, "cost",
				fmt.Sprintf("spent $%.3f so far (%d in / %d cached / %d out)",
					spent, u.InputTokens, u.CacheReadInputTokens, u.OutputTokens))
		}
	}()

	// Always run cleanup on exit, including SIGINT/budget cancellation.
	defer func() {
		cleanupCtx, cleanupCancel := context.WithTimeout(context.Background(), 2*time.Minute)
		defer cleanupCancel()
		if rep := r.cleanup.RunCleanup(cleanupCtx, campaignID); rep != nil && rep.TotalCount > 0 {
			emit(pipeline.EventMilestone, "cleanup",
				fmt.Sprintf("Cleanup ran %d actions (%d executed, %d failed)",
					rep.TotalCount, len(rep.Executed), len(rep.Failed)))
		}
	}()

	// Build the blackboard. Memory-backed for now — Postgres variant is
	// selected in the CLI when a DB pool is available.
	board := blackboard.NewMemoryBoard(nil)

	// Build specialist agents (reusing the existing stack).
	coordinator := tools.NewCoordinator()
	reconOpts := []reconpkg.Option{
		reconpkg.WithErrorSink(func(err error) { emit(pipeline.EventError, "recon", err.Error()) }),
		reconpkg.WithLLMPromptRecorder(recordLLMPrompt),
		reconpkg.WithLLMResponseRecorder(recordLLMResponse),
	}
	classifierOpts := []classifierpkg.Option{
		classifierpkg.WithErrorSink(func(err error) { emit(pipeline.EventError, "classifier", err.Error()) }),
		classifierpkg.WithLLMPromptRecorder(recordLLMPrompt),
		classifierpkg.WithLLMResponseRecorder(recordLLMResponse),
	}
	if r.strict {
		reconOpts = append(reconOpts, reconpkg.WithStrict())
		classifierOpts = append(classifierOpts, classifierpkg.WithStrict())
	}
	reconInner := reconpkg.NewReconAgent(provider, coordinator, reconOpts...)
	classifierInner := classifierpkg.NewClassifierAgent(provider, classifierOpts...)
	exploitInner := exploitpkg.NewExploitAgent(provider,
		exploitpkg.WithLLMPromptRecorder(recordLLMPrompt),
		exploitpkg.WithLLMResponseRecorder(recordLLMResponse))
	reportInner := reportpkg.NewReportAgent(provider,
		reportpkg.WithLLMPromptRecorder(recordLLMPrompt),
		reportpkg.WithLLMResponseRecorder(recordLLMResponse))
	renderer := reportpkg.NewRenderer()

	ex := exploitpkg.NewExecutor(
		&scope.ScopeDefinition{AllowedDomains: scopeDef.AllowedDomains, AllowedCIDRs: scopeDef.AllowedCIDRs},
		r.cleanup,
		cc.DryRun,
	)
	if cc.ExploitViaShell {
		ex = ex.WithShellExec(true)
	}
	if !cc.EnforceExploitCommandScope {
		ex = ex.WithoutExploitScopeChecks()
	}
	if cc.Assist {
		ex = ex.WithConfirm(r.assist)
	}
	executor := ex

	// Pheromone tuning: config file if present, else embedded defaults.
	// --exploration-bias on the CLI applies a multiplier at lookup time.
	tuningSettings, _ := tuning.Load("config/pheromones.yaml")
	tuningSettings = tuningSettings.WithBias(tuning.Bias(cc.ExplorationBias))

	swarmAgents := []swarm.Agent{
		agents.NewReconAgent(reconInner, &scope.ScopeDefinition{
			AllowedDomains: scopeDef.AllowedDomains,
			AllowedCIDRs:   scopeDef.AllowedCIDRs,
		}, campaignID, 1, tuningSettings),
		agents.NewClassifierAgent(classifierInner, campaignID, 3),
		agents.NewConfirmationAgent(&scope.ScopeDefinition{
			AllowedDomains: scopeDef.AllowedDomains,
			AllowedCIDRs:   scopeDef.AllowedCIDRs,
		}, campaignID, 2),
		agents.NewExploitAgent(exploitInner, executor, cc.Objective, campaignID, 2, cc.DryRun, cc.AdaptiveImprovement, tuningSettings),
		agents.NewNucleiAuthorAgent(provider, campaignID, "./drafts/nuclei", 1, true, tuningSettings),
		agents.NewReportAgent(reportInner, renderer, campaign, cc.OutputDir, cc.Format, cc.PublishThreshold,
			func(paths map[string]string) {
				for k, p := range paths {
					emit(pipeline.EventToolResult, "report", fmt.Sprintf("%s report: %s", k, p))
				}
			}).WithROI(func() float64 { _, s := meter.Snapshot(); return s }, nil),
	}

	sched := swarm.NewScheduler(board, campaignID,
		swarm.WithEventSink(func(e swarm.Event) {
			switch e.Type {
			case "agent_started":
				emit(pipeline.EventToolCall, e.AgentName, fmt.Sprintf("handling %s", e.FindingID))
			case "agent_finished":
				emit(pipeline.EventToolResult, e.AgentName, fmt.Sprintf("done in %s", e.Detail))
			case "agent_error":
				emit(pipeline.EventError, e.AgentName, e.Detail)
			case "budget_exceeded":
				emit(pipeline.EventMilestone, "scheduler", "budget exceeded — winding down")
			case "campaign_complete":
				emit(pipeline.EventMilestone, "scheduler", "campaign complete signal received")
			}
		}),
	)
	for _, a := range swarmAgents {
		sched.Register(a)
	}
	agentNames := make([]string, 0, len(swarmAgents))
	for _, a := range swarmAgents {
		agentNames = append(agentNames, a.Name())
	}
	emit(pipeline.EventMilestone, "scheduler", fmt.Sprintf("registered swarm agents: %s", strings.Join(agentNames, ", ")))
	if cc.DryRun {
		emit(pipeline.EventMilestone, "exploit", "dry-run enabled: exploit chains are planned and published, commands are not executed")
	} else {
		emit(pipeline.EventMilestone, "exploit", "execution enabled: exploit steps may run after scope checks")
	}
	if cc.AdaptiveImprovement {
		emit(pipeline.EventMilestone, "exploit", "adaptive improvement enabled: failures can trigger replanning and successes can seed follow-up recon")
	} else {
		emit(pipeline.EventMilestone, "exploit", "adaptive improvement disabled: exploit results will not replan or seed follow-up recon")
	}

	// Seed the swarm. Without this nothing triggers.
	if err := agents.Seed(ctx, board, campaignID, cc.Target, cc.Objective, tuningSettings); err != nil {
		return fmt.Errorf("seed swarm: %w", err)
	}
	emit(pipeline.EventThought, "orchestrator", fmt.Sprintf("Swarm deployed against %s", cc.Target))

	// Drive the swarm. A separate goroutine writes CAMPAIGN_COMPLETE after
	// the time budget expires, so the report agent fires and the scheduler
	// exits cleanly.
	schedCtx, schedCancel := context.WithCancel(ctx)
	defer schedCancel()

	budget := DefaultSwarmTimeBudget
	go func() {
		select {
		case <-schedCtx.Done():
			return
		case <-time.After(budget):
			_ = agents.Seed
			_, _ = board.Write(schedCtx, blackboard.Finding{
				CampaignID:    campaignID,
				AgentName:     "engine",
				Type:          blackboard.TypeCampaignComplete,
				Target:        cc.Target,
				PheromoneBase: 1.0,
				HalfLifeSec:   300,
			})
		}
	}()
	go func() {
		ticker := time.NewTicker(DefaultSwarmIdleCheckInterval)
		defer ticker.Stop()
		for {
			select {
			case <-schedCtx.Done():
				return
			case <-ticker.C:
			}
			idleFor := timeSinceActivity()
			if idleFor < DefaultSwarmIdleTimeout {
				continue
			}
			emit(pipeline.EventMilestone, "scheduler",
				fmt.Sprintf("swarm idle for %s — completing partial report", idleFor.Round(time.Second)))
			_, _ = board.Write(schedCtx, blackboard.Finding{
				CampaignID:    campaignID,
				AgentName:     "scheduler",
				Type:          blackboard.TypeCampaignComplete,
				Target:        cc.Target,
				PheromoneBase: 1.0,
				HalfLifeSec:   300,
			})
			return
		}
	}()

	if err := sched.Run(schedCtx); err != nil && err != context.Canceled {
		return fmt.Errorf("swarm scheduler: %w", err)
	}

	elapsed := time.Since(start).Round(time.Second)

	// Final cost summary. The ROI verdict (bounty value vs. spend) lands
	// at the bottom of the rendered report itself — see report.WithROI.
	u, spent := meter.Snapshot()
	emit(pipeline.EventMilestone, "cost",
		fmt.Sprintf("total spent $%.3f  (input %d, cached %d, output %d)",
			spent, u.InputTokens, u.CacheReadInputTokens, u.OutputTokens))

	emit(pipeline.EventMilestone, "orchestrator",
		fmt.Sprintf("Swarm campaign complete in %s — see ./reports", elapsed))
	return nil
}

// DefaultSwarmCostEmitInterval controls how often live LLM spend is printed
// during a swarm (--follow). Not tied to billing; only UI cadence.
const DefaultSwarmCostEmitInterval = 5 * time.Second

// DefaultSwarmIdleCheckInterval controls how often a swarm run checks for
// quiescence. This keeps API/UI runs from looking hung after all agents stop
// producing work.
const DefaultSwarmIdleCheckInterval = 5 * time.Second

// DefaultSwarmIdleTimeout completes a partial swarm report after the event
// stream has been quiet for long enough that the blackboard has likely drained.
const DefaultSwarmIdleTimeout = 90 * time.Second

// DefaultSwarmTimeBudget is the default wall-clock cap for a swarm campaign.
// Can be overridden at runtime via CampaignConfig / config later.
const DefaultSwarmTimeBudget = 20 * time.Minute
