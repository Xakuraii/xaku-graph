# ==============================================================================
# XakuGraph Local Development Launcher (Windows PowerShell)
# Default: Vite frontend (port 5173) + Tauri 2 Desktop (native Rust + persistent Python stdio worker).
# Pass -WebOnly to launch standalone Browser WASM mode (zero FastAPI / zero Python).
# Pass -LegacyHttp to also start the optional legacy FastAPI HTTP server on port 8000.
# ==============================================================================

[CmdletBinding()]
param(
    [switch]$Desktop = $false,
    [switch]$WebOnly = $false,
    [switch]$LegacyHttp = $false,
    [switch]$Rebuild = $false
)

$ErrorActionPreference = "Stop"
$ProjectRoot = (Get-Item $PSScriptRoot).Parent.FullName
Set-Location $ProjectRoot

function Test-TcpPort {
    param(
        [string]$TargetHost,
        [int]$Port,
        [int]$TimeoutMs = 250
    )
    $probe = New-Object System.Net.Sockets.TcpClient
    try {
        $async = $probe.BeginConnect($TargetHost, $Port, $null, $null)
        if ($async.AsyncWaitHandle.WaitOne($TimeoutMs, $false) -and $probe.Connected) {
            return $true
        }
        return $false
    } catch {
        return $false
    } finally {
        $probe.Close()
    }
}

Write-Host "==========================================================" -ForegroundColor Cyan
Write-Host "  Starting XakuGraph Dual-Platform Development Studio" -ForegroundColor Cyan
Write-Host "==========================================================" -ForegroundColor Cyan

$hasPython = Get-Command python -ErrorAction SilentlyContinue
$hasUv = Get-Command uv -ErrorAction SilentlyContinue
$hasNode = Get-Command node -ErrorAction SilentlyContinue
$hasCargo = Get-Command cargo -ErrorAction SilentlyContinue

if (-not $hasNode) {
    Write-Error "Node.js (>= 20) is required but not found in PATH."
    exit 1
}

$DesktopDebugExe = Join-Path $ProjectRoot "target\debug\xakugraph-desktop.exe"
$LaunchDesktop = (-not $WebOnly) -or $Desktop

if ($LaunchDesktop -and -not (Test-Path $DesktopDebugExe) -and -not $hasCargo) {
    if ($Desktop) {
        Write-Error "Desktop executable not found and Rust/Cargo is unavailable."
        exit 1
    }
    Write-Warning "Desktop executable and Rust/Cargo not found; falling back to Browser WASM mode."
    $LaunchDesktop = $false
}

$BackendDir = Join-Path $ProjectRoot "backend"
$VenvPython = Join-Path $BackendDir ".venv\Scripts\python.exe"
if (($LaunchDesktop -or $LegacyHttp) -and -not (Test-Path $VenvPython)) {
    if (-not $hasPython) {
        Write-Error "Python 3.12 is required for desktop/backend mode but not found in PATH."
        exit 1
    }
    Write-Host "[Setup] Initializing Python virtual environment..." -ForegroundColor Yellow
    if ($hasUv) {
        & uv venv --python 3.12 (Join-Path $BackendDir ".venv")
        & uv pip install -e "$BackendDir[dev]"
    } else {
        & python -m venv (Join-Path $BackendDir ".venv")
        & (Join-Path $BackendDir ".venv\Scripts\pip.exe") install -e "$BackendDir[dev]"
    }
}

$WebDir = Join-Path $ProjectRoot "web"
$WebModules = Join-Path $WebDir "node_modules"
if (-not (Test-Path $WebModules)) {
    Write-Host "[Setup] Installing frontend dependencies..." -ForegroundColor Yellow
    Push-Location $WebDir
    try {
        & npm.cmd install
        if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
    } finally {
        Pop-Location
    }
}

$DesktopNeedsBuild = $Rebuild -or -not (Test-Path $DesktopDebugExe)
if (-not $DesktopNeedsBuild -and $LaunchDesktop -and $hasCargo) {
    $ExeTime = (Get-Item $DesktopDebugExe).LastWriteTimeUtc
    $DesktopInputs = @(
        (Join-Path $ProjectRoot "desktop\src-tauri\src"),
        (Join-Path $ProjectRoot "desktop\src-tauri\icons"),
        (Join-Path $ProjectRoot "desktop\src-tauri\tauri.conf.json"),
        (Join-Path $ProjectRoot "desktop\src-tauri\Cargo.toml"),
        (Join-Path $ProjectRoot "desktop\src-tauri\build.rs"),
        (Join-Path $ProjectRoot "crates\xakugraph-core\src")
    )
    $NewestInput = Get-ChildItem -Path $DesktopInputs -Recurse -File -ErrorAction SilentlyContinue |
        Sort-Object LastWriteTimeUtc -Descending |
        Select-Object -First 1
    if ($NewestInput -and $NewestInput.LastWriteTimeUtc -gt $ExeTime) {
        $DesktopNeedsBuild = $true
    }
}

