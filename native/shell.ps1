# ============================================================
# InfiniteDesk - shell settings bridge (HKCU only, no admin needed)
#
#   -Action get          read current taskbar / start values as JSON
#   -Action set          write one value: -Name TaskbarAl -Value 0
#   -Action reset        restore Windows defaults for the keys we touch
#   -Action transparency force "transparency effects" on (prerequisite)
#   -Action restart      restart explorer.exe so the shell re-reads values
#   -Action power        -Power shutdown|restart|sleep|lock|signout
#
# All values live under HKCU\...\Explorer\Advanced, the same place the
# Settings app writes them. Nothing is patched or injected.
# ============================================================
param(
  [ValidateSet('get', 'set', 'batch', 'reset', 'transparency', 'transparencyoff', 'restart', 'power', 'accent', 'accentrestore', 'appstheme', 'ctxmenu', 'deskicons')][string]$Action = 'get',
  [string]$Name,
  [int]$Value = 0,
  [string]$Values,
  [string]$Color,
  [ValidateSet('light', 'dark')][string]$Mode,
  [ValidateSet('win10', 'win11')][string]$CtxMode,
  [ValidateSet('large', 'medium', 'small')][string]$IconSize,
  [ValidateSet('shutdown', 'restart', 'sleep', 'lock', 'signout')][string]$Power
)

$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8

$ADV = 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Explorer\Advanced'
$PER = 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Themes\Personalize'
$DWM = 'HKCU:\Software\Microsoft\Windows\DWM'
$ACC = 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Explorer\Accent'
$BAK = 'HKCU:\Software\InfiniteDesk\Backup'
$CTXCLSID = 'HKCU:\Software\Classes\CLSID\{86ca1aa0-34aa-4e8b-a509-50c905bae2a2}'
$CTXKEY = $CTXCLSID + '\InprocServer32'
$ALLOWED = @(
  'TaskbarAl', 'TaskbarSi', 'SearchboxTaskbarMode', 'TaskbarDa', 'TaskbarMn',
  # 窗口合并：Win11 22H2+ 用 TaskbarGlomLevel，TaskbarMn 是 Win10 旧键，两个都放行
  'TaskbarGlomLevel',
  'ShowTaskViewButton', 'Start_IrisRecommendations', 'TaskbarEndTask',
  'Start_TrackProgs', 'Start_TrackDocs',
  # 桌面图标与文件名显示（都在 Explorer\Advanced 下）
  'HideFileExt', 'HideProtectedFiles', 'AutoArrangeIcons', 'HideDesktopIcons'
)

Add-Type -TypeDefinition @"
using System;
using System.Runtime.InteropServices;
public static class IDShell
{
    [DllImport("user32.dll", CharSet = CharSet.Auto, SetLastError = true)]
    private static extern IntPtr SendMessageTimeout(IntPtr hWnd, uint msg, UIntPtr wParam,
        string lParam, uint flags, uint timeout, out UIntPtr result);

    public static void Broadcast()
    {
        UIntPtr r;
        SendMessageTimeout((IntPtr)0xffff, 0x001A, UIntPtr.Zero, null, 0x0002, 1200, out r);
    }

    /* 只通知「颜色设置变了」，比全量 WM_SETTINGCHANGE 温和，开始菜单会自己重绘 */
    public static void BroadcastColor()
    {
        UIntPtr r;
        SendMessageTimeout((IntPtr)0xffff, 0x001A, UIntPtr.Zero, "ImmersiveColorSet", 0x0002, 1500, out r);
        SendMessageTimeout((IntPtr)0xffff, 0x001A, UIntPtr.Zero, "WindowMetrics", 0x0002, 1500, out r);
    }
}
"@

function Read-Value([string]$path, [string]$name) {
  $v = (Get-ItemProperty -Path $path -Name $name -ErrorAction SilentlyContinue).$name
  if ($null -eq $v) { return $null }
  return [int]$v
}

function Write-Value([string]$name, [int]$value) {
  if (-not (Test-Path $ADV)) { New-Item -Path $ADV -Force | Out-Null }
  New-ItemProperty -Path $ADV -Name $name -PropertyType DWord -Value $value -Force | Out-Null
}

