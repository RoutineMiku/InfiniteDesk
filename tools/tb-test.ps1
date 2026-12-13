# 实测：不同任务栏材质写法在当前系统上到底有没有效果
# 依次截图任务栏区域 → 应用一种材质 → 再截图 → 还原
param([string]$Out = '.workbuddy\tb-test')

$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Drawing
Add-Type -AssemblyName System.Windows.Forms

$bounds = [System.Windows.Forms.Screen]::PrimaryScreen.Bounds
$barH = 60
$rect = New-Object System.Drawing.Rectangle 0, ($bounds.Height - $barH), $bounds.Width, $barH

function Snap([string]$name) {
  $bmp = New-Object System.Drawing.Bitmap $rect.Width, $rect.Height
  $g = [System.Drawing.Graphics]::FromImage($bmp)
  $g.CopyFromScreen($rect.Location, [System.Drawing.Point]::Empty, $rect.Size)
  $g.Dispose()
  $path = Join-Path $Out ("$name.png")
  $bmp.Save($path, [System.Drawing.Imaging.ImageFormat]::Png)
  $bmp.Dispose()
  Write-Output "saved $path"
}

New-Item -ItemType Directory -Force -Path $Out | Out-Null
Snap '00-before'

Write-Output '--- apply clear (accent gradient alpha 0) ---'
powershell -NoProfile -ExecutionPolicy Bypass -File .\native\taskbar.ps1 -Action apply -Style clear -Alpha 0 -Tint '#000000'
Start-Sleep -Milliseconds 900
Snap '01-accent-clear'

Write-Output '--- apply acrylic via DWM backdrop ---'
powershell -NoProfile -ExecutionPolicy Bypass -Command @"
Add-Type -TypeDefinition 'using System;using System.Runtime.InteropServices;public static class T{[DllImport("dwmapi.dll")]public static extern int DwmSetWindowAttribute(IntPtr h,int a,ref int v,int s);[DllImport("user32.dll")]public static extern IntPtr FindWindow(string c,string n);}'
`$h=[T]::FindWindow('Shell_TrayWnd',`$null)
`$v=3
`$r=[T]::DwmSetWindowAttribute(`$h,38,[ref]`$v,4)
Write-Output ('backdrop set r=' + `$r + ' hwnd=' + `$h.ToInt64())
"@
Start-Sleep -Milliseconds 900
Snap '02-backdrop-acrylic'

Write-Output '--- restore opaque ---'
powershell -NoProfile -ExecutionPolicy Bypass -File .\native\taskbar.ps1 -Action apply -Style opaque
Start-Sleep -Milliseconds 700
Snap '03-restored'
