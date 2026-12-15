$ErrorActionPreference = 'Stop'
Add-Type -TypeDefinition @'
using System;
using System.Text;
using System.Collections.Generic;
using System.Runtime.InteropServices;
public static class WE2 {
  public delegate bool EnumProc(IntPtr h, IntPtr l);
  [DllImport("user32.dll")] public static extern bool EnumWindows(EnumProc cb, IntPtr l);
  [DllImport("user32.dll", CharSet=CharSet.Unicode)] public static extern int GetWindowText(IntPtr h, StringBuilder sb, int max);
  [DllImport("user32.dll", CharSet=CharSet.Unicode)] public static extern int GetClassName(IntPtr h, StringBuilder sb, int max);
  [DllImport("user32.dll")] public static extern bool IsIconic(IntPtr h);
  [DllImport("user32.dll")] public static extern bool IsWindowVisible(IntPtr h);
  [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr h, out uint pid);
  [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr h, out RECT r);
  [StructLayout(LayoutKind.Sequential)] public struct RECT { public int L, T, R, B; }

  public static void List(uint[] pids) {
    HashSet<uint> set = new HashSet<uint>(pids);
    EnumWindows(delegate(IntPtr h, IntPtr l) {
      uint p; GetWindowThreadProcessId(h, out p);
      if (!set.Contains(p)) return true;
      StringBuilder sb = new StringBuilder(256); GetWindowText(h, sb, 256);
      StringBuilder cb = new StringBuilder(256); GetClassName(h, cb, 256);
      RECT r; GetWindowRect(h, out r);
      string st = IsIconic(h) ? "ICONIC" : (IsWindowVisible(h) ? "VISIBLE" : "HIDDEN");
      Console.WriteLine("pid=" + p + " hwnd=" + h.ToInt64() + " " + st + " cls=" + cb + " title='" + sb + "' rect=[" + r.L + "," + r.T + "," + (r.R - r.L) + "," + (r.B - r.T) + "]");
      return true;
    }, IntPtr.Zero);
  }
}
'@
$pids = @(Get-Process -Name infinitedesk -ErrorAction SilentlyContinue | Select-Object -ExpandProperty Id)
Write-Output ("pids=" + ($pids -join ','))
[WE2]::List([uint32[]]$pids)
