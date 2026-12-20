# build-widget-provider.ps1
# Build the Windows 11 Widgets Board native provider (native/widget-provider)
# Output: native\widget-provider\bin\Release\net8.0-windows10.0.19041.0\win-x64\publish\
#
# Requires .NET 8 SDK. This repo keeps a user-local copy at .workbuddy\dotnet\dotnet.exe
# (installed via dotnet-install.ps1); falls back to dotnet.exe on PATH.
param(
    [switch]$SkipSelfTest
)

$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$proj = Join-Path $root 'native\widget-provider\WidgetProvider.csproj'
$publishDir = Join-Path $root 'native\widget-provider\bin\Release\net8.0-windows10.0.19041.0\win-x64\publish'

$dotnet = $null
foreach ($cand in @(
    (Join-Path $root '.workbuddy\dotnet\dotnet.exe'),
    'C:\Users\15656\.workbuddy\dotnet\dotnet.exe',
    'C:\Program Files\dotnet\dotnet.exe',
    'C:\Program Files (x86)\dotnet\dotnet.exe'
)) {
    if (Test-Path $cand) { $dotnet = $cand; break }
}
if (-not $dotnet) {
    $cmd = Get-Command dotnet.exe -ErrorAction SilentlyContinue
    if ($cmd) { $dotnet = $cmd.Source }
}
if (-not $dotnet) {
    throw 'dotnet.exe not found. Install .NET 8 SDK first.'
}

$dotnetRoot = Split-Path -Parent $dotnet
$env:DOTNET_ROOT = $dotnetRoot
$env:Path = "$dotnetRoot;$env:Path"
$env:DOTNET_CLI_UI_LANGUAGE = 'en'
$env:DOTNET_NOLOGO = '1'
$env:DOTNET_CLI_TELEMETRY_OPTOUT = '1'

Write-Host "[widget-provider] dotnet: $dotnet"
& $dotnet --version
if ($LASTEXITCODE -ne 0) { throw 'dotnet --version failed' }

& $dotnet publish $proj -c Release -r win-x64 --self-contained true -v minimal
if ($LASTEXITCODE -ne 0) { throw "dotnet publish failed ($LASTEXITCODE)" }

$exe = Join-Path $publishDir 'WidgetProvider.exe'
if (-not (Test-Path $exe)) { throw "missing publish output: $exe" }

$files = Get-ChildItem $publishDir -Recurse -File
$bytes = ($files | Measure-Object Length -Sum).Sum
Write-Host ("[widget-provider] published {0} files, {1:N1} MB -> {2}" -f $files.Count, ($bytes / 1MB), $publishDir)

if (-not $SkipSelfTest) {
    Write-Host '[widget-provider] running --selftest ...'
    & $exe --selftest
    if ($LASTEXITCODE -ne 0) { throw "selftest failed ($LASTEXITCODE)" }
}
Write-Host '[widget-provider] done.'
