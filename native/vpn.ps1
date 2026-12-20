param(
  [ValidateSet('get','set','off')][string]$Action = 'get',
  [string]$Server,
  [string]$Bypass
)
$ErrorActionPreference = 'Stop'
# stdout must be UTF-8 so the Electron main process can decode it as JSON.
try { [Console]::OutputEncoding = [System.Text.Encoding]::UTF8 } catch { }

$RegPath = 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Internet Settings'

# WinINET notification. Windows only re-reads the proxy settings when it gets
# a WM_SETTINGCHANGE broadcast, otherwise already running apps keep the old
# proxy until they restart. Declared once per process.
if (-not ('WinInetProxy' -as [type])) {
  Add-Type -TypeDefinition @'
using System;
using System.Runtime.InteropServices;
public class WinInetProxy {
  [DllImport("wininet.dll", SetLastError = true, CharSet = CharSet.Auto)]
  public static extern bool InternetSetOption(IntPtr hInternet, int dwOption, IntPtr lpBuffer, int dwBufferLength);
}
'@
}

function Write-Json {
  param([hashtable]$Object)
  # Single line, ASCII only: the Electron side parses the last JSON-looking
  # stdout line, so any stray output would break the contract.
  $json = $Object | ConvertTo-Json -Compress -Depth 4
  $sb = New-Object System.Text.StringBuilder
  foreach ($ch in $json.ToCharArray()) {
    $code = [int][char]$ch
    if ($code -gt 126) { [void]$sb.Append(('\u{0:x4}' -f $code)) }
    else { [void]$sb.Append($ch) }
  }
  Write-Output $sb.ToString()
}

function Get-ProxyState {
  $enabled = $false
  $server = ''
  $bypass = ''
  try {
    $p = Get-ItemProperty -Path $RegPath -ErrorAction Stop
    if ($p.ProxyEnable) { $enabled = [bool]$p.ProxyEnable }
    if ($p.ProxyServer) { $server = [string]$p.ProxyServer }
    if ($p.ProxyOverride) { $bypass = [string]$p.ProxyOverride }
  } catch { }
  return @{ enabled = $enabled; server = $server; bypass = $bypass }
}

function Set-RegValue {
  param([string]$Name, [object]$Value, [string]$Type)
  $existing = Get-ItemProperty -Path $RegPath -Name $Name -ErrorAction SilentlyContinue
  if ($existing) {
    Set-ItemProperty -Path $RegPath -Name $Name -Value $Value -ErrorAction Stop
  } else {
    New-ItemProperty -Path $RegPath -Name $Name -Value $Value -PropertyType $Type -Force -ErrorAction Stop | Out-Null
  }
}

function Send-ProxyChanged {
  try {
    $HWND_BROADCAST = [IntPtr]0xffff
    $WM_SETTINGCHANGE = 0x1A
    $INTERNET_OPTION_SETTINGS_CHANGED = 39
    $INTERNET_OPTION_REFRESH = 37
    [void][WinInetProxy]::InternetSetOption($HWND_BROADCAST, $INTERNET_OPTION_SETTINGS_CHANGED, [IntPtr]::Zero, 0)
    [void][WinInetProxy]::InternetSetOption($HWND_BROADCAST, $INTERNET_OPTION_REFRESH, [IntPtr]::Zero, 0)
  } catch { }
}

if ($Action -eq 'get') {
  $st = Get-ProxyState
  Write-Json @{ ok = $true; enabled = $st.enabled; server = $st.server; bypass = $st.bypass }
  exit 0
}

if ($Action -eq 'set') {
  if (-not $Server) {
    Write-Json @{ ok = $false; error = 'missing-server' }
    exit 1
  }
  if (-not $Bypass) { $Bypass = '<local>' }
  try {
    Set-RegValue -Name 'ProxyEnable' -Value 1 -Type 'DWord'
    Set-RegValue -Name 'ProxyServer' -Value $Server -Type 'String'
    Set-RegValue -Name 'ProxyOverride' -Value $Bypass -Type 'String'
    Send-ProxyChanged
    Write-Json @{ ok = $true; enabled = $true; server = $Server; bypass = $Bypass }
    exit 0
  } catch {
    Write-Json @{ ok = $false; error = 'write-failed' }
    exit 1
  }
}

if ($Action -eq 'off') {
  try {
    # ProxyServer is kept so the previous value can be restored later.
    Set-RegValue -Name 'ProxyEnable' -Value 0 -Type 'DWord'
    Send-ProxyChanged
    $st = Get-ProxyState
    Write-Json @{ ok = $true; enabled = $false; server = $st.server; bypass = $st.bypass }
    exit 0
  } catch {
    Write-Json @{ ok = $false; error = 'write-failed' }
    exit 1
  }
}

Write-Json @{ ok = $false; error = 'unknown-action' }
exit 1
