/* ============================================================
   Program.cs —— 进程入口 + COM 类工厂注册
   ------------------------------------------------------------
   小组件板激活提供程序时：
     CoCreateInstance(CLSID) → IClassFactory → IWidgetProvider
   所以进程启动后第一件事就是 CoRegisterClassObject 把类工厂挂上，
   然后守着进程等小组件板来调。

   两种运行模式：
     1. 小组件板按清单 com:ExeServer 启动（带不带参数都一样）→ 注册 COM 并驻留；
     2. 命令行 `WidgetProvider.exe --selftest` → 打印每张卡片的模板与数据 JSON 后退出
        （不装进小组件板也能验证模板是否合法）。

   注意：官方示例里带 `-RegisterProcessAsComServer` 参数，这里不依赖参数，
   避免清单参数与代码不一致时静默退出。

   参考：
   https://learn.microsoft.com/en-us/windows/apps/develop/widgets/implement-widget-provider-cs
   ============================================================ */
using System;
using System.Diagnostics;
using System.Runtime.InteropServices;
using System.Threading;
using WinRT;

namespace InfiniteDesk.WidgetProvider
{
    internal static class Program
    {
        /* CLSCTX_LOCAL_SERVER：进程外 COM 服务器 */
        private const uint CLSCTX_LOCAL_SERVER = 0x4;
        /* REGCLS_MULTIPLEUSE：同一进程可被多次激活共享 */
        private const uint REGCLS_MULTIPLEUSE = 0x1;

        [DllImport("ole32.dll")]
        private static extern int CoRegisterClassObject(
            [MarshalAs(UnmanagedType.LPStruct)] Guid rclsid,
            [MarshalAs(UnmanagedType.IUnknown)] object pUnk,
            uint dwClsContext,
            uint flags,
            out uint lpdwRegister);

        [DllImport("ole32.dll")]
        private static extern int CoRevokeClassObject(uint dwRegister);

        [MTAThread]
        private static int Main(string[] args)
        {
            /* 自检模式：不进小组件板，直接打印各卡片模板与数据 */
            if (Array.IndexOf(args, "--selftest") >= 0)
            {
                return SelfTest();
            }

            /* WinRT 互操作初始化：没有它 MarshalInspectable 用不了 */
            try
            {
                ComWrappersSupport.InitializeComWrappers();
            }
            catch (Exception ex)
            {
                Debug.WriteLine("ComWrappersSupport init: " + ex.Message);
            }

            var factory = new WidgetProviderFactory<WidgetProviderImpl>();
            uint cookie;
            try
            {
                int hr = CoRegisterClassObject(
                    new Guid(WidgetProviderFactory<WidgetProviderImpl>.ClassFactoryGuidString),
                    factory,
                    CLSCTX_LOCAL_SERVER,
                    REGCLS_MULTIPLEUSE,
                    out cookie);
                if (hr < 0)
                {
                    Console.Error.WriteLine("CoRegisterClassObject failed: 0x" + hr.ToString("X8"));
                    return 1;
                }
            }
            catch (Exception ex)
            {
                Console.Error.WriteLine("COM registration error: " + ex.Message);
                return 1;
            }

            try
            {
                /* 宿主可能先恢复了固定的小组件再起进程：启动时先推一次 */
                try { WidgetProviderImpl.RefreshAll(); } catch { /* 宿主还没准备好就等定时器 */ }

                /* 主循环：主线程为 MTA，直接在这里调 WinRT 最稳。
                   每 15 秒把已固定的小组件按最新快照重推一次；
                   同时处理退出条件（避免小组件删光后进程常驻）。 */
                var started = DateTime.UtcNow;
                while (true)
                {
                    Thread.Sleep(15000);

                    try { WidgetProviderImpl.RefreshAll(); } catch { /* 单次失败不退出 */ }

                    if (WidgetProviderImpl.ShouldExit)
                    {
                        break;
                    }

                    /* 启动后长时间没人来激活（宿主放弃了我们）就自己退出，不常驻后台 */
                    if (!WidgetProviderImpl.WasActivated
                        && (DateTime.UtcNow - started) > TimeSpan.FromMinutes(2))
                    {
                        break;
                    }
                }
            }
            finally
            {
                try { CoRevokeClassObject(cookie); } catch { }
                GC.KeepAlive(factory);
            }
            return 0;
        }

        /// <summary>
        /// 自检：不进小组件板，直接打印各卡片模板与数据，
        /// 用来在没有小组件板的机器上验证模板 JSON 是否合法。
        /// </summary>
        private static int SelfTest()
        {
            Console.WriteLine("=== InfiniteDesk WidgetProvider selftest ===");
            Console.WriteLine("data file: " + DataChannel.DataFilePath);
            var snap = DataChannel.Read();
            Console.WriteLine("snapshot: " + (snap == null ? "(none)" : "ok"));

            foreach (var card in Cards.All)
            {
                string tpl = Cards.Template(card.Key, false);
                string data = Cards.Data(card.Key, snap);
                bool tplOk = tpl.StartsWith("{") && tpl.EndsWith("}");
                bool dataOk = data.StartsWith("{") && data.EndsWith("}");
                Console.WriteLine($"--- {card.Key} ({card.Title}) tpl={tpl.Length} data={data.Length} ok={tplOk && dataOk}");
                Console.WriteLine("    tpl : " + tpl.Substring(0, Math.Min(120, tpl.Length)));
                Console.WriteLine("    data: " + data.Substring(0, Math.Min(160, data.Length)));
            }
            Console.WriteLine("=== done ===");
            return 0;
        }
    }
}
