# fix-taskbar-state.ps1 — 把取证时改过的任务栏外观恢复原状
$ErrorActionPreference = 'Continue'
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8
Add-Type -AssemblyName System.Drawing
Add-Type -AssemblyName System.Windows.Forms

$ADV = 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Explorer\Advanced'
$PER = 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Themes\Personalize'
$DWM = 'HKCU:\Software\Microsoft\Windows\DWM'

New-ItemProperty -Path $DWM -Name 'ColorizationColor' -PropertyType DWord -Value ([int64]352056052) -Force | Out-Null
New-ItemProperty -Path $DWM -Name 'ColorizationBlurBalance' -PropertyType DWord -Value 1 -Force | Out-Null
New-ItemProperty -Path $PER -Name 'ColorPrevalence' -PropertyType DWord -Value 0 -Force | Out-Null
New-ItemProperty -Path $PER -Name 'EnableTransparency' -PropertyType DWord -Value 1 -Force | Out-Null
Remove-ItemProperty -Path $ADV -Name 'TaskbarAcrylicOpacity' -ErrorAction SilentlyContinue

Stop-Process -Name explorer -Force -ErrorAction SilentlyContinue
Start-Sleep -Milliseconds 1200
Start-Process explorer.exe
Start-Sleep -Seconds 5

$b = [System.Windows.Forms.Screen]::PrimaryScreen.Bounds
$bmp = New-Object System.Drawing.Bitmap $b.Width, $b.Height
$g = [System.Drawing.Graphics]::FromImage($bmp); $g.CopyFromScreen($b.Location, [System.Drawing.Point]::Empty, $b.Size); $g.Dispose()
foreach ($x in 120, 420, 1500) { $p = $bmp.GetPixel($x, 1040); Write-Host ("{0}:{1:X2}{2:X2}{3:X2}" -f $x, $p.R, $p.G, $p.B) }
$p2 = $bmp.GetPixel(960, 990); Write-Host ("wall={0:X2}{1:X2}{2:X2}" -f $p2.R, $p2.G, $p2.B)
$bmp.Dispose()
Write-Host 'restored'
