param([int]$X = 1400, [int]$Y = 1046, [int]$W = 250, [int]$H = 28)
# 任务栏全透明探针：枚举任务栏窗口树 + 采样像素
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Drawing
Add-Type -AssemblyName System.Windows.Forms

Add-Type -TypeDefinition @'
using System;
using System.Text;
using System.Runtime.InteropServices;
public static class TBProbe {
  public delegate bool EnumProc(IntPtr h, IntPtr l);
  [DllImport("user32.dll")] public static extern bool EnumWindows(EnumProc cb, IntPtr l);
  [DllImport("user32.dll")] public static extern bool EnumChildWindows(IntPtr p, EnumProc cb, IntPtr l);
  [DllImport("user32.dll", CharSet=CharSet.Unicode)] public static extern int GetClassName(IntPtr h, StringBuilder sb, int max);
  [DllImport("user32.dll", CharSet=CharSet.Unicode)] public static extern int GetWindowText(IntPtr h, StringBuilder sb, int max);
  [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr h, out RECT r);
  [DllImport("user32.dll")] public static extern bool IsWindowVisible(IntPtr h);
  [DllImport("user32.dll")] public static extern IntPtr FindWindow(string cls, string name);
  [StructLayout(LayoutKind.Sequential)] public struct RECT { public int L, T, R, B; }
  public static string Dump(IntPtr root, int depth) {
    StringBuilder outp = new StringBuilder();
    EnumChildWindows(root, delegate(IntPtr h, IntPtr l) {
      StringBuilder c = new StringBuilder(128); GetClassName(h, c, 128);
      StringBuilder t = new StringBuilder(128); GetWindowText(h, t, 128);
      RECT r; GetWindowRect(h, out r);
      outp.Append(new string(' ', depth * 2));
      outp.Append("hwnd=" + h.ToInt64() + " cls=" + c + " title=" + t + " vis=" + IsWindowVisible(h)
        + " rect=[" + r.L + "," + r.T + "," + (r.R - r.L) + "," + (r.B - r.T) + "]\n");
      return true;
    }, IntPtr.Zero);
    return outp.ToString();
  }
}
'@

function Get-Avg {
  $b = [System.Windows.Forms.Screen]::PrimaryScreen.Bounds
  $bmp = New-Object System.Drawing.Bitmap $b.Width, $b.Height
  $g = [System.Drawing.Graphics]::FromImage($bmp)
  $g.CopyFromScreen($b.Location, [System.Drawing.Point]::Empty, $b.Size)
  $sum = 0; $n = 0
  for ($i = $X; $i -lt ($X + $W); $i += 3) {
    for ($j = $Y; $j -lt ($Y + $H); $j += 3) {
      $c = $bmp.GetPixel($i, $j); $sum += ($c.R + $c.G + $c.B) / 3; $n++
    }
  }
  $g.Dispose(); $bmp.Dispose()
  [math]::Round($sum / $n, 1)
}

$tray = [TBProbe]::FindWindow('Shell_TrayWnd', $null)
Write-Output ("TRAY hwnd=" + $tray.ToInt64())
Write-Output ([TBProbe]::Dump($tray, 1))
Write-Output ("AVG now = " + (Get-Avg))
$et = (Get-ItemProperty 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Themes\Personalize' -Name EnableTransparency -ErrorAction SilentlyContinue).EnableTransparency
Write-Output ("EnableTransparency = " + $et)
$adv = 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Explorer\Advanced'
foreach ($k in 'TaskbarAcrylicOpacity','TaskbarAcrylicTint','TaskbarAl','TaskbarSi') {
  $v = (Get-ItemProperty $adv -Name $k -ErrorAction SilentlyContinue).$k
  Write-Output ($k + " = " + $v)
}
