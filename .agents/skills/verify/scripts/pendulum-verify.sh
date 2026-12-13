#!/usr/bin/env bash
set -euo pipefail

REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../../../.." && pwd)"

usage() {
  cat <<'EOF'
Usage:
  pendulum-verify.sh launch [--run-id <id>] [--port <port>]
  pendulum-verify.sh doctor --run-id <id>
  pendulum-verify.sh cleanup --run-id <id>
EOF
}

pick_free_port() {
  node -e '
    const net = require("net");
    const srv = net.createServer();
    srv.listen(0, "127.0.0.1", () => {
      console.log(srv.address().port);
      srv.close();
    });
  '
}

cmd="${1:-}"
shift || true

RUN_ID=""
PORT=""

while [[ $# -gt 0 ]]; do
  case "$1" in
    --run-id)
      RUN_ID="${2:-}"
      shift 2
      ;;
    --port)
      PORT="${2:-}"
      shift 2
      ;;
    -h|--help)
      usage
      exit 0
      ;;
    *)
      echo "Unknown argument: $1" >&2
      usage >&2
      exit 2
      ;;
  esac
done

case "$cmd" in
  launch)
    if [[ -z "$RUN_ID" ]]; then
      RUN_ID="run-$(date +%Y%m%d-%H%M%S)-$$"
    fi
    if [[ -z "$PORT" ]]; then
      PORT="$(pick_free_port)"
    fi

    RUN_DIR="/tmp/pendulum-verify-run-${RUN_ID}"
    EVIDENCE_DIR="/tmp/pendulum-verify-evidence/${RUN_ID}"
    SESSION="pendulum-${RUN_ID}"
    URL="http://127.0.0.1:${PORT}/"

    if [[ -d "$RUN_DIR" ]]; then
      echo "Run directory already exists: $RUN_DIR (use a fresh --run-id or run cleanup first)" >&2
      exit 1
    fi

    mkdir -p "$RUN_DIR" "$EVIDENCE_DIR"

    SERVER_PID="$(node -e '
      const fs = require("fs");
      const { spawn } = require("child_process");
      const [repoRoot, port, logPath] = process.argv.slice(1);
      const out = fs.openSync(logPath, "a");
      const child = spawn(
        process.execPath,
        [repoRoot + "/node_modules/vite/bin/vite.js", "--host", "127.0.0.1", "--port", port, "--strictPort"],
        { cwd: repoRoot, detached: true, stdio: ["ignore", out, out] }
      );
      child.unref();
      console.log(child.pid);
    ' "$REPO_ROOT" "$PORT" "$RUN_DIR/vite.log")"

    cat >"$RUN_DIR/env" <<EOF
