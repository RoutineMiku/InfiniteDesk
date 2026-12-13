# 点开始按钮 → 立刻截图 + 枚举窗口（证明菜单到底有没有打开）
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Drawing
Add-Type -AssemblyName System.Windows.Forms
Add-Type -AssemblyName UIAutomationClient, UIAutomationTypes
Add-Type -TypeDefinition @"
using System;using System.Runtime.InteropServices;using System.Text;
public static class MO {
  [DllImport("user32.dll")] public static extern bool SetCursorPos(int x, int y);
  [DllImport("user32.dll")] public static extern void mouse_event(uint f, uint dx, uint dy, uint d, IntPtr e);
  [DllImport("user32.dll")] public static extern bool GetCursorPos(out POINT p);
  [StructLayout(LayoutKind.Sequential)] public struct POINT { public int X; public int Y; }
  [StructLayout(LayoutKind.Sequential)] public struct RECT { public int Left, Top, Right, Bottom; }
  [DllImport("user32.dll")] public static extern bool EnumWindows(EnumProc cb, IntPtr l);
  [DllImport("user32.dll")] public static extern bool EnumChildWindows(IntPtr p, EnumProc cb, IntPtr l);
  [DllImport("user32.dll", CharSet=CharSet.Unicode)] public static extern int GetClassName(IntPtr h, StringBuilder s, int m);
  [DllImport("user32.dll")] public static extern int GetWindowThreadProcessId(IntPtr h, out int pid);
  [DllImport("user32.dll")] public static extern bool IsWindowVisible(IntPtr h);
  [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr h, out RECT r);
  public delegate bool EnumProc(IntPtr h, IntPtr l);
  public static string D(IntPtr h) {
    StringBuilder sb = new StringBuilder(256); GetClassName(h, sb, 256);
    int pid; GetWindowThreadProcessId(h, out pid);
    RECT r; GetWindowRect(h, out r);
    return pid + "|" + h.ToInt64() + "|" + sb.ToString() + "|" + (r.Right-r.Left) + "x" + (r.Bottom-r.Top) + "|" + r.Left + "," + r.Top + "|" + (IsWindowVisible(h)?"vis":"hid");
  }
  public static string[] All(int[] pids) {
    var o = new System.Collections.Generic.List<string>();
    EnumWindows(delegate(IntPtr h, IntPtr l) {
      int pid; GetWindowThreadProcessId(h, out pid);
      if (Array.IndexOf(pids, pid) >= 0) o.Add("TOP   " + D(h));
      EnumChildWindows(h, delegate(IntPtr c, IntPtr l2) {
        int cp; GetWindowThreadProcessId(c, out cp);
        if (Array.IndexOf(pids, cp) >= 0) o.Add("CHILD " + D(c));
        return true;
      }, IntPtr.Zero);
      return true;
    }, IntPtr.Zero);
    return o.ToArray();
  }
}
"@

function Snap($name) {
  $b = [System.Windows.Forms.Screen]::PrimaryScreen.Bounds
  $bmp = New-Object System.Drawing.Bitmap $b.Width, $b.Height
  $g = [System.Drawing.Graphics]::FromImage($bmp)
  $g.CopyFromScreen(0, 0, 0, 0, $b.Size); $g.Dispose()
  $bmp.Save((Resolve-Path '.workbuddy').Path + "\$name.png", [System.Drawing.Imaging.ImageFormat]::Png)
  $bmp.Dispose()
}

$pids = @(Get-Process -Name 'StartMenuExperienceHost', 'ShellHost' -ErrorAction SilentlyContinue | ForEach-Object { $_.Id })
$root = [System.Windows.Automation.AutomationElement]::RootElement
$cond = New-Object System.Windows.Automation.PropertyCondition([System.Windows.Automation.AutomationElement]::AutomationIdProperty, 'StartButton')
$btn = $root.FindFirst([System.Windows.Automation.TreeScope]::Descendants, $cond)
$r = $btn.Current.BoundingRectangle
$cx = [int]($r.X + $r.Width/2); $cy = [int]($r.Y + $r.Height/2)
Write-Output ("StartButton @ " + $cx + ',' + $cy)

$old = New-Object MO+POINT
[MO]::GetCursorPos([ref]$old) | Out-Null
[MO]::SetCursorPos($cx, $cy) | Out-Null
Start-Sleep -Milliseconds 400
[MO]::mouse_event(0x0002,0,0,0,[IntPtr]::Zero); Start-Sleep -Milliseconds 60
[MO]::mouse_event(0x0004,0,0,0,[IntPtr]::Zero)
Start-Sleep -Milliseconds 1200
Snap 'sm-open'
Write-Output '--- 打开时窗口 ---'
[MO]::All($pids) | ForEach-Object { Write-Output $_ }
Start-Sleep -Milliseconds 400
[MO]::mouse_event(0x0002,0,0,0,[IntPtr]::Zero); Start-Sleep -Milliseconds 60
[MO]::mouse_event(0x0004,0,0,0,[IntPtr]::Zero)
Start-Sleep -Milliseconds 800
[MO]::SetCursorPos($old.X, $old.Y) | Out-Null
Write-Output 'done'
