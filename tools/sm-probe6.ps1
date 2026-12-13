# 菜单打开时跑 scanall / procs / scan，看窗口到底在不在枚举里
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName UIAutomationClient, UIAutomationTypes
Add-Type -TypeDefinition @"
using System;using System.Runtime.InteropServices;
public static class CL2 {
  [DllImport("user32.dll")] public static extern bool SetCursorPos(int x, int y);
  [DllImport("user32.dll")] public static extern void mouse_event(uint f, uint dx, uint dy, uint d, IntPtr e);
}
"@
$root = [System.Windows.Automation.AutomationElement]::RootElement
$cond = New-Object System.Windows.Automation.PropertyCondition([System.Windows.Automation.AutomationElement]::AutomationIdProperty, 'StartButton')
$btn = $root.FindFirst([System.Windows.Automation.TreeScope]::Descendants, $cond)
$r = $btn.Current.BoundingRectangle
$cx = [int]($r.X + $r.Width/2); $cy = [int]($r.Y + $r.Height/2)
[CL2]::SetCursorPos($cx, $cy) | Out-Null
Start-Sleep -Milliseconds 400
[CL2]::mouse_event(0x0002,0,0,0,[IntPtr]::Zero); Start-Sleep -Milliseconds 60
[CL2]::mouse_event(0x0004,0,0,0,[IntPtr]::Zero)
Start-Sleep -Milliseconds 1800

Write-Output '=== procs (按 pid 枚举，不过滤可见/尺寸) ==='
powershell -NoProfile -ExecutionPolicy Bypass -File .\native\startmenu.ps1 -Action procs
Write-Output '=== scanall (全部窗口，宽>=300 高>=200) ==='
powershell -NoProfile -ExecutionPolicy Bypass -File .\native\startmenu.ps1 -Action scanall
Write-Output '=== list ==='
powershell -NoProfile -ExecutionPolicy Bypass -File .\native\startmenu.ps1 -Action list

Write-Output '=== 关掉 ==='
[CL2]::SetCursorPos($cx, $cy) | Out-Null
Start-Sleep -Milliseconds 200
[CL2]::mouse_event(0x0002,0,0,0,[IntPtr]::Zero); Start-Sleep -Milliseconds 60
[CL2]::mouse_event(0x0004,0,0,0,[IntPtr]::Zero)
Start-Sleep -Milliseconds 800
