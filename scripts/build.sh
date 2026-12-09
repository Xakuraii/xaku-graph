#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PROJECT_ROOT="$(dirname "$SCRIPT_DIR")"
cd "$PROJECT_ROOT"

echo "=== Building XakuGraph Monorepo ==="

echo "[1/3] Building Rust core crate (xakugraph-core --features parallel)..."
cargo build --release -p xakugraph-core --features parallel

if command -v wasm-bindgen >/dev/null 2>&1; then
  echo "[2/3] Building WebAssembly bindings (xakugraph-wasm)..."
  "$SCRIPT_DIR/build-wasm.sh"
else
  echo "[2/3] Skipping WASM rebuild (wasm-bindgen not installed; using existing web/src/wasm/pkg)."
fi

echo "[3/3] Building Web Frontend distributions..."
(cd "$PROJECT_ROOT/web" && npm run build && npm run build:web)

echo "Build complete."
