/* ============================================================
   Cards.cs —— Adaptive Cards 模板
   ------------------------------------------------------------
   小组件板只认 Adaptive Cards（不是 HTML/JS），所以每类小组件
   都要有一张卡片模板 + 一份数据绑定。

   模板里的 ${xxx} 是 Adaptive Cards 的数据绑定表达式；
   数据由 WidgetProvider 读快照后组装成 JSON 传下去。

   尺寸适配：Windows 小组件板会按 ${$host.widgetSize} 给出
   small / medium / large，用它做一行/多行的切换。
   ============================================================ */
using System;
using System.Collections.Generic;
using System.Globalization;
using System.Linq;
using System.Text;
using System.Text.Json;

namespace InfiniteDesk.WidgetProvider
{
    internal static class Cards
    {
        private const string Schema = "http://adaptivecards.io/schemas/adaptive-card.json";

        /// <summary>卡片定义表：key 与 Electron 侧勾选的 key 一致</summary>
        public sealed class CardDef
        {
            public string Key = "";
            public string Title = "";
            public string Description = "";
            public bool HasActions = false;
        }

        public static readonly CardDef[] All = new[]
        {
            new CardDef { Key = "clock",   Title = "时钟天气", Description = "实时天气与当前时间" },
            new CardDef { Key = "sys",     Title = "系统监控", Description = "CPU 与内存占用" },
            new CardDef { Key = "calendar",Title = "日历",     Description = "当月月历" },
            new CardDef { Key = "note",    Title = "便签",     Description = "第一条便签" },
            new CardDef { Key = "notes",   Title = "便签墙",   Description = "最多五条便签" },
            new CardDef { Key = "music",   Title = "音乐",     Description = "当前播放的曲目" },
            new CardDef { Key = "quick",   Title = "快捷开关", Description = "常用开关的当前状态" },
        };

        public static CardDef? Find(string key)
        {
            return All.FirstOrDefault(c => c.Key == key);
        }

        /// <summary>生成该小组件的 Adaptive Card 模板（JSON 字符串）</summary>
        public static string Template(string key, bool en = false)
        {
            switch (key)
            {
                case "clock": return ClockTemplate(en);
                case "sys": return SysTemplate(en);
                case "calendar": return CalendarTemplate(en);
                case "note": return NoteTemplate(en);
                case "notes": return NotesTemplate(en);
                case "music": return MusicTemplate(en);
                case "quick": return QuickTemplate(en);
                default: return GenericTemplate();
            }
        }

        /* ---------------- 通用 ---------------- */

        /// <summary>卡片底部的操作按钮：卡片里用 Action.Execute 回调 OnActionInvoked(verb)</summary>
        private static string Actions(bool en)
        {
            var sb = new StringBuilder();
            sb.Append(",\"actions\":[");
            sb.Append("{\"type\":\"Action.Execute\",\"title\":\"")
              .Append(en ? "Open InfiniteDesk" : "打开无限桌面")
              .Append("\",\"verb\":\"open\"},");
            sb.Append("{\"type\":\"Action.Execute\",\"title\":\"")
              .Append(en ? "Refresh" : "刷新")
              .Append("\",\"verb\":\"refresh\"}");
            sb.Append("]");
            return sb.ToString();
        }

        /// <summary>设置页没勾选该小组件时的占位卡</summary>
        public static string DisabledTemplate(bool en)
        {
            var sb = new StringBuilder();
            sb.Append("{\"type\":\"AdaptiveCard\",\"$schema\":\"").Append(Schema).Append("\",\"version\":\"1.5\",\"body\":[");
            sb.Append("{\"type\":\"TextBlock\",\"text\":\"").Append(en ? "InfiniteDesk" : "无限桌面")
              .Append("\",\"size\":\"Medium\",\"weight\":\"Bolder\",\"spacing\":\"None\"},");
            sb.Append("{\"type\":\"TextBlock\",\"text\":\"${message}\",\"size\":\"Small\",\"wrap\":true,\"isSubtle\":true}");
            sb.Append("],\"actions\":[{\"type\":\"Action.Execute\",\"title\":\"")
              .Append(en ? "Open InfiniteDesk" : "打开无限桌面")
              .Append("\",\"verb\":\"open\"}]}");
            return sb.ToString();
        }

