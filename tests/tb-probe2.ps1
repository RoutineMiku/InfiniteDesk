# 实验 2：DwmSetWindowAttribute DWMWA_SYSTEMBACKDROP_TYPE (38) / DWMWA_MICA_EFFECT 对 Shell_TrayWnd
$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8

Add-Type -TypeDefinition @"
using System;
using System.Runtime.InteropServices;
public static class TBP2
{
    [DllImport("dwmapi.dll")] public static extern int DwmSetWindowAttribute(IntPtr hwnd, int attr, ref int val, int size);
    [DllImport("user32.dll", CharSet = CharSet.Unicode)] public static extern IntPtr FindWindow(string cls, string name);
}
"@

$tray = [TBP2]::FindWindow('Shell_TrayWnd', $null)
if ($tray -eq [IntPtr]::Zero) { '{ "ok": false }'; exit 1 }
$v = 3   # DWMSBT_TRANSIENTWINDOW = acrylic
$r1 = [TBP2]::DwmSetWindowAttribute($tray, 38, [ref]$v, 4)
$v2 = 1  # MICA
$r2 = [TBP2]::DwmSetWindowAttribute($tray, 1029, [ref]$v2, 4)
[pscustomobject]@{ ok = $true; backdrop = $r1; mica = $r2 } | ConvertTo-Json -Compress