switch ($Action) {
  'get' {
    $build = 0
    try { $build = [int](Get-ItemProperty 'HKLM:\SOFTWARE\Microsoft\Windows NT\CurrentVersion' -Name CurrentBuild).CurrentBuild } catch { }
    $explorer = @(Get-Process -Name explorer -ErrorAction SilentlyContinue).Count
    $os = ''
    try { $os = (Get-CimInstance Win32_OperatingSystem).Caption } catch { }
    [pscustomobject]@{
      ok              = $true
      build           = $build
      os              = $os
      transparency    = Read-Value $PER 'EnableTransparency'
      appsLight       = Read-Value $PER 'AppsUseLightTheme'
      systemLight     = Read-Value $PER 'SystemUsesLightTheme'
      align           = Read-Value $ADV 'TaskbarAl'
      iconSize        = Read-Value $ADV 'TaskbarSi'
      search          = Read-Value $ADV 'SearchboxTaskbarMode'
      widgets         = Read-Value $ADV 'TaskbarDa'
      taskview        = Read-Value $ADV 'ShowTaskViewButton'
      recommendations = Read-Value $ADV 'Start_IrisRecommendations'
      ctxMode         = if (Test-Path -LiteralPath $CTXKEY) { 'win10' } else { 'win11' }
      explorer        = $explorer
      hideFileExt     = Read-Value $ADV 'HideFileExt'
      hideProtected   = Read-Value $ADV 'HideProtectedFiles'
      autoArrange     = Read-Value $ADV 'AutoArrangeIcons'
      hideDesktopIcon = Read-Value $ADV 'HideDesktopIcons'
      endTask         = Read-Value $ADV 'TaskbarEndTask'
    } | ConvertTo-Json -Compress
  }

  'set' {
    if (-not $Name -or $ALLOWED -notcontains $Name) { throw "unsupported key: $Name" }
    Write-Value $Name $Value
    [IDShell]::Broadcast()
    [pscustomobject]@{ ok = $true; name = $Name; value = $Value } | ConvertTo-Json -Compress
  }

  'batch' {
    if (-not $Values) { throw 'missing values' }
    $n = 0
    foreach ($pair in $Values.Split(';')) {
      if (-not $pair) { continue }
      $kv = $pair.Split('=')
      if ($kv.Length -ne 2) { continue }
      $k = $kv[0].Trim()
      if ($ALLOWED -notcontains $k) { continue }
      $v = 0
      if (-not [int]::TryParse($kv[1].Trim(), [ref]$v)) { continue }
      Write-Value $k $v
      $n++
    }
    [IDShell]::Broadcast()
    [pscustomobject]@{ ok = ($n -gt 0); applied = $n } | ConvertTo-Json -Compress
  }

  'reset' {
    $defaults = @{
      TaskbarAl = 1; TaskbarSi = 1; SearchboxTaskbarMode = 2;
      TaskbarDa = 1; TaskbarMn = 1; ShowTaskViewButton = 1;
      Start_IrisRecommendations = 1; TaskbarEndTask = 1;
      HideFileExt = 1; HideProtectedFiles = 0; AutoArrangeIcons = 0; HideDesktopIcons = 0
    }
    foreach ($k in $defaults.Keys) { Write-Value $k $defaults[$k] }
    [IDShell]::Broadcast()
    '{"ok":true,"reset":true}'
  }

  'transparency' {
    if (-not (Test-Path $PER)) { New-Item -Path $PER -Force | Out-Null }
    New-ItemProperty -Path $PER -Name 'EnableTransparency' -PropertyType DWord -Value 1 -Force | Out-Null
    [IDShell]::Broadcast()
    '{"ok":true,"transparency":1}'
  }

  'transparencyoff' {
    if (-not (Test-Path $PER)) { New-Item -Path $PER -Force | Out-Null }
    New-ItemProperty -Path $PER -Name 'EnableTransparency' -PropertyType DWord -Value 0 -Force | Out-Null
    [IDShell]::Broadcast()
    '{"ok":true,"transparency":0}'
  }

  # 系统强调色：开始菜单的高亮、开关、选中态都吃这个值
  'accent' {
    if (-not $Color -or $Color -notmatch '^#?[0-9a-fA-F]{6}$') { throw "bad color: $Color" }
    $h = $Color.TrimStart('#')
    $r = [Convert]::ToInt32($h.Substring(0, 2), 16)
    $g = [Convert]::ToInt32($h.Substring(2, 2), 16)
    $b = [Convert]::ToInt32($h.Substring(4, 2), 16)
    # 系统 AccentColor 是 0xAABBGGRR，alpha 固定 FF。
    # 以前只拼了 BGR 三字节，高位 alpha 留 0，开始菜单高亮会发灰或不显示。
    $abgr = (0xFF -shl 24) -bor ($b -shl 16) -bor ($g -shl 8) -bor $r
    $argb = [int](0xC4000000 + ($r -shl 16) + ($g -shl 8) + $b)

    # 首次写入前把原值存一份，reset 时原样还原
    if (-not (Test-Path $BAK)) { New-Item -Path $BAK -Force | Out-Null }
    $hasBak = (Get-ItemProperty -Path $BAK -Name 'AccentColor' -ErrorAction SilentlyContinue)
    if (-not $hasBak) {
      $o1 = (Get-ItemProperty -Path $DWM -Name 'AccentColor' -ErrorAction SilentlyContinue).AccentColor
      $o2 = (Get-ItemProperty -Path $DWM -Name 'ColorizationColor' -ErrorAction SilentlyContinue).ColorizationColor
      $o3 = (Get-ItemProperty -Path $ACC -Name 'StartColorMenu' -ErrorAction SilentlyContinue).StartColorMenu
      if ($null -eq $o1) { $o1 = 0 }
      if ($null -eq $o2) { $o2 = 0 }
      if ($null -eq $o3) { $o3 = 0 }
      New-ItemProperty -Path $BAK -Name 'AccentColor' -PropertyType DWord -Value ([int64]$o1) -Force | Out-Null
      New-ItemProperty -Path $BAK -Name 'ColorizationColor' -PropertyType DWord -Value ([int64]$o2) -Force | Out-Null
      New-ItemProperty -Path $BAK -Name 'StartColorMenu' -PropertyType DWord -Value ([int64]$o3) -Force | Out-Null
    }

    if (-not (Test-Path $DWM)) { New-Item -Path $DWM -Force | Out-Null }
    New-ItemProperty -Path $DWM -Name 'AccentColor' -PropertyType DWord -Value $abgr -Force | Out-Null
    New-ItemProperty -Path $DWM -Name 'ColorizationColor' -PropertyType DWord -Value $argb -Force | Out-Null
    New-ItemProperty -Path $DWM -Name 'ColorizationAfterglow' -PropertyType DWord -Value $argb -Force | Out-Null
    if (-not (Test-Path $ACC)) { New-Item -Path $ACC -Force | Out-Null }
    New-ItemProperty -Path $ACC -Name 'StartColorMenu' -PropertyType DWord -Value $abgr -Force | Out-Null
    New-ItemProperty -Path $ACC -Name 'AccentColorMenu' -PropertyType DWord -Value $abgr -Force | Out-Null
    [IDShell]::BroadcastColor()
    [pscustomobject]@{ ok = $true; accent = ('#' + $h.ToUpper()); abgr = $abgr } | ConvertTo-Json -Compress
  }

  # 应用明暗：开始菜单整体跟着浅色/深色走
  'appstheme' {
    if (-not (Test-Path $PER)) { New-Item -Path $PER -Force | Out-Null }
    $v = if ($Mode -eq 'dark') { 0 } else { 1 }
    New-ItemProperty -Path $PER -Name 'AppsUseLightTheme' -PropertyType DWord -Value $v -Force | Out-Null
    New-ItemProperty -Path $PER -Name 'SystemUsesLightTheme' -PropertyType DWord -Value $v -Force | Out-Null
    [IDShell]::BroadcastColor()
    [pscustomobject]@{ ok = $true; mode = $Mode } | ConvertTo-Json -Compress
  }

  # 把强调色还原成第一次修改前的值
  'accentrestore' {
    $b = Get-ItemProperty -Path $BAK -ErrorAction SilentlyContinue
    if (-not $b) { '{"ok":true,"restored":false,"reason":"no-backup"}'; break }
    if ($null -ne $b.AccentColor) {
      New-ItemProperty -Path $DWM -Name 'AccentColor' -PropertyType DWord -Value ([int64]$b.AccentColor) -Force | Out-Null
    }
    if ($null -ne $b.ColorizationColor) {
      New-ItemProperty -Path $DWM -Name 'ColorizationColor' -PropertyType DWord -Value ([int64]$b.ColorizationColor) -Force | Out-Null
      New-ItemProperty -Path $DWM -Name 'ColorizationAfterglow' -PropertyType DWord -Value ([int64]$b.ColorizationColor) -Force | Out-Null
    }
    if ($null -ne $b.StartColorMenu) {
      New-ItemProperty -Path $ACC -Name 'StartColorMenu' -PropertyType DWord -Value ([int64]$b.StartColorMenu) -Force | Out-Null
      New-ItemProperty -Path $ACC -Name 'AccentColorMenu' -PropertyType DWord -Value ([int64]$b.StartColorMenu) -Force | Out-Null
    }
    Remove-Item -Path $BAK -Recurse -Force -ErrorAction SilentlyContinue
    [IDShell]::BroadcastColor()
    '{"ok":true,"restored":true}'
  }

  # Win11 恢复 Win10 经典右键菜单：标准的用户级 CLSID 注册，还原时删除该键。
  # 需要重启 explorer.exe（或注销）才能看到变化，应用会在前端提示。
  'ctxmenu' {
    $ctxOut = $null
    if ($CtxMode -eq 'win10') {
      if (-not (Test-Path -LiteralPath $CTXKEY)) { New-Item -Path $CTXKEY -Force | Out-Null }
      Set-Item -Path $CTXKEY -Value ''
      New-ItemProperty -Path $CTXKEY -Name 'ThreadingModel' -PropertyType String -Value 'Apartment' -Force | Out-Null
      $ctxOut = 'win10'
    } elseif ($CtxMode -eq 'win11') {
      if (Test-Path -LiteralPath $CTXCLSID) { Remove-Item -LiteralPath $CTXCLSID -Recurse -Force -ErrorAction SilentlyContinue }
      $ctxOut = 'win11'
    } else { throw 'bad ctxmode' }
    [IDShell]::Broadcast()
    [pscustomobject]@{ ok = $true; ctxMode = $ctxOut; needRestart = $true } | ConvertTo-Json -Compress
  }

  # Windows 桌面图标大小：写入系统 Shell Bag（与资源管理器里 大/中/小图标 一致）
  # HKCU\Software\Microsoft\Windows\Shell\Bags\1\Desktop :: IconSize  256=大 96=中 32=小
  # 写入后按 F5 刷新桌面（或重启 explorer）生效。
  'deskicons' {
    $map = @{ large = 256; medium = 96; small = 32 }
    if (-not $map.ContainsKey($IconSize)) { throw 'bad iconsize' }
    $bag = 'HKCU:\Software\Microsoft\Windows\Shell\Bags\1\Desktop'
    if (-not (Test-Path -LiteralPath $bag)) { New-Item -Path $bag -Force | Out-Null }
    New-ItemProperty -Path $bag -Name 'IconSize' -PropertyType DWord -Value ([int]$map[$IconSize]) -Force | Out-Null
    [IDShell]::Broadcast()
    [pscustomobject]@{ ok = $true; iconSize = $IconSize; px = $map[$IconSize]; hint = 'press F5 on desktop' } | ConvertTo-Json -Compress
  }

  'restart' {
    Stop-Process -Name explorer -Force -ErrorAction SilentlyContinue
    '{"ok":true,"restarted":true}'
  }

  'power' {
    switch ($Power) {
      'shutdown' { shutdown.exe /s /t 0 | Out-Null }
      'restart'  { shutdown.exe /r /t 0 | Out-Null }
      'signout'  { shutdown.exe /l | Out-Null }
      'sleep'    { rundll32.exe powrprof.dll,SetSuspendState 0,1,0 | Out-Null }
      'lock'     { rundll32.exe user32.dll,LockWorkStation | Out-Null }
      default    { throw "unsupported power action: $Power" }
    }
    [pscustomobject]@{ ok = $true; power = $Power } | ConvertTo-Json -Compress
  }
}
