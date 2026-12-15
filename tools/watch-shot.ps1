param([string]$Title = 'InfiniteDesk')
$ErrorActionPreference = 'Stop'
foreach ($v in 'HTTP_PROXY','HTTPS_PROXY','ALL_PROXY','http_proxy','https_proxy','all_proxy','NO_PROXY','no_proxy') {
  if (Test-Path "env:$v") { Remove-Item "env:$v" -ErrorAction SilentlyContinue }
}
Add-Type -AssemblyName System.Drawing
Add-Type -AssemblyName System.Windows.Forms
Add-Type -TypeDefinition @'
using System;
using System.Text;
using System.Runtime.InteropServices;
public static class WSHOT {
  public delegate bool EnumProc(IntPtr h, IntPtr l);
  [DllImport("user32.dll")] public static extern bool EnumWindows(EnumProc cb, IntPtr l);
  [DllImport("user32.dll", CharSet=CharSet.Unicode)] public static extern int GetWindowText(IntPtr h, StringBuilder sb, int max);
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
  public static void WinD() {
    keybd_event(0x5B, 0, 0, IntPtr.Zero);
    keybd_event(0x44, 0, 0, IntPtr.Zero);
    keybd_event(0x44, 0, 2, IntPtr.Zero);
    keybd_event(0x5B, 0, 2, IntPtr.Zero);
  }
}
'@
$h = [WSHOT]::Surface($Title)
$log = 'C:\Users\15656\Desktop\infinitedesk\.workbuddy\watch-shot.log'
$proc = Start-Process -FilePath 'powershell' -PassThru -WindowStyle Hidden `
  -ArgumentList '-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File',
    'C:\Users\15656\Desktop\infinitedesk\native\desktop.ps1', '-Action', 'watch',
    '-Hwnd', $h.ToInt64(), '-Interval', '200' -RedirectStandardOutput $log
Start-Sleep -Seconds 2
[WSHOT]::WinD()
Start-Sleep -Milliseconds 1200
$out = 'C:\Users\15656\Desktop\infinitedesk\.workbuddy\wind-showdesktop.png'
$b = [System.Windows.Forms.Screen]::PrimaryScreen.Bounds
$bmp = New-Object System.Drawing.Bitmap $b.Width, $b.Height
$g = [System.Drawing.Graphics]::FromImage($bmp)
$g.CopyFromScreen($b.Location, [System.Drawing.Point]::Empty, $b.Size)
$g.Dispose(); $bmp.Save($out, [System.Drawing.Imaging.ImageFormat]::Png); $bmp.Dispose()
Write-Output $out
[WSHOT]::WinD()
Start-Sleep -Milliseconds 800
Stop-Process -Id $proc.Id -Force -ErrorAction SilentlyContinue
