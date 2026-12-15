param([int]$X = 1400, [int]$Y = 1046, [int]$W = 250, [int]$H = 28)
# 全透明实验：逐个方案试，每次采样任务栏像素与「纯壁纸」对比
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Drawing
Add-Type -AssemblyName System.Windows.Forms

Add-Type -TypeDefinition @'
using System;
using System.Text;
using System.Runtime.InteropServices;
public static class TBLab {
  public delegate bool EnumProc(IntPtr h, IntPtr l);
  [DllImport("user32.dll")] public static extern bool EnumChildWindows(IntPtr p, EnumProc cb, IntPtr l);
  [DllImport("user32.dll", CharSet=CharSet.Unicode)] public static extern int GetClassName(IntPtr h, StringBuilder sb, int max);
  [DllImport("user32.dll")] public static extern IntPtr FindWindow(string cls, string name);
  [DllImport("user32.dll")] public static extern bool ShowWindow(IntPtr h, int cmd);
  [DllImport("user32.dll")] public static extern bool IsWindowVisible(IntPtr h);
  [DllImport("user32.dll")] public static extern int SetWindowCompositionAttribute(IntPtr h, ref WCA d);
  [DllImport("dwmapi.dll")] public static extern int DwmSetWindowAttribute(IntPtr h, int attr, ref int val, int size);
  [DllImport("user32.dll", CharSet=CharSet.Unicode)] public static extern IntPtr SendMessageTimeout(IntPtr h, uint m, IntPtr w, StringBuilder l, uint f, uint t, out IntPtr r);
  [StructLayout(LayoutKind.Sequential)] public struct ACCENT { public int State; public int Flags; public int Color; public int Anim; }
  [StructLayout(LayoutKind.Sequential)] public struct WCA { public int Attr; public IntPtr Data; public int Size; }

  public static IntPtr Tray() { return FindWindow("Shell_TrayWnd", null); }
  public static IntPtr Bridge() {
    IntPtr found = IntPtr.Zero;
    EnumChildWindows(Tray(), delegate(IntPtr h, IntPtr l) {
      StringBuilder c = new StringBuilder(128); GetClassName(h, c, 128);
      if (c.ToString() == "Windows.UI.Composition.DesktopWindowContentBridge") { found = h; return false; }
      return true;
    }, IntPtr.Zero);
    return found;
  }
  public static int Accent(IntPtr h, int state, int flags, int color) {
    ACCENT a = new ACCENT(); a.State = state; a.Flags = flags; a.Color = color; a.Anim = 0;
    WCA d = new WCA(); d.Attr = 19; d.Size = Marshal.SizeOf(a);
    d.Data = Marshal.AllocHGlobal(d.Size);
    try { Marshal.StructureToPtr(a, d.Data, false); return SetWindowCompositionAttribute(h, ref d); }
    finally { Marshal.FreeHGlobal(d.Data); }
  }
  public static int Backdrop(IntPtr h, int type) { return DwmSetWindowAttribute(h, 38, ref type, 4); }
  public static bool Broadcast(string s) {
    IntPtr r; StringBuilder sb = new StringBuilder(s);
    IntPtr p = SendMessageTimeout(new IntPtr(0xffff), 0x1A, IntPtr.Zero, sb, 0x2, 3000, out r);
    return p != IntPtr.Zero;
  }
}
'@

function Get-Avg {
  Write-Host ("  (dbg X=$X Y=$Y W=$W H=$H bounds=" + [System.Windows.Forms.Screen]::PrimaryScreen.Bounds.Width + ")")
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

$tray = [TBLab]::Tray()
$bridge = [TBLab]::Bridge()
Write-Output ("tray=" + $tray.ToInt64() + " bridge=" + $bridge.ToInt64())
Write-Output ("[0] 当前            avg=" + (Get-Avg))

# 纯壁纸基准：把任务栏藏起来再采样
[void][TBLab]::ShowWindow($tray, 0)
Start-Sleep -Milliseconds 400
Write-Output ("[1] 任务栏隐藏(壁纸) avg=" + (Get-Avg))
[void][TBLab]::ShowWindow($tray, 5)
Start-Sleep -Milliseconds 500
Write-Output ("[2] 任务栏恢复       avg=" + (Get-Avg))

# 方案 A：bridge 上 SetWindowCompositionAttribute = TRANSPARENTGRADIENT, alpha 0
$r = [TBLab]::Accent($bridge, 2, 2, 0)
Start-Sleep -Milliseconds 400
Write-Output ("[A] bridge accent2  rc=" + $r + " avg=" + (Get-Avg))

# 方案 B：bridge 上 DWM 系统背景类型 = NONE(1)
$r = [TBLab]::Backdrop($bridge, 1)
Start-Sleep -Milliseconds 400
Write-Output ("[B] bridge backdrop NONE rc=" + $r + " avg=" + (Get-Avg))

# 方案 C：tray 本体 backdrop NONE
$r = [TBLab]::Backdrop($tray, 1)
Start-Sleep -Milliseconds 400
Write-Output ("[C] tray backdrop NONE  rc=" + $r + " avg=" + (Get-Avg))

# 方案 D：注册表 TaskbarAcrylicOpacity = 0 + 广播
$adv = 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Explorer\Advanced'
New-ItemProperty -Path $adv -Name 'TaskbarAcrylicOpacity' -PropertyType DWord -Value 0 -Force | Out-Null
[void][TBLab]::Broadcast('ImmersiveColorSet')
Start-Sleep -Milliseconds 700
Write-Output ("[D] TaskbarAcrylicOpacity=0 avg=" + (Get-Avg))

# 方案 E：tray 本体 accent TRANSPARENTGRADIENT
$r = [TBLab]::Accent($tray, 2, 2, 0)
Start-Sleep -Milliseconds 400
Write-Output ("[E] tray accent2    rc=" + $r + " avg=" + (Get-Avg))
