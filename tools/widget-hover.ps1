param(
  [int]$X = 82,
  [int]$Y = 1056,
  [string]$Out = 'C:\Users\15656\Desktop\infinitedesk\.shots\widget-hover.png',
  [int]$Wait = 1200
)

Add-Type -AssemblyName System.Windows.Forms
Add-Type -AssemblyName System.Drawing
Add-Type -TypeDefinition @"
using System;
using System.Runtime.InteropServices;
public static class IDHover {
  [DllImport("user32.dll")] public static extern bool SetCursorPos(int x, int y);
}
"@

[IDHover]::SetCursorPos($X, $Y) | Out-Null
Start-Sleep -Milliseconds $Wait

$w = [System.Windows.Forms.SystemInformation]::VirtualScreen.Width
$h = [System.Windows.Forms.SystemInformation]::VirtualScreen.Height
$bmp = New-Object System.Drawing.Bitmap $w, $h
$g = [System.Drawing.Graphics]::FromImage($bmp)
$g.CopyFromScreen(0, 0, 0, 0, $bmp.Size)
$g.Dispose()
$bmp.Save($Out, [System.Drawing.Imaging.ImageFormat]::Png)
$bmp.Dispose()
Write-Output ("SHOT " + $Out + " " + $w + "x" + $h)
