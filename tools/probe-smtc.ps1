# probe-smtc.ps1 — GSMTC 会话能力实测：起一个真播放器，读曲目 + 发控制命令
$ErrorActionPreference = 'Continue'
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8
Add-Type -AssemblyName System.Runtime.WindowsRuntime

$asTask = ([System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object {
    $_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation`1'
  })[0]
function Await($op, $type) {
  $t = $asTask.MakeGenericMethod($type).Invoke($null, @($op))
  if (-not $t.Wait(8000)) { throw 'timeout' }
  $t.Result
}
$null = [Windows.Media.Control.GlobalSystemMediaTransportControlsSessionManager, Windows.Media.Control, ContentType=WindowsRuntime]
$mgr = Await ([Windows.Media.Control.GlobalSystemMediaTransportControlsSessionManager]::RequestAsync()) ([Windows.Media.Control.GlobalSystemMediaTransportControlsSessionManager])
Write-Host ('manager ok, sessions=' + $mgr.GetSessions().Count)

$mp4 = 'C:\Users\15656\Desktop\infinitedesk\tests\test-video.mp4'
$p = Start-Process -FilePath 'C:\Program Files\Windows Media Player\wmplayer.exe' -ArgumentList ('"' + $mp4 + '"') -PassThru -ErrorAction SilentlyContinue
if (-not $p) { Write-Host 'wmplayer missing' }
Start-Sleep -Seconds 4

$sessions = $mgr.GetSessions()
Write-Host ('sessions now=' + $sessions.Count)
foreach ($s in $sessions) {
  Write-Host ('  app=' + $s.SourceAppUserModelId)
  try {
    $info = Await ($s.TryGetMediaPropertiesAsync()) ([Windows.Media.Control.GlobalSystemMediaTransportControlsSessionMediaProperties])
    Write-Host ('  title=' + $info.Title + ' | artist=' + $info.Artist + ' | album=' + $info.AlbumTitle)
  } catch { Write-Host ('  props ERR ' + $_.Exception.Message) }
  $pi = $s.GetPlaybackInfo()
  Write-Host ('  status=' + $pi.PlaybackStatus + ' canPlay=' + $pi.Controls.IsPlayEnabled + ' canPause=' + $pi.Controls.IsPauseEnabled + ' canNext=' + $pi.Controls.IsNextEnabled)
  $tl = $s.GetTimelineProperties()
  Write-Host ('  pos=' + $tl.Position.TotalSeconds + '/' + $tl.EndTime.TotalSeconds)
  $ok = $s.TryTogglePlayPauseAsync()
  Write-Host ('  toggle=' + $ok)
  Start-Sleep -Milliseconds 600
  Write-Host ('  status2=' + $s.GetPlaybackInfo().PlaybackStatus)
}
if ($p) { Start-Sleep -Milliseconds 300; Stop-Process -Id $p.Id -Force -ErrorAction SilentlyContinue }
