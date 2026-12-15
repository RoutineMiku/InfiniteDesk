# ============================================================
#  desktop.ps1 — 把窗口挂进 Windows 桌面层
# ------------------------------------------------------------
#  桌面（Progman 窗口）本身是一个容器，里面依次是壁纸和
#  桌面图标列表（SHELLDLL_DefView / SysListView32）。把我们的
#  透明窗口 SetParent 进 Progman，并放到同级最上层，磁贴就真正
#  画在桌面上了：
#    · 壁纸从透明区域透出来，用的是你自己的壁纸
#    · 桌面图标仍然看得见、点得到（窗口空白处走鼠标穿透）
#    · 其他程序一盖就把它挡住，不会像悬浮窗那样烦人
#  explorer 重启会重新建桌面窗口，watch 模式负责重新挂回去。
# ============================================================
param(
  [ValidateSet('pin', 'unpin', 'wallpin', 'wallparent', 'info', 'watch', 'hosts', 'findtitle')]
  [string]$Action = 'info',
  [long]$Hwnd = 0,
  [long]$AboveHwnd = 0,
  [ValidateSet('auto', 'progman', 'defview')]
  [string]$HostMode = 'auto',
  [int]$Interval = 2000,
  [string]$Title = ''
)

$ErrorActionPreference = 'Stop'
$StateFile = Join-Path $env:TEMP 'infinitedesk-desktop.json'

Add-Type -Language CSharp @'
using System;
using System.Text;
using System.Collections.Generic;
using System.Runtime.InteropServices;

public class IDDesk {
  public delegate bool EnumProc(IntPtr hWnd, IntPtr lParam);

  [DllImport("user32.dll", SetLastError = true, CharSet = CharSet.Auto)]
  public static extern IntPtr FindWindow(string cls, string name);

  [DllImport("user32.dll", SetLastError = true, CharSet = CharSet.Auto)]
  public static extern IntPtr FindWindowEx(IntPtr parent, IntPtr after, string cls, string name);

  [DllImport("user32.dll", SetLastError = true)]
  public static extern bool EnumWindows(EnumProc cb, IntPtr lParam);

  [DllImport("user32.dll", SetLastError = true)]
  public static extern bool EnumChildWindows(IntPtr parent, EnumProc cb, IntPtr lParam);

  [DllImport("user32.dll", SetLastError = true)]
  public static extern IntPtr SetParent(IntPtr child, IntPtr parent);

  [DllImport("user32.dll", SetLastError = true)]
  public static extern IntPtr GetParent(IntPtr hWnd);

  [DllImport("user32.dll", SetLastError = true)]
  public static extern IntPtr GetWindow(IntPtr hWnd, uint cmd);

  [DllImport("user32.dll", SetLastError = true)]
  public static extern IntPtr GetAncestor(IntPtr hWnd, uint flags);

  [DllImport("user32.dll")]
  public static extern int GetWindowLong(IntPtr hWnd, int idx);

  [DllImport("user32.dll")]
  public static extern int SetWindowLong(IntPtr hWnd, int idx, int val);

  [DllImport("user32.dll", SetLastError = true)]
  public static extern bool SetWindowPos(IntPtr hWnd, IntPtr after, int x, int y, int cx, int cy, uint flags);

  [DllImport("user32.dll")]
  public static extern bool GetClientRect(IntPtr hWnd, out RECT r);

  [DllImport("user32.dll")]
  public static extern bool GetWindowRect(IntPtr hWnd, out RECT r);

  [DllImport("user32.dll")]
  public static extern bool IsWindow(IntPtr h);

  [DllImport("user32.dll", CharSet = CharSet.Auto)]
  public static extern int GetClassName(IntPtr h, StringBuilder sb, int max);

  [DllImport("user32.dll", CharSet = CharSet.Auto)]
  public static extern int GetWindowText(IntPtr h, StringBuilder sb, int max);

  public static IntPtr ByTitle(string contains) {
    IntPtr found = IntPtr.Zero;
    EnumWindows(delegate(IntPtr h, IntPtr l) {
      StringBuilder sb = new StringBuilder(512);
      GetWindowText(h, sb, 512);
      if (sb.ToString().Contains(contains)) { found = h; return false; }
      return true;
    }, IntPtr.Zero);
    return found;
  }

  [DllImport("user32.dll", SetLastError = true)]
  public static extern uint GetWindowThreadProcessId(IntPtr h, out uint pid);

  [DllImport("user32.dll", SetLastError = true, CharSet = CharSet.Auto)]
  public static extern IntPtr SendMessage(IntPtr hWnd, uint msg, IntPtr wParam, IntPtr lParam);

