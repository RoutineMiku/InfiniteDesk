# ============================================================
# InfiniteDesk - 桌面图标美化（HKCU + 桌面快捷方式，无需管理员）
#
#   -Action state     读取当前状态（箭头是否去掉 / 已重绘多少个快捷方式）
#   -Action arrow     快捷方式左下角小箭头：-Arrow off = 去掉，on = 还原
#   -Action redraw    把桌面快捷方式图标按统一外形重绘：
#                       -Shape rounded|squircle|circle|square
#                       -Plate auto|light|dark|accent|glass|none
#                       -Fit   small|standard|large
#                       -Accent #RRGGBB（plate=accent 时用）
#                     原 IconLocation 备份在 %LOCALAPPDATA%\InfiniteDesk\icons\icons.json
#   -Action restore   还原全部快捷方式图标并删掉生成的 .ico
#
# 原理：快捷方式箭头是 Shell Icons 的 29 号覆盖图标，指向一张全透明 .ico 即不再绘制；
# 图标重绘是把原图标抽出来，按所选外形/底板合成 256px 图标写成多尺寸 .ico，
# 再把每个桌面 .lnk 的 IconLocation 指过去（原值全部备份，随时还原）。
# 写入后广播 Shell 变更；完全生效由调用方（主进程）重启资源管理器完成。
# ============================================================
param(
  [ValidateSet('state', 'arrow', 'redraw', 'restore')][string]$Action = 'state',
  [ValidateSet('on', 'off')][string]$Arrow = 'on',
  [ValidateSet('rounded', 'squircle', 'circle', 'square')][string]$Shape = 'rounded',
  [ValidateSet('auto', 'light', 'dark', 'accent', 'glass', 'none')][string]$Plate = 'auto',
  [ValidateSet('small', 'standard', 'large')][string]$Fit = 'standard',
  [string]$Accent = '#0A84FF'
)

$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8

$Root      = Join-Path $env:LOCALAPPDATA 'InfiniteDesk'
$IconDir   = Join-Path $Root 'icons'
$BlankIco  = Join-Path $Root 'blank.ico'
$RepoFile  = Join-Path $IconDir 'icons.json'
$ShellIcons = 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Explorer\Shell Icons'
$BackupKey  = 'HKCU:\Software\InfiniteDesk\Backup'
$ABSENT     = '__absent__'

Add-Type -AssemblyName System.Drawing
Add-Type -ReferencedAssemblies System.Drawing -TypeDefinition @"
using System;
using System.Collections.Generic;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.Drawing.Imaging;
using System.Drawing.Text;
using System.IO;
using System.Runtime.InteropServices;

public static class IDIconKit
{
    [DllImport("shell32.dll", CharSet = CharSet.Unicode)]
    private static extern int SHDefExtractIconW(string pszIconFile, int iIndex, uint uFlags, out IntPtr phiconLarge, out IntPtr phiconSmall, uint nIconSize);
    [DllImport("user32.dll", SetLastError = true)]
    private static extern bool DestroyIcon(IntPtr hIcon);
    [DllImport("shell32.dll")]
    private static extern void SHChangeNotify(int wEventId, uint uFlags, IntPtr dwItem1, IntPtr dwItem2);

    public static void Notify()
    {
        try { SHChangeNotify(0x08000000, 0, IntPtr.Zero, IntPtr.Zero); } catch (Exception) { }
    }

    /* 从文件里抽取大图标（256px）。失败时退回 ExtractAssociatedIcon（32px）。 */
    public static Bitmap Extract(string file, int index, int size)
    {
        if (string.IsNullOrEmpty(file)) return null;
        try
        {
            IntPtr large, small;
            uint sz = (uint)((size & 0xFFFF) | ((size & 0xFFFF) << 16));
            int hr = SHDefExtractIconW(file, index, 0, out large, out small, sz);
            if (hr == 0 && large != IntPtr.Zero)
            {
                Bitmap bmp = null;
                try { using (Icon ic = Icon.FromHandle(large)) { bmp = ic.ToBitmap(); } }
                catch (Exception) { bmp = null; }
                DestroyIcon(large);
                if (small != IntPtr.Zero) DestroyIcon(small);
                if (bmp != null) return bmp;
            }
            else
            {
                if (large != IntPtr.Zero) DestroyIcon(large);
                if (small != IntPtr.Zero) DestroyIcon(small);
            }
        }
        catch (Exception) { }
        try
        {
            using (Icon ic = Icon.ExtractAssociatedIcon(file))
            {
                if (ic != null) return ic.ToBitmap();
            }
        }
        catch (Exception) { }
        return null;
    }

