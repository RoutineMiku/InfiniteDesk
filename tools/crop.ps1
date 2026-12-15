param([string]$In = 'C:\Users\15656\Desktop\infinitedesk\.workbuddy\tb-now.png',
      [string]$Out = 'C:\Users\15656\Desktop\infinitedesk\.workbuddy\tb-crop.png',
      [int]$X = 0, [int]$Y = 1000, [int]$W = 1920, [int]$H = 80)
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Drawing
$b = [System.Drawing.Bitmap]::FromFile($In)
$crop = $b.Clone((New-Object System.Drawing.Rectangle $X, $Y, $W, $H), $b.PixelFormat)
$crop.Save($Out, [System.Drawing.Imaging.ImageFormat]::Png)
$crop.Dispose(); $b.Dispose()
Write-Output $Out
