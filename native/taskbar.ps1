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
  [ValidateSet('apply', 'watch', 'stop', 'hide', 'show', 'reset', 'autohide', 'eschook', 'edgewatch', 'clear', 'clearrun', 'clearstop', 'widgetrect')][string]$Action = 'apply',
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

    [DllImport("user32.dll")]
    public static extern bool IsWindowVisible(IntPtr hWnd);

    [DllImport("user32.dll")]
    public static extern bool GetWindowRect(IntPtr hWnd, out RECT r);

    [DllImport("user32.dll")]
    private static extern bool EnumChildWindows(IntPtr parent, EnumProc cb, IntPtr lParam);

    [DllImport("user32.dll")]
    public static extern int SetWindowRgn(IntPtr hWnd, IntPtr hRgn, bool bRedraw);

    [DllImport("gdi32.dll")]
    public static extern IntPtr CreateRectRgn(int l, int t, int r, int b);

    [DllImport("gdi32.dll")]
    public static extern int CombineRgn(IntPtr dst, IntPtr src1, IntPtr src2, int mode);

    [DllImport("gdi32.dll")]
    public static extern bool DeleteObject(IntPtr o);

    /* 任务栏那条 XAML 内容桥：材质（亚克力 / Mica）就是它画的，
       把它按区域裁掉，裁掉的部分就直接露出壁纸。 */
    public static IntPtr BridgeOf(IntPtr tray) {
        IntPtr found = IntPtr.Zero;
        EnumChildWindows(tray, delegate(IntPtr h, IntPtr l) {
            StringBuilder sb = new StringBuilder(128);
            GetClassName(h, sb, 128);
            if (sb.ToString() == "Windows.UI.Composition.DesktopWindowContentBridge") { found = h; return false; }
            return true;
        }, IntPtr.Zero);
        return found;
    }

    /* 整条保留，把 gs[i]..ge[i] 这些横向区间挖掉 */
    public static int CutGaps(IntPtr bridge, int w, int h, int[] gs, int[] ge) {
        IntPtr region = CreateRectRgn(0, 0, w, h);
        for (int i = 0; i < gs.Length; i++) {
            IntPtr hole = CreateRectRgn(gs[i], 0, ge[i], h);
            CombineRgn(region, region, hole, 4 /* RGN_DIFF */);
            DeleteObject(hole);
        }
        int rc = SetWindowRgn(bridge, region, true);
        if (rc == 0) DeleteObject(region);
        return rc;
    }

    public static void ClearRegion(IntPtr bridge) { SetWindowRgn(bridge, IntPtr.Zero, true); }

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

