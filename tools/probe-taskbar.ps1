# probe-taskbar.ps1 — 任务栏透明度的像素级取证（测完恢复原状）
$ErrorActionPreference = 'Continue'
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8
Add-Type -AssemblyName System.Drawing
Add-Type -AssemblyName System.Windows.Forms

Add-Type -TypeDefinition @"
using System;
using System.Runtime.InteropServices;
public static class TB2 {
  [StructLayout(LayoutKind.Sequential)] public struct AP { public int State; public int Flags; public int Color; public int Anim; }
  [StructLayout(LayoutKind.Sequential)] public struct WD { public int Attr; public IntPtr Data; public int Size; }
  [DllImport("user32.dll", CharSet=CharSet.Unicode)] public static extern IntPtr FindWindow(string c, string n);
  [DllImport("user32.dll")] public static extern int SetWindowCompositionAttribute(IntPtr h, ref WD d);
  [DllImport("user32.dll")] public static extern bool EnumChildWindows(IntPtr p, EnumProc cb, IntPtr l);
  public delegate bool EnumProc(IntPtr h, IntPtr l);
  public static int Accent(IntPtr h, int state, int flags, int color) {
    var ap = new AP(); ap.State = state; ap.Flags = flags; ap.Color = color; ap.Anim = 0;
    var d = new WD(); d.Attr = 19; d.Size = Marshal.SizeOf(ap); d.Data = Marshal.AllocHGlobal(d.Size);
    try { Marshal.StructureToPtr(ap, d.Data, false); return SetWindowCompositionAttribute(h, ref d); }
    finally { Marshal.FreeHGlobal(d.Data); }
  }
  public static IntPtr Child(IntPtr p, string cls) {
    IntPtr found = IntPtr.Zero;
    EnumChildWindows(p, (h,l) => { var sb = new System.Text.StringBuilder(256); GetClassName(h, sb, 256); if (sb.ToString() == cls) { found = h; return false; } return true; }, IntPtr.Zero);
    return found;
  }
  [DllImport("user32.dll", CharSet=CharSet.Unicode)] public static extern int GetClassName(IntPtr h, System.Text.StringBuilder sb, int n);
}
"@

$PER = 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Themes\Personalize'
$save = @{
  Transparency = (Get-ItemProperty $PER -Name EnableTransparency -ErrorAction SilentlyContinue).EnableTransparency
  Color        = (Get-ItemProperty $PER -Name ColorizationColor -ErrorAction SilentlyContinue).ColorizationColor
  Afterglow    = (Get-ItemProperty $PER -Name ColorizationAfterglow -ErrorAction SilentlyContinue).ColorizationAfterglow
}
Write-Host ("saved: tr={0} color={1}" -f $save.Transparency, $save.Color)

function Shot {
  $b = [System.Windows.Forms.Screen]::PrimaryScreen.Bounds
  $bmp = New-Object System.Drawing.Bitmap $b.Width, $b.Height
  $g = [System.Drawing.Graphics]::FromImage($bmp)
  $g.CopyFromScreen($b.Location, [System.Drawing.Point]::Empty, $b.Size)
  $g.Dispose()
  return $bmp
}
function Pix($bmp, $x, $y) { $p = $bmp.GetPixel($x, $y); return ("{0:X2}{1:X2}{2:X2}" -f $p.R, $p.G, $p.B) }

$tray = [TB2]::FindWindow('Shell_TrayWnd', $null)
$bridge = [TB2]::Child($tray, 'Windows.UI.Composition.DesktopWindowContentBridge')
Write-Host ("tray=0x{0:X} bridge=0x{1:X}" -f $tray.ToInt64(), $bridge.ToInt64())

function Test($label, $hwnd, $state, $flags, $color, $tr, $reg) {
  if ($reg) {
    $v = ($reg -shl 24) -bor 0x0072C2E1
    New-ItemProperty -Path $PER -Name 'ColorizationColor' -PropertyType DWord -Value ([int64]$v) -Force | Out-Null
    New-ItemProperty -Path $PER -Name 'ColorizationAfterglow' -PropertyType DWord -Value ([int64]$v) -Force | Out-Null
  }
  New-ItemProperty -Path $PER -Name 'EnableTransparency' -PropertyType DWord -Value $tr -Force | Out-Null
  [void][TB2]::Accent($hwnd, $state, $flags, $color)
  Start-Sleep -Milliseconds 700
  [void][TB2]::Accent($hwnd, $state, $flags, $color)
  Start-Sleep -Milliseconds 700
  $bmp = Shot
  $wall = Pix $bmp 960 990
  $bar  = Pix $bmp 960 1055
  $bar2 = Pix $bmp 300 1040
  $bmp.Dispose()
  Write-Host ("{0,-46} wall={1} bar={2} barL={3}" -f $label, $wall, $bar, $bar2)
}

$bmp0 = Shot; Write-Host ("{0,-46} wall={1} bar={2}" -f 'baseline', (Pix $bmp0 960 990), (Pix $bmp0 960 1055)); $bmp0.Dispose()

Test 'T1 tray state=2 flags=0 a0 tr=1' $tray 2 0 0 1 0
Test 'T2 tray state=2 flags=2 a0 tr=1' $tray 2 2 0 1 0
Test 'T3 tray state=3 flags=2 a0 tr=1' $tray 3 2 0 1 0
Test 'T4 tray state=4 flags=2 a0 tr=1' $tray 4 2 0 1 0
Test 'T5 tray state=5 flags=2 a0 tr=1' $tray 5 2 0 1 0
Test 'T6 bridge state=2 flags=2 a0 tr=1' $bridge 2 2 0 1 0
Test 'T7 bridge state=4 flags=2 a0 tr=1' $bridge 4 2 0 1 0
Test 'T8 tray state=2 flags=2 a0 tr=0' $tray 2 2 0 0 0
Test 'T9 tray state=1 flags=2 a0 tr=1' $tray 1 2 0 1 0
Test 'T10 tray state=0 flags=0 tr=0' $tray 0 0 0 0 0

# 恢复
if ($save.Color) { New-ItemProperty -Path $PER -Name 'ColorizationColor' -PropertyType DWord -Value ([int64]$save.Color) -Force | Out-Null }
if ($save.Afterglow) { New-ItemProperty -Path $PER -Name 'ColorizationAfterglow' -PropertyType DWord -Value ([int64]$save.Afterglow) -Force | Out-Null }
if ($save.Transparency -ne $null) { New-ItemProperty -Path $PER -Name 'EnableTransparency' -PropertyType DWord -Value $save.Transparency -Force | Out-Null }
[void][TB2]::Accent($tray, 0, 0, 0)
Write-Host 'restored'
