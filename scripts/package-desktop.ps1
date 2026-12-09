$ErrorActionPreference = "Stop"

$RepoRoot = Split-Path -Parent $PSScriptRoot
$BackendDir = Join-Path $RepoRoot "backend"
$BinariesDir = Join-Path $RepoRoot "desktop\src-tauri\binaries"
$TargetTriple = "x86_64-pc-windows-msvc"

Write-Host "==> Building WASM artifacts..." -ForegroundColor Cyan
& (Join-Path $PSScriptRoot "build-wasm.ps1")

Write-Host "==> Bundling Python persistent stdio worker via PyInstaller..." -ForegroundColor Cyan
Push-Location $BackendDir
try {
    $PyInstaller = Join-Path $BackendDir ".venv\Scripts\pyinstaller.exe"
    if (-not (Test-Path $PyInstaller)) {
        Write-Host "PyInstaller not found in backend\.venv. Installing with uv..." -ForegroundColor Yellow
        uv pip install pyinstaller
    }
    & $PyInstaller --clean --noconfirm xakugraph_worker.spec
    if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
} finally {
    Pop-Location
}

New-Item -ItemType Directory -Force -Path $BinariesDir | Out-Null
$BuiltWorker = Join-Path $BackendDir "dist\xakugraph-worker.exe"
$StagedWorker = Join-Path $BinariesDir "xakugraph-worker-$TargetTriple.exe"
Copy-Item -Force $BuiltWorker $StagedWorker
Write-Host "Staged sidecar: $StagedWorker" -ForegroundColor Green

Write-Host "==> Building XakuGraph Desktop Windows installers (NSIS + MSI)..." -ForegroundColor Cyan
Push-Location (Join-Path $RepoRoot "desktop")
try {
    if (Get-Command cargo-tauri -ErrorAction SilentlyContinue) {
        cargo tauri build --config src-tauri/tauri.package.conf.json
    } elseif (Get-Command npx -ErrorAction SilentlyContinue) {
        npx @tauri-apps/cli@2 build --config src-tauri/tauri.package.conf.json
    } else {
        throw "Neither cargo-tauri nor npx @tauri-apps/cli is available to bundle NSIS/MSI installers."
    }
} finally {
    Pop-Location
}
