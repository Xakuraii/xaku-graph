#!/usr/bin/env bash
set -euo pipefail

PROJECT_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$PROJECT_ROOT"

if ! command -v wasm-bindgen >/dev/null 2>&1; then
  echo "Error: wasm-bindgen CLI is not installed. Run: cargo install wasm-bindgen-cli --version 0.2.130 --locked" >&2
  exit 1
fi

PROFILE="release"
CARGO_FLAGS="--release"
if [[ "${1:-}" == "--debug" ]]; then
  PROFILE="debug"
  CARGO_FLAGS=""
fi

echo "[1/2] Building xakugraph-wasm ($PROFILE, wasm32-unknown-unknown)..."
cargo build -p xakugraph-wasm --target wasm32-unknown-unknown $CARGO_FLAGS

OUT_DIR="$PROJECT_ROOT/web/src/wasm/pkg"
mkdir -p "$OUT_DIR"

echo "[2/2] Generating JS/TS bindings into web/src/wasm/pkg/..."
wasm-bindgen --target web --out-dir "$OUT_DIR" "$PROJECT_ROOT/target/wasm32-unknown-unknown/$PROFILE/xakugraph_wasm.wasm"
ls -lh "$OUT_DIR"