if ($Action -eq 'clearrun' -or $Action -eq 'clearstop' -or $Action -eq 'clear') {
  # ============================================================
  #  真·全透明：把任务栏空白处「裁掉」，壁纸 100% 透出来
  # ------------------------------------------------------------
  #  Win11 24H2 的任务栏材质由 XAML 内容桥
  #  （Windows.UI.Composition.DesktopWindowContentBridge）绘制，
  #  亚克力 / Mica 都是它画的，系统层面没有开关能让它完全透明。
  #
  #  实测有效的做法：SetWindowRgn 给内容桥设窗口区域，
  #  把「没有按钮的横向区间」整段挖掉 —— 挖掉的地方不再绘制，
  #  屏幕直接露出壁纸（实测任务栏区域平均亮度从 225 掉到 89，
  #  与隐藏任务栏后的纯壁纸完全一致），按钮照常显示、照常可点。
  #
  #  挖哪里由 UI Automation 决定：枚举任务栏上每个真实控件的矩形，
  #  取并集，剩下没被任何控件覆盖的横向区间就是「空白」。
  # ============================================================
  Add-Type -AssemblyName UIAutomationClient
  Add-Type -AssemblyName UIAutomationTypes
  $UIA = [System.Windows.Automation.AutomationElement]
  $TS = [System.Windows.Automation.TreeScope]
  $COND = [System.Windows.Automation.Condition]::TrueCondition
  $GAP_MIN = 12       # 小于这个宽度的缝不值得裁（会切到按钮边缘）
  $MERGE_PAD = 6      # 相邻区间合并时的容差

  function Get-Gaps($tray, [ref]$outW, [ref]$outH) {
    $rc = New-Object IDTaskbar+RECT
    [void][IDTaskbar]::GetWindowRect($tray, [ref]$rc)
    $w = $rc.Right - $rc.Left
    $h = $rc.Bottom - $rc.Top
    $outW.Value = $w
    $outH.Value = $h
    if ($w -le 0 -or $h -le 0) { return @() }
    $el = $UIA::FromHandle($tray)
    if (-not $el) { return @() }
    $all = $el.FindAll($TS::Descendants, $COND)
    $iv = New-Object System.Collections.ArrayList
    foreach ($e in $all) {
      try { $r = $e.Current.BoundingRectangle } catch { continue }
      if ($r.Width -le 1 -or $r.Height -le 1) { continue }
      if ($r.Width -ge ($w - 8)) { continue }              # 整条宽的容器（任务栏框架本身）
      $cls = ''
      try { $cls = [string]$e.Current.ClassName } catch { }
      if ($cls -eq 'Windows.UI.Input.InputSite.WindowClass' -or $cls -eq 'Taskbar.TaskbarFrameAutomationPeer') { continue }
      $x1 = [int]($r.X - $rc.Left)
      $x2 = [int]($r.X + $r.Width - $rc.Left)
      if ($x2 -le 0 -or $x1 -ge $w) { continue }
      [void]$iv.Add(@([Math]::Max(0, $x1), [Math]::Min($w, $x2)))
    }
    if ($iv.Count -eq 0) { return @() }
    $sorted = $iv | Sort-Object { $_[0] }
    $merged = New-Object System.Collections.ArrayList
    $cur = $sorted[0]
    foreach ($p in $sorted[1..($sorted.Count - 1)]) {
      if ($p[0] -le ($cur[1] + $MERGE_PAD)) {
        if ($p[1] -gt $cur[1]) { $cur = @($cur[0], $p[1]) }
      } else {
        [void]$merged.Add($cur)
        $cur = $p
      }
    }
    [void]$merged.Add($cur)

    $gs = New-Object System.Collections.ArrayList
    $ge = New-Object System.Collections.ArrayList
    $pos = 0
    foreach ($m in $merged) {
      if (($m[0] - $pos) -ge $GAP_MIN) { [void]$gs.Add($pos); [void]$ge.Add($m[0]) }
      $pos = $m[1]
    }
    if (($w - $pos) -ge $GAP_MIN) { [void]$gs.Add($pos); [void]$ge.Add($w) }
    return ,@($gs.ToArray(), $ge.ToArray())
  }

  function Invoke-ClearOnce([bool]$Force = $false) {
    $changed = $false
    $total = 0
    foreach ($tray in [IDTaskbar]::Targets([bool]$PrimaryOnly)) {
      if (-not [IDTaskbar]::IsWindowVisible($tray)) { continue }
      $bridge = [IDTaskbar]::BridgeOf($tray)
      if ($bridge -eq [IntPtr]::Zero) { continue }
      $w = 0; $hh = 0
      $gaps = Get-Gaps $tray ([ref]$w) ([ref]$hh)
      if ($gaps.Count -ne 2) { continue }
      $gs = $gaps[0]; $ge = $gaps[1]
      $sig = [string]$tray + '|' + ($gs -join ',') + '|' + ($ge -join ',') + '|' + $w + 'x' + $hh
      if (-not $Force -and $sig -eq $script:lastSig) { continue }
      $script:lastSig = $sig
      if ($gs.Count -eq 0) {
        [IDTaskbar]::ClearRegion($bridge)
      } else {
        [void][IDTaskbar]::CutGaps($bridge, $w, $hh, [int[]]$gs, [int[]]$ge)
      }
      $total += $gs.Count
      $changed = $true
    }
    return [pscustomobject]@{ changed = $changed; gaps = $total }
  }

  $script:lastSig = ''
  if ($Action -eq 'clearstop') {
    foreach ($tray in [IDTaskbar]::Targets($false)) {
      $bridge = [IDTaskbar]::BridgeOf($tray)
      if ($bridge -ne [IntPtr]::Zero) { [IDTaskbar]::ClearRegion($bridge) }
    }
    '{"ok":true,"cleared":true}'
    exit 0
  }

  if ($Action -eq 'clear') {
    $r = Invoke-ClearOnce
    [pscustomobject]@{ ok = $true; changed = $r.changed; gaps = $r.gaps } | ConvertTo-Json -Compress
    exit 0
  }

  # clearrun：常驻循环，任务栏布局一变（开窗口 / 关窗口 / 改对齐）就重新裁
  [Console]::WriteLine('{"ev":"ready"}')
  [Console]::Out.Flush()
  $delay = [Math]::Max(300, [Math]::Min(5000, $Interval))
  $tick = 0
  while ($true) {
    try {
      # 每 8 拍（约 5.6s）无条件重裁一次：explorer 重绘 / 材质刷新会把窗口区域顶回去，
      # 只靠「签名变了才裁」的话透明段会隔一阵自己长回来。
      $r = Invoke-ClearOnce (($tick % 8) -eq 0)
      if ($r.changed -or ($tick % 20 -eq 0)) {
        [pscustomobject]@{ ev = 'clear'; gaps = $r.gaps } | ConvertTo-Json -Compress
        [Console]::Out.Flush()
      }
      $tick++
    } catch {
      [pscustomobject]@{ ev = 'error'; error = $_.Exception.Message } | ConvertTo-Json -Compress
      [Console]::Out.Flush()
    }
    Start-Sleep -Milliseconds $delay
  }
}

