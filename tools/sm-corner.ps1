# Probe: sample the Start menu's top-left corner to tell rounded vs square edges,
# and run it with/without the 'system' style applied.
param([string]$OutDir = "$env:TEMP\smcorner")
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Drawing
Add-Type -AssemblyName System.Windows.Forms

$root = Split-Path -Parent $PSScriptRoot
$sm = Join-Path $root 'native\startmenu.ps1'
if (-not (Test-Path $OutDir)) { New-Item -ItemType Directory -Path $OutDir | Out-Null }

function Grab([string]$name) {
  $b = [System.Windows.Forms.Screen]::PrimaryScreen.Bounds
  $bmp = New-Object System.Drawing.Bitmap $b.Width, $b.Height
  $g = [System.Drawing.Graphics]::FromImage($bmp)
  $g.CopyFromScreen($b.Location, [System.Drawing.Point]::Empty, $b.Size)
  $p = Join-Path $OutDir ($name + '.png')
  $bmp.Save($p)
  # horizontal scan across the presumed top-left corner of the menu
  $line = @()
  for ($x = 384; $x -le 404; $x += 2) {
    $c = $bmp.GetPixel($x, 141)
    $line += ("x={0}:{1:X2}{2:X2}{3:X2}" -f $x, $c.R, $c.G, $c.B)
  }
  $g.Dispose(); $bmp.Dispose()
  Write-Host ("  {0}" -f ($line -join ' '))
  Write-Host ("  saved $p")
}

function Open-Menu {
  $sh = New-Object -ComObject WScript.Shell
  $sh.SendKeys('^{ESC}')
  Start-Sleep -Seconds 3
}

function Restart-Menu {
  Get-Process -Name 'StartMenuExperienceHost' -ErrorAction SilentlyContinue | Stop-Process -Force
  Start-Sleep -Seconds 4
}

Write-Host '=== A: fresh menu process, nothing applied ==='
Restart-Menu
Open-Menu
Grab 'A-fresh'
$sh = New-Object -ComObject WScript.Shell; $sh.SendKeys('^{ESC}'); Start-Sleep -Seconds 1

Write-Host '=== B: apply style=system (new code: should be a no-op) ==='
& powershell -NoProfile -ExecutionPolicy Bypass -File $sm -Action apply -Style system -Alpha 158 -Tint '#F5F3FA' -Corner default -Border auto -Theme auto | Out-Null
Start-Sleep -Milliseconds 800
Open-Menu
Grab 'B-system'
$sh = New-Object -ComObject WScript.Shell; $sh.SendKeys('^{ESC}'); Start-Sleep -Seconds 1

Write-Host '=== C: apply style=system again after a menu process restart ==='
Restart-Menu
& powershell -NoProfile -ExecutionPolicy Bypass -File $sm -Action apply -Style system -Alpha 158 -Tint '#F5F3FA' -Corner default -Border auto -Theme auto | Out-Null
Start-Sleep -Milliseconds 800
Open-Menu
Grab 'C-system-fresh'
$sh = New-Object -ComObject WScript.Shell; $sh.SendKeys('^{ESC}'); Start-Sleep -Seconds 1
