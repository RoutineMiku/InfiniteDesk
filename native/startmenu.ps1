# ============================================================
# InfiniteDesk - start menu appearance bridge
# 美化「系统开始菜单」本身：不改呼出方式、不替换组件、不注入进程。
#
#   powershell -NoProfile -ExecutionPolicy Bypass -File startmenu.ps1 `
#       -Action apply -Style acrylic -Alpha 180 -Tint "#1B1636" -Corner large
#
# 手段只有两条，全部作用于 StartMenuExperienceHost 自己的窗口句柄：
#   1. SetWindowCompositionAttribute + ACCENT_POLICY  → 背景材质 / 模糊 / 色调
#   2. DwmSetWindowAttribute                          → 圆角 / 边框色 / 明暗 / 背板
#
# Action:
#   apply  立即对当前已打开的开始菜单应用一次
#   watch  常驻，监听开始菜单开关，每次出现时自动应用（推荐）
#   list   列出识别到的开始菜单窗口，便于排错
#   reset  恢复系统默认（清掉材质与 DWM 覆盖）
#   winkey 模拟一次 Win 键，用来打开/关闭系统开始菜单
#
# Style: system | acrylic | blur | clear | opaque | mica
#   system  只做圆角/边框，背景交还系统
#   mica    用 DWM 背板（Mica），最接近原生
# Alpha 0-255，Tint #RRGGBB，Corner default|small|large|none
# 输出：单行 JSON
# ============================================================
param(
  [ValidateSet('apply', 'watch', 'list', 'procs', 'scan', 'scanall', 'reset', 'winkey')][string]$Action = 'apply',
  [ValidateSet('system', 'acrylic', 'blur', 'clear', 'opaque', 'mica')][string]$Style = 'acrylic',
  [int]$Alpha = 180,
  [string]$Tint = '#1B1636',
  [ValidateSet('default', 'small', 'large', 'none')][string]$Corner = 'large',
  [string]$Border = 'auto',
  [ValidateSet('auto', 'light', 'dark')][string]$Theme = 'auto',
  [int]$Interval = 140
)

$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8

Add-Type -TypeDefinition @"
using System;
using System.Collections.Generic;
using System.Runtime.InteropServices;
using System.Text;