  [DllImport("user32.dll")]
  public static extern bool ShowWindow(IntPtr h, int cmd);

  [DllImport("user32.dll", SetLastError = true)]
  public static extern bool SetLayeredWindowAttributes(IntPtr h, uint crKey, byte bAlpha, uint dwFlags);

  [DllImport("user32.dll")]
  public static extern bool IsWindowVisible(IntPtr h);

  [DllImport("dwmapi.dll")]
  public static extern int DwmSetWindowAttribute(IntPtr hwnd, int attr, ref int value, int size);

  [StructLayout(LayoutKind.Sequential)]
  public struct RECT { public int Left, Top, Right, Bottom; }

  public const int GWL_STYLE = -16;
  public const int GWL_EXSTYLE = -20;
  public const int WS_CHILD = 0x40000000;
  public const int WS_POPUP = unchecked((int)0x80000000);
  public const int WS_EX_NOACTIVATE = 0x08000000;
  public const int WS_EX_TOOLWINDOW = 0x00000080;
  public const int WS_EX_APPWINDOW = 0x00040000;
  public const int WS_EX_LAYERED = 0x00080000;

  public const uint GW_HWNDPREV = 3;

  public const uint SWP_NOSIZE = 0x0001;
  public const uint SWP_NOMOVE = 0x0002;
  public const uint SWP_NOZORDER = 0x0004;
  public const uint SWP_NOACTIVATE = 0x0010;
  public const uint SWP_FRAMECHANGED = 0x0020;
  public const uint SWP_SHOWWINDOW = 0x0040;
  public const uint SWP_HIDEWINDOW = 0x0080;

  public static string ClassOf(IntPtr h) {
    if (h == IntPtr.Zero) return "";
    StringBuilder sb = new StringBuilder(256);
    GetClassName(h, sb, sb.Capacity);
    return sb.ToString();
  }

  /* 按类名找顶层窗口。
     注意：本机 FindWindow("Progman", null) 会返回 0（传 null 匹配不了），
     所以统一走 EnumWindows 自己比类名，稳。 */
  public static List<IntPtr> OrderedTopWindows() {
    List<IntPtr> list = new List<IntPtr>();
    EnumWindows(delegate(IntPtr h, IntPtr l) { list.Add(h); return true; }, IntPtr.Zero);
    return list;
  }

  public static IntPtr TopByClass(string cls) {
    IntPtr found = IntPtr.Zero;
    EnumWindows(delegate(IntPtr h, IntPtr l) {
      if (ClassOf(h) == cls) { found = h; return false; }
      return true;
    }, IntPtr.Zero);
    return found;
  }

  public static List<IntPtr> TopWorkerW() {
    List<IntPtr> list = new List<IntPtr>();
    EnumWindows(delegate(IntPtr h, IntPtr l) {
      if (ClassOf(h) == "WorkerW") list.Add(h);
      return true;
    }, IntPtr.Zero);
    return list;
  }

  /* 判断目标是不是「贴在桌面上」：必须在 Progman 之上，
     而且从目标一路走到 Progman 之间不能夹着别的可见窗口。
     旧判据只看「Z 序索引比 Progman 小」—— 结果磁贴层被顶到最上层
     （索引 18）也算合格，watch 再也不纠正，磁贴就浮在所有程序上面。
     现在改成「桌面级」判定：中间只要有可见窗口就不合格，立刻重挂。 */
  public static bool IsShellHelper(IntPtr h) {
    string c = ClassOf(h);
    return c == "WorkerW" || c == "Progman" || c == "IME" || c == "MSCTFIME UI" ||
           c == "tooltips_class32" || c == "Shell_TrayWnd" ||
           c == "Windows.UI.Core.CoreWindow" || c == "Windows.UI.Composition.DesktopWindowContentBridge";
  }

  public static bool AtDeskLevel(IntPtr target, IntPtr desk) {
    if (target == IntPtr.Zero || desk == IntPtr.Zero) return false;
    if (!IsWindow(target) || IsIconic(target) || !IsWindowVisible(target)) return false;
    bool passed = false, reachedDesk = false, bad = false;
    EnumWindows(delegate(IntPtr h, IntPtr l) {
      if (!passed) {
        if (h == target) passed = true;
        return true;
      }
      if (h == desk) { reachedDesk = true; return false; }   // 一路走到桌面，中间没有可见窗口
      if (IsWindowVisible(h) && !IsShellHelper(h)) bad = true;
      return true;
    }, IntPtr.Zero);
    /* ★ v1.0.13：必须真的从目标一路走到桌面才算「贴在桌面上」。
       Win+D / 右下角「显示桌面」不会最小化磁贴层（它是 TOOLWINDOW），
       而是把 Progman 提到最前 —— 磁贴层于是被压到桌面「下面」，
       枚举到目标之后永远碰不到桌面。旧判据只检查「中间有没有别的窗口」，
       碰不到桌面也返回 true，watch 于是认为一切正常，磁贴就一直是隐形的。
       实测：Win+D 后 zRel（目标索引 − 桌面索引）从 -1 变成 +1，
       窗口 visible 且非 iconic，只有这个判据能发现。 */
    if (!passed || !reachedDesk) return false;
    return !bad;
  }