if ($LaunchDesktop -and $DesktopNeedsBuild) {
    Write-Host "`n[Setup] Building XakuGraph desktop debug executable..." -ForegroundColor Yellow
    & cargo build -p xakugraph-desktop
    if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
}

$BackendJob = $null
$FrontendJob = $null
$DesktopJob = $null

try {
    if ($LegacyHttp) {
        if (Test-TcpPort -TargetHost "127.0.0.1" -Port 8000) {
            Write-Host "`n[Legacy] Reusing running FastAPI server on http://127.0.0.1:8000 ." -ForegroundColor Green
        } else {
            Write-Host "`n[Legacy] Starting optional FastAPI HTTP server on http://127.0.0.1:8000 ..." -ForegroundColor Green
            $BackendJob = Start-Process -FilePath $VenvPython -ArgumentList "-m", "uvicorn", "app.main:app", "--reload", "--host", "127.0.0.1", "--port", "8000" -WorkingDirectory $BackendDir -NoNewWindow -PassThru
        }
    }

    if ($WebOnly -and -not $LegacyHttp) {
        $env:VITE_ENGINE_MODE = "browser"
    } elseif ($LegacyHttp) {
        $env:VITE_ENGINE_MODE = "http"
    }

    if (Test-TcpPort -TargetHost "localhost" -Port 5173) {
        Write-Host "[1/2] Reusing running Vite Frontend on http://localhost:5173 ." -ForegroundColor Green
    } else {
        Write-Host "[1/2] Starting Vite Frontend on http://localhost:5173 ..." -ForegroundColor Green
        $FrontendJob = Start-Process -FilePath "npm.cmd" -ArgumentList "run", "dev" -WorkingDirectory $WebDir -NoNewWindow -PassThru
    }

    if ($BackendJob) {
        $backendDeadline = (Get-Date).AddSeconds(15)
        while ((Get-Date) -lt $backendDeadline) {
            if ($BackendJob.HasExited -or (Test-TcpPort -TargetHost "127.0.0.1" -Port 8000)) { break }
            Start-Sleep -Milliseconds 200
        }
    }

    if ($LaunchDesktop) {
        if ($FrontendJob) {
            $viteDeadline = (Get-Date).AddSeconds(20)
            while ((Get-Date) -lt $viteDeadline) {
                if ($FrontendJob.HasExited -or (Test-TcpPort -TargetHost "localhost" -Port 5173)) { break }
                Start-Sleep -Milliseconds 200
            }
            if ($FrontendJob.HasExited) {
                Write-Error "Vite frontend failed to start (exit code $($FrontendJob.ExitCode))."
                exit 1
            }
        }

        Write-Host "[2/2] Launching XakuGraph Desktop App ($DesktopDebugExe)..." -ForegroundColor Green
        $DesktopJob = Start-Process -FilePath $DesktopDebugExe -WorkingDirectory $ProjectRoot -PassThru
    }

    Write-Host "`n==========================================================" -ForegroundColor Cyan
    Write-Host "  XakuGraph is live:" -ForegroundColor Green
    if ($LaunchDesktop) {
        Write-Host "  - Desktop App:   XakuGraph Native (Tauri 2 + Rust + Python Worker)" -ForegroundColor White
    } else {
        Write-Host "  - Web Mode:      Standalone Browser WASM Engine (No FastAPI)" -ForegroundColor White
    }
    Write-Host "  - Web Studio:    http://localhost:5173" -ForegroundColor White
    if ($LegacyHttp) {
        Write-Host "  - Legacy HTTP:   http://127.0.0.1:8000/docs" -ForegroundColor White
    }
    Write-Host "==========================================================" -ForegroundColor Cyan
    Write-Host "Close the desktop window or press [Ctrl+C] to stop all services.`n" -ForegroundColor Yellow

    while ($true) {
        Start-Sleep -Seconds 1
        if ($BackendJob -and $BackendJob.HasExited) {
            Write-Warning "Legacy backend process terminated."
            break
        }
        if ($FrontendJob -and $FrontendJob.HasExited) {
            Write-Warning "Frontend process terminated."
            break
        }
        if ($DesktopJob -and $DesktopJob.HasExited) {
            Write-Host "`nDesktop window closed. Shutting down services..." -ForegroundColor Yellow
            break
        }
    }
} finally {
    Write-Host "`n[Stopping] Terminating XakuGraph development processes..." -ForegroundColor Yellow
    foreach ($proc in @($DesktopJob, $FrontendJob, $BackendJob)) {
        if ($proc -and -not $proc.HasExited) {
            & taskkill /PID $proc.Id /T /F 2>$null | Out-Null
        }
    }
    Write-Host "[Stopped] Development services shut down cleanly." -ForegroundColor Green
}
