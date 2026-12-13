# ============================================================
# InfiniteDesk - archive bridge (HKCU-safe, no injection)
#   -Action probe                         detect available engines
#   -Action list   -Archive file.zip      list entries as JSON
#   -Action extract -Archive file.zip -Dest C:\out
#   -Action compress -Archive out.zip -Source a.txt,b.txt -Format zip
# ZIP uses .NET System.IO.Compression; 7z / rar / tar use a local
# 7-Zip or WinRAR installation when present. Nothing is downloaded.
# ============================================================
param(
  [ValidateSet('probe','list','extract','compress')][string]$Action = 'probe',
  [string]$Archive,
  [string]$Dest,
  [string[]]$Source,
  [ValidateSet('zip','7z','rar','tar','gztar')][string]$Format = 'zip'
)

$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8
Add-Type -AssemblyName System.IO.Compression
Add-Type -AssemblyName System.IO.Compression.FileSystem

function Get-7z {
  $cands = @()
  $pf = [Environment]::GetEnvironmentVariable('ProgramFiles')
  $pf86 = [Environment]::GetEnvironmentVariable('ProgramFiles(x86)')
  if ($pf) { $cands += (Join-Path $pf '7-Zip\7z.exe') }
  if ($pf86) { $cands += (Join-Path $pf86 '7-Zip\7z.exe') }
  $cands += 'C:\Program Files\7-Zip\7z.exe'
  foreach ($c in $cands) { if ($c -and (Test-Path -LiteralPath $c -PathType Leaf)) { return $c } }
  try {
    $cmd = Get-Command 7z.exe -ErrorAction Stop
    if ($cmd.Source -and (Test-Path -LiteralPath $cmd.Source)) { return $cmd.Source }
  } catch { }
  return $null
}

function Get-WinRAR {
  $pf = [Environment]::GetEnvironmentVariable('ProgramFiles')
  if ($pf) {
    $p = Join-Path $pf 'WinRAR\WinRAR.exe'
    if (Test-Path -LiteralPath $p) { return $p }
  }
  return $null
}

function Resolve-Abs([string]$p) {
  if (-not $p -or $p.Length -gt 4096) { throw 'missing argument' }
  return [System.IO.Path]::GetFullPath($p)
}

# Reject absolute paths, drive prefixes and parent traversal inside archives.
function Safe-Rel([string]$name) {
  if (-not $name) { return $null }
  $n = $name -replace '\\', '/'
  if ($n -match '^[a-zA-Z]:' -or $n.StartsWith('/')) { return $null }
  $parts = @()
  foreach ($seg in ($n -split '/')) {
    if (-not $seg -or $seg -eq '.' -or $seg -eq '..') { continue }
    if ($seg.IndexOfAny([char[]]@([char]0, [char]1, [char]2, [char]3)) -ge 0) { return $null }
    $parts += $seg
  }
  if (-not $parts.Count) { return $null }
  return ($parts -join '/')
}

function Format-Of([string]$file) {
  $ext = [System.IO.Path]::GetExtension($file).TrimStart('.').ToLowerInvariant()
  if ($ext -eq 'zip') { return 'zip' }
  if ($ext -eq '7z') { return '7z' }
  if ($ext -eq 'rar') { return 'rar' }
  if ($ext -eq 'tar') { return 'tar' }
  if ($ext -eq 'gz' -or $ext -eq 'tgz') { return 'gztar' }
  return 'unknown'
}

function List-Zip([string]$file) {
  $zip = [System.IO.Compression.ZipFile]::OpenRead($file)
  try {
    $out = @()
    foreach ($e in $zip.Entries) {
      $out += [pscustomobject]@{
        name  = $e.FullName
        size  = [long]$e.Length
        isDir = $e.FullName.EndsWith('/')
      }
    }
    return $out
  } finally { $zip.Dispose() }
}

