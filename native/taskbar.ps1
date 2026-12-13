# ============================================================
# InfiniteDesk - taskbar material bridge
# 给 Windows 任务栏上材质：实心 / 半透明 / 全透明
#
#   powershell -NoProfile -ExecutionPolicy Bypass -File taskbar.ps1 \
#       -Action apply -Style translucent -Alpha 0 -Tint "#1B1636"
#
# Styles: opaque | translucent | full
#   opaque      = EnableTransparency=0              → 任务栏实心
#   translucent = EnableTransparency=1              → Mica 半透明，壁纸真的透出来
#   full        = EnableTransparency=1 + 触边隐藏   → 壁纸 100% 露出
#   （旧名 blur / acrylic / clear / accent 都映射到 translucent）
#
# 【实测结论，Win11 build 26300 / 24H2+】
#   1) 任务栏可以透明，决定性开关是 Themes\Personalize\EnableTransparency。
#      ET=0 → 任务栏 #1C1C1C 实心；ET=1 → 壁纸真的透出来（像素逐点跟随壁纸）。
#   2) 写完注册表必须广播 WM_SETTINGCHANGE("ImmersiveColorSet")，
#      shell 才会原地重绘 —— Windows 自己切「透明效果」也是这条路。
#      不广播 = 「点了没反应」（v1.0.11 的根因）。
#   3) SetWindowCompositionAttribute 的 ACCENT_POLICY 在 24H2 任务栏本体上是空操作
#      （rc=1 但像素不变），只保留给 Win10 / 早期 Win11 做兼容。
#   4) ColorizationPrevalence / ColorizationColor / DWM\AccentColor 在 24H2 任务栏上
#      实测无效（洋红探针 + explorer 重启后像素纹丝不动），所以本脚本不写这些键 ——
#      它们是「系统强调色」，由应用里独立的强调色功能负责。
#   5) Mica 本身有约两成压暗；要 100% 原色透出，得让任务栏本体不承载材质。
#      系统自己的自动隐藏开关在本机改不动（SHAppBarMessage 与 StuckRects3 都无效），
#      但 ShowWindow(SW_HIDE) 有效，所以「全透明 / 触边隐藏」由我们自己实现。
#
# Alpha 是 0-255，Tint 是 #RRGGBB，输出单行 JSON。
# ============================================================
param(
  [ValidateSet('apply', 'watch', 'stop', 'hide', 'show', 'reset', 'autohide', 'eschook', 'edgewatch')][string]$Action = 'apply',
  [ValidateSet('opaque', 'translucent', 'full', 'blur', 'acrylic', 'clear', 'accent')][string]$Style = 'translucent',
  [int]$Alpha = 0,
  [string]$Tint = '#000000',
  [int]$Interval = 4000,
  [switch]$PrimaryOnly,
  [switch]$On
)

$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8

# 旧档位名 → 新档位名（兼容 v1.0.11 存下来的 off / blur / acrylic / clear）
$EFF = switch ($Style) {
  'off'     { 'opaque' }
  'blur'    { 'translucent' }
  'acrylic' { 'translucent' }
  'accent'  { 'translucent' }
  'clear'   { 'translucent' }
  default   { $Style }
}

Add-Type -TypeDefinition @"
using System;
using System.Collections.Generic;
using System.Runtime.InteropServices;
using System.Text;

public static class IDTaskbar
{
    [StructLayout(LayoutKind.Sequential)]
    public struct ACCENTPOLICY
    {
        public int AccentState;
        public int AccentFlags;
        public int GradientColor;
        public int AnimationId;
    }

    [StructLayout(LayoutKind.Sequential)]
    public struct WCADATA
    {
        public int Attribute;
        public IntPtr Data;
        public int SizeOfData;
    }

    private delegate bool EnumProc(IntPtr hWnd, IntPtr lParam);

    [DllImport("user32.dll")]
    private static extern int SetWindowCompositionAttribute(IntPtr hwnd, ref WCADATA data);

    [DllImport("dwmapi.dll")]
    private static extern int DwmSetWindowAttribute(IntPtr hwnd, int attr, ref int val, int size);

