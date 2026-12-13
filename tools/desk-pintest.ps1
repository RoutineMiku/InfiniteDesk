# ============================================================
#  desk-pintest.ps1 — 实测磁贴层窗口该插到 Z 序的哪个位置
#  用法：powershell -NoProfile -ExecutionPolicy Bypass -File tools\desk-pintest.ps1 -Hwnd 123456
#  依次试三种插法，每种都报插完之后的 Z 序位置：
#    A) SetWindowPos(h, Progman)            —— 现有代码的做法
#    B) SetWindowPos(h, Progman上面那个窗口)  —— 直接放在 Progman 正上方
#    C) SetWindowPos(h, HWND_BOTTOM)        —— 沉到最底
# ============================================================
param([long]$Hwnd = 0)

$ErrorActionPreference = 'Stop'

Add-Type -Language CSharp @'
using System;
using System.Text;
using System.Collections.Generic;
using System.Runtime.InteropServices;

public class IDP {
  public delegate bool EnumProc(IntPtr hWnd, IntPtr lParam);

  [DllImport("user32.dll", SetLastError = true)]
  public static extern bool EnumWindows(EnumProc cb, IntPtr lParam);

  [DllImport("user32.dll", CharSet = CharSet.Auto)]
  public static extern int GetClassName(IntPtr h, StringBuilder sb, int max);

  [DllImport("user32.dll")]
  public static extern bool IsWindowVisible(IntPtr h);

  [DllImport("user32.dll")]
  public static extern bool IsIconic(IntPtr h);

  [DllImport("user32.dll", SetLastError = true)]
  public static extern bool SetWindowPos(IntPtr hWnd, IntPtr after, int x, int y, int cx, int cy, uint flags);

  [DllImport("user32.dll")]
  public static extern IntPtr GetWindow(IntPtr hWnd, uint cmd);

  [DllImport("user32.dll")]
  public static extern bool ShowWindow(IntPtr h, int cmd);

  public static string Cls(IntPtr h) {
    StringBuilder sb = new StringBuilder(256);
    GetClassName(h, sb, sb.Capacity);
    return sb.ToString();
  }

  /* 返回：目标窗口索引、Progman 索引、Progman 正上方那个窗口的句柄 */
  public static string Probe(IntPtr target) {
    int ti = -1, di = -1, i = 0;
    IntPtr above = IntPtr.Zero;
    bool seen = false;
    EnumWindows(delegate(IntPtr h, IntPtr l) {
      if (target == h) ti = i;
      if (Cls(h) == "Progman") { di = i; seen = true; }
      else if (seen && above == IntPtr.Zero) above = h;
      i++;
      return true;
    }, IntPtr.Zero);
    return "target=" + ti + ";progman=" + di + ";above=" + above.ToInt64() +
           ";aboveClass=" + (above == IntPtr.Zero ? "" : Cls(above)) +
           ";visible=" + (target != IntPtr.Zero && IsWindowVisible(target));
  }

  public static IntPtr TopByClass(string cls) {
    IntPtr found = IntPtr.Zero;
    EnumWindows(delegate(IntPtr h, IntPtr l) {
      if (Cls(h) == cls) { found = h; return false; }
      return true;
    }, IntPtr.Zero);
    return found;
  }

  /* Progman 正上方（Z 序里紧挨着它的上一个窗口） */
  public static IntPtr DirectlyAbove(IntPtr desk) {
    IntPtr prev = IntPtr.Zero;
    bool seen = false;
    EnumWindows(delegate(IntPtr h, IntPtr l) {
      if (seen) { prev = h; return false; }
      if (h == desk) seen = true;
      return true;
    }, IntPtr.Zero);
    return prev;
  }
}
'@

$SWP_NOMOVE = 0x0002
$SWP_NOSIZE = 0x0001
$SWP_NOZORDER = 0x0004
$SWP_NOACTIVATE = 0x0010
$SWP_SHOWWINDOW = 0x0040
$HWND_BOTTOM = [IntPtr]1
$HWND_TOP = [IntPtr]0

$h = [IntPtr]$Hwnd
$progman = [IDP]::TopByClass('Progman')
Write-Output "target hwnd = $($h.ToInt64())  progman = $($progman.ToInt64())"
Write-Output "before      : $([IDP]::Probe($h))"

Write-Output ''
Write-Output '--- A) SetWindowPos(h, Progman)  [现有代码] ---'
[void][IDP]::SetWindowPos($h, $progman, 0, 0, 0, 0, ($SWP_NOMOVE -bor $SWP_NOSIZE -bor $SWP_NOACTIVATE -bor $SWP_SHOWWINDOW))
Start-Sleep -Milliseconds 300
Write-Output "after A     : $([IDP]::Probe($h))"

Write-Output ''
Write-Output '--- B) SetWindowPos(h, Progman正上方的窗口) ---'
$above = [IDP]::DirectlyAbove($progman)
Write-Output "above hwnd  = $($above.ToInt64())"
[void][IDP]::SetWindowPos($h, $above, 0, 0, 0, 0, ($SWP_NOMOVE -bor $SWP_NOSIZE -bor $SWP_NOACTIVATE -bor $SWP_SHOWWINDOW))
Start-Sleep -Milliseconds 300
Write-Output "after B     : $([IDP]::Probe($h))"

Write-Output ''
Write-Output '--- C) SetWindowPos(h, HWND_BOTTOM) ---'
[void][IDP]::SetWindowPos($h, $HWND_BOTTOM, 0, 0, 0, 0, ($SWP_NOMOVE -bor $SWP_NOSIZE -bor $SWP_NOACTIVATE -bor $SWP_SHOWWINDOW))
Start-Sleep -Milliseconds 300
Write-Output "after C     : $([IDP]::Probe($h))"

Write-Output ''
Write-Output '--- D) SetWindowPos(h, HWND_TOP) ---'
[void][IDP]::SetWindowPos($h, $HWND_TOP, 0, 0, 0, 0, ($SWP_NOMOVE -bor $SWP_NOSIZE -bor $SWP_NOACTIVATE -bor $SWP_SHOWWINDOW))
Start-Sleep -Milliseconds 300
Write-Output "after D     : $([IDP]::Probe($h))"

Write-Output ''
Write-Output '--- E) SetWindowPos(h, Progman) 后再 ShowWindow(SW_SHOWNA=8) ---'
[void][IDP]::SetWindowPos($h, $progman, 0, 0, 0, 0, ($SWP_NOMOVE -bor $SWP_NOSIZE -bor $SWP_NOACTIVATE -bor $SWP_SHOWWINDOW))
Start-Sleep -Milliseconds 200
Write-Output "E: 插完      : $([IDP]::Probe($h))"
[void][IDP]::ShowWindow($h, 8)
Start-Sleep -Milliseconds 300
Write-Output "E: ShowWindow后: $([IDP]::Probe($h))"

Write-Output ''
Write-Output '--- F) 只 SetWindowPos(h, Progman)，不 ShowWindow ---'
[void][IDP]::SetWindowPos($h, $progman, 0, 0, 0, 0, ($SWP_NOMOVE -bor $SWP_NOSIZE -bor $SWP_NOACTIVATE -bor $SWP_SHOWWINDOW))
Start-Sleep -Milliseconds 400
Write-Output "after F     : $([IDP]::Probe($h))"
Start-Sleep -Milliseconds 2500
Write-Output "F: 等 2.5s 后: $([IDP]::Probe($h))"

Write-Output ''
Write-Output '解释：target 索引 < progman 索引 = 磁贴层在桌面之上（其它窗口之下），才是正确的桌面小组件位置。'
