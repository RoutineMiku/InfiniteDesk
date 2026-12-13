# ============================================================
#  handles.ps1 — 真实检测「哪些进程占着这个文件」并结束它们
# ------------------------------------------------------------
#  用 Windows 自带的 Restart Manager（rstrtmgr.dll）：
#  不装第三方工具、不需要管理员权限，就能列出占用文件的进程。
#
#    -Action scan -Paths "a.txt|b.txt"
#         → {ok:true,items:[{path,procs:[{pid,name}]}]}
#    -Action kill -Paths "a.txt" -PidList "123|456"
#         → {ok:true,killed:[123],failed:[]}
#
#  kill 会先重新扫一遍 Paths，确认 pid 真的占着这些文件才动手，
#  避免误杀无关进程；确认不了的进 failed。
#
#  说明：powershell -File 调用时，同名数组参数只会接住一个值，
#  所以多值统一用 '|' 分隔（Windows 文件名不允许 '|'，安全）。
#  直接在 PowerShell 里调用则可以用数组语法：-Paths a,b -Pids 1,2。
#
#  输出：单行 JSON；出错也是 JSON（ok:false + error），不抛栈。
# ============================================================
param(
  [ValidateSet('scan','kill')][string]$Action = 'scan',
  [string[]]$Paths,
  [int[]]$Pids,
  [string]$PidList = ''
)

$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8

$MAX_PATH_LEN = 1024
$MAX_PATHS   = 50
$MAX_PIDS    = 200
$MAX_PID     = 4194304   # Windows PID 上限 2^22

function Emit($obj) {
  [Console]::Out.WriteLine(($obj | ConvertTo-Json -Compress -Depth 6))
  [Console]::Out.Flush()
}
function Fail([string]$msg) {
  Emit ([pscustomobject]@{ ok = $false; error = $msg })
  exit 0
}

