# Backend Engineering Rules

1. **Python 3.12 Standard:** Use modern built-in type syntax (`list`, `dict`, `int | None`).
2. **Polars for DataFrames:** Prefer Polars (including lazy `pl.scan_parquet` pushdown where applicable) over Pandas for tabular operations due to memory efficiency and speed.
3. **Pydantic Validation:** All service contracts, worker payloads, and API responses must be modeled with Pydantic v2 schemas.
4. **Pure Services & Worker Protocol Safety:** Keep domain logic inside `app/services/` decoupled from FastAPI HTTP transport so both `app/workers/stdio_worker.py` (NDJSON stdout, diagnostics on stderr) and optional REST routes reuse the exact same implementation.
5. **Error Propagation:** Always raise exceptions using `raise ... from err` to preserve tracebacks.
6. **Linting & Formatting:** Enforce `ruff check` and `ruff format --check` before committing.
