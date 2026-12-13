# Probe: candidate registry knobs that might make the Win11 11 taskbar fully transparent.
param([int]$X = 1500)
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Drawing
Add-Type -AssemblyName System.Windows.Forms

Add-Type @"
using System;
using System.Runtime.InteropServices;
public static class IDR {
  [StructLayout(LayoutKind.Sequential)]
  public struct ACCENTPOLICY { public int AccentState; public int AccentFlags; public int GradientColor; public int AnimationId; }
  [StructLayout(LayoutKind.Sequential)]
  public struct WCADATA { public int Attribute; public IntPtr Data; public int SizeOfData; }
  [DllImport("user32.dll", CharSet=CharSet.Unicode)] public static extern IntPtr FindWindow(string c, string n);
  [DllImport("user32.dll")] public static extern int SetWindowCompositionAttribute(IntPtr h, ref WCADATA d);
  public static int Accent(IntPtr h, int state, int flags, int color) {
    var ap = new ACCENTPOLICY();
    ap.AccentState = state; ap.AccentFlags = flags; ap.GradientColor = color; ap.AnimationId = 0;
    var d = new WCADATA();
    d.Attribute = 19; d.SizeOfData = Marshal.SizeOf(ap); d.Data = Marshal.AllocHGlobal(d.SizeOfData);
    try { Marshal.StructureToPtr(ap, d.Data, false); return SetWindowCompositionAttribute(h, ref d); }
    finally { Marshal.FreeHGlobal(d.Data); }
  }
}
"@

$tray = [IDR]::FindWindow('Shell_TrayWnd', $null)
$PER = 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Themes\Personalize'
$ADV = 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Explorer\Advanced'
$CPD = 'HKCU:\Control Panel\Desktop'

function Clear-Accent {
  $v = (0 -shl 24) -bor (0xE1 -shl 16) -bor (0xC2 -shl 8) -bor 0x72
  New-ItemProperty -Path $PER -Name 'ColorizationColor' -PropertyType DWord -Value ([int64]$v) -Force | Out-Null
  New-ItemProperty -Path $PER -Name 'ColorizationAfterglow' -PropertyType DWord -Value ([int64]$v) -Force | Out-Null
  New-ItemProperty -Path $PER -Name 'ColorizationPrevalence' -PropertyType DWord -Value 0 -Force | Out-Null
  New-ItemProperty -Path $PER -Name 'EnableTransparency' -PropertyType DWord -Value 1 -Force | Out-Null
  [void][IDR]::Accent($tray, 2, 2, 0)
  Start-Sleep -Milliseconds 900
  [void][IDR]::Accent($tray, 2, 2, 0)
  Start-Sleep -Milliseconds 900
}

function Sample {
  $b = [System.Windows.Forms.Screen]::PrimaryScreen.Bounds
  $bmp = New-Object System.Drawing.Bitmap $b.Width, $b.Height
  $g = [System.Drawing.Graphics]::FromImage($bmp)
  $g.CopyFromScreen($b.Location, [System.Drawing.Point]::Empty, $b.Size)
  $w = $bmp.GetPixel($X, 1020)
  $t = $bmp.GetPixel($X, 1055)
  $g.Dispose(); $bmp.Dispose()
  ("wall={0:X2}{1:X2}{2:X2}  taskbar={3:X2}{4:X2}{5:X2}" -f $w.R, $w.G, $w.B, $t.R, $t.G, $t.B)
}

function Probe($label) {
  Clear-Accent
  Write-Host ("{0,-38} {1}" -f $label, (Sample))
}

Write-Host ("baseline                     " + (Sample))
Probe 'TaskbarAl=1 (current)'
New-ItemProperty -Path $ADV -Name 'TaskbarAl' -PropertyType DWord -Value 0 -Force | Out-Null
Probe 'TaskbarAl=0'
New-ItemProperty -Path $ADV -Name 'TaskbarAl' -PropertyType DWord -Value 2 -Force | Out-Null
Probe 'TaskbarAl=2'
New-ItemProperty -Path $ADV -Name 'TaskbarAl' -PropertyType DWord -Value 1 -Force | Out-Null
New-ItemProperty -Path $ADV -Name 'TaskbarTransparent' -PropertyType DWord -Value 1 -Force | Out-Null
Probe 'TaskbarTransparent=1'
New-ItemProperty -Path $CPD -Name 'EnableTransparency' -PropertyType DWord -Value 1 -Force | Out-Null
Probe 'Control Panel\Desktop\EnableTransparency=1'
