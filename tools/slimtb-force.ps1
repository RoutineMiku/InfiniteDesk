param(
  [int]$Mode = 1,           # 1=强制透明(WM_APP+1 wparam=1), 0=还原, 2=reset
  [int]$Loops = 1,
  [int]$GapMs = 300,
  [string]$Out = ''
)
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Drawing
Add-Type -AssemblyName System.Windows.Forms
Add-Type -TypeDefinition @"
using System; using System.Runtime.InteropServices;
public static class IDSlim {
  [DllImport("user32.dll", CharSet=CharSet.Unicode)] public static extern IntPtr FindWindowEx(IntPtr parent, IntPtr after, string cls, string name);
  [DllImport("user32.dll")] public static extern IntPtr SendMessageTimeout(IntPtr h, uint msg, IntPtr wp, IntPtr lp, uint flags, uint timeout, out IntPtr result);
  public static IntPtr Tap(){ return FindWindowEx(new IntPtr(-2), IntPtr.Zero, "SlimTB.TapWnd", null); } // HWND_MESSAGE=-2
}
"@
$tap = [IDSlim]::Tap()
if ($tap -eq [IntPtr]::Zero) { Write-Output "NO-TAP"; exit 1 }
Write-Output ("tap=" + $tap.ToInt64())
$msgSet = 0x8001  # WM_APP(0x8000)+1
$msgReset = 0x8002
$wp = [IntPtr]::Zero
$msg = $msgSet
if ($Mode -eq 1) { $wp = [IntPtr]1; $msg = $msgSet }
elseif ($Mode -eq 0) { $wp = [IntPtr]0; $msg = $msgSet }
elseif ($Mode -eq 2) { $msg = $msgReset }
for ($i=0; $i -lt $Loops; $i++) {
  $r = [IntPtr]::Zero
  [void][IDSlim]::SendMessageTimeout($tap, $msg, $wp, [IntPtr]::Zero, 2, 1000, [ref]$r)
  if ($Loops -gt 1) { Start-Sleep -Milliseconds $GapMs }
}
Write-Output ("SENT mode=" + $Mode + " loops=" + $Loops)
if ($Out) {
  Start-Sleep -Milliseconds 500
  $b=[System.Windows.Forms.Screen]::PrimaryScreen.Bounds
  $bmp=New-Object System.Drawing.Bitmap $b.Width,$b.Height
  $g=[System.Drawing.Graphics]::FromImage($bmp)
  $g.CopyFromScreen($b.Location,[System.Drawing.Point]::Empty,$b.Size); $g.Dispose()
  $bmp.Save($Out,[System.Drawing.Imaging.ImageFormat]::Png); $bmp.Dispose()
  Write-Output ("SHOT " + $Out)
}