    [DllImport("user32.dll")]
    private static extern bool EnumWindows(EnumProc cb, IntPtr lParam);

    [DllImport("user32.dll", CharSet = CharSet.Unicode)]
    private static extern int GetClassName(IntPtr hWnd, StringBuilder sb, int max);

    [DllImport("user32.dll", CharSet = CharSet.Unicode)]
    private static extern IntPtr FindWindow(string cls, string name);

    [DllImport("user32.dll")]
    public static extern bool ShowWindow(IntPtr hWnd, int nCmdShow);

    public static int SetVisible(bool visible)
    {
        int cmd = visible ? 5 : 0; // SW_SHOW / SW_HIDE
        int n = 0;
        foreach (IntPtr h in Targets(false))
        {
            if (ShowWindow(h, cmd)) n++;
        }
        return n;
    }

    /* ---- 触边隐藏要用的光标位置 ----
       不用 WH_MOUSE_LL 钩子：本机上低级鼠标钩子装得上但回调一次都不触发，
       轮询 GetCursorPos 最稳。 */
    [StructLayout(LayoutKind.Sequential)]
    public struct POINT { public int X; public int Y; }

    [DllImport("user32.dll")]
    private static extern bool GetCursorPos(out POINT p);

    [DllImport("user32.dll")]
    private static extern int GetSystemMetrics(int index);

    public static int ScreenHeight() { return GetSystemMetrics(1); } /* SM_CYSCREEN */

    public static int CursorY()
    {
        POINT p;
        if (GetCursorPos(out p)) return p.Y;
        return -1;
    }

    /* ---- 系统的自动隐藏开关（Win10 / 早期 Win11 有效） ----
       24H2 上实测返回成功但任务栏不动，只作为兼容路径留着。 */
    [StructLayout(LayoutKind.Sequential)]
    public struct APPBARDATA
    {
        public int cbSize;
        public IntPtr hWnd;
        public uint uCallbackMessage;
        public uint uEdge;
        public RECT rc;
        public int lParam;
    }

    [StructLayout(LayoutKind.Sequential)]
    public struct RECT { public int Left, Top, Right, Bottom; }

    [DllImport("shell32.dll")]
    private static extern UIntPtr SHAppBarMessage(uint msg, ref APPBARDATA data);

    [DllImport("user32.dll")]
    private static extern bool SystemParametersInfo(uint action, uint param, IntPtr vparam, uint winini);

    public static bool SetAutoHide(bool on)
    {
        int ok = 0;
        foreach (IntPtr h in Targets(false))
        {
            APPBARDATA d = new APPBARDATA();
            d.cbSize = Marshal.SizeOf(d);
            d.hWnd = h;
            /* ABS_AUTOHIDE = 0x1, ABS_ALWAYSONTOP = 0x2 */
            d.lParam = on ? 0x1 : 0x2;
            UIntPtr r = SHAppBarMessage(10 /* ABM_SETSTATE */, ref d);
            if (r != UIntPtr.Zero) ok++;
        }
        SystemParametersInfo(0x0029 /* SPI_GETWORKAREA */, 0, IntPtr.Zero, 0);
        return ok > 0;
    }

    public static IntPtr Primary()
    {
        return FindWindow("Shell_TrayWnd", null);
    }

    public static List<IntPtr> Targets(bool primaryOnly)
    {
        List<IntPtr> list = new List<IntPtr>();
        IntPtr p = Primary();
        if (p != IntPtr.Zero) list.Add(p);
        if (!primaryOnly)
        {
            EnumWindows(delegate(IntPtr h, IntPtr l)
            {
                StringBuilder sb = new StringBuilder(96);
                GetClassName(h, sb, 96);
                if (sb.ToString() == "Shell_SecondaryTrayWnd" && !list.Contains(h)) list.Add(h);
                return true;
            }, IntPtr.Zero);
        }
        return list;
    }

