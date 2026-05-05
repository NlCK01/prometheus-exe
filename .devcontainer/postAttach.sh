#!/usr/bin/env bash
# Starts the Go API on :8081 and the Next.js shell on :3001 in the
# background. Runs every time the codespace is attached.
#
# Logs:
#   /tmp/prometheus-api.log
#   /tmp/prometheus-web.log

set -euo pipefail

REPO_ROOT="${PWD}"
LOG_API="/tmp/prometheus-api.log"
LOG_WEB="/tmp/prometheus-web.log"

stop_if_listening() {
    local port="$1"
    local pids
    pids="$(ss -ltnp 2>/dev/null | awk -v p=":${port}" '$4 ~ p {print $0}' | grep -oE 'pid=[0-9]+' | cut -d= -f2 || true)"
    if [[ -n "${pids}" ]]; then
        echo "  port ${port} busy, killing ${pids}"
        kill ${pids} 2>/dev/null || true
        sleep 1
    fi
}

echo "=== Prometheus codespace postAttach ==="

stop_if_listening 8081
stop_if_listening 3001

# API.
echo "[api] starting on :8081"
nohup ./bin/prometheus serve --port 8081 \
    > "${LOG_API}" 2>&1 &
API_PID=$!
echo "  pid=${API_PID} log=${LOG_API}"

# Wait until the health check answers, then start the web shell.
api_up=0
for _ in {1..30}; do
    if curl -fsS http://127.0.0.1:8081/api/v1/health >/dev/null 2>&1; then
        api_up=1
        break
    fi
    sleep 1
done

if [[ "${api_up}" -ne 1 ]]; then
    echo ""
    echo "WARNING: API did not answer /api/v1/health within 30s."
    echo "  Last 20 lines of ${LOG_API}:"
    tail -n 20 "${LOG_API}" 2>/dev/null | sed 's/^/    /' || true
    echo ""
    echo "  The web shell will start anyway, but API calls will 502 until the"
    echo "  Go server is up. Check the log above and run:"
    echo "    tail -f ${LOG_API}"
    echo ""
fi

# Web shell. The dev script in web/package.json already binds :3001; we still
# pass the flag so the port is explicit when reading this script.
echo "[web] starting on :3001"
(
    cd web
    nohup npm run dev -- --port 3001 \
        > "${LOG_WEB}" 2>&1 &
    echo "  pid=$! log=${LOG_WEB}"
)

cat <<'EOF'

=================================================================
 Prometheus is starting in the background.

 Open the forwarded port "Win95 Shell" (3001) — VS Code will surface
 it in the Ports panel and auto-open a preview. The shell paints
 once Next.js finishes its first compile.

 Demo target: DVWA, reachable in the swarm as host  dvwa
 In your browser:                          http://localhost:3000
 Default Anthropic / OpenAI key prompt appears in the shell.

 Tail logs from this terminal:
   tail -f /tmp/prometheus-api.log
   tail -f /tmp/prometheus-web.log
=================================================================

EOF
