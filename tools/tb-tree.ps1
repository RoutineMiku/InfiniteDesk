param([string]$Out = 'C:\Users\15656\Desktop\infinitedesk\.shots\tb-tree.txt')
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Windows.Forms
Add-Type -TypeDefinition @"
using System;
using System.Collections.Generic;
using System.Runtime.InteropServices;
using System.Text;
public static class IDTree {
  [StructLayout(LayoutKind.Sequential)] public struct RECT { public int Left, Top, Right, Bottom; }
  public delegate bool EnumProc(IntPtr h, IntPtr l);
  [DllImport("user32.dll")] public static extern IntPtr FindWindow(string c, string n);
  [DllImport("user32.dll")] public static extern bool EnumChildWindows(IntPtr p, EnumProc cb, IntPtr l);
  [DllImport("user32.dll", CharSet=CharSet.Unicode)] public static extern int GetClassName(IntPtr h, StringBuilder s, int n);
  [DllImport("user32.dll", CharSet=CharSet.Unicode)] public static extern int GetWindowText(IntPtr h, StringBuilder s, int n);
  [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr h, out RECT r);
  [DllImport("user32.dll")] public static extern bool IsWindowVisible(IntPtr h);
  [DllImport("user32.dll")] public static extern int GetWindowLong(IntPtr h, int i);
  [DllImport("user32.dll")] public static extern IntPtr GetWindow(IntPtr h, int c);
  public static List<IntPtr> Children(IntPtr p) { var r=new List<IntPtr>(); EnumChildWindows(p, delegate(IntPtr h,IntPtr l){r.Add(h);return true;},IntPtr.Zero); return r; }
  public static string Cls(IntPtr h){var s=new StringBuilder(256);GetClassName(h,s,256);return s.ToString();}
  public static string Txt(IntPtr h){var s=new StringBuilder(256);GetWindowText(h,s,256);return s.ToString();}
}
"@
$lines = New-Object System.Collections.ArrayList
function Dump($h, $depth) {
  $rc = New-Object IDTree+RECT
  [void][IDTree]::GetWindowRect($h, [ref]$rc)
  $ex = [IDTree]::GetWindowLong($h, -20)
  $vis = [IDTree]::IsWindowVisible($h)
  $pad = ' ' * ($depth * 2)
  [void]$lines.Add(('{0}hwnd={1,-12} vis={2,-5} ex=0x{3:X8} rect=({4},{5})-({6},{7}) {8}x{9} cls={10} txt={11}' -f `
    $pad, $h.ToInt64(), $vis, $ex, $rc.Left, $rc.Top, $rc.Right, $rc.Bottom, ($rc.Right-$rc.Left), ($rc.Bottom-$rc.Top), [IDTree]::Cls($h), [IDTree]::Txt($h)))
  foreach ($c in [IDTree]::Children($h)) { Dump $c ($depth + 1) }
}
$tray = [IDTree]::FindWindow('Shell_TrayWnd', $null)
[void]$lines.Add("Shell_TrayWnd=$($tray.ToInt64())")
Dump $tray 0
[System.IO.File]::WriteAllLines($Out, $lines)
Write-Output ("WROTE " + $Out + " lines=" + $lines.Count)
