# ============================================================
# InfiniteDesk — 文件管理器系统右键菜单宿主
# ------------------------------------------------------------
# 用真实的 Windows Shell (IShellFolder + IContextMenu) 弹出系统
# 右键菜单：包含「打开方式 / 发送到 / 复制为路径 / 属性 / 共享 /
# 压缩到…」以及系统安装的第三方 Shell 扩展（7-Zip、网盘等）。
#
# 两种运行方式：
#   -Serve  常驻模式：stdin 逐行读 JSON 请求
#           {id, path, background, hwnd}
#           stdout 回一行 {id, ok, cmd}（菜单关闭后返回）
#   普通方式：-Path <路径> -Hwnd <十进制句柄> [-Background]
#
# 常驻模式只在首次启动时 Add-Type 编译一次，右键响应无额外等待。
# ============================================================
param(
  [switch]$Serve,
  [string]$Path = '',
  [string]$Hwnd = '0',
  [switch]$Background
)

$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8

Add-Type -TypeDefinition @"
using System;
using System.IO;
using System.Runtime.InteropServices;

public static class IdCtxMenu
{
    [StructLayout(LayoutKind.Sequential)]
    private struct POINT { public int X; public int Y; }

    [StructLayout(LayoutKind.Sequential)]
    private struct MSG { public IntPtr hwnd; public uint message; public IntPtr wParam; public IntPtr lParam; public uint time; public POINT pt; }

