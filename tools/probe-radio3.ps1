# Probe 3: WinRT Radio with explicit IAsyncOperation cast (PS 5.1)
$ErrorActionPreference = 'Continue'
Add-Type -AssemblyName System.Runtime.WindowsRuntime | Out-Null

$null = [Windows.Foundation.IAsyncOperation`1, Windows.Foundation, ContentType = WindowsRuntime]
$null = [Windows.Devices.Radios.Radio, Windows.Devices.Radios, ContentType = WindowsRuntime]

function Await($op, $resultType) {
  $m = ([System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object {
    $_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and
    $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation`1'
  })[0]
  $t = $m.MakeGenericMethod($resultType).Invoke($null, @($op))
  $t.Wait(-1) | Out-Null
  $t.Result
}

try {
  $raw = [Windows.Devices.Radios.Radio]::GetRadiosAsync()
  $typed = $raw -as [Windows.Foundation.IAsyncOperation[Windows.Devices.Radios.Radio]]
  Write-Host ("cast ok = " + ($typed -ne $null))
  $radios = Await $typed ([Windows.Devices.Radios.Radio[]])
  Write-Host ("radios = " + @($radios).Count)
  foreach ($r in @($radios)) {
    Write-Host ("  kind={0} name={1} state={2}" -f $r.Kind, $r.Name, $r.State)
  }
} catch {
  Write-Host ("ERR: " + $_.Exception.Message)
  if ($_.Exception.InnerException) { Write-Host ("  inner: " + $_.Exception.InnerException.Message) }
}