        public static string DisabledData(string key, string title, bool en)
        {
            var d = new Dictionary<string, object?>
            {
                ["message"] = en
                    ? "This widget is turned off. Enable it in InfiniteDesk → Desktop tiles → Windows Widgets."
                    : "该小组件未启用。请在 InfiniteDesk 设置 → 桌面磁贴 → Windows 小组件板 中勾选。"
            };
            return JsonSerializer.Serialize(d);
        }

        private static string GenericTemplate()
        {
            var sb = new StringBuilder();
            sb.Append("{\"type\":\"AdaptiveCard\",\"$schema\":\"").Append(Schema).Append("\",\"version\":\"1.5\",\"body\":[");
            sb.Append("{\"type\":\"TextBlock\",\"text\":\"${title}\",\"size\":\"Medium\",\"weight\":\"Bolder\"},");
            sb.Append("{\"type\":\"TextBlock\",\"text\":\"${body}\",\"size\":\"Small\",\"wrap\":true}");
            sb.Append("],\"actions\":[{\"type\":\"Action.Execute\",\"title\":\"Open InfiniteDesk\",\"verb\":\"open\"}]}");
            return sb.ToString();
        }

        /* ---------------- 时钟天气 ---------------- */

        private static string ClockTemplate(bool en)
        {
            // 逐时用 ColumnSet 排四列；小尺寸时只留主信息（$when 按 ${$host.widgetSize} 隐藏）
            var sb = new StringBuilder();
            sb.Append("{\"type\":\"AdaptiveCard\",\"$schema\":\"").Append(Schema).Append("\",\"version\":\"1.5\",\"body\":[");
            sb.Append("{\"type\":\"TextBlock\",\"text\":\"${city}\",\"size\":\"Small\",\"isSubtle\":true,\"spacing\":\"None\"},");
            sb.Append("{\"type\":\"TextBlock\",\"text\":\"${clock}\",\"size\":\"ExtraLarge\",\"weight\":\"Bolder\",\"spacing\":\"None\"},");
            sb.Append("{\"type\":\"TextBlock\",\"text\":\"${dateText}\",\"size\":\"Small\",\"isSubtle\":true,\"spacing\":\"None\"},");
            sb.Append("{\"type\":\"TextBlock\",\"text\":\"${tempLine}\",\"size\":\"Medium\",\"weight\":\"Bolder\",\"spacing\":\"Medium\"},");
            sb.Append("{\"type\":\"ColumnSet\",\"spacing\":\"Small\",\"$when\":\"${$host.widgetSize!=\\\"small\\\"}\",\"columns\":[");
            for (int i = 0; i < 4; i++)
            {
                if (i > 0) sb.Append(",");
                sb.Append("{\"type\":\"Column\",\"width\":\"stretch\",\"items\":[{\"type\":\"TextBlock\",\"text\":\"${h").Append(i).Append("}\",\"size\":\"Small\",\"horizontalAlignment\":\"Center\"}]}");
            }
            sb.Append("]}");
            sb.Append(Actions(en));
            sb.Append("]}");
            return sb.ToString();
        }

        /* ---------------- 系统监控 ---------------- */

        private static string SysTemplate(bool en)
        {
            var sb = new StringBuilder();
            sb.Append("{\"type\":\"AdaptiveCard\",\"$schema\":\"").Append(Schema).Append("\",\"version\":\"1.5\",\"body\":[");
            sb.Append("{\"type\":\"TextBlock\",\"text\":\"${title}\",\"size\":\"Small\",\"isSubtle\":true,\"spacing\":\"None\"},");
            sb.Append("{\"type\":\"TextBlock\",\"text\":\"${cpuText}\",\"size\":\"ExtraLarge\",\"weight\":\"Bolder\",\"spacing\":\"None\"},");
            sb.Append("{\"type\":\"TextBlock\",\"text\":\"${cpuLabel}\",\"size\":\"Small\",\"isSubtle\":true,\"spacing\":\"None\"},");
            sb.Append("{\"type\":\"TextBlock\",\"text\":\"${memText}\",\"size\":\"Large\",\"weight\":\"Bolder\",\"spacing\":\"Medium\"},");
            sb.Append("{\"type\":\"TextBlock\",\"text\":\"${memLabel}\",\"size\":\"Small\",\"isSubtle\":true,\"spacing\":\"None\"},");
            sb.Append("{\"type\":\"TextBlock\",\"text\":\"${memDetail}\",\"size\":\"Small\",\"isSubtle\":true,\"spacing\":\"None\",\"$when\":\"${$host.widgetSize!=\\\"small\\\"}\"}");
            sb.Append(Actions(en));
            sb.Append("]}");
            return sb.ToString();
        }

