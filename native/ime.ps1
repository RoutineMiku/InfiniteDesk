# ============================================================
# InfiniteDesk - ime.ps1 - Microsoft IME mode bridge
#
# Modes (Microsoft Pinyin IME):
#   full        quanpin (double pinyin off)
#   sp-ms       shuangpin, built-in MS scheme        (DoublePinyinScheme=0)
#   sp-zrm      shuangpin, Ziranma                   (1)
#   sp-abc      shuangpin, SmartABC                  (2)
#   sp-jj       shuangpin, PinYinJiaJia              (3)
#   sp-zg       shuangpin, Ziguang                   (4)
#   sp-xiaohe   shuangpin, XiaoHe (user-defined #0,  scheme=10)
# IME engine switch (Microsoft Pinyin <-> Microsoft Wubi):
#   pinyin / wubi   writes CTF SortOrder AssemblyItem + restarts ctfmon
#
# Output: single JSON line, ASCII only.
# ============================================================
param(
  [ValidateSet('get', 'set', 'list')][string]$Action = 'get',
  [string]$Mode = 'full'
)

$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8

$CHS = 'HKCU:\Software\Microsoft\InputMethod\Settings\CHS'
$ASM = 'HKCU:\Software\Microsoft\CTF\SortOrder\AssemblyItem\0x00000804\{34745C63-B2F0-4784-8B67-5E12C8701A31}\00000000'
$PINYIN_CLSID = '{81D4E9C9-1D3B-41BC-9E6C-4B40BF79E35E}'
$PINYIN_PROF  = '{FA550B04-5AD7-411F-A5AC-CA038EC515D7}'
$WUBI_CLSID   = '{6A498709-E00B-4C45-A018-8F9E4081AE40}'
$WUBI_PROF    = '{82590C13-F4DD-44F4-BA1D-8667246FDF8E}'
$XIAOHE_KEYS  = 'iuvdjhcwfg^xmlnpbksqszxkrltvyovt'

function Restart-IME {
  # ctfmon auto-respawns; make sure it is back
  try { taskkill /IM ctfmon.exe /F 2>$null } catch { }
  Start-Sleep -Milliseconds 900
  if (-not (Get-Process ctfmon -ErrorAction SilentlyContinue)) {
    Start-Process -FilePath "$env:WINDIR\System32\ctfmon.exe" -WindowStyle Hidden
  }
  Start-Sleep -Milliseconds 400
}

function Get-Mode {
  $engine = 'pinyin'
  try {
    $p = Get-ItemProperty $ASM -ErrorAction Stop
    if ($p.CLSID -and $p.CLSID.ToUpper() -eq $WUBI_CLSID) { $engine = 'wubi' }
  } catch { }
  $dp = 0
  $scheme = 0
  try {
    $s = Get-ItemProperty $CHS -ErrorAction Stop
    if ($s.'Enable Double Pinyin') { $dp = [int]$s.'Enable Double Pinyin' }
    if ($s.DoublePinyinScheme) { $scheme = [int]$s.DoublePinyinScheme }
  } catch { }
  $mode = 'full'
  if ($engine -eq 'wubi') { $mode = 'wubi' }
  elseif ($dp -eq 1) {
    $mode = switch ($scheme) {
      0 { 'sp-ms' } 1 { 'sp-zrm' } 2 { 'sp-abc' } 3 { 'sp-jj' } 4 { 'sp-zg' }
      10 { if ((Get-ItemProperty $CHS -ErrorAction SilentlyContinue).UserDefinedDoublePinyinScheme0 -match 'xiaohe|xiao he|XiaoHe') { 'sp-xiaohe' } else { 'sp-user' } }
      default { 'sp-user' }
    }
  }
  return @{ engine = $engine; mode = $mode; doublePinyin = $dp; scheme = $scheme }
}

