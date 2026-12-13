# 受控 A/B：确定任务栏材质生效的前置条件
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Drawing
Add-Type -AssemblyName System.Windows.Forms
Add-Type -TypeDefinition @"
using System;
using System.Runtime.InteropServices;
public static class TB3 {
  [StructLayout(LayoutKind.Sequential)]
  public struct ACCENTPOLICY { public int AccentState; public int AccentFlags; public int GradientColor; public int AnimationId; }
  [StructLayout(LayoutKind.Sequential)]
  public struct WCADATA { public int Attribute; public IntPtr Data; public int SizeOfData; }
  [DllImport("user32.dll")] static extern int SetWindowCompositionAttribute(IntPtr h, ref WCADATA d);
  [DllImport("dwmapi.dll")] static extern int DwmSetWindowAttribute(IntPtr h, int a, ref int v, int s);
  [DllImport("user32.dll", CharSet=CharSet.Unicode)] static extern IntPtr FindWindow(string c, string n);
  public static IntPtr Bar() { return FindWindow("Shell_TrayWnd", null); }
  public static int Backdrop(int type) { int v = type; return DwmSetWindowAttribute(Bar(), 38, ref v, 4); }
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
  $g.CopyFromScreen($rect.Location, [System.Drawing.Point]::Empty, $rect.Size)
  $g.Dispose()
  $xs = @(30, 300, 700, 1100, 1500, 1750); $vals = @()
  foreach ($x in $xs) { if ($x -lt $bmp.Width) { $c = $bmp.GetPixel($x, 25); $vals += ('{0:X2}{1:X2}{2:X2}' -f $c.R, $c.G, $c.B) } }
  $bmp.Dispose()
  return ($vals -join ' ')
}

$DWM = 'HKCU:\Software\Microsoft\Windows\DWM'
$PER = 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Themes\Personalize'
if (-not (Test-Path $DWM)) { New-Item -Path $DWM -Force | Out-Null }
if (-not (Test-Path $PER)) { New-Item -Path $PER -Force | Out-Null }

$orig = (Get-ItemProperty -Path $DWM -Name 'ColorizationColor' -ErrorAction SilentlyContinue).ColorizationColor
Write-Output ("orig ColorizationColor = " + $orig)
Write-Output ("EnableTransparency = " + (Get-ItemProperty -Path $PER -Name 'EnableTransparency' -ErrorAction SilentlyContinue).EnableTransparency)
Write-Output ("ColorizationPrevalence = " + (Get-ItemProperty -Path $PER -Name 'ColorizationPrevalence' -ErrorAction SilentlyContinue).ColorizationPrevalence)

# 清成干净起点：accent 关闭、backdrop 无、无自定义强调色
[TB3]::Accent(0, 0, 0) | Out-Null
[TB3]::Backdrop(1) | Out-Null
if ($null -ne $orig) { New-ItemProperty -Path $DWM -Name 'ColorizationColor' -PropertyType DWord -Value ([int64]$orig) -Force | Out-Null }
Start-Sleep -Milliseconds 800
Write-Output ('A. 基线（accent 关）        ' + (Sample))

Write-Output '--- 只开 EnableTransparency ---'
New-ItemProperty -Path $PER -Name 'EnableTransparency' -PropertyType DWord -Value 1 -Force | Out-Null
Start-Sleep -Milliseconds 500
Write-Output ('B. 仅 EnableTransparency     ' + (Sample))
[TB3]::Accent(2, 0, 0x00000000) | Out-Null
Start-Sleep -Milliseconds 900
Write-Output ('C. accent2（透明渐变）        ' + (Sample))
[TB3]::Accent(0, 0, 0) | Out-Null
Start-Sleep -Milliseconds 700

Write-Output '--- 再写 ColorizationColor（自定义强调色） ---'
New-ItemProperty -Path $DWM -Name 'ColorizationColor' -PropertyType DWord -Value 0xFF0000FF -Force | Out-Null
Start-Sleep -Milliseconds 500
Write-Output ('D. 写入 ColorizationColor 后 ' + (Sample))
[TB3]::Accent(2, 0, 0x00000000) | Out-Null
Start-Sleep -Milliseconds 900
Write-Output ('E. 再 accent2                ' + (Sample))
[TB3]::Accent(0, 0, 0) | Out-Null

Write-Output '--- 还原 ---'
if ($null -ne $orig) { New-ItemProperty -Path $DWM -Name 'ColorizationColor' -PropertyType DWord -Value ([int64]$orig) -Force | Out-Null }
Start-Sleep -Milliseconds 500
Write-Output ('F. 还原后 + accent2          ' + (Sample))
[TB3]::Accent(2, 0, 0x00000000) | Out-Null
Start-Sleep -Milliseconds 900
Write-Output ('G. 还原后 accent2 生效       ' + (Sample))
[TB3]::Accent(0, 0, 0) | Out-Null
Write-Output 'done'
