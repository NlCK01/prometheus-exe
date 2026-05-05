package cli

import (
	"fmt"
	"os"

	"github.com/NlCK01/prometheus-xp/internal/config"
	mcpserver "github.com/NlCK01/prometheus-xp/internal/mcp"
	"github.com/spf13/cobra"
)

var mcpCmd = &cobra.Command{
	Use:    "mcp",
	Short:  "MCP server for AI client integration",
	Hidden: true, // 4.8.2: keep root --help to one screen
}

var mcpServeCmd = &cobra.Command{
	Use:   "serve",
	Short: "Start MCP server (stdio transport)",
	Long: `Starts an MCP server that exposes prometheus tools to Claude Desktop
and any MCP-compatible AI client.

Add to Claude Desktop config:
  {
    "mcpServers": {
      "prometheus": {
        "command": "prometheus",
        "args": ["mcp", "serve"]
      }
    }
  }`,
	RunE: func(cmd *cobra.Command, args []string) error {
		cfg, err := config.Load(cfgFile)
		if err != nil {
			return fmt.Errorf("loading config: %w", err)
		}

		if cfg.Orchestrator.APIKey == "" {
			if key := os.Getenv("PROMETHEUS_ORCHESTRATOR_API_KEY"); key != "" {
				cfg.Orchestrator.APIKey = key
			} else if key := os.Getenv("ANTHROPIC_API_KEY"); key != "" {
				cfg.Orchestrator.APIKey = key
			}
		}

		server := mcpserver.NewServer()
		mcpserver.RegisterDefaultTools(server, cfg)

		fmt.Fprintln(cmd.ErrOrStderr(), "prometheus MCP server started (stdio)")
		return server.Serve()
	},
}

func init() {
	mcpCmd.AddCommand(mcpServeCmd)
	rootCmd.AddCommand(mcpCmd)
}