        /* ---------------- 日历 ---------------- */

        private static string CalendarTemplate(bool en)
        {
            // 6 行 × 7 列；每格一个 TextBlock
            var sb = new StringBuilder();
            sb.Append("{\"type\":\"AdaptiveCard\",\"$schema\":\"").Append(Schema).Append("\",\"version\":\"1.5\",\"body\":[");
            sb.Append("{\"type\":\"TextBlock\",\"text\":\"${title}\",\"size\":\"Medium\",\"weight\":\"Bolder\",\"spacing\":\"None\"},");
            sb.Append("{\"type\":\"ColumnSet\",\"spacing\":\"Small\",\"columns\":[");
            string[] heads = en
                ? new[] { "Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat" }
                : new[] { "日", "一", "二", "三", "四", "五", "六" };
            for (int i = 0; i < 7; i++)
            {
                if (i > 0) sb.Append(",");
                sb.Append("{\"type\":\"Column\",\"width\":\"stretch\",\"items\":[{\"type\":\"TextBlock\",\"text\":\"")
                  .Append(heads[i]).Append("\",\"size\":\"Small\",\"horizontalAlignment\":\"Center\"}]}");
            }
            sb.Append("]}");
            // 42 个格子
            for (int r = 0; r < 6; r++)
            {
                sb.Append(",{\"type\":\"ColumnSet\",\"spacing\":\"None\",\"columns\":[");
                for (int c = 0; c < 7; c++)
                {
                    if (c > 0) sb.Append(",");
                    int idx = r * 7 + c;
                    sb.Append("{\"type\":\"Column\",\"width\":\"stretch\",\"items\":[{\"type\":\"TextBlock\",\"text\":\"${d")
                      .Append(idx).Append("}\",\"size\":\"Small\",\"horizontalAlignment\":\"Center\"}]}");
                }
                sb.Append("]}");
            }
            sb.Append(Actions(en));
            sb.Append("]}");
            return sb.ToString();
        }

        /* ---------------- 便签 ---------------- */

        private static string NoteTemplate(bool en)
        {
            var sb = new StringBuilder();
            sb.Append("{\"type\":\"AdaptiveCard\",\"$schema\":\"").Append(Schema).Append("\",\"version\":\"1.5\",\"body\":[");
            sb.Append("{\"type\":\"TextBlock\",\"text\":\"${title}\",\"size\":\"Small\",\"isSubtle\":true,\"spacing\":\"None\"},");
            sb.Append("{\"type\":\"TextBlock\",\"text\":\"${text}\",\"size\":\"Medium\",\"wrap\":true,\"spacing\":\"Small\"}");
            sb.Append(Actions(en));
            sb.Append("]}");
            return sb.ToString();
        }

        /* ---------------- 便签墙 ---------------- */

        private static string NotesTemplate(bool en)
        {
            var sb = new StringBuilder();
            sb.Append("{\"type\":\"AdaptiveCard\",\"$schema\":\"").Append(Schema).Append("\",\"version\":\"1.5\",\"body\":[");
            sb.Append("{\"type\":\"TextBlock\",\"text\":\"${title}\",\"size\":\"Small\",\"isSubtle\":true,\"spacing\":\"None\"}");
            for (int i = 0; i < 5; i++)
            {
                sb.Append(",{\"type\":\"TextBlock\",\"text\":\"${n").Append(i).Append("}\",\"size\":\"Small\",\"wrap\":true,\"spacing\":\"Small\"}");
            }
            sb.Append(Actions(en));
            sb.Append("]}");
            return sb.ToString();
        }

        /* ---------------- 音乐 ---------------- */

