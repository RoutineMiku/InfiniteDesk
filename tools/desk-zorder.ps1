# ============================================================
#  desk-zorder.ps1 — 打印顶层窗口的 Z 序，看磁贴层到底排在 Progman 的哪一侧
#  用法：powershell -NoProfile -ExecutionPolicy Bypass -File tools\desk-zorder.ps1
# ============================================================
$ErrorActionPreference = 'Stop'

Add-Type -Language CSharp @'
using System;
using System.Text;
using System.Collections.Generic;
using System.Runtime.InteropServices;

public class IDZ {
  public delegate bool EnumProc(IntPtr hWnd, IntPtr lParam);

  [DllImport("user32.dll", SetLastError = true)]
  public static extern bool EnumWindows(EnumProc cb, IntPtr lParam);

  [DllImport("user32.dll", CharSet = CharSet.Auto)]
  public static extern int GetClassName(IntPtr h, StringBuilder sb, int max);

  [DllImport("user32.dll", CharSet = CharSet.Auto)]
  public static extern int GetWindowText(IntPtr h, StringBuilder sb, int max);

  [DllImport("user32.dll")]
  public static extern bool IsWindowVisible(IntPtr h);

  [DllImport("user32.dll")]
  public static extern bool IsIconic(IntPtr h);

  [DllImport("user32.dll", SetLastError = true)]
  public static extern uint GetWindowThreadProcessId(IntPtr h, out uint pid);

  [DllImport("user32.dll")]
  public static extern IntPtr GetParent(IntPtr h);

  public static string Cls(IntPtr h) {
    StringBuilder sb = new StringBuilder(256);
    GetClassName(h, sb, sb.Capacity);
    return sb.ToString();
  }
  public static string Txt(IntPtr h) {
    StringBuilder sb = new StringBuilder(512);
    GetWindowText(h, sb, 512);
    return sb.ToString();
  }
}
'@

$rows = New-Object System.Collections.ArrayList
$idx = 0
$cb = [IDZ+EnumProc] {
  param($h, $l)
  $cls = [IDZ]::Cls($h)
  $txt = [IDZ]::Txt($h)
  $pid2 = 0
  [void][IDZ]::GetWindowThreadProcessId($h, [ref]$pid2)
  $parent = [IDZ]::GetParent($h)
  [void]$rows.Add([pscustomobject]@{
    Index = $idx
    Hwnd  = $h.ToInt64()
    Class = $cls
    Title = $txt
    Pid   = $pid2
    Parent = $parent.ToInt64()
    Vis   = [IDZ]::IsWindowVisible($h)
    Iconic = [IDZ]::IsIconic($h)
  })
  $script:idx++
  return $true
}
[void][IDZ]::EnumWindows($cb, [IntPtr]::Zero)

Write-Output "total top-level = $($rows.Count)"
Write-Output ''
Write-Output '--- Z 序（0 = 最上层）关键窗口 ---'
$rows | Where-Object {
  $_.Class -match 'Progman|WorkerW|Chrome_WidgetWin' -or $_.Title -match 'InfiniteDesk|无限桌面|Program Manager'
} | Select-Object Index, Hwnd, Class, Pid, Parent, Vis, Iconic, Title |
  Format-Table -AutoSize | Out-String -Width 220 | Write-Output

$progman = $rows | Where-Object { $_.Class -eq 'Progman' } | Select-Object -First 1
$chrome  = $rows | Where-Object { $_.Title -match 'InfiniteDesk 桌面磁贴' } | Select-Object -First 1
Write-Output ''
if ($progman) {
  Write-Output "Progman index = $($progman.Index)  hwnd = $($progman.Hwnd)"
} else {
  Write-Output 'Progman NOT FOUND'
}
if ($chrome) {
  Write-Output "磁贴层 index = $($chrome.Index)  hwnd = $($chrome.Hwnd)  parent = $($chrome.Parent)"
  if ($progman) {
    if ($chrome.Index -lt $progman.Index) {
      Write-Output "==> 磁贴层在 Progman 上方（可见，应能显示在桌面上）"
    } else {
      Write-Output "==> 磁贴层在 Progman 下方（会被壁纸盖住，桌面上看不到！）"
    }
  }
} else {
  Write-Output '磁贴层窗口 NOT FOUND'
}