    private static GraphicsPath ShapePath(RectangleF r, string shape)
    {
        var p = new GraphicsPath();
        float x = r.X, y = r.Y, w = r.Width, h = r.Height;
        if (shape == "circle") { p.AddEllipse(r); return p; }
        if (shape == "square") { p.AddRectangle(r); return p; }
        if (shape == "squircle")
        {
            /* 超椭圆 |x/a|^n + |y/b|^n = 1（n=5），近似 macOS 图标轮廓 */
            float a = w / 2f, b = h / 2f, cx = x + a, cy = y + b;
            var pts = new List<PointF>(192);
            for (int i = 0; i < 192; i++)
            {
                double t = Math.PI * 2 * i / 192;
                double ct = Math.Cos(t), st = Math.Sin(t);
                double px = Math.Sign(ct) * Math.Pow(Math.Abs(ct), 2.0 / 5.0);
                double py = Math.Sign(st) * Math.Pow(Math.Abs(st), 2.0 / 5.0);
                pts.Add(new PointF(cx + (float)(px * a), cy + (float)(py * b)));
            }
            p.AddPolygon(pts.ToArray());
            return p;
        }
        float rad = w * 0.225f, d = rad * 2f;
        p.AddArc(x, y, d, d, 180, 90);
        p.AddArc(x + w - d, y, d, d, 270, 90);
        p.AddArc(x + w - d, y + h - d, d, d, 0, 90);
        p.AddArc(x, y + h - d, d, d, 90, 90);
        p.CloseFigure();
        return p;
    }

    private static Color Hex(string h, Color fallback)
    {
        try
        {
            if (string.IsNullOrEmpty(h)) return fallback;
            return ColorTranslator.FromHtml(h.StartsWith("#") ? h : "#" + h);
        }
        catch (Exception) { return fallback; }
    }

    private static Color Mix(Color a, Color b, float t)
    {
        return Color.FromArgb(
            (int)(a.A + (b.A - a.A) * t),
            (int)(a.R + (b.R - a.R) * t),
            (int)(a.G + (b.G - a.G) * t),
            (int)(a.B + (b.B - a.B) * t));
    }

