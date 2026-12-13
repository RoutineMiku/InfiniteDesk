# 量化对比：任务栏区域像素均值/差异，客观判断材质是否真的生效
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Drawing
Add-Type -AssemblyName System.Windows.Forms

Add-Type -TypeDefinition @"
using System;
using System.Runtime.InteropServices;
public static class TB2 {
  [StructLayout(LayoutKind.Sequential)]
  public struct ACCENTPOLICY { public int AccentState; public int AccentFlags; public int GradientColor; public int AnimationId; }
  [StructLayout(LayoutKind.Sequential)]
  public struct WCADATA { public int Attribute; public IntPtr Data; public int SizeOfData; }
  [DllImport("user32.dll")] static extern int SetWindowCompositionAttribute(IntPtr h, ref WCADATA d);
  [DllImport("dwmapi.dll")] static extern int DwmSetWindowAttribute(IntPtr h, int a, ref int v, int s);
  [DllImport("user32.dll", CharSet=CharSet.Unicode)] static extern IntPtr FindWindow(string c, string n);
  public static IntPtr Bar() { return FindWindow("Shell_TrayWnd", null); }
  public static int Backdrop(int type) { int v = type; return DwmSetWindowAttribute(Bar(), 38, ref v, 4); }
  public static int Accent(int state, int flags, int color) {
    ACCENTPOLICY ap = new ACCENTPOLICY();
    ap.AccentState = state; ap.AccentFlags = flags; ap.GradientColor = color; ap.AnimationId = 0;
    WCADATA d = new WCADATA();
    d.Attribute = 19; d.SizeOfData = Marshal.SizeOf(ap);
    d.Data = Marshal.AllocHGlobal(d.SizeOfData);
    try { Marshal.StructureToPtr(ap, d.Data, false); return SetWindowCompositionAttribute(Bar(), ref d); }
    finally { Marshal.FreeHGlobal(d.Data); }
  }
}
"@

$bounds = [System.Windows.Forms.Screen]::PrimaryScreen.Bounds
$rect = New-Object System.Drawing.Rectangle 0, ($bounds.Height - 50), $bounds.Width, 50

function Grab() {
  $bmp = New-Object System.Drawing.Bitmap $rect.Width, $rect.Height
  $g = [System.Drawing.Graphics]::FromImage($bmp)
  $g.CopyFromScreen($rect.Location, [System.Drawing.Point]::Empty, $rect.Size)
  $g.Dispose()
  return $bmp
}

# 取任务栏「空白区」若干采样点（避开图标），算平均色
function Sample($bmp) {
  $xs = @(30, 300, 700, 1100, 1500, 1750)
  $sum = 0; $n = 0; $vals = @()
  foreach ($x in $xs) {
    if ($x -ge $bmp.Width) { continue }
    $c = $bmp.GetPixel($x, 25)
    $vals += ('{0:X2}{1:X2}{2:X2}' -f $c.R, $c.G, $c.B)
    $sum += $c.R + $c.G + $c.B; $n += 3
  }
  return ('avg=' + [math]::Round($sum / $n, 1) + '  pts=' + ($vals -join ','))
}

function Diff($a, $b) {
  $d = 0; $max = 0
  for ($y = 0; $y -lt $a.Height; $y += 2) {
    for ($x = 0; $x -lt $a.Width; $x += 4) {
      $p = $a.GetPixel($x, $y); $q = $b.GetPixel($x, $y)
      $e = [math]::Abs($p.R - $q.R) + [math]::Abs($p.G - $q.G) + [math]::Abs($p.B - $q.B)
      $d += $e; if ($e -gt $max) { $max = $e }
    }
  }
  return ('meanDiff=' + [math]::Round($d / (($a.Height / 2) * ($a.Width / 4)), 2) + ' maxDiff=' + $max)
}

$base = Grab
Write-Output ('BASE      ' + (Sample $base))

$steps = @(
  @{ n = 'accent4-acrylic'; f = { [TB2]::Accent(4, 2, 0x40000000) } },
  @{ n = 'accent2-clear';   f = { [TB2]::Accent(2, 0, 0x00000000) } },
  @{ n = 'accent5-host';    f = { [TB2]::Accent(5, 2, 0) } },
  @{ n = 'backdrop3';       f = { [TB2]::Backdrop(3) } },
  @{ n = 'backdrop2';       f = { [TB2]::Backdrop(2) } }
)
foreach ($s in $steps) {
  & $s.f | Out-Null
  Start-Sleep -Milliseconds 800
  $now = Grab
  Write-Output ($s.n.PadRight(16) + (Sample $now) + '  ' + (Diff $base $now))
  $now.Dispose()
}
$base.Dispose()
Write-Output '--- 还原 ---'
[TB2]::Backdrop(1) | Out-Null
[TB2]::Accent(0, 0, 0) | Out-Null
Write-Output 'restored'
