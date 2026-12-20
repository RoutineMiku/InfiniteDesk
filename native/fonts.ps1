# ============================================================
# InfiniteDesk - 字体美化（HKCU 用户级，无需管理员）
#
#   -Action state    读取当前系统界面字体 / 平滑方式
#   -Action list     列出系统已安装的字体族名
#   -Action apply    应用界面字体：-Family <字体名|system> -Size small|standard|large|xlarge
#                                  -Smooth cleartype|grayscale|off
#   -Action restore  还原第一次修改之前的字体与平滑设置
#
# 作用范围：Windows 界面字体（窗口标题栏、菜单、状态栏、提示、桌面图标标签）。
# 通过 SystemParametersInfo(SPI_SETNONCLIENTMETRICS) 即时生效，同时把 LOGFONT
# 二进制写进 HKCU\Control Panel\Desktop\WindowMetrics（CaptionFont / MenuFont /
# MessageFont / StatusFont / IconFont），重启后仍保留；首次修改前备份原值。
# ============================================================
param(
  [ValidateSet('state', 'list', 'apply', 'restore')][string]$Action = 'state',
  [string]$Family = 'system',
  [ValidateSet('small', 'standard', 'large', 'xlarge')][string]$Size = 'standard',
  [ValidateSet('cleartype', 'grayscale', 'off')][string]$Smooth = 'cleartype'
)

$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8

$Root     = Join-Path $env:LOCALAPPDATA 'InfiniteDesk'
$BakFile  = Join-Path $Root 'fontbackup.json'
$WM_PATH  = 'Control Panel\Desktop\WindowMetrics'
$DESK_PATH = 'Control Panel\Desktop'
$FONT_VALS = @('CaptionFont', 'SmCaptionFont', 'MenuFont', 'StatusFont', 'MessageFont', 'IconFont')

Add-Type -AssemblyName System.Drawing
Add-Type -ReferencedAssemblies System.Drawing -TypeDefinition @"
using System;
using System.Drawing;
using System.Runtime.InteropServices;

public static class IDFontKit
{
    [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
    public struct LOGFONT
    {
        public int lfHeight;
        public int lfWidth;
        public int lfEscapement;
        public int lfOrientation;
        public int lfWeight;
        public byte lfItalic;
        public byte lfUnderline;
        public byte lfStrikeOut;
        public byte lfCharSet;
        public byte lfOutPrecision;
        public byte lfClipPrecision;
        public byte lfQuality;
        public byte lfPitchAndFamily;
        [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 32)]
        public string lfFaceName;
    }

