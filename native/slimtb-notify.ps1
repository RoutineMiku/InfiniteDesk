param(
  [ValidateSet('set','reset','ping')][string]$Action = 'set',
  [int]$On = 1
)
$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8

Add-Type -TypeDefinition @"
using System;
using System.Collections.Generic;
using System.Runtime.InteropServices;
using System.Text;
public static class IDSlimNotify {
  public delegate bool EnumProc(IntPtr h, IntPtr l);
  [DllImport("user32.dll")] public static extern bool EnumWindows(EnumProc cb, IntPtr l);
  [DllImport("user32.dll")] public static extern bool EnumChildWindows(IntPtr p, EnumProc cb, IntPtr l);
  [DllImport("user32.dll")] public static extern IntPtr FindWindowEx(IntPtr parent, IntPtr after, string cls, string name);
  [DllImport("user32.dll", CharSet=CharSet.Unicode)] public static extern int GetClassName(IntPtr h, StringBuilder s, int n);
  [DllImport("user32.dll")] public static extern IntPtr SendMessageTimeout(IntPtr h, uint msg, IntPtr wp, IntPtr lp, uint flags, uint timeout, out IntPtr result);

  public static string Cls(IntPtr h){ var s=new StringBuilder(256); GetClassName(h,s,256); return s.ToString(); }

  // 全面搜索 SlimTB.TapWnd：HWND_MESSAGE 下 + 所有顶层窗口的子树
  public static IntPtr FindTap(){
    IntPtr found = FindWindowEx(new IntPtr(-2), IntPtr.Zero, "SlimTB.TapWnd", null);
    if (found != IntPtr.Zero) return found;
    IntPtr hit = IntPtr.Zero;
    EnumWindows(delegate(IntPtr top, IntPtr l){
      if (Cls(top)=="SlimTB.TapWnd"){ hit=top; return false; }
      EnumChildWindows(top, delegate(IntPtr c, IntPtr l2){
        if (Cls(c)=="SlimTB.TapWnd"){ hit=c; return false; }
        return true;
      }, IntPtr.Zero);
      return hit==IntPtr.Zero;
    }, IntPtr.Zero);
    return hit;
  }
}
"@

$tap = [IDSlimNotify]::FindTap()
if ($tap -eq [IntPtr]::Zero) {
  [pscustomobject]@{ ok=$false; error='no-tap' } | ConvertTo-Json -Compress
  exit 0
}
$msgSet   = 0x8001  # WM_APP + 1
$msgReset = 0x8002  # WM_APP + 2
$result = [IntPtr]::Zero
if ($Action -eq 'set') {
  [void][IDSlimNotify]::SendMessageTimeout($tap, $msgSet, [IntPtr]$On, [IntPtr]::Zero, 2, 1000, [ref]$result)
} elseif ($Action -eq 'reset') {
  [void][IDSlimNotify]::SendMessageTimeout($tap, $msgReset, [IntPtr]::Zero, [IntPtr]::Zero, 2, 1000, [ref]$result)
} else {
  [void][IDSlimNotify]::SendMessageTimeout($tap, 0x8003, [IntPtr]::Zero, [IntPtr]::Zero, 2, 1000, [ref]$result)
}
[pscustomobject]@{ ok=$true; hwnd=$tap.ToInt64(); action=$Action; on=$On } | ConvertTo-Json -Compress
