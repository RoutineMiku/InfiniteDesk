# Z-order check: is the wall window below Progman (icon layer)?
Add-Type -TypeDefinition @"
using System;
using System.Text;
using System.Runtime.InteropServices;
using System.Collections.Generic;
public class ZOrder {
  public delegate bool P(IntPtr h, IntPtr l);
  [DllImport("user32.dll")] public static extern bool EnumWindows(P c, IntPtr l);
  [DllImport("user32.dll", CharSet=CharSet.Unicode)] public static extern int GetClassName(IntPtr h, StringBuilder s, int m);
  [DllImport("user32.dll", CharSet=CharSet.Unicode)] public static extern int GetWindowText(IntPtr h, StringBuilder s, int m);
  public static List<string> Order = new List<string>();
  public static bool Cb(IntPtr h, IntPtr l) {
    StringBuilder c = new StringBuilder(128); GetClassName(h, c, 128);
    StringBuilder t = new StringBuilder(128); GetWindowText(h, t, 128);
    Order.Add(c.ToString() + "|" + t.ToString());
    return true;
  }
}
"@
[ZOrder]::EnumWindows([ZOrder+P]::Cb, [IntPtr]::Zero) | Out-Null
$pi = -1; $wi = -1
for ($i = 0; $i -lt [ZOrder]::Order.Count; $i++) {
  if ([ZOrder]::Order[$i] -like 'Progman|*') { $pi = $i }
  if ([ZOrder]::Order[$i] -like '*|InfiniteDesk*') { $wi = $i; Write-Output ("  found: " + [ZOrder]::Order[$i] + " idx=" + $i) }
}
Write-Output ("Progman idx=$pi wall idx=$wi (larger = lower in Z)")
Write-Output ("wall-below-icons=" + ($wi -gt $pi))