    public static int Apply(int state, int flags, int color, bool primaryOnly)
    {
        int ok = 0;
        foreach (IntPtr h in Targets(primaryOnly))
        {
            ACCENTPOLICY ap = new ACCENTPOLICY();
            ap.AccentState = state;
            ap.AccentFlags = flags;
            ap.GradientColor = color;
            ap.AnimationId = 0;

            WCADATA data = new WCADATA();
            data.Attribute = 19; // WCA_ACCENT_POLICY
            data.SizeOfData = Marshal.SizeOf(ap);
            data.Data = Marshal.AllocHGlobal(data.SizeOfData);
            try
            {
                Marshal.StructureToPtr(ap, data.Data, false);
                if (SetWindowCompositionAttribute(h, ref data) != 0) ok++;
            }
            finally
            {
                Marshal.FreeHGlobal(data.Data);
            }
        }
        return ok;
    }

    /* ---- 广播 WM_SETTINGCHANGE，让 shell 立刻重读 Personalize ----
       这是 Windows 自己切「透明效果」时走的同一条路：写完注册表后广播
       "ImmersiveColorSet"，任务栏原地重绘，不需要重启 explorer。
       不广播 = 改了没反应（v1.0.11 的头号 bug）。 */
    [DllImport("user32.dll", CharSet = CharSet.Unicode)]
    private static extern IntPtr SendMessageTimeout(IntPtr hWnd, uint Msg, IntPtr wParam, StringBuilder lParam, uint fuFlags, uint uTimeout, out IntPtr lpdwResult);

    [DllImport("user32.dll", CharSet = CharSet.Unicode)]
    private static extern IntPtr SendMessage(IntPtr hWnd, uint Msg, IntPtr wParam, StringBuilder lParam);

    public static bool Broadcast(string payload)
    {
        try
        {
            StringBuilder sb = new StringBuilder(payload);
            /* SMTO_ABORTIFHUNG = 0x2；超时后退回阻塞式 SendMessage（实测可用） */
            IntPtr res;
            IntPtr r = SendMessageTimeout(new IntPtr(0xffff), 0x1A /* WM_SETTINGCHANGE */,
                                         IntPtr.Zero, sb, 0x2, 3000, out res);
            if (r != IntPtr.Zero) return true;
            SendMessage(new IntPtr(0xffff), 0x1A, IntPtr.Zero, sb);
            return true;
        }
        catch
        {
            return false;
        }
    }
}
"@

# ---------------- 全局 Esc 监听（只观察，不独占） ----------------
# 以前专注模式用 Electron 的 globalShortcut.register('Escape') —— 那是真的把
# 系统 Esc 抢走了：专注模式期间任何程序按 Esc 都没反应。
# 这里用 WH_KEYBOARD_LL 低级钩子：收到 Esc 就打印一行，然后无条件
# CallNextHookEx 传给下一个钩子/目标窗口，Esc 照常到达前台程序。
Add-Type -TypeDefinition @"
using System;
using System.Runtime.InteropServices;
public static class IDEscHook
{
    private delegate IntPtr LowLevelKeyboardProc(int nCode, IntPtr wParam, IntPtr lParam);
    private static LowLevelKeyboardProc _proc = HookCallback;
    private static IntPtr _hook = IntPtr.Zero;

    [StructLayout(LayoutKind.Sequential)]
    private struct MSG { public IntPtr hwnd; public uint message; public IntPtr wParam; public IntPtr lParam; public uint time; public int x; public int y; }

    [DllImport("user32.dll", SetLastError = true)]
    private static extern IntPtr SetWindowsHookEx(int idHook, LowLevelKeyboardProc lpfn, IntPtr hMod, uint dwThreadId);
    [DllImport("user32.dll")]
    private static extern bool UnhookWindowsHookEx(IntPtr hhk);
    [DllImport("user32.dll")]
    private static extern IntPtr CallNextHookEx(IntPtr hhk, int nCode, IntPtr wParam, IntPtr lParam);
    [DllImport("kernel32.dll", CharSet = CharSet.Unicode)]
    private static extern IntPtr GetModuleHandle(string name);
    [DllImport("user32.dll")]
    private static extern int GetMessage(out MSG msg, IntPtr hWnd, uint min, uint max);
    [DllImport("user32.dll")]
    private static extern bool TranslateMessage(ref MSG msg);
    [DllImport("user32.dll")]
    private static extern IntPtr DispatchMessage(ref MSG msg);

