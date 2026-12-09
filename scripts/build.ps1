# ==============================================================================
# XakuGraph Build Script (Windows PowerShell)
# Builds Rust Core, WebAssembly bindings, Web Frontend, and optionally Desktop.
# ==============================================================================

[CmdletBinding()]
param(
    [switch]$Desktop = $false,
    [switch]$Release = $true
)

$ErrorActionPreference = "Stop"
$ProjectRoot = (Get-Item $PSScriptRoot).Parent.FullName
Set-Location $ProjectRoot

Write-Host "==========================================================" -ForegroundColor Cyan
Write-Host "  Building XakuGraph Monorepo" -ForegroundColor Cyan
Write-Host "==========================================================" -ForegroundColor Cyan

# 1. Build Rust Core Crate
Write-Host "`n[1/4] Building Rust core crate (xakugraph-core --features parallel)..." -ForegroundColor Green
if ($Release) {
    cargo build --release -p xakugraph-core --features parallel
} else {
    cargo build -p xakugraph-core --features parallel
}
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }

# 2. Build WebAssembly Crate if wasm-bindgen is available
Write-Host "`n[2/4] Building WebAssembly bindings (xakugraph-wasm)..." -ForegroundColor Green
if (Get-Command wasm-bindgen -ErrorAction SilentlyContinue) {
    & (Join-Path $PSScriptRoot "build-wasm.ps1")
    if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
} else {
    Write-Warning "wasm-bindgen CLI not found; using prebuilt web/src/wasm/pkg/."
}

# 3. Build Frontend (Vite + TypeScript)
Write-Host "`n[3/4] Building Web Frontend distributions (standalone web + default desktop dist)..." -ForegroundColor Green
$WebDir = Join-Path $ProjectRoot "web"
Push-Location $WebDir
try {
    npm run build:web
    if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
    npm run build
} finally {
    Pop-Location
}
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }

# 4. Optional Desktop Shell Build
if ($Desktop) {
    Write-Host "`n[4/4] Building Tauri Desktop Shell..." -ForegroundColor Green
    if ($Release) {
        cargo build --release -p xakugraph-desktop
    } else {
        cargo build -p xakugraph-desktop
    }
    if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
} else {
    Write-Host "`n[4/4] Desktop shell build skipped (pass -Desktop to build native binary)." -ForegroundColor Gray
}

Write-Host "`n==========================================================" -ForegroundColor Cyan
Write-Host "  Build completed successfully!" -ForegroundColor Green
Write-Host "==========================================================" -ForegroundColor Cyan