        private static string MusicTemplate(bool en)
        {
            var sb = new StringBuilder();
            sb.Append("{\"type\":\"AdaptiveCard\",\"$schema\":\"").Append(Schema).Append("\",\"version\":\"1.5\",\"body\":[");
            sb.Append("{\"type\":\"TextBlock\",\"text\":\"${title}\",\"size\":\"Small\",\"isSubtle\":true,\"spacing\":\"None\"},");
            sb.Append("{\"type\":\"TextBlock\",\"text\":\"${song}\",\"size\":\"Medium\",\"weight\":\"Bolder\",\"wrap\":true,\"spacing\":\"None\"},");
            sb.Append("{\"type\":\"TextBlock\",\"text\":\"${artist}\",\"size\":\"Small\",\"isSubtle\":true,\"spacing\":\"None\"}");
            sb.Append(Actions(en));
            sb.Append("]}");
            return sb.ToString();
        }

        /* ---------------- 快捷开关 ---------------- */

        private static string QuickTemplate(bool en)
        {
            var sb = new StringBuilder();
            sb.Append("{\"type\":\"AdaptiveCard\",\"$schema\":\"").Append(Schema).Append("\",\"version\":\"1.5\",\"body\":[");
            sb.Append("{\"type\":\"TextBlock\",\"text\":\"${title}\",\"size\":\"Small\",\"isSubtle\":true,\"spacing\":\"None\"}");
            for (int i = 0; i < 6; i++)
            {
                sb.Append(",{\"type\":\"ColumnSet\",\"spacing\":\"None\",\"columns\":[");
                sb.Append("{\"type\":\"Column\",\"width\":\"stretch\",\"items\":[{\"type\":\"TextBlock\",\"text\":\"${q").Append(i).Append("N}\",\"size\":\"Medium\"}]},");
                sb.Append("{\"type\":\"Column\",\"width\":\"auto\",\"items\":[{\"type\":\"TextBlock\",\"text\":\"${q").Append(i).Append("S}\",\"size\":\"Medium\",\"weight\":\"Bolder\",\"horizontalAlignment\":\"Right\"}]}");
                sb.Append("]}");
            }
            sb.Append(Actions(en));
            sb.Append("]}");
            return sb.ToString();
        }

        /* ---------------- 数据组装 ---------------- */

