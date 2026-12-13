param(
  [string]$Exe = 'C:\Users\15656\Desktop\infinitedesk\node_modules\electron\dist\electron.exe',
  [string]$AppArgs = '.',
  [int]$Wait = 12,
  [string]$Tag = 'a'
)
# repro.ps1 — 复现「启动后收起主窗，桌面磁贴是否出现」
$ErrorActionPreference = 'Stop'
$env:NODE_OPTIONS = $null
$env:ELECTRON_RUN_AS_NODE = $null
$env:ID_DEBUG = '1'
foreach ($k in 'https_proxy','http_proxy','all_proxy','no_proxy') {
  if (Test-Path "env:$k") { Remove-Item "env:$k" -ErrorAction SilentlyContinue }
}
Get-Process electron,infinitedesk -ErrorAction SilentlyContinue | Stop-Process -Force
Start-Sleep -Milliseconds 900

$root = 'C:\Users\15656\Desktop\infinitedesk'
$o = "$root\.workbuddy\repro-$Tag.txt"
$p = Start-Process -FilePath $Exe -ArgumentList $AppArgs -WorkingDirectory $root -PassThru -RedirectStandardOutput $o
Start-Sleep -Seconds $Wait
Write-Host ("main=" + $p.MainWindowTitle)
$null = $p.CloseMainWindow()
Start-Sleep -Seconds 4

Add-Type -AssemblyName System.Drawing
Add-Type -AssemblyName System.Windows.Forms
$b = [System.Windows.Forms.Screen]::PrimaryScreen.Bounds
$bmp = New-Object System.Drawing.Bitmap $b.Width, $b.Height
$g = [System.Drawing.Graphics]::FromImage($bmp)
$g.CopyFromScreen($b.Location, [System.Drawing.Point]::Empty, $b.Size)
$g.Dispose()
$png = "$root\.workbuddy\repro-$Tag.png"
$bmp.Save($png, [System.Drawing.Imaging.ImageFormat]::Png)
$bmp.Dispose()
Write-Host $png
Get-Content $o -ErrorAction SilentlyContinue | Select-Object -Last 8
