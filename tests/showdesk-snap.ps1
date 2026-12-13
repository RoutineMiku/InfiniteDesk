# Minimize every visible top-level app window (keep shell + tile layer), then snap the screen.
# Usage: powershell -File tests\showdesk-snap.ps1 -Out <png> [-KeepHwnd <hwnd>]
param(
  [string]$Out = "$env:TEMP\showdesk.png",
  [int]$KeepHwnd = 0
)
$ErrorActionPreference = 'Stop'

Add-Type @"
using System;
using System.Text;
using System.Collections.Generic;
using System.Runtime.InteropServices;
public class WinMin {
  public delegate bool EnumProc(IntPtr h, IntPtr l);
  [DllImport("user32.dll")] public static extern bool EnumWindows(EnumProc cb, IntPtr l);
  [DllImport("user32.dll")] public static extern bool IsWindowVisible(IntPtr h);
  [DllImport("user32.dll")] public static extern bool IsIconic(IntPtr h);
  [DllImport("user32.dll")] public static extern int GetWindowTextLength(IntPtr h);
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

# Shell helper classes that make up the desktop / taskbar / IME - never touch them.
$shellCls = @('Progman', 'WorkerW', 'Shell_TrayWnd', 'Shell_SecondaryTrayWnd',
              'Windows.UI.Core.CoreWindow', 'IME', 'MSCTFIME UI', 'Default IME',
              'SysShadow', 'Button', 'DV2ControlHost', 'TaskListThumbnailWnd',
              'ForegroundStaging', 'MultitaskingViewFrame')

$min = 0
foreach ($h in [WinMin]::List()) {
  if ($h.ToInt64() -eq $KeepHwnd) { continue }
  if (-not [WinMin]::IsWindowVisible($h)) { continue }
  if ([WinMin]::IsIconic($h)) { continue }
  $cn = New-Object System.Text.StringBuilder 256
  [void][WinMin]::GetClassName($h, $cn, 256)
  $cls = $cn.ToString()
  if ($shellCls -contains $cls) { continue }
  $sb = New-Object System.Text.StringBuilder 512
  [void][WinMin]::GetWindowText($h, $sb, 512)
  $title = $sb.ToString()
  if ([string]::IsNullOrWhiteSpace($title)) { continue }
  # Only minimize real application windows (Electron / Chrome / Edge / Office etc.)
  if ($cls -notlike 'Chrome_WidgetWin*' -and $cls -notlike '*Qt*' -and
      $cls -notlike 'ApplicationFrameWindow' -and $cls -notlike 'MozillaWindowClass' -and
      $cls -notlike 'CabinetWClass') { continue }
  [void][WinMin]::ShowWindow($h, 6)   # SW_MINIMIZE
  $min++
  Write-Host ("minimized {0} [{1}] {2}" -f $h, $cls, $title)
}
Write-Host "minimized $min windows"

Start-Sleep -Seconds 3

Add-Type -AssemblyName System.Drawing
Add-Type -AssemblyName System.Windows.Forms
$bounds = [System.Windows.Forms.Screen]::PrimaryScreen.Bounds
$bmp = New-Object System.Drawing.Bitmap $bounds.Width, $bounds.Height
$g = [System.Drawing.Graphics]::FromImage($bmp)
$g.CopyFromScreen($bounds.Location, [System.Drawing.Point]::Empty, $bounds.Size)
$bmp.Save($Out)
$g.Dispose(); $bmp.Dispose()
Write-Output "saved $Out"
