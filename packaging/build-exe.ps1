# 打包成可双击运行的 InfiniteDesk.exe（绿色版）
$ErrorActionPreference = 'Stop'
Set-Location (Join-Path $PSScriptRoot '..')

$Name = 'InfiniteDesk'
$Ver  = (Get-Content package.json -Raw | ConvertFrom-Json).version
$Out  = Join-Path (Get-Location) "dist\$Name-win32-x64"

if (-not (Test-Path 'vendor\electron\electron.exe')) {
  Write-Host '缺少 Electron 运行时，请先运行 packaging\fetch-electron.ps1' -ForegroundColor Yellow
  exit 1
}

Write-Host '清理旧产物 ...'
if (Test-Path $Out) { Remove-Item $Out -Recurse -Force }
New-Item -ItemType Directory -Path $Out | Out-Null

Write-Host '复制运行时 ...'
Copy-Item 'vendor\electron\*' $Out -Recurse -Force
Rename-Item (Join-Path $Out 'electron.exe') "$Name.exe"
$defApp = Join-Path $Out 'resources\default_app.asar'
if (Test-Path $defApp) { Remove-Item $defApp -Force }

Write-Host '写入应用文件 ...'
$App = Join-Path $Out 'resources\app'
New-Item -ItemType Directory -Path (Join-Path $App 'electron') -Force | Out-Null
foreach ($f in @('index.html','package.json','LICENSE.md','PRIVACY.md','THIRD-PARTY-NOTICES.md')) {
  Copy-Item $f $App -Force
}
foreach ($d in @('css','js','tiles','assets','brand','samples','docs')) {
  Copy-Item $d $App -Recurse -Force
}
# native：排除小组件提供程序的编译输出（bin/obj），便携版不带 100MB 中间产物
New-Item -ItemType Directory -Path (Join-Path $App 'native') -Force | Out-Null
Get-ChildItem 'native' | Where-Object { $_.Name -ne 'widget-provider' } | ForEach-Object {
  Copy-Item $_.FullName (Join-Path $App 'native') -Recurse -Force
}
New-Item -ItemType Directory -Path (Join-Path $App 'native\widget-provider') -Force | Out-Null
Get-ChildItem 'native\widget-provider' | Where-Object { $_.Name -notin @('bin','obj') } | ForEach-Object {
  Copy-Item $_.FullName (Join-Path $App 'native\widget-provider') -Recurse -Force
}
Copy-Item 'electron\main.js'         (Join-Path $App 'electron') -Force
Copy-Item 'electron\preload.js'      (Join-Path $App 'electron') -Force
Copy-Item 'electron\widget-bridge.js' (Join-Path $App 'electron') -Force
Copy-Item 'electron\vpn.js'          (Join-Path $App 'electron') -Force

# vpn-core：随包分发的代理内核。必须放在 resources 下（asar 里的 exe 不能直接执行），
# 主进程按 process.resourcesPath\vpn-core 定位。
$Core = Join-Path $Out 'resources\vpn-core'
if (Test-Path 'vpn-core') {
  New-Item -ItemType Directory -Path $Core -Force | Out-Null
  Get-ChildItem 'vpn-core' | ForEach-Object {
    Copy-Item $_.FullName $Core -Recurse -Force
  }
  Write-Host '写入内置代理内核 ...'
}

Write-Host '生成便携版压缩包 ...'
$zip = Join-Path (Get-Location) "dist\$Name-$Ver-win64.zip"
if (Test-Path $zip) { Remove-Item $zip -Force }
Compress-Archive -Path (Join-Path $Out '*') -DestinationPath $zip -CompressionLevel Optimal

Write-Host ''
Write-Host "完成：$Out\$Name.exe" -ForegroundColor Green
Write-Host "便携包：$zip" -ForegroundColor Green
