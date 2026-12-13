# probe-gamma2.ps1 — 伽马暖色滤镜 & 任务栏自动隐藏 实测 v2
$ErrorActionPreference = 'Continue'
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8
Add-Type -AssemblyName System.Drawing
Add-Type -AssemblyName System.Windows.Forms

Add-Type -TypeDefinition @"
using System;
using System.Runtime.InteropServices;
public static class G2 {
  [DllImport("gdi32.dll")] public static extern bool SetDeviceGammaRamp(IntPtr hdc, ushort[] r);
  [DllImport("gdi32.dll")] public static extern bool GetDeviceGammaRamp(IntPtr hdc, ushort[] r);
  [DllImport("user32.dll")] public static extern IntPtr GetDC(IntPtr h);
  [DllImport("user32.dll")] public static extern int ReleaseDC(IntPtr h, IntPtr dc);
}
"@

$hdc = [G2]::GetDC([IntPtr]::Zero)
$orig = [uint16[]]::new(768)
$okGet = [G2]::GetDeviceGammaRamp($hdc, $orig)
Write-Host ('GetDeviceGammaRamp=' + $okGet + ' r0=' + $orig[0] + ' g0=' + $orig[256] + ' b0=' + $orig[512])

function Sample([int]$y = 300) {
  $b = [System.Windows.Forms.Screen]::PrimaryScreen.Bounds
  $bmp = New-Object System.Drawing.Bitmap $b.Width, $b.Height
  $g = [System.Drawing.Graphics]::FromImage($bmp); $g.CopyFromScreen($b.Location, [System.Drawing.Point]::Empty, $b.Size); $g.Dispose()
  $p = $bmp.GetPixel(960, $y)
  $bmp.Dispose()
  return ("{0:X2}{1:X2}{2:X2}" -f $p.R, $p.G, $p.B)
}
Write-Host ('screen before = ' + (Sample))

$warm = [uint16[]]::new(768)
for ($i = 0; $i -lt 256; $i++) {
  $warm[$i] = [uint16][Math]::Min(65535, [int]($orig[$i]))
  $warm[256 + $i] = [uint16][Math]::Min(65535, [int]($orig[256 + $i] * 0.94))
  $warm[512 + $i] = [uint16][Math]::Min(65535, [int]($orig[512 + $i] * 0.80))
}
$okSet = [G2]::SetDeviceGammaRamp($hdc, $warm)
Start-Sleep -Milliseconds 900
Write-Host ('SetDeviceGammaRamp=' + $okSet + ' screen after = ' + (Sample))
[void][G2]::SetDeviceGammaRamp($hdc, $orig)
Start-Sleep -Milliseconds 600
Write-Host ('restored = ' + (Sample))
[void][G2]::ReleaseDC([IntPtr]::Zero, $hdc)

# --- 任务栏自动隐藏：翻转 byte8 的 0x02 位，看任务栏是否真的收起 ---
$k = 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Explorer\StuckRects3'
$s = [byte[]](Get-ItemProperty $k).Settings
$old = $s[8]
Write-Host ('byte8 before = 0x' + $old.ToString('X2'))
$s[8] = [byte]($old -bxor 0x02)
Set-ItemProperty -Path $k -Name 'Settings' -Value $s -Type Binary
Stop-Process -Name explorer -Force -ErrorAction SilentlyContinue
Start-Sleep -Milliseconds 1200
Start-Process explorer.exe
Start-Sleep -Seconds 5
[System.Windows.Forms.Cursor]::Position = New-Object System.Drawing.Point(960, 400)
Start-Sleep -Milliseconds 900
Write-Host ('taskbar row after flip = ' + (Sample 1070) + '  (desktop row = ' + (Sample 1000) + ')')
$s2 = [byte[]](Get-ItemProperty $k).Settings
Write-Host ('byte8 now = 0x' + $s2[8].ToString('X2'))

# 还原
$s2[8] = $old
Set-ItemProperty -Path $k -Name 'Settings' -Value $s2 -Type Binary
Stop-Process -Name explorer -Force -ErrorAction SilentlyContinue
Start-Sleep -Milliseconds 1200
Start-Process explorer.exe
Start-Sleep -Seconds 4
Write-Host 'restored'