    public static void Run()
    {
        _hook = SetWindowsHookEx(13 /* WH_KEYBOARD_LL */, _proc, GetModuleHandle(null), 0);
        if (_hook == IntPtr.Zero) { Console.WriteLine("{\"ev\":\"hookfail\"}"); return; }
        Console.WriteLine("{\"ev\":\"ready\"}");
        Console.Out.Flush();
        MSG msg;
        while (GetMessage(out msg, IntPtr.Zero, 0, 0) > 0)
        {
            TranslateMessage(ref msg);
            DispatchMessage(ref msg);
        }
        UnhookWindowsHookEx(_hook);
    }

    private static IntPtr HookCallback(int nCode, IntPtr wParam, IntPtr lParam)
    {
        if (nCode >= 0 && wParam == (IntPtr)0x0100) /* WM_KEYDOWN */
        {
            int vk = Marshal.ReadInt32(lParam);
            if (vk == 0x1B)
            {
                Console.WriteLine("{\"ev\":\"esc\"}");
                Console.Out.Flush();
            }
        }
        return CallNextHookEx(_hook, nCode, wParam, lParam);
    }
}
"@

$PER = 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Themes\Personalize'
$DWM = 'HKCU:\Software\Microsoft\Windows\DWM'
$ADV = 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Explorer\Advanced'
$BAKPATH = 'HKCU:\Software\InfiniteDesk\Backup'

function Convert-HexToRgb([string]$hex) {
  $h = $hex.Trim().TrimStart('#')
  if ($h.Length -eq 3) { $h = '' + $h[0] + $h[0] + $h[1] + $h[1] + $h[2] + $h[2] }
  if ($h.Length -ne 6 -or $h -notmatch '^[0-9a-fA-F]{6}$') { $h = '000000' }
  return @(
    [Convert]::ToInt32($h.Substring(0, 2), 16),
    [Convert]::ToInt32($h.Substring(2, 2), 16),
    [Convert]::ToInt32($h.Substring(4, 2), 16)
  )
}

# 合成状态（Win10 / 早期 Win11 的兼容路径；24H2 任务栏本体不吃这一套，但仍无害）
$state = switch ($EFF) {
  'opaque'      { 0 }
  'translucent' { 3 }   # BLURBEHIND
  default       { 2 }   # full = TRANSPARENTGRADIENT
}
$flags = if ($EFF -eq 'opaque') { 0 } else { 2 }

$a = [Math]::Max(0, [Math]::Min(255, $Alpha))
if ($EFF -eq 'opaque') { $a = 255 }
if ($EFF -eq 'full' -or $EFF -eq 'translucent') { $a = 0 }
$rgb = Convert-HexToRgb $Tint
$r = $rgb[0]; $g = $rgb[1]; $b = $rgb[2]
# GradientColor 是 ABGR。full / opaque 用 0 alpha 的透明渐变，其余按强度给 alpha。
$gradAlpha = if ($EFF -eq 'full' -or $EFF -eq 'opaque') { 0 } else { $a }
$color = ($gradAlpha -shl 24) -bor ($b -shl 16) -bor ($g -shl 8) -bor $r

function Write-Reg {
  param([string]$Path, [string]$Name, [int]$Value, [string]$Type = 'DWord')
  if (-not (Test-Path $Path)) { New-Item -Path $Path -Force | Out-Null }
  New-ItemProperty -Path $Path -Name $Name -PropertyType $Type -Value $Value -Force | Out-Null
}

# 第一次改之前把系统原本的强调色存一份，「不透明 / 还原」时原样写回。
# 注意：PowerShell 变量名大小写不敏感，局部变量不能叫 $bak（会覆盖 $BAKPATH）。
function Save-Original {
  try {
    if (-not (Test-Path $BAKPATH)) { New-Item -Path $BAKPATH -Force | Out-Null }
    $saved = Get-ItemProperty -Path $BAKPATH -Name 'TaskbarColorizationColor' -ErrorAction SilentlyContinue
    if (-not $saved) {
      $v = (Get-ItemProperty -Path $PER -Name 'ColorizationColor' -ErrorAction SilentlyContinue).ColorizationColor
      if ($null -eq $v) { $v = 0 }
      New-ItemProperty -Path $BAKPATH -Name 'TaskbarColorizationColor' -PropertyType DWord -Value ([int64]$v) -Force | Out-Null
      $v2 = (Get-ItemProperty -Path $PER -Name 'ColorizationAfterglow' -ErrorAction SilentlyContinue).ColorizationAfterglow
      if ($null -eq $v2) { $v2 = 0 }
      New-ItemProperty -Path $BAKPATH -Name 'TaskbarColorizationAfterglow' -PropertyType DWord -Value ([int64]$v2) -Force | Out-Null
    }
  } catch { }
}