  /* 现在是不是「显示桌面」状态：桌面窗口之上除了磁贴层自己，没有任何真正的程序窗口。
     Win+D 之后 Progman 被提到最前，此时 SetWindowPos 根本压不回磁贴层
     （实测 rc=true 但 Z 序纹丝不动），只有临时置顶（HWND_TOPMOST）能露出来。
     判定时必须忽略系统自带的噪音窗口：缩略图助手（1×1）、DWM 监听窗、
     输入法线程窗口 —— 它们永远在最顶层，但不代表「桌面上有程序」。 */
  public static bool IsNoise(IntPtr h) {
    string c = ClassOf(h);
    if (c == "ThumbnailDeviceHelperWnd" || c == "DummyDWMListenerWindow" ||
        c == "Winit Thread Event Target") return true;
    RECT r; GetWindowRect(h, out r);
    return ((r.Right - r.Left) <= 8 || (r.Bottom - r.Top) <= 8);
  }

  public static bool DesktopShown(IntPtr desk, IntPtr self) {
    if (desk == IntPtr.Zero) return false;
    bool found = false;
    EnumWindows(delegate(IntPtr h, IntPtr l) {
      if (h == self) return true;
      if (h == desk) { found = true; return false; }
      if (!IsWindowVisible(h) || IsIconic(h) || IsShellHelper(h) || IsNoise(h)) return true;
      return false;   // 桌面之上还有真正的程序窗口 → 不是「显示桌面」
    }, IntPtr.Zero);
    return found;
  }

  /* 磁贴层是不是被压到了桌面「下面」（Win+D 的典型症状：zRel 从 -1 变 +1） */
  public static bool BelowDesk(IntPtr target, IntPtr desk) {
    int ti = -1, di = -1, i = 0;
    EnumWindows(delegate(IntPtr h, IntPtr l) {
      if (h == target) ti = i;
      if (h == desk) di = i;
      i++; return true;
    }, IntPtr.Zero);
    return (ti >= 0 && di >= 0 && ti > di);
  }

  public static void SetTopMost(IntPtr h, bool on) {
    IntPtr after = on ? new IntPtr(-1) : new IntPtr(-2);   // HWND_TOPMOST / HWND_NOTOPMOST
    SetWindowPos(h, after, 0, 0, 0, 0,
      (SWP_NOMOVE | SWP_NOSIZE | SWP_NOACTIVATE | SWP_SHOWWINDOW));
  }

  /* 旧接口保留：AboveDesk 现在等价于 AtDeskLevel 的简化版（仅判断在桌面之上） */
  public static bool AboveDesk(IntPtr target, IntPtr desk) {
    bool above = false, alive = false;
    int ti = -1, di = -1, i = 0;
    EnumWindows(delegate(IntPtr h, IntPtr l) {
      if (h == target) { ti = i; alive = IsWindow(h) && !IsIconic(h) && IsWindowVisible(h); }
      if (h == desk) di = i;
      i++;
      return true;
    }, IntPtr.Zero);
    above = alive && ti >= 0 && di >= 0 && ti < di;
    return above;
  }

  [DllImport("user32.dll")]
  public static extern bool IsIconic(IntPtr h);

  public static IntPtr ChildByClass(IntPtr parent, string cls) {
    IntPtr found = IntPtr.Zero;
    EnumChildWindows(parent, delegate(IntPtr h, IntPtr l) {
      if (ClassOf(h) == cls) { found = h; return false; }
      return true;
    }, IntPtr.Zero);
    return found;
  }

  public static bool HasChildClass(IntPtr parent, string cls) {
    bool has = false;
    EnumChildWindows(parent, delegate(IntPtr h, IntPtr l) {
      if (ClassOf(h) == cls) { has = true; return false; }
      return true;
    }, IntPtr.Zero);
    return has;
  }

