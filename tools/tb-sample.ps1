# 只采样任务栏空白区颜色，不改任何东西（用于逐个材质验收）
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Drawing
Add-Type -AssemblyName System.Windows.Forms
$bounds = [System.Windows.Forms.Screen]::PrimaryScreen.Bounds
$rect = New-Object System.Drawing.Rectangle 0, ($bounds.Height - 50), $bounds.Width, 50
$bmp = New-Object System.Drawing.Bitmap $rect.Width, $rect.Height
$g = [System.Drawing.Graphics]::FromImage($bmp)
$g.CopyFromScreen($rect.Location, [System.Drawing.Point]::Empty, $rect.Size)
$g.Dispose()
$xs = @(30, 300, 700, 1100, 1500, 1750); $vals = @()
foreach ($x in $xs) { if ($x -lt $bmp.Width) { $c = $bmp.GetPixel($x, 25); $vals += ('{0:X2}{1:X2}{2:X2}' -f $c.R, $c.G, $c.B) } }
$bmp.Dispose()
Write-Output ($vals -join ' ')
