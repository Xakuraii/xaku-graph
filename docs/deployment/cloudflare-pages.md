# XakuGraph Web — Cloudflare Pages Free-Tier Deployment Guide

XakuGraph Web (both the product landing page at `/`, `/download` and the browser studio workspace at `/app/*`) builds to a zero-backend static bundle (`web/dist/`) using `VITE_ENGINE_MODE=browser` ([`web/.env.web`](../../web/.env.web)). On `/` and `/download`, the landing page avoids initializing Plotly.js, `xakugraph-wasm`, or Web Workers until the user opens `/app`. Desktop installers remain hosted on GitHub Releases rather than Cloudflare Pages.

## 1. Local Build Verification

```powershell
# 1. Build portable Rust -> WASM artifacts into web/src/wasm/pkg/
.\scripts\build-wasm.ps1

# 2. Typecheck, test, and build standalone static web bundle
cd web
npm run lint
npm test
npm run build:web
```

Key generated outputs in `web/dist/`:
- `index.html`, `og-image.png`, `theme-init.js`, `_redirects`, `_headers`
- `assets/xakugraph_wasm_bg-*.wasm` (~242 kB raw, ~91 KB gzipped; loaded lazily on `/app`)
- `assets/compute.worker-*.js` (ES module Web Worker; loaded lazily on `/app`)
- Code-split landing (`LandingPage-*.js`), workspace shell (`WorkspaceApp-*.js`), explorer modules, and `plotly` chunks (largest chunk `plotly-*.js` is ~4.8 MB raw, well below Cloudflare Pages' **25 MB** per-file limit)

## 2. Cloudflare Pages Dashboard Configuration

- **Framework preset:** `Vite` (or `None`)
- **Root directory:** `/` (or `web` if prebuilding WASM in repo; building from `/` allows installing Rust/wasm-bindgen or using committed `web/src/wasm/pkg/`)
- **Build command:** `cd web && npm ci && npm run build:web`
- **Build output directory:** `web/dist`
- **Environment variable:** `VITE_ENGINE_MODE=browser` (already pinned in `web/.env.web` when running `--mode web`)

## 3. Routing, Caching, & Security Headers

- [`web/public/_redirects`](../../web/public/_redirects): serves `index.html` with HTTP `200` for SPA deep routes.
- [`web/public/_headers`](../../web/public/_headers):
  - Enforces `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy`, and strict CSP allowing `'self'`, `'wasm-unsafe-eval'`, `https://api.github.com` (for public GitHub Releases metadata lookup on `/download`), and `blob:` Web Workers.
  - Marks hashed `/assets/*` and `/assets/*.wasm` as `immutable` (`max-age=31536000`) with explicit `Content-Type: application/wasm`.

## 4. Platform Limitations & Desktop Upgrade Path

- Zero server-side storage or proxy is deployed; direct external ChromaDB / Qdrant connections require CORS-permissive endpoints or exporting RAG artifacts / using the Desktop edition.
- Browser ML training is bounded to Logistic Regression, Ridge, and lightweight Random Forest (up to 2,000 rows and 10 steps; Gradient Boosting is Desktop-exclusive).
- Every browser session displays a **Download Desktop** button in the header and module capability banners linking to [GitHub Releases](https://github.com/Xakuraii/xaku-graph/releases) so users can upgrade to the full Desktop edition at any time.
- `Cross-Origin-Opener-Policy` / `Cross-Origin-Embedder-Policy` headers are intentionally omitted by default because single-threaded `xakugraph-wasm` does not require `SharedArrayBuffer` and strict COEP would block cross-origin local connections unless configured explicitly.
