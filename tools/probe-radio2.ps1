# Probe: WinRT Radio (Wi-Fi / Bluetooth / airplane) via Windows PowerShell 5.1 async interop
$ErrorActionPreference = 'Continue'

Add-Type -AssemblyName System.Runtime.WindowsRuntime | Out-Null

function Await($op, $resultType) {
  $asTask = ([System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object {
    $_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and
    $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation`1'
  })[0]
  $t = $asTask.MakeGenericMethod($resultType).Invoke($null, @($op))
  $t.Wait(-1) | Out-Null
  $t.Result
}

try {
  [Windows.Devices.Radios.Radio, Windows.Devices.Radios, ContentType=WindowsRuntime] | Out-Null
  $radios = Await ([Windows.Devices.Radios.Radio]::GetRadiosAsync()) ([Windows.Devices.Radios.Radio[]])
  Write-Host ("radios = " + @($radios).Count)
  foreach ($r in @($radios)) {
    Write-Host ("  kind={0} name={1} state={2}" -f $r.Kind, $r.Name, $r.State)
  }
} catch {
  Write-Host ("GetRadios ERR: " + $_.Exception.GetType().Name + " :: " + $_.Exception.Message)
  if ($_.Exception.InnerException) { Write-Host ("  inner: " + $_.Exception.InnerException.Message) }
}

Write-Host "--- SetStateAsync probe (do not actually switch) ---"
try {
  [Windows.Devices.Radios.Radio, Windows.Devices.Radios, ContentType=WindowsRuntime] | Out-Null
  $radios2 = Await ([Windows.Devices.Radios.Radio]::GetRadiosAsync()) ([Windows.Devices.Radios.Radio[]])
  $r0 = @($radios2)[0]
  if ($r0) {
    Write-Host ("  target kind={0} current={1}" -f $r0.Kind, $r0.State)
    $res = Await ($r0.SetStateAsync($r0.State)) ([Windows.Devices.Radios.RadioAccessStatus])
    Write-Host ("  SetStateAsync(same) -> " + $res)
  } else { Write-Host "  no radios" }
} catch {
  Write-Host ("  SetState ERR: " + $_.Exception.Message)
}
