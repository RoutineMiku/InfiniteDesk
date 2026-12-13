# 列出进程的顶层窗口：类名 / 标题 / 可见性 / 位置
param([string]$Name = 'electron')
Add-Type -AssemblyName System.Runtime.InteropServices
Add-Type @'
using System;
using System.Text;
using System.Collections.Generic;
using System.Runtime.InteropServices;
public class WI {
  public delegate bool EnumProc(IntPtr h, IntPtr l);
  [DllImport("user32.dll")] public static extern bool EnumWindows(EnumProc cb, IntPtr l);
  [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr h, out uint pid);
  [DllImport("user32.dll", CharSet=CharSet.Unicode)] public static extern int GetWindowText(IntPtr h, StringBuilder s, int n);
  [DllImport("user32.dll", CharSet=CharSet.Unicode)] public static extern int GetClassName(IntPtr h, StringBuilder s, int n);
  [DllImport("user32.dll")] public static extern bool IsWindowVisible(IntPtr h);
  [DllImport("user32.dll")] public static extern bool IsIconic(IntPtr h);
  [StructLayout(LayoutKind.Sequential)] public struct RECT { public int L, T, R, B; }
  [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr h, out RECT r);
  public static List<string> Of(uint pid) {
    var list = new List<string>();
    EnumWindows(delegate(IntPtr h, IntPtr l) {
      uint p; GetWindowThreadProcessId(h, out p);
      if (p == pid) {
        StringBuilder t = new StringBuilder(256), c = new StringBuilder(256);
        GetWindowText(h, t, 256); GetClassName(h, c, 256);
        RECT r; GetWindowRect(h, out r);
        list.Add(h.ToInt64() + "|" + c + "|" + t + "|vis=" + IsWindowVisible(h) + "|min=" + IsIconic(h) + "|" + r.L + "," + r.T + "," + (r.R - r.L) + "x" + (r.B - r.T));
      }
      return true;
    }, IntPtr.Zero);
    return list;
  }
}
'@
Get-Process -Name $Name -ErrorAction SilentlyContinue | ForEach-Object {
  Write-Output ("== pid " + $_.Id + " ==")
  [WI]::Of([uint32]$_.Id) | ForEach-Object { Write-Output $_ }
}
