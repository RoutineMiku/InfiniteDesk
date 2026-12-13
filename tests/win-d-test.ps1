# 测「显示桌面」后磁贴层恢复耗时（覆盖最小化与隐藏两种情形）
$ErrorActionPreference = 'Stop'
Add-Type -Language CSharp @'
using System;
using System.Runtime.InteropServices;
public class WD {
  [DllImport("user32.dll")] public static extern bool IsIconic(IntPtr h);
  [DllImport("user32.dll")] public static extern bool IsWindowVisible(IntPtr h);
  [DllImport("user32.dll")] public static extern bool ShowWindow(IntPtr h, int cmd);
}
'@

# 找磁贴层窗口句柄：优先读应用落盘的 surface-hwnd.json
$hwnd = [IntPtr]::Zero
$appData = Join-Path $env:APPDATA 'InfiniteDesk\surface-hwnd.json'
if (Test-Path $appData) {
  try {
    $j = Get-Content $appData -Raw | ConvertFrom-Json
    if ($j.hwnd) { $hwnd = [IntPtr][long]$j.hwnd }
  } catch { }
}
if ($hwnd -eq [IntPtr]::Zero) { Write-Output "NO-HWND-FILE"; exit 1 }
Write-Output ("hwnd=" + ([long]$hwnd) + " alive=" + [WD]::IsWindowVisible($hwnd))

# 模拟 Win+D「显示桌面」（与键盘快捷键同一条系统通道）
(New-Object -ComObject Shell.Application).ToggleDesktop()
Start-Sleep -Milliseconds 400
$m1 = [WD]::IsIconic($hwnd)
$v1 = [WD]::IsWindowVisible($hwnd)
Write-Output ("after-WinD iconic=" + $m1 + " visible=" + $v1)

# watch（300ms 间隔）应该自动还原；轮询测耗时
$sw = [System.Diagnostics.Stopwatch]::StartNew()
$ok = $false
while ($sw.ElapsedMilliseconds -lt 6000) {
  if (-not [WD]::IsIconic($hwnd) -and [WD]::IsWindowVisible($hwnd)) { $ok = $true; break }
  Start-Sleep -Milliseconds 60
}
$sw.Stop()
Write-Output ("restored=" + $ok + " elapsedMs=" + $sw.ElapsedMilliseconds)

# 还原用户桌面视图
Start-Sleep -Milliseconds 600
(New-Object -ComObject Shell.Application).ToggleDesktop()
