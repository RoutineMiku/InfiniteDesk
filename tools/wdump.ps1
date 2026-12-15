param([string]$Title = 'InfiniteDesk')
$ErrorActionPreference = 'Stop'
Add-Type -TypeDefinition @'
using System;
using System.Text;
using System.Runtime.InteropServices;
public static class WDUMP {
  public delegate bool EnumProc(IntPtr h, IntPtr l);
  [DllImport("user32.dll")] public static extern bool EnumWindows(EnumProc cb, IntPtr l);
  [DllImport("user32.dll", CharSet=CharSet.Unicode)] public static extern int GetWindowText(IntPtr h, StringBuilder sb, int max);
  [DllImport("user32.dll", CharSet=CharSet.Unicode)] public static extern int GetClassName(IntPtr h, StringBuilder sb, int max);
  [DllImport("user32.dll")] public static extern void keybd_event(byte vk, byte scan, uint flags, IntPtr extra);
  [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr h, out RECT r);
  [DllImport("user32.dll")] public static extern bool IsWindowVisible(IntPtr h);
  [DllImport("user32.dll")] public static extern IntPtr GetParent(IntPtr h);
  [StructLayout(LayoutKind.Sequential)] public struct RECT { public int L, T, R, B; }
  public static IntPtr Surface(string contains) {
    IntPtr best = IntPtr.Zero; long area = -1;
    EnumWindows(delegate(IntPtr h, IntPtr l) {
      StringBuilder sb = new StringBuilder(512); GetWindowText(h, sb, 512);
      if (!sb.ToString().Contains(contains)) return true;
      RECT r; GetWindowRect(h, out r);
      long a = (long)(r.R - r.L) * (r.B - r.T);
      if (a > area) { area = a; best = h; }
      return true;
    }, IntPtr.Zero);
    return best;
  }
  public static void WinD() {
    keybd_event(0x5B, 0, 0, IntPtr.Zero);
    keybd_event(0x44, 0, 0, IntPtr.Zero);
    keybd_event(0x44, 0, 2, IntPtr.Zero);
    keybd_event(0x5B, 0, 2, IntPtr.Zero);
  }
  public static void Dump(IntPtr target) {
    int i = 0;
    EnumWindows(delegate(IntPtr h, IntPtr l) {
      if (IsWindowVisible(h)) {
        StringBuilder c = new StringBuilder(64); GetClassName(h, c, 64);
        StringBuilder t = new StringBuilder(128); GetWindowText(h, t, 128);
        RECT r; GetWindowRect(h, out r);
        string mark = (h == target) ? "  <<< 磁贴层" : "";
        if (c.ToString() == "Progman" || c.ToString() == "WorkerW" || h == target || r.B - r.T > 900) {
          Console.WriteLine("[" + i + "] " + c + " hwnd=" + h.ToInt64() + " rect=[" + r.L + "," + r.T + "," + (r.R - r.L) + "," + (r.B - r.T) + "] parent=" + GetParent(h).ToInt64() + " '" + t + "'" + mark);
        }
      }
      i++;
      return true;
    }, IntPtr.Zero);
  }
}
'@
$h = [WDUMP]::Surface($Title)
Write-Output '=== Win+D 之前 ==='
[WDUMP]::Dump($h)
[WDUMP]::WinD()
Start-Sleep -Milliseconds 500
Write-Output '=== Win+D 之后 ==='
[WDUMP]::Dump($h)
[WDUMP]::WinD()
Start-Sleep -Milliseconds 500
