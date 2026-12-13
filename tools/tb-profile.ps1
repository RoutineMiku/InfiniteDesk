# Decisive taskbar test: print a vertical color profile across the taskbar edge.
# If the taskbar is truly transparent, the colors continue smoothly from the
# wallpaper into the taskbar area; if it is opaque, there is a hard jump.
param([int]$X = 1500, [int]$Y0 = 1010, [int]$Y1 = 1079)
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Drawing
Add-Type -AssemblyName System.Windows.Forms

$script = Join-Path (Split-Path -Parent $PSScriptRoot) 'native\taskbar.ps1'

function Get-Profile {
  $b = [System.Windows.Forms.Screen]::PrimaryScreen.Bounds
  $bmp = New-Object System.Drawing.Bitmap $b.Width, $b.Height
  $g = [System.Drawing.Graphics]::FromImage($bmp)
  $g.CopyFromScreen($b.Location, [System.Drawing.Point]::Empty, $b.Size)
  $rows = @()
  for ($y = $Y0; $y -le $Y1; $y += 3) {
    $c = $bmp.GetPixel($X, $y)
    $rows += [pscustomobject]@{ y = $y; hex = ('{0:X2}{1:X2}{2:X2}' -f $c.R, $c.G, $c.B) }
  }
  $g.Dispose(); $bmp.Dispose()
  $rows
}

function Run($style, $alpha, $label) {
  & powershell -NoProfile -ExecutionPolicy Bypass -File $script -Action apply -Style $style -Alpha $alpha | Out-Null
  Start-Sleep -Seconds 2
  & powershell -NoProfile -ExecutionPolicy Bypass -File $script -Action apply -Style $style -Alpha $alpha | Out-Null
  Start-Sleep -Seconds 2
  Write-Host "=== $label (style=$style alpha=$alpha) ==="
  Get-Profile | ForEach-Object { Write-Host ("  y={0,4}  {1}" -f $_.y, $_.hex) }
}

Run 'opaque' 255 'OPAQUE'
Run 'clear' 0 'CLEAR alpha=0 (fully transparent)'
Run 'clear' 0 'CLEAR alpha=0 (second pass)'
