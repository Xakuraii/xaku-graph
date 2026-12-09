# Frontend Engineering Rules

1. **Strict Types:** TypeScript strict mode is enabled. No implicit `any` types unless interfacing with dynamic third-party JS.
2. **Platform Abstraction:** Visualization hooks and components must call `apiClient` / `engineManager` (`src/platform/`), never bypassing `ProcessingEngine` with hardcoded `/api` `fetch` calls or direct Tauri/WASM coupling inside UI views.
3. **Styling & Themes:** Use Tailwind CSS utility classes with full `dark:` variant dark/light mode compatibility and no inline styles.
4. **Responsiveness:** Lazy-load heavy modules, debounce chart resize events, and cancel superseded async requests with `AbortController`.
5. **Testing:** Write Vitest unit and integration tests under `web/tests/` verifying browser, desktop bridge, and WASM behavior.
