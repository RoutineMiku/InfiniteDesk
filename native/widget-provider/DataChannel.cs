/* ============================================================
   DataChannel.cs —— 提供程序 ↔ Electron 主程序的数据通道
   ------------------------------------------------------------
   小组件板启动的是**独立进程**（官方明文：提供程序的生存期与小组件
   无关，随时可能被激活/释放），所以它拿不到 Electron 进程内的状态。

   通道选型：共享 JSON 文件。
     · 打包成同一个 MSIX 后，两者共享包身份，能落到同一份 LocalState；
     · 未打包（开发调试）时退回到 %LOCALAPPDATA%\InfiniteDesk\。
   Electron 侧写，提供程序侧读。写文件比命名管道简单得多，
   而且小组件板允许数据有几秒延迟，轮询完全够用。

   约定文件：widget-data.json
     {
       "updatedAt": 1730000000000,
       "lang": "zh-CN",
       "enabled": ["clock","sys","music"],
       "weather": {...}, "sys": {...}, "notes": [...],
       "music": {...}, "quick": {...}, "calendar": {...}
     }
   ============================================================ */
using System;
using System.Collections.Generic;
using System.IO;
using System.Text.Json;
using System.Text.Json.Serialization;

namespace InfiniteDesk.WidgetProvider
{
    /// <summary>数据快照（字段与 Electron 侧 widget-feed.js 保持一致）</summary>
    internal sealed class WidgetSnapshot
    {
        [JsonPropertyName("updatedAt")] public long UpdatedAt { get; set; }
        [JsonPropertyName("lang")] public string Lang { get; set; } = "zh-CN";
        /* null = 用户从未设置勾选（视为全部启用）；[] = 明确全部关闭 */
        [JsonPropertyName("enabled")] public string[]? Enabled { get; set; }

        [JsonPropertyName("weather")] public WeatherData? Weather { get; set; }
        [JsonPropertyName("sys")] public SysData? Sys { get; set; }
        [JsonPropertyName("notes")] public NoteData[] Notes { get; set; } = Array.Empty<NoteData>();
        [JsonPropertyName("music")] public MusicData? Music { get; set; }
        [JsonPropertyName("quick")] public QuickData? Quick { get; set; }
        [JsonPropertyName("calendar")] public CalendarData? Calendar { get; set; }
    }

    internal sealed class WeatherData
    {
        [JsonPropertyName("city")] public string City { get; set; } = "";
        [JsonPropertyName("temp")] public double? Temp { get; set; }
        [JsonPropertyName("feels")] public double? Feels { get; set; }
        [JsonPropertyName("text")] public string Text { get; set; } = "";
        [JsonPropertyName("unit")] public string Unit { get; set; } = "C";
        [JsonPropertyName("source")] public string Source { get; set; } = "";
        [JsonPropertyName("hourly")] public HourlyData[] Hourly { get; set; } = Array.Empty<HourlyData>();
    }

    internal sealed class HourlyData
    {
        [JsonPropertyName("hour")] public int Hour { get; set; }
        [JsonPropertyName("temp")] public double? Temp { get; set; }
    }

    internal sealed class SysData
    {
        [JsonPropertyName("cpu")] public double? Cpu { get; set; }
        [JsonPropertyName("memTotal")] public double MemTotal { get; set; }
        [JsonPropertyName("memUsed")] public double MemUsed { get; set; }
    }

    internal sealed class NoteData
    {
        [JsonPropertyName("id")] public string Id { get; set; } = "";
        [JsonPropertyName("text")] public string Text { get; set; } = "";
    }

    internal sealed class MusicData
    {
        [JsonPropertyName("title")] public string Title { get; set; } = "";
        [JsonPropertyName("artist")] public string Artist { get; set; } = "";
        [JsonPropertyName("album")] public string Album { get; set; } = "";
        [JsonPropertyName("playing")] public bool Playing { get; set; }
    }

    internal sealed class QuickData
    {
        [JsonPropertyName("items")] public QuickItem[] Items { get; set; } = Array.Empty<QuickItem>();
    }

