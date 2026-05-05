package plugins

import (
	"context"
	"fmt"
	"net"
	"net/url"
	"strings"

	"github.com/NlCK01/prometheus-xp/internal/config"
	"github.com/NlCK01/prometheus-xp/internal/engine"
	"github.com/NlCK01/prometheus-xp/internal/pipeline"
)

// PlaybookRunner executes a playbook using the campaign engine.
type PlaybookRunner struct {
	cfg *config.Config
}

// NewPlaybookRunner creates a playbook runner.
func NewPlaybookRunner(cfg *config.Config) *PlaybookRunner {
	return &PlaybookRunner{cfg: cfg}
}

// Run executes a playbook against a target.
func (r *PlaybookRunner) Run(ctx context.Context, pb *Playbook, target string, variables map[string]string, onEvent engine.EventCallback) error {
	if variables == nil {
		variables = make(map[string]string)
	}
	// CLI passes operational target (hostname, IP, or https://host/path). Scope
	// variables expect a host/IP, not a full URL.
	hostKey := playbookHostKey(target)
	if _, has := pb.Variables["target_domain"]; has && variables["target_domain"] == "" && hostKey != "" {
		variables["target_domain"] = hostKey
	}
	if _, has := pb.Variables["target_ip"]; has && variables["target_ip"] == "" && hostKey != "" {
		if ip := net.ParseIP(hostKey); ip != nil {
			variables["target_ip"] = hostKey
		}
	}
	// Resolve variables
	for key, v := range pb.Variables {
		if _, ok := variables[key]; !ok && v.Required {
			if v.Default != "" {
				variables[key] = v.Default
			} else {
				return fmt.Errorf("required variable %q not provided", key)
			}
		}
	}

	// Build objective from playbook phases
	var objectives []string
	for _, phase := range pb.Phases {
		desc := phase.Name
		if phase.PostAnalysis != "" {
			desc += ": " + strings.TrimSpace(phase.PostAnalysis)
		}
		if phase.Strategy != "" {
			desc += " Strategy: " + strings.TrimSpace(phase.Strategy)
		}
		objectives = append(objectives, desc)
	}

	objective := fmt.Sprintf("Execute playbook '%s': %s", pb.Name, strings.Join(objectives, " → "))

	// Build scope from playbook variables (hostname), not the full URL.
	scope := []string{hostKey}
	if targetVar, ok := variables["target_domain"]; ok && targetVar != "" {
		scope = []string{targetVar}
	}

	cc := engine.CampaignConfig{
		Target:    target,
		Scope:     scope,
		Objective: objective,
		Mode:      "manual",
		Format:    "md",
		OutputDir: "./reports",
	}

	if onEvent != nil {
		onEvent(pipeline.CampaignEvent{
			EventType: pipeline.EventThought,
			AgentName: "playbook",
			Detail:    fmt.Sprintf("Running playbook: %s by %s", pb.Name, pb.Author.Name),
		})
	}

	runner := engine.NewRunner(r.cfg)
	return runner.Run(ctx, cc, onEvent)
}

func playbookHostKey(target string) string {
	t := strings.TrimSpace(target)
	if strings.HasPrefix(strings.ToLower(t), "http://") || strings.HasPrefix(strings.ToLower(t), "https://") {
		u, err := url.Parse(t)
		if err == nil && u.Hostname() != "" {
			return strings.ToLower(u.Hostname())
		}
	}
	return strings.ToLower(strings.TrimSuffix(t, "."))
}
