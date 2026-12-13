# IME switch via TSF vtable (no IID dependency)
param(
  [ValidateSet('pinyin', 'wubi', 'active')][string]$To = 'wubi'
)
$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8

Add-Type -TypeDefinition @"
using System;
using System.Runtime.InteropServices;

public static class TsfVtable {
  [ComImport, Guid("33C53A50-F456-4884-B049-85FD643ECFED")]
  class TF_InputProcessorProfiles { }

  [UnmanagedFunctionPointer(CallingConvention.StdCall)]
  delegate int ActivateProfile(IntPtr self, IntPtr hWnd, ref Guid rclsid, ref Guid guidProfile);

  [UnmanagedFunctionPointer(CallingConvention.StdCall)]
  delegate int GetActive(IntPtr self, ref Guid rclsid, out short langid, out Guid guidProfile);



public static string QI(string iidStr) {
  object o = new TF_InputProcessorProfiles();
  IntPtr pUnk = Marshal.GetIUnknownForObject(o);
  try {
    Guid iid = new Guid(iidStr);
    IntPtr pItf = IntPtr.Zero;
    int hr = Marshal.QueryInterface(pUnk, ref iid, out pItf);
    if (pItf != IntPtr.Zero) Marshal.Release(pItf);
    return iidStr + " hr=0x" + hr.ToString("X8");
  } finally { Marshal.Release(pUnk); }
}

  public static string Switch(string clsidStr, string profileStr) {
    Guid clsid = new Guid(clsidStr);
    Guid profile = new Guid(profileStr);
    object o = new TF_InputProcessorProfiles();
    IntPtr pUnk = Marshal.GetIUnknownForObject(o);
    try {
      IntPtr vtbl = Marshal.ReadIntPtr(pUnk);
      IntPtr slot3 = Marshal.ReadIntPtr(vtbl, 2 * IntPtr.Size);
      var fn = (ActivateProfile)Marshal.GetDelegateForFunctionPointer(slot3, typeof(ActivateProfile));
      int hr = fn(pUnk, IntPtr.Zero, ref clsid, ref profile);
      return "activate hr=0x" + hr.ToString("X8");
    } finally { Marshal.Release(pUnk); }
  }

  public static string Active(string clsidStr) {
    Guid clsid = new Guid(clsidStr);
    object o = new TF_InputProcessorProfiles();
    IntPtr pUnk = Marshal.GetIUnknownForObject(o);
    try {
      IntPtr vtbl = Marshal.ReadIntPtr(pUnk);
      IntPtr slot4 = Marshal.ReadIntPtr(vtbl, 3 * IntPtr.Size);
      var fn = (GetActive)Marshal.GetDelegateForFunctionPointer(slot4, typeof(GetActive));
      short langid; Guid profile;
      int hr = fn(pUnk, ref clsid, out langid, out profile);
      return "active hr=0x" + hr.ToString("X8") + " langid=0x" + langid.ToString("X4") + " profile=" + profile.ToString().ToUpper();
    } finally { Marshal.Release(pUnk); }
  }
}
"@

$PINYIN_CLSID = '{81D4E9C9-1D3B-41BC-9E6C-4B40BF79E35E}'
$PINYIN_PROF  = '{FA550B04-5AD7-411F-A5AC-CA038EC515D7}'
$WUBI_CLSID   = '{6A498709-E00B-4C45-A018-8F9E4081AE40}'
$WUBI_PROF    = '{82590C13-F4DD-44F4-BA1D-8667246FDF8E}'

if ($To -eq 'active') {
  Write-Output ([TsfVtable]::QI('{33C53BF8-6D19-4E0F-91BF-E32C6AA25D55}'))
  Write-Output ([TsfVtable]::QI('{71C0543E-6095-4C4B-B58E-3C3FB8F0B5C4}'))
  Write-Output ([TsfVtable]::QI('{33C53A50-F456-4884-B049-85FD643ECFED}'))
  Write-Output ([TsfVtable]::QI('{B5F8FB3B-393F-4F7C-84CB-504924C2705A}'))
  exit 0
}
if ($To -eq 'wubi') {
  Write-Output ([TsfVtable]::Switch($WUBI_CLSID, $WUBI_PROF))
} else {
  Write-Output ([TsfVtable]::Switch($PINYIN_CLSID, $PINYIN_PROF))
}
Write-Output ("pinyin: " + [TsfVtable]::Active($PINYIN_CLSID))
Write-Output ("wubi:   " + [TsfVtable]::Active($WUBI_CLSID))
