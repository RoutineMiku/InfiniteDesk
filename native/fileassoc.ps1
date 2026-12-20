# ============================================================
# InfiniteDesk - 文件关联注册（把本软件登记为视频 / 压缩包的打开方式）
# ------------------------------------------------------------
# 只写 HKCU，不需要管理员权限，也不碰 HKLM。
# Windows 8 起 UserChoice 带哈希保护，第三方程序无法静默篡改默认程序；
# 所以这里做的是「把 InfiniteDesk 登记进系统的『打开方式』列表」，
# 用户仍可在「打开方式 → 选择其他应用」里一键设为默认，或右键文件设置。
#
# 用法：
#   fileassoc.ps1 -Action status
#   fileassoc.ps1 -Action set -Kind video -App "<InfiniteDesk.exe 路径>"
#   fileassoc.ps1 -Action set -Kind archive -App "<exe 路径>"
#   fileassoc.ps1 -Action remove -Kind video|archive
#   fileassoc.ps1 -Action removeall
# ============================================================
param(
  [Parameter(Mandatory=$true)]
  [ValidateSet('status','set','remove','removeall')][string]$Action = 'status',
  [ValidateSet('video','archive')][string]$Kind = 'video',
  [string]$App = ''
)

$ErrorActionPreference = 'Stop'
try { [Console]::OutputEncoding = [System.Text.Encoding]::UTF8 } catch { }

$ROOT = 'HKCU:\Software\Classes'
$VIDEO_PROG = 'InfiniteDesk.Video'
$ARCHIVE_PROG = 'InfiniteDesk.Archive'
$VIDEO_EXTS = @('.mp4','.m4v','.mkv','.webm','.mov','.avi','.wmv','.flv','.ts','.ogv','.mpg','.mpeg','.3gp','.rmvb','.rm','.m2ts','.vob','.divx','.f4v','.mts','.asf')
$ARCHIVE_EXTS = @('.zip','.7z','.rar','.tar','.tgz','.gz')

function Output($o) { $o | ConvertTo-Json -Compress -Depth 6 }

function ProgOf([string]$k) { if ($k -eq 'archive') { return $ARCHIVE_PROG } else { return $VIDEO_PROG } }
function ExtsOf([string]$k) { if ($k -eq 'archive') { return $ARCHIVE_EXTS } else { return $VIDEO_EXTS } }
function FlagOf([string]$k) { if ($k -eq 'archive') { return '--popup=archive' } else { return '--popup=video' } }

function NotifyShell {
  try {
    Add-Type -Namespace Id -Name Assoc -MemberDefinition @'
[System.Runtime.InteropServices.DllImport("shell32.dll")]
public static extern void SHChangeNotify(int eventId, uint flags, System.IntPtr item1, System.IntPtr item2);
'@
    [Id.Assoc]::SHChangeNotify(0x08000000, 0x0000, [IntPtr]::Zero, [IntPtr]::Zero)
  } catch { }
}

function RegRoute([string]$prog) {
  $p = Join-Path $ROOT $prog
  if (-not (Test-Path -LiteralPath $p)) { return $null }
  $cmd = (Get-ItemProperty -LiteralPath (Join-Path $p 'shell\open\command') -Name '(default)' -ErrorAction SilentlyContinue).'(default)'
  return [string]$cmd
}

function StatusOf([string]$k) {
  $prog = ProgOf $k
  $route = RegRoute $prog
  $registered = -not [string]::IsNullOrWhiteSpace($route)
  $exts = @(ExtsOf $k)
  $linked = 0
  foreach ($e in $exts) {
    $ow = Join-Path (Join-Path $ROOT $e) 'OpenWithProgids'
    if (Test-Path -LiteralPath $ow) {
      $v = Get-ItemProperty -LiteralPath $ow -ErrorAction SilentlyContinue
      if ($v -and $v.PSObject.Properties.Name -contains $prog) { $linked++ }
    }
  }
  return [pscustomobject]@{
    kind = $k
    progId = $prog
    registered = $registered
    command = [string]$route
    extensions = $exts.Count
    linked = $linked
  }
}

