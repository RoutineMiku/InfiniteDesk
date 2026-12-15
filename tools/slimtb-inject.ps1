param([string]$Dll = 'C:\Users\15656\Desktop\infinitedesk\.workbuddy\slimtb\SlimTBTap.dll')
$ErrorActionPreference = 'Stop'
Add-Type -TypeDefinition @"
using System;
using System.Runtime.InteropServices;
public static class IDInject {
  [DllImport("user32.dll")] public static extern IntPtr FindWindow(string c, string n);
  [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr h, out uint pid);
  [DllImport("kernel32.dll", CharSet=CharSet.Unicode, SetLastError=true)] public static extern IntPtr LoadLibraryEx(string p, IntPtr f, uint flags);
  [DllImport("kernel32.dll", CharSet=CharSet.Ansi, SetLastError=true)] public static extern IntPtr GetProcAddress(IntPtr m, string n);
  [DllImport("kernel32.dll")] public static extern bool FreeLibrary(IntPtr m);
  public delegate int InitDiag(string conn, uint pid, string a, string dll, Guid clsid, string b);
  public static int Do(string dllPath){
    IntPtr tray=FindWindow("Shell_TrayWnd",null);
    if(tray==IntPtr.Zero) return -1;
    uint pid=0; GetWindowThreadProcessId(tray,out pid);
    IntPtr xaml=LoadLibraryEx("Windows.UI.Xaml.dll",IntPtr.Zero,0x800); // LOAD_LIBRARY_SEARCH_SYSTEM32
    if(xaml==IntPtr.Zero) return -2;
    IntPtr fn=GetProcAddress(xaml,"InitializeXamlDiagnosticsEx");
    if(fn==IntPtr.Zero){FreeLibrary(xaml);return -3;}
    var init=(InitDiag)Marshal.GetDelegateForFunctionPointer(fn,typeof(InitDiag));
    Guid clsid=new Guid("6B4A0F2D-9C3E-4E1B-8F5A-2D7C61A8E340");
    string conn="IDDiagConn"+Guid.NewGuid().ToString("N");
    int hr=init(conn,pid,null,dllPath,clsid,"");
    FreeLibrary(xaml);
    return hr;
  }
}
"@
$hr=[IDInject]::Do($Dll)
Write-Output ("InitializeXamlDiagnosticsEx hr=0x{0:X8}" -f $hr)
Start-Sleep -Seconds 3
$lp=Join-Path $env:LOCALAPPDATA 'SlimTB\tap.log'
if(Test-Path $lp){ Get-Content $lp -Tail 10 } else { Write-Output 'no log' }
