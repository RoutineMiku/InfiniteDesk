# 从整屏截图中裁出右下角托盘区（输入法指示器）
param(
  [string]$In = "$PSScriptRoot\..\.workbuddy\ime-wubi.png",
  [string]$Out = "$PSScriptRoot\..\.workbuddy\ime-tray.png"
)
Add-Type -AssemblyName System.Drawing
$src = [System.Drawing.Bitmap]::FromFile($In)
$w = 500; $h = 70
$crop = New-Object System.Drawing.Bitmap $w, $h
$g = [System.Drawing.Graphics]::FromImage($crop)
$g.DrawImage($src, (New-Object System.Drawing.Rectangle 0,0,$w,$h), (New-Object System.Drawing.Rectangle ($src.Width - $w), ($src.Height - $h - 2), $w, $h), [System.Drawing.GraphicsUnit]::Pixel)
$g.Dispose()
$crop.Save($Out, [System.Drawing.Imaging.ImageFormat]::Png)
$crop.Dispose(); $src.Dispose()
Write-Output ("saved " + $Out)
