package cli

import (
	"context"
	"fmt"
	"os"
	"os/signal"
	"path/filepath"
	"strings"
	"syscall"

	"github.com/NlCK01/prometheus-xp/internal/config"
	"github.com/NlCK01/prometheus-xp/internal/pipeline"
	"github.com/NlCK01/prometheus-xp/internal/plugins"
	"github.com/NlCK01/prometheus-xp/internal/tools"
	"github.com/spf13/cobra"
)

var playbookCmd = &cobra.Command{
	Use:   "playbook",
	Short: "Manage and run community attack playbooks",
}

var playbookRunCmd = &cobra.Command{
	Use:   "run <path-or-name>",
	Short: "Run a playbook against a target",
	Args:  cobra.ExactArgs(1),
	Example: `  prometheus playbook run playbooks/owasp-top10.yaml --target example.com
  prometheus playbook run aws-cloud-audit --target app.example.com`,
	RunE: func(cmd *cobra.Command, args []string) error {
		playbookPath := args[0]
		targetInput, _ := cmd.Flags().GetString("target")

		if strings.TrimSpace(targetInput) == "" {
			return fmt.Errorf("--target is required")
		}
		pathFlagStr, _ := cmd.Flags().GetString("path")
		campaignTarget, _, targHint := composeCampaignTarget(targetInput, pathFlagStr)
		if targHint != "" && !quiet {
			fmt.Printf("  %s target → %s %s\n", colorYellow("[hint]"), colorBold(campaignTarget), colorDim("("+targHint+")"))
		}

		// Try loading as file path first, then check playbooks/ directory
		pb, err := plugins.LoadPlaybook(playbookPath)
		if err != nil {
			pb, err = plugins.LoadPlaybook(filepath.Join("playbooks", playbookPath+".yaml"))
			if err != nil {
				var b strings.Builder
				if playbookPathMisorderedAsTarget(playbookPath) {
					b.WriteString("\n  Hint: First positional arg is always the playbook name or path, never the URL.")
					b.WriteString(fmt.Sprintf("\n        Example: %s playbook run owasp-top10 --target %s",
						filepath.Base(os.Args[0]), playbookPath))
				}
				if strings.Contains(playbookPath, "://") ||
					(strings.Contains(playbookPath, "/") &&
						filepath.Ext(playbookPath) != ".yaml" && filepath.Ext(playbookPath) != ".yml") {
					if b.Len() == 0 {
						b.WriteString("\n  Hint: First arg is the PLAYBOOK (e.g. owasp-top10 or playbooks/owasp-top10.yaml — run `playbook list`). Put host, IP, URL, or host/path in --target.")
					}
				}
				return fmt.Errorf("playbook not found: %s%s", playbookPath, b.String())
			}
		}

		cfg, err := config.Load(cfgFile)
		if err != nil {
			return fmt.Errorf("loading config: %w", err)
		}

		if cfg.Orchestrator.APIKey == "" {
			if key := os.Getenv("PROMETHEUS_ORCHESTRATOR_API_KEY"); key != "" {
				cfg.Orchestrator.APIKey = key
			} else if cfg.Orchestrator.Provider == "openai" {
				if key := os.Getenv("OPENAI_API_KEY"); key != "" {
					cfg.Orchestrator.APIKey = key
				}
			} else if key := os.Getenv("ANTHROPIC_API_KEY"); key != "" {
				cfg.Orchestrator.APIKey = key
			}
		}

		if !quiet {
			fmt.Printf("\n  %s Running playbook: %s\n", colorCyan("*"), colorBold(pb.Name))
			fmt.Printf("  %s Author: %s\n", colorDim("*"), pb.Author.Name)
			fmt.Printf("  %s Target: %s\n", colorDim("*"), campaignTarget)
			fmt.Printf("  %s Phases: %d\n\n", colorDim("*"), len(pb.Phases))
		}

		ctx, cancel := context.WithCancel(context.Background())
		defer cancel()

		sigCh := make(chan os.Signal, 1)
		signal.Notify(sigCh, syscall.SIGINT, syscall.SIGTERM)
		go func() {
			<-sigCh
			cancel()
		}()

		runner := plugins.NewPlaybookRunner(cfg)
		err = runner.Run(ctx, pb, campaignTarget, make(map[string]string), func(event pipeline.CampaignEvent) {
			printEvent(event)
		})

		if err != nil {
			return fmt.Errorf("playbook failed: %w", err)
		}

		fmt.Println(colorGreen("\n  Playbook complete."))
		return nil
	},
}

