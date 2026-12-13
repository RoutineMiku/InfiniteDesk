# probe-nightlight.ps1 — 夜间模式 blob 变体实测（白屏取色判定）
$ErrorActionPreference = 'Continue'
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8
Add-Type -AssemblyName System.Drawing
Add-Type -AssemblyName System.Windows.Forms

$KEY = 'HKCU:\Software\Microsoft\Windows\CurrentVersion\CloudStore\Store\DefaultAccount\Current\default$windows.data.bluelightreduction.bluelightreductionstate\windows.data.bluelightreduction.bluelightreductionstate'
$orig = [byte[]](Get-ItemProperty $KEY).Data
$backup = 'C:\Users\15656\Desktop\infinitedesk\.workbuddy\nl-backup.bin'
[System.IO.File]::WriteAllBytes($backup, $orig)
Write-Host ('backup len=' + $orig.Length + ' -> ' + $backup)

# 白屏窗体
Add-Type -TypeDefinition @"
using System;
using System.Windows.Forms;
public class WhiteWin : Form {
  public WhiteWin() {
    this.FormBorderStyle = FormBorderStyle.None;
    this.WindowState = FormWindowState.Maximized;
    this.TopMost = true;
    this.BackColor = System.Drawing.Color.White;
    this.ShowInTaskbar = false;
  }
}
"@ -ReferencedAssemblies System.Windows.Forms, System.Drawing
$w = New-Object WhiteWin
$w.Show()
Start-Sleep -Milliseconds 900

function Sample {
  $b = [System.Windows.Forms.Screen]::PrimaryScreen.Bounds
  $bmp = New-Object System.Drawing.Bitmap $b.Width, $b.Height
  $g = [System.Drawing.Graphics]::FromImage($bmp); $g.CopyFromScreen($b.Location, [System.Drawing.Point]::Empty, $b.Size); $g.Dispose()
  $p = $bmp.GetPixel(960, 540)
  $bmp.Dispose()
  return ("{0:X2}{1:X2}{2:X2}" -f $p.R, $p.G, $p.B)
}
function Bump([byte[]]$d) { for ($i = 10; $i -le 14; $i++) { if ($d[$i] -ne 0xFF) { $d[$i] = [byte]($d[$i] + 1); break } }; return $d }
function Write-Blob([byte[]]$d) { Set-ItemProperty -Path $KEY -Name 'Data' -Value $d -Type Binary; }

Write-Host ('white baseline = ' + (Sample))

# 候选 A：[18]=0x13 + 在 23 处插入 02 01（长度 45）
$A = New-Object System.Collections.ArrayList
[byte[]]$tmp = Bump ([byte[]]$orig.Clone())
$tmp[18] = 0x13
foreach ($b in $tmp) { [void]$A.Add($b) }
$A.Insert(23, [byte]0x02); $A.Insert(24, [byte]0x01)
Write-Blob ([byte[]]$A.ToArray())
Start-Sleep -Milliseconds 1500
Write-Host ('A insert0201@23 len=' + $A.Count + ' -> ' + (Sample))

# 候选 B：[18]=0x13 + 23..24 换成 02 01（长度 43）
$B = Bump ([byte[]]$orig.Clone())
$B[18] = 0x13; $B[23] = 0x02; $B[24] = 0x01
Write-Blob $B
Start-Sleep -Milliseconds 1500
Write-Host ('B replace2324    len=' + $B.Length + ' -> ' + (Sample))

# 候选 C：只把 [18] 改成 0x13
$C = Bump ([byte[]]$orig.Clone())
$C[18] = 0x13
Write-Blob $C
Start-Sleep -Milliseconds 1500
Write-Host ('C only18         len=' + $C.Length + ' -> ' + (Sample))

# 候选 D：0x13 + 插入 02 01 在 21 处
$D = New-Object System.Collections.ArrayList
[byte[]]$t2 = Bump ([byte[]]$orig.Clone())
$t2[18] = 0x13
foreach ($b in $t2) { [void]$D.Add($b) }
$D.Insert(21, [byte]0x02); $D.Insert(22, [byte]0x01)
Write-Blob ([byte[]]$D.ToArray())
Start-Sleep -Milliseconds 1500
Write-Host ('D insert0201@21  len=' + $D.Count + ' -> ' + (Sample))

# 还原
Write-Blob $orig
Start-Sleep -Milliseconds 1200
Write-Host ('restored         -> ' + (Sample))
$w.Close()