    /* 合成一张 256x256 的统一外形图标 */
    public static Bitmap Compose(Bitmap src, string shape, string plate, string accentHex, int zoom)
    {
        int S = 256;
        var bmp = new Bitmap(S, S, PixelFormat.Format32bppArgb);
        using (var g = Graphics.FromImage(bmp))
        {
            g.SmoothingMode = SmoothingMode.AntiAlias;
            g.InterpolationMode = InterpolationMode.HighQualityBicubic;
            g.PixelOffsetMode = PixelOffsetMode.HighQuality;
            g.CompositingQuality = CompositingQuality.HighQuality;
            g.Clear(Color.Transparent);

            var plateRect = new RectangleF(14f, 10f, 228f, 228f);
            Color accent = Hex(accentHex, Color.FromArgb(10, 132, 255));
            bool hasPlate = plate != "none";

            if (hasPlate)
            {
                using (var path = ShapePath(plateRect, shape))
                {
                    /* 底部柔和投影：三层递减透明度的同形轮廓 */
                    for (int i = 1; i <= 3; i++)
                    {
                        var sr = new RectangleF(plateRect.X - i, plateRect.Y + 4 + i * 2, plateRect.Width + i * 2, plateRect.Height + i * 2);
                        using (var sp = ShapePath(sr, shape))
                        using (var sb = new SolidBrush(Color.FromArgb(16 - i * 4, 4, 8, 24)))
                            g.FillPath(sb, sp);
                    }

                    Color c1, c2;
                    if (plate == "dark") { c1 = Color.FromArgb(255, 62, 68, 84); c2 = Color.FromArgb(255, 27, 30, 40); }
                    else if (plate == "accent") { c1 = Mix(accent, Color.White, 0.30f); c2 = Mix(accent, Color.Black, 0.22f); }
                    else if (plate == "glass") { c1 = Color.FromArgb(150, 255, 255, 255); c2 = Color.FromArgb(86, 255, 255, 255); }
                    else if (plate == "light") { c1 = Color.FromArgb(255, 255, 255, 255); c2 = Color.FromArgb(255, 233, 237, 246); }
                    else { c1 = Color.FromArgb(255, 252, 253, 255); c2 = Color.FromArgb(255, 228, 233, 245); } /* auto */

                    using (var lg = new LinearGradientBrush(new PointF(plateRect.X, plateRect.Y), new PointF(plateRect.Right, plateRect.Bottom), c1, c2))
                    {
                        ColorBlend cb = new ColorBlend(3);
                        cb.Colors = new Color[] { c1, Mix(c1, c2, 0.45f), c2 };
                        cb.Positions = new float[] { 0f, 0.5f, 1f };
                        lg.InterpolationColors = cb;
                        g.FillPath(lg, path);
                    }
                    /* 顶部玻璃高光 */
                    using (var hl = new LinearGradientBrush(new PointF(0, plateRect.Y), new PointF(0, plateRect.Y + plateRect.Height * 0.5f),
                        Color.FromArgb(plate == "dark" || plate == "accent" ? 46 : 110, 255, 255, 255), Color.FromArgb(0, 255, 255, 255)))
                    using (var hp = (GraphicsPath)path.Clone())
                    {
                        g.SetClip(hp);
                        g.FillRectangle(hl, plateRect.X, plateRect.Y, plateRect.Width, plateRect.Height * 0.55f);
                        g.ResetClip();
                    }
                    /* 描边：亮边 + 极淡的暗边，深浅底都清晰 */
                    using (var pen = new Pen(plate == "dark" ? Color.FromArgb(60, 255, 255, 255) : Color.FromArgb(150, 255, 255, 255), 2.4f))
                        g.DrawPath(pen, path);
                    using (var pen2 = new Pen(plate == "dark" || plate == "accent" ? Color.FromArgb(40, 0, 0, 0) : Color.FromArgb(26, 20, 28, 60), 2f))
                        g.DrawPath(pen2, path);
                }
            }

            /* 原图标居中放进底板（保持比例，按 zoom 百分比） */
            float box = hasPlate ? (float)(S * zoom / 100.0) : (float)(S * 0.90);
            float bx = (S - box) / 2f, by = (S - box) / 2f + (hasPlate ? -1f : 0f);
            float ar = (float)src.Width / Math.Max(1, src.Height);
            float dw = box, dh = box;
            if (ar > 1f) dh = box / ar; else dw = box * ar;
            float dx = bx + (box - dw) / 2f, dy = by + (box - dh) / 2f;

            using (var ia = new ImageAttributes())
            {
                ia.SetWrapMode(WrapMode.TileFlipXY);
                g.DrawImage(src, new Rectangle((int)Math.Round(dx), (int)Math.Round(dy), (int)Math.Round(dw), (int)Math.Round(dh)),
                    0, 0, src.Width, src.Height, GraphicsUnit.Pixel, ia);
            }
        }
        return bmp;
    }

    private static byte[] PngOf(Image img, int size)
    {
        using (var b = new Bitmap(size, size, PixelFormat.Format32bppArgb))
        {
            using (var g = Graphics.FromImage(b))
            {
                g.InterpolationMode = InterpolationMode.HighQualityBicubic;
                g.PixelOffsetMode = PixelOffsetMode.HighQuality;
                g.CompositingQuality = CompositingQuality.HighQuality;
                g.SmoothingMode = SmoothingMode.AntiAlias;
                g.Clear(Color.Transparent);
                g.DrawImage(img, new Rectangle(0, 0, size, size), 0, 0, img.Width, img.Height, GraphicsUnit.Pixel);
            }
            using (var ms = new MemoryStream())
            {
                b.Save(ms, ImageFormat.Png);
                return ms.ToArray();
            }
        }
    }