  /* 桌面容器：Progman 里放着壁纸与图标列表，优先用它 */
  public static IntPtr DeskHost(string mode) {
    IntPtr progman = TopByClass("Progman");
    if (progman == IntPtr.Zero) {
      foreach (IntPtr w in TopWorkerW()) {
        if (HasChildClass(w, "SHELLDLL_DefView")) { progman = w; break; }
      }
    }
    if (mode == "defview") {
      foreach (IntPtr w in TopWorkerW()) {
        if (HasChildClass(w, "SHELLDLL_DefView")) return w;
      }
      if (progman != IntPtr.Zero) return progman;
    }
    return progman;
  }

  public static string Describe(IntPtr h) {
    uint pid = 0;
    GetWindowThreadProcessId(h, out pid);
    RECT r; GetWindowRect(h, out r);
    return "{\"hwnd\":" + h.ToInt64() + ",\"class\":\"" + ClassOf(h) + "\",\"pid\":" + pid +
      ",\"rect\":[" + r.Left + "," + r.Top + "," + (r.Right - r.Left) + "," + (r.Bottom - r.Top) + "]}";
  }
}
'@

function Write-Json($obj) {
  ($obj | ConvertTo-Json -Compress -Depth 6)
}

function Get-State {
  if (Test-Path $StateFile) {
    try { return Get-Content $StateFile -Raw | ConvertFrom-Json } catch { return $null }
  }
  return $null
}

function Save-State($obj) {
  try { ($obj | ConvertTo-Json -Depth 6) | Set-Content -Path $StateFile -Encoding UTF8 } catch { }
}

function Get-DeskInfo($h) {
  $parent = [IDDesk]::GetParent($h)
  $style = [IDDesk]::GetWindowLong($h, [IDDesk]::GWL_STYLE)
  $ex = [IDDesk]::GetWindowLong($h, [IDDesk]::GWL_EXSTYLE)
  $r = New-Object IDDesk+RECT
  [void][IDDesk]::GetWindowRect($h, [ref]$r)
  $desk = [IDDesk]::DeskHost('auto')
  # GetWindow(GW_HWNDPREV) 在本机不可靠（恒返回 0），改用 EnumWindows 索引判断
  $above = ($desk -ne [IntPtr]::Zero) -and [IDDesk]::AtDeskLevel($h, $desk)
  return [ordered]@{
    ok       = $true
    hwnd     = $h.ToInt64()
    parent   = $parent.ToInt64()
    desk     = $desk.ToInt64()
    deskCls  = if ($desk -ne [IntPtr]::Zero) { [IDDesk]::ClassOf($desk) } else { '' }
    aboveDesk = [bool]$above
    atDeskLevel = [bool]$above
    style    = $style
    exstyle  = $ex
    rect     = @($r.Left, $r.Top, ($r.Right - $r.Left), ($r.Bottom - $r.Top))
    alive    = [bool]([IDDesk]::IsWindow($h))
  }
}

# ---------------- wallpin: behind desktop icons (Wallpaper Engine style) ----------------
# Ask Progman (0x052C) to spawn a WorkerW between the static wallpaper and the
# icon layer, then insert our window right above that WorkerW: the video shows
# BEHIND the desktop icons but above the wallpaper. No SetParent here
# (Chromium recreates its window handles), plain top-level Z order only.
function Invoke-WallPin($h, $aboveHwnd) {
  if (-not [IDDesk]::IsWindow($h)) { return Write-Json ([ordered]@{ ok = $false; error = 'no-window' }) }
  $progman = [IDDesk]::TopByClass('Progman')
  if ($progman -eq [IntPtr]::Zero) { return Write-Json ([ordered]@{ ok = $false; error = 'no-desktop' }) }

  # 0x052C is a TOGGLE on many builds: sending it again moves icons back into
  # Progman. Only send when the icons have not been relocated yet.
  $relocated = $false
  foreach ($w in [IDDesk]::TopWorkerW()) {
    if ([IDDesk]::HasChildClass($w, 'SHELLDLL_DefView')) { $relocated = $true; break }
  }
  if (-not $relocated) {
    [void][IDDesk]::SendMessage($progman, 0x052C, [IntPtr]::Zero, [IntPtr]::Zero)
    Start-Sleep -Milliseconds 120
  }

  # wallpaper WorkerW = first WorkerW WITHOUT the icon list that sits BELOW Progman
  $seen = $false
  $target = [IntPtr]::Zero
  foreach ($h2 in [IDDesk]::OrderedTopWindows()) {
    if ($h2 -eq $progman) { $seen = $true; continue }
    if ($seen -and [IDDesk]::ClassOf($h2) -eq 'WorkerW' -and -not [IDDesk]::HasChildClass($h2, 'SHELLDLL_DefView')) { $target = $h2; break }
  }
  if ($target -eq [IntPtr]::Zero) { $target = $progman }
  $ex = [IDDesk]::GetWindowLong($h, [IDDesk]::GWL_EXSTYLE)
  $newEx = (($ex -bor [IDDesk]::WS_EX_NOACTIVATE -bor [IDDesk]::WS_EX_TOOLWINDOW) -band (-bnot [IDDesk]::WS_EX_APPWINDOW))
  if ($ex -ne $newEx) { [void][IDDesk]::SetWindowLong($h, [IDDesk]::GWL_EXSTYLE, $newEx) }
  [void][IDDesk]::SetWindowPos($h, $target, 0, 0, 0, 0, ([IDDesk]::SWP_NOMOVE -bor [IDDesk]::SWP_NOSIZE -bor [IDDesk]::SWP_NOACTIVATE -bor [IDDesk]::SWP_SHOWWINDOW))
  [void][IDDesk]::ShowWindow($h, 8)  # SW_SHOWNA
  # keep the tile layer above the wallpaper layer: tile window goes right on top of the wall window
  if ($aboveHwnd -ne [IntPtr]::Zero -and [IDDesk]::IsWindow($aboveHwnd)) {
    [void][IDDesk]::SetWindowPos($aboveHwnd, $h, 0, 0, 0, 0, ([IDDesk]::SWP_NOMOVE -bor [IDDesk]::SWP_NOSIZE -bor [IDDesk]::SWP_NOACTIVATE))
  }
  return Write-Json ([ordered]@{ ok = $true; action = 'wallpin'; worker = $target.ToInt64() })
}