function Restore-Original {
  try {
    $saved = Get-ItemProperty -Path $BAKPATH -ErrorAction SilentlyContinue
    if (-not $saved) { return }
    if ($null -ne $saved.TaskbarColorizationColor) {
      Write-Reg $PER 'ColorizationColor' ([int]$saved.TaskbarColorizationColor)
    }
    if ($null -ne $saved.TaskbarColorizationAfterglow) {
      Write-Reg $PER 'ColorizationAfterglow' ([int]$saved.TaskbarColorizationAfterglow)
    }
  } catch { }
}

# 任务栏透明真正由这一个键决定（实测）：
#   EnableTransparency —— 1 = 系统透明效果开启，任务栏透出壁纸；0 = 任务栏实心
# 其余强调色相关键（ColorizationPrevalence / ColorizationColor / DWM\AccentColor）
# 在 Win11 24H2+ 任务栏上实测无效，因此本脚本一律不写 —— 那是「系统强调色」，
# 由应用里独立的强调色功能负责，任务栏不该越权改用户的系统配色。
function Sync-Registry([bool]$Reset) {
  if ($Reset) {
    Restore-Original
    Write-Reg $PER 'EnableTransparency' 1
    Write-Reg $ADV 'TaskbarAl' 1
    return
  }
  Save-Original
  if ($EFF -eq 'opaque') {
    Restore-Original
    Write-Reg $PER 'EnableTransparency' 0
    Write-Reg $ADV 'TaskbarAl' 1
    return
  }
  # 其余档位都打开系统透明效果，否则任务栏根本不会透出壁纸
  Write-Reg $PER 'EnableTransparency' 1
  Write-Reg $ADV 'TaskbarAl' 1
}

# 写完必须读回校验：注册表被系统策略 / 安全软件拦下时不能假装成功
function Read-Back {
  $et = -1
  try { $et = [int](Get-ItemProperty -Path $PER -Name 'EnableTransparency' -ErrorAction Stop).EnableTransparency } catch { }
  return @{ et = $et }
}

function Invoke-Apply([bool]$Broadcast = $true) {
  # $Reset 只在 -Action reset 时为真；opaque 走 Sync-Registry 自己的分支
  Sync-Registry $false
  $applied = [IDTaskbar]::Apply($state, $flags, $color, [bool]$PrimaryOnly)
  # ★ v1.0.12 核心修复：写完立刻广播，让 shell 原地重读 Personalize。
  #   没有这一步，任务栏要等 explorer 重启才变 —— 这就是「点了没反应」的根因。
  $bc = $false
  if ($Broadcast) {
    $bc = [IDTaskbar]::Broadcast('ImmersiveColorSet')
    Start-Sleep -Milliseconds 260
    # 补一次：shell 有时会吞掉第一发
    $bc2 = [IDTaskbar]::Broadcast('ImmersiveColorSet')
    $bc = ($bc -or $bc2)
  }
  $rb = Read-Back
  return @{
    applied   = $applied
    broadcast = $bc
    et        = $rb.et
  }
}

