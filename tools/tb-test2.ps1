# 实测：Win11 22H2+/26300 上任务栏材质到底怎么写才有效
# 逐个方案应用 → 截图任务栏 → 对比
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Drawing
Add-Type -AssemblyName System.Windows.Forms

Add-Type -TypeDefinition @"
using System;
using System.Runtime.InteropServices;
using System.Text;
public static class TB {
  [StructLayout(LayoutKind.Sequential)]
  public struct ACCENTPOLICY { public int AccentState; public int AccentFlags; public int GradientColor; public int AnimationId; }
  [StructLayout(LayoutKind.Sequential)]
  public struct WCADATA { public int Attribute; public IntPtr Data; public int SizeOfData; }
  [DllImport("user32.dll")] static extern int SetWindowCompositionAttribute(IntPtr h, ref WCADATA d);
  [DllImport("dwmapi.dll")] static extern int DwmSetWindowAttribute(IntPtr h, int a, ref int v, int s);
  [DllImport("user32.dll", CharSet=CharSet.Unicode)] static extern IntPtr FindWindow(string c, string n);

  public static IntPtr Bar() { return FindWindow("Shell_TrayWnd", null); }

  public static int Backdrop(int type) {
    int v = type;
    return DwmSetWindowAttribute(Bar(), 38, ref v, 4);
  }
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
$rect = New-Object System.Drawing.Rectangle 0, ($bounds.Height - 60), $bounds.Width, 60
function Snap([string]$name) {
  $bmp = New-Object System.Drawing.Bitmap $rect.Width, $rect.Height
  $g = [System.Drawing.Graphics]::FromImage($bmp)
  $g.CopyFromScreen($rect.Location, [System.Drawing.Point]::Empty, $rect.Size)
  $g.Dispose()
  $bmp.Save((Join-Path '.workbuddy\tb-test' "$name.png"), [System.Drawing.Imaging.ImageFormat]::Png)
  $bmp.Dispose()
}

New-Item -ItemType Directory -Force -Path '.workbuddy\tb-test' | Out-Null

$PER = 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Themes\Personalize'
$ADV = 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Explorer\Advanced'
$DWM = 'HKCU:\Software\Microsoft\Windows\DWM'
if (-not (Test-Path $PER)) { New-Item -Path $PER -Force | Out-Null }
if (-not (Test-Path $DWM)) { New-Item -Path $DWM -Force | Out-Null }

# 透明效果 + 任务栏透明 + 色调（深蓝紫，0xAABBGGRR）
New-ItemProperty -Path $PER -Name 'EnableTransparency' -PropertyType DWord -Value 1 -Force | Out-Null
New-ItemProperty -Path $ADV -Name 'TaskbarAl' -PropertyType DWord -Value 1 -Force | Out-Null
New-ItemProperty -Path $DWM -Name 'ColorizationColor' -PropertyType DWord -Value 0xFF3A2F8C -Force | Out-Null

Write-Output ('bar hwnd = ' + [TB]::Bar().ToInt64())

Snap '10-base'
Write-Output ('backdrop 2 (mica) r=' + [TB]::Backdrop(2)); Start-Sleep -Milliseconds 900; Snap '11-mica'
Write-Output ('backdrop 3 (acrylic) r=' + [TB]::Backdrop(3)); Start-Sleep -Milliseconds 900; Snap '12-acrylic'
Write-Output ('backdrop 4 (tabbed) r=' + [TB]::Backdrop(4)); Start-Sleep -Milliseconds 900; Snap '13-tabbed'
Write-Output ('accent 5 (hostbackdrop) r=' + [TB]::Accent(5, 2, 0)); Start-Sleep -Milliseconds 900; Snap '14-hostbackdrop'
Write-Output ('backdrop 1 (none) r=' + [TB]::Backdrop(1)); Start-Sleep -Milliseconds 900; Snap '15-none'
Write-Output 'done'