function Set-Mode([string]$m) {
  if (-not (Test-Path $CHS)) { New-Item -Path $CHS -Force | Out-Null }

  switch ($m) {
    'full' {
      New-ItemProperty -Path $CHS -Name 'Enable Double Pinyin' -PropertyType DWord -Value 0 -Force | Out-Null
    }
    'sp-ms'   { New-ItemProperty -Path $CHS -Name 'Enable Double Pinyin' -PropertyType DWord -Value 1 -Force | Out-Null; New-ItemProperty -Path $CHS -Name 'DoublePinyinScheme' -PropertyType DWord -Value 0 -Force | Out-Null }
    'sp-zrm'  { New-ItemProperty -Path $CHS -Name 'Enable Double Pinyin' -PropertyType DWord -Value 1 -Force | Out-Null; New-ItemProperty -Path $CHS -Name 'DoublePinyinScheme' -PropertyType DWord -Value 1 -Force | Out-Null }
    'sp-abc'  { New-ItemProperty -Path $CHS -Name 'Enable Double Pinyin' -PropertyType DWord -Value 1 -Force | Out-Null; New-ItemProperty -Path $CHS -Name 'DoublePinyinScheme' -PropertyType DWord -Value 2 -Force | Out-Null }
    'sp-jj'   { New-ItemProperty -Path $CHS -Name 'Enable Double Pinyin' -PropertyType DWord -Value 1 -Force | Out-Null; New-ItemProperty -Path $CHS -Name 'DoublePinyinScheme' -PropertyType DWord -Value 3 -Force | Out-Null }
    'sp-zg'   { New-ItemProperty -Path $CHS -Name 'Enable Double Pinyin' -PropertyType DWord -Value 1 -Force | Out-Null; New-ItemProperty -Path $CHS -Name 'DoublePinyinScheme' -PropertyType DWord -Value 4 -Force | Out-Null }
    'sp-xiaohe' {
      # XiaoHe is not built-in: register it as user-defined scheme 0 and select it
      New-ItemProperty -Path $CHS -Name 'UserDefinedDoublePinyinScheme0' -PropertyType String -Value ('xiaohe*2*^*' + $XIAOHE_KEYS) -Force | Out-Null
      New-ItemProperty -Path $CHS -Name 'Enable Double Pinyin' -PropertyType DWord -Value 1 -Force | Out-Null
      New-ItemProperty -Path $CHS -Name 'DoublePinyinScheme' -PropertyType DWord -Value 10 -Force | Out-Null
    }
    'wubi' {
      Set-ItemProperty $ASM -Name CLSID -Value $WUBI_CLSID
      Set-ItemProperty $ASM -Name Profile -Value $WUBI_PROF
      Restart-IME
      return @{ ok = $true; mode = 'wubi'; restarted = $true }
    }
    'pinyin' {
      Set-ItemProperty $ASM -Name CLSID -Value $PINYIN_CLSID
      Set-ItemProperty $ASM -Name Profile -Value $PINYIN_PROF
      Restart-IME
      return @{ ok = $true; mode = 'sp-ms'; restarted = $true }
    }
    default { return @{ ok = $false; error = 'bad-mode' } }
  }
  Restart-IME
  return @{ ok = $true; mode = $m; restarted = $true }
}

switch ($Action) {
  'get' {
    $r = Get-Mode
    [pscustomobject]@{ ok = $true; engine = $r.engine; mode = $r.mode; doublePinyin = $r.doublePinyin; scheme = $r.scheme } | ConvertTo-Json -Compress
  }
  'set' {
    $r = Set-Mode $Mode
    $g = Get-Mode
    [pscustomobject]@{ ok = $r.ok; mode = $g.mode; engine = $g.engine; error = $r.error; restarted = $r.restarted } | ConvertTo-Json -Compress
  }
  'list' {
    # available IME engines actually present on this machine
    $tips = @()
    if (Test-Path ('HKLM:\SOFTWARE\Microsoft\CTF\TIP\' + $PINYIN_CLSID)) { $tips += 'pinyin' }
    if (Test-Path ('HKLM:\SOFTWARE\Microsoft\CTF\TIP\' + $WUBI_CLSID)) { $tips += 'wubi' }
    [pscustomobject]@{ ok = $true; engines = $tips } | ConvertTo-Json -Compress
  }
}
