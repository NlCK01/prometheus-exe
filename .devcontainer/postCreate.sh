#!/usr/bin/env bash
# Idempotent first-time setup. Runs once when the codespace is created and
# again when it is rebuilt. Cheap on subsequent runs because dependencies
# are already cached in the image.

set -euo pipefail

REPO_ROOT="${PWD}"
echo "=== Prometheus codespace postCreate ==="
echo "Repo: ${REPO_ROOT}"

# Frontend dependencies. Fall back to npm install if the lockfile is stale, so
# a stale lockfile in a fork does not break the codespace silently.
echo "[1/4] npm ci (web)"
(
    cd web
    if ! npm ci --no-audit --no-fund; then
        echo "  npm ci failed; falling back to npm install"
        npm install --no-audit --no-fund
    fi
)

# Backend build.
echo "[2/4] go build"
mkdir -p bin
go build -o bin/prometheus ./cmd/prometheus

# Config bootstrap. Never overwrite an existing config.
echo "[3/4] config.yaml"
if [[ ! -f config.yaml ]]; then
    cp config.example.yaml config.yaml
    echo "  wrote config.yaml from config.example.yaml"
else
    echo "  config.yaml exists; leaving it alone"
fi

# Pin the demo target as a Next.js env file so it survives `next build` and
# does not depend on the shell environment that started `next dev`.
echo "[4/4] web/.env.development.local"
if [[ "${PROMETHEUS_DEMO_MODE:-}" == "1" && ! -f web/.env.development.local ]]; then
    cat > web/.env.development.local <<'ENVEOF'
NEXT_PUBLIC_DEMO_TARGET=dvwa
ENVEOF
    echo "  wrote web/.env.development.local with NEXT_PUBLIC_DEMO_TARGET=dvwa"
else
    echo "  skipping (demo mode off or file exists)"
fi

echo ""
echo "Codespace ready. postAttach will start the API and the shell."