    [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Ansi)]
    private struct CMINVOKECOMMANDINFO
    {
        public int cbSize;
        public int fMask;
        public IntPtr hwnd;
        public IntPtr lpVerb;
        public IntPtr lpParameters;
        public IntPtr lpDirectory;
        public int nShow;
        public int dwHotKey;
        public IntPtr hIcon;
    }

    [ComImport, Guid("000214E6-0000-0000-C000-000000000046"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    private interface IShellFolder
    {
        void ParseDisplayName(IntPtr hwnd, IntPtr pbc, [MarshalAs(UnmanagedType.LPWStr)] string pszDisplayName,
            out uint pchEaten, out IntPtr ppidl, ref uint pdwAttributes);
        void EnumObjects(IntPtr hwnd, uint grfFlags, out IntPtr ppenumIDList);
        void BindToObject(IntPtr pidl, IntPtr pbc, ref Guid riid, out IntPtr ppv);
        void BindToStorage(IntPtr pidl, IntPtr pbc, ref Guid riid, out IntPtr ppv);
        [PreserveSig] int CompareIDs(IntPtr lParam, IntPtr pidl1, IntPtr pidl2);
        void CreateViewObject(IntPtr hwndOwner, ref Guid riid, out IntPtr ppv);
        void GetAttributesOf(uint cidl, [MarshalAs(UnmanagedType.LPArray)] IntPtr[] apidl, ref uint rgfInOut);
        void GetUIObjectOf(IntPtr hwndOwner, uint cidl, [MarshalAs(UnmanagedType.LPArray)] IntPtr[] apidl,
            ref Guid riid, IntPtr rgfReserved, out IntPtr ppv);
        void GetDisplayNameOf(IntPtr pidl, uint uFlags, IntPtr pName);
        void SetNameOf(IntPtr hwnd, IntPtr pidl, [MarshalAs(UnmanagedType.LPWStr)] string pszName, uint uFlags, out IntPtr ppidlOut);
    }

    [ComImport, Guid("000214E4-0000-0000-C000-000000000046"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    private interface IContextMenu
    {
        [PreserveSig] int QueryContextMenu(IntPtr hmenu, uint indexMenu, uint idCmdFirst, uint idCmdLast, uint uFlags);
        void InvokeCommand(ref CMINVOKECOMMANDINFO pici);
        void GetCommandString(IntPtr idCmd, uint uType, IntPtr pReserved, IntPtr pszName, uint cchMax);
    }

    [DllImport("shell32.dll", CharSet = CharSet.Unicode)]
    private static extern int SHParseDisplayName([MarshalAs(UnmanagedType.LPWStr)] string pszName, IntPtr pbc,
        out IntPtr ppidl, uint sfgaoIn, out uint psfgaoOut);
    [DllImport("shell32.dll")]
    private static extern int SHBindToParent(IntPtr pidl, ref Guid riid, out IntPtr ppv, out IntPtr ppidlLast);
    [DllImport("shell32.dll")]
    private static extern int SHGetDesktopFolder(out IShellFolder ppshf);

    [DllImport("user32.dll")]
    private static extern IntPtr CreatePopupMenu();
    [DllImport("user32.dll")]
    private static extern bool DestroyMenu(IntPtr hMenu);
    [DllImport("user32.dll")]
    private static extern bool SetForegroundWindow(IntPtr hWnd);
    [DllImport("user32.dll")]
    private static extern IntPtr GetForegroundWindow();
    [DllImport("user32.dll")]
    private static extern bool GetCursorPos(out POINT lpPoint);
    [DllImport("user32.dll", SetLastError = true)]
    private static extern int TrackPopupMenuEx(IntPtr hMenu, uint uFlags, int x, int y, IntPtr hwnd, IntPtr lptpm);
    [DllImport("user32.dll")]
    private static extern bool PostMessage(IntPtr hWnd, uint Msg, IntPtr wParam, IntPtr lParam);
    [DllImport("user32.dll")]
    private static extern bool PeekMessage(out MSG lpMsg, IntPtr hWnd, uint wMsgFilterMin, uint wMsgFilterMax, uint wRemoveMsg);
    [DllImport("user32.dll")]
    private static extern bool TranslateMessage(ref MSG lpMsg);
    [DllImport("user32.dll")]
    private static extern IntPtr DispatchMessage(ref MSG lpMsg);
    [DllImport("user32.dll")]
    private static extern uint GetWindowThreadProcessId(IntPtr hWnd, out uint lpdwProcessId);
    [DllImport("user32.dll")]
    private static extern bool AttachThreadInput(uint idAttach, uint idAttachTo, bool fAttach);
    [DllImport("kernel32.dll")]
    private static extern uint GetCurrentThreadId();
    [DllImport("user32.dll")]
    private static extern bool BringWindowToTop(IntPtr hWnd);
    [DllImport("user32.dll", CharSet = CharSet.Unicode, SetLastError = true)]
    private static extern IntPtr CreateWindowEx(uint exStyle, string className, string windowName, uint style,
        int x, int y, int w, int h, IntPtr parent, IntPtr menu, IntPtr hInst, IntPtr param);
    [DllImport("user32.dll")]
    private static extern bool DestroyWindow(IntPtr hWnd);
    [DllImport("user32.dll")]
    private static extern bool ShowWindow(IntPtr hWnd, int nCmdShow);
    [DllImport("kernel32.dll", CharSet = CharSet.Unicode)]
    private static extern IntPtr GetModuleHandle(string name);

    private const uint TPM_RETURNCMD = 0x0100;
    private const uint TPM_RIGHTBUTTON = 0x0002;
    private const uint CMF_NORMAL = 0x0000;
    private const uint CMF_EXPLORE = 0x0004;
    private const uint CMF_EXTENDEDVERBS = 0x0100;

    private static string Esc(string s)
    {
        return (s ?? "").Replace("\\", "\\\\").Replace("\"", "\\\"").Replace("\r", " ").Replace("\n", " ");
    }

    /* 给异步 Shell 动词（打开属性页 / 复制路径 / 第三方压缩扩展）一点消息处理时间 */
    private static void Pump(int ms)
    {
        MSG m;
        int start = Environment.TickCount;
        while (unchecked(Environment.TickCount - start) < ms)
        {
            while (PeekMessage(out m, IntPtr.Zero, 0, 0, 1))
            {
                TranslateMessage(ref m);
                DispatchMessage(ref m);
            }
            System.Threading.Thread.Sleep(8);
        }
    }

    private static int ShowWithContextMenu(IContextMenu cm, IntPtr hwnd, uint flags, out int items)
    {
        IntPtr hMenu = CreatePopupMenu();
        items = 0;
        if (hMenu == IntPtr.Zero) throw new Exception("CreatePopupMenu failed");
        try
        {
            int n = cm.QueryContextMenu(hMenu, 0, 1, 0x7FFF, flags);
            if (n < 0) throw new Exception("QueryContextMenu failed: 0x" + n.ToString("X8"));
            items = n;
            POINT pt;
            if (!GetCursorPos(out pt)) { pt.X = 0; pt.Y = 0; }
            /* 自己建一个屏幕外的 1x1 弹出窗口当菜单宿主：
               TrackPopupMenuEx 要求宿主窗口属于调用进程，直接拿别的进程
               （Electron）的 HWND 会 ERROR_INVALID_PARAMETER。 */
            IntPtr prev = hwnd != IntPtr.Zero ? hwnd : GetForegroundWindow();
            IntPtr own = CreateWindowEx(0x00000080, "STATIC", "idctx", 0x80000000,
                -32000, -32000, 1, 1, IntPtr.Zero, IntPtr.Zero, GetModuleHandle(null), IntPtr.Zero);
            IntPtr owner = own != IntPtr.Zero ? own : prev;
            if (owner != IntPtr.Zero) {
                IntPtr fg = GetForegroundWindow();
                uint pid = 0;
                uint fgTid = fg != IntPtr.Zero ? GetWindowThreadProcessId(fg, out pid) : 0;
                uint myTid = GetCurrentThreadId();
                if (fgTid != 0 && fgTid != myTid) AttachThreadInput(myTid, fgTid, true);
                ShowWindow(owner, 4);
                BringWindowToTop(owner);
                SetForegroundWindow(owner);
                if (fgTid != 0 && fgTid != myTid) AttachThreadInput(myTid, fgTid, false);
            }
            /* TrackPopupMenuEx 要求调用线程已有消息队列：先 PeekMessage 建一个，
               否则菜单会立刻返回 0（看似「菜单没弹出来」）。 */
            MSG mm;
            PeekMessage(out mm, IntPtr.Zero, 0, 0, 0);
            int cmd = TrackPopupMenuEx(hMenu, TPM_RETURNCMD | TPM_RIGHTBUTTON, pt.X, pt.Y, owner, IntPtr.Zero);
            /* 执行选中的 Shell 动词。早期版本先 DestroyWindow(own) 再 InvokeCommand，
               等于把已经销毁的 HWND 当父窗口交给系统动词 / 第三方扩展 ——
               菜单能弹出来，但「属性 / 打开方式 / 压缩到… / 复制为路径」等经常没反应。
               现在宿主窗口先保持存活，命令执行完并泵一小段消息后再恢复前台、销毁。 */
            if (cmd > 0)
            {
                CMINVOKECOMMANDINFO ici = new CMINVOKECOMMANDINFO();
                ici.cbSize = Marshal.SizeOf(typeof(CMINVOKECOMMANDINFO));
                ici.fMask = 0;
                ici.hwnd = owner;
                ici.lpVerb = (IntPtr)(cmd - 1);
                ici.lpParameters = IntPtr.Zero;
                ici.lpDirectory = IntPtr.Zero;
                ici.nShow = 1;
                ici.dwHotKey = 0;
                ici.hIcon = IntPtr.Zero;
                cm.InvokeCommand(ref ici);
                Pump(220);
            }
            if (prev != IntPtr.Zero && prev != owner) {
                SetForegroundWindow(prev);
            }
            if (own != IntPtr.Zero) DestroyWindow(own);
            return cmd > 0 ? cmd : 0;
        }
        finally
        {
            DestroyMenu(hMenu);
        }
    }

    private static Guid IID_IShellFolder = new Guid("000214E6-0000-0000-C000-000000000046");
    private static Guid IID_IContextMenu = new Guid("000214E4-0000-0000-C000-000000000046");

    /* 在屏幕光标处弹出系统右键菜单。返回 {"ok":true,"cmd":N} 或 {"ok":false,"error":"..."} */
    public static string Show(string path, long hwndLong, bool background, int flagsExtra)
    {
        IntPtr pidl = IntPtr.Zero;
        try
        {
            if (String.IsNullOrWhiteSpace(path)) throw new Exception("bad-path");
            bool wantBg = background;
            if (wantBg && !Directory.Exists(path)) throw new Exception("not-a-directory");
            if (!wantBg && !File.Exists(path) && !Directory.Exists(path)) throw new Exception("not-found");

            uint attrs;
            int hr = SHParseDisplayName(path, IntPtr.Zero, out pidl, 0, out attrs);
            if (hr != 0 || pidl == IntPtr.Zero) throw new Exception("SHParseDisplayName failed: 0x" + hr.ToString("X8"));

            IntPtr hwnd = new IntPtr(hwndLong);
            uint flags = CMF_NORMAL | CMF_EXPLORE;
            if ((flagsExtra & 1) != 0) flags |= CMF_EXTENDEDVERBS;

            if (wantBg)
            {
                IShellFolder desktop;
                hr = SHGetDesktopFolder(out desktop);
                if (hr != 0) throw new Exception("SHGetDesktopFolder failed");
                Guid iidSf = IID_IShellFolder;
                IntPtr folderPtr;
                desktop.BindToObject(pidl, IntPtr.Zero, ref iidSf, out folderPtr);
                if (folderPtr == IntPtr.Zero) throw new Exception("BindToObject failed");
                IShellFolder folder = (IShellFolder)Marshal.GetObjectForIUnknown(folderPtr);
                Guid iidCm = IID_IContextMenu;
                IntPtr cmPtr;
                folder.CreateViewObject(hwnd, ref iidCm, out cmPtr);
                if (cmPtr == IntPtr.Zero) throw new Exception("CreateViewObject failed");
                IContextMenu bgCm = (IContextMenu)Marshal.GetObjectForIUnknown(cmPtr);
                int c1items;
                int c1 = ShowWithContextMenu(bgCm, hwnd, flags, out c1items);
                return "{\"ok\":true,\"cmd\":" + c1 + ",\"background\":true}";
            }

            IntPtr folderPtr2, childPidl;
            Guid iidSf2 = IID_IShellFolder;
            hr = SHBindToParent(pidl, ref iidSf2, out folderPtr2, out childPidl);
            if (hr != 0 || folderPtr2 == IntPtr.Zero) throw new Exception("SHBindToParent failed: 0x" + hr.ToString("X8"));
            IShellFolder parent = (IShellFolder)Marshal.GetObjectForIUnknown(folderPtr2);
            Guid iidCm2 = IID_IContextMenu;
            IntPtr cmPtr2;
            parent.GetUIObjectOf(hwnd, 1, new IntPtr[] { childPidl }, ref iidCm2, IntPtr.Zero, out cmPtr2);
            if (cmPtr2 == IntPtr.Zero) throw new Exception("GetUIObjectOf failed");
            IContextMenu cm = (IContextMenu)Marshal.GetObjectForIUnknown(cmPtr2);
            int c2items;
            int c2 = ShowWithContextMenu(cm, hwnd, flags, out c2items);
            return "{\"ok\":true,\"cmd\":" + c2 + "}";
        }
        catch (Exception ex)
        {
            return "{\"ok\":false,\"error\":\"" + Esc(ex.Message) + "\"}";
        }
        finally
        {
            if (pidl != IntPtr.Zero) Marshal.FreeCoTaskMem(pidl);
        }
    }
}
"@

if ($Serve) {
  $stdout = [Console]::Out
  $stdout.WriteLine('{"ready":true}')
  $stdout.Flush()
  $stdin = [Console]::In
  while ($null -ne ($line = $stdin.ReadLine())) {
    $t = $line.Trim()
    if (-not $t) { continue }
    $id = 0
    try {
      $req = $t | ConvertFrom-Json
      $id = [int]$req.id
      $bg = [bool]$req.background
      $r = [IdCtxMenu]::Show([string]$req.path, [long]$req.hwnd, $bg, 0)
      $stdout.WriteLine('{"id":' + $id + ',' + $r.Substring(1))
    } catch {
      $stdout.WriteLine('{"id":' + $id + ',"ok":false,"error":"bad-request"}')
    }
    $stdout.Flush()
  }
  exit 0
}

$res = [IdCtxMenu]::Show($Path, [long]$Hwnd, [bool]$Background, 0)
Write-Output $res