try {
  switch ($Action) {
    'status' {
      Output ([pscustomobject]@{ ok=$true; video=(StatusOf 'video'); archive=(StatusOf 'archive') })
      exit 0
    }
    'set' {
      if (-not $App -or -not (Test-Path -LiteralPath $App)) { throw 'app-not-found' }
      $exe = (Resolve-Path -LiteralPath $App).Path
      $prog = ProgOf $Kind
      $flag = FlagOf $Kind
      $label = if ($Kind -eq 'archive') { 'InfiniteDesk 解压缩' } else { 'InfiniteDesk 视频播放器' }

      $base = Join-Path $ROOT $prog
      if (-not (Test-Path -LiteralPath $base)) { New-Item -Path $base -Force | Out-Null }
      Set-ItemProperty -LiteralPath $base -Name '(default)' -Value $label
      # 只有这一个 ProgID 不该出现在「打开方式」列表里时，NoOpenWith 才需要；
      # 我们要它出现，所以不写 NoOpenWith。
      Remove-ItemProperty -LiteralPath $base -Name 'NoOpenWith' -ErrorAction SilentlyContinue

      $cmdDir = Join-Path $base 'shell\open\command'
      if (-not (Test-Path -LiteralPath $cmdDir)) { New-Item -Path $cmdDir -Force | Out-Null }
      $quoted = '"' + $exe + '" ' + $flag + ' --path="%1"'
      Set-ItemProperty -LiteralPath $cmdDir -Name '(default)' -Value $quoted

      foreach ($e in (ExtsOf $Kind)) {
        $ek = Join-Path $ROOT $e
        if (-not (Test-Path -LiteralPath $ek)) { New-Item -Path $ek -Force | Out-Null }
        $ow = Join-Path $ek 'OpenWithProgids'
        if (-not (Test-Path -LiteralPath $ow)) { New-Item -Path $ow -Force | Out-Null }
        New-ItemProperty -LiteralPath $ow -Name $prog -PropertyType String -Value '' -Force | Out-Null
      }
      NotifyShell
      Output ([pscustomobject]@{ ok=$true; kind=$Kind; progId=$prog; command=$quoted; extensions=(ExtsOf $Kind).Count })
      exit 0
    }
    'remove' {
      $prog = ProgOf $Kind
      Remove-Item -LiteralPath (Join-Path $ROOT $prog) -Recurse -Force -ErrorAction SilentlyContinue
      foreach ($e in (ExtsOf $Kind)) {
        $ow = Join-Path (Join-Path $ROOT $e) 'OpenWithProgids'
        if (Test-Path -LiteralPath $ow) {
          Remove-ItemProperty -LiteralPath $ow -Name $prog -ErrorAction SilentlyContinue
        }
      }
      NotifyShell
      Output ([pscustomobject]@{ ok=$true; kind=$Kind; removed=$prog })
      exit 0
    }
    'removeall' {
      foreach ($k in @('video','archive')) {
        $prog = ProgOf $k
        Remove-Item -LiteralPath (Join-Path $ROOT $prog) -Recurse -Force -ErrorAction SilentlyContinue
        foreach ($e in (ExtsOf $k)) {
          $ow = Join-Path (Join-Path $ROOT $e) 'OpenWithProgids'
          if (Test-Path -LiteralPath $ow) {
            Remove-ItemProperty -LiteralPath $ow -Name $prog -ErrorAction SilentlyContinue
          }
        }
      }
      NotifyShell
      Output ([pscustomobject]@{ ok=$true; removed=@($VIDEO_PROG,$ARCHIVE_PROG) })
      exit 0
    }
  }
} catch {
  Output ([pscustomobject]@{ ok=$false; error=([string]$_.Exception.Message) })
  exit 0
}