    [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
    public struct NONCLIENTMETRICS
    {
        public uint cbSize;
        public int iBorderWidth;
        public int iScrollWidth;
        public int iScrollHeight;
        public int iCaptionWidth;
        public int iCaptionHeight;
        public LOGFONT lfCaptionFont;
        public int iSmCaptionWidth;
        public int iSmCaptionHeight;
        public LOGFONT lfSmCaptionFont;
        public int iMenuWidth;
        public int iMenuHeight;
        public LOGFONT lfMenuFont;
        public LOGFONT lfStatusFont;
        public LOGFONT lfMessageFont;
        public int iPaddedBorderWidth;
    }

    [DllImport("user32.dll", CharSet = CharSet.Unicode, SetLastError = true)]
    private static extern bool SystemParametersInfo(uint action, uint param, ref NONCLIENTMETRICS ncm, uint winIni);

    [DllImport("user32.dll", CharSet = CharSet.Unicode)]
    private static extern IntPtr SendMessageTimeout(IntPtr hWnd, uint msg, UIntPtr wParam, string lParam, uint flags, uint timeout, out UIntPtr result);

    public static byte[] MakeLogFont(string face, int height, int weight, int quality)
    {
        var lf = new LOGFONT();
        lf.lfHeight = height;
        lf.lfWeight = weight;
        lf.lfCharSet = 1; /* DEFAULT_CHARSET：中文用字体自身字形，西文回退由 GDI 处理 */
        lf.lfQuality = (byte)quality;
        lf.lfFaceName = face;
        int sz = Marshal.SizeOf(typeof(LOGFONT));
        IntPtr p = Marshal.AllocHGlobal(sz);
        try
        {
            Marshal.StructureToPtr(lf, p, false);
            byte[] b = new byte[sz];
            Marshal.Copy(p, b, 0, sz);
            return b;
        }
        finally { Marshal.FreeHGlobal(p); }
    }

    private static LOGFONT ToLf(byte[] b)
    {
        if (b == null || b.Length < 28) return new LOGFONT();
        IntPtr p = Marshal.AllocHGlobal(b.Length);
        try
        {
            Marshal.Copy(b, 0, p, b.Length);
            return (LOGFONT)Marshal.PtrToStructure(p, typeof(LOGFONT));
        }
        finally { Marshal.FreeHGlobal(p); }
    }

    public static string FaceOf(byte[] b)
    {
        try { return ToLf(b).lfFaceName ?? ""; } catch (Exception) { return ""; }
    }

    public static bool ApplyBlobs(byte[] cap, byte[] smcap, byte[] menu, byte[] status, byte[] msg)
    {
        var n = new NONCLIENTMETRICS();
        n.cbSize = (uint)Marshal.SizeOf(typeof(NONCLIENTMETRICS));
        if (!SystemParametersInfo(0x29, n.cbSize, ref n, 0)) return false;
        n.lfCaptionFont = ToLf(cap);
        n.lfSmCaptionFont = ToLf(smcap);
        n.lfMenuFont = ToLf(menu);
        n.lfStatusFont = ToLf(status);
        n.lfMessageFont = ToLf(msg);
        return SystemParametersInfo(0x2A, n.cbSize, ref n, 3);
    }

    public static void Broadcast()
    {
        UIntPtr r;
        SendMessageTimeout((IntPtr)0xffff, 0x001A, UIntPtr.Zero, "WindowMetrics", 2, 2500, out r);
        SendMessageTimeout((IntPtr)0xffff, 0x001A, UIntPtr.Zero, "Fonts", 2, 2500, out r);
    }
}
"@

function Write-Json($obj) { $obj | ConvertTo-Json -Compress -Depth 6 }

function Get-FontBlob([string]$name) {
  $k = [Microsoft.Win32.Registry]::CurrentUser.OpenSubKey($WM_PATH, $false)
  if (-not $k) { return $null }
  try {
    $v = $k.GetValue($name, $null, [Microsoft.Win32.RegistryValueOptions]::DoNotExpandEnvironmentNames)
    if ($v -is [byte[]]) { return $v }
    return $null
  } finally { $k.Close() }
}

function Set-FontBlob([string]$name, $bytes) {
  $k = [Microsoft.Win32.Registry]::CurrentUser.CreateSubKey($WM_PATH)
  try {
    if ($null -eq $bytes) { $k.DeleteValue($name, $false) }
    else { $k.SetValue($name, [byte[]]$bytes, [Microsoft.Win32.RegistryValueKind]::Binary) }
  } finally { $k.Close() }
}

function Get-InstalledFamilies {
  $c = New-Object System.Drawing.Text.InstalledFontCollection
  $names = @()
  foreach ($f in $c.Families) { $names += $f.Name }
  return ($names | Sort-Object -Unique)
}

function Resolve-Family([string]$want) {
  if (-not $want -or $want -eq 'system') {
    # 系统默认：中文 Windows 的界面字体是微软雅黑 UI，其它语言是 Segoe UI
    if ((Get-UICulture).Name -like 'zh*') { return 'Microsoft YaHei UI' }
    return 'Segoe UI'
  }
  $all = Get-InstalledFamilies
  $hit = $all | Where-Object { $_ -ieq $want } | Select-Object -First 1
  if ($hit) { return [string]$hit }
  return $null
}

function Get-SmoothNames {
  $k = [Microsoft.Win32.Registry]::CurrentUser.OpenSubKey($DESK_PATH, $false)
  $fs = $null; $fst = $null
  if ($k) {
    try { $fs = $k.GetValue('FontSmoothing'); $fst = $k.GetValue('FontSmoothingType') } finally { $k.Close() }
  }
  $s = [string]$fs
  $t = 0
  if ($null -ne $fst) { try { $t = [int]$fst } catch { } }
  if ($s -ne '2') { return 'off' }
  if ($t -eq 2) { return 'cleartype' }
  return 'grayscale'
}

try {
  switch ($Action) {
    'list' {
      $names = @(Get-InstalledFamilies)
      Write-Json @{ ok = $true; fonts = $names }
    }

    'state' {
      $cur = ''
      $blob = Get-FontBlob 'MessageFont'
      if ($blob) { $cur = [IDFontKit]::FaceOf($blob) }
      Write-Json @{ ok = $true; family = $cur; smooth = (Get-SmoothNames); pending = (Test-Path -LiteralPath $BakFile) }
    }

    'apply' {
      $asked = $Family
      $face = Resolve-Family $Family
      $fallback = $false
      if (-not $face) {
        # 预设里写的字体本机没装时退回系统默认字体，不让整套预设因此失败
        $face = Resolve-Family 'system'
        $fallback = $true
      }
      if (-not $face) { Write-Json @{ ok = $false; error = 'font-missing'; family = $Family }; break }
      if (-not (Test-Path -LiteralPath $Root)) { New-Item -ItemType Directory -Path $Root -Force | Out-Null }
      if (-not (Test-Path -LiteralPath $BakFile)) {
        $bf = @{}
        foreach ($n in $FONT_VALS) {
          $b = Get-FontBlob $n
          if ($null -eq $b) { $bf[$n] = $null } else { $bf[$n] = [Convert]::ToBase64String($b) }
        }
        $dk = [Microsoft.Win32.Registry]::CurrentUser.OpenSubKey($DESK_PATH, $false)
        $fsRaw = $null; $fstRaw = $null
        if ($dk) { try { $fsRaw = $dk.GetValue('FontSmoothing', $null); $fstRaw = $dk.GetValue('FontSmoothingType', $null) } finally { $dk.Close() } }
        $bak = @{ v = 1; fonts = $bf; FontSmoothing = $(if ($null -eq $fsRaw) { $null } else { [string]$fsRaw }); FontSmoothingType = $(if ($null -eq $fstRaw) { $null } else { [int]$fstRaw }) }
        [System.IO.File]::WriteAllText($BakFile, ($bak | ConvertTo-Json -Depth 6), (New-Object System.Text.UTF8Encoding($false)))
      }
      $sz = @{
        small    = @{ cap = 11; body = 11 }
        standard = @{ cap = 11; body = 12 }
        large    = @{ cap = 13; body = 14 }
        xlarge   = @{ cap = 14; body = 16 }
      }[$Size]
      $q = @{ cleartype = 5; grayscale = 4; off = 3 }[$Smooth]
      $capB   = [IDFontKit]::MakeLogFont($face, (-1 * $sz.cap), 400, $q)
      $smB    = [IDFontKit]::MakeLogFont($face, (-1 * $sz.cap), 400, $q)
      $menuB  = [IDFontKit]::MakeLogFont($face, (-1 * $sz.body), 400, $q)
      $statB  = [IDFontKit]::MakeLogFont($face, (-1 * $sz.body), 400, $q)
      $msgB   = [IDFontKit]::MakeLogFont($face, (-1 * $sz.body), 400, $q)
      $iconB  = [IDFontKit]::MakeLogFont($face, (-1 * $sz.body), 400, $q)
      Set-FontBlob 'CaptionFont' $capB
      Set-FontBlob 'SmCaptionFont' $smB
      Set-FontBlob 'MenuFont' $menuB
      Set-FontBlob 'StatusFont' $statB
      Set-FontBlob 'MessageFont' $msgB
      Set-FontBlob 'IconFont' $iconB
      # 平滑方式：FontSmoothing=2 开启，FontSmoothingType 2=ClearType 1=标准(灰度)
      $dk = [Microsoft.Win32.Registry]::CurrentUser.CreateSubKey($DESK_PATH)
      try {
        $dk.SetValue('FontSmoothing', $(if ($Smooth -eq 'off') { '0' } else { '2' }), [Microsoft.Win32.RegistryValueKind]::String)
        $dk.SetValue('FontSmoothingType', $(if ($Smooth -eq 'cleartype') { 2 } else { 1 }), [Microsoft.Win32.RegistryValueKind]::DWord)
      } finally { $dk.Close() }
      $spi = [IDFontKit]::ApplyBlobs($capB, $smB, $menuB, $statB, $msgB)
      [IDFontKit]::Broadcast()
      Write-Json @{ ok = $true; family = $face; asked = $asked; fallback = $fallback; size = $Size; smooth = $Smooth; applied = $true; live = [bool]$spi }
    }

    'restore' {
      if (-not (Test-Path -LiteralPath $BakFile)) { Write-Json @{ ok = $true; restored = $false }; break }
      $bak = Get-Content -LiteralPath $BakFile -Raw -Encoding UTF8 | ConvertFrom-Json
      $blobs = @{}
      foreach ($n in $FONT_VALS) {
        $b64 = $null
        if ($bak.fonts -and $bak.fonts.PSObject.Properties[$n]) { $b64 = [string]$bak.fonts.$n }
        if ($b64) { $bytes = [Convert]::FromBase64String($b64); Set-FontBlob $n $bytes; $blobs[$n] = $bytes }
        else { Set-FontBlob $n $null; $blobs[$n] = $null }
      }
      $dk = [Microsoft.Win32.Registry]::CurrentUser.CreateSubKey($DESK_PATH)
      try {
        if ($null -ne $bak.FontSmoothing) { $dk.SetValue('FontSmoothing', [string]$bak.FontSmoothing, [Microsoft.Win32.RegistryValueKind]::String) } else { $dk.DeleteValue('FontSmoothing', $false) }
        if ($null -ne $bak.FontSmoothingType) { $dk.SetValue('FontSmoothingType', [int]$bak.FontSmoothingType, [Microsoft.Win32.RegistryValueKind]::DWord) } else { $dk.DeleteValue('FontSmoothingType', $false) }
      } finally { $dk.Close() }
      $def = [IDFontKit]::MakeLogFont('Segoe UI', -12, 400, 5)
      $capB = if ($blobs['CaptionFont']) { $blobs['CaptionFont'] } else { $def }
      $smB = if ($blobs['SmCaptionFont']) { $blobs['SmCaptionFont'] } else { $def }
      $mb = if ($blobs['MenuFont']) { $blobs['MenuFont'] } else { $def }
      $sb = if ($blobs['StatusFont']) { $blobs['StatusFont'] } else { $def }
      $msb = if ($blobs['MessageFont']) { $blobs['MessageFont'] } else { $def }
      $spi = [IDFontKit]::ApplyBlobs($capB, $smB, $mb, $sb, $msb)
      [IDFontKit]::Broadcast()
      Remove-Item -LiteralPath $BakFile -Force -ErrorAction SilentlyContinue
      Write-Json @{ ok = $true; restored = $true; live = [bool]$spi }
    }
  }
} catch {
  Write-Json @{ ok = $false; error = [string]$_.Exception.Message }
}
