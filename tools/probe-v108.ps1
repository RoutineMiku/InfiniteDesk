# probe-v108.ps1 — v1.0.8 平台能力取证（一次性，不改系统）
$ErrorActionPreference = 'Continue'
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8

function Out($k, $v) { Write-Host ("{0,-28} {1}" -f $k, $v) }

'=== 1. 系统 / 显示器 ==='
$v = Get-ItemProperty 'HKLM:\SOFTWARE\Microsoft\Windows NT\CurrentVersion'
Out 'build' ($v.CurrentBuild + '.' + $v.UBR + ' ' + $v.DisplayVersion)
Add-Type -AssemblyName System.Windows.Forms
[System.Windows.Forms.Screen]::AllScreens | ForEach-Object {
  Out ('monitor ' + $_.DeviceName) ($_.Bounds.ToString() + ' primary=' + $_.Primary)
}
Out 'TranslucentTB' ((Get-Process TranslucentTB -ErrorAction SilentlyContinue | Measure-Object).Count)

'=== 2. 任务栏窗口树 ==='
Add-Type -TypeDefinition @"
using System;
using System.Text;
using System.Collections.Generic;
using System.Runtime.InteropServices;
public static class P2 {
  public delegate bool EnumProc(IntPtr h, IntPtr l);
  [DllImport("user32.dll", CharSet=CharSet.Unicode)] public static extern IntPtr FindWindow(string c, string n);
  [DllImport("user32.dll")] public static extern bool EnumWindows(EnumProc cb, IntPtr l);
  [DllImport("user32.dll")] public static extern bool EnumChildWindows(IntPtr p, EnumProc cb, IntPtr l);
  [DllImport("user32.dll", CharSet=CharSet.Unicode)] public static extern int GetClassName(IntPtr h, StringBuilder sb, int n);
  [DllImport("user32.dll", CharSet=CharSet.Unicode)] public static extern int GetWindowText(IntPtr h, StringBuilder sb, int n);
  [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr h, out RECT r);
  [DllImport("user32.dll")] public static extern bool IsWindowVisible(IntPtr h);
  [StructLayout(LayoutKind.Sequential)] public struct RECT { public int L,T,R,B; }
  public static string Cls(IntPtr h) { var sb = new StringBuilder(256); GetClassName(h, sb, 256); return sb.ToString(); }
  public static string Txt(IntPtr h) { var sb = new StringBuilder(256); GetWindowText(h, sb, 256); return sb.ToString(); }
  public static string Rect(IntPtr h) { RECT r; GetWindowRect(h, out r); return r.L + "," + r.T + "," + r.R + "," + r.B + " vis=" + IsWindowVisible(h); }
  public static List<string> Children(IntPtr p) {
    var o = new List<string>();
    EnumChildWindows(p, (h,l) => { o.Add("0x" + h.ToInt64().ToString("X") + " " + Cls(h) + " " + Rect(h)); return true; }, IntPtr.Zero);
    return o;
  }
  public static List<string> TopAll() {
    var o = new List<string>();
    EnumWindows((h,l) => { var c = Cls(h); if (c == "Progman" || c == "WorkerW" || c.Contains("Tray")) o.Add("0x" + h.ToInt64().ToString("X") + " " + c + " " + Rect(h)); return true; }, IntPtr.Zero);
    return o;
  }
}
"@
[P2]::TopAll() | ForEach-Object { Out 'top' $_ }
$tray = [P2]::FindWindow('Shell_TrayWnd', $null)
Out 'Shell_TrayWnd' ('0x' + $tray.ToInt64().ToString('X'))
[P2]::Children($tray) | ForEach-Object { Out 'child' $_ }

'=== 3. GSMTC 媒体会话（WinRT，桌面程序无包身份）==='
try {
  Add-Type -AssemblyName System.Runtime.WindowsRuntime
  $asTask = ([System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object {
      $_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation`1'
    })[0]
  function Await($op, $type) {
    $t = $asTask.MakeGenericMethod($type).Invoke($null, @($op))
    $t.Wait(8000) | Out-Null
    $t.Result
  }
  $null = [Windows.Media.Control.GlobalSystemMediaTransportControlsSessionManager, Windows.Media.Control, ContentType=WindowsRuntime]
  $mgr = Await ([Windows.Media.Control.GlobalSystemMediaTransportControlsSessionManager]::RequestAsync()) ([Windows.Media.Control.GlobalSystemMediaTransportControlsSessionManager])
  Out 'GSMTC manager' ($null -ne $mgr)
  $sessions = $mgr.GetSessions()
  Out 'sessions' $sessions.Count
  foreach ($s in $sessions) {
    $info = Await ($s.TryGetMediaPropertiesAsync()) ([Windows.Media.Control.GlobalSystemMediaTransportControlsSessionMediaProperties])
    $tl = $s.GetTimelineProperties()
    Out '  app' ($s.SourceAppUserModelId)
    Out '  title' ($info.Title + ' / ' + $info.Artist + ' / ' + $info.AlbumTitle)
    Out '  status' ($s.GetPlaybackInfo().PlaybackStatus)
    Out '  pos' ($tl.Position.ToString() + ' / ' + $tl.EndTime.ToString())
  }
} catch { Out 'GSMTC ERROR' ($_.Exception.Message) }

'=== 4. 无线电（Wi-Fi / 蓝牙 / 飞行）==='
try {
  $null = [Windows.Devices.Radios.Radio, Windows.Devices.Radios, ContentType=WindowsRuntime]
  $radios = Await ([Windows.Devices.Radios.Radio]::GetRadiosAsync()) ([System.Collections.Generic.IReadOnlyList[Windows.Devices.Radios.Radio]])
  Out 'radios' $radios.Count
  foreach ($r in $radios) { Out ('  ' + $r.Kind) ($r.Name + ' state=' + $r.State) }
  try { $acc = Await ([Windows.Devices.Radios.Radio]::RequestAccessAsync()) ([Windows.Devices.Radios.RadioAccessStatus]); Out 'radio access' $acc } catch { Out 'radio access ERR' $_.Exception.Message }
} catch { Out 'RADIO ERROR' ($_.Exception.Message) }

'=== 5. 夜间模式 CloudStore 键 ==='
$nl = 'HKCU:\Software\Microsoft\Windows\CurrentVersion\CloudStore\Store\DefaultAccount\Current\default$windows.data.bluelightreduction.bluelightreductionstate\windows.data.bluelightreduction.bluelightreductionstate'
if (Test-Path $nl) {
  $d = (Get-ItemProperty $nl).Data
  Out 'nightlight bytes' $d.Length
  Out 'nightlight[18]' ('0x' + $d[18].ToString('X2'))
  Out 'nightlight[23]' ('0x' + $d[23].ToString('X2'))
} else { Out 'nightlight key' 'MISSING' }

'=== 6. 桌面磁贴层：真子窗口可行性 ==='
$pm = [P2]::FindWindow('Progman', $null)
Out 'Progman' (([P2]::Rect($pm)))