    /* 写多尺寸 ICO（PNG 压缩条目，Vista+ 原生支持 256px） */
    public static void WriteIco(string path, Image img)
    {
        int[] sizes = new int[] { 256, 128, 64, 48, 32, 16 };
        var blobs = new List<byte[]>();
        foreach (int s in sizes) blobs.Add(PngOf(img, s));
        using (var fs = new FileStream(path, FileMode.Create, FileAccess.Write))
        using (var bw = new BinaryWriter(fs))
        {
            bw.Write((ushort)0); bw.Write((ushort)1); bw.Write((ushort)sizes.Length);
            int offset = 6 + 16 * sizes.Length;
            for (int i = 0; i < sizes.Length; i++)
            {
                int s = sizes[i];
                bw.Write((byte)(s >= 256 ? 0 : s));
                bw.Write((byte)(s >= 256 ? 0 : s));
                bw.Write((byte)0); bw.Write((byte)0);
                bw.Write((ushort)1); bw.Write((ushort)32);
                bw.Write((uint)blobs[i].Length);
                bw.Write((uint)offset);
                offset += blobs[i].Length;
            }
            foreach (var b in blobs) bw.Write(b);
        }
    }

    public static void WriteBlankIco(string path)
    {
        using (var bmp = new Bitmap(32, 32, PixelFormat.Format32bppArgb))
        {
            WriteIco(path, bmp);
        }
    }
}
"@

function Write-Json($obj) {
  $obj | ConvertTo-Json -Compress -Depth 8
}

function Ensure-Dir([string]$p) {
  if (-not (Test-Path -LiteralPath $p)) { New-Item -ItemType Directory -Path $p -Force | Out-Null }
}

function Read-Repo {
  if (Test-Path -LiteralPath $RepoFile) {
    try {
      $raw = Get-Content -LiteralPath $RepoFile -Raw -Encoding UTF8 | ConvertFrom-Json
      $items = @{}
      if ($raw.items) {
        foreach ($p in $raw.items.PSObject.Properties) { $items[$p.Name] = [string]$p.Value.orig }
      }
      return @{ meta = $(if ($raw.meta) { $raw.meta } else { $null }); items = $items }
    } catch { }
  }
  return @{ meta = $null; items = @{} }
}

function Save-Repo($repo) {
  Ensure-Dir $IconDir
  $items = @{}
  foreach ($k in $repo.items.Keys) { $items[$k] = @{ orig = [string]$repo.items[$k] } }
  $out = @{ v = 1; meta = $repo.meta; items = $items }
  [System.IO.File]::WriteAllText($RepoFile, ($out | ConvertTo-Json -Depth 8), (New-Object System.Text.UTF8Encoding($false)))
}

function Get-ShortcutFiles {
  $list = New-Object System.Collections.Generic.List[string]
  $seen = @{}
  foreach ($dir in @([Environment]::GetFolderPath('Desktop'), [Environment]::GetFolderPath('CommonDesktopDirectory'))) {
    if (-not $dir -or -not (Test-Path -LiteralPath $dir)) { continue }
    try {
      Get-ChildItem -LiteralPath $dir -Filter '*.lnk' -File -ErrorAction SilentlyContinue | ForEach-Object {
        $k = $_.FullName.ToLowerInvariant()
        if (-not $seen.ContainsKey($k)) { $seen[$k] = $true; $list.Add($_.FullName) }
      }
    } catch { }
  }
  return $list
}

function Resolve-IconSource($sc, $orig = '') {
  # 返回 @{ file = ...; index = ... }，解析不到返回 $null
  # 如果当前图标已经指向我们生成的 ico（重复重绘 / 换外形），改用备份的原始 IconLocation 去找源图标，
  # 否则会把上一次生成的外框再套一层（越描越厚）
  $loc = [string]$sc.IconLocation
  try {
    $lf = $loc
    $m0 = [regex]::Match($lf, '^(.*),\s*(-?\d+)\s*$')
    if ($m0.Success) { $lf = $m0.Groups[1].Value }
    $lf = [Environment]::ExpandEnvironmentVariables($lf.Trim().Trim('"'))
    if ($lf -and $IconDir -and $lf.ToLowerInvariant().StartsWith($IconDir.ToLowerInvariant())) {
      $loc = if ($orig) { [string]$orig } else { '' }
    }
  } catch { }
  if ($loc) {
    $idx = 0
    $file = $loc
    $m = [regex]::Match($loc, '^(.*),\s*(-?\d+)\s*$')
    if ($m.Success) { $file = $m.Groups[1].Value; $idx = [int]$m.Groups[2].Value }
    $file = [Environment]::ExpandEnvironmentVariables($file.Trim().Trim('"'))
    if ($file -and (Test-Path -LiteralPath $file)) { return @{ file = $file; index = $idx } }
  }
  $target = [Environment]::ExpandEnvironmentVariables([string]$sc.TargetPath)
  if ($target -and (Test-Path -LiteralPath $target)) {
    $ext = [System.IO.Path]::GetExtension($target).ToLowerInvariant()
    if ($ext -in @('.ico', '.exe', '.dll')) { return @{ file = $target; index = 0 } }
    # 文档类快捷方式：目标文件本身没有图标，按扩展名拿系统关联图标
    return @{ file = $target; index = 0 }
  }
  return $null
}

