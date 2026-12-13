param(
  [string]$Exe = 'C:\Users\15656\Desktop\infinitedesk\dist\installer\win-unpacked\infinitedesk.exe',
  [string]$Out = 'C:\Users\15656\Desktop\infinitedesk\.workbuddy\v108-asar.png'
)
# launch-check.ps1 — 启动打包产物、确认进程存活、截桌面取证
$ErrorActionPreference = 'Stop'
Get-Process infinitedesk -ErrorAction SilentlyContinue | Stop-Process -Force
Start-Sleep -Milliseconds 700

$p = Start-Process -FilePath $Exe -PassThru
Start-Sleep -Seconds 7
$alive = Get-Process -Id $p.Id -ErrorAction SilentlyContinue
if (-not $alive) { Write-Host 'FAIL: process exited'; exit 1 }
Write-Host ("alive pid={0} mem={1:N0}MB" -f $p.Id, ($alive.WorkingSet64 / 1MB))

$wins = (Get-Process infinitedesk).MainWindowHandle | Where-Object { $_ -ne 0 }
Write-Host ("windows={0}" -f ($wins | Measure-Object).Count)

Add-Type -AssemblyName System.Drawing
Add-Type -AssemblyName System.Windows.Forms
(New-Object -ComObject Shell.Application).MinimizeAll()
Start-Sleep -Milliseconds 1200
$b = [System.Windows.Forms.Screen]::PrimaryScreen.Bounds
$bmp = New-Object System.Drawing.Bitmap $b.Width, $b.Height
$g = [System.Drawing.Graphics]::FromImage($bmp)
$g.CopyFromScreen($b.Location, [System.Drawing.Point]::Empty, $b.Size)
$g.Dispose()
$bmp.Save($Out, [System.Drawing.Imaging.ImageFormat]::Png)
$bmp.Dispose()
Write-Host $Out
