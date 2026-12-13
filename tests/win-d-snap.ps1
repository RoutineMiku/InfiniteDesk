# Win+D 前后截屏（磁贴可见性对比）
param([string]$Dir = '.shots')
$snap = Join-Path $PSScriptRoot 'snap.ps1'
& powershell -NoProfile -ExecutionPolicy Bypass -File $snap -Out (Join-Path $Dir 'wd-before.png')
(New-Object -ComObject Shell.Application).ToggleDesktop()
Start-Sleep -Milliseconds 1200
& powershell -NoProfile -ExecutionPolicy Bypass -File $snap -Out (Join-Path $Dir 'wd-during.png')
Start-Sleep -Milliseconds 600
(New-Object -ComObject Shell.Application).ToggleDesktop()
Write-Output 'done'
