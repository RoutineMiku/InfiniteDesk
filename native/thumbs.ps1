# ============================================================
# InfiniteDesk - Windows Shell thumbnail host (file manager covers)
# ------------------------------------------------------------
# Extracts the same cover image Explorer shows for a file:
# images / videos / PDF / Office documents / folders, and falls
# back to the file-type icon when the file has no thumbnail
# provider. Uses IShellItemImageFactory (shell32) + GDI+.
#
# Two ways to run:
#   -Serve   resident mode: read one request per line from stdin
#            <id>\t<size>\t<path>
#            write one JSON line per request:
#            {"id":1,"ok":true,"data":"data:image/png;base64,..."}
#            {"id":1,"ok":false,"error":"..."}
#            Requests are processed concurrently on worker threads.
#   Single   -Path <file> [-Size 128] -> one JSON line
# ============================================================
param(
  [switch]$Serve,
  [string]$Path = '',
  [int]$Size = 128
)

$ErrorActionPreference = 'Stop'

Add-Type -AssemblyName System.Drawing
Add-Type -ReferencedAssemblies System.Drawing -TypeDefinition @"
using System;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.Drawing.Imaging;
using System.IO;
using System.Runtime.InteropServices;
using System.Text;
using System.Threading;

public static class IdThumbHost
{
    [StructLayout(LayoutKind.Sequential)]
    private struct SIZE { public int cx; public int cy; }

    [Flags]
    private enum SIIGBF : uint
    {
        RESIZETOFIT = 0x00,
        BIGGERSIZEOK = 0x01,
        MEMORYONLY = 0x02,
        ICONONLY = 0x04,
        THUMBNAILONLY = 0x08,
        INCACHEONLY = 0x10,
        CROPTOSQUARE = 0x20
    }

