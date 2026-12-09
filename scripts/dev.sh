#!/usr/bin/env bash
set -euo pipefail

# Run-only development launcher (does NOT build binaries or install dependencies).
# Build desktop binary first with: ./scripts/build.sh or cargo build -p xakugraph-desktop

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PROJECT_ROOT="$(dirname "$SCRIPT_DIR")"
cd "$PROJECT_ROOT"

WEB_ONLY=false
FORCE_DESKTOP=false

for arg in "$@"; do
    case "$arg" in
        --web-only)
            WEB_ONLY=true
            ;;
        --desktop)
            FORCE_DESKTOP=true
            ;;
        *)
            echo "Unknown option: $arg (supported: --desktop, --web-only)" >&2
            exit 1
            ;;
    esac
done

port_listening() {
    local host="$1"
    local port="$2"
    (echo >/dev/tcp/"$host"/"$port") >/dev/null 2>&1
}

echo "=== Launching XakuGraph Studio (Run-Only Mode) ==="
command -v node >/dev/null 2>&1 || { echo "Node.js is required but not installed." >&2; exit 1; }

WEB_DIR="$PROJECT_ROOT/web"
if [ ! -d "$WEB_DIR/node_modules" ]; then
    echo "Frontend dependencies not installed. Run 'cd web && npm install' first." >&2
    exit 1
fi

LAUNCH_DESKTOP=true
if [ "$WEB_ONLY" = true ] && [ "$FORCE_DESKTOP" = false ]; then
    LAUNCH_DESKTOP=false
fi

DESKTOP_BIN=""
if [ "$LAUNCH_DESKTOP" = true ]; then
    DBG_BIN="$PROJECT_ROOT/target/debug/xakugraph-desktop"
    REL_BIN="$PROJECT_ROOT/target/release/xakugraph-desktop"
    if [ -x "$DBG_BIN" ] && [ -x "$REL_BIN" ]; then
        if [ "$REL_BIN" -nt "$DBG_BIN" ]; then
            DESKTOP_BIN="$REL_BIN"
        else
            DESKTOP_BIN="$DBG_BIN"
        fi
    elif [ -x "$DBG_BIN" ]; then
        DESKTOP_BIN="$DBG_BIN"
    elif [ -x "$REL_BIN" ]; then
        DESKTOP_BIN="$REL_BIN"
    else
        echo "No pre-built desktop binary found. Run 'cargo build -p xakugraph-desktop' first or pass --web-only." >&2
        exit 1
    fi
fi

PIDS=()
cleanup() {
    echo "Stopping processes..."
    for pid in "${PIDS[@]:-}"; do
        kill "$pid" 2>/dev/null || true
    done
}
trap cleanup EXIT

if [ "$WEB_ONLY" = true ] && [ "$FORCE_DESKTOP" = false ]; then
    export VITE_ENGINE_MODE="browser"
fi

if port_listening 127.0.0.1 5173; then
    echo "[1/2] Reusing running Vite frontend on http://localhost:5173 ."
else
    echo "[1/2] Starting Vite frontend on http://localhost:5173 ..."
    (cd "$WEB_DIR" && npm run dev) &
    PIDS+=("$!")
fi

if [ "$LAUNCH_DESKTOP" = true ]; then
    for _ in $(seq 1 40); do
        if port_listening 127.0.0.1 5173; then
            break
        fi
        sleep 0.25
    done
    echo "[2/2] Launching XakuGraph Desktop App ($DESKTOP_BIN)..."
    "$DESKTOP_BIN"
    exit 0
fi

echo "XakuGraph Web Studio (Standalone WASM): http://localhost:5173"
wait