public static class IDStart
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

    [StructLayout(LayoutKind.Sequential)]
    public struct RECT { public int Left; public int Top; public int Right; public int Bottom; }

    [StructLayout(LayoutKind.Sequential)]
    public struct PT { public int X; public int Y; }

    [DllImport("user32.dll")]
    private static extern IntPtr WindowFromPoint(PT p);

    [DllImport("user32.dll")]
    private static extern IntPtr GetAncestor(IntPtr h, uint flags);

    [DllImport("user32.dll")]
    private static extern IntPtr GetForegroundWindow();

    public static string Chain(int x, int y)
    {
        PT p; p.X = x; p.Y = y;
        IntPtr w = WindowFromPoint(p);
        IntPtr f = GetForegroundWindow();
        StringBuilder sb = new StringBuilder(512);
        sb.Append("fg=" + Describe2(f));
        sb.Append(";wfp=" + Describe2(w));
        IntPtr a = GetAncestor(w, 2);
        sb.Append(";anc=" + Describe2(a));
        return sb.ToString();
    }

    private static string Describe2(IntPtr h)
    {
        if (h == IntPtr.Zero) return "null";
        int pid = 0;
        GetWindowThreadProcessId(h, out pid);
        RECT r; GetWindowRect(h, out r);
        StringBuilder sb = new StringBuilder(256);
        GetClassName(h, sb, 256);
        return pid + "/" + sb.ToString() + "/" + h.ToInt64() + "/" +
          (r.Right - r.Left) + "x" + (r.Bottom - r.Top);
    }

    private delegate bool EnumProc(IntPtr hWnd, IntPtr lParam);

    [DllImport("user32.dll")]
    private static extern bool EnumWindows(EnumProc cb, IntPtr lParam);

    [DllImport("user32.dll")]
    private static extern bool EnumChildWindows(IntPtr parent, EnumProc cb, IntPtr lParam);

    [DllImport("user32.dll", CharSet = CharSet.Unicode)]
    private static extern int GetClassName(IntPtr hWnd, StringBuilder sb, int max);

    [DllImport("user32.dll")]
    private static extern int GetWindowThreadProcessId(IntPtr hWnd, out int pid);

    [DllImport("user32.dll")]
    private static extern bool IsWindowVisible(IntPtr hWnd);

    [DllImport("user32.dll")]
    private static extern bool IsIconic(IntPtr hWnd);

    [DllImport("user32.dll")]
    private static extern bool GetWindowRect(IntPtr hWnd, out RECT r);

    [DllImport("user32.dll")]
    private static extern int SetWindowCompositionAttribute(IntPtr hWnd, ref WCADATA data);

    [DllImport("dwmapi.dll")]
    private static extern int DwmSetWindowAttribute(IntPtr hWnd, int attr, ref int val, int size);

    [DllImport("user32.dll")]
    private static extern void keybd_event(byte vk, byte scan, int flags, int extra);

    [DllImport("user32.dll", SetLastError = true)]
    private static extern uint SendInput(uint n, INPUT[] inputs, int size);

    [StructLayout(LayoutKind.Sequential)]
    private struct KEYBDINPUT
    {
        public ushort wVk;
        public ushort wScan;
        public uint dwFlags;
        public uint time;
        public IntPtr dwExtraInfo;
    }

    [StructLayout(LayoutKind.Explicit)]
    private struct INPUTUNION
    {
        [FieldOffset(0)] public KEYBDINPUT ki;
    }

    [StructLayout(LayoutKind.Sequential)]
    private struct INPUT
    {
        public uint type;
        public INPUTUNION u;
    }

    [DllImport("user32.dll")]
    private static extern int GetSystemMetrics(int index);

    /* Win11 22H2+ / build 26300：开始菜单的 Windows.UI.Core.CoreWindow
       不是顶层窗口，EnumWindows 枚举不到它（实测 scanall 26 个窗口里没有），
       只有 WindowFromPoint 取点能拿到（hwnd 65926 / StartMenuExperienceHost）。
       所以这里额外按「菜单可能出现的位置」取点，两条路一起找。 */
    public static IntPtr[] ProbeAt(int[] xs, int y)
    {
        List<IntPtr> list = new List<IntPtr>();
        for (int i = 0; i < xs.Length; i++)
        {
            PT p; p.X = xs[i]; p.Y = y;
            IntPtr h = WindowFromPoint(p);
            if (h == IntPtr.Zero) continue;
            IntPtr root = GetAncestor(h, 2);
            if (root != IntPtr.Zero && !list.Contains(root)) list.Add(root);
            if (!list.Contains(h)) list.Add(h);
        }
        return list.ToArray();
    }

    public static int[] ScreenXs()
    {
        int w = GetSystemMetrics(0);   // SM_CXSCREEN
        if (w <= 0) w = 1920;
        return new int[] { w / 2, 60, w - 60, w / 4, (w * 3) / 4 };
    }

    public static int ScreenY()
    {
        int h = GetSystemMetrics(1);   // SM_CYSCREEN
        if (h <= 0) h = 1080;
        int y = h - 110;               // 任务栏正上方一行
        if (y < 50) y = h / 2;
        return y;
    }

    /* Windows.UI.Core.CoreWindow 是通用 UWP 窗口类名，输入法、照片、设置都在用，
       所以必须「宿主进程 + 类名 + 尺寸」三条同时成立，避免误伤别的窗口。 */
    private static readonly string[] CLASSES = new string[] {
        "Windows.UI.Core.CoreWindow",
        "XamlExplorerHostIslandWindow",
        "Microsoft.UI.Content.DesktopChildSiteBridge",
        "Windows.UI.Input.InputSite.WindowClass"
    };

    private static bool Big(IntPtr h, out int w, out int hh)
    {
        RECT r;
        GetWindowRect(h, out r);
        w = r.Right - r.Left;
        hh = r.Bottom - r.Top;
        return w >= 260 && hh >= 260;
    }

    [DllImport("dwmapi.dll")]
    private static extern int DwmGetWindowAttribute(IntPtr hWnd, int attr, out int val, int size);

    public static int Cloaked(IntPtr h)
    {
        int v = 0;
        DwmGetWindowAttribute(h, 14, out v, 4);
        return v;
    }

    /* 新版 Windows 里开始菜单不是顶层 CoreWindow，而是
       ApplicationFrameWindow 里的「子 CoreWindow」，所以除了直接
       匹配顶层窗口，还要扫一遍子窗口——命中宿主进程的就收进来。
       26300 上它连子窗口都不是（EnumWindows 完全枚举不到），
       只能靠 ProbeAt 在菜单位置取点。 */
    public static IntPtr[] Find(int[] pids)
    {
        List<IntPtr> list = new List<IntPtr>();
        if (pids == null || pids.Length == 0) return list.ToArray();
        int w, hh;
        EnumWindows(delegate(IntPtr h, IntPtr l)
        {
            if (!IsWindowVisible(h)) return true;
            if (!Big(h, out w, out hh)) return true;

            int pid = 0;
            GetWindowThreadProcessId(h, out pid);
            if (Array.IndexOf(pids, pid) >= 0)
            {
                StringBuilder sb = new StringBuilder(256);
                GetClassName(h, sb, 256);
                string cls = sb.ToString();
                foreach (string c in CLASSES)
                {
                    if (cls == c) { list.Add(h); break; }
                }
            }

            /* ApplicationFrameWindow 等宿主框架：找里面的 CoreWindow 子窗口 */
            bool foundChild = false;
            EnumChildWindows(h, delegate(IntPtr c, IntPtr l2)
            {
                int cpid = 0;
                GetWindowThreadProcessId(c, out cpid);
                if (Array.IndexOf(pids, cpid) < 0) return true;
                StringBuilder sb2 = new StringBuilder(256);
                GetClassName(c, sb2, 256);
                if (sb2.ToString() == "Windows.UI.Core.CoreWindow" && !foundChild)
                {
                    list.Add(c);
                    foundChild = true;
                }
                return true;
            }, IntPtr.Zero);
            return true;
        }, IntPtr.Zero);

        /* 兜底：按开始菜单可能出现的位置取点（Win11 22H2+ / 26300 实测唯一有效的办法） */
        IntPtr[] probed = ProbeAt(ScreenXs(), ScreenY());
        foreach (IntPtr h in probed)
        {
            if (list.Contains(h)) continue;
            int w2, h2;
            if (!Big(h, out w2, out h2)) continue;
            int pid = 0;
            GetWindowThreadProcessId(h, out pid);
            if (Array.IndexOf(pids, pid) < 0) continue;
            StringBuilder sb = new StringBuilder(256);
            GetClassName(h, sb, 256);
            string cls = sb.ToString();
            foreach (string c in CLASSES)
            {
                if (cls == c) { list.Add(h); break; }
            }
        }
        return list.ToArray();
    }

    public static string[] Dump()
    {
        List<string> list = new List<string>();
        int w, hh;
        EnumWindows(delegate(IntPtr h, IntPtr l)
        {
            if (!IsWindowVisible(h)) return true;
            if (!Big(h, out w, out hh)) return true;
            int pid = 0;
            GetWindowThreadProcessId(h, out pid);
            StringBuilder sb = new StringBuilder(256);
            GetClassName(h, sb, 256);
            list.Add(pid + "|" + w + "x" + hh + "|" + sb.ToString());
            return true;
        }, IntPtr.Zero);
        return list.ToArray();
    }

    public static string[] ScanAll()
    {
        List<string> list = new List<string>();
        EnumWindows(delegate(IntPtr h, IntPtr l)
        {
            RECT r; GetWindowRect(h, out r);
            int w = r.Right - r.Left, hh = r.Bottom - r.Top;
            int pid = 0;
            GetWindowThreadProcessId(h, out pid);
            StringBuilder sb = new StringBuilder(256);
            GetClassName(h, sb, 256);
            string cls = sb.ToString();
            if (cls.Length == 0) return true;
            if (w < 300 || hh < 200) return true;
            list.Add(pid + "|" + h.ToInt64() + "|" + cls + "|" + w + "x" + hh +
              "|" + r.Left + "," + r.Top + "|" + (IsWindowVisible(h) ? "v" : "h") +
              "|cl" + Cloaked(h));
            return true;
        }, IntPtr.Zero);
        return list.ToArray();
    }

    public static string[] Scan(int minSide)
    {
        List<string> list = new List<string>();
        EnumWindows(delegate(IntPtr h, IntPtr l)
        {
            if (!IsWindowVisible(h)) return true;
            RECT r; GetWindowRect(h, out r);
            int w = r.Right - r.Left, hh = r.Bottom - r.Top;
            if (w < minSide || hh < minSide) return true;
            int pid = 0;
            GetWindowThreadProcessId(h, out pid);
            StringBuilder sb = new StringBuilder(256);
            GetClassName(h, sb, 256);
            list.Add(pid + "|" + h.ToInt64() + "|" + sb.ToString() + "|" + w + "x" + hh +
              "|" + r.Left + "," + r.Top);
            return true;
        }, IntPtr.Zero);
        return list.ToArray();
    }

    public static string[] DumpAll(int[] pids)
    {
        List<string> list = new List<string>();
        EnumWindows(delegate(IntPtr h, IntPtr l)
        {
            int pid = 0;
            GetWindowThreadProcessId(h, out pid);
            if (Array.IndexOf(pids, pid) < 0) return true;
            StringBuilder sb = new StringBuilder(256);
            GetClassName(h, sb, 256);
            RECT r; GetWindowRect(h, out r);
            list.Add(pid + "|" + h.ToInt64() + "|" + sb.ToString() + "|" +
              (r.Right - r.Left) + "x" + (r.Bottom - r.Top) + "|" +
              (IsWindowVisible(h) ? "vis" : "hid") + "|" + IsIconic(h));
            return true;
        }, IntPtr.Zero);
        return list.ToArray();
    }

    public static string Info(IntPtr h)
    {
        StringBuilder sb = new StringBuilder(256);
        GetClassName(h, sb, 256);
        RECT r;
        GetWindowRect(h, out r);
        return sb.ToString() + "|" + (r.Right - r.Left) + "x" + (r.Bottom - r.Top) + "|" + h.ToInt64();
    }

    public static int Accent(IntPtr h, int state, int flags, int color)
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
            return SetWindowCompositionAttribute(h, ref data);
        }
        finally
        {
            Marshal.FreeHGlobal(data.Data);
        }
    }

    public static int Dwm(IntPtr h, int attr, int value)
    {
        int v = value;
        return DwmSetWindowAttribute(h, attr, ref v, 4);
    }

    public static void WinKey()
    {
        /* keybd_event(0x5B) 在 Win11 上经常打不开开始菜单，
           必须用 SendInput 并带上 KEYEVENTF_EXTENDEDKEY。 */
        INPUT[] inp = new INPUT[2];
        inp[0].type = 1; inp[0].u.ki.wVk = 0x5B; inp[0].u.ki.dwFlags = 0x0001;
        inp[1].type = 1; inp[1].u.ki.wVk = 0x5B; inp[1].u.ki.dwFlags = 0x0001 | 0x0002;
        SendInput(2, inp, Marshal.SizeOf(typeof(INPUT)));
    }
}
"@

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