if ($Action -eq 'edgewatch') {
  # 自己实现的自动隐藏：平时藏起任务栏，鼠标碰底边浮现
  # 轮询 GetCursorPos（本机低级鼠标钩子不触发），120ms 一次，CPU 占用可忽略
  $h = [IDTaskbar]::ScreenHeight()
  $shown = $true
  [Console]::WriteLine('{"ev":"ready"}')
  [Console]::Out.Flush()
  while ($true) {
    try {
      $y = [IDTaskbar]::CursorY()
      if ($y -ge 0) {
        if ($y -ge ($h - 10) -and -not $shown) {
          [IDTaskbar]::SetVisible($true) | Out-Null
          $shown = $true
        } elseif ($y -le ($h - 90) -and $shown) {
          [IDTaskbar]::SetVisible($false) | Out-Null
          $shown = $false
        }
      }
    } catch { }
    Start-Sleep -Milliseconds 120
  }
}

if ($Action -eq 'autohide') {
  # 系统自带的自动隐藏开关（Win10 / 早期 Win11 有效；24H2 实测无效）
  $r = [IDTaskbar]::SetAutoHide([bool]$On)
  [pscustomobject]@{ ok = $r; autohide = [bool]$On; mode = 'shell' } | ConvertTo-Json -Compress
  exit 0
}

if ($Action -eq 'eschook') {
  [IDEscHook]::Run()
  exit 0
}

if ($Action -eq 'hide' -or $Action -eq 'show') {
  $n = [IDTaskbar]::SetVisible($Action -eq 'show')
  [pscustomobject]@{ ok = $true; action = $Action; hidden = ($Action -eq 'hide'); count = $n } |
    ConvertTo-Json -Compress
  exit 0
}

if ($Action -eq 'stop') {
  '{"ok":true,"stopped":true}'
  exit 0
}

if ($Action -eq 'reset') {
  Sync-Registry $true
  $n = [IDTaskbar]::Apply(0, 0, 0, [bool]$PrimaryOnly)
  [IDTaskbar]::Broadcast('ImmersiveColorSet')
  Start-Sleep -Milliseconds 260
  [IDTaskbar]::Broadcast('ImmersiveColorSet')
  $rb = Read-Back
  [pscustomobject]@{
    ok = $true; reset = $true; applied = $n; style = 'reset'
    et = $rb.et; broadcast = $true
  } | ConvertTo-Json -Compress
  exit 0
}

if ($Action -eq 'watch') {
  # Explorer 重启 / 系统主题变化会把合成属性重置掉，定时补写回去。
  # 单次异常只记一行，不能让整个 watch 进程退出（否则材质再也回不来）。
  $delay = [Math]::Max(1000, [Math]::Min(30000, $Interval))
  $lastBars = -1
  $first = $true
  $tick = 0
  while ($true) {
    try {
      # 常驻循环不需要每 4 秒都广播：首次 + 之后每 5 轮补一次即可
      $doBc = ($first -or ($tick % 5 -eq 0))
      $r = Invoke-Apply $doBc
      $applied = $r.applied
      if ($first) {
        # 首次 apply 后任务栏可能还停在旧状态，隔一拍再补一次
        Start-Sleep -Milliseconds 350
        $applied = (Invoke-Apply $true).applied
        $first = $false
      }
      $bars = [IDTaskbar]::Targets([bool]$PrimaryOnly).Count
      if ($bars -ne $lastBars) {
        $lastBars = $bars
        [pscustomobject]@{ ev = 'apply'; applied = $applied; bars = $bars; ok = ($applied -gt 0); style = $EFF } | ConvertTo-Json -Compress
      }
      $tick++
    } catch {
      [pscustomobject]@{ ev = 'error'; error = $_.Exception.Message } | ConvertTo-Json -Compress
    }
    Start-Sleep -Milliseconds $delay
  }
} else {
  $r = Invoke-Apply
  Start-Sleep -Milliseconds 350
  $r2 = Invoke-Apply
  $bars = [IDTaskbar]::Targets([bool]$PrimaryOnly).Count
  [pscustomobject]@{
    ok        = ($r2.applied -gt 0)
    applied   = $r2.applied
    bars      = $bars
    style     = $EFF
    requested = $Style
    alpha     = $a
    tint      = $Tint
    et        = $r2.et
    broadcast = $r2.broadcast
    verified  = ($r2.et -ge 0 -and ($r2.et -eq $(if ($EFF -eq 'opaque') { 0 } else { 1 })))
    primary   = ([IDTaskbar]::Primary()).ToInt64()
  } | ConvertTo-Json -Compress
}