# ---------------- wallparent: real bottom layer (child of the desktop) ----------------
# Some builds (incl. current Insider) do not relocate icons out of Progman when
# 0x052C is sent, so there is no wallpaper WorkerW to sit above. In that case
# reparent the video window into the desktop window and push it to the very
# bottom: the icon list (SHELLDLL_DefView) is a sibling child, so the video ends
# up behind the icons but above the wallpaper - a real desktop background.
function Invoke-WallParent($h) {
  if (-not [IDDesk]::IsWindow($h)) { return Write-Json ([ordered]@{ ok = $false; error = 'no-window' }) }
  $progman = [IDDesk]::TopByClass('Progman')
  if ($progman -eq [IntPtr]::Zero) { return Write-Json ([ordered]@{ ok = $false; error = 'no-desktop' }) }

  # Icons live in Progman on current builds: then Progman itself is the host and
  # HWND_BOTTOM puts us under SHELLDLL_DefView (icons stay on top). On classic
  # builds icons sit in a WorkerW, so the wallpaper worker is the one BELOW
  # Progman that has no icon list.
  $hostWnd = [IntPtr]::Zero
  if ([IDDesk]::HasChildClass($progman, 'SHELLDLL_DefView')) {
    $hostWnd = $progman
  } else {
    $seen = $false
    foreach ($w in [IDDesk]::OrderedTopWindows()) {
      if ($w -eq $progman) { $seen = $true; continue }
      if ($seen -and [IDDesk]::ClassOf($w) -eq 'WorkerW' -and -not [IDDesk]::HasChildClass($w, 'SHELLDLL_DefView')) { $hostWnd = $w; break }
    }
    if ($hostWnd -eq [IntPtr]::Zero) { $hostWnd = $progman }
  }

  # already parented here: only make sure we are at the very bottom
  if ([IDDesk]::GetParent($h) -eq $hostWnd) {
    $a2 = [IDDesk]::ChildByClass($hostWnd, 'SHELLDLL_DefView')
    if ($a2 -eq [IntPtr]::Zero) { $a2 = [IntPtr]::new(1) }
    [void][IDDesk]::SetWindowPos($h, $a2, 0, 0, 0, 0, ([IDDesk]::SWP_NOSIZE -bor [IDDesk]::SWP_NOACTIVATE -bor [IDDesk]::SWP_SHOWWINDOW))
    [void][IDDesk]::SetLayeredWindowAttributes($h, 0, 255, 2)
    return Write-Json ([ordered]@{ ok = $true; action = 'wallparent'; host = $hostWnd.ToInt64(); parentClass = [IDDesk]::ClassOf($hostWnd); reused = $true })
  }

  $style = [IDDesk]::GetWindowLong($h, [IDDesk]::GWL_STYLE)
  $newStyle = (($style -bor [IDDesk]::WS_CHILD) -band (-bnot [IDDesk]::WS_POPUP))
  if ($style -ne $newStyle) { [void][IDDesk]::SetWindowLong($h, [IDDesk]::GWL_STYLE, $newStyle) }

  $ex = [IDDesk]::GetWindowLong($h, [IDDesk]::GWL_EXSTYLE)
  $newEx = (($ex -bor [IDDesk]::WS_EX_NOACTIVATE -bor [IDDesk]::WS_EX_TOOLWINDOW) -band (-bnot [IDDesk]::WS_EX_APPWINDOW))
  if ($ex -ne $newEx) { [void][IDDesk]::SetWindowLong($h, [IDDesk]::GWL_EXSTYLE, $newEx) }

  [void][IDDesk]::SetParent($h, $hostWnd)
  # place ourselves right BELOW the icon list (insert-after = icons) so the
  # desktop icons keep drawing on top of the video; fall back to HWND_BOTTOM
  $anchor = [IDDesk]::ChildByClass($hostWnd, 'SHELLDLL_DefView')
  if ($anchor -eq [IntPtr]::Zero) { $anchor = [IntPtr]::new(1) }
  [void][IDDesk]::SetWindowPos($h, $anchor, 0, 0, 0, 0, ([IDDesk]::SWP_NOSIZE -bor [IDDesk]::SWP_NOACTIVATE -bor [IDDesk]::SWP_SHOWWINDOW -bor [IDDesk]::SWP_FRAMECHANGED))
  # 24H2+: the shell only composites a LAYERED child window below the icon layer
  [void][IDDesk]::SetLayeredWindowAttributes($h, 0, 255, 2)
  [void][IDDesk]::ShowWindow($h, 8)

  # 24H2 keeps a snapshot of the desktop over the icon layer; hide/show DefView
  # to force a full repaint, otherwise the icons look "frozen" over the video
  if ($anchor -ne [IntPtr]::new(1)) {
    [void][IDDesk]::ShowWindow($anchor, 0)
    Start-Sleep -Milliseconds 60
    [void][IDDesk]::ShowWindow($anchor, 1)
  }

  $parent = [IDDesk]::GetParent($h)
  $iconsVisible = [IDDesk]::HasChildClass($hostWnd, 'SHELLDLL_DefView')
  return Write-Json ([ordered]@{ ok = $true; action = 'wallparent'; host = $hostWnd.ToInt64(); hostClass = [IDDesk]::ClassOf($hostWnd); parent = $parent.ToInt64(); parentClass = [IDDesk]::ClassOf($parent); iconsInHost = $iconsVisible })
}