RUN_ID=${RUN_ID}
PORT=${PORT}
URL=${URL}
SESSION=${SESSION}
SERVER_PID=${SERVER_PID}
EVIDENCE_DIR=${EVIDENCE_DIR}
RUN_DIR=${RUN_DIR}
EOF

    # Wait for HTTP 200 with expected title
    READY=0
    for _ in $(seq 1 40); do
      if ! kill -0 "$SERVER_PID" 2>/dev/null; then
        echo "Vite process exited early. Log:" >&2
        cat "$RUN_DIR/vite.log" >&2
        exit 1
      fi
      if curl -fsS "$URL" 2>/dev/null | grep -q "<title>THE PENDULUM</title>"; then
        READY=1
        break
      fi
      sleep 0.25
    done

    if [[ "$READY" -ne 1 ]]; then
      echo "Timed out waiting for Vite at $URL. Log:" >&2
      cat "$RUN_DIR/vite.log" >&2
      exit 1
    fi

    agent-browser --session "$SESSION" set viewport 1280 720 >/dev/null
    agent-browser --session "$SESSION" open "$URL" >/dev/null
    agent-browser --session "$SESSION" wait canvas >/dev/null
    agent-browser --session "$SESSION" wait 300 >/dev/null

    echo "RUN_ID=${RUN_ID}"
    echo "URL=${URL}"
    echo "SESSION=${SESSION}"
    echo "SERVER_PID=${SERVER_PID}"
    echo "EVIDENCE_DIR=${EVIDENCE_DIR}"
    ;;

  doctor)
    if [[ -z "$RUN_ID" ]]; then
      echo "doctor requires --run-id <id>" >&2
      exit 2
    fi
    RUN_DIR="/tmp/pendulum-verify-run-${RUN_ID}"
    if [[ ! -f "$RUN_DIR/env" ]]; then
      echo "FAIL: No active verification run found at $RUN_DIR/env" >&2
      exit 1
    fi
    # shellcheck disable=SC1090
    source "$RUN_DIR/env"

    if ! kill -0 "$SERVER_PID" 2>/dev/null; then
      echo "FAIL: Vite server PID $SERVER_PID is not running" >&2
      exit 1
    fi

    if ! curl -fsS "$URL" | grep -q "<title>THE PENDULUM</title>"; then
      echo "FAIL: $URL did not serve <title>THE PENDULUM</title>" >&2
      exit 1
    fi

    ACTUAL_URL="$(agent-browser --session "$SESSION" get url)"
    ACTUAL_TITLE="$(agent-browser --session "$SESSION" get title)"
    CANVAS_COUNT="$(agent-browser --session "$SESSION" get count canvas)"
    CANVAS_BOX="$(agent-browser --session "$SESSION" get box canvas --json)"
    PAGE_ERRORS="$(agent-browser --session "$SESSION" errors)"

    if [[ "$ACTUAL_URL" != "$URL" ]]; then
      echo "FAIL: Browser URL is '$ACTUAL_URL', expected '$URL'" >&2
      exit 1
    fi
    if [[ "$ACTUAL_TITLE" != "THE PENDULUM" ]]; then
      echo "FAIL: Page title is '$ACTUAL_TITLE', expected 'THE PENDULUM'" >&2
      exit 1
    fi
    if [[ "$CANVAS_COUNT" -lt 1 ]]; then
      echo "FAIL: No <canvas> element mounted" >&2
      exit 1
    fi
    if [[ -n "$PAGE_ERRORS" && "$PAGE_ERRORS" != "No errors" && "$PAGE_ERRORS" != "[]" ]]; then
      echo "FAIL: Uncaught page errors detected:" >&2
      echo "$PAGE_ERRORS" >&2
      exit 1
    fi

    echo "OK: The Pendulum verification instance is healthy"
    echo "  RUN_ID:       $RUN_ID"
    echo "  URL:          $ACTUAL_URL"
    echo "  TITLE:        $ACTUAL_TITLE"
    echo "  SERVER_PID:   $SERVER_PID"
    echo "  SESSION:      $SESSION"
    echo "  CANVAS_BOX:   $CANVAS_BOX"
    echo "  EVIDENCE_DIR: $EVIDENCE_DIR"
    ;;

  cleanup)
    if [[ -z "$RUN_ID" ]]; then
      echo "cleanup requires --run-id <id>" >&2
      exit 2
    fi
    RUN_DIR="/tmp/pendulum-verify-run-${RUN_ID}"
    EVIDENCE_DIR="/tmp/pendulum-verify-evidence/${RUN_ID}"
    if [[ -f "$RUN_DIR/env" ]]; then
      # shellcheck disable=SC1090
      source "$RUN_DIR/env"
      agent-browser --session "$SESSION" close >/dev/null 2>&1 || true
      if kill -0 "$SERVER_PID" 2>/dev/null; then
        kill "$SERVER_PID" 2>/dev/null || true
        for _ in $(seq 1 20); do
          if ! kill -0 "$SERVER_PID" 2>/dev/null; then
            break
          fi
          sleep 0.1
        done
        if kill -0 "$SERVER_PID" 2>/dev/null; then
          kill -9 "$SERVER_PID" 2>/dev/null || true
        fi
      fi
      rm -rf "$RUN_DIR"
      echo "CLEANED: Closed session $SESSION, stopped PID $SERVER_PID, removed $RUN_DIR"
      echo "EVIDENCE_PRESERVED: $EVIDENCE_DIR"
    else
      echo "Nothing to clean at $RUN_DIR"
      echo "EVIDENCE_PRESERVED: $EVIDENCE_DIR"
    fi
    ;;

  *)
    usage >&2
    exit 2
    ;;
esac
