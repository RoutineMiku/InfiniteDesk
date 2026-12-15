param([string]$Title = 'InfiniteDesk')
$ErrorActionPreference = 'Stop'
Add-Type -TypeDefinition @'
using System;
using System.Text;
using System.Runtime.InteropServices;
public static class WT {
  public delegate bool EnumProc(IntPtr h, IntPtr l);
  [DllImport("user32.dll")] public static extern bool EnumWindows(EnumProc cb, IntPtr l);
  [DllImport("user32.dll", CharSet=CharSet.Unicode)] public static extern int GetWindowText(IntPtr h, StringBuilder sb, int max);
  [DllImport("user32.dll", CharSet=CharSet.Unicode)] public static extern int GetClassName(IntPtr h, StringBuilder sb, int max);
  [DllImport("user32.dll")] public static extern bool IsIconic(IntPtr h);
  [DllImport("user32.dll")] public static extern bool IsWindowVisible(IntPtr h);
  [DllImport("user32.dll")] public static extern void keybd_event(byte vk, byte scan, uint flags, IntPtr extra);
  [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr h, out RECT r);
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
function Report($label, $h) {
  $d = [WT]::Progman()
  Write-Output ("$label zRel=" + [WT]::ZRel($h, $d) + " iconic=" + [WT]::IsIconic($h) + " visible=" + [WT]::IsWindowVisible($h))
}
$h = [WT]::Surface($Title)
if ($h -eq [IntPtr]::Zero) { Write-Output 'NOT FOUND'; exit }
Write-Output ("surface=" + $h.ToInt64())
Report '[0] 初始        ' $h
[WT]::WinD()
Start-Sleep -Milliseconds 350
Report '[1] Win+D 之后   ' $h
# 用仓库里修好的 desktop.ps1 手动重挂一次
$script = 'C:\Users\15656\Desktop\infinitedesk\native\desktop.ps1'
$out = & powershell -NoProfile -ExecutionPolicy Bypass -File $script -Action pin -Hwnd $h.ToInt64() 2>&1
Write-Output ("[2] pin 返回: " + ($out -join ' '))
Start-Sleep -Milliseconds 300
Report '[3] 修好后       ' $h
[WT]::WinD()
Start-Sleep -Milliseconds 500
Report '[4] 再按一次     ' $h
