# 隐私政策 · 无限桌面 InfiniteDesk

最后更新：2026-12-15 ｜ 适用版本：1.0.16

## 一句话说明

**联网只发生在这两处：时钟天气磁贴的定位与天气查询、音乐磁贴的在线歌词查询。** 其余功能全部在本机完成，不收集、不上传。你的文件、布局与使用记录全部留在你自己的设备上。

## 0. 联网场景

### 0.1 时钟天气磁贴（v1.0.6 起）

这一版起天气磁贴显示的是**真实实时天气**，为此它必须联网。请求完全由你在磁贴上操作触发：

| 环节 | 访问的服务 | 发送的内容 | 说明 |
| --- | --- | --- | --- |
| 粗略定位 | `ipwho.is` → `ipapi.co` → `ipinfo.io` → `ip-api.com` | 你的公网 IP（由该服务自行解析成城市与经纬度） | 免密钥、免注册；**按顺序尝试，任一家可用即可**（实测部分网络下 `ipapi.co` 会返回 403，故保留备选） |
| 城市反查 | `api.bigdatacloud.net/data/reverse-geocode-client` | 经纬度 + 界面语言（`localityLanguage`） | 用来把坐标换成本地化城市名：中文界面显示「深圳市」，英文界面显示 Shenzhen（v1.0.7 起本地化城市名是**必经**一步，不再直接显示接口给的英文原名） |
| 实时天气 | `api.open-meteo.com/v1/forecast` | 经纬度 | 免密钥、免注册 |
| 手动选城市 | `api.open-meteo.com/v1/geocoding` | 你输入的城市名 | 只有你手动设置城市时才会发 |

- **不需要账号、不需要 API Key、不带任何设备标识或用户标识**，请求里也不含磁贴布局、文件名、便签内容等任何本地数据。
- 这些服务都是公开的免密钥接口，**数据由它们各自的运营方按其隐私条款处理**。如果你不希望应用联网，可以在磁贴菜单里手动指定城市后断开网络，或直接使用磁贴面板的降级形态（显示「离线」）。
- 关闭网络时天气磁贴会明确显示「离线」，**不会拿编造数值冒充实时天气**；若上次定位成功过，会沿用上次坐标继续取真天气。

### 0.2 音乐磁贴的在线歌词（v1.0.11 起）

音乐磁贴在你点击「在线查歌词」时，会向公开的歌词接口 `lrclib.net` 查询当前正在播放的曲目：

| 环节 | 访问的服务 | 发送的内容 | 说明 |
| --- | --- | --- | --- |
| 精确匹配 | `lrclib.net/api/get` | 当前曲名 + 艺人名 | 免密钥、免注册；命中即返回带时间轴的 LRC |
| 模糊搜索 | `lrclib.net/api/search` | 当前曲名（必要时加艺人名） | 精确匹配 404 时的兜底 |
| 本地歌词 | 不联网 | — | 同目录同名 `.lrc`、手动载入过的歌词优先级更高，只有都找不到才会走联网 |

- 只发送曲名与艺人名，**不含账号、设备标识、文件路径或使用记录**。
- 查询失败或查不到时会记住该曲，短时间内不再重复请求。
- 不使用在线歌词时，音乐磁贴全程只在本机工作；关闭网络也不影响本地 `.lrc` 与播放控制。

### 0.3 网络 VPN 功能（v1.0.21 起）

「网络 VPN」磁贴只在你主动添加配置时才会联网：

| 环节 | 访问的对象 | 发送的内容 | 说明 |
| --- | --- | --- | --- |
| 拉取订阅 | 你自己填写的订阅链接（http/https） | 普通 GET 请求（User-Agent `clash-verge/v1.6.0`） | 链接内容、订阅地址都由你提供；应用只代为下载你指定的 URL |
| 拉取后连本机核心 | `127.0.0.1` 上核心自带的 external-controller | HTTP + Bearer secret | **只在本机回环地址**通信，不经任何外部服务器 |

