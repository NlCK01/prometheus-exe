package api

import (
	"context"
	"encoding/json"
	"fmt"
	"runtime/debug"
	"strings"
	"sync"
	"time"

	"github.com/NlCK01/prometheus-xp/internal/api/ws"
	"github.com/NlCK01/prometheus-xp/internal/config"
	"github.com/NlCK01/prometheus-xp/internal/engine"
	"github.com/NlCK01/prometheus-xp/internal/models"
	"github.com/NlCK01/prometheus-xp/internal/pipeline"
	"github.com/gofiber/contrib/websocket"
	"github.com/gofiber/fiber/v2"
	"github.com/gofiber/fiber/v2/middleware/cors"
	"github.com/gofiber/fiber/v2/middleware/logger"
	fiberrecover "github.com/gofiber/fiber/v2/middleware/recover"
	"github.com/google/uuid"
)

// Server wraps the Fiber HTTP server with campaign state.
type Server struct {
	app       *fiber.App
	port      int
	cfg       *config.Config
	runner    *engine.Runner
	campaigns sync.Map // id -> CampaignState
	hub       *ws.EventHub
}

// CampaignState holds in-memory state for a running campaign.
type CampaignState struct {
	mu sync.RWMutex

	Campaign pipeline.Campaign            `json:"campaign"`
	Events   []pipeline.CampaignEvent     `json:"events"`
	Findings []pipeline.ClassifiedFinding `json:"findings"`
	Cancel   context.CancelFunc           `json:"-"`

	RunSwarm            bool    `json:"run_swarm"`
	DryRun              bool    `json:"dry_run"`
	AdaptiveImprovement bool    `json:"adaptive_improvement"`
	ExplorationBias     string  `json:"exploration_bias"`
	PublishThreshold    float64 `json:"publish_threshold"`
	PublishUnverified   bool    `json:"publish_unverified"`
}

// CreateCampaignRequest is the request body for creating a campaign.
type CreateCampaignRequest struct {
	Target    string   `json:"target"`
	Scope     []string `json:"scope"`
	Objective string   `json:"objective"`
	Mode      string   `json:"mode"`
	DryRun    bool     `json:"dry_run"`
	// RunSwarm switches the HTTP API from the sequential runner to the stigmergic
	// blackboard scheduler used by the CLI's --swarm flag.
	RunSwarm        bool   `json:"run_swarm"`
	ExplorationBias string `json:"exploration_bias,omitempty"`
	// AdaptiveImprovement lets exploit failures trigger one adapted plan pass,
	// and lets successful exploit results seed follow-up recon. Defaults true.
	AdaptiveImprovement *bool `json:"adaptive_improvement,omitempty"`
	// PublishUnverified lowers the report gate so suspected findings are included.
	PublishUnverified bool `json:"publish_unverified,omitempty"`
	// ExploitViaShell defaults to true when omitted so LLM-written steps (redirects, pipes)
	// run under /bin/sh -c. Send false to force argv-only execution.
	ExploitViaShell *bool `json:"exploit_via_shell,omitempty"`
	// ScopeIncludeResolvedHostIPs defaults true when omitted: merge DNS A/AAAA as /32,/128 scope
	// so literal IPs in tooling output match alongside domain-only rules.
	ScopeIncludeResolvedHostIPs *bool `json:"scope_include_resolved_ips,omitempty"`
	// EnforceExploitCommandScope rejects exploit commands referencing hosts outside scope.
	// Default false — enable for bug bounty / strict contractual scope only.
	EnforceExploitCommandScope *bool `json:"enforce_exploit_command_scope,omitempty"`
}

// NewServer creates a new API server.
func NewServer(port int, cfg *config.Config) *Server {
	app := fiber.New(fiber.Config{
		AppName:      "prometheus",
		ErrorHandler: errorHandler,
	})

	app.Use(fiberrecover.New())
	app.Use(logger.New(logger.Config{
		Format: "${time} ${status} ${method} ${path} ${latency}\n",
	}))
	app.Use(cors.New(cors.Config{
		AllowOrigins: "*",
		AllowHeaders: "Origin, Content-Type, Accept, X-API-Key",
	}))

	s := &Server{
		app:    app,
		port:   port,
		cfg:    cfg,
		runner: engine.NewRunner(cfg),
		hub:    ws.NewEventHub(),
	}
	s.registerRoutes()

	return s
}

