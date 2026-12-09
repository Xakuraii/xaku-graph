<#
.SYNOPSIS
    Unified production build, verification, and release packaging script for XakuGraph (Windows x64).

.DESCRIPTION
    Orchestrates version validation, automated checks and tests, WASM & web production builds,
    PyInstaller onedir Python worker bundling, Tauri NSIS Setup generation, Portable ZIP assembly,
    SHA-256 checksum generation, and verification into dist/v<Version>/.

    Never pushes Git tags or uploads artifacts to GitHub automatically.

.EXAMPLE
    .\scripts\release.ps1 -Version "1.0.0"
#>
[CmdletBinding()]
param(
    [Parameter(Mandatory = $true)]
    [string]$Version,

    [switch]$Force,

    [switch]$SkipTests
)

$ErrorActionPreference = "Stop"

$RepoRoot = Split-Path -Parent $PSScriptRoot
Set-Location $RepoRoot

$StagingRoot = Join-Path $RepoRoot "target\release-staging\v$Version"
$ReleaseDir = Join-Path $RepoRoot "dist\v$Version"
$WebDir = Join-Path $RepoRoot "web"
$BackendDir = Join-Path $RepoRoot "backend"
$TargetReleaseDir = Join-Path $RepoRoot "target\release"
$NsisBundleDir = Join-Path $TargetReleaseDir "bundle\nsis"

function Write-Stage {
    param([int]$Index, [int]$Total, [string]$Title)
    Write-Host ""
    Write-Host "[$Index/$Total] $Title" -ForegroundColor Cyan
}

function Format-DecimalMb {
    param([long]$Bytes)
    if ($Bytes -ge 1000000000) {
        return ("{0:N2} GB" -f ($Bytes / 1000000000.0))
    }
    return ("{0:N2} MB" -f ($Bytes / 1000000.0))
}

function Invoke-Checked {
    param([scriptblock]$Action, [string]$FailureMessage)
    & $Action
    if ($LASTEXITCODE -ne 0) {
        throw "$FailureMessage (exit code $LASTEXITCODE)"
    }
}