# ---------------- pin：贴到桌面正上方 ----------------
# 曾经用 SetParent 挂进 Progman，但 Chromium 会把窗口重建，句柄当场失效
# （实测 pin 成功、几秒后 alive=false，桌面上什么也没有）。
# 改用 Z 序：把窗口插到 Progman 正上方。Progman 永远在最底层，所以这个
# 窗口等于「桌面之上、所有其它窗口之下」，视觉与交互都是桌面小组件，
# 而窗口本身仍是普通的顶层窗口，Chromium 照常渲染。
function Invoke-Pin($h, $mode) {
  if (-not [IDDesk]::IsWindow($h)) { return Write-Json ([ordered]@{ ok = $false; error = 'no-window' }) }

  # 「显示桌面」(Win+D) 会把磁贴层压到桌面下面，pin 时先还原
  if ([IDDesk]::IsIconic($h)) { [void][IDDesk]::ShowWindow($h, 9) }  # SW_RESTORE
  # 之前为了躲「显示桌面」临时置顶过的话，pin 一律撤掉置顶，回到桌面正上方
  [IDDesk]::SetTopMost($h, $false)

  $desk = [IDDesk]::DeskHost($mode)
  if ($desk -eq [IntPtr]::Zero) { return Write-Json ([ordered]@{ ok = $false; error = 'no-desktop' }) }

  $st = Get-State
  $info = Get-DeskInfo $h
  if ($st) {
    # 只刷新位置尺寸：存档里的 exstyle 是 pin 之前的原始值，unpin 靠它还原
    $st.rect = $info.rect
    Save-State $st
  } else {
    Save-State ([ordered]@{ hwnd = $h.ToInt64(); style = $info.style; exstyle = $info.exstyle; rect = $info.rect })
  }

  # 不进 Alt+Tab、不抢焦点。只动 exstyle，绝不改成 WS_CHILD
  $ex = [IDDesk]::GetWindowLong($h, [IDDesk]::GWL_EXSTYLE)
  $newEx = (($ex -bor [IDDesk]::WS_EX_NOACTIVATE -bor [IDDesk]::WS_EX_TOOLWINDOW) -band (-bnot [IDDesk]::WS_EX_APPWINDOW))
  if ($ex -ne $newEx) { [void][IDDesk]::SetWindowLong($h, [IDDesk]::GWL_EXSTYLE, $newEx) }

  $dr = New-Object IDDesk+RECT
  [void][IDDesk]::GetWindowRect($desk, [ref]$dr)
  $w = $dr.Right - $dr.Left
  $h2 = $dr.Bottom - $dr.Top

  # 只动 Z 序，不碰位置和尺寸：Electron 自己管 bounds，硬改会被它改回去，
  # 还会把窗口挤成工作区大小。窗口本来就按整屏创建，够用。
  # 先显示（SW_SHOWNOACTIVATE，不激活也不抢 Z 序），再 SetWindowPos ——
  # 顺序反过来的话 ShowWindow 有机会把窗口重新提到顶层。
  [void][IDDesk]::ShowWindow($h, 4)  # SW_SHOWNOACTIVATE
  [void][IDDesk]::SetWindowPos($h, $desk, 0, 0, 0, 0,
    ([IDDesk]::SWP_NOMOVE -bor [IDDesk]::SWP_NOSIZE -bor [IDDesk]::SWP_NOACTIVATE -bor [IDDesk]::SWP_SHOWWINDOW))

  return Write-Json ([ordered]@{
      ok      = $true
      action  = 'pin'
      desk    = $desk.ToInt64()
      deskCls = [IDDesk]::ClassOf($desk)
      w       = $w
      h       = $h2
      info    = (Get-DeskInfo $h)
    })
}

