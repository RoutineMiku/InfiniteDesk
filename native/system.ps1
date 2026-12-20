param(
  [ValidateSet('shortcut','remove','open','target','musicapps','nowplaying','mediacmd','radios','radiotoggle','launchapp','disks','applist','deskicon','resolve')][string]$Action = 'target',
  [string]$Id,
  [string]$App,
  [string]$Target,
  [string]$Name,
  [string]$Png,
  [ValidateSet('playpause','next','prev','stop','play','pause')][string]$Cmd = 'playpause'
)
$ErrorActionPreference = 'Stop'
# stdout 的编码必须是 UTF-8：主进程用 utf8 解码这个脚本的输出。
# 不显式设置的话，PowerShell 会用系统 OEM 代码页（中文机是 GBK/936），
# 歌名里的中日文会整个变成乱码（实测「青春なんていらないわ」→ ��Ǻʤ...）。
try { [Console]::OutputEncoding = [System.Text.Encoding]::UTF8 } catch { }
Add-Type -AssemblyName System.Runtime.InteropServices
# pc / downloads / documents 用应用内文件管理器打开；其余保持系统原生入口
$items = @{
  pc        = @{ Name='This PC'; Target='shell:::{20D04FE0-3AEA-1069-A2D8-08002B30309D}'; Icon='%SystemRoot%\System32\imageres.dll,-109'; InApp=$true }
  recycle   = @{ Name='Recycle Bin'; Target='shell:645FF040-5081-101B-9F08-00AA002F954E'; Icon='%SystemRoot%\System32\imageres.dll,-55'; InApp=$false }
  network   = @{ Name='Network'; Target='shell:::{F02C1A0D-BE21-4350-88B0-7367FC96EF3C}'; Icon='%SystemRoot%\System32\imageres.dll,-25'; InApp=$false }
  control   = @{ Name='Control Panel'; Target='shell:::{26EE0668-A00A-44D7-9371-BEB064C98683}'; Icon='%SystemRoot%\System32\imageres.dll,-70'; InApp=$false }
  settings  = @{ Name='Windows Settings'; Target='ms-settings:'; Icon='%SystemRoot%\System32\imageres.dll,-71'; InApp=$false }
  downloads = @{ Name='Downloads'; Target='shell:Downloads'; Icon='%SystemRoot%\System32\imageres.dll,-184'; InApp=$true }
  documents = @{ Name='Documents'; Target='shell:Personal'; Icon='%SystemRoot%\System32\imageres.dll,-184'; InApp=$true }
}
if ($Action -notin @('musicapps','nowplaying','mediacmd','radios','radiotoggle','launchapp','disks','applist','deskicon','resolve') -and -not $items.ContainsKey($Id)) { throw 'unknown system entry' }

