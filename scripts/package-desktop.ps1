[CmdletBinding()]
param(
    [switch]$SkipWasm,
    [switch]$SkipFrontendBuild,
    [switch]$RebuildWasm,
    [switch]$Clean
)

$ErrorActionPreference = "Stop"

$RepoRoot = Split-Path -Parent $PSScriptRoot
$BackendDir = Join-Path $RepoRoot "backend"
$WebDir = Join-Path $RepoRoot "web"
$DesktopDir = Join-Path $RepoRoot "desktop"
$TauriDir = Join-Path $DesktopDir "src-tauri"
$RuntimeStageDir = Join-Path $TauriDir "runtime"
$WasmPkgBinary = Join-Path $WebDir "src\wasm\pkg\xakugraph_wasm_bg.wasm"

if (-not $SkipWasm -and ($RebuildWasm -or -not (Test-Path $WasmPkgBinary))) {
    Write-Host "==> [1/4] Building WASM artifacts..." -ForegroundColor Cyan
    & (Join-Path $PSScriptRoot "build-wasm.ps1")
    if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
} else {
    Write-Host "==> [1/4] Reusing existing WASM artifacts in web/src/wasm/pkg/ (pass -RebuildWasm to force)..." -ForegroundColor Gray
}

if (-not $SkipFrontendBuild) {
    Write-Host "==> [2/4] Preparing Desktop Frontend build (built by Tauri via npm run build:desktop)..." -ForegroundColor Cyan
}

Write-Host "==> [3/4] Packaging persistent Python worker (PyInstaller onedir)..." -ForegroundColor Cyan
Push-Location $BackendDir
try {
    $PyInstaller = Join-Path $BackendDir ".venv\Scripts\pyinstaller.exe"
    if (-not (Test-Path $PyInstaller)) {
        Write-Host "PyInstaller not found in backend\.venv. Installing with uv..." -ForegroundColor Yellow
        uv pip install --python (Join-Path $BackendDir ".venv\Scripts\python.exe") pyinstaller
        if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
    }

    $PyInstallerArgs = @("--noconfirm")
    if ($Clean) {
        $PyInstallerArgs += "--clean"
    }
    $PyInstallerArgs += "xakugraph_worker.spec"
    & $PyInstaller @PyInstallerArgs
    if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
} finally {
    Pop-Location
}

$BuiltWorkerDir = Join-Path $BackendDir "dist\xakugraph-worker"
$BuiltWorkerExe = Join-Path $BuiltWorkerDir "xakugraph-worker.exe"
if (-not (Test-Path $BuiltWorkerExe)) {
    throw "PyInstaller output missing expected worker binary at: $BuiltWorkerExe"
}

if (Test-Path $RuntimeStageDir) {
    Remove-Item -Recurse -Force $RuntimeStageDir
}
New-Item -ItemType Directory -Force -Path $RuntimeStageDir | Out-Null
Copy-Item -Recurse -Force (Join-Path $BuiltWorkerDir "*") $RuntimeStageDir
$StagedWorkerExe = Join-Path $RuntimeStageDir "xakugraph-worker.exe"
Write-Host "Staged onedir Python runtime at: $RuntimeStageDir" -ForegroundColor Green

# Clean up legacy one-file binaries folder if present so old sidecars never sneak into installers.
$LegacyBinariesDir = Join-Path $TauriDir "binaries"
if (Test-Path $LegacyBinariesDir) {
    Remove-Item -Recurse -Force $LegacyBinariesDir
}

# Smoke-test frozen worker immediately across isolated Unicode + Space data dir before Tauri bundles it.
Write-Host "Verifying frozen Python worker handshake and core modules..." -ForegroundColor Cyan
$ProbeDataDir = Join-Path ([System.IO.Path]::GetTempPath()) ("xakugraph_probe_日本語 Space_" + [guid]::NewGuid().ToString("N"))
New-Item -ItemType Directory -Force -Path $ProbeDataDir | Out-Null
try {
    $psi = New-Object System.Diagnostics.ProcessStartInfo
    $psi.FileName = $StagedWorkerExe
    $psi.WorkingDirectory = $RuntimeStageDir
    $psi.UseShellExecute = $false
    $psi.RedirectStandardInput = $true
    $psi.RedirectStandardOutput = $true
    $psi.RedirectStandardError = $true
    $psi.CreateNoWindow = $true
    $psi.Environment["XAKUGRAPH_DATA_DIR"] = $ProbeDataDir
    $psi.Environment["XAKUGRAPH_RUNTIME_MODE"] = "installed"
    $psi.Environment["PYTHONUTF8"] = "1"
    $psi.Environment["PYTHONIOENCODING"] = "utf-8"

    $proc = [System.Diagnostics.Process]::Start($psi)
    try {
        $readyLine = $proc.StandardOutput.ReadLine()
        if (-not $readyLine) {
            throw ("Frozen worker exited without ready frame. stderr: " + $proc.StandardError.ReadToEnd())
        }
        $readyJson = $readyLine | ConvertFrom-Json
        if ($readyJson.type -ne "ready") {
            throw "Unexpected initial worker frame: $readyLine"
        }

        foreach ($req in @(
            '{"request_id":"s1","method":"health","params":{}}',
            '{"request_id":"s2","method":"datasets.sample","params":{}}',
            '{"request_id":"s3","method":"vectors.similarity","params":{"vector_a":[1,0],"vector_b":[0,1]}}',
            '{"request_id":"s4","method":"embeddings.spaces","params":{}}',
            '{"request_id":"s5","method":"rag.collections","params":{}}',
            '{"request_id":"s6","method":"ml.runs","params":{}}',
            '{"request_id":"s7","method":"shutdown","params":{}}'
        )) {
            $proc.StandardInput.WriteLine($req)
            $proc.StandardInput.Flush()
            $respLine = $proc.StandardOutput.ReadLine()
            if (-not $respLine) {
                throw ("Frozen worker closed stdout prematurely on request: $req. stderr: " + $proc.StandardError.ReadToEnd())
            }
            $resp = $respLine | ConvertFrom-Json
            if (-not $resp.ok) {
                throw "Frozen worker returned error on '$req': $respLine"
            }
        }
        if (-not $proc.WaitForExit(10000)) {
            $proc.Kill()
            throw "Frozen worker did not exit cleanly after shutdown."
        }
        Write-Host "Frozen worker verified cleanly across all 5 modules." -ForegroundColor Green
    } finally {
        if (-not $proc.HasExited) { $proc.Kill() }
        $proc.Dispose()
    }
} finally {
    if (Test-Path $ProbeDataDir) {
        Remove-Item -Recurse -Force $ProbeDataDir -ErrorAction SilentlyContinue
    }
}

Write-Host "==> [4/4] Building XakuGraph Desktop release binary & Windows NSIS Setup..." -ForegroundColor Cyan
Push-Location $DesktopDir
try {
    if (Get-Command cargo-tauri -ErrorAction SilentlyContinue) {
        cargo tauri build --bundles nsis --config src-tauri/tauri.package.conf.json
    } elseif (Get-Command npx -ErrorAction SilentlyContinue) {
        npx --yes @tauri-apps/cli@2 build --bundles nsis --config src-tauri/tauri.package.conf.json
    } else {
        throw "Neither cargo-tauri nor npx @tauri-apps/cli is available to bundle the NSIS Setup installer."
    }
    if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
} finally {
    Pop-Location
}
