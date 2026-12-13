# 实验：对 Shell_TrayWnd 及其所有子窗口应用 ACCENT_POLICY，找出 26300 上真正生效的目标
param(
  [ValidateSet('opaque', 'blur', 'acrylic', 'clear')][string]$Style = 'acrylic',
  [int]$Alpha = 170,
  [string]$Tint = '#1B1636'
)
$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8

Add-Type -TypeDefinition @"
using System;
using System.Collections.Generic;
using System.Runtime.InteropServices;
using System.Text;

public static class TBProbe
{
    [StructLayout(LayoutKind.Sequential)]
    public struct ACCENTPOLICY { public int AccentState; public int AccentFlags; public int GradientColor; public int AnimationId; }
    [StructLayout(LayoutKind.Sequential)]
    public struct WCADATA { public int Attribute; public IntPtr Data; public int SizeOfData; }
    public delegate bool EnumProc(IntPtr hWnd, IntPtr lParam);

    [DllImport("user32.dll")] private static extern int SetWindowCompositionAttribute(IntPtr hwnd, ref WCADATA data);
    [DllImport("user32.dll")] private static extern bool EnumChildWindows(IntPtr hwnd, EnumProc cb, IntPtr lParam);
    [DllImport("user32.dll", CharSet = CharSet.Unicode)] private static extern int GetClassName(IntPtr hWnd, StringBuilder sb, int max);

    public static List<IntPtr> Acc = new List<IntPtr>();

    public static string ClassOf(IntPtr h)
    {
        StringBuilder sb = new StringBuilder(128);
        GetClassName(h, sb, 128);
        return sb.ToString();
    }

    public static EnumProc MakeAccum()
    {
        return new EnumProc(delegate(IntPtr h, IntPtr l) { Acc.Add(h); return true; });
    }

    public static List<IntPtr> Children(IntPtr h)
    {
        List<IntPtr> list = new List<IntPtr>();
        EnumProc cb = MakeAccum();
        EnumChildWindows(h, cb, IntPtr.Zero);
        int n = Acc.Count;
        for (int i = 0; i < n; i++) list.Add(Acc[i]);
        Acc.Clear();
        
        List<IntPtr> first = new List<IntPtr>();
        for (int i = 0; i < n; i++) first.Add(list[i]);
        for (int i = 0; i < first.Count; i++)
        {
            EnumChildWindows(first[i], cb, IntPtr.Zero);
        }
        for (int i = 0; i < Acc.Count; i++) list.Add(Acc[i]);
        Acc.Clear();
        return list;
    }

    public static int Apply(IntPtr hwnd, int state, int flags, int color)
    {
        ACCENTPOLICY ap = new ACCENTPOLICY();
        ap.AccentState = state; ap.AccentFlags = flags; ap.GradientColor = color; ap.AnimationId = 0;
        WCADATA data = new WCADATA();
        data.Attribute = 19;
        data.SizeOfData = Marshal.SizeOf(ap);
        data.Data = Marshal.AllocHGlobal(data.SizeOfData);
        try
        {
            Marshal.StructureToPtr(ap, data.Data, false);
            return SetWindowCompositionAttribute(hwnd, ref data);
        }
        finally { Marshal.FreeHGlobal(data.Data); }
    }
}
"@

Add-Type -TypeDefinition @"
using System;
using System.Runtime.InteropServices;
public static class TBFind {
    [DllImport("user32.dll", CharSet = CharSet.Unicode)] public static extern IntPtr FindWindow(string cls, string name);
}
"@

function Convert-HexToRgb([string]$hex) {
  $h = $hex.Trim().TrimStart('#')
  if ($h.Length -ne 6) { $h = '000000' }
  return @(
    [Convert]::ToInt32($h.Substring(0, 2), 16),
    [Convert]::ToInt32($h.Substring(2, 2), 16),
    [Convert]::ToInt32($h.Substring(4, 2), 16)
  )
}

$state = switch ($Style) { 'opaque' { 0 } 'blur' { 3 } 'acrylic' { 4 } default { 2 } }
$flags = if ($Style -eq 'acrylic' -or $Style -eq 'blur') { 2 } else { 0 }
$rgb = Convert-HexToRgb $Tint
$color = ($Alpha -shl 24) -bor ($rgb[2] -shl 16) -bor ($rgb[1] -shl 8) -bor $rgb[0]

$tray = [TBFind]::FindWindow('Shell_TrayWnd', $null)
if ($tray -eq [IntPtr]::Zero) { '{ "ok": false, "error": "no-taskbar" }'; exit 1 }

$classes = @()
$applied = 0
$count = 0
$r0 = [TBProbe]::Apply($tray, $state, $flags, $color)
if ($r0 -ne 0) { $applied++ }
$classes += [TBProbe]::ClassOf($tray)
$count++
foreach ($c in [TBProbe]::Children($tray)) {
  $r = [TBProbe]::Apply($c, $state, $flags, $color)
  $count++
  $cls = [TBProbe]::ClassOf($c)
  if ($classes -notcontains $cls) { $classes += $cls }
  if ($r -ne 0) { $applied++ }
}
[pscustomobject]@{
  ok = $true
  targets = $count
  applied = $applied
  classes = $classes
} | ConvertTo-Json -Compress
