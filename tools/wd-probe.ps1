param([string]$Title = 'InfiniteDesk 桌面磁贴')
$ErrorActionPreference = 'Stop'
Add-Type -TypeDefinition @'
using System;
using System.Text;
using System.Runtime.InteropServices;
public static class WD {
  public delegate bool EnumProc(IntPtr h, IntPtr l);
  [DllImport("user32.dll")] public static extern bool EnumWindows(EnumProc cb, IntPtr l);
  [DllImport("user32.dll", CharSet=CharSet.Unicode)] public static extern int GetWindowText(IntPtr h, StringBuilder sb, int max);
  [DllImport("user32.dll", CharSet=CharSet.Unicode)] public static extern int GetClassName(IntPtr h, StringBuilder sb, int max);
  [DllImport("user32.dll")] public static extern bool IsIconic(IntPtr h);
  [DllImport("user32.dll")] public static extern bool IsWindowVisible(IntPtr h);
  [DllImport("user32.dll")] public static extern bool IsWindow(IntPtr h);
  [DllImport("user32.dll")] public static extern IntPtr GetParent(IntPtr h);
  [DllImport("user32.dll")] public static extern void keybd_event(byte vk, byte scan, uint flags, IntPtr extra);
  [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr h, out RECT r);
  [StructLayout(LayoutKind.Sequential)] public struct RECT { public int L, T, R, B; }

  public static IntPtr ByTitle(string contains) {
    IntPtr found = IntPtr.Zero;
    long bestArea = -1;
    EnumWindows(delegate(IntPtr h, IntPtr l) {
      StringBuilder sb = new StringBuilder(512); GetWindowText(h, sb, 512);
      if (sb.ToString().Contains(contains)) {
        RECT r; GetWindowRect(h, out r);
        long area = (long)(r.R - r.L) * (r.B - r.T);
        if (area > bestArea) { bestArea = area; found = h; }
      }
      return true;
    }, IntPtr.Zero);
    return found;
  }
  public static IntPtr TopByClass(string cls) {
    IntPtr found = IntPtr.Zero;
    EnumWindows(delegate(IntPtr h, IntPtr l) {
      StringBuilder sb = new StringBuilder(256); GetClassName(h, sb, 256);
      if (sb.ToString() == cls) { found = h; return false; }
      return true;
    }, IntPtr.Zero);
    return found;
  }
  public static int ZIndex(IntPtr target) {
    int idx = -1, i = 0;
    EnumWindows(delegate(IntPtr h, IntPtr l) {
      if (h == target) idx = i;
      i++; return true;
    }, IntPtr.Zero);
    return idx;
  }
  public static int ZIndexOf(IntPtr target, IntPtr other) {
    int ti = -1, oi = -1, i = 0;
    EnumWindows(delegate(IntPtr h, IntPtr l) {
      if (h == target) ti = i;
      if (h == other) oi = i;
      i++; return true;
    }, IntPtr.Zero);
    return (ti >= 0 && oi >= 0) ? (ti - oi) : -999;
  }
  public static void WinD() {
    keybd_event(0x5B, 0, 0, IntPtr.Zero);   // VK_LWIN down
    keybd_event(0x44, 0, 0, IntPtr.Zero);   // D down
    keybd_event(0x44, 0, 2, IntPtr.Zero);   // D up
    keybd_event(0x5B, 0, 2, IntPtr.Zero);   // VK_LWIN up
  }
}
'@
function Snap($label, $h) {
  $progman = [WD]::TopByClass('Progman')
  $r = New-Object WD+RECT
  [void][WD]::GetWindowRect($h, [ref]$r)
  $style = if ([WD]::IsIconic($h)) { 'ICONIC' } elseif ([WD]::IsWindowVisible($h)) { 'VISIBLE' } else { 'HIDDEN' }
  Write-Output ("$label  $style  parent=" + [WD]::GetParent($h).ToInt64() + " zRel=" + [WD]::ZIndexOf($h, $progman) + " rect=[" + $r.L + "," + $r.T + "," + ($r.R - $r.L) + "," + ($r.B - $r.T) + "]")
}
$h = [WD]::ByTitle($Title)
if ($h -eq [IntPtr]::Zero) { Write-Output 'NOT FOUND'; exit }
Write-Output ("surface hwnd=" + $h.ToInt64())
Snap '[0] 初始      ' $h
[WD]::WinD()
Start-Sleep -Milliseconds 120
Snap '[1] +120ms    ' $h
Start-Sleep -Milliseconds 400
Snap '[2] +520ms    ' $h
Start-Sleep -Milliseconds 1200
Snap '[3] +1.7s     ' $h
Start-Sleep -Milliseconds 2000
Snap '[4] +3.7s     ' $h
[WD]::WinD()
Start-Sleep -Milliseconds 600
Snap '[5] 再按一次   ' $h
