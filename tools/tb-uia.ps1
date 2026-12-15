$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName UIAutomationClient
Add-Type -AssemblyName UIAutomationTypes
$root = [System.Windows.Automation.AutomationElement]::RootElement
$tray = $root.FindFirst(
  [System.Windows.Automation.TreeScope]::Children,
  (New-Object System.Windows.Automation.PropertyCondition([System.Windows.Automation.AutomationElement]::ClassNameProperty, 'Shell_TrayWnd')))
if (-not $tray) { Write-Output 'no Shell_TrayWnd via UIA'; exit }
Write-Output ("tray rect=" + $tray.Current.BoundingRectangle)
$all = $tray.FindAll([System.Windows.Automation.TreeScope]::Descendants, [System.Windows.Automation.Condition]::TrueCondition)
Write-Output ("descendants=" + $all.Count)
foreach ($e in $all) {
  $r = $e.Current.BoundingRectangle
  if ($r.Width -le 0 -or $r.Height -le 0) { continue }
  $n = $e.Current.Name
  if ($n.Length -gt 24) { $n = $n.Substring(0, 24) }
  Write-Output ("  [{0},{1},{2},{3}] {4} · {5} · {6}" -f [int]$r.X, [int]$r.Y, [int]$r.Width, [int]$r.Height, $e.Current.ControlType.ProgrammaticName, $e.Current.ClassName, $n)
}
