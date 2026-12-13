# Probe: does the taskbar follow ColorizationColor alpha once Windows reloads the theme?
# Writes the registry directly and broadcasts WM_SETTINGCHANGE "ImmersiveColorSet"
# (the trick TranslucentTB / Windhawk mods use), then samples the taskbar edge.
param([int]$X = 1500)
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Drawing
Add-Type -AssemblyName System.Windows.Forms

Add-Type @"
using System;
using System.Runtime.InteropServices;
public static class IDTheme {
  [DllImport("user32.dll", CharSet=CharSet.Unicode)]
  public static extern IntPtr SendMessageTimeout(IntPtr hWnd, uint Msg, IntPtr wParam,
    string lParam, uint fuFlags, uint uTimeout, out IntPtr lpdwResult);
}
"@

$PER = 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Themes\Personalize'
$ADV = 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Explorer\Advanced'
$HWND_BROADCAST = [IntPtr]0xffff
$WM_SETTINGCHANGE = 0x001A

function Broadcast {
  $r = [IntPtr]::Zero
  [void][IDTheme]::SendMessageTimeout($HWND_BROADCAST, $WM_SETTINGCHANGE, [IntPtr]::Zero,
    'ImmersiveColorSet', 2, 3000, [ref]$r)
}

function Write-Color([int]$alpha) {
  $rgb = 0x72, 0xC2, 0xE1   # accent RGB (114,194,225) -> ABGR
  $v = ($alpha -shl 24) -bor (0xE1 -shl 16) -bor (0xC2 -shl 8) -bor 0x72
  New-ItemProperty -Path $PER -Name 'ColorizationColor' -PropertyType DWord -Value ([int64]$v) -Force | Out-Null
  New-ItemProperty -Path $PER -Name 'ColorizationAfterglow' -PropertyType DWord -Value ([int64]$v) -Force | Out-Null
  New-ItemProperty -Path $PER -Name 'ColorizationPrevalence' -PropertyType DWord -Value 0 -Force | Out-Null
  New-ItemProperty -Path $PER -Name 'EnableTransparency' -PropertyType DWord -Value 1 -Force | Out-Null
  New-ItemProperty -Path $ADV -Name 'TaskbarAl' -PropertyType DWord -Value 1 -Force | Out-Null
}

function Get-Samples {
  $b = [System.Windows.Forms.Screen]::PrimaryScreen.Bounds
  $bmp = New-Object System.Drawing.Bitmap $b.Width, $b.Height
  $g = [System.Drawing.Graphics]::FromImage($bmp)
  $g.CopyFromScreen($b.Location, [System.Drawing.Point]::Empty, $b.Size)
  $out = @()
  foreach ($y in @(1020, 1030, 1040, 1055, 1070)) {
    $c = $bmp.GetPixel($X, $y)
    $out += ("y={0}:{1:X2}{2:X2}{3:X2}" -f $y, $c.R, $c.G, $c.B)
  }
  $g.Dispose(); $bmp.Dispose()
  $out -join '  '
}

function Show([string]$label) {
  Write-Host ("{0,-28} {1}" -f $label, (Get-Samples))
}

Show 'baseline'
Write-Color 0
Broadcast
Start-Sleep -Seconds 2
Show 'alpha=00 + broadcast'
Broadcast
Start-Sleep -Seconds 2
Show 'alpha=00 + broadcast x2'

Write-Color 255
Broadcast
Start-Sleep -Seconds 2
Show 'alpha=FF + broadcast'

Write-Color 0
Broadcast
Start-Sleep -Seconds 2
Show 'alpha=00 again'
