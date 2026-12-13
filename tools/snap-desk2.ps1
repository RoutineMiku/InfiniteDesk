param([string]$Out = 'C:\Users\15656\Desktop\infinitedesk\.workbuddy\desk2.png')
# snap-desk2.ps1 — 最小化所有窗口后截桌面
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Drawing
Add-Type -AssemblyName System.Windows.Forms
(New-Object -ComObject Shell.Application).MinimizeAll()
Start-Sleep -Milliseconds 900
$b = [System.Windows.Forms.Screen]::PrimaryScreen.Bounds
$bmp = New-Object System.Drawing.Bitmap $b.Width, $b.Height
$g = [System.Drawing.Graphics]::FromImage($bmp)
$g.CopyFromScreen($b.Location, [System.Drawing.Point]::Empty, $b.Size)
$g.Dispose()
$bmp.Save($Out, [System.Drawing.Imaging.ImageFormat]::Png)
foreach ($x in 120, 420, 960, 1500) {
  $p = $bmp.GetPixel($x, 1040); Write-Host ("bar {0}:{1:X2}{2:X2}{3:X2}" -f $x, $p.R, $p.G, $p.B)
}
$p2 = $bmp.GetPixel(960, 500); Write-Host ("wall {0:X2}{1:X2}{2:X2}" -f $p2.R, $p2.G, $p2.B)
$bmp.Dispose()
Write-Host $Out
