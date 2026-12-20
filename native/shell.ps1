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
  [ValidateSet('get', 'set', 'batch', 'reset', 'transparency', 'transparencyoff', 'restart', 'power', 'accent', 'accentrestore', 'appstheme', 'ctxmenu', 'deskicons', 'deskstyle', 'deskstylerestore', 'colorprev', 'dwm', 'wallpaper', 'wallrestore')][string]$Action = 'get',
  [string]$Name,
  [int]$Value = 0,
  [string]$Values,
  [string]$Color,
  [string]$Caption,
  [string]$Path,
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

    [DllImport("user32.dll", SetLastError = true)]
    private static extern bool SystemParametersInfo(uint uiAction, uint uiParam, string pvParam, uint fWinIni);
    [DllImport("user32.dll", CharSet = CharSet.Unicode)]
    private static extern IntPtr FindWindow(string cls, string title);
    private delegate bool EnumWindowsProc(IntPtr hWnd, IntPtr lParam);
    [DllImport("user32.dll")]
    private static extern bool EnumWindows(EnumWindowsProc cb, IntPtr lParam);
    [DllImport("user32.dll")]
    private static extern bool IsWindowVisible(IntPtr hWnd);
    [DllImport("user32.dll", CharSet = CharSet.Unicode)]
    private static extern int GetWindowText(IntPtr hWnd, System.Text.StringBuilder sb, int max);
    [DllImport("user32.dll")]
    private static extern bool SetWindowPos(IntPtr hWnd, IntPtr after, int x, int y, int cx, int cy, uint flags);
    [DllImport("dwmapi.dll")]
    private static extern int DwmSetWindowAttribute(IntPtr hwnd, int attr, ref int val, int size);

    /* 设置桌面壁纸（SPI_SETDESKWALLPAPER = 20），FWinIni 3 = 写用户配置 + 广播生效 */
    public static bool SetWallpaper(string path)
    {
        return SystemParametersInfo(20, 0, path, 3);
    }

    /* 让已经打开的窗口立刻换上新的明暗 / 标题栏颜色：
       DWMWA_USE_IMMERSIVE_DARK_MODE = 20（旧版 Win10 用 19），
       DWMWA_CAPTION_COLOR = 35，DWMWA_BORDER_COLOR = 34。
       改完属性再 SetWindowPos(SWP_FRAMECHANGED) 让非客户区立即重绘。 */
    public static int RefreshDwm(bool dark, int captionBgr, bool useCaption)
    {
        int n = 0;
        EnumWindows(delegate(IntPtr h, IntPtr l)
        {
            try
            {
                if (!IsWindowVisible(h)) return true;
                var sb = new System.Text.StringBuilder(4);
                if (GetWindowText(h, sb, 4) <= 0) return true;
                int dv = dark ? 1 : 0;
                int hr = DwmSetWindowAttribute(h, 20, ref dv, 4);
                if (hr != 0) DwmSetWindowAttribute(h, 19, ref dv, 4);
                /* 没指定标题栏颜色时写 DWMWA_COLOR_DEFAULT(0xFFFFFFFF)，把上一个方案留下的
                   着色清掉，让 ColorPrevalence + 强调色重新接管 */
                int c = useCaption ? captionBgr : unchecked((int)0xFFFFFFFF);
                DwmSetWindowAttribute(h, 35, ref c, 4);
                DwmSetWindowAttribute(h, 34, ref c, 4);
                SetWindowPos(h, IntPtr.Zero, 0, 0, 0, 0, 0x0037);
                n++;
            }
            catch (Exception) { }
            return true;
        }, IntPtr.Zero);
        return n;
    }

    /* 任务栏窗口（Shell_TrayWnd）是否已经回来了 —— 用来判断 explorer 重启完成 */
    public static bool TrayReady()
    {
        return FindWindow("Shell_TrayWnd", null) != IntPtr.Zero;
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
      colorPrev       = Read-Value $PER 'ColorPrevalence'
      merge           = Read-Value $ADV 'TaskbarGlomLevel'
      deskIconPx      = Read-Value 'HKCU:\Software\Microsoft\Windows\Shell\Bags\1\Desktop' 'IconSize'
      iconSpacing     = [string](Get-ItemProperty -Path 'HKCU:\Control Panel\Desktop\WindowMetrics' -Name 'IconSpacing' -ErrorAction SilentlyContinue).IconSpacing
      wallpaper       = [string](Get-ItemProperty -Path 'HKCU:\Control Panel\Desktop' -Name 'WallPaper' -ErrorAction SilentlyContinue).WallPaper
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
    $failed = @()
    foreach ($pair in $Values.Split(';')) {
      if (-not $pair) { continue }
      $kv = $pair.Split('=')
      if ($kv.Length -ne 2) { continue }
      $k = $kv[0].Trim()
      if ($ALLOWED -notcontains $k) { continue }
      $v = 0
      if (-not [int]::TryParse($kv[1].Trim(), [ref]$v)) { continue }
      # 单个键被系统保护（例如新版 Win11 的 TaskbarDa 拒绝写入）时不能拖垮整批：
      # 逐项捕获，能写的照写，写不进的记进 failed 由前端决定怎么提示。
      try { Write-Value $k $v; $n++ } catch { $failed += $k }
    }
    [IDShell]::Broadcast()
    [pscustomobject]@{ ok = ($n -gt 0); applied = $n; failed = $failed } | ConvertTo-Json -Compress
  }

  'reset' {
    $defaults = @{
      TaskbarAl = 1; TaskbarSi = 1; SearchboxTaskbarMode = 2;
      TaskbarDa = 1; TaskbarMn = 1; ShowTaskViewButton = 1;
      Start_IrisRecommendations = 1; TaskbarEndTask = 1;
      HideFileExt = 1; HideProtectedFiles = 0; AutoArrangeIcons = 0; HideDesktopIcons = 0
    }
    $failed = @()
    foreach ($k in $defaults.Keys) {
      try { Write-Value $k $defaults[$k] } catch { $failed += $k }
    }
    [IDShell]::Broadcast()
    [pscustomobject]@{ ok = $true; reset = $true; failed = $failed } | ConvertTo-Json -Compress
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
    # 只删强调色相关的备份项：同一个 Backup 键里还存着原壁纸（WallPaper / WallpaperStyle），
    # 以前整个键 Remove-Item -Recurse 会把壁纸备份一起删掉，导致「恢复原壁纸」失效。
    foreach ($bn in @('AccentColor', 'ColorizationColor', 'StartColorMenu')) {
      Remove-ItemProperty -Path $BAK -Name $bn -ErrorAction SilentlyContinue
    }
    $stillWall = Get-ItemProperty -Path $BAK -Name 'WallPaper' -ErrorAction SilentlyContinue
    if ($null -eq $stillWall) { Remove-Item -Path $BAK -Recurse -Force -ErrorAction SilentlyContinue }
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
  # HKCU\Software\Microsoft\Windows\Shell\Bags\1\Desktop :: IconSize  96=大 48=中 32=小
  # 写入后按 F5 刷新桌面（或重启 explorer）生效。
  'deskicons' {
    $map = @{ large = 96; medium = 48; small = 32 }
    if (-not $map.ContainsKey($IconSize)) { throw 'bad iconsize' }
    $bag = 'HKCU:\Software\Microsoft\Windows\Shell\Bags\1\Desktop'
    if (-not (Test-Path -LiteralPath $bag)) { New-Item -Path $bag -Force | Out-Null }
    New-ItemProperty -Path $bag -Name 'IconSize' -PropertyType DWord -Value ([int]$map[$IconSize]) -Force | Out-Null
    [IDShell]::Broadcast()
    [pscustomobject]@{ ok = $true; iconSize = $IconSize; px = $map[$IconSize]; hint = 'press F5 on desktop' } | ConvertTo-Json -Compress
  }

  # v1.0.20：桌面图标整套样式（大小 + 间距 + 自动排列 + 扩展名 + 显隐）
  # 美化方案一键套用；第一次改动前备份原值，deskstylerestore 可原样还原。
  # 间距写在 HKCU\Control Panel\Desktop\WindowMetrics（IconSpacing 是 REG_SZ，
  # 负的 twips：-1125 = 75px）。改完需要重启资源管理器才会重排（方案应用最后本来就会重启一次）。
  'deskstyle' {
    $want = @{}
    foreach ($pair in ([string]$Values).Split(';')) {
      if (-not $pair) { continue }
      $kv = $pair.Split('=')
      if ($kv.Length -ne 2) { continue }
      $want[$kv[0].Trim()] = $kv[1].Trim()
    }
    $bag = 'HKCU:\Software\Microsoft\Windows\Shell\Bags\1\Desktop'
    $wm = 'HKCU:\Control Panel\Desktop\WindowMetrics'
    if (-not (Test-Path -LiteralPath $bag)) { New-Item -Path $bag -Force | Out-Null }
    if (-not (Test-Path $BAK)) { New-Item -Path $BAK -Force | Out-Null }
    $hasBak = Get-ItemProperty -Path $BAK -Name 'IconSpacing' -ErrorAction SilentlyContinue
    if ($null -eq $hasBak) {
      $cs = (Get-ItemProperty -Path $wm -Name 'IconSpacing' -ErrorAction SilentlyContinue).IconSpacing
      $cv = (Get-ItemProperty -Path $wm -Name 'IconVerticalSpacing' -ErrorAction SilentlyContinue).IconVerticalSpacing
      $ci = (Get-ItemProperty -Path $bag -Name 'IconSize' -ErrorAction SilentlyContinue).IconSize
      if ([string]$cs -eq '') { $cs = '-1125' }
      if ([string]$cv -eq '') { $cv = '-1125' }
      if ($null -eq $ci) { $ci = 48 }
      New-ItemProperty -Path $BAK -Name 'IconSpacing' -PropertyType String -Value ([string]$cs) -Force | Out-Null
      New-ItemProperty -Path $BAK -Name 'IconVerticalSpacing' -PropertyType String -Value ([string]$cv) -Force | Out-Null
      New-ItemProperty -Path $BAK -Name 'DeskIconSize' -PropertyType DWord -Value ([int]$ci) -Force | Out-Null
    }
    $out = @{ ok = $true }
    if ($want.ContainsKey('size')) {
      $sz = @{ large = 96; medium = 48; small = 32 }
      if ($sz.ContainsKey($want['size'])) {
        New-ItemProperty -Path $bag -Name 'IconSize' -PropertyType DWord -Value ([int]$sz[$want['size']]) -Force | Out-Null
        $out.iconSize = $want['size']; $out.px = $sz[$want['size']]
      }
    }
    if ($want.ContainsKey('spacing')) {
      $sp = @{ compact = @(-900, -900); standard = @(-1125, -1125); wide = @(-1500, -1350) }
      if ($sp.ContainsKey($want['spacing'])) {
        New-ItemProperty -Path $wm -Name 'IconSpacing' -PropertyType String -Value ([string]$sp[$want['spacing']][0]) -Force | Out-Null
        New-ItemProperty -Path $wm -Name 'IconVerticalSpacing' -PropertyType String -Value ([string]$sp[$want['spacing']][1]) -Force | Out-Null
        $out.spacing = $want['spacing']
      }
    }
    if ($want.ContainsKey('arrange')) { try { Write-Value 'AutoArrangeIcons' ([int]$want['arrange']); $out.arrange = [int]$want['arrange'] } catch { $out.arrangeFailed = $true } }
    if ($want.ContainsKey('ext')) { try { Write-Value 'HideFileExt' ([int]$want['ext']); $out.ext = [int]$want['ext'] } catch { $out.extFailed = $true } }
    if ($want.ContainsKey('icons')) {
      $hv = 0
      if ($want['icons'] -eq '1') { $hv = 2 }
      try { Write-Value 'HideDesktopIcons' $hv; $out.icons = $hv } catch { $out.iconsFailed = $true }
    }
    [IDShell]::Broadcast()
    $out | ConvertTo-Json -Compress
  }

  'deskstylerestore' {
    $b = Get-ItemProperty -Path $BAK -ErrorAction SilentlyContinue
    if (-not $b -or $null -eq $b.IconSpacing) { '{"ok":true,"restored":false,"reason":"no-backup"}'; break }
    $wm = 'HKCU:\Control Panel\Desktop\WindowMetrics'
    $bag = 'HKCU:\Software\Microsoft\Windows\Shell\Bags\1\Desktop'
    New-ItemProperty -Path $wm -Name 'IconSpacing' -PropertyType String -Value ([string]$b.IconSpacing) -Force | Out-Null
    New-ItemProperty -Path $wm -Name 'IconVerticalSpacing' -PropertyType String -Value ([string]$b.IconVerticalSpacing) -Force | Out-Null
    if ($null -ne $b.DeskIconSize) {
      if (-not (Test-Path -LiteralPath $bag)) { New-Item -Path $bag -Force | Out-Null }
      New-ItemProperty -Path $bag -Name 'IconSize' -PropertyType DWord -Value ([int]$b.DeskIconSize) -Force | Out-Null
    }
    foreach ($bn in @('IconSpacing', 'IconVerticalSpacing', 'DeskIconSize')) {
      Remove-ItemProperty -Path $BAK -Name $bn -ErrorAction SilentlyContinue
    }
    $still = Get-ItemProperty -Path $BAK -ErrorAction SilentlyContinue
    if ($null -eq $still -or @($still.PSObject.Properties | Where-Object { $_.Name -notlike 'PS*' }).Count -eq 0) {
      Remove-Item -Path $BAK -Recurse -Force -ErrorAction SilentlyContinue
    }
    [IDShell]::Broadcast()
    '{"ok":true,"restored":true}'
  }

  # 标题栏 / 开始菜单 / 任务栏是否跟着强调色着色（设置 › 个性化 › 颜色 › 在标题栏和窗口边框上显示强调色）
  'colorprev' {
    if (-not (Test-Path $PER)) { New-Item -Path $PER -Force | Out-Null }
    $cp = if ($Value -ne 0) { 1 } else { 0 }
    New-ItemProperty -Path $PER -Name 'ColorPrevalence' -PropertyType DWord -Value $cp -Force | Out-Null
    [IDShell]::BroadcastColor()
    [pscustomobject]@{ ok = $true; colorPrevalence = $cp } | ConvertTo-Json -Compress
  }

  # 让已经打开的窗口立即切换明暗 / 标题栏颜色（不用重启应用）
  'dwm' {
    $bgr = 0
    $useCap = $false
    if ($Caption -and $Caption -match '^#?[0-9a-fA-F]{6}$') {
      $ch = $Caption.TrimStart('#')
      $cr = [Convert]::ToInt32($ch.Substring(0, 2), 16)
      $cg = [Convert]::ToInt32($ch.Substring(2, 2), 16)
      $cb = [Convert]::ToInt32($ch.Substring(4, 2), 16)
      # COLORREF = 0x00BBGGRR
      $bgr = ($cb -shl 16) -bor ($cg -shl 8) -bor $cr
      $useCap = $true
    }
    $dark = ($Mode -eq 'dark')
    $refreshed = [IDShell]::RefreshDwm($dark, $bgr, $useCap)
    [IDShell]::BroadcastColor()
    [pscustomobject]@{ ok = $true; mode = $Mode; refreshed = $refreshed; caption = $(if ($useCap) { $Caption } else { '' }) } | ConvertTo-Json -Compress
  }

  # 设置桌面壁纸：首次修改前把原壁纸路径 / 填充方式备份到 HKCU\Software\InfiniteDesk\Backup
  'wallpaper' {
    $src = [string]$Path
    if (-not $src -or -not (Test-Path -LiteralPath $src)) { throw 'wallpaper-missing' }
    if (-not (Test-Path $BAK)) { New-Item -Path $BAK -Force | Out-Null }
    $hasBak = (Get-ItemProperty -Path $BAK -Name 'WallPaper' -ErrorAction SilentlyContinue)
    if ($null -eq $hasBak) {
      $cur = (Get-ItemProperty -Path 'HKCU:\Control Panel\Desktop' -Name 'WallPaper' -ErrorAction SilentlyContinue).WallPaper
      if ($null -eq $cur) { $cur = '' }
      # 当前壁纸已经是我们自己的方案壁纸（例如备份曾丢失）时，不能把方案壁纸当成「原壁纸」存下来，
      # 退回到 Windows 自己转码保存的壁纸文件，保证「恢复原壁纸」总能回到用户原本的桌面。
      if ([string]$cur -eq '' -or [string]$cur -match '\\wallpapers\\wall-|\\assets\\schemes\\wall-') {
        $cur = Join-Path $env:APPDATA 'Microsoft\Windows\Themes\TranscodedWallpaper'
      }
      $curStyle = (Get-ItemProperty -Path 'HKCU:\Control Panel\Desktop' -Name 'WallpaperStyle' -ErrorAction SilentlyContinue).WallpaperStyle
      if ($null -eq $curStyle -or [string]$curStyle -eq '') { $curStyle = '10' }
      New-ItemProperty -Path $BAK -Name 'WallPaper' -PropertyType String -Value ([string]$cur) -Force | Out-Null
      New-ItemProperty -Path $BAK -Name 'WallpaperStyle' -PropertyType String -Value ([string]$curStyle) -Force | Out-Null
    }
    $desk = 'HKCU:\Control Panel\Desktop'
    New-ItemProperty -Path $desk -Name 'WallpaperStyle' -PropertyType String -Value '10' -Force | Out-Null
    New-ItemProperty -Path $desk -Name 'TileWallpaper' -PropertyType String -Value '0' -Force | Out-Null
    $ok = [IDShell]::SetWallpaper($src)
    [IDShell]::Broadcast()
    [pscustomobject]@{ ok = [bool]$ok; wallpaper = $src } | ConvertTo-Json -Compress
  }

  # 还原第一次改壁纸之前的 Windows 原壁纸
  'wallrestore' {
    $b = Get-ItemProperty -Path $BAK -ErrorAction SilentlyContinue
    $wp = if ($b -and $null -ne $b.WallPaper) { [string]$b.WallPaper } else { '' }
    if (-not $wp) { '{"ok":true,"restored":false,"reason":"no-backup"}'; break }
    $style = if ($b -and $b.WallpaperStyle) { [string]$b.WallpaperStyle } else { '10' }
    $desk = 'HKCU:\Control Panel\Desktop'
    New-ItemProperty -Path $desk -Name 'WallpaperStyle' -PropertyType String -Value $style -Force | Out-Null
    New-ItemProperty -Path $desk -Name 'TileWallpaper' -PropertyType String -Value '0' -Force | Out-Null
    $ok = $false
    if (Test-Path -LiteralPath $wp) { $ok = [IDShell]::SetWallpaper($wp) }
    Remove-ItemProperty -Path $BAK -Name 'WallPaper' -ErrorAction SilentlyContinue
    Remove-ItemProperty -Path $BAK -Name 'WallpaperStyle' -ErrorAction SilentlyContinue
    [IDShell]::Broadcast()
    [pscustomobject]@{ ok = [bool]$ok; restored = $true; wallpaper = $wp } | ConvertTo-Json -Compress
  }

  'restart' {
    Stop-Process -Name explorer -Force -ErrorAction SilentlyContinue
    # 等新的 explorer 把任务栏窗口建起来（系统通常会自动拉起；没自动拉就手动启动一次）
    $deadline = (Get-Date).AddSeconds(12)
    $ready = $false
    $tried = $false
    Start-Sleep -Milliseconds 650
    while ((Get-Date) -lt $deadline) {
      if ([IDShell]::TrayReady()) { $ready = $true; break }
      if (-not $tried -and -not (Get-Process -Name explorer -ErrorAction SilentlyContinue)) {
        $tried = $true
        try { Start-Process -FilePath "$env:WINDIR\explorer.exe" } catch { }
      }
      Start-Sleep -Milliseconds 300
    }
    # 让新 shell 把 HKCU 里的个性化设置读完再返回，前端随后重挂透明任务栏 / 开始菜单监听
    Start-Sleep -Milliseconds 700
    [IDShell]::Broadcast()
    [pscustomobject]@{ ok = $true; restarted = $true; ready = $ready } | ConvertTo-Json -Compress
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
