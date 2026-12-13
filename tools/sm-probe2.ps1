# Probe: open the real Start menu under different startmenu.ps1 styles and capture it.
param([string]$OutDir = "$env:TEMP\smprobe")
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Drawing
Add-Type -AssemblyName System.Windows.Forms

$root = Split-Path -Parent $PSScriptRoot
$sm = Join-Path $root 'native\startmenu.ps1'
if (-not (Test-Path $OutDir)) { New-Item -ItemType Directory -Path $OutDir | Out-Null }

function Shot([string]$name) {
  $b = [System.Windows.Forms.Screen]::PrimaryScreen.Bounds
  $bmp = New-Object System.Drawing.Bitmap $b.Width, $b.Height
  $g = [System.Drawing.Graphics]::FromImage($bmp)
  $g.CopyFromScreen($b.Location, [System.Drawing.Point]::Empty, $b.Size)
  $p = Join-Path $OutDir ($name + '.png')
  $bmp.Save($p)
  $g.Dispose(); $bmp.Dispose()
  Write-Host "  saved $p"
}

function Probe([string]$style, [int]$alpha) {
  Write-Host "=== style=$style alpha=$alpha ==="
  & powershell -NoProfile -ExecutionPolicy Bypass -File $sm -Action apply -Style $style -Alpha $alpha | Out-Null
  Start-Sleep -Milliseconds 800
  & powershell -NoProfile -ExecutionPolicy Bypass -File $sm -Action winkey | Out-Null
  Start-Sleep -Seconds 3
  Shot ("sm-" + $style + "-" + $alpha)
  & powershell -NoProfile -ExecutionPolicy Bypass -File $sm -Action winkey | Out-Null
  Start-Sleep -Seconds 1
}

# baseline: nothing applied, menu opened as-is
Write-Host "=== baseline (no style applied) ==="
& powershell -NoProfile -ExecutionPolicy Bypass -File $sm -Action winkey | Out-Null
Start-Sleep -Seconds 3
Shot 'sm-baseline'
& powershell -NoProfile -ExecutionPolicy Bypass -File $sm -Action winkey | Out-Null
Start-Sleep -Seconds 1

Probe 'system' 62
Probe 'mica' 62
Probe 'acrylic' 180
Probe 'clear' 62
Probe 'opaque' 62
