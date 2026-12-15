param([string]$Out = 'C:\Users\15656\Desktop\infinitedesk\.shots\maximized.png', [int]$Wait = 1800)
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Drawing
Add-Type -AssemblyName System.Windows.Forms
Add-Type -TypeDefinition @"
using System; using System.Runtime.InteropServices;
public static class IDMax {
  [DllImport("user32.dll")] public static extern bool ShowWindow(IntPtr h, int c);
}
"@
# 找一个可见的普通窗口最大化（跳过 explorer / SlimTB / 无标题）
$p = Get-Process | Where-Object { $_.MainWindowHandle -ne 0 -and $_.MainWindowTitle -and $_.ProcessName -notin @('explorer','SlimTB') } | Select-Object -First 1
if ($p) {
  [void][IDMax]::ShowWindow($p.MainWindowHandle, 3)  # SW_MAXIMIZE
  Write-Output ("maximized: " + $p.ProcessName + " / " + $p.MainWindowTitle)
} else { Write-Output "no window to maximize" }
Start-Sleep -Milliseconds $Wait
$b = [System.Windows.Forms.Screen]::PrimaryScreen.Bounds
$bmp = New-Object System.Drawing.Bitmap $b.Width, $b.Height
$g = [System.Drawing.Graphics]::FromImage($bmp)
$g.CopyFromScreen($b.Location, [System.Drawing.Point]::Empty, $b.Size)
$g.Dispose()
$bmp.Save($Out, [System.Drawing.Imaging.ImageFormat]::Png)
$bmp.Dispose()
Write-Output ("SHOT " + $Out)
