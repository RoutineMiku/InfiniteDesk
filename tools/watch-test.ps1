param([string]$Title = 'InfiniteDesk')
$ErrorActionPreference = 'Stop'
foreach ($v in 'HTTP_PROXY','HTTPS_PROXY','ALL_PROXY','http_proxy','https_proxy','all_proxy','NO_PROXY','no_proxy') {
  if (Test-Path "env:$v") { Remove-Item "env:$v" -ErrorAction SilentlyContinue }
}
Add-Type -TypeDefinition @'
using System;
using System.Text;
using System.Runtime.InteropServices;
public static class WTEST {
  public delegate bool EnumProc(IntPtr h, IntPtr l);
  [DllImport("user32.dll")] public static extern bool EnumWindows(EnumProc cb, IntPtr l);
  [DllImport("user32.dll", CharSet=CharSet.Unicode)] public static extern int GetWindowText(IntPtr h, StringBuilder sb, int max);
  [DllImport("user32.dll", CharSet=CharSet.Unicode)] public static extern int GetClassName(IntPtr h, StringBuilder sb, int max);
  [DllImport("user32.dll")] public static extern void keybd_event(byte vk, byte scan, uint flags, IntPtr extra);
  [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr h, out RECT r);
  [DllImport("user32.dll")] public static extern int GetWindowLong(IntPtr h, int i);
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
$h = [WTEST]::Surface($Title)
if ($h -eq [IntPtr]::Zero) { Write-Output 'NOT FOUND'; exit }
$d = [WTEST]::Progman()
$log = 'C:\Users\15656\Desktop\infinitedesk\.workbuddy\watch-test.log'
$proc = Start-Process -FilePath 'powershell' -PassThru -WindowStyle Hidden `
  -ArgumentList '-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File',
    'C:\Users\15656\Desktop\infinitedesk\native\desktop.ps1', '-Action', 'watch',
    '-Hwnd', $h.ToInt64(), '-Interval', '200' -RedirectStandardOutput $log
Write-Output ("watch pid=" + $proc.Id)
Start-Sleep -Seconds 2
Write-Output ("[0] 初始 zRel=" + [WTEST]::ZRel($h, $d) + " ex=0x" + [WTEST]::GetWindowLong($h, -20).ToString('X8'))
[WTEST]::WinD()
Start-Sleep -Milliseconds 700
Write-Output ("[1] Win+D 后 zRel=" + [WTEST]::ZRel($h, $d) + " ex=0x" + [WTEST]::GetWindowLong($h, -20).ToString('X8'))
Start-Sleep -Milliseconds 1500
Write-Output ("[2] +1.5s   zRel=" + [WTEST]::ZRel($h, $d) + " ex=0x" + [WTEST]::GetWindowLong($h, -20).ToString('X8'))
[WTEST]::WinD()
Start-Sleep -Milliseconds 900
Write-Output ("[3] 复原    zRel=" + [WTEST]::ZRel($h, $d) + " ex=0x" + [WTEST]::GetWindowLong($h, -20).ToString('X8'))
Stop-Process -Id $proc.Id -Force -ErrorAction SilentlyContinue
Write-Output '--- watch 日志 ---'
Get-Content $log -ErrorAction SilentlyContinue | Select-Object -Last 12
