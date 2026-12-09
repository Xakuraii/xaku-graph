<#
.SYNOPSIS
    Fast Windows x64 Desktop distribution builder for XakuGraph (Setup .exe + Portable .zip + SHA256SUMS.txt).

.DESCRIPTION
    Packages versioned Windows x64 Desktop release artifacts directly into dist/v<Version>/
    without running slow full-monorepo test suites or duplicate web landing builds by default.

    Optional switches:
      -Force        Replace an existing dist/v<Version>/ directory intentionally
      -WithTests    Run scripts/check.ps1 and scripts/test.ps1 before packaging
      -RebuildWasm  Force rebuilding crates/xakugraph-wasm even if web/src/wasm/pkg/ exists
      -Clean        Pass --clean to PyInstaller instead of using cached Python worker analysis

    Never pushes Git tags or uploads artifacts to GitHub automatically.

.EXAMPLE
    .\scripts\release.ps1 -Version "1.0.0"
#>
[CmdletBinding()]
param(
    [Parameter(Mandatory = $true)]
    [string]$Version,

    [switch]$Force,

    [switch]$WithTests,

    [switch]$RebuildWasm,

    [switch]$Clean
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
    Write-Host "  XakuGraph Desktop Release Builder  |  v$Version (win-x64)" -ForegroundColor Cyan
    Write-Host "==========================================================" -ForegroundColor Cyan

    $TotalStages = if ($WithTests) { 6 } else { 5 }
    $Stage = 1

    # Stage 1: Validate requested SemVer & manifest parity
    Write-Stage ($Stage++) $TotalStages "Validating SemVer '$Version' across project manifests..."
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
    Write-Host "All 7 manifests match v$Version." -ForegroundColor Green

    # Stage 2: Overwrite guard & toolchain check
    Write-Stage ($Stage++) $TotalStages "Checking overwrite guard and build toolchain..."
    if ((Test-Path $ReleaseDir) -and -not $Force) {
        throw "Release output directory '$ReleaseDir' already exists. Pass -Force to intentionally rebuild v$Version without silent overwrites."
    }
    foreach ($tool in @("node", "npm", "cargo", "uv")) {
        if (-not (Get-Command $tool -ErrorAction SilentlyContinue)) {
            throw "Required build dependency '$tool' is not available on PATH."
        }
    }
    $PythonExe = Join-Path $BackendDir ".venv\Scripts\python.exe"
    if (-not (Test-Path $PythonExe)) {
        throw "Backend Python 3.12 virtualenv missing at '$PythonExe'."
    }
    if (-not ((Get-Command cargo-tauri -ErrorAction SilentlyContinue) -or (Get-Command npx -ErrorAction SilentlyContinue))) {
        throw "Neither cargo-tauri nor npx @tauri-apps/cli is available."
    }

    if (Test-Path $StagingRoot) {
        Remove-Item -Recurse -Force $StagingRoot
    }
    New-Item -ItemType Directory -Force -Path $StagingRoot | Out-Null

    # Optional checks/tests only when explicitly requested
    if ($WithTests) {
        Write-Stage ($Stage++) $TotalStages "Running lint & automated test suites (-WithTests)..."
        Invoke-Checked { & (Join-Path $PSScriptRoot "check.ps1") } "Quality & lint checks failed"
        Invoke-Checked { & (Join-Path $PSScriptRoot "test.ps1") } "Automated test suite failed"
    }

    # Build Desktop binary, PyInstaller onedir worker & Windows NSIS Setup
    Write-Stage ($Stage++) $TotalStages "Building Desktop executable, Python worker runtime, and NSIS Setup..."
    if (Test-Path $NsisBundleDir) {
        Get-ChildItem $NsisBundleDir -Filter "*.exe" -ErrorAction SilentlyContinue | Remove-Item -Force
    }
    $PkgArgs = @{}
    if ($RebuildWasm) { $PkgArgs["RebuildWasm"] = $true }
    if ($Clean) { $PkgArgs["Clean"] = $true }
    Invoke-Checked { & (Join-Path $PSScriptRoot "package-desktop.ps1") @PkgArgs } "Desktop NSIS packaging failed"

    $GeneratedSetup = Get-ChildItem $NsisBundleDir -Filter "*.exe" -ErrorAction SilentlyContinue |
        Sort-Object LastWriteTime -Descending |
        Select-Object -First 1
    if (-not $GeneratedSetup) {
        throw "NSIS installer .exe was not produced under '$NsisBundleDir'."
    }
    $FinalSetupName = "XakuGraph_${Version}_x64_Setup.exe"
    $StagedSetupPath = Join-Path $StagingRoot $FinalSetupName
    Copy-Item -Force $GeneratedSetup.FullName $StagedSetupPath

    $LeakedLanding = Get-ChildItem (Join-Path $WebDir "dist\assets") -Filter "LandingPage*" -ErrorAction SilentlyContinue
    if ($LeakedLanding) {
        throw "LandingPage bundle leaked into Desktop frontend dist: $($LeakedLanding.Name -join ', ')"
    }

    # Assemble Portable ZIP (with .portable marker & isolated ./data policy)
    Write-Stage ($Stage++) $TotalStages "Assembling and verifying Windows x64 Portable archive..."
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
Parent Brand: Xaku Projects (Apache-2.0 License)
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
    Get-FileHash XakuGraph_${Version}_x64_Setup.exe -Algorithm SHA256
    Get-FileHash XakuGraph_${Version}_x64_Portable.zip -Algorithm SHA256
"@ | Set-Content -Encoding UTF8 (Join-Path $PortableStageDir "README.txt")

    $ForbiddenFiles = Get-ChildItem -Recurse $PortableStageDir -File | Where-Object {
        $_.Name -match '\.(msi|db|sqlite|sqlite3|env|pem|key)$' -or
        $_.FullName -match '\\(\.venv|__pycache__|uploads|processed)\\'
    }
    if ($ForbiddenFiles) {
        $badList = ($ForbiddenFiles | ForEach-Object { $_.FullName }) -join "`n"
        throw "Forbidden files detected inside Portable distribution:`n$badList"
    }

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

    foreach ($artifact in @($StagedSetupPath, $StagedPortableZip)) {
        if (-not (Test-Path $artifact)) {
            throw "Missing release artifact: $artifact"
        }
        $len = (Get-Item $artifact).Length
        if ($len -lt 10000000) {
            throw "Release artifact '$artifact' appears unexpectedly small ($len bytes)."
        }
    }
    Remove-Item -Recurse -Force $PortableStageDir

    # Generate SHA-256 checksums & publish to dist/v<Version>/
    Write-Stage ($Stage++) $TotalStages "Generating SHA256SUMS.txt and publishing to $ReleaseDir..."
    $ChecksumLines = @()
    foreach ($fileName in @($FinalSetupName, $FinalPortableName)) {
        $fullPath = Join-Path $StagingRoot $fileName
        $hash = (Get-FileHash -Path $fullPath -Algorithm SHA256).Hash.ToLowerInvariant()
        $ChecksumLines += "$hash  $fileName"
    }
    $StagedChecksums = Join-Path $StagingRoot "SHA256SUMS.txt"
    $ChecksumLines | Set-Content -Encoding ASCII $StagedChecksums

    if ((Test-Path $ReleaseDir) -and $Force) {
        Remove-Item -Recurse -Force $ReleaseDir
    }
    New-Item -ItemType Directory -Force -Path $ReleaseDir | Out-Null
    Copy-Item -Force $StagedSetupPath (Join-Path $ReleaseDir $FinalSetupName)
    Copy-Item -Force $StagedPortableZip (Join-Path $ReleaseDir $FinalPortableName)
    Copy-Item -Force $StagedChecksums (Join-Path $ReleaseDir "SHA256SUMS.txt")
    Remove-Item -Recurse -Force $StagingRoot

    Write-Host ""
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
    Write-Host "XakuGraph v$Version dist ready in dist/v$Version/." -ForegroundColor Green
} catch {
    Write-Host ""
    Write-Host "RELEASE FAILED: $_" -ForegroundColor Red
    if (Test-Path $StagingRoot) {
        Remove-Item -Recurse -Force $StagingRoot -ErrorAction SilentlyContinue
    }
    exit 1
}
