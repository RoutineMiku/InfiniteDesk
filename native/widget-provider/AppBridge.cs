/* ============================================================
   AppBridge.cs —— 提供程序 ↔ Electron 主程序的反向通道
   ------------------------------------------------------------
   数据方向是 Electron → 提供程序（读共享 JSON）。
   反方向（卡片按钮「打开应用」）用命名管道：
   Electron 主程序起一个具名管道监听，提供程序写一行 JSON 过去。

   管道名固定：InfiniteDesk.WidgetPipe
   消息格式：{"action":"openPanel","name":"settings"}
   ============================================================ */
using System;
using System.IO;
using System.IO.Pipes;
using System.Text;
using System.Threading.Tasks;

namespace InfiniteDesk.WidgetProvider
{
    internal static class AppBridge
    {
        public const string PipeName = "InfiniteDesk.WidgetPipe";

        /// <summary>请求 Electron 主程序打开控制面板</summary>
        public static void RequestOpenPanel(string panel = "settings")
        {
            try
            {
                var payload = "{\"action\":\"openPanel\",\"name\":\"" + panel + "\"}\n";
                // 管道不存在时（主程序没跑）会抛，忽略即可
                using (var client = new NamedPipeClientStream(".", PipeName, PipeDirection.Out))
                {
                    client.Connect(1500);
                    var bytes = Encoding.UTF8.GetBytes(payload);
                    client.Write(bytes, 0, bytes.Length);
                    client.Flush();
                }
            }
            catch
            {
                /* 主程序没运行 / 管道没接上：小组件不该因此报错 */
            }
        }

        /// <summary>主程序是否在线（管道能连上）</summary>
        public static bool IsAppRunning()
        {
            try
            {
                using (var client = new NamedPipeClientStream(".", PipeName, PipeDirection.Out))
                {
                    client.Connect(500);
                    return true;
                }
            }
            catch
            {
                return false;
            }
        }
    }
}
