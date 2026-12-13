# probe-gamma.ps1 — 伽马暖色滤镜 & 任务栏自动隐藏 可行性实测
$ErrorActionPreference = 'Continue'
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8
Add-Type -AssemblyName System.Drawing
Add-Type -AssemblyName System.Windows.Forms

Add-Type -TypeDefinition @"
using System;
using System.Runtime.InteropServices;
public static class G {
  [DllImport("gdi32.dll")] public static extern bool SetDeviceGammaRamp(IntPtr hdc, ushort[] r);
  [DllImport("gdi32.dll")] public static extern bool GetDeviceGammaRamp(IntPtr hdc, ushort[] r);
  [DllImport("user32.dll")] public static extern IntPtr GetDC(IntPtr h);
  [DllImport("user32.dll")] public static extern int ReleaseDC(IntPtr h, IntPtr dc);
}
"@

$hdc = [G]::GetDC([IntPtr]::Zero)
$orig = New-Object 'ushort[]' 768
$okGet = [G]::GetDeviceGammaRamp($hdc, $orig)
Write-Host ('GetDeviceGammaRamp=' + $okGet + ' r0=' + $orig[0] + ' g0=' + $orig[256] + ' b0=' + $orig[512])

function Sample {
  $b = [System.Windows.Forms.Screen]::PrimaryScreen.Bounds
  $bmp = New-Object System.Drawing.Bitmap $b.Width, $b.Height
  $g = [System.Drawing.Graphics]::FromImage($bmp); $g.CopyFromScreen($b.Location, [System.Drawing.Point]::Empty, $b.Size); $g.Dispose()
  $p = $bmp.GetPixel(960, 300)
  $bmp.Dispose()
  return ("{0:X2}{1:X2}{2:X2}" -f $p.R, $p.G, $p.B)
}
Write-Host ('screen before = ' + (Sample))

# 暖色：蓝通道压低、红通道微升
$warm = New-Object 'ushort[]' 768
for ($i = 0; $i -lt 256; $i++) {
  $warm[$i]       = [Math]::Min(65535, [int]($orig[$i] * 1.00))
  $warm[256 + $i] = [Math]::Min(65535, [int]($orig[256 + $i] * 0.94))
  $warm[512 + $i] = [Math]::Min(65535, [int]($orig[512 + $i] * 0.80))
}
$okSet = [G]::SetDeviceGammaRamp($hdc, $warm)
Start-Sleep -Milliseconds 800
Write-Host ('SetDeviceGammaRamp=' + $okSet + ' screen after = ' + (Sample))

[void][G]::SetDeviceGammaRamp($hdc, $orig)
Start-Sleep -Milliseconds 600
Write-Host ('restored = ' + (Sample))
[void][G]::ReleaseDC([IntPtr]::Zero, $hdc)

# --- 任务栏自动隐藏位 ---
$k = 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Explorer\StuckRects3'
if (Test-Path $k) {
  $s = (Get-ItemProperty $k).Settings
  Write-Host ('StuckRects3 len=' + $s.Length + ' byte8=0x' + $s[8].ToString('X2'))
} else { Write-Host 'StuckRects3 MISSING' }
