# probe-taskbar3.ps1 — 在 TaskbarAcrylicOpacity=0 基础上找「真正无色透明」的组合
$ErrorActionPreference = 'Continue'
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8
Add-Type -AssemblyName System.Drawing
Add-Type -AssemblyName System.Windows.Forms

$ADV = 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Explorer\Advanced'
$PER = 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Themes\Personalize'
$DWM = 'HKCU:\Software\Microsoft\Windows\DWM'

$old = @{
  op  = (Get-ItemProperty $ADV -Name TaskbarAcrylicOpacity -ErrorAction SilentlyContinue).TaskbarAcrylicOpacity
  tr  = (Get-ItemProperty $PER -Name EnableTransparency -ErrorAction SilentlyContinue).EnableTransparency
  cp  = (Get-ItemProperty $PER -Name ColorPrevalence -ErrorAction SilentlyContinue).ColorPrevalence
  cc  = (Get-ItemProperty $DWM -Name ColorizationColor -ErrorAction SilentlyContinue).ColorizationColor
  ccb = (Get-ItemProperty $DWM -Name ColorizationBlurBalance -ErrorAction SilentlyContinue).ColorizationBlurBalance
}
$old | ConvertTo-Json -Compress | Write-Host

function Shot {
  $b = [System.Windows.Forms.Screen]::PrimaryScreen.Bounds
  $bmp = New-Object System.Drawing.Bitmap $b.Width, $b.Height
  $g = [System.Drawing.Graphics]::FromImage($bmp); $g.CopyFromScreen($b.Location, [System.Drawing.Point]::Empty, $b.Size); $g.Dispose()
  return $bmp
}
function Row($bmp) {
  $out = @(); foreach ($x in 120, 420, 1500) { $p = $bmp.GetPixel($x, 1040); $out += ("{0:X2}{1:X2}{2:X2}" -f $p.R, $p.G, $p.B) }
  $p2 = $bmp.GetPixel(960, 990); return (("wall={0:X2}{1:X2}{2:X2} bar=" -f $p2.R, $p2.G, $p2.B) + ($out -join ','))
}
function Restart { Stop-Process -Name explorer -Force -ErrorAction SilentlyContinue; Start-Sleep -Milliseconds 1200; Start-Process explorer.exe; Start-Sleep -Seconds 4 }
function Snap($label) { $b = Shot; Write-Host ("{0,-34} {1}" -f $label, (Row $b)); $b.Dispose() }

New-ItemProperty -Path $ADV -Name 'TaskbarAcrylicOpacity' -PropertyType DWord -Value 0 -Force | Out-Null

'--- A op0 cp0'
New-ItemProperty -Path $PER -Name 'ColorPrevalence' -PropertyType DWord -Value 0 -Force | Out-Null
Restart; Snap 'A op0 cp0'

'--- B op0 ccA0'
New-ItemProperty -Path $DWM -Name 'ColorizationColor' -PropertyType DWord -Value ([int64]0x00C272E1) -Force | Out-Null
Restart; Snap 'B op0 cp0 ccA0'

'--- C tr0'
New-ItemProperty -Path $PER -Name 'EnableTransparency' -PropertyType DWord -Value 0 -Force | Out-Null
Restart; Snap 'C op0 cp0 ccA0 tr0'

'--- D blur0'
New-ItemProperty -Path $PER -Name 'EnableTransparency' -PropertyType DWord -Value 1 -Force | Out-Null
New-ItemProperty -Path $DWM -Name 'ColorizationBlurBalance' -PropertyType DWord -Value 0 -Force | Out-Null
Restart; Snap 'D all-off'

'--- restore'
if ($old.op -eq $null) { Remove-ItemProperty -Path $ADV -Name 'TaskbarAcrylicOpacity' -ErrorAction SilentlyContinue } else { New-ItemProperty -Path $ADV -Name 'TaskbarAcrylicOpacity' -PropertyType DWord -Value $old.op -Force | Out-Null }
if ($old.tr -ne $null) { New-ItemProperty -Path $PER -Name 'EnableTransparency' -PropertyType DWord -Value $old.tr -Force | Out-Null }
if ($old.cp -ne $null) { New-ItemProperty -Path $PER -Name 'ColorPrevalence' -PropertyType DWord -Value $old.cp -Force | Out-Null }
if ($old.cc -ne $null) { New-ItemProperty -Path $DWM -Name 'ColorizationColor' -PropertyType DWord -Value ([int64]$old.cc) -Force | Out-Null }
if ($old.ccb -ne $null) { New-ItemProperty -Path $DWM -Name 'ColorizationBlurBalance' -PropertyType DWord -Value $old.ccb -Force | Out-Null }
Restart; Snap 'restored'
