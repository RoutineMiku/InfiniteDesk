# 诊断：Win11 build 26300 上开始菜单窗口到底长什么样
# 1) 用 SendInput（带扩展键标志）真正打开开始菜单
# 2) 枚举 ShellHost / StartMenuExperienceHost 的所有窗口（含隐藏）
$ErrorActionPreference = 'Stop'
Add-Type -TypeDefinition @"
using System;
using System.Collections.Generic;
using System.Runtime.InteropServices;
using System.Text;
public static class SM {
  [StructLayout(LayoutKind.Sequential)] public struct RECT { public int Left, Top, Right, Bottom; }
  [StructLayout(LayoutKind.Sequential)] public struct KEYBDINPUT { public ushort wVk; public ushort wScan; public uint dwFlags; public uint time; public IntPtr dwExtraInfo; }
  [StructLayout(LayoutKind.Sequential)] public struct INPUT { public uint type; public INPUTUNION u; }
  [StructLayout(LayoutKind.Explicit)] public struct INPUTUNION { [FieldOffset(0)] public KEYBDINPUT ki; }
  [StructLayout(LayoutKind.Sequential)] public struct MOUSEINPUT { public int dx, dy; public uint mouseData, dwFlags, time; public IntPtr dwExtraInfo; }

  [DllImport("user32.dll", SetLastError=true)] static extern uint SendInput(uint n, INPUT[] p, int size);
  [DllImport("user32.dll")] static extern bool EnumWindows(EnumProc cb, IntPtr l);
  [DllImport("user32.dll")] static extern bool EnumChildWindows(IntPtr parent, EnumProc cb, IntPtr l);
  [DllImport("user32.dll", CharSet=CharSet.Unicode)] static extern int GetClassName(IntPtr h, StringBuilder sb, int max);
  [DllImport("user32.dll")] static extern int GetWindowThreadProcessId(IntPtr h, out int pid);
  [DllImport("user32.dll")] static extern bool IsWindowVisible(IntPtr h);
  [DllImport("user32.dll")] static extern bool GetWindowRect(IntPtr h, out RECT r);
  [DllImport("dwmapi.dll")] static extern int DwmGetWindowAttribute(IntPtr h, int attr, out int v, int size);
  delegate bool EnumProc(IntPtr h, IntPtr l);

  public static void WinKey() {
    INPUT[] inp = new INPUT[2];
    inp[0].type = 1; inp[0].u.ki.wVk = 0x5B; inp[0].u.ki.wScan = 0; inp[0].u.ki.dwFlags = 0x0001; // KEYEVENTF_EXTENDEDKEY
    inp[1].type = 1; inp[1].u.ki.wVk = 0x5B; inp[1].u.ki.wScan = 0; inp[1].u.ki.dwFlags = 0x0001 | 0x0002; // EXTENDEDKEY|KEYUP
    SendInput(2, inp, Marshal.SizeOf(typeof(INPUT)));
  }

  public static string Describe(IntPtr h) {
    StringBuilder sb = new StringBuilder(256); GetClassName(h, sb, 256);
    int pid; GetWindowThreadProcessId(h, out pid);
    RECT r; GetWindowRect(h, out r);
    int cl = 0; DwmGetWindowAttribute(h, 14, out cl, 4);
    return pid + "|" + h.ToInt64() + "|" + sb.ToString() + "|" + (r.Right - r.Left) + "x" + (r.Bottom - r.Top) +
      "|" + (r.Left) + "," + (r.Top) + "|" + (IsWindowVisible(h) ? "vis" : "hid") + "|cloaked" + cl;
  }

  public static string[] All(int[] pids) {
    List<string> outp = new List<string>();
    EnumWindows(delegate(IntPtr h, IntPtr l) {
      int pid; GetWindowThreadProcessId(h, out pid);
      if (Array.IndexOf(pids, pid) >= 0) outp.Add("TOP  " + Describe(h));
      EnumChildWindows(h, delegate(IntPtr c, IntPtr l2) {
        int cpid; GetWindowThreadProcessId(c, out cpid);
        if (Array.IndexOf(pids, cpid) >= 0) outp.Add("CHILD " + Describe(c));
        return true;
      }, IntPtr.Zero);
      return true;
    }, IntPtr.Zero);
    return outp.ToArray();
  }
}
"@

$pids = @(Get-Process -Name 'StartMenuExperienceHost', 'ShellHost' -ErrorAction SilentlyContinue | ForEach-Object { $_.Id })
Write-Output ('pids = ' + ($pids -join ','))
Write-Output '=== 菜单关闭时 ==='
[SM]::All($pids) | ForEach-Object { Write-Output $_ }

Write-Output '=== 按 Win 键 ==='
[SM]::WinKey()
Start-Sleep -Seconds 2
[SM]::All($pids) | ForEach-Object { Write-Output $_ }

Write-Output '=== 再按一次关掉 ==='
[SM]::WinKey()
Start-Sleep -Milliseconds 800