func (s *Server) Start() error {
	return s.app.Listen(fmt.Sprintf(":%d", s.port))
}

func (s *Server) Shutdown() error {
	return s.app.Shutdown()
}

func (s *Server) registerRoutes() {
	api := s.app.Group("/api/v1")

	api.Get("/health", func(c *fiber.Ctx) error {
		return c.JSON(fiber.Map{"status": "ok", "service": "prometheus"})
	})

	api.Post("/campaigns", s.createCampaign)
	api.Get("/campaigns", s.listCampaigns)
	api.Get("/campaigns/:id", s.getCampaign)
	api.Post("/campaigns/:id/start", s.startCampaign)
	api.Post("/campaigns/:id/stop", s.stopCampaign)
	api.Get("/campaigns/:id/findings", s.getCampaignFindings)
	api.Get("/campaigns/:id/events", s.getCampaignEvents)          // HTTP polling
	api.Get("/campaigns/:id/ws", websocket.New(s.handleWebSocket)) // WebSocket

	api.Get("/models", s.listModels)
	api.Get("/stats", s.getStats)
}

// --- Handlers ---

func (s *Server) createCampaign(c *fiber.Ctx) error {
	var req CreateCampaignRequest
	if err := c.BodyParser(&req); err != nil {
		return c.Status(400).JSON(fiber.Map{"error": apiError{Code: "BAD_REQUEST", Message: "Invalid request body: " + err.Error()}})
	}

	if req.Target == "" {
		return c.Status(400).JSON(fiber.Map{"error": apiError{Code: "BAD_REQUEST", Message: "target is required"}})
	}
	if len(req.Scope) == 0 {
		return c.Status(400).JSON(fiber.Map{"error": apiError{Code: "BAD_REQUEST", Message: "scope is required"}})
	}

	if req.Objective == "" {
		req.Objective = "find all vulnerabilities"
	}
	if req.Mode == "" {
		req.Mode = "manual"
	}
	if req.ExplorationBias == "" {
		req.ExplorationBias = "med"
	}

	scopeDef, err := engine.CampaignScopeFromStrings(req.Scope)
	if err != nil {
		return c.Status(400).JSON(fiber.Map{"error": apiError{Code: "BAD_REQUEST", Message: fmt.Sprintf("invalid scope: %v", err)}})
	}

	exploitViaShell := true
	if req.ExploitViaShell != nil {
		exploitViaShell = *req.ExploitViaShell
	}

	scopeIncludeResolved := true
	if req.ScopeIncludeResolvedHostIPs != nil {
		scopeIncludeResolved = *req.ScopeIncludeResolvedHostIPs
	}

	enforceExploitScope := false
	if req.EnforceExploitCommandScope != nil && *req.EnforceExploitCommandScope {
		enforceExploitScope = true
	}

	publishThreshold := 0.5
	if req.PublishUnverified {
		publishThreshold = 0.1
	}
	adaptiveImprovement := req.RunSwarm
	if req.RunSwarm && req.AdaptiveImprovement != nil {
		adaptiveImprovement = *req.AdaptiveImprovement
	}

	id := uuid.New()
	campaign := pipeline.Campaign{
		ID:                          id,
		Name:                        fmt.Sprintf("scan-%s-%s", engine.SanitizeCampaignFileSlug(req.Target), time.Now().Format("20060102-150405")),
		Target:                      req.Target,
		Objective:                   req.Objective,
		Status:                      pipeline.StatusPlanned,
		Mode:                        pipeline.CampaignMode(req.Mode),
		Scope:                       scopeDef,
		ExploitViaShell:             exploitViaShell,
		ScopeIncludeResolvedHostIPs: scopeIncludeResolved,
		EnforceExploitCommandScope:  enforceExploitScope,
		CreatedAt:                   time.Now(),
	}

	state := &CampaignState{
		Campaign:            campaign,
		RunSwarm:            req.RunSwarm,
		DryRun:              req.DryRun,
		AdaptiveImprovement: adaptiveImprovement,
		ExplorationBias:     req.ExplorationBias,
		PublishThreshold:    publishThreshold,
		PublishUnverified:   req.PublishUnverified,
	}
	s.campaigns.Store(id.String(), state)

	return c.Status(201).JSON(fiber.Map{
		"id":                   id.String(),
		"name":                 campaign.Name,
		"target":               campaign.Target,
		"status":               campaign.Status,
		"mode":                 campaign.Mode,
		"run_swarm":            state.RunSwarm,
		"adaptive_improvement": state.AdaptiveImprovement,
		"exploration_bias":     state.ExplorationBias,
	})
}

