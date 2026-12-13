# Taskbar material sampling: apply each style and sample the taskbar area's real pixels.
# Usage: powershell -NoProfile -ExecutionPolicy Bypass -File tools\tb-sample2.ps1
param(
  [int]$X = 1400, [int]$Y = 1046, [int]$W = 250, [int]$H = 28
)
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Drawing
Add-Type -AssemblyName System.Windows.Forms

$script = Join-Path (Split-Path -Parent $PSScriptRoot) 'native\taskbar.ps1'

function Get-AvgColor {
  $b = [System.Windows.Forms.Screen]::PrimaryScreen.Bounds
  $bmp = New-Object System.Drawing.Bitmap $b.Width, $b.Height
  $g = [System.Drawing.Graphics]::FromImage($bmp)
  $g.CopyFromScreen($b.Location, [System.Drawing.Point]::Empty, $b.Size)
  $sum = 0; $n = 0; $min = 255; $max = 0
  for ($i = $X; $i -lt ($X + $W); $i += 3) {
    for ($j = $Y; $j -lt ($Y + $H); $j += 3) {
      $c = $bmp.GetPixel($i, $j)
      $sum += ($c.R + $c.G + $c.B) / 3
      if (($c.R + $c.G + $c.B) / 3 -lt $min) { $min = ($c.R + $c.G + $c.B) / 3 }
      if (($c.R + $c.G + $c.B) / 3 -gt $max) { $max = ($c.R + $c.G + $c.B) / 3 }
      $n++
    }
  }
  $g.Dispose(); $bmp.Dispose()
  [pscustomobject]@{ avg = [math]::Round($sum / $n, 1); min = [math]::Round($min, 1); max = [math]::Round($max, 1) }
}

function Run($style, $alpha) {
  $r = & powershell -NoProfile -ExecutionPolicy Bypass -File $script -Action apply -Style $style -Alpha $alpha
  Start-Sleep -Seconds 2
  $r2 = & powershell -NoProfile -ExecutionPolicy Bypass -File $script -Action apply -Style $style -Alpha $alpha
  Start-Sleep -Seconds 2
  $s = Get-AvgColor
  Write-Host ("{0,-8} alpha={1,-4} avg={2,7} min={3,6} max={4,6}" -f $style, $alpha, $s.avg, $s.min, $s.max)
}

Write-Host ("sample rect = {0},{1} {2}x{3}" -f $X, $Y, $W, $H)
Run 'opaque' 255
Run 'clear' 0
Run 'clear' 25
Run 'acrylic' 64
Run 'acrylic' 180
Run 'blur' 128
Run 'opaque' 255