if ($Action -eq 'widgetrect') {
  # ============================================================
  #  任务栏最左侧「小组件」按钮的屏幕矩形
  # ------------------------------------------------------------
  #  磁贴的「加入小组件」宿主窗口就挂在这个按钮正上方：鼠标压到按钮上
  #  面板弹出，移开就收起（和 Windows 自己的小组件面板一个手感）。
  #  按钮位置靠 UI Automation 认名字（小组件 / Widgets / 天气）；
  #  认不出来就退到「最左侧那个控件」，但最左侧是开始按钮时不认 ——
  #  否则鼠标碰一下开始菜单就弹我们的面板。
  # ============================================================
  Add-Type -AssemblyName UIAutomationClient
  Add-Type -AssemblyName UIAutomationTypes
  $UIA = [System.Windows.Automation.AutomationElement]
  $TS = [System.Windows.Automation.TreeScope]
  $COND = [System.Windows.Automation.Condition]::TrueCondition

  $tray = [IntPtr]::Zero
  foreach ($t in [IDTaskbar]::Targets($true)) {
    if ([IDTaskbar]::IsWindowVisible($t)) { $tray = $t; break }
  }
  if ($tray -eq [IntPtr]::Zero) { '{"ok":false,"error":"no-tray"}'; exit 0 }

  $rc = New-Object IDTaskbar+RECT
  [void][IDTaskbar]::GetWindowRect($tray, [ref]$rc)
  $tw = $rc.Right - $rc.Left
  $th = $rc.Bottom - $rc.Top
  if ($tw -le 0 -or $th -le 0) { '{"ok":false,"error":"bad-tray"}'; exit 0 }

  $hit = $null; $hitName = ''
  $minX = [double]1e9; $left = $null; $leftName = ''
  try {
    $el = $UIA::FromHandle($tray)
    if ($el) {
      foreach ($e in $el.FindAll($TS::Descendants, $COND)) {
        try { $r = $e.Current.BoundingRectangle } catch { continue }
        if ($r.Width -le 1 -or $r.Height -lt 8) { continue }
        if ($r.Width -ge ($tw - 8)) { continue }
        if ($r.X -lt $rc.Left -or $r.X -ge $rc.Right) { continue }
        $nm = ''
        try { $nm = [string]$e.Current.Name } catch { }
        if (-not $hit -and $nm -match '小组件|Widgets?|天气|Weather') { $hit = $r; $hitName = $nm }
        if ($r.X -lt $minX) { $minX = $r.X; $left = $r; $leftName = $nm }
      }
    }
  } catch { }

  $found = 'name'
  $bx = 0; $bw = 0
  if ($hit) {
    $bx = [int]$hit.X; $bw = [int]$hit.Width
  } elseif ($left -and $left.Width -le 300 -and $leftName -notmatch '开始|Start|搜索|Search') {
    $found = 'leftmost'
    $bx = [int]$left.X; $bw = [int]$left.Width
  } else {
    $found = 'none'
  }

  $o = [pscustomobject]@{
    ok       = ($found -ne 'none')
    found    = $found
    name     = $hitName
    x        = $bx
    y        = [int]$rc.Top
    w        = $bw
    h        = $th
    trayL    = [int]$rc.Left
    trayT    = [int]$rc.Top
    trayR    = [int]$rc.Right
    trayB    = [int]$rc.Bottom
  }
  $o | ConvertTo-Json -Compress
  exit 0
}

if ($Action -eq 'edgewatch') {  # 自己实现的自动隐藏：平时藏起任务栏，鼠标碰底边浮现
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
