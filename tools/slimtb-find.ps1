$ErrorActionPreference='Stop'
Add-Type -TypeDefinition @"
using System; using System.Text; using System.Runtime.InteropServices;
public static class IDFind {
  public delegate bool EnumProc(IntPtr h, IntPtr l);
  [DllImport("user32.dll")] public static extern bool EnumWindows(EnumProc cb, IntPtr l);
  [DllImport("user32.dll")] public static extern bool EnumChildWindows(IntPtr p, EnumProc cb, IntPtr l);
  [DllImport("user32.dll", CharSet=CharSet.Unicode)] public static extern int GetClassName(IntPtr h, StringBuilder s, int n);
  [DllImport("user32.dll", CharSet=CharSet.Unicode)] public static extern int GetWindowText(IntPtr h, StringBuilder s, int n);
  [DllImport("user32.dll")] public static extern IntPtr GetParent(IntPtr h);
  public static string Cls(IntPtr h){var s=new StringBuilder(256);GetClassName(h,s,256);return s.ToString();}
  public static string Txt(IntPtr h){var s=new StringBuilder(256);GetWindowText(h,s,256);return s.ToString();}
}
"@
$found = New-Object System.Collections.ArrayList
[void][IDFind]::EnumWindows([IDFind+EnumProc]{ param($h,$l)
  if ([IDFind]::Cls($h) -like '*SlimTB*' -or [IDFind]::Txt($h) -like '*SlimTB*') {
    [void]$found.Add("TOP hwnd=$($h.ToInt64()) cls=$([IDFind]::Cls($h)) txt=$([IDFind]::Txt($h))")
  }
  [void][IDFind]::EnumChildWindows($h, [IDFind+EnumProc]{ param($c,$l2)
    if ([IDFind]::Cls($c) -like '*SlimTB*' -or [IDFind]::Txt($c) -like '*SlimTB*') {
      [void]$found.Add("  CHILD of $($h.ToInt64()): hwnd=$($c.ToInt64()) cls=$([IDFind]::Cls($c)) txt=$([IDFind]::Txt($c))")
    }
    return $true
  }, [IntPtr]::Zero)
  return $true
}, [IntPtr]::Zero)
$found | ForEach-Object { Write-Output $_ }
if ($found.Count -eq 0) { Write-Output 'NO SLIMTB WINDOW FOUND' }
