param([string]$Title = 'InfiniteDesk')
$ErrorActionPreference = 'Stop'
Add-Type -TypeDefinition @'
using System;
using System.Text;
using System.Runtime.InteropServices;
public static class WZ {
  public delegate bool EnumProc(IntPtr h, IntPtr l);
  [DllImport("user32.dll")] public static extern bool EnumWindows(EnumProc cb, IntPtr l);
  [DllImport("user32.dll", CharSet=CharSet.Unicode)] public static extern int GetWindowText(IntPtr h, StringBuilder sb, int max);
  [DllImport("user32.dll", CharSet=CharSet.Unicode)] public static extern int GetClassName(IntPtr h, StringBuilder sb, int max);
  [DllImport("user32.dll")] public static extern void keybd_event(byte vk, byte scan, uint flags, IntPtr extra);
  [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr h, out RECT r);
  [DllImport("user32.dll")] public static extern bool SetWindowPos(IntPtr h, IntPtr after, int x, int y, int cx, int cy, uint flags);
  [DllImport("user32.dll")] public static extern bool BringWindowToTop(IntPtr h);
  [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr h);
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
$h = [WZ]::Surface($Title)
$d = [WZ]::Progman()
Write-Output ("surface=" + $h.ToInt64() + " progman=" + $d.ToInt64())
Write-Output ("[0] 初始 zRel=" + [WZ]::ZRel($h, $d))
[WZ]::WinD()
Start-Sleep -Milliseconds 300
Write-Output ("[1] Win+D 后 zRel=" + [WZ]::ZRel($h, $d))

# A: SetWindowPos 到 Progman 之上（不激活）
[void][WZ]::SetWindowPos($h, $d, 0, 0, 0, 0, 0x0001 -bor 0x0002 -bor 0x0010 -bor 0x0040)
Write-Output ("[A] 立即     zRel=" + [WZ]::ZRel($h, $d))
Start-Sleep -Milliseconds 60
Write-Output ("[A] +60ms    zRel=" + [WZ]::ZRel($h, $d))
Start-Sleep -Milliseconds 300
Write-Output ("[A] +360ms   zRel=" + [WZ]::ZRel($h, $d))

# B: BringWindowToTop
[void][WZ]::BringWindowToTop($h)
Write-Output ("[B] 立即     zRel=" + [WZ]::ZRel($h, $d))
Start-Sleep -Milliseconds 300
Write-Output ("[B] +300ms   zRel=" + [WZ]::ZRel($h, $d))

# C: 再放到 Progman 之上
[void][WZ]::SetWindowPos($h, $d, 0, 0, 0, 0, 0x0001 -bor 0x0002 -bor 0x0010 -bor 0x0040)
Start-Sleep -Milliseconds 200
Write-Output ("[C] 再挂一次 zRel=" + [WZ]::ZRel($h, $d))
[WZ]::WinD()
Start-Sleep -Milliseconds 500
Write-Output ("[D] 复原     zRel=" + [WZ]::ZRel($h, $d))