function Get-MenuWindows {
  $procs = @(Get-Process -Name 'StartMenuExperienceHost', 'ShellHost' -ErrorAction SilentlyContinue)
  $pids = @()
  if ($procs.Count) { $pids = @($procs | ForEach-Object { $_.Id }) }
  return @([IDStart]::Find($pids))
}

function Get-AccentState([string]$s) {
  switch ($s) {
    'opaque'  { return 0 }
    # v1.0.16：'clear'（全透明）以前错映射到 2(TRANSPARENTGRADIENT) ——
    # 那只画一层带 alpha 的纯色，不模糊底层，看起来就是「纯色背景」。
    # 要透出下层应用界面必须走 4(ACRYLICBLURBEHIND) 或 3(BLURBEHIND)。
    'clear'   { return 4 }
    'blur'    { return 3 }
    'acrylic' { return 4 }
    default   { return -1 }   # system / mica：不动 ACCENT
  }
}

function Apply-To($handles, [switch]$Reset) {
  $state = if ($Reset) { 0 } else { Get-AccentState $Style }
  $flags = if ($state -eq 3 -or $state -eq 4) { 2 } else { 0 }
  $a = [Math]::Max(0, [Math]::Min(255, $Alpha))
  if ($Reset -or $Style -eq 'opaque') { $a = 0 }
  # 「全透明」档：滑条 62% 对应约 19% 的不透明度（与设置页预览 0.05+pct*0.22 一致），
  # 亚克力负责背景模糊，底层应用画面透出来而不是被纯色盖住。
  if (-not $Reset -and $Style -eq 'clear') {
    $pct = $a / 255.0
    $a = [int][Math]::Round((0.05 + $pct * 0.22) * 255)
    if ($a -lt 8) { $a = 8 }
  }
  $rgb = Convert-HexToRgb $Tint
  $color = ($a -shl 24) -bor ($rgb[2] -shl 16) -bor ($rgb[1] -shl 8) -bor $rgb[0]   # ABGR

  # DWMWCP_WINDOW_CORNER_PREFERENCE:
  #   0=DEFAULT(跟随系统) 1=DONOTROUND(直角) 2=ROUND(标准 8px) 3=ROUNDSMALL(小 4px)
  # 以前 small→2、large→3，语义正好拧了（选「大圆角」反而更小）。
  $cornerMap = @{ 'default' = 0; 'none' = 1; 'large' = 2; 'small' = 3 }
  $cornerVal = if ($Reset) { 0 } else { $cornerMap[$Corner] }

  # 边框：只有用户明确选了颜色或「无边框」才动它。
  # 以前 Border='auto' 也照样写 DWMWA_COLOR_NONE，watch 每 140ms 写一次 ——
  # 结果开始菜单自己的描边被持续抹掉，看起来就像「背景没了」。
  $borderVal = 0xFFFFFFFE   # DWMWA_COLOR_NONE
  $applyBorder = $false
  if (-not $Reset -and $Border -ne 'auto') {
    $applyBorder = $true
    if ($Border -ne 'none') {
      $bc = Convert-HexToRgb $Border
      $borderVal = ($bc[0] -shl 16) -bor ($bc[1] -shl 8) -bor $bc[2]
    }
  }

  $darkVal = if ($Reset -or $Theme -eq 'auto') { -1 } elseif ($Theme -eq 'dark') { 1 } else { 0 }
  # 背板：0=自动 1=无 2=Mica 3=亚克力 4=Tabbed
  # 以前 'blur' 映射到 4(Tabbed) —— 那是搜索浮窗的材质，不是模糊。
  $backdrop = if ($Reset) { 0 } elseif ($Style -eq 'mica') { 2 } elseif ($Style -eq 'acrylic') { 3 } elseif ($Style -eq 'blur') { 3 } elseif ($Style -eq 'clear') { 1 } elseif ($Style -eq 'opaque') { 2 } else { 0 }

  # 「跟随系统」+ 圆角默认 + 边框自动 + 明暗自动 → 什么都不做，
  # 把开始菜单完整地留给 Windows 自己画（以前连这一档都在改它的圆角和边框）。
  $noop = (-not $Reset) -and $Style -eq 'system' -and $Corner -eq 'default' -and $Border -eq 'auto' -and $Theme -eq 'auto'
  if ($noop) { return @{ accent = 0; dwm = 0; state = $state; backdrop = 0; noop = $true } }

  $accentOk = 0
  $dwmOk = 0
  foreach ($h in $handles) {
    if ($state -ge 0) { if ([IDStart]::Accent($h, $state, $flags, $color) -ne 0) { $accentOk++ } }
    # 圆角：Corner='default' 时不写，保留系统自己画的圆角
    if (-not $Reset -and $Corner -ne 'default') { [void][IDStart]::Dwm($h, 33, $cornerVal); $dwmOk++ }
    if ($applyBorder) { [void][IDStart]::Dwm($h, 34, $borderVal); $dwmOk++ }
    if ($darkVal -ge 0) { [void][IDStart]::Dwm($h, 20, $darkVal) }
    if ($backdrop -gt 0) { [void][IDStart]::Dwm($h, 38, $backdrop) }
  }
  return @{ accent = $accentOk; dwm = $dwmOk; state = $state; backdrop = $backdrop; noop = $false }
}

