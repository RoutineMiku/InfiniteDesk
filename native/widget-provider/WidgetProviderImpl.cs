/* ============================================================
   WidgetProviderImpl.cs —— IWidgetProvider 实现
   ------------------------------------------------------------
   官方 API（Microsoft.Windows.Widgets.Providers）：
     void CreateWidget(WidgetContext)
     void DeleteWidget(string widgetId, string customState)
     void OnActionInvoked(WidgetActionInvokedArgs)
     void OnWidgetContextChanged(WidgetContextChangedArgs)
     void Activate(WidgetContext)
     void Deactivate(string widgetId)

   渲染流程：
     CreateWidget / Activate / OnWidgetContextChanged
       → 按 DefinitionId 取卡片模板 + 读共享快照数据
       → WidgetManager.UpdateWidget

   数据来源：Electron 主程序写在共享目录里的 widget-data.json。
   注意：官方明确说回调参数只在回调期间有效，所以这里不长期保存
   WidgetContext，只记 widgetId；定时重推时向 WidgetManager.GetWidgetInfos()
   要最新的上下文。
   ============================================================ */
using System;
using System.Collections.Generic;
using Microsoft.Windows.Widgets.Providers;

namespace InfiniteDesk.WidgetProvider
{
    internal sealed class WidgetProviderImpl : IWidgetProvider
    {
        private sealed class Tracked
        {
            public string DefinitionId = "";
            public DateTime LastPush = DateTime.MinValue;
        }

        private static readonly object Gate = new object();
        /* widgetId → 定义与最近推送时间（不保存 WidgetContext 引用） */
        private static readonly Dictionary<string, Tracked> Instances = new Dictionary<string, Tracked>();

        private static volatile bool wasActivated = false;
        private static volatile bool deleteObserved = false;

        public static bool WasActivated => wasActivated;
        public static bool HasTrackedWidgets
        {
            get { lock (Gate) { return Instances.Count > 0; } }
        }

        /// <summary>已经观察到用户删掉全部小组件（回调里删到 0）才退出进程</summary>
        public static bool ShouldExit
        {
            get
            {
                lock (Gate) { return deleteObserved && Instances.Count == 0; }
            }
        }

        public WidgetProviderImpl()
        {
            wasActivated = true;
            /* 进程可能是被重新拉起的：把宿主那边已固定的实例先登记上，
               等宿主回调过来时不会因为「没登记」而漏渲染。 */
            SyncFromHost();
        }

        /* ---------------- IWidgetProvider 回调 ---------------- */

        public void CreateWidget(WidgetContext widgetContext)
        {
            if (widgetContext == null) return;
            wasActivated = true;
            Track(widgetContext);
            Render(widgetContext);
        }

        public void DeleteWidget(string widgetId, string customState)
        {
            if (string.IsNullOrEmpty(widgetId)) return;
            lock (Gate)
            {
                Instances.Remove(widgetId);
                /* 删光最后一个才让主循环退出；重启时宿主可能先删后建，误退保护交给主循环 2 分钟条件 */
                if (Instances.Count == 0) deleteObserved = true;
            }
        }

        public void OnActionInvoked(WidgetActionInvokedArgs actionInvokedArgs)
        {
            if (actionInvokedArgs == null) return;
            var verb = actionInvokedArgs.Verb ?? "";
            var ctx = actionInvokedArgs.WidgetContext;
            if (ctx == null) return;

            if (verb == "refresh")
            {
                Render(ctx);
                return;
            }
            if (verb == "open")
            {
                try { AppBridge.RequestOpenPanel("settings"); }
                catch { /* 主程序没运行不该让小组件崩掉 */ }
                return;
            }
        }

        public void OnWidgetContextChanged(WidgetContextChangedArgs contextChangedArgs)
        {
            var ctx = contextChangedArgs?.WidgetContext;
            if (ctx == null) return;
            Track(ctx);
            Render(ctx);
        }

        public void Activate(WidgetContext widgetContext)
        {
            if (widgetContext == null) return;
            wasActivated = true;
            Track(widgetContext);
            Render(widgetContext);
        }

