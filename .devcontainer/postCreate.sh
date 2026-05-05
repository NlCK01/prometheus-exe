#!/usr/bin/env bash
# Idempotent first-time setup. Runs once when the codespace is created and
# again when it is rebuilt. Cheap on subsequent runs because dependencies
# are already cached in the image.

set -euo pipefail

REPO_ROOT="${PWD}"
echo "=== Prometheus codespace postCreate ==="
echo "Repo: ${REPO_ROOT}"

# Frontend dependencies.
echo "[1/3] npm ci (web)"
(cd web && npm ci --no-audit --no-fund)

# Backend build.
echo "[2/3] go build"
mkdir -p bin
go build -o bin/prometheus ./cmd/prometheus

# Config bootstrap. Never overwrite an existing config.
echo "[3/3] config.yaml"
if [[ ! -f config.yaml ]]; then
    cp config.example.yaml config.yaml
    echo "  wrote config.yaml from config.example.yaml"
else
    echo "  config.yaml exists; leaving it alone"
fi

echo ""
echo "Codespace ready. postAttach will start the API and the shell."
