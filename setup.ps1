# Installs everything the studio needs into its own folder. Safe to run again after an update.
# System tools (uv, Node.js, FFmpeg) are installed with winget only after you agree.
$ErrorActionPreference = 'Stop'
Set-Location $PSScriptRoot

function Assert-Tool($Command, $Package, $Name) {
    if (Get-Command $Command -ErrorAction SilentlyContinue) { return }
    $answer = Read-Host "$Name is missing. Install it now with winget? [Y/n]"
    if ($answer -match '^[nN]') { throw "$Name is required. Install it, then run setup.ps1 again." }
    winget install --id $Package -e --accept-source-agreements --accept-package-agreements
    $env:Path = [Environment]::GetEnvironmentVariable('Path', 'Machine') + ';' + [Environment]::GetEnvironmentVariable('Path', 'User')
    if (-not (Get-Command $Command -ErrorAction SilentlyContinue)) { throw "$Name was installed, but this window cannot see it yet. Open a new window and run setup.ps1 again." }
}
function Invoke-Step($Name, [scriptblock]$Block) {
    Write-Host "`n$Name" -ForegroundColor Cyan
    & $Block
    if ($LASTEXITCODE) { throw "$Name failed (exit code $LASTEXITCODE)." }
}

try {
    Assert-Tool 'uv' 'astral-sh.uv' 'uv (Python manager)'
    Assert-Tool 'node' 'OpenJS.NodeJS.LTS' 'Node.js'
    if ([version](node --version).TrimStart('v') -lt [version]'22.12.0') { throw 'Node.js 22.12 or newer is required. Update it, then run setup.ps1 again.' }
    Assert-Tool 'ffmpeg' 'Gyan.FFmpeg' 'FFmpeg'
    if (-not (Test-Path 'backend\.venv\Scripts\python.exe')) {
        Invoke-Step 'Creating the Python environment' { uv venv --python 3.12 backend\.venv }
    }
    Invoke-Step 'Installing the backend' { uv pip install --python backend\.venv\Scripts\python.exe -r backend\requirements.lock }
    Invoke-Step 'Installing the interface' { npm ci --prefix frontend --no-audit --no-fund }
    Invoke-Step 'Building the interface' { npm run build --prefix frontend }
    # Skipped when the right version is in place: another program may hold its files open.
    $wanted = (Get-Content 'desktop\package.json' -Raw | ConvertFrom-Json).devDependencies.electron
    $dist = 'desktop\node_modules\electron\dist'
    if (-not ((Test-Path "$dist\electron.exe") -and (Test-Path "$dist\version") -and (Get-Content "$dist\version" -Raw).Trim() -eq $wanted)) {
        Invoke-Step 'Installing the desktop window' { npm ci --prefix desktop --no-audit --no-fund }
        Invoke-Step 'Downloading the desktop window program' { node desktop\node_modules\electron\install.js }
    }
    Write-Host "`nReady. Open start.cmd, then choose your models in Model Manager." -ForegroundColor Green
} catch {
    Write-Host "`nSetup stopped: $($_.Exception.Message)" -ForegroundColor Red
    exit 1
}
