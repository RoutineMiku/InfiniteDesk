param(
  [string]$Shot = 'C:\Users\15656\Desktop\infinitedesk\.shots\tb-cutall.png',
  [int]$Mode = 1,
  [int]$Hold = 2200
)
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Windows.Forms
Add-Type -AssemblyName System.Drawing
Add-Type -TypeDefinition @"
using System;
using System.Runtime.InteropServices;
public static class IDCut {
  [DllImport("user32.dll")] public static extern IntPtr FindWindow(string c, string n);
  [DllImport("user32.dll", CharSet=CharSet.Unicode)] public static extern int GetClassName(IntPtr h, System.Text.StringBuilder s, int n);
  public delegate bool EnumProc(IntPtr h, IntPtr l);
  [DllImport("user32.dll")] public static extern bool EnumChildWindows(IntPtr p, EnumProc cb, IntPtr l);
  [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr h, out RECT r);
  [StructLayout(LayoutKind.Sequential)] public struct RECT { public int Left,Top,Right,Bottom; }
  [DllImport("user32.dll")] public static extern int SetWindowRgn(IntPtr h, IntPtr rgn, bool redraw);
  [DllImport("gdi32.dll")] public static extern IntPtr CreateRectRgn(int l,int t,int r,int b);
  [DllImport("user32.dll")] public static extern bool DeleteObject(IntPtr o);
  public static IntPtr Bridge(IntPtr tray){
    IntPtr found=IntPtr.Zero;
    EnumChildWindows(tray, delegate(IntPtr h,IntPtr l){
      var s=new System.Text.StringBuilder(256); GetClassName(h,s,256);
      if(s.ToString().Contains("DesktopWindowContentBridge")){found=h;return false;}
      return true;
    }, IntPtr.Zero);
    return found;
  }
}
"@
function Shot($p) {
  $w=[System.Windows.Forms.SystemInformation]::VirtualScreen.Width
  $h=[System.Windows.Forms.SystemInformation]::VirtualScreen.Height
  $bmp=New-Object System.Drawing.Bitmap $w,$h
  $g=[System.Drawing.Graphics]::FromImage($bmp)
  $g.CopyFromScreen(0,0,0,0,$bmp.Size); $g.Dispose()
  $bmp.Save($p,[System.Drawing.Imaging.ImageFormat]::Png); $bmp.Dispose()
}
$tray=[IDCut]::FindWindow('Shell_TrayWnd',$null)
$bridge=[IDCut]::Bridge($tray)
$rc=New-Object IDCut+RECT
[void][IDCut]::GetWindowRect($bridge,[ref]$rc)
$w=$rc.Right-$rc.Left; $h=$rc.Bottom-$rc.Top
Write-Output "tray=$($tray.ToInt64()) bridge=$($bridge.ToInt64()) ${w}x${h}"

try {
  # Mode 1: 只留 2px 竖条（近似全裁）；Mode 2: 完全清空 region（还原）
  if ($Mode -eq 1) {
    $r=[IDCut]::CreateRectRgn(0,0,2,$h)
    [void][IDCut]::SetWindowRgn($bridge,$r,$true)
  } else {
    [void][IDCut]::SetWindowRgn($bridge,[IntPtr]::Zero,$true)
  }
  Start-Sleep -Milliseconds $Hold
  Shot $Shot
  Write-Output "SHOT $Shot"
} finally {
  # 无论出错都还原整个任务栏
  [void][IDCut]::SetWindowRgn($bridge,[IntPtr]::Zero,$true)
  Write-Output "RESTORED"
}