# ---------------- Restart Manager（rstrtmgr.dll） ----------------
if (-not ('IDRm' -as [type])) {
Add-Type -Language CSharp @'
using System;
using System.Collections.Generic;
using System.Runtime.InteropServices;

public class IDRmProc {
  public int Pid;
  public string Name;
}

public class IDRm {
  public const int ERROR_MORE_DATA = 234;
  public const int CCH_RM_MAX_APP_NAME = 255;
  public const int CCH_RM_MAX_SVC_NAME = 63;

  public enum RM_APP_TYPE {
    RmUnknownApp = 0, RmMainWindow = 1, RmOtherWindow = 2,
    RmService = 3, RmExplorer = 4, RmConsole = 5, RmCritical = 1000
  }

  [StructLayout(LayoutKind.Sequential)]
  public struct RM_UNIQUE_PROCESS {
    public int dwProcessId;
    public System.Runtime.InteropServices.ComTypes.FILETIME ProcessStartTime;
  }

  [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
  public struct RM_PROCESS_INFO {
    public RM_UNIQUE_PROCESS Process;
    [MarshalAs(UnmanagedType.ByValTStr, SizeConst = CCH_RM_MAX_APP_NAME + 1)]
    public string strAppName;
    [MarshalAs(UnmanagedType.ByValTStr, SizeConst = CCH_RM_MAX_SVC_NAME + 1)]
    public string strServiceShortName;
    public RM_APP_TYPE ApplicationType;
    public uint AppStatus;
    public uint TSSessionId;
    [MarshalAs(UnmanagedType.Bool)]
    public bool bRestartable;
  }

  [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
  public struct RM_REBOOT_REASON {
    public int dwRebootReasons;
    [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 256)]
    public string strRebootReasons;
  }

  [DllImport("rstrtmgr.dll", CharSet = CharSet.Unicode)]
  static extern int RmStartSession(out uint pSessionHandle, int dwSessionFlags, string strSessionKey);

  [DllImport("rstrtmgr.dll")]
  static extern int RmEndSession(uint pSessionHandle);

  [DllImport("rstrtmgr.dll", CharSet = CharSet.Unicode)]
  static extern int RmRegisterResources(uint pSessionHandle, uint nFiles,
    [MarshalAs(UnmanagedType.LPArray, ArraySubType = UnmanagedType.LPWStr)] string[] rgsFilenames,
    uint nApplications, RM_UNIQUE_PROCESS[] rgApplications,
    uint nServices, [MarshalAs(UnmanagedType.LPArray, ArraySubType = UnmanagedType.LPWStr)] string[] rgsServiceNames,
    uint nRebootReasons, RM_REBOOT_REASON[] rgRebootReasons);

  [DllImport("rstrtmgr.dll")]
  static extern int RmGetList(uint dwSessionHandle, out uint pnProcInfoNeeded, ref uint pnProcInfo,
    [In, Out] RM_PROCESS_INFO[] rgAffectedApps, ref uint lpdwRebootReasons);

  /// 列出占用给定文件的进程；出错时通过 error 返回原因。
  public static List<IDRmProc> Scan(string[] files, out string error) {
    error = null;
    var list = new List<IDRmProc>();
    if (files == null || files.Length == 0) { error = "no-files"; return list; }

    uint handle;
    string key = Guid.NewGuid().ToString("N");
    if (key.Length > 32) key = key.Substring(0, 32);
    int rc = RmStartSession(out handle, 0, key);
    if (rc != 0) { error = "RmStartSession:" + rc; return list; }
    try {
      rc = RmRegisterResources(handle, (uint)files.Length, files, 0, null, 0, null, 0, null);
      if (rc != 0) { error = "RmRegisterResources:" + rc; return list; }

      uint needed = 0, count = 0, reasons = 0;
      // 第一次调用：只问「要几个」，rmAffectedApps 传 NULL
      rc = RmGetList(handle, out needed, ref count, null, ref reasons);
      if (rc == ERROR_MORE_DATA) {
        if (needed > 0) {
          var arr = new RM_PROCESS_INFO[needed];
          count = needed;
          uint needed2 = needed;
          // 第二次调用：拿真正的数据
          rc = RmGetList(handle, out needed2, ref count, arr, ref reasons);
          if (rc != 0) { error = "RmGetList:" + rc; return list; }
          int n = (int)Math.Min((uint)arr.Length, needed2);
          for (int i = 0; i < n; i++) {
            RM_PROCESS_INFO pi = arr[i];
            list.Add(new IDRmProc {
              Pid = pi.Process.dwProcessId,
              Name = pi.strAppName == null ? "" : pi.strAppName
            });
          }
        }
      } else if (rc != 0) {
        error = "RmGetList:" + rc;
        return list;
      }
      return list;
    } finally {
      RmEndSession(handle);
    }
  }
}
'@
}

# ---------------- 参数整理与校验 ----------------
$files = @()
foreach ($raw in @($Paths)) {
  if ($null -eq $raw) { continue }
  foreach ($one in ([string]$raw -split '\|')) {
    $t = $one.Trim()
    if ($t) { $files += $t }
  }
}
if ($files.Count -gt $MAX_PATHS) { Fail 'bad-paths' }
foreach ($f in $files) {
  if ($f.Length -gt $MAX_PATH_LEN) { Fail 'bad-paths' }
  if ($f.IndexOf([char]0) -ge 0) { Fail 'bad-paths' }
  if (-not (Test-Path -LiteralPath $f)) { Fail 'path-missing' }
}

$pids = @()
foreach ($p in @($Pids)) {
  if ($null -eq $p) { continue }
  $pids += [int]$p
}
if ($PidList) {
  foreach ($one in ($PidList -split '\|')) {
    $t = $one.Trim()
    if (-not $t) { continue }
    $n = 0
    if (-not [int]::TryParse($t, [ref]$n)) { Fail 'bad-pids' }
    $pids += $n
  }
}
$pids = @($pids | Select-Object -Unique)
if ($pids.Count -gt $MAX_PIDS) { Fail 'bad-pids' }
foreach ($p in $pids) {
  if ($p -le 0 -or $p -gt $MAX_PID) { Fail 'bad-pids' }
}

# 进程名：Restart Manager 给的是服务名/短名，能拿到真实 exe 名更好
function Resolve-ProcName([int]$targetPid, [string]$rmName) {
  if ($rmName -and $rmName -match '\.exe$') { return $rmName }
  $live = ''
  try {
    $gp = Get-Process -Id $targetPid -ErrorAction Stop
    if ($gp.ProcessName) {
      $live = $gp.ProcessName
      if ($live -notmatch '\.exe$') { $live = $live + '.exe' }
    }
  } catch { }
  if ($live) { return $live }
  if ($rmName) { return $rmName }
  return ('pid:' + $targetPid)
}

function Scan-File([string]$file) {
  $err = $null
  $res = [IDRm]::Scan([string[]]@($file), [ref]$err)
  if ($err) { Fail $err }
  $out = @()
  foreach ($p in $res) {
    $out += [pscustomobject]@{
      pid  = [int]$p.Pid
      name = (Resolve-ProcName ([int]$p.Pid) $p.Name)
    }
  }
  return @($out)
}

# ---------------- scan：列出每个文件被谁占着 ----------------
if ($Action -eq 'scan') {
  if ($files.Count -eq 0) { Fail 'bad-paths' }
  $items = @()
  foreach ($f in $files) {
    $items += [pscustomobject]@{ path = $f; procs = @(Scan-File $f) }
  }
  Emit ([pscustomobject]@{ ok = $true; items = @($items) })
  exit 0
}

# ---------------- kill：先复核占用，再结束进程 ----------------
if ($files.Count -eq 0) { Fail 'bad-paths' }
if ($pids.Count -eq 0) { Fail 'bad-pids' }

# 复核：这些 pid 到底占没占着这些文件
$holders = @{}
foreach ($f in $files) {
  foreach ($p in (Scan-File $f)) {
    $k = [int]$p.pid
    if ($holders.ContainsKey($k)) { $holders[$k] = $holders[$k] + 1 } else { $holders[$k] = 1 }
  }
}

$killed = @()
$failed = @()
foreach ($target in $pids) {
  $alive = $true
  try { Get-Process -Id $target -ErrorAction Stop | Out-Null } catch { $alive = $false }
  # 已经退出的进程不占文件，目的已达成
  if (-not $alive) { $killed += $target; continue }
  # 复核不通过 → 不动它，避免误杀
  if (-not $holders.ContainsKey($target)) { $failed += $target; continue }
  try {
    Stop-Process -Id $target -Force -ErrorAction Stop
  } catch {
    $failed += $target
    continue
  }
  $gone = $false
  for ($i = 0; $i -lt 25; $i++) {
    Start-Sleep -Milliseconds 100
    try { Get-Process -Id $target -ErrorAction Stop | Out-Null } catch { $gone = $true; break }
  }
  if ($gone) { $killed += $target } else { $failed += $target }
}
Emit ([pscustomobject]@{ ok = $true; killed = @($killed); failed = @($failed) })
exit 0