func (s *Server) listCampaigns(c *fiber.Ctx) error {
	var campaigns []fiber.Map
	s.campaigns.Range(func(key, value any) bool {
		state := value.(*CampaignState)
		state.mu.RLock()
		campaign := state.Campaign
		findings := len(state.Findings)
		runSwarm := state.RunSwarm
		dryRun := state.DryRun
		adaptiveImprovement := state.AdaptiveImprovement
		state.mu.RUnlock()
		campaigns = append(campaigns, fiber.Map{
			"id":                   campaign.ID.String(),
			"name":                 campaign.Name,
			"target":               campaign.Target,
			"status":               campaign.Status,
			"objective":            campaign.Objective,
			"mode":                 campaign.Mode,
			"run_swarm":            runSwarm,
			"dry_run":              dryRun,
			"adaptive_improvement": adaptiveImprovement,
			"created_at":           campaign.CreatedAt,
			"findings":             findings,
		})
		return true
	})

	if campaigns == nil {
		campaigns = []fiber.Map{}
	}

	return c.JSON(fiber.Map{"data": campaigns, "meta": fiber.Map{"total": len(campaigns)}})
}

func (s *Server) getCampaign(c *fiber.Ctx) error {
	id := c.Params("id")
	val, ok := s.campaigns.Load(id)
	if !ok {
		return c.Status(404).JSON(fiber.Map{"error": apiError{Code: "NOT_FOUND", Message: "Campaign not found"}})
	}

	state := val.(*CampaignState)
	state.mu.RLock()
	campaign := state.Campaign
	findings := len(state.Findings)
	events := len(state.Events)
	runSwarm := state.RunSwarm
	dryRun := state.DryRun
	adaptiveImprovement := state.AdaptiveImprovement
	explorationBias := state.ExplorationBias
	publishUnverified := state.PublishUnverified
	state.mu.RUnlock()
	return c.JSON(fiber.Map{
		"id":                   campaign.ID.String(),
		"name":                 campaign.Name,
		"target":               campaign.Target,
		"objective":            campaign.Objective,
		"status":               campaign.Status,
		"mode":                 campaign.Mode,
		"run_swarm":            runSwarm,
		"dry_run":              dryRun,
		"adaptive_improvement": adaptiveImprovement,
		"exploration_bias":     explorationBias,
		"publish_unverified":   publishUnverified,
		"created_at":           campaign.CreatedAt,
		"started_at":           campaign.StartedAt,
		"findings":             findings,
		"events":               events,
	})
}

