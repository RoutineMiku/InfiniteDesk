# 带重试：确保开始菜单真的打开，再 apply + 截图
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Drawing
Add-Type -AssemblyName System.Windows.Forms
Add-Type -AssemblyName UIAutomationClient, UIAutomationTypes
Add-Type -TypeDefinition @"
using System;using System.Runtime.InteropServices;
public static class CL4 {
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
function ListJson {
  $o = powershell -NoProfile -ExecutionPolicy Bypass -File .\native\startmenu.ps1 -Action list
  return ($o | ConvertFrom-Json)
}

$root = [System.Windows.Automation.AutomationElement]::RootElement
$cond = New-Object System.Windows.Automation.PropertyCondition([System.Windows.Automation.AutomationElement]::AutomationIdProperty, 'StartButton')
$btn = $root.FindFirst([System.Windows.Automation.TreeScope]::Descendants, $cond)
$r = $btn.Current.BoundingRectangle
$cx = [int]($r.X + $r.Width/2); $cy = [int]($r.Y + $r.Height/2)

$found = $false
for ($i = 1; $i -le 6 -and -not $found; $i++) {
  [CL4]::SetCursorPos($cx, $cy) | Out-Null
  Start-Sleep -Milliseconds 500
  [CL4]::mouse_event(0x0002,0,0,0,[IntPtr]::Zero); Start-Sleep -Milliseconds 60
  [CL4]::mouse_event(0x0004,0,0,0,[IntPtr]::Zero)
  Start-Sleep -Milliseconds 1600
  $l = ListJson
  Write-Output ("try $i -> count=" + $l.count + " " + ($l.windows -join ','))
  if ($l.count -gt 0) { $found = $true } else {
    # 没打开就再点一次（可能是把菜单关掉了）
    Start-Sleep -Milliseconds 600
  }
}
if (-not $found) { Write-Output 'menu never opened'; exit 1 }

Snap 'sm-b4'
Write-Output '=== apply acrylic 深色 ==='
powershell -NoProfile -ExecutionPolicy Bypass -File .\native\startmenu.ps1 -Action apply -Style acrylic -Alpha 170 -Tint '#2A2340' -Corner large
Start-Sleep -Milliseconds 1200
Snap 'sm-acrylic'
Write-Output '=== apply clear 全透明 ==='
powershell -NoProfile -ExecutionPolicy Bypass -File .\native\startmenu.ps1 -Action apply -Style clear -Alpha 0 -Tint '#2A2340' -Corner large
Start-Sleep -Milliseconds 1200
Snap 'sm-clear'
Write-Output '=== reset ==='
powershell -NoProfile -ExecutionPolicy Bypass -File .\native\startmenu.ps1 -Action reset
Start-Sleep -Milliseconds 800
Write-Output '=== 关掉菜单 ==='
[CL4]::SetCursorPos($cx, $cy) | Out-Null
Start-Sleep -Milliseconds 300
[CL4]::mouse_event(0x0002,0,0,0,[IntPtr]::Zero); Start-Sleep -Milliseconds 60
[CL4]::mouse_event(0x0004,0,0,0,[IntPtr]::Zero)
Start-Sleep -Milliseconds 900
Write-Output 'done'
