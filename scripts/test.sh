#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PROJECT_ROOT="$(dirname "$SCRIPT_DIR")"
cd "$PROJECT_ROOT"

echo "=== Running XakuGraph Test Suite ==="

echo "[1/3] Running Rust core, wasm, and desktop tests..."
cargo test -p xakugraph-core
cargo test -p xakugraph-core --features parallel
cargo test -p xakugraph-wasm
cargo test -p xakugraph-desktop

echo "[2/3] Running Python backend & worker tests..."
(cd "$PROJECT_ROOT/backend" && .venv/bin/pytest)

echo "[3/3] Running Web frontend tests..."
(cd "$PROJECT_ROOT/web" && npm test)

echo "All tests passed successfully."