func (s *Server) startCampaign(c *fiber.Ctx) error {
	id := c.Params("id")
	val, ok := s.campaigns.Load(id)
	if !ok {
		return c.Status(404).JSON(fiber.Map{"error": apiError{Code: "NOT_FOUND", Message: "Campaign not found"}})
	}

	state := val.(*CampaignState)
	state.mu.Lock()
	if state.Campaign.Status != pipeline.StatusPlanned {
		state.mu.Unlock()
		return c.Status(409).JSON(fiber.Map{"error": apiError{Code: "CONFLICT", Message: "Campaign already started"}})
	}

	ctx, cancel := context.WithCancel(context.Background())
	state.Cancel = cancel
	now := time.Now()
	state.Campaign.Status = pipeline.StatusInitializing
	state.Campaign.StartedAt = &now
	campaign := state.Campaign
	runSwarm := state.RunSwarm
	dryRun := state.DryRun
	adaptiveImprovement := state.AdaptiveImprovement
	explorationBias := state.ExplorationBias
	publishThreshold := state.PublishThreshold
	state.mu.Unlock()

	// Parse scope from campaign
	var scopeStrs []string
	for _, d := range campaign.Scope.AllowedDomains {
		scopeStrs = append(scopeStrs, d)
	}
	for _, cidr := range campaign.Scope.AllowedCIDRs {
		scopeStrs = append(scopeStrs, cidr)
	}
	if len(scopeStrs) == 0 {
		scopeStrs = []string{campaign.Target}
	}

	cc := engine.CampaignConfig{
		CampaignID:                  campaign.ID,
		Target:                      campaign.Target,
		Scope:                       scopeStrs,
		Objective:                   campaign.Objective,
		Mode:                        string(campaign.Mode),
		DryRun:                      dryRun,
		AdaptiveImprovement:         adaptiveImprovement,
		Format:                      "md",
		OutputDir:                   "./reports",
		ExploitViaShell:             campaign.ExploitViaShell,
		ScopeIncludeResolvedHostIPs: campaign.ScopeIncludeResolvedHostIPs,
		EnforceExploitCommandScope:  campaign.EnforceExploitCommandScope,
		ExplorationBias:             explorationBias,
		PublishThreshold:            publishThreshold,
	}

	// Run campaign in background
	campaignIDStr := id
	go func() {
		recordEvent := func(event pipeline.CampaignEvent) {
			state.mu.Lock()
			state.Events = append(state.Events, event)

			// Track findings. The runner now includes the full
			// ClassifiedFinding in event.Data, so severity, CVSS, and
			// target all flow through to the dashboard / stats endpoint.
			if event.EventType == pipeline.EventFindingDiscovered {
				var f pipeline.ClassifiedFinding
				if len(event.Data) > 0 && json.Unmarshal(event.Data, &f) == nil {
					state.Findings = append(state.Findings, f)
				} else {
					state.Findings = append(state.Findings, pipeline.ClassifiedFinding{
						Title: event.Detail,
					})
				}
			}

			// Track status changes.
			if event.EventType == pipeline.EventStateChange || event.EventType == pipeline.EventMilestone {
				detail := strings.ToLower(event.Detail)
				switch {
				case strings.Contains(detail, "complete"):
					state.Campaign.Status = pipeline.StatusComplete
					completedAt := event.Timestamp
					state.Campaign.CompletedAt = &completedAt
				case strings.Contains(detail, "failed"):
					state.Campaign.Status = pipeline.StatusFailed
					completedAt := event.Timestamp
					state.Campaign.CompletedAt = &completedAt
				case strings.Contains(detail, "abort"):
					state.Campaign.Status = pipeline.StatusAborted
					completedAt := event.Timestamp
					state.Campaign.CompletedAt = &completedAt
				}
			}
			state.mu.Unlock()

			// Publish to WebSocket subscribers.
			s.hub.Publish(campaignIDStr, event)
		}

		failCampaign := func(detail string) {
			now := time.Now()
			event := pipeline.CampaignEvent{
				ID:         uuid.New(),
				CampaignID: campaign.ID,
				Timestamp:  now,
				EventType:  pipeline.EventError,
				AgentName:  "engine",
				Detail:     detail,
			}
			state.mu.Lock()
			state.Campaign.Status = pipeline.StatusFailed
			state.Campaign.CompletedAt = &now
			state.Events = append(state.Events, event)
			state.mu.Unlock()
			s.hub.Publish(campaignIDStr, event)
		}

		defer func() {
			if r := recover(); r != nil {
				failCampaign(fmt.Sprintf("Campaign runtime panic: %v", r))
				fmt.Printf("campaign %s panic: %v\n%s\n", campaignIDStr, r, debug.Stack())
			}
		}()

		run := s.runner.Run
		if runSwarm {
			run = s.runner.RunSwarm
		}
		if err := run(ctx, cc, recordEvent); err != nil {
			if ctx.Err() != nil {
				now := time.Now()
				event := pipeline.CampaignEvent{
					ID:         uuid.New(),
					CampaignID: campaign.ID,
					Timestamp:  now,
					EventType:  pipeline.EventStateChange,
					AgentName:  "engine",
					Detail:     "Campaign aborted",
				}
				state.mu.Lock()
				state.Campaign.Status = pipeline.StatusAborted
				state.Campaign.CompletedAt = &now
				state.Events = append(state.Events, event)
				state.mu.Unlock()
				s.hub.Publish(campaignIDStr, event)
				return
			}
			failCampaign(fmt.Sprintf("Campaign failed: %v", err))
		}
	}()

	return c.Status(202).JSON(fiber.Map{"status": "starting", "id": id})
}

func (s *Server) stopCampaign(c *fiber.Ctx) error {
	id := c.Params("id")
	val, ok := s.campaigns.Load(id)
	if !ok {
		return c.Status(404).JSON(fiber.Map{"error": apiError{Code: "NOT_FOUND", Message: "Campaign not found"}})
	}

	state := val.(*CampaignState)
	state.mu.Lock()
	cancel := state.Cancel
	state.Campaign.Status = pipeline.StatusAborted
	state.mu.Unlock()
	if cancel != nil {
		cancel()
	}

	return c.JSON(fiber.Map{"status": "stopped", "id": id})
}