try {
  switch ($Action) {
    'state' {
      $repo = Read-Repo
      $v29 = $null
      try { $v29 = (Get-ItemProperty -Path $ShellIcons -Name '29' -ErrorAction SilentlyContinue).'29' } catch { }
      $removed = ($null -ne $v29) -and ([string]$v29 -eq $BlankIco)
      # 已重绘数量 = 我们生成且仍在用的 ico 数量（公共桌面写不进去的快捷方式不会留下 ico）
      $cnt = 0
      if ($repo.meta -and [string]$repo.meta.shape -and [string]$repo.meta.shape -ne 'original' -and (Test-Path -LiteralPath $IconDir)) {
        $cnt = @(Get-ChildItem -LiteralPath $IconDir -Filter '*.ico' -File -ErrorAction SilentlyContinue).Count
      }
      Write-Json @{ ok = $true; arrow = $(if ($removed) { 'off' } else { 'keep' }); redrawn = $cnt; shape = $(if ($repo.meta) { [string]$repo.meta.shape } else { 'original' }); plate = $(if ($repo.meta) { [string]$repo.meta.plate } else { '' }); fit = $(if ($repo.meta) { [string]$repo.meta.fit } else { '' }) }
    }

    'arrow' {
      Ensure-Dir $Root
      if ($Arrow -eq 'off') {
        if (-not (Test-Path -LiteralPath $BlankIco)) { [IDIconKit]::WriteBlankIco($BlankIco) }
        if (-not (Test-Path $BackupKey)) { New-Item -Path $BackupKey -Force | Out-Null }
        $has = (Get-ItemProperty -Path $BackupKey -Name 'Arrow29' -ErrorAction SilentlyContinue)
        if ($null -eq $has) {
          $cur = $null
          try { $cur = (Get-ItemProperty -Path $ShellIcons -Name '29' -ErrorAction SilentlyContinue).'29' } catch { }
          $save = if ($null -eq $cur -or [string]$cur -eq '') { $ABSENT } else { [string]$cur }
          New-ItemProperty -Path $BackupKey -Name 'Arrow29' -PropertyType String -Value $save -Force | Out-Null
        }
        if (-not (Test-Path $ShellIcons)) { New-Item -Path $ShellIcons -Force | Out-Null }
        New-ItemProperty -Path $ShellIcons -Name '29' -PropertyType String -Value $BlankIco -Force | Out-Null
        [IDIconKit]::Notify()
        Write-Json @{ ok = $true; arrow = 'off' }
      } else {
        $bak = $null
        try { $bak = (Get-ItemProperty -Path $BackupKey -Name 'Arrow29' -ErrorAction SilentlyContinue).Arrow29 } catch { }
        try {
          if ($null -ne $bak) {
            if ([string]$bak -eq $ABSENT) {
              Remove-ItemProperty -Path $ShellIcons -Name '29' -ErrorAction SilentlyContinue
            } else {
              if (-not (Test-Path $ShellIcons)) { New-Item -Path $ShellIcons -Force | Out-Null }
              New-ItemProperty -Path $ShellIcons -Name '29' -PropertyType String -Value ([string]$bak) -Force | Out-Null
            }
            Remove-ItemProperty -Path $BackupKey -Name 'Arrow29' -ErrorAction SilentlyContinue
          } else {
            $cur = $null
            try { $cur = (Get-ItemProperty -Path $ShellIcons -Name '29' -ErrorAction SilentlyContinue).'29' } catch { }
            if ($null -ne $cur -and [string]$cur -eq $BlankIco) { Remove-ItemProperty -Path $ShellIcons -Name '29' -ErrorAction SilentlyContinue }
          }
        } catch { }
        # 键空了就删掉，不留空壳
        try {
          $k = Get-Item -Path $ShellIcons -ErrorAction SilentlyContinue
          if ($k -and @($k.GetValueNames() | Where-Object { $_ }).Count -eq 0) { Remove-Item -Path $ShellIcons -Force -ErrorAction SilentlyContinue }
        } catch { }
        [IDIconKit]::Notify()
        Write-Json @{ ok = $true; arrow = 'on' }
      }
    }

    'redraw' {
      Ensure-Dir $IconDir
      $zoom = @{ small = 52; standard = 62; large = 72 }[$Fit]
      if (-not $zoom) { $zoom = 62 }
      if ($Accent -notmatch '^#[0-9a-fA-F]{6}$') { $Accent = '#0A84FF' }
      $repo = Read-Repo
      $meta = @{ shape = $Shape; plate = $Plate; fit = $Fit; accent = $Accent }
      $wsh = New-Object -ComObject WScript.Shell
      $applied = 0; $skipped = 0; $failed = 0
      $encoded = New-Object System.Text.UTF8Encoding($false)
      foreach ($lnk in (Get-ShortcutFiles)) {
        try {
          $sc = $wsh.CreateShortcut($lnk)
          $key = $lnk.ToLowerInvariant()
          $newKey = -not $repo.items.ContainsKey($key)
          if ($newKey) {
            $repo.items[$key] = [string]$sc.IconLocation
          }
          $srcInfo = Resolve-IconSource $sc ([string]$repo.items[$key])
          if (-not $srcInfo) { $skipped++; continue }
          $src = $null
          try { $src = [IDIconKit]::Extract($srcInfo.file, $srcInfo.index, 256) } catch { $src = $null }
          if (-not $src) { $skipped++; continue }
          try {
            $composed = [IDIconKit]::Compose($src, $Shape, $Plate, $Accent, [int]$zoom)
            $hash = ([System.BitConverter]::ToString((New-Object System.Security.Cryptography.SHA1Managed).ComputeHash($encoded.GetBytes($key)))).Replace('-', '').Substring(0, 16).ToLowerInvariant()
            $ico = Join-Path $IconDir ($hash + '.ico')
            [IDIconKit]::WriteIco($ico, $composed)
            $composed.Dispose()
            $sc.IconLocation = ($ico + ',0')
            try { $sc.Save() } catch {
              # 公共桌面（C:\Users\Public\Desktop）的快捷方式没有管理员权限写不进去：
              # 撤销这一条的备份记录、删掉刚生成的 ico，让「已重绘」数量与还原都准确
              if ($newKey) { [void]$repo.items.Remove($key) }
              try { [System.IO.File]::Delete($ico) } catch { }
              throw
            }
            $applied++
          } finally {
            if ($src) { $src.Dispose() }
          }
        } catch { $failed++ }
      }
      $repo.meta = $meta
      Save-Repo $repo
      [IDIconKit]::Notify()
      Write-Json @{ ok = $true; applied = $applied; skipped = $skipped; failed = $failed; shape = $Shape; plate = $Plate; fit = $Fit }
    }

    'restore' {
      $repo = Read-Repo
      $n = 0
      if ($repo.items.Count -gt 0) {
        $wsh = New-Object -ComObject WScript.Shell
        foreach ($key in @($repo.items.Keys)) {
          $lnk = $key
          if (-not (Test-Path -LiteralPath $lnk)) { continue }
          try {
            $sc = $wsh.CreateShortcut($lnk)
            $cur = [string]$sc.IconLocation
            # 只还原仍指向我们生成图标的快捷方式，用户后来手动改过的不动
            if ($cur -and $cur.ToLowerInvariant().StartsWith($IconDir.ToLowerInvariant())) {
              $orig = [string]$repo.items[$key]
              if (-not $orig) { $orig = ',0' }
              $sc.IconLocation = $orig
              $sc.Save()
              $n++
            }
          } catch { }
        }
      }
      if (Test-Path -LiteralPath $IconDir) {
        Get-ChildItem -LiteralPath $IconDir -Filter '*.ico' -File -ErrorAction SilentlyContinue | Remove-Item -Force -ErrorAction SilentlyContinue
      }
      if (Test-Path -LiteralPath $RepoFile) { Remove-Item -LiteralPath $RepoFile -Force -ErrorAction SilentlyContinue }
      [IDIconKit]::Notify()
      Write-Json @{ ok = $true; restored = $n }
    }
  }
} catch {
  Write-Json @{ ok = $false; error = [string]$_.Exception.Message }
}