function List-7z([string]$exe, [string]$file) {
  $raw = & $exe l -slt -- $file 2>&1 | Out-String
  if ($LASTEXITCODE -ne 0) { throw ('7z list failed: ' + $LASTEXITCODE) }
  $out = @()
  $name = $null; $size = [long]0; $isDir = $false
  foreach ($line in ($raw -split "`r?`n")) {
    if ($line -match '^Path = (.*)$') { $name = $Matches[1]; $size = 0; $isDir = $false }
    elseif ($line -match '^Size = (\d+)$') { $size = [long]$Matches[1] }
    elseif ($line -match '^Folder = (\+|-)$') { $isDir = ($Matches[1] -eq '+') }
    elseif ($line -match '^Attributes = (.*)$' -and $null -ne $name) {
      if ($Matches[1] -match 'D') { $isDir = $true }
      $out += [pscustomobject]@{ name = $name; size = $size; isDir = $isDir }
      $name = $null
    }
  }
  return $out
}

switch ($Action) {
  'probe' {
    $seven = Get-7z
    $rar = Get-WinRAR
    $formats = @('zip')
    if ($seven) { $formats += @('7z','rar','tar','gztar') }
    elseif ($rar) { $formats += @('rar') }
    [pscustomobject]@{
      ok = $true
      zip = $true
      sevenzip = if ($seven) { $seven } else { '' }
      winrar = if ($rar) { $rar } else { '' }
      formats = $formats
    } | ConvertTo-Json -Compress
  }

  'list' {
    $file = Resolve-Abs $Archive
    if (-not (Test-Path -LiteralPath $file -PathType Leaf)) { throw 'archive not found' }
    $fmt = Format-Of $file
    if ($fmt -eq 'zip') {
      $entries = @(List-Zip $file)
      [pscustomobject]@{ ok = $true; archive = $file; format = 'zip'; engine = 'dotnet'; entries = $entries; count = $entries.Count } | ConvertTo-Json -Compress -Depth 6
      break
    }
    $seven = Get-7z
    if (-not $seven) { throw '7-Zip or WinRAR is required for ' + $fmt }
    $entries = @(List-7z $seven $file)
    [pscustomobject]@{ ok = $true; archive = $file; format = $fmt; engine = '7z'; entries = $entries; count = $entries.Count } | ConvertTo-Json -Compress -Depth 6
  }

  'extract' {
    $file = Resolve-Abs $Archive
    if (-not (Test-Path -LiteralPath $file -PathType Leaf)) { throw 'archive not found' }
    $root = if ($Dest) { Resolve-Abs $Dest } else { [System.IO.Path]::GetDirectoryName($file) }
    if (-not (Test-Path -LiteralPath $root)) { New-Item -Path $root -ItemType Directory -Force | Out-Null }
    $fmt = Format-Of $file
    $safeNames = @()
    if ($fmt -eq 'zip') {
      $entries = @(List-Zip $file)
      foreach ($e in $entries) {
        if ($e.isDir) { continue }
        $rel = Safe-Rel $e.name
        if (-not $rel) { throw ('unsafe archive entry: ' + $e.name) }
        $safeNames += $rel
      }
      $zip = [System.IO.Compression.ZipFile]::OpenRead($file)
      $count = 0
      try {
        foreach ($e in $zip.Entries) {
          if ($e.FullName.EndsWith('/')) { continue }
          $rel = Safe-Rel $e.FullName
          if (-not $rel) { continue }
          $target = Join-Path $root ($rel -replace '/', [System.IO.Path]::DirectorySeparatorChar)
          $parent = [System.IO.Path]::GetDirectoryName($target)
          if (-not (Test-Path -LiteralPath $parent)) { New-Item -Path $parent -ItemType Directory -Force | Out-Null }
          $input = $e.Open()
          $output = [System.IO.File]::Create($target)
          try { $input.CopyTo($output) } finally { $output.Dispose(); $input.Dispose() }
          $count++
        }
      } finally { $zip.Dispose() }
      [pscustomobject]@{ ok = $true; dest = $root; count = $count; format = 'zip'; engine = 'dotnet' } | ConvertTo-Json -Compress
      break
    }
    $seven = Get-7z
    if (-not $seven) { throw '7-Zip or WinRAR is required for ' + $fmt }
    $entries = @(List-7z $seven $file)
    foreach ($e in $entries) {
      if ($e.isDir) { continue }
      if (-not (Safe-Rel $e.name)) { throw ('unsafe archive entry: ' + $e.name) }
    }
    $out = & $seven x -y -o"$root" -- $file 2>&1 | Out-String
    if ($LASTEXITCODE -ne 0) { throw ('extract failed: ' + ($out -replace "`r?`n", ' ').Trim()) }
    $n = @($entries | Where-Object { -not $_.isDir }).Count
    [pscustomobject]@{ ok = $true; dest = $root; count = $n; format = $fmt; engine = '7z' } | ConvertTo-Json -Compress
  }

  'compress' {
    if (-not $Source -or -not $Source.Count) { throw 'no source files' }
    $file = Resolve-Abs $Archive
    $items = @()
    foreach ($s in $Source) {
      $p = Resolve-Abs $s
      if (-not (Test-Path -LiteralPath $p)) { continue }
      $items += $p
    }
    if (-not $items.Count) { throw 'source files no longer exist' }
    $parent = [System.IO.Path]::GetDirectoryName($file)
    if (-not (Test-Path -LiteralPath $parent)) { New-Item -Path $parent -ItemType Directory -Force | Out-Null }

    if ($Format -eq 'zip') {
      if (Test-Path -LiteralPath $file) { Remove-Item -LiteralPath $file -Force }
      $zip = [System.IO.Compression.ZipFile]::Open($file, [System.IO.Compression.ZipArchiveMode]::Create)
      $count = 0
      try {
        foreach ($p in $items) {
          if (Test-Path -LiteralPath $p -PathType Leaf) {
            [System.IO.Compression.ZipFileExtensions]::CreateEntryFromFile($zip, $p, [System.IO.Path]::GetFileName($p)) | Out-Null
            $count++
          } else {
            $base = [System.IO.Path]::GetDirectoryName($p)
            $files = @(Get-ChildItem -LiteralPath $p -Recurse -File -Force -ErrorAction SilentlyContinue)
            foreach ($f in $files) {
              $rel = $f.FullName.Substring($base.Length).TrimStart([char]'\', [char]'/' ) -replace '\\', '/'
              [System.IO.Compression.ZipFileExtensions]::CreateEntryFromFile($zip, $f.FullName, $rel) | Out-Null
              $count++
            }
          }
        }
      } finally { $zip.Dispose() }
      $size = (Get-Item -LiteralPath $file).Length
      [pscustomobject]@{ ok = $true; archive = $file; count = $count; size = $size; format = 'zip'; engine = 'dotnet' } | ConvertTo-Json -Compress
      break
    }
    if ($Format -eq 'rar') { throw 'rar creation requires WinRAR; choose zip or 7z' }
    $seven = Get-7z
    if (-not $seven) { throw '7-Zip is required for ' + $Format }
    $type = if ($Format -eq 'gztar') { 'tar.gz' } else { $Format }
    if (Test-Path -LiteralPath $file) { Remove-Item -LiteralPath $file -Force }
    $out = & $seven a -t"$type" $file @items 2>&1 | Out-String
    if ($LASTEXITCODE -ne 0) { throw ('compress failed: ' + ($out -replace "`r?`n", ' ').Trim()) }
    $size = (Get-Item -LiteralPath $file).Length
    [pscustomobject]@{ ok = $true; archive = $file; count = $items.Count; size = $size; format = $Format; engine = '7z' } | ConvertTo-Json -Compress
  }
}
