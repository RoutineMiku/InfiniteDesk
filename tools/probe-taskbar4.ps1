# probe-taskbar4.ps1 — TaskbarAcrylicOpacity 0..100 与壁纸的同列像素对比
$ErrorActionPreference = 'Continue'
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8
Add-Type -AssemblyName System.Drawing
Add-Type -AssemblyName System.Windows.Forms

$ADV = 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Explorer\Advanced'
(New-Object -ComObject Shell.Application).MinimizeAll()
Start-Sleep -Milliseconds 700

function Shot {
  $b = [System.Windows.Forms.Screen]::PrimaryScreen.Bounds
  $bmp = New-Object System.Drawing.Bitmap $b.Width, $b.Height
  $g = [System.Drawing.Graphics]::FromImage($bmp); $g.CopyFromScreen($b.Location, [System.Drawing.Point]::Empty, $b.Size); $g.Dispose()
  return $bmp
}
function Row($bmp) {
  $out = @()
  foreach ($x in 300, 900, 1600) {
    $w = $bmp.GetPixel($x, 1015); $t = $bmp.GetPixel($x, 1058)
    $d = [Math]::Abs($w.R - $t.R) + [Math]::Abs($w.G - $t.G) + [Math]::Abs($w.B - $t.B)
    $out += ("x{0} wall={1:X2}{2:X2}{3:X2} bar={4:X2}{5:X2}{6:X2} d={7}" -f $x, $w.R, $w.G, $w.B, $t.R, $t.G, $t.B, $d)
  }
  return ($out -join ' | ')
}
function Restart { Stop-Process -Name explorer -Force -ErrorAction SilentlyContinue; Start-Sleep -Milliseconds 1200; Start-Process explorer.exe; Start-Sleep -Seconds 4; (New-Object -ComObject Shell.Application).MinimizeAll(); Start-Sleep -Milliseconds 700 }

$b = Shot; Write-Host ('none      ' + (Row $b)); $b.Dispose()
foreach ($op in 0, 20, 50, 100) {
  New-ItemProperty -Path $ADV -Name 'TaskbarAcrylicOpacity' -PropertyType DWord -Value $op -Force | Out-Null
  Restart
  $b = Shot; Write-Host ("op={0,-4}  " -f $op) -NoNewline; Write-Host (Row $b); $b.Dispose()
}
Remove-ItemProperty -Path $ADV -Name 'TaskbarAcrylicOpacity' -ErrorAction SilentlyContinue
Restart
$b = Shot; Write-Host ('restored  ' + (Row $b)); $b.Dispose()