    internal sealed class QuickItem
    {
        [JsonPropertyName("id")] public string Id { get; set; } = "";
        [JsonPropertyName("name")] public string Name { get; set; } = "";
        [JsonPropertyName("on")] public bool On { get; set; }
    }

    internal sealed class CalendarData
    {
        [JsonPropertyName("month")] public string Month { get; set; } = "";
        [JsonPropertyName("days")] public CalendarDay[] Days { get; set; } = Array.Empty<CalendarDay>();
    }

    internal sealed class CalendarDay
    {
        [JsonPropertyName("day")] public int Day { get; set; }
        [JsonPropertyName("today")] public bool Today { get; set; }
        [JsonPropertyName("out")] public bool Out { get; set; }
    }

    internal static class DataChannel
    {
        private static readonly JsonSerializerOptions JsonOpts = new JsonSerializerOptions
        {
            PropertyNameCaseInsensitive = true,
            ReadCommentHandling = JsonCommentHandling.Skip,
            AllowTrailingCommas = true
        };

        /// <summary>
        /// 数据文件候选位置（按优先级）：
        ///   1. 包身份 LocalState（打包后 Electron 与提供程序共享这里）
        ///   2. %LOCALAPPDATA%\InfiniteDesk\（Electron 兜底写入处）
        ///   3. 已安装 MSIX 包的 LocalState（提供程序未打包调试时也能读到）
        ///   4. %APPDATA%\InfiniteDesk\ / %APPDATA%\infinitedesk\（Electron userData）
        /// </summary>
        private static string[] CandidatePaths()
        {
            var list = new List<string>();
            try
            {
                var local = Windows.Storage.ApplicationData.Current.LocalFolder.Path;
                if (!string.IsNullOrEmpty(local))
                {
                    list.Add(Path.Combine(local, "widget-data.json"));
                }
            }
            catch
            {
                /* 未打包运行时拿不到 ApplicationData，走下面的回退 */
            }

            var localRoot = Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData);
            if (!string.IsNullOrEmpty(localRoot))
            {
                list.Add(Path.Combine(localRoot, "InfiniteDesk", "widget-data.json"));
                try
                {
                    var pkgs = Path.Combine(localRoot, "Packages");
                    if (Directory.Exists(pkgs))
                    {
                        foreach (var dir in Directory.GetDirectories(pkgs, "RoutineMiku.InfiniteDesk_*"))
                        {
                            list.Add(Path.Combine(dir, "LocalState", "widget-data.json"));
                        }
                    }
                }
                catch { /* 忽略目录枚举失败 */ }
            }

            var roaming = Environment.GetFolderPath(Environment.SpecialFolder.ApplicationData);
            if (!string.IsNullOrEmpty(roaming))
            {
                list.Add(Path.Combine(roaming, "InfiniteDesk", "widget-data.json"));
                list.Add(Path.Combine(roaming, "infinitedesk", "widget-data.json"));
            }
            return list.ToArray();
        }

        /// <summary>当前实际读到的那份数据文件路径（都不存在时返回首选路径）</summary>
        public static string DataFilePath
        {
            get
            {
                var list = CandidatePaths();
                foreach (var p in list)
                {
                    try { if (File.Exists(p)) return p; } catch { /* 忽略 */ }
                }
                return list.Length > 0 ? list[0] : "widget-data.json";
            }
        }

        /// <summary>读快照；读不到或解析失败返回 null（卡片显示占位文案）</summary>
        public static WidgetSnapshot? Read()
        {
            foreach (var path in CandidatePaths())
            {
                try
                {
                    if (!File.Exists(path)) continue;
                    var json = File.ReadAllText(path);
                    if (string.IsNullOrWhiteSpace(json)) continue;
                    var snap = JsonSerializer.Deserialize<WidgetSnapshot>(json, JsonOpts);
                    if (snap != null) return snap;
                }
                catch
                {
                    /* 这份文件正在被替换或损坏就试下一份 */
                }
            }
            return null;
        }
    }
}
