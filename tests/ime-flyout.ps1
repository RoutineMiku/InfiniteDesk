# open the input switcher flyout (LWin+Space) and screenshot
$ErrorActionPreference = 'Stop'
Add-Type -Language CSharp @'
using System;
using System.Runtime.InteropServices;
public class Keys {
  [DllImport("user32.dll")] public static extern void keybd_event(byte vk, byte scan, uint flags, UIntPtr extra);
  public static void WinSpace() {
    keybd_event(0x5B, 0, 0, UIntPtr.Zero);          // LWin down
    keybd_event(0x20, 0, 0, UIntPtr.Zero);          // Space down
    keybd_event(0x20, 0, 2, UIntPtr.Zero);          // Space up
    keybd_event(0x5B, 0, 2, UIntPtr.Zero);          // LWin up
  }
}
'@
[Keys]::WinSpace()
Start-Sleep -Milliseconds 900
& powershell -NoProfile -ExecutionPolicy Bypass -File (Join-Path $PSScriptRoot 'snap.ps1') -Out (Join-Path $PSScriptRoot '..\.workbuddy\ime-flyout.png')
