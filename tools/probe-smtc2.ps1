# probe-smtc2.ps1 — GSMTC 实测 v2：确认会话读取与控制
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
$s0 = @($mgr.GetSessions())
Write-Host ('manager ok, sessions=' + $s0.Count)

$exe = 'C:\Program Files\Windows Media Player\wmplayer.exe'
$p = Start-Process -FilePath $exe -ArgumentList '/play', '"C:\Users\15656\Desktop\infinitedesk\tests\test-video.mp4"' -PassThru -ErrorAction SilentlyContinue
Write-Host ('wmplayer started=' + ($null -ne $p))
Start-Sleep -Seconds 5
if ($p) { Write-Host ('alive=' + (-not $p.HasExited)) }

$sessions = @($mgr.GetSessions())
Write-Host ('sessions now=' + $sessions.Count)
foreach ($s in $sessions) {
  Write-Host ('  app=' + $s.SourceAppUserModelId)
  try {
    $info = Await ($s.TryGetMediaPropertiesAsync()) ([Windows.Media.Control.GlobalSystemMediaTransportControlsSessionMediaProperties])
    Write-Host ('  title=' + $info.Title + ' | artist=' + $info.Artist)
  } catch { Write-Host ('  props ERR ' + $_.Exception.Message) }
  $pi = $s.GetPlaybackInfo()
  Write-Host ('  status=' + $pi.PlaybackStatus + ' play=' + $pi.Controls.IsPlayEnabled + ' pause=' + $pi.Controls.IsPauseEnabled)
  $tl = $s.GetTimelineProperties()
  Write-Host ('  pos=' + [math]::Round($tl.Position.TotalSeconds,1) + '/' + [math]::Round($tl.EndTime.TotalSeconds,1))
}
if ($p -and -not $p.HasExited) { Stop-Process -Id $p.Id -Force -ErrorAction SilentlyContinue }
