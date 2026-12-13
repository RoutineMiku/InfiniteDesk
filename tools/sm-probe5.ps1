# 打开开始菜单 → 直接跑产品脚本 list / apply，验证匹配逻辑
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName UIAutomationClient, UIAutomationTypes
Add-Type -TypeDefinition @"
using System;using System.Runtime.InteropServices;
public static class CL {
  [DllImport("user32.dll")] public static extern bool SetCursorPos(int x, int y);
  [DllImport("user32.dll")] public static extern void mouse_event(uint f, uint dx, uint dy, uint d, IntPtr e);
}
"@
$root = [System.Windows.Automation.AutomationElement]::RootElement
$cond = New-Object System.Windows.Automation.PropertyCondition([System.Windows.Automation.AutomationElement]::AutomationIdProperty, 'StartButton')
$btn = $root.FindFirst([System.Windows.Automation.TreeScope]::Descendants, $cond)
$r = $btn.Current.BoundingRectangle
$cx = [int]($r.X + $r.Width/2); $cy = [int]($r.Y + $r.Height/2)
[CL]::SetCursorPos($cx, $cy) | Out-Null
Start-Sleep -Milliseconds 300
[CL]::mouse_event(0x0002,0,0,0,[IntPtr]::Zero); Start-Sleep -Milliseconds 60
[CL]::mouse_event(0x0004,0,0,0,[IntPtr]::Zero)
Start-Sleep -Milliseconds 1800

Write-Output '=== 菜单打开时 list ==='
powershell -NoProfile -ExecutionPolicy Bypass -File .\native\startmenu.ps1 -Action list
Write-Output '=== apply (acrylic) ==='
powershell -NoProfile -ExecutionPolicy Bypass -File .\native\startmenu.ps1 -Action apply -Style acrylic -Alpha 158 -Tint '#F5F3FA' -Corner large
Start-Sleep -Milliseconds 900

Add-Type -AssemblyName System.Drawing
Add-Type -AssemblyName System.Windows.Forms
$b = [System.Windows.Forms.Screen]::PrimaryScreen.Bounds
$bmp = New-Object System.Drawing.Bitmap $b.Width, $b.Height
$g = [System.Drawing.Graphics]::FromImage($bmp)
$g.CopyFromScreen(0, 0, 0, 0, $b.Size); $g.Dispose()
$bmp.Save((Resolve-Path '.workbuddy').Path + '\sm-acrylic.png', [System.Drawing.Imaging.ImageFormat]::Png)
$bmp.Dispose()
Write-Output 'screenshot saved'

Write-Output '=== 关掉 ==='
[CL]::SetCursorPos($cx, $cy) | Out-Null
Start-Sleep -Milliseconds 200
[CL]::mouse_event(0x0002,0,0,0,[IntPtr]::Zero); Start-Sleep -Milliseconds 60
[CL]::mouse_event(0x0004,0,0,0,[IntPtr]::Zero)
Start-Sleep -Milliseconds 800
