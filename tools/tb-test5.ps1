# 矩阵测试：找出「全透明」任务栏的可靠写法
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Drawing
Add-Type -AssemblyName System.Windows.Forms
Add-Type -TypeDefinition @"
using System;
using System.Runtime.InteropServices;
public static class TB5 {
  [StructLayout(LayoutKind.Sequential)]
  public struct ACCENTPOLICY { public int AccentState; public int AccentFlags; public int GradientColor; public int AnimationId; }
  [StructLayout(LayoutKind.Sequential)]
  public struct WCADATA { public int Attribute; public IntPtr Data; public int SizeOfData; }
  [DllImport("user32.dll")] static extern int SetWindowCompositionAttribute(IntPtr h, ref WCADATA d);
  [DllImport("user32.dll", CharSet=CharSet.Unicode)] static extern IntPtr FindWindow(string c, string n);
  public static IntPtr Bar() { return FindWindow("Shell_TrayWnd", null); }
  public static int Accent(int state, int flags, int color) {
    ACCENTPOLICY ap = new ACCENTPOLICY();
    ap.AccentState = state; ap.AccentFlags = flags; ap.GradientColor = color; ap.AnimationId = 0;
    WCADATA d = new WCADATA();
    d.Attribute = 19; d.SizeOfData = Marshal.SizeOf(ap);
    d.Data = Marshal.AllocHGlobal(d.SizeOfData);
    try { Marshal.StructureToPtr(ap, d.Data, false); return SetWindowCompositionAttribute(Bar(), ref d); }
    finally { Marshal.FreeHGlobal(d.Data); }
  }
}
"@
$bounds = [System.Windows.Forms.Screen]::PrimaryScreen.Bounds
$rect = New-Object System.Drawing.Rectangle 0, ($bounds.Height - 50), $bounds.Width, 50
function Sample {
  $bmp = New-Object System.Drawing.Bitmap $rect.Width, $rect.Height
  $g = [System.Drawing.Graphics]::FromImage($bmp)
  $g.CopyFromScreen($rect.Location, [System.Drawing.Point]::Empty, $rect.Size); $g.Dispose()
  $xs = @(30, 300, 700, 1100, 1500, 1750); $vals = @()
  foreach ($x in $xs) { if ($x -lt $bmp.Width) { $c = $bmp.GetPixel($x, 25); $vals += ('{0:X2}{1:X2}{2:X2}' -f $c.R, $c.G, $c.B) } }
  $bmp.Dispose(); return ($vals -join ' ')
}
$PER = 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Themes\Personalize'
if (-not (Test-Path $PER)) { New-Item -Path $PER -Force | Out-Null }
function Reg([string]$n, [int]$v) { New-ItemProperty -Path $PER -Name $n -PropertyType DWord -Value $v -Force | Out-Null }

Write-Output ('壁纸色基准（任务栏上方壁纸）需人工对比；以下为任务栏空白区')
Reg 'EnableTransparency' 1
Reg 'ColorizationPrevalence' 0

Write-Output '--- A: ColorizationColor alpha=00 + accent2 ---'
Reg 'ColorizationColor' 0x003A2F8C
Reg 'ColorizationAfterglow' 0x003A2F8C
[TB5]::Accent(2, 0, 0) | Out-Null; Start-Sleep -Milliseconds 700
[TB5]::Accent(2, 0, 0) | Out-Null; Start-Sleep -Milliseconds 900
Write-Output ('A => ' + (Sample))

Write-Output '--- B: ColorizationColor alpha=00 + accent0 ---'
[TB5]::Accent(0, 0, 0) | Out-Null; Start-Sleep -Milliseconds 900
Write-Output ('B => ' + (Sample))

Write-Output '--- C: alpha=FF + accent2 ---'
Reg 'ColorizationColor' 0xFF3A2F8C
Reg 'ColorizationAfterglow' 0xFF3A2F8C
[TB5]::Accent(2, 0, 0) | Out-Null; Start-Sleep -Milliseconds 700
[TB5]::Accent(2, 0, 0) | Out-Null; Start-Sleep -Milliseconds 900
Write-Output ('C => ' + (Sample))

Write-Output '--- D: alpha=00 + accent2 + 全局广播 ---'
Reg 'ColorizationColor' 0x003A2F8C
Reg 'ColorizationAfterglow' 0x003A2F8C
[TB5]::Accent(2, 0, 0) | Out-Null; Start-Sleep -Milliseconds 400
[TB5]::Accent(2, 0, 0) | Out-Null; Start-Sleep -Milliseconds 1200
Write-Output ('D => ' + (Sample))

Write-Output '--- 还原 ---'
[TB5]::Accent(0, 0, 0) | Out-Null
Reg 'ColorizationColor' 4282003340
Reg 'ColorizationAfterglow' 4282003340
Start-Sleep -Milliseconds 600
Write-Output ('restored => ' + (Sample))