function Out-Line($obj) {
  [Console]::Out.WriteLine(($obj | ConvertTo-Json -Compress))
  [Console]::Out.Flush()
}

switch ($Action) {
  'winkey' {
    [IDStart]::WinKey()
    Out-Line @{ ok = $true; action = 'winkey' }
    break
  }

  'list' {
    $hs = Get-MenuWindows
    $items = @()
    foreach ($h in $hs) { $items += [IDStart]::Info($h) }
    $dump = @([IDStart]::Dump())
    if ($dump.Count -gt 14) { $dump = $dump[0..13] }
    Out-Line @{ ok = $true; count = $hs.Count; windows = $items; candidates = $dump }
    break
  }

  'procs' {
    $procs = @(Get-Process -Name 'StartMenuExperienceHost', 'ShellHost' -ErrorAction SilentlyContinue)
    $pids = @($procs | ForEach-Object { $_.Id })
    Out-Line @{ ok = $true; pids = $pids; windows = @([IDStart]::DumpAll($pids)) }
    break
  }

  'scan' {
    $min = 200
    $rows = @([IDStart]::Scan($min))
    $named = foreach ($r in $rows) {
      $parts = $r.Split('|')
      $pname = ''
      try { $pname = (Get-Process -Id $parts[0] -ErrorAction SilentlyContinue).ProcessName } catch { }
      "$r|$pname"
    }
    Out-Line @{ ok = $true; count = $rows.Count; windows = @($named) }
    break
  }

  'scanall' {
    $rows = @([IDStart]::ScanAll())
    $named = foreach ($r in $rows) {
      $parts = $r.Split('|')
      $pname = ''
      try { $pname = (Get-Process -Id $parts[0] -ErrorAction SilentlyContinue).ProcessName } catch { }
      "$r|$pname"
    }
    Out-Line @{ ok = $true; count = $rows.Count; windows = @($named) }
    break
  }

  'reset' {
    $hs = Get-MenuWindows
    $r = Apply-To $hs -Reset
    Out-Line @{ ok = $true; action = 'reset'; windows = $hs.Count; accent = $r.accent; dwm = $r.dwm }
    break
  }

  'apply' {
    $hs = Get-MenuWindows
    $r = Apply-To $hs
    Out-Line @{
      ok = $true; action = 'apply'; windows = $hs.Count; accent = $r.accent; dwm = $r.dwm
      style = $Style; alpha = $Alpha; tint = $Tint; corner = $Corner; backdrop = $r.backdrop
    }
    break
  }

  'watch' {
    Out-Line @{ ok = $true; action = 'watch'; pid = $PID; interval = $Interval }
    $last = $false
    $lastCount = 0
    while ($true) {
      $open = $false
      try {
        $hs = Get-MenuWindows
        $open = $hs.Count -gt 0
        # 菜单开着的时候每次都补写一次：刚弹出来那一帧 XAML 已经画完了，
        # 只在「打开瞬间」写一次经常看不见效果。
        if ($open) {
          $r = Apply-To $hs
          if (-not $last -or $hs.Count -ne $lastCount) {
            Out-Line @{ ok = $true; event = 'show'; windows = $hs.Count; accent = $r.accent; dwm = $r.dwm }
          }
          $lastCount = $hs.Count
        } elseif ($last) {
          Out-Line @{ ok = $true; event = 'hide' }
          $lastCount = 0
        }
        $last = $open
      } catch {
        Out-Line @{ ok = $false; error = $_.Exception.Message }
      }
      # 菜单关着的时候放慢轮询，常驻也几乎不吃 CPU
      if ($open) { Start-Sleep -Milliseconds $Interval } else { Start-Sleep -Milliseconds 320 }
    }
    break
  }
}
