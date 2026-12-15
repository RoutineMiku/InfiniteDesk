param([string]$Out = 'C:\Users\15656\Desktop\infinitedesk\.shots\desktop.png', [int]$Wait = 1400)
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Drawing
Add-Type -AssemblyName System.Windows.Forms
Add-Type -TypeDefinition @"
using System; using System.Runtime.InteropServices;
public static class IDMinAll {
  [DllImport("user32.dll")] public static extern bool ShowWindow(IntPtr h, int c);
}
"@
foreach ($p in (Get-Process | Where-Object { $_.MainWindowHandle -ne 0 -and $_.ProcessName -notin @('explorer','SlimTB') })) {
  [void][IDMinAll]::ShowWindow($p.MainWindowHandle, 6)   # SW_MINIMIZE
}
Start-Sleep -Milliseconds $Wait
$b = [System.Windows.Forms.Screen]::PrimaryScreen.Bounds
$bmp = New-Object System.Drawing.Bitmap $b.Width, $b.Height
$g = [System.Drawing.Graphics]::FromImage($bmp)
$g.CopyFromScreen($b.Location, [System.Drawing.Point]::Empty, $b.Size)
$g.Dispose()
$bmp.Save($Out, [System.Drawing.Imaging.ImageFormat]::Png)
$bmp.Dispose()
Write-Output ("SHOT " + $Out)