try {
    Write-Host "==========================================================" -ForegroundColor Cyan
    Write-Host "  XakuGraph Desktop Release Pipeline  |  v$Version (win-x64)" -ForegroundColor Cyan
    Write-Host "==========================================================" -ForegroundColor Cyan

    # Stage 1: Validate requested SemVer and consistency across all manifests
    Write-Stage 1 14 "Validating release version '$Version' across project manifests..."
    if ($Version -notmatch '^\d+\.\d+\.\d+(-[0-9A-Za-z.-]+)?$') {
        throw "Invalid SemVer format '$Version'. Expected X.Y.Z or X.Y.Z-prerelease."
    }

    $ManifestVersions = @{}
    $TauriConf = Get-Content (Join-Path $RepoRoot "desktop\src-tauri\tauri.conf.json") -Raw | ConvertFrom-Json
    $ManifestVersions["desktop/src-tauri/tauri.conf.json"] = [string]$TauriConf.version

    $WebPkg = Get-Content (Join-Path $WebDir "package.json") -Raw | ConvertFrom-Json
    $ManifestVersions["web/package.json"] = [string]$WebPkg.version

    foreach ($tomlRel in @("desktop\src-tauri\Cargo.toml", "crates\xakugraph-core\Cargo.toml", "crates\xakugraph-wasm\Cargo.toml", "backend\pyproject.toml")) {
        $raw = Get-Content (Join-Path $RepoRoot $tomlRel) -Raw
        if ($raw -match '(?m)^version\s*=\s*"([^"]+)"') {
            $ManifestVersions[$tomlRel.Replace("\", "/")] = $matches[1]
        } else {
            throw "Could not parse version in $tomlRel"
        }
    }

    $ConfigPy = Get-Content (Join-Path $BackendDir "app\core\config.py") -Raw
    if ($ConfigPy -match 'VERSION:\s*str\s*=\s*"([^"]+)"') {
        $ManifestVersions["backend/app/core/config.py"] = $matches[1]
    } else {
        throw "Could not parse VERSION in backend/app/core/config.py"
    }

    $Conflicts = $ManifestVersions.GetEnumerator() | Where-Object { $_.Value -ne $Version }
    if ($Conflicts) {
        $detail = ($Conflicts | ForEach-Object { "  - $($_.Key): $($_.Value) (expected $Version)" }) -join "`n"
        throw "Version conflict detected! Update all manifests to '$Version' before releasing:`n$detail"
    }
    Write-Host "All 7 project manifests match version $Version." -ForegroundColor Green

    # Stage 2: Validate repository state & non-destructive dist guard
    Write-Stage 2 14 "Validating repository state and release directory guard..."
    $Branch = (& git rev-parse --abbrev-ref HEAD 2>$null)
    if ($Branch) {
        Write-Host "Git branch: $Branch" -ForegroundColor Gray
    }
    if ((Test-Path $ReleaseDir) -and -not $Force) {
        throw "Release output directory '$ReleaseDir' already exists. Pass -Force to intentionally rebuild v$Version without silent overwrites."
    }

    if (Test-Path $StagingRoot) {
        Remove-Item -Recurse -Force $StagingRoot
    }
    New-Item -ItemType Directory -Force -Path $StagingRoot | Out-Null

    # Stage 3: Validate required build toolchain dependencies
    Write-Stage 3 14 "Validating required build tools (Node, npm, Cargo, Rust, Python, uv, Tauri CLI)..."
    foreach ($tool in @("node", "npm", "cargo", "uv")) {
        if (-not (Get-Command $tool -ErrorAction SilentlyContinue)) {
            throw "Required build dependency '$tool' is not available on PATH."
        }
    }
    $PythonExe = Join-Path $BackendDir ".venv\Scripts\python.exe"
    if (-not (Test-Path $PythonExe)) {
        throw "Backend Python 3.12 virtualenv missing at '$PythonExe'."
    }
    $HasTauri = (Get-Command cargo-tauri -ErrorAction SilentlyContinue) -or (Get-Command npx -ErrorAction SilentlyContinue)
    if (-not $HasTauri) {
        throw "Neither cargo-tauri nor npx @tauri-apps/cli is available."
    }

    # Stage 4: Run quality checks and automated test suites
    Write-Stage 4 14 "Running repository quality checks and test suites..."
    if (-not $SkipTests) {
        Invoke-Checked { & (Join-Path $PSScriptRoot "check.ps1") } "Quality & lint checks failed"
        Invoke-Checked { & (Join-Path $PSScriptRoot "test.ps1") } "Automated test suite failed"
    } else {
        Write-Warning "Skipping automated test suite because -SkipTests was specified."
    }

    # Stage 5: Build Rust core & WASM bindings
    Write-Stage 5 14 "Building native Rust core (--release --features parallel) & WebAssembly artifacts..."
    Invoke-Checked { cargo build --release -p xakugraph-core --features parallel } "xakugraph-core release build failed"
    if (Get-Command wasm-bindgen -ErrorAction SilentlyContinue) {
        Invoke-Checked { & (Join-Path $PSScriptRoot "build-wasm.ps1") } "WASM build failed"
    } else {
        Write-Warning "wasm-bindgen not installed on PATH; using version-controlled web/src/wasm/pkg/."
    }

    # Stage 6: Verify standalone Web production build (Cloudflare Pages target)
    Write-Stage 6 14 "Verifying standalone Web production build (web/dist)..."
    Push-Location $WebDir
    try {
        Invoke-Checked { npm run lint } "Frontend TypeScript lint failed"
        Invoke-Checked { npm run build:web } "Standalone web build failed"
    } finally {
        Pop-Location
    }

    # Stages 7, 8, 9: Package desktop frontend (--mode desktop), PyInstaller onedir worker, release XakuGraph.exe & NSIS Setup
    Write-Stage 7 14 "Packaging Python onedir worker & verifying sidecar runtime..."
    Write-Stage 8 14 "Building optimized Tauri Desktop executable..."
    Write-Stage 9 14 "Generating Windows x64 NSIS Setup installer..."
    if (Test-Path $NsisBundleDir) {
        Get-ChildItem $NsisBundleDir -Filter "*.exe" -ErrorAction SilentlyContinue | Remove-Item -Force
    }
    Invoke-Checked { & (Join-Path $PSScriptRoot "package-desktop.ps1") -SkipWasm } "Desktop NSIS packaging failed"

    $GeneratedSetup = Get-ChildItem $NsisBundleDir -Filter "*.exe" -ErrorAction SilentlyContinue |
        Sort-Object LastWriteTime -Descending |
        Select-Object -First 1
    if (-not $GeneratedSetup) {
        throw "NSIS installer .exe was not produced under '$NsisBundleDir'."
    }
    $FinalSetupName = "XakuGraph_${Version}_x64_Setup.exe"
    $StagedSetupPath = Join-Path $StagingRoot $FinalSetupName
    Copy-Item -Force $GeneratedSetup.FullName $StagedSetupPath

    # Stage 10: Assemble Portable Edition (one-directory runtime alongside XakuGraph.exe + .portable marker)
    Write-Stage 10 14 "Assembling Windows x64 Portable distribution..."
    $PortableFolderName = "XakuGraph_${Version}_x64_Portable"
    $PortableStageDir = Join-Path $StagingRoot $PortableFolderName
    $PortableRuntimeDir = Join-Path $PortableStageDir "runtime"
    $PortableResourcesDir = Join-Path $PortableStageDir "resources"
    New-Item -ItemType Directory -Force -Path $PortableRuntimeDir, $PortableResourcesDir | Out-Null

    $ReleaseDesktopExe = Join-Path $TargetReleaseDir "xakugraph-desktop.exe"
    if (-not (Test-Path $ReleaseDesktopExe)) {
        throw "Release desktop binary missing at '$ReleaseDesktopExe'."
    }
    Copy-Item -Force $ReleaseDesktopExe (Join-Path $PortableStageDir "XakuGraph.exe")

    $TauriRuntimeDir = Join-Path $RepoRoot "desktop\src-tauri\runtime"
    Copy-Item -Recurse -Force (Join-Path $TauriRuntimeDir "*") $PortableRuntimeDir
    Copy-Item -Force (Join-Path $RepoRoot "LICENSE") (Join-Path $PortableStageDir "LICENSE")
    New-Item -ItemType File -Force -Path (Join-Path $PortableStageDir ".portable") | Out-Null

    @"
XakuGraph Portable Data Policy
==============================
This Portable edition ships with a '.portable' marker beside XakuGraph.exe.
When located in a writable folder, all SQLite databases, uploaded datasets, caches,
and optional AI add-on packs are stored in './data/' inside this Portable folder —
completely isolated from any installed edition under %APPDATA%.

If launched from read-only media or a locked folder, XakuGraph Portable isolates
session storage under '%TEMP%\XakuGraph_Portable_ReadOnly\data' instead of touching
installed-edition user data.
"@ | Set-Content -Encoding UTF8 (Join-Path $PortableResourcesDir "PORTABLE_DATA_POLICY.txt")

    @"
XakuGraph $Version — Windows x64 Portable Edition
=================================================
Parent Brand: Xaku Projects (Apache-2.0 / MIT License)
Repository:   https://github.com/Xakuraii/xaku-graph

Quick Start:
1. Extract the entire '$PortableFolderName' folder to any writable location
   (for example D:\Tools\XakuGraph_Portable). Do NOT run XakuGraph.exe from inside
   the ZIP preview without extracting first.
2. Double-click XakuGraph.exe to launch XakuGraph Desktop directly into the studio.
3. No Python, Node.js, Rust, or administrator privileges are required.

Requirements & Optional Packs:
- Windows 10 or Windows 11 (64-bit x86_64)
- Microsoft Edge WebView2 Runtime (built into modern Windows 11/10; auto-bootstrapped
  when using Setup.exe if missing)
- Optional AI & Vector DB Add-ons (downloadable inside Studio only if needed):
  * Optional AI & UMAP Pack (~220 MB download / ~950 MB disk space)
  * Optional Vector DB Connectors Pack (~75 MB download / ~220 MB disk space)

Security Notice (Unsigned Community Binary):
Release binaries built without paid EV code-signing certificates may trigger a
Windows SmartScreen prompt on first launch. Verify artifact integrity against
SHA256SUMS.txt using:
    certutil -hashfile XakuGraph_${Version}_x64_Setup.exe SHA256
    Get-FileHash XakuGraph_${Version}_x64_Portable.zip -Algorithm SHA256
(Note: SHA-256 checksums verify download integrity and do not replace digital signatures.)
"@ | Set-Content -Encoding UTF8 (Join-Path $PortableStageDir "README.txt")

    $FinalPortableName = "${PortableFolderName}.zip"
    $StagedPortableZip = Join-Path $StagingRoot $FinalPortableName
    Add-Type -AssemblyName System.IO.Compression
    Add-Type -AssemblyName System.IO.Compression.FileSystem
    $ZipCreated = $false
    for ($attempt = 1; $attempt -le 4; $attempt++) {
        try {
            if (Test-Path $StagedPortableZip) { Remove-Item -Force $StagedPortableZip }
            [System.IO.Compression.ZipFile]::CreateFromDirectory(
                $PortableStageDir,
                $StagedPortableZip,
                [System.IO.Compression.CompressionLevel]::Optimal,
                $true
            )
            $ZipCreated = $true
            break
        } catch {
            if ($attempt -eq 4) { throw }
            Write-Warning "Portable archive creation locked on attempt $attempt; retrying in 2s..."
            Start-Sleep -Seconds 2
        }
    }
    if (-not $ZipCreated) { throw "Failed to create Portable ZIP archive." }

    # Stage 11: Verify generated artifacts cleanly (size, contents, zero secrets/MSI, extracted runtime execution)
    Write-Stage 11 14 "Verifying generated Setup installer and Portable ZIP integrity..."
    foreach ($artifact in @($StagedSetupPath, $StagedPortableZip)) {
        if (-not (Test-Path $artifact)) {
            throw "Missing release artifact: $artifact"
        }
        $len = (Get-Item $artifact).Length
        if ($len -lt 10000000) {
            throw "Release artifact '$artifact' appears unexpectedly small ($len bytes)."
        }
    }

    # Ensure zero landing-page chunks leaked into the embedded Desktop frontend bundle.
    $LeakedLanding = Get-ChildItem (Join-Path $WebDir "dist\assets") -Filter "LandingPage*" -ErrorAction SilentlyContinue
    if ($LeakedLanding) {
        throw "LandingPage bundle leaked into Desktop frontend dist: $($LeakedLanding.Name -join ', ')"
    }

    # Ensure zero developer secrets or MSI files slipped into staging or Portable archive.
    $ForbiddenFiles = Get-ChildItem -Recurse $PortableStageDir -File | Where-Object {
        $_.Name -match '\.(msi|db|sqlite|sqlite3|env|pem|key)$' -or
        $_.FullName -match '\\(\.venv|__pycache__|uploads|processed)\\'
    }
    if ($ForbiddenFiles) {
        $badList = ($ForbiddenFiles | ForEach-Object { $_.FullName }) -join "`n"
        throw "Forbidden files detected inside Portable distribution:`n$badList"
    }

    $VerifyExtractDir = Join-Path $StagingRoot "_verify_extract"
    [System.IO.Compression.ZipFile]::ExtractToDirectory($StagedPortableZip, $VerifyExtractDir)
    $ExtractedPortableRoot = Join-Path $VerifyExtractDir $PortableFolderName
    $ExtractedExe = Join-Path $ExtractedPortableRoot "XakuGraph.exe"
    $ExtractedWorker = Join-Path $ExtractedPortableRoot "runtime\xakugraph-worker.exe"
    if (-not (Test-Path $ExtractedExe) -or -not (Test-Path $ExtractedWorker)) {
        throw "Extracted Portable ZIP missing XakuGraph.exe or runtime/xakugraph-worker.exe."
    }

    $PortableProbeData = Join-Path $ExtractedPortableRoot "data"
    $psi = New-Object System.Diagnostics.ProcessStartInfo
    $psi.FileName = $ExtractedWorker
    $psi.WorkingDirectory = (Join-Path $ExtractedPortableRoot "runtime")
    $psi.UseShellExecute = $false
    $psi.RedirectStandardInput = $true
    $psi.RedirectStandardOutput = $true
    $psi.RedirectStandardError = $true
    $psi.CreateNoWindow = $true
    $psi.Environment["XAKUGRAPH_DATA_DIR"] = $PortableProbeData
    $psi.Environment["XAKUGRAPH_RUNTIME_MODE"] = "portable"
    $proc = [System.Diagnostics.Process]::Start($psi)
    try {
        $ready = $proc.StandardOutput.ReadLine() | ConvertFrom-Json
        if ($ready.type -ne "ready") { throw "Extracted portable worker handshake failed." }
        $proc.StandardInput.WriteLine('{"request_id":"v1","method":"health","params":{}}')
        $proc.StandardInput.Flush()
        $healthResp = ($proc.StandardOutput.ReadLine() | ConvertFrom-Json)
        if (-not $healthResp.ok -or $healthResp.result.system_info.runtime_mode -ne "portable") {
            throw "Extracted portable worker failed health/runtime_mode verification."
        }
        $proc.StandardInput.WriteLine('{"request_id":"v2","method":"shutdown","params":{}}')
        $proc.StandardInput.Flush()
        if (-not $proc.WaitForExit(10000)) { $proc.Kill() }
    } finally {
        $proc.Dispose()
    }
    Remove-Item -Recurse -Force $VerifyExtractDir, $PortableStageDir

    # Stage 12: Generate & verify SHA-256 checksums (excluding SHA256SUMS.txt itself)
    Write-Stage 12 14 "Generating and verifying SHA256SUMS.txt..."
    $ChecksumLines = @()
    foreach ($fileName in @($FinalSetupName, $FinalPortableName)) {
        $fullPath = Join-Path $StagingRoot $fileName
        $hash = (Get-FileHash -Path $fullPath -Algorithm SHA256).Hash.ToLowerInvariant()
        $ChecksumLines += "$hash  $fileName"
    }
    $StagedChecksums = Join-Path $StagingRoot "SHA256SUMS.txt"
    $ChecksumLines | Set-Content -Encoding ASCII $StagedChecksums

    foreach ($line in (Get-Content $StagedChecksums)) {
        if ($line -match '^([0-9a-f]{64})\s{2}(.+)$') {
            $expected = $matches[1]
            $targetFile = Join-Path $StagingRoot $matches[2]
            $actual = (Get-FileHash -Path $targetFile -Algorithm SHA256).Hash.ToLowerInvariant()
            if ($actual -ne $expected) {
                throw "Checksum verification mismatch for $($matches[2])!"
            }
        } else {
            throw "Malformed checksum entry: $line"
        }
    }

    # Stage 13: Publish finalized artifacts into versioned dist/ directory & restore web/dist for Cloudflare Pages
    Write-Stage 13 14 "Publishing verified release artifacts to $ReleaseDir..."
    if ((Test-Path $ReleaseDir) -and $Force) {
        Remove-Item -Recurse -Force $ReleaseDir
    }
    New-Item -ItemType Directory -Force -Path $ReleaseDir | Out-Null
    Copy-Item -Force $StagedSetupPath (Join-Path $ReleaseDir $FinalSetupName)
    Copy-Item -Force $StagedPortableZip (Join-Path $ReleaseDir $FinalPortableName)
    Copy-Item -Force $StagedChecksums (Join-Path $ReleaseDir "SHA256SUMS.txt")

    # Restore standalone public Web Edition bundle (landing page + /app workspace) in web/dist/
    Push-Location $WebDir
    try {
        Invoke-Checked { npm run build:web } "Post-package web/dist restore failed"
    } finally {
        Pop-Location
    }

    Remove-Item -Recurse -Force $StagingRoot

    # Stage 14: Print release summary
    Write-Stage 14 14 "Release build summary (local dist/v$Version — not uploaded to GitHub)"
    Write-Host "Output Directory: $ReleaseDir" -ForegroundColor Green
    Get-ChildItem $ReleaseDir -File | Sort-Object Name | ForEach-Object {
        Write-Host ("  - {0,-38} {1,10}" -f $_.Name, (Format-DecimalMb $_.Length)) -ForegroundColor White
    }
    Write-Host ""
    Write-Host "SHA256SUMS.txt:" -ForegroundColor Cyan
    Get-Content (Join-Path $ReleaseDir "SHA256SUMS.txt") | ForEach-Object {
        Write-Host "  $_" -ForegroundColor Gray
    }
    Write-Host ""
    Write-Host "XakuGraph v$Version release artifacts ready cleanly in dist/v$Version/." -ForegroundColor Green
} catch {
    Write-Host ""
    Write-Host "RELEASE FAILED: $_" -ForegroundColor Red
    if (Test-Path $StagingRoot) {
        Remove-Item -Recurse -Force $StagingRoot -ErrorAction SilentlyContinue
    }
    exit 1
}
