param([int]$ProcId = 0)
# win-enum.ps1 — 列出进程的所有顶层窗口：类名/标题/矩形/可见/父窗口
$ErrorActionPreference = 'Stop'
Add-Type @"
using System;
using System.Text;
using System.Collections.Generic;
using System.Runtime.InteropServices;
public class WE {
  public delegate bool EnumProc(IntPtr h, IntPtr l);
  [DllImport("user32.dll")] public static extern bool EnumWindows(EnumProc cb, IntPtr l);
  [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr h, out uint pid);
  [DllImport("user32.dll")] public static extern bool IsWindowVisible(IntPtr h);
  [DllImport("user32.dll")] public static extern IntPtr GetParent(IntPtr h);
  [DllImport("user32.dll")] public static extern IntPtr GetWindow(IntPtr h, uint cmd);
  [DllImport("user32.dll", CharSet=CharSet.Unicode)] public static extern int GetClassName(IntPtr h, StringBuilder s, int n);
  [DllImport("user32.dll", CharSet=CharSet.Unicode)] public static extern int GetWindowTextW(IntPtr h, StringBuilder s, int n);
  [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr h, out RECT r);
  [DllImport("user32.dll")] public static extern int GetWindowLong(IntPtr h, int i);
  [StructLayout(LayoutKind.Sequential)] public struct RECT { public int L,T,R,B; }
  public static List<IntPtr> ByPid(uint want) {
    var res = new List<IntPtr>();
    EnumWindows((h,l) => { uint p; GetWindowThreadProcessId(h, out p); if (p==want) res.Add(h); return true; }, IntPtr.Zero);
    return res;
  }
}
"@
if ($ProcId -eq 0) {
  $ProcId = (Get-Process infinitedesk -ErrorAction SilentlyContinue | Where-Object { $_.MainWindowHandle -ne 0 } | Select-Object -First 1).Id
}
if (-not $ProcId) { $ProcId = (Get-Process infinitedesk | Select-Object -First 1).Id }
Write-Host "pid=$ProcId"
foreach ($h in [WE]::ByPid([uint32]$ProcId)) {
  $sb = New-Object System.Text.StringBuilder 256
  [WE]::GetClassName($h, $sb, 256) | Out-Null
  $cls = $sb.ToString()
  $tb = New-Object System.Text.StringBuilder 256
  [WE]::GetWindowTextW($h, $tb, 256) | Out-Null
  $ttl = $tb.ToString()
  $r = New-Object WE+RECT
  [WE]::GetWindowRect($h, [ref]$r) | Out-Null
  $ex = [WE]::GetWindowLong($h, -20)
  $st = [WE]::GetWindowLong($h, -16)
  $vis = [WE]::IsWindowVisible($h)
  $par = [WE]::GetParent($h)
  Write-Host ("hwnd={0} vis={1} par={2} ex={3:X8} st={4:X8} rect={5},{6},{7},{8} cls='{9}' title='{10}'" -f `
    $h, $vis, $par, $ex, $st, $r.L, $r.T, $r.R, $r.B, $cls, $ttl)
}