    [ComImport, Guid("bcc18b79-ba16-442f-80c4-8a59c30c463b"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    private interface IShellItemImageFactory
    {
        void GetImage(SIZE size, SIIGBF flags, out IntPtr phbm);
    }

    [DllImport("shell32.dll", CharSet = CharSet.Unicode, PreserveSig = false)]
    private static extern void SHCreateItemFromParsingName(
        [MarshalAs(UnmanagedType.LPWStr)] string pszPath, IntPtr pbc,
        ref Guid riid,
        [MarshalAs(UnmanagedType.Interface)] out IShellItemImageFactory ppv);

    [DllImport("gdi32.dll")]
    private static extern bool DeleteObject(IntPtr hObject);

    private static readonly Guid IID_Factory = new Guid("bcc18b79-ba16-442f-80c4-8a59c30c463b");
    private static readonly object OutLock = new object();
    private static SemaphoreSlim Gate = new SemaphoreSlim(3, 3);

    private sealed class Req
    {
        public int Id;
        public int Size;
        public string Path;
    }

    private static string Esc(string s)
    {
        if (s == null) s = "";
        return s.Replace("\\", "\\\\").Replace("\"", "\\\"").Replace("\r", " ").Replace("\n", " ");
    }

    private static void WriteLine(string s)
    {
        lock (OutLock)
        {
            Console.Out.WriteLine(s);
            Console.Out.Flush();
        }
    }

    /* Shell 有时在缩略图还没准备好时返回 E_PENDING (0x8000000A)，
       尤其是进程里第一次并发取图；稍等重试即可拿到，不能当成失败。 */
    private static IntPtr GetImageRetry(IShellItemImageFactory f, SIIGBF flags, int box)
    {
        IntPtr hbm = IntPtr.Zero;
        for (int i = 0; i < 6; i++)
        {
            try { f.GetImage(new SIZE { cx = box, cy = box }, flags, out hbm); }
            catch (COMException ex)
            {
                hbm = IntPtr.Zero;
                if (ex.ErrorCode == unchecked((int)0x8000000A)) { Thread.Sleep(90 * (i + 1)); continue; }
                return hbm;
            }
            catch (Exception) { hbm = IntPtr.Zero; }
            if (hbm != IntPtr.Zero) return hbm;
            Thread.Sleep(70 * (i + 1));
        }
        return hbm;
    }

    private static Bitmap LoadShellBitmap(string path, int box, out string err)
    {
        err = "";
        IShellItemImageFactory f = null;
        IntPtr hbm = IntPtr.Zero;
        try
        {
            Guid iid = IID_Factory;
            try { SHCreateItemFromParsingName(path, IntPtr.Zero, ref iid, out f); }
            catch (Exception ex) { err = "create:" + ex.Message; return null; }
            if (f == null) { err = "create:null"; return null; }
            try
            {
                /* First ask for a real thumbnail; falls through to the shell icon
                   when the file has no thumbnail provider (txt / exe / zip...). */
                hbm = GetImageRetry(f, SIIGBF.BIGGERSIZEOK | SIIGBF.THUMBNAILONLY, box);
                if (hbm == IntPtr.Zero) hbm = GetImageRetry(f, SIIGBF.BIGGERSIZEOK, box);
                if (hbm == IntPtr.Zero) { err = "no-image"; return null; }
                Bitmap bmp = null;
                try { bmp = Image.FromHbitmap(hbm); }
                catch (Exception ex3) { bmp = null; err = "hbitmap:" + ex3.Message; }
                if (bmp == null && err.Length == 0) err = "hbitmap:null";
                return bmp;
            }
            finally
            {
                if (hbm != IntPtr.Zero) { try { DeleteObject(hbm); } catch (Exception) { } }
                if (f != null) { try { Marshal.ReleaseComObject(f); } catch (Exception) { } }
            }
        }
        catch (Exception ex4)
        {
            err = "outer:" + ex4.Message;
            return null;
        }
    }

    private static Bitmap FitSquare(Bitmap src, int box)
    {
        if (src == null) return null;
        int w = src.Width, h = src.Height;
        if (w <= 0 || h <= 0) return null;
        Bitmap dst = new Bitmap(box, box, PixelFormat.Format32bppArgb);
        using (Graphics g = Graphics.FromImage(dst))
        using (ImageAttributes ia = new ImageAttributes())
        {
            g.Clear(Color.Transparent);
            g.InterpolationMode = InterpolationMode.HighQualityBicubic;
            g.SmoothingMode = SmoothingMode.HighQuality;
            g.PixelOffsetMode = PixelOffsetMode.HighQuality;
            g.CompositingQuality = CompositingQuality.HighQuality;
            ia.SetWrapMode(WrapMode.TileFlipXY);
            float scale = Math.Min((float)box / w, (float)box / h);
            int dw = Math.Max(1, (int)Math.Round(w * scale));
            int dh = Math.Max(1, (int)Math.Round(h * scale));
            int dx = (box - dw) / 2, dy = (box - dh) / 2;
            g.DrawImage(src, new Rectangle(dx, dy, dw, dh), 0, 0, w, h, GraphicsUnit.Pixel, ia);
        }
        return dst;
    }

    private static string Payload(string path, int size)
    {
        int box = size < 32 ? 32 : (size > 256 ? 256 : size);
        Bitmap raw = null, outBmp = null;
        string why = "";
        try
        {
            raw = LoadShellBitmap(path, box, out why);
            if (raw == null) return "{\"ok\":false,\"error\":\"" + Esc(why.Length > 0 ? why : "no-image") + "\"}";
            outBmp = FitSquare(raw, box);
            if (outBmp == null) return "{\"ok\":false,\"error\":\"fit-failed\"}";
            using (MemoryStream ms = new MemoryStream())
            {
                outBmp.Save(ms, ImageFormat.Png);
                string b64 = Convert.ToBase64String(ms.ToArray());
                return "{\"ok\":true,\"w\":" + box + ",\"h\":" + box + ",\"data\":\"data:image/png;base64," + b64 + "\"}";
            }
        }
        catch (Exception ex)
        {
            return "{\"ok\":false,\"error\":\"" + Esc(ex.Message) + "\"}";
        }
        finally
        {
            if (raw != null) { try { raw.Dispose(); } catch (Exception) { } }
            if (outBmp != null) { try { outBmp.Dispose(); } catch (Exception) { } }
        }
    }

    private static void Work(object state)
    {
        Req r = (Req)state;
        bool got = false;
        try
        {
            Gate.Wait();
            got = true;
            string body = Payload(r.Path, r.Size);
            WriteLine("{\"id\":" + r.Id + "," + body.Substring(1));
        }
        catch (Exception ex)
        {
            WriteLine("{\"id\":" + r.Id + ",\"ok\":false,\"error\":\"" + Esc(ex.Message) + "\"}");
        }
        finally
        {
            if (got) Gate.Release();
        }
    }

    public static void Serve(int defSize)
    {
        int workers = 0;
        try { ThreadPool.GetMinThreads(out workers, out workers); } catch (Exception) { }
        try { ThreadPool.SetMinThreads(8, 8); } catch (Exception) { }
        string line;
        while ((line = Console.In.ReadLine()) != null)
        {
            line = line.Trim();
            if (line.Length == 0) continue;
            string[] p = line.Split(new char[] { '\t' }, 3);
            if (p.Length < 3)
            {
                WriteLine("{\"id\":0,\"ok\":false,\"error\":\"bad-request\"}");
                continue;
            }
            Req r = new Req();
            int id = 0, size = defSize;
            int.TryParse(p[0], out id);
            if (!int.TryParse(p[1], out size)) size = defSize;
            r.Id = id;
            r.Size = size;
            r.Path = p[2];
            ThreadPool.QueueUserWorkItem(Work, r);
        }
    }

    public static string Single(string path, int size)
    {
        return Payload(path, size);
    }
}
"@

if ($Serve) {
  [IdThumbHost]::Serve($Size)
  exit 0
}

Write-Output ([IdThumbHost]::Single($Path, $Size))
