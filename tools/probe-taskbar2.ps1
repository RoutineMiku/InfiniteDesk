# probe-taskbar2.ps1 — TaskbarAcrylicOpacity 路线取证（改完重启 explorer，测完按结果保留/恢复）
$ErrorActionPreference = 'Continue'
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8
Add-Type -AssemblyName System.Drawing
Add-Type -AssemblyName System.Windows.Forms

$ADV = 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Explorer\Advanced'
$PER = 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Themes\Personalize'

$oldOp = (Get-ItemProperty $ADV -Name TaskbarAcrylicOpacity -ErrorAction SilentlyContinue).TaskbarAcrylicOpacity
$oldTr = (Get-ItemProperty $PER -Name EnableTransparency -ErrorAction SilentlyContinue).EnableTransparency
Write-Host ("before: TaskbarAcrylicOpacity={0} EnableTransparency={1}" -f $oldOp, $oldTr)

function Shot {
  $b = [System.Windows.Forms.Screen]::PrimaryScreen.Bounds
  $bmp = New-Object System.Drawing.Bitmap $b.Width, $b.Height
  $g = [System.Drawing.Graphics]::FromImage($bmp)
  $g.CopyFromScreen($b.Location, [System.Drawing.Point]::Empty, $b.Size)
  $g.Dispose(); return $bmp
}
function Row($bmp) {
  $out = @()
  foreach ($x in 120, 260, 420, 1500, 1700) {
    $p = $bmp.GetPixel($x, 1040)
    $out += ("{0}:{1:X2}{2:X2}{3:X2}" -f $x, $p.R, $p.G, $p.B)
  }
  $p2 = $bmp.GetPixel(960, 990)
  return (("wall={0:X2}{1:X2}{2:X2} " -f $p2.R, $p2.G, $p2.B) + ($out -join ' '))
}

$b = Shot; Write-Host ('baseline  ' + (Row $b)); $b.Dispose()

New-ItemProperty -Path $ADV -Name 'TaskbarAcrylicOpacity' -PropertyType DWord -Value 0 -Force | Out-Null
New-ItemProperty -Path $PER -Name 'EnableTransparency' -PropertyType DWord -Value 1 -Force | Out-Null

Write-Host 'restarting explorer...'
Stop-Process -Name explorer -Force -ErrorAction SilentlyContinue
Start-Sleep -Milliseconds 1500
Start-Process explorer.exe
Start-Sleep -Seconds 5

$b2 = Shot; Write-Host ('after-op0 ' + (Row $b2)); $b2.Dispose()

# 再试 20（文献说 20 以下接近看不出底板）
New-ItemProperty -Path $ADV -Name 'TaskbarAcrylicOpacity' -PropertyType DWord -Value 20 -Force | Out-Null
Stop-Process -Name explorer -Force -ErrorAction SilentlyContinue
Start-Sleep -Milliseconds 1500
Start-Process explorer.exe
Start-Sleep -Seconds 5
$b3 = Shot; Write-Host ('after-op20 ' + (Row $b3)); $b3.Dispose()

# 保持 0（如果 0 更透）
New-ItemProperty -Path $ADV -Name 'TaskbarAcrylicOpacity' -PropertyType DWord -Value 0 -Force | Out-Null
Stop-Process -Name explorer -Force -ErrorAction SilentlyContinue
Start-Sleep -Milliseconds 1500
Start-Process explorer.exe
Start-Sleep -Seconds 5
$b4 = Shot; Write-Host ('final-op0 ' + (Row $b4)); $b4.Dispose()
Write-Host 'done'