var playbookListCmd = &cobra.Command{
	Use:     "list",
	Short:   "List installed playbooks",
	Example: "  prometheus playbook list",
	RunE: func(cmd *cobra.Command, args []string) error {
		playbooks, err := plugins.DiscoverPlaybooks("playbooks")
		if err != nil || len(playbooks) == 0 {
			fmt.Println(colorDim("  No playbooks found in ./playbooks/"))
			fmt.Println(colorDim("  Add YAML playbooks or run: prometheus playbook create"))
			return nil
		}

		fmt.Println(colorBold("  NAME                          PHASES  TAGS"))
		fmt.Println(colorDim("  ──────────────────────────────────────────────────"))
		for _, pb := range playbooks {
			tags := ""
			if len(pb.Tags) > 0 {
				tags = fmt.Sprintf("[%s]", joinStr(pb.Tags, ", "))
			}
			fmt.Printf("  %-30s %d       %s\n", pb.Name, len(pb.Phases), tags)
		}
		return nil
	},
}

var playbookValidateCmd = &cobra.Command{
	Use:     "validate <path>",
	Short:   "Validate a playbook YAML file",
	Args:    cobra.ExactArgs(1),
	Example: "  prometheus playbook validate my-playbook.yaml",
	RunE: func(cmd *cobra.Command, args []string) error {
		pb, err := plugins.LoadPlaybook(args[0])
		if err != nil {
			fmt.Printf("  %s %s\n", colorRed("[INVALID]"), err)
			return fmt.Errorf("parse failed")
		}
		report := plugins.Validate(pb, tools.NewCoordinator().AvailableTools())
		if report.OK() {
			fmt.Printf("  %s %s (%d phases, %d variables)\n",
				colorGreen("[VALID]"), pb.Name, len(pb.Phases), len(pb.Variables))
			if len(report.Warnings) > 0 {
				fmt.Println(report.Format())
			}
			return nil
		}
		fmt.Printf("  %s %s\n", colorRed("[INVALID]"), pb.Name)
		fmt.Print(report.Format())
		return fmt.Errorf("%d error(s), %d warning(s)", len(report.Errors), len(report.Warnings))
	},
}

var playbookCreateCmd = &cobra.Command{
	Use:     "create",
	Short:   "Scaffold a new playbook YAML",
	Example: "  prometheus playbook create",
	RunE: func(cmd *cobra.Command, args []string) error {
		template := `name: my-playbook
description: Description of what this playbook tests
author:
  name: Your Name
  github: yourgithub
version: 1.0.0
tags: [web, custom]

variables:
  target_domain:
    type: string
    required: true

phases:
  - name: reconnaissance
    tools:
      - name: subfinder
        options: { recursive: false }
      - name: httpx
        options: { follow_redirects: true }
    post_analysis: |
      Analyze discovered assets and identify interesting targets.

  - name: vulnerability_scan
    tools:
      - name: nuclei
        options:
          severity: [critical, high, medium]
    post_analysis: |
      Classify findings and prioritize for exploitation.
`
		path := "playbooks/my-playbook.yaml"
		os.MkdirAll("playbooks", 0755)
		if err := os.WriteFile(path, []byte(template), 0644); err != nil {
			return err
		}
		fmt.Printf("  %s Created %s\n", colorGreen("*"), path)
		fmt.Println(colorDim("  Edit the file, then run: prometheus playbook validate " + path))
		return nil
	},
}

// playbookPathMisorderedAsTarget detects host/path-shaped first args when the operator
// pasted the operational target before the playbook (common mistake).
func playbookPathMisorderedAsTarget(playbookArg string) bool {
	s := strings.TrimSpace(playbookArg)
	ext := filepath.Ext(s)
	if ext == ".yaml" || ext == ".yml" {
		return false
	}
	if strings.Contains(s, "://") {
		return true
	}
	head, tail, ok := strings.Cut(s, "/")
	if !ok || strings.TrimSpace(tail) == "" {
		return false
	}
	head = strings.TrimSpace(head)
	headBase := filepath.Base(head)
	if strings.EqualFold(filepath.ToSlash(strings.Trim(headBase, "./")), "playbooks") {
		return false
	}
	return strings.Contains(head, ".")
}

func joinStr(ss []string, sep string) string {
	result := ""
	for i, s := range ss {
		if i > 0 {
			result += sep
		}
		result += s
	}
	return result
}

func init() {
	playbookRunCmd.Flags().String("target", "", "hostname, URL, IP, or host/path — combined with --path for https://HOST/path ops")
	playbookRunCmd.Flags().String("path", "", `URL path appended to host (leading "/"); builds https://HOST/path when combined with hostname`)
	_ = playbookRunCmd.MarkFlagRequired("target")

	playbookCmd.AddCommand(playbookRunCmd)
	playbookCmd.AddCommand(playbookListCmd)
	playbookCmd.AddCommand(playbookValidateCmd)
	playbookCmd.AddCommand(playbookCreateCmd)

	rootCmd.AddCommand(playbookCmd)
}
