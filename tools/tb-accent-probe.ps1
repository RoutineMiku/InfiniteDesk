param([int]$X = 1400, [int]$Y = 1046, [int]$W = 250, [int]$H = 28)
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Drawing
Add-Type -AssemblyName System.Windows.Forms
Add-Type -TypeDefinition @'
using System;
using System.Text;
using System.Runtime.InteropServices;
public static class TBX {
  [DllImport("user32.dll")] public static extern IntPtr FindWindow(string cls, string name);
  [DllImport("user32.dll")] public static extern bool ShowWindow(IntPtr h, int cmd);
  [DllImport("user32.dll", CharSet=CharSet.Unicode)] public static extern IntPtr SendMessageTimeout(IntPtr h, uint m, IntPtr w, StringBuilder l, uint f, uint t, out IntPtr r);
  public static bool Broadcast(string s) {
    IntPtr r; StringBuilder sb = new StringBuilder(s);
    return SendMessageTimeout(new IntPtr(0xffff), 0x1A, IntPtr.Zero, sb, 0x2, 3000, out r) != IntPtr.Zero;
  }
}
'@
function Get-Avg {
  $b = [System.Windows.Forms.Screen]::PrimaryScreen.Bounds
  $bmp = New-Object System.Drawing.Bitmap $b.Width, $b.Height
  $g = [System.Drawing.Graphics]::FromImage($bmp)
  $g.CopyFromScreen($b.Location, [System.Drawing.Point]::Empty, $b.Size)
  $sum = 0; $n = 0
  for ($i = $X; $i -lt ($X + $W); $i += 3) {
    for ($j = $Y; $j -lt ($Y + $H); $j += 3) {
      $c = $bmp.GetPixel($i, $j); $sum += ($c.R + $c.G + $c.B) / 3; $n++
    }
  }
  $g.Dispose(); $bmp.Dispose()
  [math]::Round($sum / [math]::Max(1, $n), 1)
}
$PER = 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Themes\Personalize'
$DWM = 'HKCU:\Software\Microsoft\Windows\CurrentVersion\DWM'
foreach ($k in 'ColorPrevalence','ColorizationPrevalence','EnableTransparency','AppsUseLightTheme','SystemUsesLightTheme','ColorizationColor','AccentColor','ColorizationAfterglow') {
  $v = (Get-ItemProperty $PER -Name $k -ErrorAction SilentlyContinue).$k
  $v2 = (Get-ItemProperty $DWM -Name $k -ErrorAction SilentlyContinue).$k
  Write-Output ("$k  Personalize=$v  DWM=$v2")
}
Write-Output ("[0] 当前 avg=" + (Get-Avg))

# 试验 1：关掉「在开始和任务栏上显示强调色」
New-ItemProperty -Path $PER -Name 'ColorPrevalence' -PropertyType DWord -Value 0 -Force | Out-Null
[void][TBX]::Broadcast('ImmersiveColorSet')
Start-Sleep -Milliseconds 800
Write-Output ("[1] ColorPrevalence=0 avg=" + (Get-Avg))

# 试验 2：再加一次 WM_THEMECHANGED / WM_SYSCOLORCHANGE
[void][TBX]::Broadcast('WindowsThemeElement')
Start-Sleep -Milliseconds 800
Write-Output ("[2] +WindowsThemeElement avg=" + (Get-Avg))
