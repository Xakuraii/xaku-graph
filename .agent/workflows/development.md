# Standard Agent Development Workflow

1. **Read Requirements:** Check `AGENTS.md`, `docs/decisions/`, and relevant architecture documentation.
2. **Implement Incrementally:** Keep changes minimal, platform-clean (`ProcessingEngine`), and focused.
3. **Verify Locally Across All Targets:**
   - Backend: `cd backend && .venv\Scripts\ruff check app tests && .venv\Scripts\ruff format --check app tests && .venv\Scripts\pytest`
   - Frontend: `cd web && npm run lint && npm test && npm run build && npm run build:web`
   - Rust & WASM: `cargo fmt --check && cargo test -p xakugraph-core && cargo test -p xakugraph-core --features parallel && cargo test -p xakugraph-wasm && cargo test -p xakugraph-desktop`
4. **Update Documentation:** Record architectural choices in `docs/decisions/` and notable changes in `CHANGELOG.md`.
