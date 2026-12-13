# 打开开始菜单 → apply acrylic → 截图看效果；再测 winkey
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Drawing
Add-Type -AssemblyName System.Windows.Forms
Add-Type -AssemblyName UIAutomationClient, UIAutomationTypes
Add-Type -TypeDefinition @"
using System;using System.Runtime.InteropServices;
public static class CL3 {
  [DllImport("user32.dll")] public static extern bool SetCursorPos(int x, int y);
  [DllImport("user32.dll")] public static extern void mouse_event(uint f, uint dx, uint dy, uint d, IntPtr e);
}
"@
function Snap($name) {
  $b = [System.Windows.Forms.Screen]::PrimaryScreen.Bounds
  $bmp = New-Object System.Drawing.Bitmap $b.Width, $b.Height
  $g = [System.Drawing.Graphics]::FromImage($bmp)
  $g.CopyFromScreen(0, 0, 0, 0, $b.Size); $g.Dispose()
  $bmp.Save((Resolve-Path '.workbuddy').Path + "\$name.png", [System.Drawing.Imaging.ImageFormat]::Png)
  $bmp.Dispose()
}
$root = [System.Windows.Automation.AutomationElement]::RootElement
$cond = New-Object System.Windows.Automation.PropertyCondition([System.Windows.Automation.AutomationElement]::AutomationIdProperty, 'StartButton')
$btn = $root.FindFirst([System.Windows.Automation.TreeScope]::Descendants, $cond)
$r = $btn.Current.BoundingRectangle
$cx = [int]($r.X + $r.Width/2); $cy = [int]($r.Y + $r.Height/2)
[CL3]::SetCursorPos($cx, $cy) | Out-Null
Start-Sleep -Milliseconds 400
[CL3]::mouse_event(0x0002,0,0,0,[IntPtr]::Zero); Start-Sleep -Milliseconds 60
[CL3]::mouse_event(0x0004,0,0,0,[IntPtr]::Zero)
Start-Sleep -Milliseconds 1800
Snap 'sm-before-apply'
Write-Output '=== apply acrylic 深色调 ==='
powershell -NoProfile -ExecutionPolicy Bypass -File .\native\startmenu.ps1 -Action apply -Style acrylic -Alpha 170 -Tint '#2A2340' -Corner large
Start-Sleep -Milliseconds 1000
Snap 'sm-after-acrylic'
Write-Output '=== apply clear 全透明 ==='
powershell -NoProfile -ExecutionPolicy Bypass -File .\native\startmenu.ps1 -Action apply -Style clear -Alpha 0 -Tint '#2A2340' -Corner large
Start-Sleep -Milliseconds 1000
Snap 'sm-after-clear'
Write-Output '=== 关掉 ==='
[CL3]::SetCursorPos($cx, $cy) | Out-Null
Start-Sleep -Milliseconds 200
[CL3]::mouse_event(0x0002,0,0,0,[IntPtr]::Zero); Start-Sleep -Milliseconds 60
[CL3]::mouse_event(0x0004,0,0,0,[IntPtr]::Zero)
Start-Sleep -Milliseconds 800
Write-Output '=== winkey 测试（应能打开菜单）==='
powershell -NoProfile -ExecutionPolicy Bypass -File .\native\startmenu.ps1 -Action winkey
Start-Sleep -Milliseconds 1800
powershell -NoProfile -ExecutionPolicy Bypass -File .\native\startmenu.ps1 -Action list
Snap 'sm-winkey'
Write-Output '=== 再 winkey 关掉 ==='
powershell -NoProfile -ExecutionPolicy Bypass -File .\native\startmenu.ps1 -Action winkey
Start-Sleep -Milliseconds 800
