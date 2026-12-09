# ==============================================================================
# XakuGraph Run-Only Development Launcher (Windows PowerShell)
# Runs pre-built Desktop / Vite services directly — NEVER builds binaries.
# Build first with: ./scripts/build.ps1 -Desktop (or cargo build -p xakugraph-desktop)
#
# Usage:
#   ./scripts/dev.ps1           # Run Vite + Desktop (native Rust + persistent Python worker)
#   ./scripts/dev.ps1 -Desktop  # Explicit Desktop mode
#   ./scripts/dev.ps1 -WebOnly  # Run standalone Browser WASM mode (no Python required)
# ==============================================================================

[CmdletBinding()]
param(
    [switch]$Desktop = $false,
    [switch]$WebOnly = $false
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
Write-Host "  Launching XakuGraph Studio (Run-Only Mode)" -ForegroundColor Cyan
Write-Host "==========================================================" -ForegroundColor Cyan

if (-not (Get-Command node -ErrorAction SilentlyContinue)) {
    Write-Error "Node.js (>= 20) is required but not found in PATH."
    exit 1
}

$WebDir = Join-Path $ProjectRoot "web"
if (-not (Test-Path (Join-Path $WebDir "node_modules"))) {
    Write-Error "Frontend dependencies not installed. Run 'cd web; npm install' first."
    exit 1
}

$LaunchDesktop = (-not $WebOnly) -or $Desktop
$DesktopExe = $null

if ($LaunchDesktop) {
    $DebugExe = Join-Path $ProjectRoot "target\debug\xakugraph-desktop.exe"
    $ReleaseExe = Join-Path $ProjectRoot "target\release\xakugraph-desktop.exe"
    $Candidates = @($DebugExe, $ReleaseExe) |
        Where-Object { Test-Path $_ } |
        ForEach-Object { Get-Item $_ } |
        Sort-Object LastWriteTimeUtc -Descending
    if ($Candidates.Count -gt 0) {
        $DesktopExe = $Candidates[0].FullName
    } else {
        Write-Error "No pre-built desktop binary found. Build it first with './scripts/build.ps1 -Desktop' (or pass -WebOnly to run standalone browser mode)."
        exit 1
    }

    $VenvPython = Join-Path $ProjectRoot "backend\.venv\Scripts\python.exe"
    if (-not (Test-Path $VenvPython)) {
        Write-Warning "Python virtual environment not found at backend\.venv; desktop will try system Python for stdio_worker."
    }
}

$FrontendJob = $null
$DesktopJob = $null

try {
    if ($WebOnly -and -not $Desktop) {
        $env:VITE_ENGINE_MODE = "browser"
    }

    if (Test-TcpPort -TargetHost "localhost" -Port 5173) {
        Write-Host "[1/2] Reusing running Vite Frontend on http://localhost:5173 ." -ForegroundColor Green
    } else {
        Write-Host "[1/2] Starting Vite Frontend on http://localhost:5173 ..." -ForegroundColor Green
        $FrontendJob = Start-Process -FilePath "npm.cmd" -ArgumentList "run", "dev" -WorkingDirectory $WebDir -NoNewWindow -PassThru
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

        Write-Host "[2/2] Launching XakuGraph Desktop ($DesktopExe)..." -ForegroundColor Green
        $DesktopJob = Start-Process -FilePath $DesktopExe -WorkingDirectory $ProjectRoot -PassThru
    }

    Write-Host "`n==========================================================" -ForegroundColor Cyan
    Write-Host "  XakuGraph is live:" -ForegroundColor Green
    if ($LaunchDesktop) {
        Write-Host "  - Desktop App:   XakuGraph Native (Rust IPC + Persistent Python Worker)" -ForegroundColor White
    } else {
        Write-Host "  - Web Mode:      Standalone Browser WASM Engine (Zero Server)" -ForegroundColor White
    }
    Write-Host "  - Web Studio:    http://localhost:5173" -ForegroundColor White
    Write-Host "==========================================================" -ForegroundColor Cyan
    Write-Host "Close the desktop window or press [Ctrl+C] to stop.`n" -ForegroundColor Yellow

    while ($true) {
        Start-Sleep -Seconds 1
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
    Write-Host "`n[Stopping] Terminating XakuGraph processes..." -ForegroundColor Yellow
    foreach ($proc in @($DesktopJob, $FrontendJob)) {
        if ($proc -and -not $proc.HasExited) {
            & taskkill /PID $proc.Id /T /F 2>$null | Out-Null
        }
    }
    Write-Host "[Stopped] Processes shut down cleanly." -ForegroundColor Green
}
