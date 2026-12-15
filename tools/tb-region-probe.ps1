param([int]$X = 1400, [int]$Y = 1046, [int]$W = 250, [int]$H = 28)
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Drawing
Add-Type -AssemblyName System.Windows.Forms
Add-Type -TypeDefinition @'
using System;
using System.Text;
using System.Runtime.InteropServices;
public static class TBR {
  public delegate bool EnumProc(IntPtr h, IntPtr l);
  [DllImport("user32.dll")] public static extern IntPtr FindWindow(string cls, string name);
  [DllImport("user32.dll")] public static extern bool EnumChildWindows(IntPtr p, EnumProc cb, IntPtr l);
  [DllImport("user32.dll", CharSet=CharSet.Unicode)] public static extern int GetClassName(IntPtr h, StringBuilder sb, int max);
  [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr h, out RECT r);
  [DllImport("user32.dll")] public static extern int SetWindowRgn(IntPtr h, IntPtr hrgn, bool redraw);
  [DllImport("gdi32.dll")] public static extern IntPtr CreateRectRgn(int l, int t, int rr, int b);
  [DllImport("gdi32.dll")] public static extern int CombineRgn(IntPtr dst, IntPtr src1, IntPtr src2, int mode);
  [DllImport("gdi32.dll")] public static extern bool DeleteObject(IntPtr o);
  [StructLayout(LayoutKind.Sequential)] public struct RECT { public int L, T, R, B; }
  public static IntPtr Bridge() {
    IntPtr found = IntPtr.Zero;
    EnumChildWindows(FindWindow("Shell_TrayWnd", null), delegate(IntPtr h, IntPtr l) {
      StringBuilder c = new StringBuilder(128); GetClassName(h, c, 128);
      if (c.ToString() == "Windows.UI.Composition.DesktopWindowContentBridge") { found = h; return false; }
      return true;
    }, IntPtr.Zero);
    return found;
  }
  /* 整条保留，再把 x∈[a,b) 这一段挖掉 */
  public static int Cut(IntPtr bridge, int a, int b) {
    RECT r; GetWindowRect(bridge, out r);
    IntPtr full = CreateRectRgn(0, 0, r.R - r.L, r.B - r.T);
    IntPtr hole = CreateRectRgn(a, 0, b, r.B - r.T);
    CombineRgn(full, full, hole, 4 /* RGN_DIFF */);
    DeleteObject(hole);
    int rc = SetWindowRgn(bridge, full, true);
    return rc;
  }
  public static void Clear(IntPtr bridge) { SetWindowRgn(bridge, IntPtr.Zero, true); }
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
  [math]::Round($sum / [math]::Max(1, $n), 1)
}
$bridge = [TBR]::Bridge()
Write-Output ("bridge=" + $bridge.ToInt64())
Write-Output ("[0] 当前 avg=" + (Get-Avg))
$rc = [TBR]::Cut($bridge, 1200, 1680)
Start-Sleep -Milliseconds 600
Write-Output ("[1] 挖掉 1200-1680 rc=" + $rc + " avg=" + (Get-Avg))
[void][TBR]::Clear($bridge)
Start-Sleep -Milliseconds 400
Write-Output ("[2] 还原 region avg=" + (Get-Avg))
