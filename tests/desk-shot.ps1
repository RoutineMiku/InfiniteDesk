# Minimize every foreign top-level app window (keep our own process), then snap the screen.
# Usage: powershell -File tests\desk-shot.ps1 -Out shot.png -KeepPid 12345
param(
  [string]$Out = "$env:TEMP\id-desk.png",
  [int]$KeepPid = 0
)
$ErrorActionPreference = 'Stop'

Add-Type @"
using System;
using System.Text;
using System.Collections.Generic;
using System.Runtime.InteropServices;
public class DeskShot {
  public delegate bool EnumProc(IntPtr h, IntPtr l);
  [DllImport("user32.dll")] public static extern bool EnumWindows(EnumProc cb, IntPtr l);
  [DllImport("user32.dll")] public static extern bool IsWindowVisible(IntPtr h);
  [DllImport("user32.dll")] public static extern bool IsIconic(IntPtr h);
  [DllImport("user32.dll", CharSet=CharSet.Unicode)] public static extern int GetWindowTextLength(IntPtr h);
  [DllImport("user32.dll", CharSet=CharSet.Unicode)] public static extern int GetWindowText(IntPtr h, StringBuilder s, int n);
  [DllImport("user32.dll", CharSet=CharSet.Unicode)] public static extern int GetClassName(IntPtr h, StringBuilder s, int n);
  [DllImport("user32.dll")] public static extern bool ShowWindow(IntPtr h, int cmd);
  [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr h, out uint pid);
  public static List<IntPtr> List() {
    var r = new List<IntPtr>();
    EnumWindows((h, l) => { r.Add(h); return true; }, IntPtr.Zero);
    return r;
  }
}
"@

$shellCls = @('Progman','WorkerW','Shell_TrayWnd','Shell_SecondaryTrayWnd',
              'Windows.UI.Core.CoreWindow','IME','MSCTFIME UI','Default IME',
              'SysShadow','Button','DV2ControlHost','TaskListThumbnailWnd',
              'ForegroundStaging','MultitaskingViewFrame')

$min = 0
foreach ($h in [DeskShot]::List()) {
  if (-not [DeskShot]::IsWindowVisible($h)) { continue }
  if ([DeskShot]::IsIconic($h)) { continue }
  $pid2 = 0
  [void][DeskShot]::GetWindowThreadProcessId($h, [ref]$pid2)
  if ($KeepPid -ne 0 -and $pid2 -eq $KeepPid) { continue }   # keep our own windows
  $cn = New-Object System.Text.StringBuilder 256
  [void][DeskShot]::GetClassName($h, $cn, 256)
  $cls = $cn.ToString()
  if ($shellCls -contains $cls) { continue }
  $sb = New-Object System.Text.StringBuilder 512
  [void][DeskShot]::GetWindowText($h, $sb, 512)
  if ([string]::IsNullOrWhiteSpace($sb.ToString())) { continue }
  [void][DeskShot]::ShowWindow($h, 6)
  $min++
}
Write-Output "minimized $min windows"

Start-Sleep -Seconds 2

Add-Type -AssemblyName System.Drawing
Add-Type -AssemblyName System.Windows.Forms
$bounds = [System.Windows.Forms.Screen]::PrimaryScreen.Bounds
$bmp = New-Object System.Drawing.Bitmap $bounds.Width, $bounds.Height
$g = [System.Drawing.Graphics]::FromImage($bmp)
$g.CopyFromScreen($bounds.Location, [System.Drawing.Point]::Empty, $bounds.Size)
$bmp.Save($Out)
$g.Dispose(); $bmp.Dispose()
Write-Output "saved $Out"
