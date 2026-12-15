param([int]$X = 1400, [int]$Y = 1046, [int]$W = 250, [int]$H = 28,
      [string]$Shot = 'C:\Users\15656\Desktop\infinitedesk\.workbuddy\tb-hidden.png')
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Drawing
Add-Type -AssemblyName System.Windows.Forms
Add-Type -TypeDefinition @'
using System;
using System.Runtime.InteropServices;
public static class TBH {
  [DllImport("user32.dll")] public static extern IntPtr FindWindow(string cls, string name);
  [DllImport("user32.dll")] public static extern bool ShowWindow(IntPtr h, int cmd);
}
'@
$tray = [TBH]::FindWindow('Shell_TrayWnd', $null)
[void][TBH]::ShowWindow($tray, 0)
Start-Sleep -Milliseconds 500
$b = [System.Windows.Forms.Screen]::PrimaryScreen.Bounds
$bmp = New-Object System.Drawing.Bitmap $b.Width, $b.Height
$g = [System.Drawing.Graphics]::FromImage($bmp)
$g.CopyFromScreen($b.Location, [System.Drawing.Point]::Empty, $b.Size)
$g.Dispose()
$bmp.Save($Shot, [System.Drawing.Imaging.ImageFormat]::Png)
$crop = $bmp.Clone((New-Object System.Drawing.Rectangle 0, 880, 1920, 200), $bmp.PixelFormat)
$crop.Save($Shot.Replace('.png', '-crop.png'), [System.Drawing.Imaging.ImageFormat]::Png)
$crop.Dispose(); $bmp.Dispose()
[void][TBH]::ShowWindow($tray, 5)
Write-Output $Shot
