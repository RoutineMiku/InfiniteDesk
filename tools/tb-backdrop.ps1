# Probe: does DWMWA_SYSTEMBACKDROP_TYPE on Shell_TrayWnd change what the taskbar shows?
# 0=AUTO 1=NONE 2=MICA 3=ACRYLIC(TRANSIENT) 4=TABBED
param([int]$X = 1500)
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Drawing
Add-Type -AssemblyName System.Windows.Forms

Add-Type @"
using System;
using System.Runtime.InteropServices;
public static class IDB {
  [DllImport("user32.dll", CharSet=CharSet.Unicode)] public static extern IntPtr FindWindow(string c, string n);
  [DllImport("dwmapi.dll")] public static extern int DwmSetWindowAttribute(IntPtr h, int attr, ref int val, int size);
}
"@

$tray = [IDB]::FindWindow('Shell_TrayWnd', $null)

function Get-Samples {
  $b = [System.Windows.Forms.Screen]::PrimaryScreen.Bounds
  $bmp = New-Object System.Drawing.Bitmap $b.Width, $b.Height
  $g = [System.Drawing.Graphics]::FromImage($bmp)
  $g.CopyFromScreen($b.Location, [System.Drawing.Point]::Empty, $b.Size)
  $out = @()
  foreach ($y in @(1020, 1030, 1040, 1055, 1070)) {
    $c = $bmp.GetPixel($X, $y)
    $out += ("y={0}:{1:X2}{2:X2}{3:X2}" -f $y, $c.R, $c.G, $c.B)
  }
  $g.Dispose(); $bmp.Dispose()
  $out -join '  '
}

function Set-Backdrop([int]$v) {
  $val = $v
  $r = [IDB]::DwmSetWindowAttribute($tray, 38, [ref]$val, 4)
  Start-Sleep -Milliseconds 800
  Write-Host ("backdrop={0} (rc={1})  {2}" -f $v, $r, (Get-Samples))
}

Write-Host ("baseline                 " + (Get-Samples))
Set-Backdrop 1
Set-Backdrop 3
Set-Backdrop 2
Set-Backdrop 0
Write-Host ("final (auto)             " + (Get-Samples))
