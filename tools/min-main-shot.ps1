param([string]$Out = 'C:\Users\15656\Desktop\infinitedesk\.workbuddy\v108-desktop.png')
# min-main-shot.ps1 — 只最小化 InfiniteDesk 主窗口，然后截桌面（磁贴层应仍在）
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Drawing
Add-Type -AssemblyName System.Windows.Forms
Add-Type @"
using System;
using System.Runtime.InteropServices;
public class W {
  [DllImport("user32.dll")] public static extern bool PostMessage(IntPtr h, uint m, IntPtr w, IntPtr l);
}
"@
$main = Get-Process infinitedesk -ErrorAction SilentlyContinue |
        Where-Object { $_.MainWindowHandle -ne 0 } | Select-Object -First 1
if ($main) {
  # WM_SYSCOMMAND = 0x0112, SC_MINIMIZE = 0xF020
  [W]::PostMessage($main.MainWindowHandle, 0x0112, [IntPtr]0xF020, [IntPtr]::Zero) | Out-Null
  Write-Host ("minimized hwnd={0}" -f $main.MainWindowHandle)
}
Start-Sleep -Milliseconds 1500
$b = [System.Windows.Forms.Screen]::PrimaryScreen.Bounds
$bmp = New-Object System.Drawing.Bitmap $b.Width, $b.Height
$g = [System.Drawing.Graphics]::FromImage($bmp)
$g.CopyFromScreen($b.Location, [System.Drawing.Point]::Empty, $b.Size)
$g.Dispose()
$bmp.Save($Out, [System.Drawing.Imaging.ImageFormat]::Png)
$bmp.Dispose()
Write-Host $Out
