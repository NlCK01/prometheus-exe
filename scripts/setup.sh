#!/usr/bin/env bash
set -euo pipefail

echo "=== Prometheus XP setup ==="
echo ""

command -v go >/dev/null 2>&1 || { echo "ERROR: Go is not installed. Install from https://go.dev/dl/"; exit 1; }
command -v node >/dev/null 2>&1 || { echo "ERROR: Node.js is not installed. Install Node 20+."; exit 1; }
command -v npm >/dev/null 2>&1 || { echo "ERROR: npm is not installed."; exit 1; }

install_go_tool() {
  local name="$1"
  local pkg="$2"
  if command -v "$name" >/dev/null 2>&1; then
    echo "  $name already installed"
    return 0
  fi
  echo "  installing $name"
  go install "$pkg" 2>/dev/null || echo "  $name skipped"
}

echo "[1/5] Installing Go development helpers..."
go install github.com/air-verse/air@latest 2>/dev/null || echo "  air skipped"
go install github.com/golangci/golangci-lint/cmd/golangci-lint@latest 2>/dev/null || echo "  golangci-lint skipped"

echo "[2/5] Installing Go-installable security tools..."
if [[ "${PROMETHEUS_SKIP_SECURITY_TOOLS:-}" == "1" ]]; then
  echo "  skipped because PROMETHEUS_SKIP_SECURITY_TOOLS=1"
else
  install_go_tool subfinder github.com/projectdiscovery/subfinder/v2/cmd/subfinder@latest
  install_go_tool dnsx github.com/projectdiscovery/dnsx/cmd/dnsx@latest
  install_go_tool httpx github.com/projectdiscovery/httpx/cmd/httpx@latest
  install_go_tool naabu github.com/projectdiscovery/naabu/v2/cmd/naabu@latest
  install_go_tool katana github.com/projectdiscovery/katana/cmd/katana@latest
  install_go_tool nuclei github.com/projectdiscovery/nuclei/v3/cmd/nuclei@latest
  install_go_tool gau github.com/lc/gau/v2/cmd/gau@latest
  install_go_tool ffuf github.com/ffuf/ffuf/v2@latest
  install_go_tool gowitness github.com/sensepost/gowitness@latest
fi

echo "[3/5] Installing web dependencies..."
(cd web && npm install)

echo "[4/5] Building prometheus..."
go build -o bin/prometheus ./cmd/prometheus

echo "[5/5] Checking optional security tools..."
./bin/prometheus doctor || true

echo ""
echo "=== Setup complete ==="
echo ""
echo "Add your API key with one of:"
echo "  export OPENAI_API_KEY=\"your-api-key\""
echo "  export ANTHROPIC_API_KEY=\"your-api-key\""
echo "  export PROMETHEUS_ORCHESTRATOR_API_KEY=\"your-api-key\""
echo ""
echo "Run the API:"
echo "  ./bin/prometheus serve --port 8081"
echo ""
echo "Run the UI in another terminal:"
echo "  cd web && npm run dev -- --port 3001"
echo ""
echo "Notes:"
echo "  subfinder and nuclei are installed by this script when possible."
echo "  nmap, sqlmap, amass, gobuster, trufflehog, gitleaks, and semgrep may still need brew/apt/pip."
