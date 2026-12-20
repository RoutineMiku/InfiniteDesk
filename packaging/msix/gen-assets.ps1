# gen-assets.ps1 - generate MSIX tile assets and Partner Center listing logo from brand icon.
# ASCII-only on purpose (PowerShell 5.1 reads BOM-less scripts as ANSI).
param(
  [string]$Root = (Join-Path $PSScriptRoot '..\..'),
  [string]$OutDir = (Join-Path $PSScriptRoot 'Assets'),
  [string]$StoreDir = ''
)
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Drawing

$Root = (Resolve-Path $Root).Path
$srcPath = Join-Path $Root 'brand\infinitedesk-1024.png'
$src = [System.Drawing.Bitmap]::FromFile($srcPath)
$bg = [System.Drawing.ColorTranslator]::FromHtml('#6A4CE8')

function New-Canvas([int]$w, [int]$h, [System.Drawing.Color]$fill) {
  $bmp = New-Object System.Drawing.Bitmap $w, $h, ([System.Drawing.Imaging.PixelFormat]::Format32bppArgb)
  $g = [System.Drawing.Graphics]::FromImage($bmp)
  $g.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
  $g.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::HighQuality
  $g.PixelOffsetMode = [System.Drawing.Drawing2D.PixelOffsetMode]::HighQuality
  $g.CompositingQuality = [System.Drawing.Drawing2D.CompositingQuality]::HighQuality
  $attr = New-Object System.Drawing.Imaging.ImageAttributes
  $attr.SetWrapMode([System.Drawing.Drawing2D.WrapMode]::TileFlipXY)
  if ($fill.A -gt 0) { $g.Clear($fill) } else { $g.Clear([System.Drawing.Color]::Transparent) }
  return @{ bmp = $bmp; g = $g; attr = $attr }
}

function Save-Icon([int]$w, [int]$h, [double]$padRatio, [bool]$useBg, [string]$outPath) {
  $c = New-Canvas $w $h $(if ($useBg) { $bg } else { [System.Drawing.Color]::Transparent })
  $side = [Math]::Min($w, $h) * (1.0 - 2.0 * $padRatio)
  $x = [int][Math]::Round(($w - $side) / 2.0)
  $y = [int][Math]::Round(($h - $side) / 2.0)
  $dest = New-Object System.Drawing.Rectangle $x, $y, ([int]$side), ([int]$side)
  $c.g.DrawImage($src, $dest, 0, 0, $src.Width, $src.Height, [System.Drawing.GraphicsUnit]::Pixel, $c.attr)
  $c.g.Dispose(); $c.attr.Dispose()
  $c.bmp.Save($outPath, [System.Drawing.Imaging.ImageFormat]::Png)
  $c.bmp.Dispose()
}

function Save-Wide([int]$w, [int]$h, [double]$iconRatio, [string]$outPath) {
  $c = New-Canvas $w $h $bg
  $side = [Math]::Min($w, $h) * $iconRatio
  $x = [int][Math]::Round(($w - $side) / 2.0)
  $y = [int][Math]::Round(($h - $side) / 2.0)
  $dest = New-Object System.Drawing.Rectangle $x, $y, ([int]$side), ([int]$side)
  $c.g.DrawImage($src, $dest, 0, 0, $src.Width, $src.Height, [System.Drawing.GraphicsUnit]::Pixel, $c.attr)
  $c.g.Dispose(); $c.attr.Dispose()
  $c.bmp.Save($outPath, [System.Drawing.Imaging.ImageFormat]::Png)
  $c.bmp.Dispose()
}

if (-not (Test-Path $OutDir)) { New-Item -ItemType Directory -Path $OutDir -Force | Out-Null }
$OutDir = (Resolve-Path $OutDir).Path

# 50x50 store logo
Save-Icon 50 50 0.04 $false (Join-Path $OutDir 'StoreLogo.png')
Save-Icon 100 100 0.04 $false (Join-Path $OutDir 'StoreLogo.scale-200.png')
# 44x44 app list / taskbar logo
Save-Icon 44 44 0.04 $false (Join-Path $OutDir 'Square44x44Logo.png')
Save-Icon 88 88 0.04 $false (Join-Path $OutDir 'Square44x44Logo.scale-200.png')
Save-Icon 176 176 0.04 $false (Join-Path $OutDir 'Square44x44Logo.scale-400.png')
# 150x150 medium tile (brand background is supplied by VisualElements BackgroundColor, icon has rounded corners)
Save-Icon 150 150 0.12 $true (Join-Path $OutDir 'Square150x150Logo.png')
Save-Icon 300 300 0.12 $true (Join-Path $OutDir 'Square150x150Logo.scale-200.png')
# 310x150 wide tile
Save-Wide 310 150 0.62 (Join-Path $OutDir 'Wide310x150Logo.png')
Save-Wide 620 300 0.62 (Join-Path $OutDir 'Wide310x150Logo.scale-200.png')
# 310x310 large tile
Save-Icon 310 310 0.22 $true (Join-Path $OutDir 'Square310x310Logo.png')
Save-Icon 620 620 0.22 $true (Join-Path $OutDir 'Square310x310Logo.scale-200.png')

if ($StoreDir -ne '') {
  if (-not (Test-Path $StoreDir)) { New-Item -ItemType Directory -Path $StoreDir -Force | Out-Null }
  Save-Icon 300 300 0.18 $true (Join-Path $StoreDir 'StoreLogo-300x300.png')
}

$src.Dispose()
Write-Output "assets written to $OutDir"
