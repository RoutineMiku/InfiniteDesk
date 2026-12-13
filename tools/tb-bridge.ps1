# Probe: find the XAML bridge window inside Shell_TrayWnd and try making the taskbar
# actually transparent through it (the legacy Shell_TrayWnd accent call is ignored
# on Win11 22H2+ because the taskbar is drawn by a XAML island child window).
$ErrorActionPreference = 'Stop'

Add-Type @"
using System;
using System.Collections.Generic;
using System.Runtime.InteropServices;
using System.Text;

public static class IDT {
  [StructLayout(LayoutKind.Sequential)]
  public struct ACCENTPOLICY { public int AccentState; public int AccentFlags; public int GradientColor; public int AnimationId; }
  [StructLayout(LayoutKind.Sequential)]
  public struct WCADATA { public int Attribute; public IntPtr Data; public int SizeOfData; }

  public delegate bool EnumProc(IntPtr hWnd, IntPtr lParam);
  [DllImport("user32.dll")] public static extern IntPtr FindWindow(string c, string n);
  [DllImport("user32.dll")] public static extern bool EnumChildWindows(IntPtr p, EnumProc cb, IntPtr l);
  [DllImport("user32.dll", CharSet=CharSet.Unicode)] public static extern int GetClassName(IntPtr h, StringBuilder s, int n);
  [DllImport("user32.dll", CharSet=CharSet.Unicode)] public static extern int GetWindowText(IntPtr h, StringBuilder s, int n);
  [DllImport("user32.dll")] public static extern int SetWindowCompositionAttribute(IntPtr h, ref WCADATA d);
  [DllImport("dwmapi.dll")] public static extern int DwmSetWindowAttribute(IntPtr h, int attr, ref int val, int size);

  public static List<IntPtr> Children(IntPtr parent) {
    var r = new List<IntPtr>();
    EnumChildWindows(parent, delegate(IntPtr h, IntPtr l) { r.Add(h); return true; }, IntPtr.Zero);
    return r;
  }
  public static string Cls(IntPtr h) { var s = new StringBuilder(256); GetClassName(h, s, 256); return s.ToString(); }
  public static string Txt(IntPtr h) { var s = new StringBuilder(256); GetWindowText(h, s, 256); return s.ToString(); }
  public static int Accent(IntPtr h, int state, int flags, int color) {
    var ap = new ACCENTPOLICY();
    ap.AccentState = state; ap.AccentFlags = flags; ap.GradientColor = color; ap.AnimationId = 0;
    var d = new WCADATA();
    d.Attribute = 19; d.SizeOfData = Marshal.SizeOf(ap); d.Data = Marshal.AllocHGlobal(d.SizeOfData);
    try { Marshal.StructureToPtr(ap, d.Data, false); return SetWindowCompositionAttribute(h, ref d); }
    finally { Marshal.FreeHGlobal(d.Data); }
  }
  public static int Backdrop(IntPtr h, int val) { int v = val; return DwmSetWindowAttribute(h, 38, ref v, 4); }
  public static int Corner(IntPtr h, int val) { int v = val; return DwmSetWindowAttribute(h, 33, ref v, 4); }
}
"@

$tray = [IDT]::FindWindow('Shell_TrayWnd', $null)
Write-Host ("Shell_TrayWnd = " + $tray.ToInt64())
$kids = [IDT]::Children($tray)
Write-Host ("children = " + $kids.Count)
foreach ($k in $kids) {
  Write-Host ("  {0,-12} {1,-56} {2}" -f $k.ToInt64(), [IDT]::Cls($k), [IDT]::Txt($k))
}

$bridge = $kids | Where-Object { [IDT]::Cls($_) -like '*DesktopWindowContentBridge*' } | Select-Object -First 1
if (-not $bridge) { $bridge = $kids | Where-Object { [IDT]::Cls($_) -like '*Xaml*' -or [IDT]::Cls($_) -like '*Composition*' } | Select-Object -First 1 }
Write-Host ("bridge candidate = " + $(if ($bridge) { $bridge.ToInt64() } else { 'NONE' }))
if ($bridge) {
  Write-Host ("  accent(TRANSPARENTGRADIENT) -> " + [IDT]::Accent($bridge, 2, 0, 0))
  Write-Host ("  accent(TRANSPARENTGRADIENT,flags2) -> " + [IDT]::Accent($bridge, 2, 2, 0))
  Write-Host ("  backdrop(3=TRANSIENT) -> " + [IDT]::Backdrop($bridge, 3))
  Write-Host ("  backdrop(2=MICA) -> " + [IDT]::Backdrop($bridge, 2))
  Write-Host ("  backdrop(1=NONE) -> " + [IDT]::Backdrop($bridge, 1))
}
Write-Host ("tray accent(TRANSPARENTGRADIENT) -> " + [IDT]::Accent($tray, 2, 0, 0))
Write-Host ("tray backdrop(3) -> " + [IDT]::Backdrop($tray, 3))