        /// <summary>按小组件 key 组装数据 JSON（Adaptive Cards 的 ${xxx} 绑定源）</summary>
        public static string Data(string key, WidgetSnapshot? snap)
        {
            var d = new Dictionary<string, object?>();
            bool en = snap != null && snap.Lang == "en-US";

            switch (key)
            {
                case "clock":
                    {
                        var w = snap?.Weather;
                        bool offline = w == null || w.Temp == null || w.Source == "offline";
                        string unit = (w != null && w.Unit == "F") ? "°F" : "°";
                        string temp = offline ? "--" : Math.Round(w!.Temp!.Value).ToString(CultureInfo.InvariantCulture);
                        string feels = (!offline && w!.Feels != null)
                            ? Math.Round(w.Feels.Value).ToString(CultureInfo.InvariantCulture) : "";
                        string cond = offline ? (en ? "Offline" : "离线")
                                              : (string.IsNullOrEmpty(w!.Text) ? (en ? "Unknown" : "未知") : w!.Text);
                        d["city"] = w != null && !string.IsNullOrEmpty(w.City) ? w.City : (en ? "Locating" : "定位中");
                        d["clock"] = DateTime.Now.ToString("HH:mm", CultureInfo.InvariantCulture);
                        d["dateText"] = NowDateText(en);
                        d["tempLine"] = offline ? cond
                            : temp + unit + " · " + cond + (feels.Length > 0 ? " · " + (en ? "feels" : "体感") + " " + feels + unit : "");
                        var hourly = w?.Hourly ?? Array.Empty<HourlyData>();
                        for (int i = 0; i < 4; i++)
                        {
                            d["h" + i] = i < hourly.Length
                                ? ((i == 0 ? (en ? "Now" : "现在") : hourly[i].Hour + "时") + " " +
                                   (hourly[i].Temp == null ? "--" : Math.Round(hourly[i].Temp!.Value).ToString(CultureInfo.InvariantCulture) +
                                   (w!.Unit == "F" ? "°F" : "°")))
                                : "";
                        }
                        break;
                    }
                case "sys":
                    {
                        var s = snap?.Sys;
                        bool cpuNull = s?.Cpu == null;
                        d["title"] = en ? "System" : "系统监控";
                        d["cpuText"] = cpuNull ? "--" : Math.Round(s!.Cpu!.Value).ToString(CultureInfo.InvariantCulture) + "%";
                        d["cpuLabel"] = en ? "CPU" : "CPU 占用";
                        if (s == null || s.MemTotal <= 0)
                        {
                            d["memText"] = "--";
                            d["memLabel"] = en ? "Memory" : "内存";
                            d["memDetail"] = "";
                        }
                        else
                        {
                            double pct = Math.Round(s.MemUsed / s.MemTotal * 100);
                            d["memText"] = pct.ToString(CultureInfo.InvariantCulture) + "%";
                            d["memLabel"] = en ? "Memory" : "内存";
                            d["memDetail"] = (s.MemUsed / 1073741824.0).ToString("0.0", CultureInfo.InvariantCulture)
                                           + " / " + (s.MemTotal / 1073741824.0).ToString("0.0", CultureInfo.InvariantCulture) + " GB";
                        }
                        break;
                    }
                case "calendar":
                    {
                        var c = snap?.Calendar;
                        d["title"] = CalendarTitle(en);
                        var days = c?.Days ?? Array.Empty<CalendarDay>();
                        for (int i = 0; i < 42; i++)
                        {
                            if (i < days.Length && !days[i].Out)
                            {
                                d["d" + i] = days[i].Day.ToString(CultureInfo.InvariantCulture);
                            }
                            else
                            {
                                d["d" + i] = "";
                            }
                        }
                        break;
                    }
                case "note":
                    {
                        var notes = snap?.Notes ?? Array.Empty<NoteData>();
                        var first = notes.FirstOrDefault(n => !string.IsNullOrWhiteSpace(n.Text));
                        d["title"] = en ? "Note" : "便签";
                        d["text"] = first != null ? first.Text : (en ? "No note yet" : "还没有便签");
                        break;
                    }
                case "notes":
                    {
                        var notes = (snap?.Notes ?? Array.Empty<NoteData>())
                            .Where(n => !string.IsNullOrWhiteSpace(n.Text)).Take(5).ToArray();
                        d["title"] = en ? "Notes" : "便签";
                        for (int i = 0; i < 5; i++)
                        {
                            d["n" + i] = i < notes.Length ? notes[i].Text : "";
                        }
                        break;
                    }
                case "music":
                    {
                        var m = snap?.Music;
                        d["title"] = en ? "Now Playing" : "正在播放";
                        d["song"] = !string.IsNullOrWhiteSpace(m?.Title) ? m!.Title : (en ? "Nothing playing" : "未在播放");
                        d["artist"] = m?.Artist ?? "";
                        break;
                    }
                case "quick":
                    {
                        var items = (snap?.Quick?.Items ?? Array.Empty<QuickItem>()).Take(6).ToArray();
                        d["title"] = en ? "Quick Switches" : "快捷开关";
                        for (int i = 0; i < 6; i++)
                        {
                            if (i < items.Length)
                            {
                                d["q" + i + "N"] = items[i].Name;
                                d["q" + i + "S"] = items[i].On ? (en ? "On" : "开") : (en ? "Off" : "关");
                            }
                            else
                            {
                                d["q" + i + "N"] = "";
                                d["q" + i + "S"] = "";
                            }
                        }
                        break;
                    }
                default:
                    {
                        d["title"] = "InfiniteDesk";
                        d["body"] = en ? "No data yet" : "暂无数据";
                        break;
                    }
            }

            return JsonSerializer.Serialize(d);
        }

        private static string NowDateText(bool en)
        {
            var now = DateTime.Now;
            if (en)
                return now.ToString("MMM d, ddd", CultureInfo.GetCultureInfo("en-US"));
            string[] w = { "日", "一", "二", "三", "四", "五", "六" };
            return now.Month + "月" + now.Day + "日 周" + w[(int)now.DayOfWeek];
        }

        private static string CalendarTitle(bool en)
        {
            var now = DateTime.Now;
            if (en) return now.ToString("MMMM yyyy", CultureInfo.GetCultureInfo("en-US"));
            return now.Year + "年" + now.Month + "月";
        }
    }
}
