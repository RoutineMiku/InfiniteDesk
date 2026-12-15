param([string]$Title = 'InfiniteDesk')
$ErrorActionPreference = 'Stop'
Add-Type -TypeDefinition @'
using System;
using System.Text;
using System.Runtime.InteropServices;
public static class WTOP {
  public delegate bool EnumProc(IntPtr h, IntPtr l);
  [DllImport("user32.dll")] public static extern bool EnumWindows(EnumProc cb, IntPtr l);
  [DllImport("user32.dll", CharSet=CharSet.Unicode)] public static extern int GetWindowText(IntPtr h, StringBuilder sb, int max);
  [DllImport("user32.dll", CharSet=CharSet.Unicode)] public static extern int GetClassName(IntPtr h, StringBuilder sb, int max);
  [DllImport("user32.dll")] public static extern void keybd_event(byte vk, byte scan, uint flags, IntPtr extra);
  [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr h, out RECT r);
  [DllImport("user32.dll")] public static extern bool SetWindowPos(IntPtr h, IntPtr after, int x, int y, int cx, int cy, uint flags);
  [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr h);
  [DllImport("user32.dll")] public static extern bool ShowWindow(IntPtr h, int cmd);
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
  public static IntPtr Progman() {
    IntPtr f = IntPtr.Zero;
    EnumWindows(delegate(IntPtr h, IntPtr l) {
      StringBuilder c = new StringBuilder(64); GetClassName(h, c, 64);
      if (c.ToString() == "Progman") { f = h; return false; }
      return true;
    }, IntPtr.Zero);
    return f;
  }
  public static int ZRel(IntPtr t, IntPtr d) {
    int ti = -1, di = -1, i = 0;
    EnumWindows(delegate(IntPtr h, IntPtr l) {
      if (h == t) ti = i;
      if (h == d) di = i;
      i++; return true;
    }, IntPtr.Zero);
    return (ti >= 0 && di >= 0) ? ti - di : -999;
  }
  public static void WinD() {
    keybd_event(0x5B, 0, 0, IntPtr.Zero);
    keybd_event(0x44, 0, 0, IntPtr.Zero);
    keybd_event(0x44, 0, 2, IntPtr.Zero);
    keybd_event(0x5B, 0, 2, IntPtr.Zero);
  }
}
'@
$h = [WTOP]::Surface($Title)
$d = [WTOP]::Progman()
Write-Output ("[0] 初始 zRel=" + [WTOP]::ZRel($h, $d))
[WTOP]::WinD()
Start-Sleep -Milliseconds 400
Write-Output ("[1] Win+D 后 zRel=" + [WTOP]::ZRel($h, $d))

$r1 = [WTOP]::SetWindowPos($h, $d, 0, 0, 0, 0, 0x0001 -bor 0x0002 -bor 0x0010 -bor 0x0040)
Write-Output ("[A] SetWindowPos(above progman) rc=" + $r1 + " zRel=" + [WTOP]::ZRel($h, $d))

$r2 = [WTOP]::SetWindowPos($h, [IntPtr]::Zero, 0, 0, 0, 0, 0x0001 -bor 0x0002 -bor 0x0010 -bor 0x0040)
Write-Output ("[B] SetWindowPos(HWND_TOP)     rc=" + $r2 + " zRel=" + [WTOP]::ZRel($h, $d))

$r3 = [WTOP]::ShowWindow($h, 5)   # SW_SHOW
Write-Output ("[C] ShowWindow(SW_SHOW)       rc=" + $r3 + " zRel=" + [WTOP]::ZRel($h, $d))
$r4 = [WTOP]::SetWindowPos($h, $d, 0, 0, 0, 0, 0x0001 -bor 0x0002 -bor 0x0010 -bor 0x0040)
Write-Output ("[D] 再次挂 Progman 上         rc=" + $r4 + " zRel=" + [WTOP]::ZRel($h, $d))
Start-Sleep -Milliseconds 300
Write-Output ("[E] +300ms                    zRel=" + [WTOP]::ZRel($h, $d))
[WTOP]::WinD()
Start-Sleep -Milliseconds 500
Write-Output ("[F] 复原                      zRel=" + [WTOP]::ZRel($h, $d))
