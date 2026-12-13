# 显示桌面（ToggleDesktop），等磁贴层恢复后截屏验证视频壁纸
$ErrorActionPreference = 'Stop'
(New-Object -ComObject Shell.Application).ToggleDesktop()
Start-Sleep -Seconds 3
& powershell -NoProfile -ExecutionPolicy Bypass -File (Join-Path $PSScriptRoot 'snap.ps1') -Out (Join-Path $PSScriptRoot '..\workbuddy\wall-desk.png')
