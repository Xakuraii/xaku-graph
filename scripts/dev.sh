#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PROJECT_ROOT="$(dirname "$SCRIPT_DIR")"
cd "$PROJECT_ROOT"

WEB_ONLY=false
FORCE_DESKTOP=false
LEGACY_HTTP=false
REBUILD_DESKTOP=false

for arg in "$@"; do
    case "$arg" in
        --web-only)
            WEB_ONLY=true
            ;;
        --desktop)
            FORCE_DESKTOP=true
            ;;
        --legacy-http)
            LEGACY_HTTP=true
            ;;
        --rebuild)
            REBUILD_DESKTOP=true
            ;;
        *)
            echo "Unknown option: $arg (supported: --desktop, --web-only, --legacy-http, --rebuild)" >&2
            exit 1
            ;;
    esac
done

port_listening() {
    local host="$1"
    local port="$2"
    (echo >/dev/tcp/"$host"/"$port") >/dev/null 2>&1
}

echo "=== Starting XakuGraph Dual-Platform Development Studio ==="
command -v node >/dev/null 2>&1 || { echo "Node.js is required but not installed." >&2; exit 1; }

DESKTOP_BIN="$PROJECT_ROOT/target/debug/xakugraph-desktop"
LAUNCH_DESKTOP=true
if [ "$WEB_ONLY" = true ] && [ "$FORCE_DESKTOP" = false ]; then
    LAUNCH_DESKTOP=false
fi

if [ "$LAUNCH_DESKTOP" = true ] && [ ! -x "$DESKTOP_BIN" ] && ! command -v cargo >/dev/null 2>&1; then
    if [ "$FORCE_DESKTOP" = true ]; then
        echo "Desktop executable not found and Rust/Cargo is unavailable." >&2
        exit 1
    fi
    echo "[Warn] Desktop executable and Rust/Cargo not found; falling back to Browser WASM mode."
    LAUNCH_DESKTOP=false
fi

BACKEND_DIR="$PROJECT_ROOT/backend"
VENV_DIR="$BACKEND_DIR/.venv"
if { [ "$LAUNCH_DESKTOP" = true ] || [ "$LEGACY_HTTP" = true ]; } && [ ! -d "$VENV_DIR" ]; then
    command -v python3 >/dev/null 2>&1 || { echo "Python 3.12 is required." >&2; exit 1; }
    echo "[Setup] Creating Python virtual environment..."
    if command -v uv >/dev/null 2>&1; then
        uv venv --python 3.12 "$VENV_DIR"
        uv pip install -e "$BACKEND_DIR[dev]"
    else
        python3 -m venv "$VENV_DIR"
        "$VENV_DIR/bin/pip" install -e "$BACKEND_DIR[dev]"
    fi
fi

WEB_DIR="$PROJECT_ROOT/web"
if [ ! -d "$WEB_DIR/node_modules" ]; then
    echo "[Setup] Installing frontend dependencies..."
    (cd "$WEB_DIR" && npm install)
fi

if [ "$LAUNCH_DESKTOP" = true ] && { [ "$REBUILD_DESKTOP" = true ] || [ ! -x "$DESKTOP_BIN" ]; }; then
    echo "[Setup] Building XakuGraph desktop debug executable..."
    cargo build -p xakugraph-desktop
fi

PIDS=()
cleanup() {
    echo "Stopping servers..."
    for pid in "${PIDS[@]:-}"; do
        kill "$pid" 2>/dev/null || true
    done
}
trap cleanup EXIT

if [ "$LEGACY_HTTP" = true ]; then
    if port_listening 127.0.0.1 8000; then
        echo "[Legacy] Reusing running FastAPI server on http://127.0.0.1:8000 ."
    else
        echo "[Legacy] Starting optional FastAPI server on http://127.0.0.1:8000 ..."
        (cd "$BACKEND_DIR" && "$VENV_DIR/bin/python" -m uvicorn app.main:app --reload --host 127.0.0.1 --port 8000) &
        PIDS+=("$!")
    fi
fi

if [ "$WEB_ONLY" = true ] && [ "$LEGACY_HTTP" = false ]; then
    export VITE_ENGINE_MODE="browser"
elif [ "$LEGACY_HTTP" = true ]; then
    export VITE_ENGINE_MODE="http"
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

echo "XakuGraph Web Studio: http://localhost:5173"
wait
