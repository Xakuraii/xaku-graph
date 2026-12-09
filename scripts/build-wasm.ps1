# ==============================================================================
# XakuGraph WebAssembly Build Script (Windows PowerShell)
# Compiles crates/xakugraph-wasm to wasm32-unknown-unknown and emits typed
# ES module + .wasm bindings into web/src/wasm/pkg/.
# ==============================================================================

[CmdletBinding()]
param(
    [switch]$DebugBuild = $false
)

$ErrorActionPreference = "Stop"
$ProjectRoot = (Get-Item $PSScriptRoot).Parent.FullName
Set-Location $ProjectRoot

if (-not (Get-Command wasm-bindgen -ErrorAction SilentlyContinue)) {
    Write-Error "wasm-bindgen CLI is not installed. Run: cargo install wasm-bindgen-cli --version 0.2.130 --locked"
    exit 1
}

$Profile = if ($DebugBuild) { "debug" } else { "release" }
Write-Host "[1/2] Building xakugraph-wasm ($Profile, wasm32-unknown-unknown)..." -ForegroundColor Green

if ($DebugBuild) {
    cargo build -p xakugraph-wasm --target wasm32-unknown-unknown
} else {
    cargo build -p xakugraph-wasm --target wasm32-unknown-unknown --release
}
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }

$WasmInput = Join-Path $ProjectRoot "target\wasm32-unknown-unknown\$Profile\xakugraph_wasm.wasm"
$OutDir = Join-Path $ProjectRoot "web\src\wasm\pkg"
New-Item -ItemType Directory -Force -Path $OutDir | Out-Null

Write-Host "[2/2] Generating JS/TS bindings into web/src/wasm/pkg/..." -ForegroundColor Green
wasm-bindgen --target web --out-dir $OutDir $WasmInput
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }

Get-ChildItem $OutDir | Select-Object Name, Length
Write-Host "WebAssembly package generated successfully." -ForegroundColor Cyan