# ---------------- WinRT 异步调用helper ----------------
# PS 5.1 里 WinRT 的 IAsyncOperation 不能直接 .Wait()，必须借
# System.WindowsRuntimeSystemExtensions.AsTask 反射包一层。
# v1.0.7 之前「WinRT 无线电不可用 / 拿不到媒体会话」都是因为没做这一步：
# 拿到的是 __ComObject，直接当 Task 用必然失败。
$script:WinRTOk = $false
$script:AsTask = $null
function Initialize-WinRT {
  if ($script:WinRTOk) { return }
  Add-Type -AssemblyName System.Runtime.WindowsRuntime
  $script:AsTask = ([System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object {
      $_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and
      $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation`1'
    })[0]
  if (-not $script:AsTask) { throw 'no-astask' }
  $script:WinRTOk = $true
}
function Await($op, [Type]$resultType, [int]$timeoutMs = 6000) {
  Initialize-WinRT
  $task = $script:AsTask.MakeGenericMethod($resultType).Invoke($null, @($op))
  if (-not $task.Wait($timeoutMs)) { throw 'winrt-timeout' }
  return $task.Result
}
function Get-MediaSessions {
  Initialize-WinRT
  $null = [Windows.Media.Control.GlobalSystemMediaTransportControlsSessionManager, Windows.Media.Control, ContentType=WindowsRuntime]
  $mgr = Await ([Windows.Media.Control.GlobalSystemMediaTransportControlsSessionManager]::RequestAsync()) ([Windows.Media.Control.GlobalSystemMediaTransportControlsSessionManager])
  return @($mgr.GetSessions())
}

# 应用内文件管理器深链：--popup=fm --path=<目录>（此电脑不带 path，独立窗格不拉起主窗口）
function FmArgs([string]$entryId) {
  $a = '--popup=fm'
  if ($entryId -eq 'downloads') {
    $p = Join-Path $env:USERPROFILE 'Downloads'
    if (Test-Path -LiteralPath $p) { $a = $a + ' --path="' + $p + '"' }
  } elseif ($entryId -eq 'documents') {
    $p = [Environment]::GetFolderPath('MyDocuments')
    if ($p) { $a = $a + ' --path="' + $p + '"' }
  }
  return $a
}

$zh = [System.Globalization.CultureInfo]::CurrentUICulture.Name -like 'zh*'
if ($zh -and $items.ContainsKey($Id)) {
  $names = @{ pc='此电脑'; recycle='回收站'; network='网络'; control='控制面板'; settings='设置'; downloads='下载'; documents='文档' }
  $items[$Id].Name = $names[$Id]
}
function Output($o) { $o | ConvertTo-Json -Compress }
# ---------------- 解析快捷方式 / 可执行文件 ----------------
# 拖进磁贴的 .lnk 以前只是被当成普通文件存字节，既没有图标也点不开。
# 这里把真实目标、启动参数和图标（dataURL PNG）一起解出来，
# 让它变成「有自己图标、点了真的能启动」的条目。
if ($Action -eq 'resolve') {
  $t = [string]$Target
  if (-not $t -or $t.Length -gt 1024 -or $t -match "`0" -or -not (Test-Path -LiteralPath $t)) { throw 'bad-resolve-target' }
  $name = [System.IO.Path]::GetFileNameWithoutExtension($t)
  $real = $t
  $args = ''
  $wd = ''
  $iconLoc = ''
  if ($t -like '*.lnk' -or $t -like '*.url') {
    try {
      $w = New-Object -ComObject WScript.Shell
      $s = $w.CreateShortcut($t)
      if ($s.TargetPath) { $real = $s.TargetPath }
      $args = [string]$s.Arguments
      $wd = [string]$s.WorkingDirectory
      $iconLoc = [string]$s.IconLocation
    } catch { }
  }
  $icon = ''
  try {
    Add-Type -AssemblyName System.Drawing
    $src = $real
    if ($iconLoc) {
      $ix = ($iconLoc -split ',')[0].Trim().Trim('"')
      $ix = [Environment]::ExpandEnvironmentVariables($ix)
      if ($ix -and (Test-Path -LiteralPath $ix)) { $src = $ix }
    }
    if (-not (Test-Path -LiteralPath $src)) { $src = $t }
    $ico = [System.Drawing.Icon]::ExtractAssociatedIcon($src)
    if ($ico) {
      $bmp = $ico.ToBitmap()
      $ms = New-Object System.IO.MemoryStream
      $bmp.Save($ms, [System.Drawing.Imaging.ImageFormat]::Png)
      $icon = 'data:image/png;base64,' + [Convert]::ToBase64String($ms.ToArray())
      $bmp.Dispose(); $ico.Dispose(); $ms.Close()
    }
  } catch { $icon = '' }
  Output ([pscustomobject]@{ ok=$true; name=$name; path=$t; target=$real; args=$args; wd=$wd; icon=$icon })
  exit 0
}

# ---------------- 磁盘信息：此电脑磁贴「磁盘信息 / 磁盘+常用目录」模式用 ----------------
# v1.0.11 — 原来只取 DriveType 3(固定盘) 与 4(网络盘)，
# 光驱(5)和可移动盘/U盘(2)直接被过滤掉了 → 「磁盘没有 cd 不同盘符的单独点击」。
# 现在全取，并带上 type 字段让界面分得出固定盘 / U 盘 / 光驱。
if ($Action -eq 'disks') {
  $disks = Get-CimInstance Win32_LogicalDisk | Where-Object { $_.DriveType -in @(2,3,4,5) } | ForEach-Object {
    [pscustomobject]@{
      name  = $_.DeviceID
      label = $_.VolumeName
      total = [long]$_.Size
      free  = [long]$_.FreeSpace
      type  = [int]$_.DriveType     # 2=可移动/U盘 3=固定盘 4=网络盘 5=光驱
    }
  } | Sort-Object name
  Output ([pscustomobject]@{ ok=$true; disks=$disks }); exit 0
}
if ($Action -eq 'target') {
  Add-Type @"
using System;
using System.Runtime.InteropServices;
public class IDTarget {
  [DllImport("user32.dll")] public static extern IntPtr WindowFromPoint(int x, int y);
  [DllImport("user32.dll")] public static extern IntPtr GetAncestor(IntPtr h, uint flags);
  [DllImport("user32.dll", CharSet=CharSet.Unicode)] public static extern int GetClassName(IntPtr h, System.Text.StringBuilder s, int n);
  public static string At() {
    IntPtr p = WindowFromPoint(System.Windows.Forms.Cursor.Position.X, System.Windows.Forms.Cursor.Position.Y);
    IntPtr a = GetAncestor(p, 2);
    if (a != IntPtr.Zero) p = a;
    var s = new System.Text.StringBuilder(256); GetClassName(p, s, 256);
    return s.ToString();
  }
}
"@ -ReferencedAssemblies @('System.Windows.Forms','System.Drawing')
  $cls = [IDTarget]::At()
  $desktop = $cls -in @('Progman','WorkerW','SysListView32','DesktopIw')
  Output ([pscustomobject]@{ ok=$true; desktop=$desktop; class=$cls; id=$Id; target=$items[$Id].Target })
  exit 0
}
if ($Action -eq 'shortcut') {
  $dir = [Environment]::GetFolderPath('DesktopDirectory')
  if (-not $dir) { $dir = Join-Path $env:USERPROFILE 'Desktop' }
  $file = Join-Path $dir ($items[$Id].Name + '.lnk')
  if (Test-Path -LiteralPath $file) {
    Output ([pscustomobject]@{ ok=$true; exists=$true; path=$file; id=$Id }); exit 0
  }
  $w = New-Object -ComObject WScript.Shell
  $s = $w.CreateShortcut($file)
  # 提供了 App 且该入口支持应用内打开：快捷方式直接指向 InfiniteDesk 的文件管理器
  if ($App -and $items[$Id].InApp) {
    $s.TargetPath = $App
    $s.Arguments = FmArgs $Id
  } else {
    $s.TargetPath = "$env:WINDIR\explorer.exe"
    $s.Arguments = $items[$Id].Target
  }
  $s.IconLocation = [Environment]::ExpandEnvironmentVariables($items[$Id].Icon)
  $s.Description = 'InfiniteDesk - ' + $items[$Id].Name
  $s.Save()
  Output ([pscustomobject]@{ ok=$true; exists=$false; path=$file; id=$Id; inApp=[bool]($App -and $items[$Id].InApp) }); exit 0
}
if ($Action -eq 'remove') {
  $dir = [Environment]::GetFolderPath('DesktopDirectory')
  if (-not $dir) { $dir = Join-Path $env:USERPROFILE 'Desktop' }
  $file = Join-Path $dir ($items[$Id].Name + '.lnk')
  if (Test-Path -LiteralPath $file) { Remove-Item -LiteralPath $file -Force }
  Output ([pscustomobject]@{ ok=$true; path=$file; id=$Id }); exit 0
}
if ($Action -eq 'open') {
  if ($App -and $items[$Id].InApp) {
    Start-Process -FilePath $App -ArgumentList (FmArgs $Id)
  } else {
    Start-Process -FilePath "$env:WINDIR\explorer.exe" -ArgumentList $items[$Id].Target
  }
  Output ([pscustomobject]@{ ok=$true; id=$Id; inApp=[bool]($App -and $items[$Id].InApp) }); exit 0
}

# ---------------- 正在播放的音乐 ----------------
# 为什么不用 WinRT 的 MediaPlaybackManager：
#   实测 Win11 上 [Windows.Media.Playback.MediaPlaybackManager] 这个类型根本不存在
#   （SystemMediaTransportControls 能解析，但 GetForCurrentView 需要窗口句柄，
#     GetCurrentSession 需要包身份 —— 桌面程序两样都没有）。
# 真正能用的办法：播放器播放时会把窗口标题改成「曲名 - 艺人」
# （网易云实测：'そばにいるね - 青山テルマ/SoulJa'），
# 任务栏按钮上的字也是同一份。所以枚举顶层窗口，按进程名认播放器，
# 再从标题里挑出最像「曲名 - 艺人」的那一个。
# 注意：不能只认「可见」窗口 —— 很多用户把播放器收进托盘，
# 这时窗口 vis=False，但标题照样是当前曲目（网易云实测：收进托盘后标题仍是
# '青春なんていらないわ - 三月のパンタシア'）。可见窗口只是加分项。
if ($Action -eq 'nowplaying') {
  # ---------------- 第一优先：系统媒体会话（GSMTC） ----------------
  # v1.0.7 的结论「拿不到系统媒体会话」是错的：
  #   MediaPlaybackManager 确实不存在，SystemMediaTransportControls 确实要包身份，
  #   但桌面程序可用的是 GlobalSystemMediaTransportControlsSessionManager
  #   （Win10 1809+ 起就对非打包进程开放，实测本机 build 26300 能拿到会话）。
  # 它能给出曲名 / 艺人 / 专辑 / 播放状态 / 进度，还能直接下发播放暂停与上一首下一首。
  $smtc = $null
  try {
    $bestScore = -1
    foreach ($s in (Get-MediaSessions)) {
      $pi = $s.GetPlaybackInfo()
      $props = $null
      try { $props = Await ($s.TryGetMediaPropertiesAsync()) ([Windows.Media.Control.GlobalSystemMediaTransportControlsSessionMediaProperties]) } catch { $props = $null }
      if (-not $props) { continue }
      $title = [string]$props.Title
      if (-not $title) { continue }
      $score = 0
      if ("$($pi.PlaybackStatus)" -eq 'Playing') { $score += 100 }
      $score += 20
      if ($score -le $bestScore) { continue }
      $bestScore = $score
      $tl = $null
      try { $tl = $s.GetTimelineProperties() } catch { $tl = $null }
      $aumid = [string]$s.SourceAppUserModelId
      $exe = ''
      if ($aumid -match '^[A-Za-z]:\\') { $exe = $aumid }
      $appName = ''
      if ($exe) { $appName = [System.IO.Path]::GetFileNameWithoutExtension($exe) }
      elseif ($aumid) { $appName = ($aumid -split '!')[0] }
      $smtc = [pscustomobject]@{
        ok       = $true
        playing  = ("$($pi.PlaybackStatus)" -eq 'Playing')
        song     = $title
        artist   = [string]$props.Artist
        album    = [string]$props.AlbumTitle
        app      = $appName
        exe      = $exe
        pid      = 0
        visible  = $true
        raw      = ($title + $(if ($props.Artist) { ' - ' + $props.Artist } else { '' }))
        source   = 'smtc'
        status   = "$($pi.PlaybackStatus)"
        position = $(if ($tl) { [math]::Round($tl.Position.TotalSeconds, 1) } else { 0 })
        duration = $(if ($tl) { [math]::Round($tl.EndTime.TotalSeconds, 1) } else { 0 })
        canPlay  = [bool]$pi.Controls.IsPlayEnabled
        canPause = [bool]$pi.Controls.IsPauseEnabled
        canNext  = [bool]$pi.Controls.IsNextEnabled
        canPrev  = [bool]$pi.Controls.IsPreviousEnabled
      }
    }
  } catch { $smtc = $null }

  Add-Type @"
using System;
using System.Text;
using System.Collections.Generic;
using System.Runtime.InteropServices;
public static class IDNowPlaying {
  private delegate bool EnumProc(IntPtr h, IntPtr l);
  [DllImport("user32.dll")] private static extern bool EnumWindows(EnumProc cb, IntPtr l);
  [DllImport("user32.dll")] private static extern bool IsWindowVisible(IntPtr h);
  [DllImport("user32.dll", CharSet=CharSet.Unicode)] private static extern int GetWindowText(IntPtr h, StringBuilder sb, int max);
  [DllImport("user32.dll")] private static extern uint GetWindowThreadProcessId(IntPtr h, out uint pid);
  public static List<IntPtr> List() {
    var r = new List<IntPtr>();
    EnumWindows(delegate(IntPtr h, IntPtr l) { r.Add(h); return true; }, IntPtr.Zero);
    return r;
  }
  public static string Title(IntPtr h) {
    StringBuilder sb = new StringBuilder(512);
    GetWindowText(h, sb, 512);
    return sb.ToString();
  }
  public static uint Pid(IntPtr h) { uint p; GetWindowThreadProcessId(h, out p); return p; }
  public static bool Visible(IntPtr h) { return IsWindowVisible(h); }
}
"@
  # 常见播放器的进程名（小写匹配）
  $players = @(
    'cloudmusic','netmusic','netease','qqmusic','kugou','kwmusic','kuwo','kuGou',
    'qishuimusic','tomatomusic','migu','spotify','foobar2000','musicbee','itunes',
    'applemusic','aimp','mcool','wmplayer','microsoft.media.player','mediaproviderhost',
    'mpc-hc','mpc-hc64','mpc-be','strawberry','clementine','tidal','musicfree',
    'listen1','nodepad','potplayer','potplayermini','vlc','mpv'
  )
  $hit = $smtc
  $best = -1
  foreach ($h in [IDNowPlaying]::List()) {
    # 系统会话已经拿到就别再猜窗口标题了（标题法只是兜底）
    if ($hit) { break }
    $t = [IDNowPlaying]::Title($h)
    if (-not $t -or $t.Length -lt 2) { continue }
    # 噪声窗口：桌面歌词悬浮窗 / 迷你播放器 / GDI 钩子 / 输入法 / Chromium 辅助窗
    if ($t -match '^(桌面歌词|迷你播放器|默认输入法|Default IME|MSCTFIME UI)$') { continue }
    if ($t -like 'GDI+ Window*') { continue }
    if ($t -like 'Chrome_*') { continue }
    $pid2 = [IDNowPlaying]::Pid($h)
    if ($pid2 -eq 0) { continue }
    $proc = $null
    try { $proc = Get-Process -Id $pid2 -ErrorAction Stop } catch { continue }
    $pn = $proc.ProcessName
    $pl = $pn.ToLowerInvariant()
    $isPlayer = $false
    foreach ($p in $players) { if ($pl -eq $p -or $pl -like ($p + '*')) { $isPlayer = $true; break } }
    if (-not $isPlayer) { continue }
    # 窗口标题就是播放器自己的名字 → 说明没在放歌
    $base = $pn
    if ($t -eq $base -or $t -eq $pl) { continue }
    # 打分：像「曲名 - 艺人」的标题最像在放歌；窗口当前可见的优先。
    # （不能只看可见窗口：很多用户把播放器收进托盘，窗口 vis=False 但标题照样是当前曲目。）
    $score = 0
    if ($t -match '\s+[-–—~]\s+') { $score += 100 }
    $vis = [IDNowPlaying]::Visible($h)
    if ($vis) { $score += 10 }
    if ($score -le $best) { continue }
    $song = $t; $artist = ''
    # 常见分隔符：' - ' / ' – ' / ' — ' / ' ~ '
    if ($t -match '^(.*?)\s+[-–—~]\s+(.*)$') { $song = $matches[1]; $artist = $matches[2] }
    $album = ''
    if ($artist -match '^(.*?)\s*/\s*(.*)$') { $artist = $matches[1]; $album = $matches[2] }
    $exe = ''
    try { $exe = $proc.Path } catch { $exe = '' }
    $hit = [pscustomobject]@{
      ok = $true
      playing = $true
      song = $song.Trim()
      artist = $artist.Trim()
      album = $album.Trim()
      app = $base
      exe = $exe
      pid = [int]$pid2
      visible = [bool]$vis
      raw = $t
      source = 'title'
      status = 'Playing'
      position = 0
      duration = 0
      canPlay = $true
      canPause = $true
      # v1.0.11 — 只读到窗口标题时，GSMTC 会话不存在，但虚拟媒体键照样能切歌，
      # 所以上一首/下一首要放开，不能因为拿不到会话就灰掉。
      canNext = $true
      canPrev = $true
    }
    $best = $score
  }
  if (-not $hit) { $hit = [pscustomobject]@{ ok=$true; playing=$false; song=''; artist=''; album=''; app=''; exe=''; pid=0; visible=$false; raw=''; source=''; status=''; position=0; duration=0; canPlay=$false; canPause=$false; canNext=$false; canPrev=$false } }
  Output $hit
  exit 0
}

# ---------------- 控制系统播放器（GSMTC 会话命令 → 虚拟媒体键兜底） ----------------
# 音乐磁贴上的播放键以前只会「把播放器叫到前台」，现在直接给系统会话发命令。
if ($Action -eq 'mediacmd') {
  $done = $false
  $err = ''
  $method = 'smtc'
  try {
    $target = $null
    foreach ($s in (Get-MediaSessions)) {
      $pi = $s.GetPlaybackInfo()
      if ("$($pi.PlaybackStatus)" -eq 'Playing') { $target = $s; break }
      if (-not $target) { $target = $s }
    }
    if (-not $target) { throw 'no-session' }
    switch ($Cmd) {
      'playpause' { $done = [bool]$target.TryTogglePlayPauseAsync() }
      'play'      { $done = [bool]$target.TryPlayAsync() }
      'pause'     { $done = [bool]$target.TryPauseAsync() }
      'next'      { $done = [bool]$target.TrySkipNextAsync() }
      'prev'      { $done = [bool]$target.TrySkipPreviousAsync() }
      'stop'      { $done = [bool]$target.TryStopAsync() }
    }
  } catch {
    $err = $_.Exception.Message
    # v1.0.11 兜底：很多播放器（实测网易云音乐）根本不发布 GSMTC 会话
    # （本机 GlobalSystemMediaTransportControlsSessionManager 枚举到 0 个会话），
    # 于是上一条路永远是 no-session。改发 Windows 虚拟媒体键 ——
    # keybd_event(VK_MEDIA_NEXT_TRACK / PREV_TRACK / PLAY_PAUSE) 实测能真的切歌与暂停。
    # 注意 WM_APPCOMMAND 实测无效，所以不用那条路。
    $method = 'key'
    $vk = switch ($Cmd) {
      'playpause' { 0xAD }   # VK_MEDIA_PLAY_PAUSE
      'play'      { 0xB3 }   # VK_MEDIA_PLAY
      'pause'     { 0xB4 }   # VK_MEDIA_PAUSE
      'next'      { 0xB0 }   # VK_MEDIA_NEXT_TRACK
      'prev'      { 0xB1 }   # VK_MEDIA_PREV_TRACK
      'stop'      { 0xB2 }   # VK_MEDIA_STOP
      default     { $null }
    }
    if ($null -eq $vk) {
      $err = 'bad-cmd'
    } else {
      try {
        Add-Type @"
using System;
using System.Runtime.InteropServices;
public static class IDMediaKey {
  [DllImport("user32.dll")] public static extern void keybd_event(byte vk, byte scan, uint flags, UIntPtr extra);
}
"@
        [IDMediaKey]::keybd_event([byte]$vk, 0, 0x0001, [UIntPtr]::Zero)   # KEYEVENTF_EXTENDEDKEY
        Start-Sleep -Milliseconds 60
        [IDMediaKey]::keybd_event([byte]$vk, 0, 0x0003, [UIntPtr]::Zero)   # EXTENDEDKEY | KEYUP
        $done = $true
        $err = ''
      } catch { $err = 'key-failed: ' + $_.Exception.Message }
    }
  }
  Output ([pscustomobject]@{ ok = $done; cmd = $Cmd; method = $method; error = $err })
  exit 0
}

# ---------------- 无线电（Wi-Fi / 蓝牙）真实状态与开关 ----------------
# v1.0.7 说「PS 5.1 下 WinRT 无线电不可用」——原因是没做 AsTask 包装。
# 用 Await 之后 GetRadiosAsync / SetStateAsync 都能正常返回。
if ($Action -eq 'radios') {
  $out = @()
  $err = ''
  try {
    Initialize-WinRT
    $null = [Windows.Devices.Radios.Radio, Windows.Devices.Radios, ContentType=WindowsRuntime]
    $list = Await ([Windows.Devices.Radios.Radio]::GetRadiosAsync()) ([System.Collections.Generic.IReadOnlyList[Windows.Devices.Radios.Radio]])
    foreach ($r in $list) {
      $out += [pscustomobject]@{
        kind  = "$($r.Kind)"
        name  = [string]$r.Name
        state = "$($r.State)"
        on    = ("$($r.State)" -eq 'On')
      }
    }
  } catch { $err = $_.Exception.Message }
  Output ([pscustomobject]@{ ok = ($err -eq ''); radios = $out; error = $err })
  exit 0
}

if ($Action -eq 'radiotoggle') {
  $want = ($Id -eq 'on')
  $changed = @()
  $err = ''
  try {
    Initialize-WinRT
    $null = [Windows.Devices.Radios.Radio, Windows.Devices.Radios, ContentType=WindowsRuntime]
    $list = Await ([Windows.Devices.Radios.Radio]::GetRadiosAsync()) ([System.Collections.Generic.IReadOnlyList[Windows.Devices.Radios.Radio]])
    foreach ($r in $list) {
      # -App 传 wifi / bluetooth；传 all 就一起切（飞行模式近似实现）
      $kind = "$($r.Kind)".ToLowerInvariant()
      if ($App -ne 'all' -and $App -and -not $kind.StartsWith($App)) { continue }
      $target = if ($want) { [Windows.Devices.Radios.RadioState]::On } else { [Windows.Devices.Radios.RadioState]::Off }
      if ($r.State -eq $target) { continue }
      $st = Await ($r.SetStateAsync($target)) ([Windows.Devices.Radios.RadioAccessStatus])
      $changed += [pscustomobject]@{ kind = $kind; result = "$st" }
    }
  } catch { $err = $_.Exception.Message }
  Output ([pscustomobject]@{ ok = ($err -eq ''); changed = $changed; error = $err })
  exit 0
}

# ---------------- 音乐软件检测（Win32 + UWP） ----------------
# 扫描卸载表 / 开始菜单 / Get-StartApps，找出本机安装的音乐软件，供音乐磁贴一键启动。
if ($Action -eq 'musicapps') {
  $known = @(
    @{ k='网易云音乐'; m='网易云音乐|CloudMusic' },
    @{ k='QQ音乐';     m='QQ音乐|QQMusic' },
    @{ k='酷狗音乐';   m='酷狗|KuGou' },
    @{ k='酷我音乐';   m='酷我|Kuwo' },
    @{ k='汽水音乐';   m='汽水音乐|Qishui|Tomato' },
    @{ k='Spotify';    m='Spotify' },
    @{ k='foobar2000'; m='foobar' },
    @{ k='MusicBee';   m='MusicBee' },
    @{ k='Apple Music';m='Apple Music|iTunes' },
    @{ k='咪咕音乐';   m='咪咕|Migu' },
    @{ k='千千音乐';   m='千千|Qianqian' },
    @{ k='AIMP';       m='AIMP' },
    @{ k='Mcool';      m='Mcool' },
    @{ k='YouTube Music'; m='YouTube Music' }
  )
  function MatchName([string]$n) {
    if (-not $n) { return $null }
    foreach ($k in $known) { if ($n -match $k.m) { return $k.k } }
    return $null
  }

  $out = @()
  $seen = @{}
  # 1) UWP / 商店应用：Get-StartApps 的 AppID 以 !App 结尾
  try {
    Get-StartApps -ErrorAction SilentlyContinue | ForEach-Object {
      $k = MatchName $_.Name
      if ($k -and $_.AppID -match '!App$' -and -not $seen.Contains($k)) {
        $seen[$k] = $true
        $out += [pscustomobject]@{ name=$_.Name; key=$k; target=('shell:AppsFolder\' + $_.AppID); uwp=$true }
      }
    }
  } catch { }
  # 2) Win32：卸载表里的 DisplayIcon / InstallLocation
  $keys = @(
    'HKLM:\Software\Microsoft\Windows\CurrentVersion\Uninstall\*',
    'HKLM:\Software\WOW6432Node\Microsoft\Windows\CurrentVersion\Uninstall\*',
    'HKCU:\Software\Microsoft\Windows\CurrentVersion\Uninstall\*'
  )
  foreach ($path in $keys) {
    Get-ItemProperty -Path $path -ErrorAction SilentlyContinue | ForEach-Object {
      $k = MatchName $_.DisplayName
      if (-not $k -or $seen.Contains($k)) { return }
      $exe = $null
      if ($_.DisplayIcon) {
        $iconRaw = ([string]$_.DisplayIcon) -replace ',\d+$', ''
        $exe = [Environment]::ExpandEnvironmentVariables($iconRaw)
        if (-not ($exe -like '*.exe')) { $exe = $null }
      }
      if (-not $exe -and $_.InstallLocation) {
        $loc = [Environment]::ExpandEnvironmentVariables([string]$_.InstallLocation)
        $guess = @('bin') | ForEach-Object { Join-Path $loc ($k.m -replace '\|.*','') }  # 粗略兜底
        foreach ($g in $guess) { if (Test-Path -LiteralPath $g) { $exe = $g; break } }
      }
      if ($exe -and (Test-Path -LiteralPath $exe)) {
        $seen[$k] = $true
        $out += [pscustomobject]@{ name=$_.DisplayName; key=$k; target=$exe; uwp=$false }
      }
    }
  }
  # 3) 开始菜单快捷方式兜底
  $lnkDirs = @(
    [Environment]::GetFolderPath('Programs'),
    [Environment]::GetFolderPath('CommonPrograms')
  ) | Where-Object { $_ }
  if ($lnkDirs.Count) {
    $w = New-Object -ComObject WScript.Shell
    Get-ChildItem -Path $lnkDirs -Recurse -Filter '*.lnk' -ErrorAction SilentlyContinue | ForEach-Object {
      $k = MatchName $_.BaseName
      if (-not $k -or $seen.Contains($k)) { return }
      try {
        $s = $w.CreateShortcut($_.FullName)
        if ($s.TargetPath -and (Test-Path -LiteralPath $s.TargetPath)) {
          $seen[$k] = $true
          $out += [pscustomobject]@{ name=$_.BaseName; key=$k; target=$s.TargetPath; uwp=$false }
        }
      } catch { }
    }
  }
  Output ([pscustomobject]@{ ok=$true; apps=@($out) })
  exit 0
}

# ---------------- 全量已安装应用（大文件夹磁贴归类用：UWP + Win32） ----------------
if ($Action -eq 'applist') {
  $out = @()
  $seen = @{}
  # 1) UWP / 商店应用
  try {
    Get-StartApps -ErrorAction SilentlyContinue | Where-Object { $_.AppID -match '!App$' -and $_.Name } | ForEach-Object {
      $id = 'shell:AppsFolder\' + $_.AppID
      if ($seen.Contains($_.Name)) { return }
      $seen[$_.Name] = $true
      $out += [pscustomobject]@{ name=$_.Name; target=$id; uwp=$true }
    }
  } catch { }
  # 2) 开始菜单快捷方式（Win32）
  $lnkDirs = @(
    [Environment]::GetFolderPath('Programs'),
    [Environment]::GetFolderPath('CommonPrograms')
  ) | Where-Object { $_ }
  if ($lnkDirs.Count) {
    $w = New-Object -ComObject WScript.Shell
    Get-ChildItem -Path $lnkDirs -Recurse -Filter '*.lnk' -ErrorAction SilentlyContinue | ForEach-Object {
      if ($seen.Contains($_.BaseName)) { return }
      try {
        $s = $w.CreateShortcut($_.FullName)
        $tp = $s.TargetPath
        if (-not $tp) { $tp = $_.FullName }
        if ($tp -and $tp -notmatch '\.exe$') { $tp = $_.FullName }
        if ($tp) {
          $seen[$_.BaseName] = $true
          $out += [pscustomobject]@{ name=$_.BaseName; target=$tp; uwp=$false }
        }
      } catch { }
    }
  }
  $out = @($out | Sort-Object name)
  Output ([pscustomobject]@{ ok=$true; apps=$out; count=$out.Count })
  exit 0
}

# ---------------- 磁贴 → 系统桌面图标 ----------------
# PNG 包成 ICO（Vista+ 支持 PNG 压缩图标），在真实桌面创建 .lnk，
# 图标即磁贴风格 —— 常驻、可移动、由系统管理，不与桌面图标叠加。
if ($Action -eq 'deskicon') {
  if (-not (Test-Path -LiteralPath $Png)) { throw 'png-missing' }
  $bytes = [IO.File]::ReadAllBytes($Png)
  $icoDir = Join-Path ([Environment]::GetFolderPath('Desktop')) 'InfiniteDesk 磁贴'
  if (-not (Test-Path -LiteralPath $icoDir)) { New-Item -Path $icoDir -ItemType Directory -Force | Out-Null }
  $safe = ($Name -replace '[\\/:*?"<>|]', '').Trim()
  if (-not $safe) { $safe = 'Tile' }
  $icoPath = Join-Path $icoDir ($safe + '.ico')
  # ICO 容器：6 字节头 + 16 字节目录项 + PNG 数据
  $ms = New-Object System.IO.MemoryStream
  $bw = New-Object System.IO.BinaryWriter($ms)
  $bw.Write([uint16]0)      # reserved
  $bw.Write([uint16]1)      # type: icon
  $bw.Write([uint16]1)      # count
  $bw.Write([byte]0)        # width (0 = 256)
  $bw.Write([byte]0)        # height
  $bw.Write([byte]0)        # palette
  $bw.Write([byte]0)        # reserved
  $bw.Write([uint16]1)      # planes
  $bw.Write([uint16]32)     # bpp
  $bw.Write([uint32]$bytes.Length)  # data size
  $bw.Write([uint32]22)     # offset
  $bw.Write($bytes)
  $bw.Flush()
  [IO.File]::WriteAllBytes($icoPath, $ms.ToArray())
  $bw.Close(); $ms.Close()

  # 快捷方式：UWP 目标用 explorer shell: 形式，其它直接指向 target
  $w = New-Object -ComObject WScript.Shell
  $lnkPath = Join-Path ([Environment]::GetFolderPath('Desktop')) ($safe + '.lnk')
  $lnk = $w.CreateShortcut($lnkPath)
  $t = [string]$Target
  $appArgs = ''
  if ($App) { $appArgs = $App }
  if ($t -match '^shell:AppsFolder\\') {
    $lnk.TargetPath = "$env:WINDIR\explorer.exe"
    $lnk.Arguments = $t
  } elseif (-not $appArgs -and $t -and (Test-Path -LiteralPath $t)) {
    $lnk.TargetPath = $t
    $lnk.WorkingDirectory = Split-Path -Parent $t
  } elseif ($appArgs -and $t -and (Test-Path -LiteralPath $t)) {
    # 软件功能入口：指向 InfiniteDesk 本体，参数 --popup=video / --panel=... 直接拉起对应窗格
    $lnk.TargetPath = $t
    $lnk.WorkingDirectory = Split-Path -Parent $t
    $lnk.Arguments = $appArgs
  } else {
    $lnk.TargetPath = "$env:WINDIR\explorer.exe"
  }
  $lnk.IconLocation = $icoPath
  $lnk.Description = 'InfiniteDesk Tile'
  $lnk.Save()
  Output ([pscustomobject]@{ ok=$true; lnk=$lnkPath; ico=$icoPath })
  exit 0
}

# ---------------- 启动本机应用（音乐磁贴等） ----------------
# 只接受两类目标：UWP 的 shell:AppsFolder\<AppID>，或真实存在的 .exe 路径。
if ($Action -eq 'launchapp') {
  $t = [string]$Target
  if ($t -match '^shell:AppsFolder\\[\w.-]+!.+$') {
    Start-Process -FilePath "$env:WINDIR\explorer.exe" -ArgumentList $t
    Output ([pscustomobject]@{ ok=$true; uwp=$true }); exit 0
  }
  if (-not (($t -like '*.exe') -or ($t -like '*.lnk')) -or -not (Test-Path -LiteralPath $t)) { throw 'bad-app-target' }
  Start-Process -FilePath $t
  Output ([pscustomobject]@{ ok=$true; uwp=$false }); exit 0
}
