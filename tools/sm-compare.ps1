# Probe: capture the real Start menu with and without the InfiniteDesk start-menu watcher.
# Usage: powershell -File tools\sm-compare.ps1 -OutDir <dir> [-NoWatcher]
param(
  [string]$OutDir = "$env:TEMP\smcmp",
  [switch]$NoWatcher
)
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Drawing
Add-Type -AssemblyName System.Windows.Forms

Add-Type @"
using System;
using System.Collections.Generic;
using System.Runtime.InteropServices;
using System.Text;
public static class IDCmp {
  public delegate bool EnumProc(IntPtr h, IntPtr l);
  [DllImport("user32.dll")] public static extern bool EnumWindows(EnumProc cb, IntPtr l);
  [DllImport("user32.dll")] public static extern bool IsWindowVisible(IntPtr h);
  [DllImport("user32.dll", CharSet=CharSet.Unicode)] public static extern int GetClassName(IntPtr h, StringBuilder s, int n);
  [DllImport("user32.dll")] public static extern bool ShowWindow(IntPtr h, int cmd);
  [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr h);
  [DllImport("user32.dll")] public static extern IntPtr FindWindow(string c, string n);
  public static List<IntPtr> List() { var r = new List<IntPtr>(); EnumWindows((h,l)=>{r.Add(h);return true;}, IntPtr.Zero); return r; }
  public static string Cls(IntPtr h) { var s = new StringBuilder(256); GetClassName(h, s, 256); return s.ToString(); }
}
"@

$root = Split-Path -Parent $PSScriptRoot
$sm = Join-Path $root 'native\startmenu.ps1'
if (-not (Test-Path $OutDir)) { New-Item -ItemType Directory -Path $OutDir | Out-Null }

function Minimize-Apps {
  foreach ($h in [IDCmp]::List()) {
    if (-not [IDCmp]::IsWindowVisible($h)) { continue }
    $c = [IDCmp]::Cls($h)
    if ($c -in @('Progman','WorkerW','Shell_TrayWnd','Windows.UI.Core.CoreWindow')) { continue }
    if ($c -notlike 'Chrome_WidgetWin*' -and $c -notlike 'ApplicationFrameWindow') { continue }
    [void][IDCmp]::ShowWindow($h, 6)
  }
  Start-Sleep -Seconds 2
}

function Shot([string]$name) {
  $b = [System.Windows.Forms.Screen]::PrimaryScreen.Bounds
  $bmp = New-Object System.Drawing.Bitmap $b.Width, $b.Height
  $g = [System.Drawing.Graphics]::FromImage($bmp)
  $g.CopyFromScreen($b.Location, [System.Drawing.Point]::Empty, $b.Size)
  $p = Join-Path $OutDir ($name + '.png')
  $bmp.Save($p)
  $g.Dispose(); $bmp.Dispose()
  Write-Host "  saved $p"
}

function Open-Menu {
  # Win 键在这个会话里被前台 Electron 应用吃掉了，改用 Ctrl+Esc（系统也认这个组合）
  $sh = New-Object -ComObject WScript.Shell
  $sh.SendKeys('^{ESC}')
  Start-Sleep -Seconds 3
}

$watchers = @(Get-CimInstance Win32_Process -Filter "Name='powershell.exe'" |
  Where-Object { $_.CommandLine -like '*startmenu.ps1*' -and $_.CommandLine -like '*-Action watch*' })
Write-Host ("watchers running: " + $watchers.Count)

if ($NoWatcher) {
  foreach ($w in $watchers) { Stop-Process -Id $w.ProcessId -Force -ErrorAction SilentlyContinue }
  Start-Sleep -Seconds 2
  Write-Host "watchers stopped"
}

Minimize-Apps
Open-Menu
Shot ($(if ($NoWatcher) { 'nowatcher' } else { 'watcher' }))
# close the menu again
& powershell -NoProfile -ExecutionPolicy Bypass -File $sm -Action winkey | Out-Null
Start-Sleep -Seconds 1

Write-Host ("watchers after: " + @(Get-CimInstance Win32_Process -Filter "Name='powershell.exe'" | Where-Object { $_.CommandLine -like '*startmenu.ps1*' -and $_.CommandLine -like '*-Action watch*' }).Count)
