# 探针：WinRT Radio（Wi-Fi / 蓝牙 / 飞行模式）在本机是否可用
$ErrorActionPreference = 'Continue'
try {
  [Windows.Devices.Radios.Radio,Windows.Devices.Radios,ContentType=WindowsRuntime] | Out-Null
  $task = [Windows.Devices.Radios.Radio]::GetRadiosAsync()
  $radios = $task.AsTask().GetAwaiter().GetResult()
  Write-Host ("radios = " + $radios.Count)
  foreach ($r in $radios) {
    Write-Host ("  kind={0} name={1} state={2}" -f $r.Kind, $r.Name, $r.State)
  }
} catch {
  Write-Host ("GetRadiosAsync ERR: " + $_.Exception.GetType().Name + " :: " + $_.Exception.Message)
}

Write-Host '--- 夜间模式注册表搜索 ---'
$paths = @(
  'HKCU:\Software\Microsoft\Windows\CurrentVersion',
  'HKCU:\Software\Microsoft\Windows\CurrentVersion\Explorer'
)
foreach ($p in $paths) {
  if (Test-Path $p) {
    Get-ChildItem $p -ErrorAction SilentlyContinue |
      Where-Object { $_.PSChildName -match 'Night|Light|CloudStore' } |
      ForEach-Object { Write-Host ("  key: " + $_.Name) }
  }
}
$cs = 'HKCU:\Software\Microsoft\Windows\CurrentVersion\CloudStore'
if (Test-Path $cs) {
  Write-Host '  CloudStore exists (夜间模式/主题状态在 CloudStore 里)'
  Get-ChildItem $cs -ErrorAction SilentlyContinue | Select-Object -First 8 | ForEach-Object { Write-Host ("    " + $_.PSChildName) }
}