# ---------------- unpin：还原成普通窗口 ----------------
function Invoke-Unpin($h) {
  if (-not [IDDesk]::IsWindow($h)) { return Write-Json ([ordered]@{ ok = $false; error = 'no-window' }) }
  $st = Get-State
  # 万一还挂着「显示桌面」期间的临时置顶，先撤掉
  [IDDesk]::SetTopMost($h, $false)

  # 兜底：如果这个窗口被挂进过 Progman（WS_CHILD），必须先脱离父窗口，
  # 否则 unpin 之后它还是 Progman 的子窗口 —— 主进程 destroy 之前那段时间
  # 屏幕上什么都没有（实测：真子窗口模式下 Chromium 不再绘制，整层空白）。
  $parent = [IDDesk]::GetParent($h)
  if ($parent -ne [IntPtr]::Zero) {
    [void][IDDesk]::SetParent($h, [IntPtr]::Zero)
    $s0 = [IDDesk]::GetWindowLong($h, [IDDesk]::GWL_STYLE)
    $s0 = (($s0 -band (-bnot [IDDesk]::WS_CHILD)) -bor [IDDesk]::WS_POPUP)
    [void][IDDesk]::SetWindowLong($h, [IDDesk]::GWL_STYLE, $s0)
  }

  $ex = [IDDesk]::GetWindowLong($h, [IDDesk]::GWL_EXSTYLE)
  $plainEx = if ($st -and $st.exstyle) { [int]$st.exstyle } else { ($ex -bor [IDDesk]::WS_EX_APPWINDOW) }
  [void][IDDesk]::SetWindowLong($h, [IDDesk]::GWL_EXSTYLE, $plainEx)

  $x = 120; $y = 90; $w = 1440; $h2 = 900
  if ($st -and $st.rect -and $st.rect.Count -eq 4) {
    $x = [int]$st.rect[0]; $y = [int]$st.rect[1]; $w = [int]$st.rect[2]; $h2 = [int]$st.rect[3]
  }
  [void][IDDesk]::SetWindowPos($h, [IntPtr]::Zero, $x, $y, $w, $h2,
    ([IDDesk]::SWP_NOZORDER -bor [IDDesk]::SWP_NOACTIVATE -bor [IDDesk]::SWP_HIDEWINDOW))
  # 以前这里用的是 SW_SHOW：关磁贴层时桌面会闪出一个全屏透明大窗口，
  # 之后主进程才 destroy。现在直接隐藏，不要把窗口露出来。
  [void][IDDesk]::ShowWindow($h, 0)  # SW_HIDE

  return Write-Json ([ordered]@{ ok = $true; action = 'unpin'; info = (Get-DeskInfo $h) })
}