func (s *Server) getCampaignFindings(c *fiber.Ctx) error {
	id := c.Params("id")
	val, ok := s.campaigns.Load(id)
	if !ok {
		return c.Status(404).JSON(fiber.Map{"error": apiError{Code: "NOT_FOUND", Message: "Campaign not found"}})
	}

	state := val.(*CampaignState)
	state.mu.RLock()
	findings := append([]pipeline.ClassifiedFinding(nil), state.Findings...)
	state.mu.RUnlock()
	return c.JSON(fiber.Map{"data": findings, "meta": fiber.Map{"total": len(findings)}})
}

func (s *Server) getCampaignEvents(c *fiber.Ctx) error {
	id := c.Params("id")
	val, ok := s.campaigns.Load(id)
	if !ok {
		return c.Status(404).JSON(fiber.Map{"error": apiError{Code: "NOT_FOUND", Message: "Campaign not found"}})
	}

	state := val.(*CampaignState)

	// Return last N events (default 50)
	state.mu.RLock()
	total := len(state.Events)
	start := 0
	if total > 50 {
		start = total - 50
	}
	events := append([]pipeline.CampaignEvent(nil), state.Events[start:]...)
	state.mu.RUnlock()

	return c.JSON(fiber.Map{"data": events, "meta": fiber.Map{"total": total}})
}

func (s *Server) listModels(c *fiber.Ctx) error {
	return c.JSON(fiber.Map{"models": models.ModelRegistry()})
}

func (s *Server) getStats(c *fiber.Ctx) error {
	total := 0
	active := 0
	totalFindings := 0
	bySeverity := map[pipeline.Severity]int{
		pipeline.SeverityCritical:      0,
		pipeline.SeverityHigh:          0,
		pipeline.SeverityMedium:        0,
		pipeline.SeverityLow:           0,
		pipeline.SeverityInformational: 0,
	}
	byAgent := map[string]int{}

	s.campaigns.Range(func(key, value any) bool {
		state := value.(*CampaignState)
		state.mu.RLock()
		campaign := state.Campaign
		findings := append([]pipeline.ClassifiedFinding(nil), state.Findings...)
		events := append([]pipeline.CampaignEvent(nil), state.Events...)
		state.mu.RUnlock()
		total++
		if campaign.Status != pipeline.StatusComplete &&
			campaign.Status != pipeline.StatusFailed &&
			campaign.Status != pipeline.StatusAborted &&
			campaign.Status != pipeline.StatusPlanned {
			active++
		}
		totalFindings += len(findings)
		for _, f := range findings {
			bySeverity[f.Severity]++
		}
		for _, e := range events {
			if e.AgentName != "" {
				byAgent[e.AgentName]++
			}
		}
		return true
	})

	return c.JSON(fiber.Map{
		"campaigns":        total,
		"active_campaigns": active,
		"total_findings":   totalFindings,
		"by_severity": fiber.Map{
			"critical": bySeverity[pipeline.SeverityCritical],
			"high":     bySeverity[pipeline.SeverityHigh],
			"medium":   bySeverity[pipeline.SeverityMedium],
			"low":      bySeverity[pipeline.SeverityLow],
			"info":     bySeverity[pipeline.SeverityInformational],
		},
		"by_agent": byAgent,
	})
}

// --- WebSocket ---

func (s *Server) handleWebSocket(c *websocket.Conn) {
	campaignID := c.Params("id")

	s.hub.Subscribe(campaignID, c.Conn)
	defer s.hub.Unsubscribe(campaignID, c.Conn)

	// Keep connection alive — read messages (client can send "ping")
	for {
		_, _, err := c.ReadMessage()
		if err != nil {
			break
		}
	}
}

// --- Error Handling ---

type apiError struct {
	Code    string `json:"code"`
	Message string `json:"message"`
}

func errorHandler(c *fiber.Ctx, err error) error {
	code := fiber.StatusInternalServerError
	if e, ok := err.(*fiber.Error); ok {
		code = e.Code
	}

	return c.Status(code).JSON(fiber.Map{
		"error": apiError{
			Code:    fmt.Sprintf("%d", code),
			Message: err.Error(),
		},
	})
}
