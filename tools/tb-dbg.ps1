param([int]$X = 1400, [int]$Y = 1046, [int]$W = 250, [int]$H = 28)
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Drawing
Add-Type -AssemblyName System.Windows.Forms
$b = [System.Windows.Forms.Screen]::PrimaryScreen.Bounds
Write-Output ("bounds=$($b.Width)x$($b.Height) at $($b.X),$($b.Y)")
Write-Output ("params X=$X Y=$Y W=$W H=$H")
$sum = 0; $n = 0
$bmp = New-Object System.Drawing.Bitmap $b.Width, $b.Height
$g = [System.Drawing.Graphics]::FromImage($bmp)
$g.CopyFromScreen($b.Location, [System.Drawing.Point]::Empty, $b.Size)
for ($i = $X; $i -lt ($X + $W); $i += 3) {
  for ($j = $Y; $j -lt ($Y + $H); $j += 3) {
    $c = $bmp.GetPixel($i, $j); $sum += ($c.R + $c.G + $c.B) / 3; $n++
  }
}
$g.Dispose(); $bmp.Dispose()
Write-Output ("n=$n sum=$sum avg=" + [math]::Round($sum / [math]::Max(1, $n), 1))