switch ($Action) {
  'hosts' {
    $progman = [IDDesk]::TopByClass('Progman')
    $list = @()
    foreach ($w in [IDDesk]::TopWorkerW()) { $list += [IDDesk]::Describe($w) }
    Write-Json ([ordered]@{
        ok      = $true
        progman = [IDDesk]::Describe($progman)
        host    = [IDDesk]::DeskHost('auto').ToInt64()
        workers = $list
      })
  }
  'info' {
    if ($Hwnd -eq 0) { Write-Json ([ordered]@{ ok = $false; error = 'need-hwnd' }); break }
    Write-Json (Get-DeskInfo ([IntPtr]$Hwnd))
  }
  'findtitle' {
    if (-not $Title) { Write-Json ([ordered]@{ ok = $false; error = 'need-title' }); break }
    $h = [IDDesk]::ByTitle($Title)
    if ($h -eq [IntPtr]::Zero) { Write-Json ([ordered]@{ ok = $false; error = 'not-found' }); break }
    Write-Json ([ordered]@{
      ok     = $true
      hwnd   = $h.ToInt64()
      iconic = [bool][IDDesk]::IsIconic($h)
      alive  = [bool][IDDesk]::IsWindow($h)
    })
  }
  'pin' {
    if ($Hwnd -eq 0) { Write-Json ([ordered]@{ ok = $false; error = 'need-hwnd' }); break }
    Invoke-Pin ([IntPtr]$Hwnd) $HostMode
  }
  'wallpin' {
    if ($Hwnd -eq 0) { Write-Json ([ordered]@{ ok = $false; error = 'need-hwnd' }); break }
    Invoke-WallPin ([IntPtr]$Hwnd) ([IntPtr]$AboveHwnd)
  }
  'wallparent' {
    if ($Hwnd -eq 0) { Write-Json ([ordered]@{ ok = $false; error = 'need-hwnd' }); break }
    Invoke-WallParent ([IntPtr]$Hwnd)
  }
  'unpin' {
    if ($Hwnd -eq 0) { Write-Json ([ordered]@{ ok = $false; error = 'need-hwnd' }); break }
    Invoke-Unpin ([IntPtr]$Hwnd)
  }
  'watch' {
    if ($Hwnd -eq 0) { Write-Json ([ordered]@{ ok = $false; error = 'need-hwnd' }); break }
    $h = [IntPtr]$Hwnd
    $topmost = $false
    while ($true) {
      # 整轮包 try/catch：脚本是 $ErrorActionPreference='Stop'，
      # 任何一条 cmdlet 抛错都会让脚本直接退出，而 watch 一旦退出
      # 主进程并不会自动重启它 —— 磁贴层之后就再也挂不回来了。
      try {
        if (-not [IDDesk]::IsWindow($h)) { Write-Json ([ordered]@{ ev = 'closed' }); break }
        # 被最小化 / 隐藏立即还原，不等 Z 序判定
        if ([IDDesk]::IsIconic($h) -or -not [IDDesk]::IsWindowVisible($h)) {
          if ($topmost) { [IDDesk]::SetTopMost($h, $false); $topmost = $false }
          [void](Invoke-Pin $h $HostMode)
          Write-Json ([ordered]@{ ev = 'restore'; iconic = [bool][IDDesk]::IsIconic($h) })
          Start-Sleep -Milliseconds 120
          continue
        }
        $desk = [IDDesk]::DeskHost($HostMode)
        if ($topmost) {
          # 已经为了躲「显示桌面」置顶着：等桌面状态结束再撤（否则会来回抖）
          if ($desk -eq [IntPtr]::Zero -or -not [IDDesk]::DesktopShown($desk, $h)) {
            [IDDesk]::SetTopMost($h, $false); $topmost = $false
            [void](Invoke-Pin $h $HostMode)
            Write-Json ([ordered]@{ ev = 'untop' })
          }
        } else {
          $atDesk = ($desk -ne [IntPtr]::Zero) -and [IDDesk]::AtDeskLevel($h, $desk)
          if (-not $atDesk) {
            if ($desk -ne [IntPtr]::Zero -and [IDDesk]::BelowDesk($h, $desk)) {
              # ★ Win+D / 右下角「显示桌面」：桌面被提到最前，磁贴层被压到桌面下面。
              #   这个状态下 SetWindowPos / BringWindowToTop 全部无效（实测 rc=true、Z 序不变），
              #   只有 HWND_TOPMOST 能让磁贴重新露出来；等桌面状态结束再撤掉置顶。
              [IDDesk]::SetTopMost($h, $true); $topmost = $true
              Write-Json ([ordered]@{ ev = 'topmost'; desk = $desk.ToInt64() })
            } else {
              [void](Invoke-Pin $h $HostMode)
              Write-Json ([ordered]@{ ev = 'repin'; desk = $desk.ToInt64() })
              Start-Sleep -Milliseconds 150
            }
          }
        }
      } catch {
        # 单次迭代失败只记日志，不退出 watch
        Write-Json ([ordered]@{ ev = 'error'; msg = [string]$_.Exception.Message })
        Start-Sleep -Milliseconds 800
        continue
      }
      Start-Sleep -Milliseconds $Interval
    }
  }
}