        public void Deactivate(string widgetId)
        {
            /* 不删除登记：小组件板关掉再打开会重新 Activate，数据仍在文件里随时可读 */
        }

        /* ---------------- 内部 ---------------- */

        private static void Track(WidgetContext ctx)
        {
            var id = ctx.Id;
            if (string.IsNullOrEmpty(id)) return;
            lock (Gate)
            {
                if (!Instances.TryGetValue(id, out var t))
                {
                    t = new Tracked();
                    Instances[id] = t;
                }
                t.DefinitionId = ctx.DefinitionId ?? "";
            }
        }

        private static void SyncFromHost()
        {
            try
            {
                var infos = WidgetManager.GetDefault().GetWidgetInfos();
                if (infos == null) return;
                lock (Gate)
                {
                    foreach (var info in infos)
                    {
                        var ctx = info?.WidgetContext;
                        if (ctx == null || string.IsNullOrEmpty(ctx.Id)) continue;
                        if (!Instances.TryGetValue(ctx.Id, out var t))
                        {
                            t = new Tracked();
                            Instances[ctx.Id] = t;
                        }
                        t.DefinitionId = ctx.DefinitionId ?? "";
                    }
                }
            }
            catch
            {
                /* 宿主还没就绪：等 CreateWidget 回调再登记 */
            }
        }

        /// <summary>把模板 + 数据推给小组件板</summary>
        private static void Render(WidgetContext ctx)
        {
            if (ctx == null) return;
            try
            {
                var key = string.IsNullOrEmpty(ctx.DefinitionId) ? "" : ctx.DefinitionId;
                RenderCore(ctx.Id, key, ctx);
            }
            catch (Exception ex)
            {
                /* 单个实例渲染失败不能影响其它实例 */
                System.Diagnostics.Debug.WriteLine("Render failed: " + ex.Message);
            }
        }

        private static void RenderCore(string widgetId, string key, WidgetContext? freshCtx)
        {
            if (string.IsNullOrEmpty(widgetId) || string.IsNullOrEmpty(key)) return;
            var card = Cards.Find(key);
            if (card == null) return;

            /* 最近一次快照：没有数据时给占位文案，卡片仍可显示 */
            var snap = DataChannel.Read();
            bool en = snap != null && snap.Lang == "en-US";

            /* 用户在设置页勾选了要发布的小组件：
               Enabled 为 null（字段缺失）视为全部启用；空数组表示用户全部取消勾选 */
            bool enabled = true;
            if (snap != null && snap.Enabled != null)
            {
                enabled = Array.IndexOf(snap.Enabled, key) >= 0;
            }

            var options = new WidgetUpdateRequestOptions(widgetId);
            if (!enabled)
            {
                options.Template = Cards.DisabledTemplate(en);
                options.Data = Cards.DisabledData(key, card.Title, en);
                options.CustomState = "";
            }
            else
            {
                options.Template = Cards.Template(key, en);
                options.Data = Cards.Data(key, snap);
                options.CustomState = "";
            }

            WidgetManager.GetDefault().UpdateWidget(options);

            lock (Gate)
            {
                if (!Instances.TryGetValue(widgetId, out var t))
                {
                    t = new Tracked { DefinitionId = key };
                    Instances[widgetId] = t;
                }
                t.LastPush = DateTime.UtcNow;
            }
        }

        /// <summary>给所有已知实例重推一次（主循环定时调用）</summary>
        public static void RefreshAll()
        {
            bool any = false;
            try
            {
                var infos = WidgetManager.GetDefault().GetWidgetInfos();
                if (infos != null)
                {
                    foreach (var info in infos)
                    {
                        var ctx = info?.WidgetContext;
                        if (ctx == null) continue;
                        any = true;
                        Track(ctx);
                        Render(ctx);
                    }
                }
            }
            catch (Exception ex)
            {
                System.Diagnostics.Debug.WriteLine("RefreshAll: " + ex.Message);
            }

            /* 拿不到宿主列表（宿主暂时不可用）时，跳过本轮，等下一轮 */
            if (!any)
            {
                SyncFromHost();
            }
        }
    }
}