- 应用**不内置、不分发、不下载**任何代理内核二进制；它只探测并调用**你自己已安装在电脑上**的 mihomo / clash / sing-box 内核，通过其本机 API 管理节点、模式与系统代理。
- 订阅链接、yml 配置文件保存于本机 `用户数据目录\vpn\profiles\`；代理核心的运行配置生成于 `用户数据目录\vpn\run\`，退出软件时自动停止核心。
- 开启「系统代理」会修改当前用户（HKCU）的 `Internet Settings\ProxyEnable` / `ProxyServer` 并向系统广播设置变更；关闭时会把代理关掉并保留原 `ProxyServer` 值以便还原。**不会**改动其它用户或系统的全局策略。
- 节点延迟测试、上下行速率统计都在本机完成；是否发起这些请求由你在节点页手动触发。
- 应用**内置一个代理内核程序**（Mihomo，GPL-3.0，随包分发于 `resources/vpn-core/`）：它是一个通用的网络代理实现，本身**不采集、不上传任何数据**，也没有内置任何节点或订阅；本应用只通过命令行参数与本机 HTTP 接口驱动它。内核的完整许可文本随包分发（`resources/vpn-core/LICENSE`）。
- 用户本机已安装的 mihomo / clash / sing-box 也会被探测到，可在界面里自行选择使用哪一个。
- **合规声明**：本功能仅用于在合法授权的网络环境中访问资源，使用者须自行确保使用方式符合当地法律法规与网络服务条款。请勿用于任何违法违规用途。

除此之外，本应用不发起任何其它网络请求。

## 1. 我们不收集什么

- 不收集账号、姓名、手机号、邮箱、设备标识符或 IP 地址；
- 不收集剪贴板、键盘输入、屏幕内容或应用使用时长；
- 不集成任何统计、埋点、广告或崩溃上报 SDK；
- 不读取与功能无关的目录，不在后台扫描磁盘。

## 2. 本地存储的数据

| 数据 | 位置 | 用途 | 如何清除 |
| --- | --- | --- | --- |
| 磁贴布局、主题、各项设置 | 本机 localStorage | 记住你的桌面 | 设置 › 磁贴与桌面 › 恢复默认布局；或清除应用数据 |
| 拖入垃圾箱/文件夹的文件内容 | 本机 IndexedDB | 还原、解压、导出 | 应用内清空垃圾箱 / 移除文件 |
| 便签文字 | 本机 localStorage | 便签磁贴 | 便签磁贴设置 › 清空便签 |
| 视频壁纸文件 | 不复制，仅引用你选择的本地文件 | 播放壁纸 | 设置 › 恢复渐变壁纸 |
| 文件管理器目录索引 | 本机 localStorage（虚拟索引与系统目录名） | 浏览、搜索、显示隐藏文件 | 应用内删除条目或清除应用数据 |
| 小组件板数据快照 | 本机 `widget-data.json`（`%LOCALAPPDATA%\InfiniteDesk\`，商店版由系统按应用包隔离管理） | 供随包分发的 Windows 小组件提供程序读取并渲染卡片 | 删除该文件或清除应用数据 |

上述数据不会被发送到任何服务器。桌面版（含 Microsoft Store 版）的设置、磁贴布局、便签与索引保存在本机应用数据目录（`%APPDATA%\infinitedesk`，商店版由系统按应用包隔离管理），卸载应用或清除应用数据即彻底删除。

### 2.1 Windows 小组件板的数据通道（v1.0.17 起）

若使用 Windows 小组件板功能（随包的 MSIX 原生提供程序），主程序会把磁贴数据快照写成一份本机 JSON 文件（`widget-data.json`），供提供程序读取并渲染卡片；提供程序与主程序之间另有一条本机具名管道（`InfiniteDesk.WidgetPipe`），只用于卡片按钮回传「打开应用」这类指令。

- 这条通道**完全在本机**，不经过任何服务器，不产生任何对外请求；
- 快照里只有你在磁贴上已经看得到的内容（天气、CPU/内存、便签文字、当前曲目、开关状态、日历）；
- 提供程序作为独立进程运行，**由 Windows 小组件板在你固定小组件后启动**，它不会自行常驻或后台扫描；
- 删除该 JSON 文件、卸载应用或清除应用数据即彻底删除。

## 3. 文件访问

只有在**你主动操作**时才会访问文件：

- 把文件拖到磁贴（垃圾箱、解压缩、文件夹）；
- 点击「选择文件…」「选择视频壁纸…」；
- 点击「保存」「保存到…」并选定目标位置。

应用不会在后台自动读取、修改或上传你的文件。

## 4. 系统能力说明

删除前「结束占用进程」功能仅在你确认后，对本机占用目标文件的进程发起结束请求；该能力在桌面宿主中通过系统接口实现，应用不采集进程列表以外的信息。

桌面版的「开始菜单与任务栏」设置会做两类本机操作，全部由你主动点击触发：

1. **任务栏材质**：调用系统合成接口给任务栏窗口设置模糊 / 亚克力 / 透明参数，只在内存中生效，不写任何文件，关闭材质或退出应用即恢复。
2. **任务栏布局与开始菜单推荐区**：写入当前用户的注册表键（`HKCU\Software\Microsoft\Windows\CurrentVersion\Explorer\Advanced` 等），与系统「设置」应用写入的位置相同，可随时用「还原系统默认」清除。美化方案一键切换时的明暗主题、强调色、桌面图标与右键菜单也写入同一组当前用户键值。
3. **任务栏完全透明（「完全无压暗的透明」档）**：由应用内置的 SlimTB 组件（MIT 许可，见 `THIRD-PARTY-NOTICES.md`）在内存中把任务栏背景填充置空，让任务栏完全透出壁纸；不修改系统文件、不读取或上传任何数据，退出应用或切回其他档位即恢复。

上述操作通过随应用附带的本地脚本执行，不联网、不上传、不需要管理员权限，也不读取你的个人文件。电源 / 锁屏按钮只在你点击并二次确认后调用系统命令。

音乐磁贴的「正在播放」识别（v1.0.7 起）**完全在本机进行**：应用枚举当前可见的顶层窗口标题，按已知播放器的进程名匹配，再从标题里解析曲名与艺人。这一步不联网、不上传、不写盘，读到的窗口标题只留在内存里用于显示；「切到播放器」按钮只是把对应播放器叫到前台。

## 5. 儿童隐私

本软件不面向 13 岁以下儿童单独收集任何信息（因为根本不收集信息）。

## 6. 第三方

本应用不内置任何第三方在线服务或 SDK。仅有的对外请求已在第 0 节逐项列出：天气磁贴的定位与天气查询接口（`ipwho.is` / `ipapi.co` / `ipinfo.io` / `ip-api.com` / `api.bigdatacloud.net` / `api.open-meteo.com`），以及手动点击「在线查歌词」时的 `lrclib.net`；它们都只在你主动使用对应功能时才会访问，不带账号、设备标识或本地数据。若你在应用内点击外部链接（如作者主页），将跳转到系统浏览器，该网站的隐私实践由其自身政策约束。

## 7. 变更与联系

政策更新会随应用版本发布并在本文件更新日期。隐私相关问题可发送邮件至 `1565603866@qq.com`，或通过 [GitHub Issues](https://github.com/RoutineMiku/InfiniteDesk/issues) 反馈；也可通过「关于 › 找到我」中的微信公众号联系。

---

# Privacy Policy (English Summary)

InfiniteDesk runs entirely on your device, with two narrow, user-triggered exceptions: the clock/weather tile fetches real weather from public, key-free services (ipwho.is, ipapi.co, ipinfo.io, ip-api.com, api.bigdatacloud.net, api.open-meteo.com), sending only a coarse location (or a city name you type); and the music tile's optional "look up lyrics online" action queries lrclib.net with only the current track title and artist name. Neither request carries any local data, device identifier, or account information. Apart from these, the app does not connect to the internet, does not collect telemetry, and does not upload your files. Layout settings and note text are stored in local storage; file bytes you drop onto tiles are stored in a local IndexedDB database and can be cleared in-app. Files are only accessed when you explicitly drag, pick, or save them. The music tile's "now playing" detection reads the titles of visible top-level windows locally to identify a playing track — this never leaves the machine. System appearance options write only current-user settings (the same HKCU keys used by Windows Settings) and can be reset in-app; the optional fully transparent taskbar uses the bundled MIT-licensed SlimTB component to clear the taskbar background in memory only, without modifying system files. No third-party analytics, ads, or crash-reporting SDKs are included.
