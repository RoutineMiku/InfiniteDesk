# 打开开始菜单 → 用 WindowFromPoint 找菜单真正属于哪个进程 / 窗口类
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Drawing
Add-Type -AssemblyName System.Windows.Forms
Add-Type -AssemblyName UIAutomationClient, UIAutomationTypes
Add-Type -TypeDefinition @"
using System;using System.Runtime.InteropServices;using System.Text;
public static class W {
  [StructLayout(LayoutKind.Sequential)] public struct PT { public int X, Y; }
  [StructLayout(LayoutKind.Sequential)] public struct RECT { public int Left, Top, Right, Bottom; }
  [DllImport("user32.dll")] public static extern bool SetCursorPos(int x, int y);
  [DllImport("user32.dll")] public static extern void mouse_event(uint f, uint dx, uint dy, uint d, IntPtr e);
  [DllImport("user32.dll")] public static extern IntPtr WindowFromPoint(PT p);
  [DllImport("user32.dll")] public static extern IntPtr GetAncestor(IntPtr h, uint f);
  [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
  [DllImport("user32.dll", CharSet=CharSet.Unicode)] public static extern int GetClassName(IntPtr h, StringBuilder s, int m);
  [DllImport("user32.dll")] public static extern int GetWindowThreadProcessId(IntPtr h, out int pid);
  [DllImport("user32.dll")] public static extern bool IsWindowVisible(IntPtr h);
  [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr h, out RECT r);
  public static string D(IntPtr h) {
    StringBuilder sb = new StringBuilder(256); GetClassName(h, sb, 256);
    int pid; GetWindowThreadProcessId(h, out pid);
    RECT r; GetWindowRect(h, out r);
    string pn = "?";
    try { pn = System.Diagnostics.Process.GetProcessById(pid).ProcessName; } catch {}
    return "hwnd=" + h.ToInt64() + " cls=" + sb.ToString() + " pid=" + pid + "(" + pn + ")" +
      " size=" + (r.Right-r.Left) + "x" + (r.Bottom-r.Top) + " at " + r.Left + "," + r.Top + " " + (IsWindowVisible(h)?"vis":"hid");
  }
  public static string Chain(int x, int y) {
    PT p; p.X = x; p.Y = y;
    IntPtr w = WindowFromPoint(p);
    IntPtr root = GetAncestor(w, 2);
    IntPtr host = GetAncestor(w, 3);  // GA_ROOTOWNER
    return "pt(" + x + "," + y + ")\n   wfp   " + D(w) + "\n   root  " + D(root) + "\n   owner " + D(host);
  }
}
"@

$root = [System.Windows.Automation.AutomationElement]::RootElement
$cond = New-Object System.Windows.Automation.PropertyCondition([System.Windows.Automation.AutomationElement]::AutomationIdProperty, 'StartButton')
$btn = $root.FindFirst([System.Windows.Automation.TreeScope]::Descendants, $cond)
$r = $btn.Current.BoundingRectangle
$cx = [int]($r.X + $r.Width/2); $cy = [int]($r.Y + $r.Height/2)
[W]::SetCursorPos($cx, $cy) | Out-Null
Start-Sleep -Milliseconds 300
[W]::mouse_event(0x0002,0,0,0,[IntPtr]::Zero); Start-Sleep -Milliseconds 60
[W]::mouse_event(0x0004,0,0,0,[IntPtr]::Zero)
Start-Sleep -Milliseconds 1500

Write-Output '=== 菜单内取样点 ==='
foreach ($pt in @(@(500,260), @(700,187), @(1000,700), @(1400,300), @(450,1000))) {
  Write-Output ([W]::Chain($pt[0], $pt[1]))
}
Write-Output '=== 前台窗口 ==='
Write-Output ([W]::D([W]::GetForegroundWindow()))

Write-Output '=== 关掉 ==='
[W]::SetCursorPos($cx, $cy) | Out-Null
Start-Sleep -Milliseconds 200
[W]::mouse_event(0x0002,0,0,0,[IntPtr]::Zero); Start-Sleep -Milliseconds 60
[W]::mouse_event(0x0004,0,0,0,[IntPtr]::Zero)
Start-Sleep -Milliseconds 800
