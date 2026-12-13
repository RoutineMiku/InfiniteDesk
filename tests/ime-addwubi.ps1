# add Microsoft Wubi as second enabled IME (SortOrder AssemblyItem index 1), restart ctfmon
$ErrorActionPreference = 'Stop'
$base = 'HKCU:\Software\Microsoft\CTF\SortOrder\AssemblyItem\0x00000804\{34745C63-B2F0-4784-8B67-5E12C8701A31}'
New-Item -Path (Join-Path $base '00000001') -Force | Out-Null
Set-ItemProperty (Join-Path $base '00000001') -Name CLSID -Value '{6A498709-E00B-4C45-A018-8F9E4081AE40}'
Set-ItemProperty (Join-Path $base '00000001') -Name Profile -Value '{82590C13-F4DD-44F4-BA1D-8667246FDF8E}'
Set-ItemProperty (Join-Path $base '00000001') -Name KeyboardLayout -Value 0 -Type DWord
taskkill /IM ctfmon.exe /F 2>$null
Start-Sleep -Seconds 3
Get-ChildItem $base | ForEach-Object { $p = Get-ItemProperty $_.PSPath; Write-Output ($_.PSChildName + ' : ' + $p.CLSID + ' | ' + $p.Profile) }
Write-Output ("ctfmon: " + [bool](Get-Process ctfmon -ErrorAction SilentlyContinue))
