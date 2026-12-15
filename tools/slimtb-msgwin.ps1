$ErrorActionPreference='Stop'
Add-Type -TypeDefinition @"
using System; using System.Text; using System.Runtime.InteropServices;
public static class IDFind2 {
  public delegate bool EnumProc(IntPtr h, IntPtr l);
  [DllImport("user32.dll")] public static extern bool EnumChildWindows(IntPtr p, EnumProc cb, IntPtr l);
  [DllImport("user32.dll", CharSet=CharSet.Unicode)] public static extern int GetClassName(IntPtr h, StringBuilder s, int n);
  [DllImport("user32.dll", CharSet=CharSet.Unicode)] public static extern int GetWindowText(IntPtr h, StringBuilder s, int n);
  [DllImport("user32.dll")] public static extern IntPtr FindWindowEx(IntPtr parent, IntPtr after, string cls, string name);
  public static string Cls(IntPtr h){var s=new StringBuilder(256);GetClassName(h,s,256);return s.ToString();}
  public static string Txt(IntPtr h){var s=new StringBuilder(256);GetWindowText(h,s,256);return s.ToString();}
}
"@
$HWND_MESSAGE=[IntPtr](-2)
$tap=[IDFind2]::FindWindowEx($HWND_MESSAGE,[IntPtr]::Zero,'SlimTB.TapWnd',$null)
Write-Output ("FindWindowEx SlimTB.TapWnd = " + $tap.ToInt64())
$list=New-Object System.Collections.ArrayList
[void][IDFind2]::EnumChildWindows($HWND_MESSAGE,[IDFind2+EnumProc]{ param($h,$l)
  [void]$list.Add("  hwnd=$($h.ToInt64()) cls=$([IDFind2]::Cls($h)) txt=$([IDFind2]::Txt($h))")
  return $true
},[IntPtr]::Zero)
Write-Output ("HWND_MESSAGE children = " + $list.Count)
$list | ForEach-Object { Write-Output $_ }
