# 实验：TSF ActivateLanguageProfile 实时切换 拼音/五笔
param(
  [ValidateSet('pinyin', 'wubi')][string]$To = 'wubi'
)
$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8

Add-Type -TypeDefinition @"
using System;
using System.Runtime.InteropServices;

public static class TsfSwitch {
  [ComImport, Guid("33C53A50-F456-4884-B049-85FD643ECFED")]
  class TF_InputProcessorProfiles { }

  [ComImport, Guid("33C53BF8-6D19-4E0F-91BF-E32C6AA25D55"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
  public interface ITfInputProcessorProfiles {
    [PreserveSig] int ActivateLanguageProfile(IntPtr hWnd, ref Guid rclsid, ref Guid guidProfile);
    [PreserveSig] int GetActiveLanguageProfile(ref Guid rclsid, out short langid, out Guid guidProfile);
  }

  public static string Switch(string clsidStr, string profileStr) {
    Guid clsid = new Guid(clsidStr);
    Guid profile = new Guid(profileStr);
    object o = new TF_InputProcessorProfiles();
    ITfInputProcessorProfiles itf = (ITfInputProcessorProfiles)o;
    int hr = itf.ActivateLanguageProfile(IntPtr.Zero, ref clsid, ref profile);
    return "hr=0x" + hr.ToString("X8");
  }

  public static string Active(string clsidStr) {
    Guid clsid = new Guid(clsidStr);
    object o = new TF_InputProcessorProfiles();
    ITfInputProcessorProfiles itf = (ITfInputProcessorProfiles)o;
    short langid; Guid profile;
    int hr = itf.GetActiveLanguageProfile(ref clsid, out langid, out profile);
    return "hr=0x" + hr.ToString("X8") + " langid=0x" + langid.ToString("X4") + " profile=" + profile.ToString().ToUpper();
  }
}
"@

$PINYIN_CLSID = '{81D4E9C9-1D3B-41BC-9E6C-4B40BF79E35E}'
$PINYIN_PROF  = '{FA550B04-5AD7-411F-A5AC-CA038EC515D7}'
$WUBI_CLSID   = '{6A498709-E00B-4C45-A018-8F9E4081AE40}'
$WUBI_PROF    = '{82590C13-F4DD-44F4-BA1D-8667246FDF8E}'

if ($To -eq 'wubi') {
  Write-Output ([TsfSwitch]::Switch($WUBI_CLSID, $WUBI_PROF))
} else {
  Write-Output ([TsfSwitch]::Switch($PINYIN_CLSID, $PINYIN_PROF))
}
Write-Output ("active-pinyin: " + [TsfSwitch]::Active($PINYIN_CLSID))
