# 无限桌面 InfiniteDesk

Windows 桌面美化 + 磁贴工作台。纯前端渲染，本地运行，无需账号，不上传用户数据；联网仅限时钟天气查询与可选的在线歌词查询，详情见 [PRIVACY.md](PRIVACY.md)。

> **English overview:** InfiniteDesk is a Windows desktop personalization and tile-workspace app: taskbar transparency and layout, Start menu styling, themes and accent colors, Windows desktop tiles, widgets, file tools and more. It runs locally with no account and no telemetry. Support: 1565603866@qq.com · Privacy Policy: [PRIVACY.md](PRIVACY.md).

- 作者 / Developer：**RoutineMiku**（抖音 日常MIKU / 公众号 ACG日常）
- 版本：1.0.22
- 许可：见 [LICENSE.md](LICENSE.md)；隐私说明见 [PRIVACY.md](PRIVACY.md)；第三方组件见 [THIRD-PARTY-NOTICES.md](THIRD-PARTY-NOTICES.md)

## 官方链接与支持 / Official & Support

- 开发者网站 / Website：<https://github.com/RoutineMiku/InfiniteDesk>
- 支持邮箱 / Support email：<1565603866@qq.com>
- 问题反馈 / Issues：<https://github.com/RoutineMiku/InfiniteDesk/issues>
- 隐私政策 / Privacy Policy：<https://github.com/RoutineMiku/InfiniteDesk/blob/main/PRIVACY.md>
- 更新记录：<https://github.com/RoutineMiku/InfiniteDesk/releases>

## 系统修改范围（仅当前用户 HKCU）

所有系统级美化只写当前用户注册表（`HKCU`），与 Windows「设置」写入的位置相同；不写 `HKLM`，不需要管理员权限，不安装服务或驱动，不修改系统文件。修改前会备份原值，可在应用内一键还原。

| 功能 | 注册表位置（均为 HKCU） |
| --- | --- |
| 任务栏布局、系统托盘、开始菜单推荐区 | `Software\Microsoft\Windows\CurrentVersion\Explorer\Advanced` |
| 任务栏透明、明暗主题、强调色 | `Software\Microsoft\Windows\CurrentVersion\Themes\Personalize`、`...\Explorer\Accent`、`...\DWM` |
| 经典右键菜单 | `Software\Classes\CLSID\{86ca1aa0-34aa-4e8b-a509-50c905bae2a2}` |
| 桌面图标大小 | `Software\Microsoft\Windows\Shell\Bags\1\Desktop` |
| 快捷方式箭头 / 图标重绘 | `Software\Microsoft\Windows\CurrentVersion\Explorer\Shell Icons`（`29` 指向全透明图标去箭头，原值备份）；快捷方式图标写 `.lnk` 的 `IconLocation`（原值备份在 `%LOCALAPPDATA%\InfiniteDesk\icons\icons.json`） |
| 界面字体 / 字体平滑 | `Control Panel\Desktop\WindowMetrics`（CaptionFont / SmCaptionFont / MenuFont / StatusFont / MessageFont / IconFont）、`Control Panel\Desktop`（FontSmoothing / FontSmoothingType）；首次修改前备份到 `%LOCALAPPDATA%\InfiniteDesk\fontbackup.json` |
| 输入法布局 | `Software\Microsoft\InputMethod\Settings\CHS`、`Software\Microsoft\CTF\SortOrder` |
| 还原备份 | `Software\InfiniteDesk\Backup` |

> Microsoft Store 版（MSIX）如需这些设置立即对 Explorer 生效，需要声明受限能力 `unvirtualizedResources` 并关闭注册表写入虚拟化，否则写入会被重定向到应用私有 hive，Explorer 读不到。详见 [PRIVACY.md](PRIVACY.md) 与上架认证说明。

## 控制台与 Windows 桌面磁贴



| 控制台能力 | 作用对象 |
| --- | --- |
| 桌面磁贴层 | 把磁贴真正贴到 Windows 桌面上——用你自己的壁纸，桌面图标照常点击，按 Win+D 显示桌面时磁贴仍在；窗口关掉磁贴不受影响，托盘随时叫回 |
| 任务栏透明 | 写 `Themes\Personalize\EnableTransparency`（1 = 壁纸真的透出来），写完广播 `WM_SETTINGCHANGE("ImmersiveColorSet")` 让 shell 原地重绘，改完立刻生效不用重启 explorer；「全透明」= 半透明 + 触边隐藏（任务栏整条收走，壁纸 100% 露出，鼠标碰底边浮现） | `HKCU\...\Themes\Personalize`（只写当前用户） |
| 开始菜单美化 | 直接美化系统开始菜单本体：材质、圆角、边框、明暗、强调色 |
| 右键菜单 | 用户级注册表切换 Win11 新式 / Win10 经典，可随时还原 |
| 桌面图标大小 | 写入系统 Shell 配置（大 / 中 / 小图标） |
| 磁贴库 | 系统入口、文件夹、实用磁贴，拖出窗口直接落在 Windows 桌面（图标 = .lnk，磁贴 = 桌面层） |
| 磁贴管理 | 同一份磁贴数据的整理视图：拖动、缩放、自动对齐，改动实时同步到 Windows 桌面 |

磁贴只有一份状态，全部渲染在 Windows 桌面层；应用内不再有第二个"桌面"。浏览器里系统通道降级为「仅预览」。

## 直接运行

```bash
# 方式一：浏览器（推荐用本地服务，IndexedDB 才可持久化）
双击 start-infinitedesk.bat
# 或
python -m http.server 8765   # 然后打开 http://127.0.0.1:8765

# 方式二：桌面应用（Electron）
npm start
```

## 打包成 exe

```bash
bash packaging/fetch-electron.sh     # 只需一次，下载 Electron 运行时
bash packaging/build-exe.sh          # 产物在 dist/
```

Windows 上也可以：

```powershell
powershell -ExecutionPolicy Bypass -File packaging/build-exe.ps1
```

产物：

- `dist/InfiniteDesk-win32-x64/InfiniteDesk.exe` — 双击即用（绿色版）
- `dist/InfiniteDesk-1.0.4-win64.zip` — 便携压缩包

> 说明：exe 里的 `resources/app` 就是本仓库的 `index.html` / `css` / `js` / `assets`，改完代码重新跑一次打包脚本即可，不需要重新下载运行时。

## 目录结构

```
index.html                页面骨架、图标 sprite、各窗口结构
css/app.css               全局样式（壁纸 / Dock / 窗口 / 面板 / 磁贴通用件）
js/core/                  内核：存储、多语言、界面、网格、系统桥（native.js）、桌面层（surface.js）、启动
js/features/              功能窗口：文件管理器、工具箱、月相、磁贴库、导入器、开始菜单…
js/tiles/<类型>/          每个磁贴一个文件夹：tile.js + tile.css + README.md
native/                   系统级桥接脚本：taskbar.ps1（任务栏材质）/ startmenu.ps1（开始菜单）/ desktop.ps1（桌面磁贴层）/ shell.ps1（注册表与电源）/ archive.ps1（压缩包）/ system.ps1（原生桌面系统入口）
electron/                 Electron 主进程与 preload
packaging/                下载运行时 / 打包脚本
docs/                     开发与上架文档
samples/                  示例磁贴包（json / zip）
tests/                    回归自检与磁贴包单元测试
brand/                    图标源文件与各尺寸 PNG/ICO
```

**加一个新磁贴**只需要三步：新建 `js/tiles/<类型>/` 写 `tile.js` + `tile.css`，在 `index.html` 里加两行引用，在 `js/features/library.js` 的 `LIB` 里加一条。详见 [docs/TILE-DEV.md](docs/TILE-DEV.md)。

## 功能一览

- **磁贴**：时钟天气、日历月相、音乐、便签、系统监控、聚合面板、快捷开关、实用工具箱、文件夹、**大文件夹展板**（一屏陈列所有文件、点击即开、可折叠展开）、回收站、解压缩
- **磁贴库**：像设置面板一样浏览全部磁贴，点「添加」放进当前布局、点「桌面」贴到真实 Windows 桌面，或把卡片拖到指定位置/底部投放区
- **Windows 原生系统入口**：此电脑、回收站、网络、控制面板、Windows 设置、下载、文档——卡片上可选**桌面图标 / 桌面磁贴**两种模式；图标模式直接在真实桌面生成 `.lnk`（用系统 `imageres.dll` 原生图标），磁贴模式按松手位置落到桌面磁贴层；把卡片直接拖出控制面板窗口、落在原生桌面上也能投放（用 `WindowFromPoint` 校验落点）
- **工作台**：经典模式下把磁贴集中展示，按尺寸自动密排；支持**左右滑动翻页**、页面指示点、悬停光泽扫过
- **动效**：全局强度四档（关闭 / 克制 / 标准 / 绚烂）、磁贴入场四态（上浮 / 弹出 / 淡入 / 翻转）、删除粉碎、解压释放；**每个磁贴可单独覆盖**入场动画与动效强度（未设置时跟随全局）
- **Dock 与图标**：Dock 材质（毛玻璃 / 实色 / 全透明）、透明度、位置（底部 / 左 / 右）、尺寸、图标放大、自动隐藏；主屏幕图标形状 / 大小 / 名称 / 阴影；右键菜单风格（现代 / 经典 / 紧凑）；**桌面图标开关**：显示文件扩展名 / 隐藏受保护的系统文件 / 自动排列图标 / 隐藏全部桌面图标 / 隐藏「显示桌面」按钮 / 磁贴层接管桌面右键，均写 `HKCU` 并可一键还原
- **美化方案记忆**：把当前外观 + Dock + 图标 + 动效 + 系统外观保存成命名方案，一键切换、重命名、删除、导入导出 `.json`；内置浮岛玻璃 / 原生圆角 / 夜色霓虹三套
- **文件管理器**：桌面版直接浏览真实磁盘（快速访问 / 此电脑 / 任意盘符），面包屑导航、前进后退、列表与网格两视图、名称/时间/类型/大小四排序、隐藏文件开关、当前目录与全盘搜索（带进度与耗时）、右侧预览面板（图片缩略图、文本片段、文件夹统计、属性）、新建/重命名/删除到回收站/在资源管理器中定位；**网络位置**：可添加 / 删除 `\\服务器\共享` 形式的网络路径，写盘符符直接跳转
- **极速索引（Everything 式）**：一键为本机建文件索引（默认用户目录，可扩展到各盘），之后搜索毫秒级返回；支持多关键词 AND、`ext:png`、`size:>10m`、`path:下载`、`file:` / `dir:` 过滤语法；索引数据只存本机 `userData`
- **解压缩（BandZip 式）**：独立压缩包窗口——浏览 zip / 7z / rar / tar / gz 条目、解压到任意文件夹、从文件或文件夹创建压缩包（zip / 7z / tar.gz）；文件管理器里右键压缩包即可「打开压缩包 / 解压到当前文件夹」，右键任意文件可「压缩为 ZIP」；解压前检查路径，阻止 `../` 逃逸与绝对路径写入（7z/rar 引擎自动探测本机 7-Zip / WinRAR，未安装时 ZIP 全功能可用）
- **系统右键菜单还原**：Start11 / ExplorerPatcher 同款开关，把 Windows 11 新式右键菜单还原成 Win10 经典菜单，只写当前用户注册表（CLSID 覆盖），随时切回，重启资源管理器生效
- **实用工具箱**：16 个纯本地工具（Base64、URL、Hash、正则、文本对比、JSON、时间戳、进制、单位、颜色、密码、UUID、图片压缩、取色、IP 子网、JWT）
- **解压缩磁贴**：内置 ZIP 引擎，多文件拖入即压缩、压缩包拖入即解压
- **回收站**：定时清理、还原、删除前结束占用进程
- **外观**：四套预设、强调色、透明度、圆角、视频壁纸、全屏沉浸、经典右键菜单；**「同步到 Windows 系统」**：把预设 / 强调色 / 透明效果一键写进系统主题（`AppsUseLightTheme` / `AccentColor` / `EnableTransparency`），可一键还原
- **开始菜单美化**：直接美化 Windows 自身开始菜单——六种材质（跟随系统 / 亚克力 / 模糊 / 全透明 / 不透明 / Mica）、强度与色调、圆角、边框、明暗跟随系统或强制浅/深、推荐区与最近项目开关；常驻守护，菜单每次弹出即套用
- **增强菜单（可选）**：自研覆盖式菜单（浮岛 / 经典 / 极简三皮肤、所有应用、最近文件、电源菜单），默认关闭，开启后 Win 键优先呼出它，关闭时 Win 键走系统开始菜单
- **任务栏**：不透明 / 半透明 / 全透明三档，改完立刻生效（广播给 shell 重绘，不重启资源管理器）；「全透明」由**内置的 SlimTB 组件**实现（随软件分发、无需另外下载）——背景 100% 透出、图标实心可点、任务栏不隐藏，退出软件后依然保持透明；对齐、图标大小、搜索框、小组件、任务视图
- **系统集成**：新设置分区聚合文件管理器 / 解压缩 / 右键还原 / 透明任务栏入口，均只写 `HKCU` 与 DWM 参数，一键还原
- **音乐磁贴（多平台音源）**：内置网易云 / QQ 音乐 / 酷狗 / Spotify 音源，一键切换；带网页版直达按钮（系统默认浏览器打开），本地播放器可继续用
- **专注模式（强制全屏）**：一键隐藏 Windows 任务栏（ShowWindow，即时生效、不改注册表），给游戏 / 演示 / 全屏应用腾出整屏；按 **Esc** 立即浮现，关闭应用也会自动恢复
- **视频壁纸**：本地视频循环、静音、硬件解码；桌面版记录完整路径，**Windows 原生桌面层也直接以视频为背景**（磁贴浮在视频上，与 Wallpaper Engine 同类体验）；外观设置里可直接**选择本地视频文件**并显示当前文件、一键恢复渐变壁纸
- **磁贴商店**：内置样式一键换装，支持导入 / 导出 `.json` 或 `.zip` 磁贴包（声明式，无脚本）

## Windows 11 小组件板

Windows 小组件板（Win+W）只接受 **Adaptive Cards**，而且第三方要注册进去，官方只有两条路：

| 路线 | 说明 | 本项目 |
| --- | --- | --- |
| **MSIX 打包的 Win32 应用实现 `IWidgetProvider`** | 包内一个进程外 COM 服务器，小组件板用 `CoCreateInstance` 激活它 | ✅ 采用 |
| PWA 在清单里声明 `widgets[]` | 需要公网可访问端点 + Service Worker；PWABuilder 不支持 localhost | ❌ 放弃 |

放弃 PWA 路线的真实原因**不是**「官方已弃用」（那一页官方至今仍在维护），而是它对
Electron + MSIX 场景在工程上不可行：要求可从公网安装的端点、是一套独立机制、
无法与主程序共享进程内状态、也不受 MSIX 包身份控制。

### 结构

```
native/widget-provider/          MSIX 原生提供程序（C# / Windows App SDK）
├── Program.cs                   COM 类工厂注册 + OLE 消息循环
├── FactoryHelper.cs             把托管对象包成 WinRT 的类工厂
├── WidgetProviderImpl.cs        IWidgetProvider 实现
├── Cards.cs                     各小组件的 Adaptive Card 模板与数据
├── DataChannel.cs               读主程序写的 widget-data.json
├── AppBridge.cs                 提供程序 → 主程序的具名管道
└── Package.appxmanifest         MSIX 清单（注册 comServer + appExtension）

electron/widget-bridge.js        主进程侧：写共享 JSON + 监听管道
js/core/widget-feed.js           渲染进程侧：采集天气/系统/便签/音乐/开关/日历
```

### 数据怎么流

```
渲染进程采集磁贴数据 → IPC → 主进程写 widget-data.json → 提供程序读取 → Adaptive Card → 小组件板
```

提供程序是**独立进程**（官方明文：它的生存期与小组件无关），所以必须走进程外通道。
正向用共享 JSON 文件（主程序写、提供程序读，写文件用「临时文件 + rename」保证完整）；
反向用具名管道 `InfiniteDesk.WidgetPipe`（卡片按钮「打开应用」时叫出控制面板）。

### 可发布的小组件

时钟天气 / 系统监控 / 日历 / 便签 / 便签墙 / 音乐 / 快捷开关 ——
在「桌面磁贴 → Windows 小组件板」里勾选后启用。

### 安装与验证

提供程序需要随 MSIX 一起安装才会被系统注册。打包步骤见
[`native/widget-provider/README.md`](native/widget-provider/README.md)。
不装进小组件板也能验模板：

```powershell
dotnet run --project native\widget-provider -- --selftest
```

## 系统级能力（桌面版）

`native/` 下六个脚本承担全部系统写入，主进程做参数白名单校验：

| 能力 | 实现 | 写入位置 |
| --- | --- | --- |
| 桌面磁贴层 | `desktop.ps1` 把透明层窗口按 Z 序挂到桌面之上（不改父子关系、不碰系统文件），默认穿透、托盘常驻 | 仅窗口层级（运行时，不落盘） |
| 任务栏材质 | `Themes\Personalize\EnableTransparency` 决定任务栏透不透明（**实测 ET=0 → `#1C1C1C` 实心，ET=1 → 壁纸真的透出来**）；写完广播 `WM_SETTINGCHANGE("ImmersiveColorSet")`，shell 原地重绘，**不用重启 explorer**；`ACCENT_POLICY` 只作 Win10 / 早期 Win11 兼容 | `HKCU\...\Themes\Personalize`（写入前备份，可原样回滚） |
| 开始菜单材质 / 圆角 / 边框 | `SetWindowCompositionAttribute` + `ACCENT_POLICY`；窗口句柄通过**坐标取点**（`WindowFromPoint`）获取，兼容 Win11 26300 上开始菜单非顶层窗口的版本 | DWM 合成参数（运行时，不落盘） |
| 开始菜单明暗与强调色 | `AppsUseLightTheme`、`DWM\AccentColor`（ABGR）、`Explorer\Accent` | `HKCU\...\Themes\Personalize` 等，写入前备份 |
| 任务栏布局 / 开始菜单推荐区 | 与系统「设置」相同的键 | `HKCU\...\Explorer\Advanced` |
| 原生系统入口（此电脑 / 回收站等） | `system.ps1`：`WScript.Shell` 在真实桌面写 `.lnk`（explorer + shell: 目标 + imageres 图标）；磁贴模式走桌面磁贴层 | 用户桌面目录 `*.lnk`，不覆盖已存在的同名快捷方式 |
| Win10 右键菜单还原 | `shell.ps1 -Action ctxmenu`：用户级 CLSID `{86ca1aa0-…}` 覆盖 / 删除 | `HKCU\Software\Classes\CLSID` |
| 压缩包读取 / 解压 / 打包 | `archive.ps1`：.NET ZIP 内核 + 本机 7-Zip / WinRAR（有才用，不下载），解压前校验成员路径 | 用户指定的输出目录 |
| 系统透明效果 | `EnableTransparency` | `HKCU\...\Themes\Personalize` |
| 文件读写 / 搜索 / 索引 / 预览 | Node `fs/promises`（主进程），渲染进程经 IPC 白名单调用；索引缓存写在本机 `userData` | 用户自己的磁盘，不复制不外传 |
| 电源 / 锁屏 | `shutdown`、`rundll32` | 无 |
| 打开导入磁贴的本地路径 | `shell.openPath` | 无 |

不注入 `explorer.exe`、不改系统文件、不需要管理员权限；关闭材质或点「还原系统默认」即回到原生外观，强调色改动可用「还原强调色」原样回滚。
浏览器里打开时全部降级为「仅预览」，设置照常保存，文件管理器退回演示索引。

## 调试用深链

打包版和源码版都支持命令行直达某个界面，方便截图和排查：

```
InfiniteDesk.exe --panel=fm --path="C:\Users" --view=list --sel=1
InfiniteDesk.exe --panel=fm --q="ext:png size:>10m" --all=1 --index=1   # 索引极速搜索
InfiniteDesk.exe --panel=archive --path="D:\pkg\demo.7z"                # 解压缩窗口
InfiniteDesk.exe --panel=settings --sec=system                          # 系统集成分区
InfiniteDesk.exe --panel=settings --sec=shell --scroll=smApply
InfiniteDesk.exe --panel=library --cat=system                            # 磁贴库 Windows 系统入口分区
InfiniteDesk.exe --ob=1                                  # 本次跳过首次引导
InfiniteDesk.exe --surface=1                             # 直接进桌面磁贴层（Ctrl+C 退出）
InfiniteDesk.exe --nativetest                            # 无界面跑一遍系统桥接（CI 用）
```

- **多语言**：简体中文 / English，跟随系统或手动切换

## 上架相关

`docs/STORE-READINESS.md` 记录了付费上架 Microsoft Store 的差距清单、打包命令与合规检查项。

### v3.10（磁贴逐个上桌面 / 文件管理器 / 本机音乐软件）
- **磁贴按用户选择逐个放到 Windows 桌面**：桌面磁贴层只渲染 `desk:true` 的磁贴，磁贴菜单与右键里可逐个「放到 Windows 桌面 / 从桌面移除」；市场 / 资料库 / 导入的新磁贴默认直接进桌面层。磁贴层为空时左下角有入口提示。
- **磁贴层不再浮走**：窗口被「显示桌面」最小化后 2.5s 内自动还原挂回（SW_RESTORE + watch 重挂）；意外抢到焦点时 0.5s 内自动把 Z 序压回桌面正上方。
- **系统入口直连应用文件管理器**：桌面「此电脑 / 下载 / 文档」快捷方式与磁贴点击打开 InfiniteDesk 文件管理器（快捷方式参数 `--panel=fm --path=…`，单实例深链转发）。
- **文件管理器**：搜索栏移到顶栏右上角；11 类细分文件图标与配色；图片缩略图（并发 4、缓存 400）。
- **音乐磁贴适配本机音乐软件**：扫描卸载表 / 开始菜单 / Get-StartApps（含 UWP），网易云音乐、QQ音乐、酷狗、酷我、Spotify、foobar2000 等一键拉起；10 分钟缓存。
- **原生功能反馈修正**：右键切换写入成功后直接询问重启资源管理器；开始菜单美化在窗口句柄不可枚举的 Windows 版本上明确提示"颜色/明暗/强调色已生效"。

### v3.11（开机自启 / 设置开关真实化 / 全盘搜索 / 视频壁纸修复）
- **开机自启**：设置 › 外观与风格 › 系统集成 ›「开机自启」开关（登录后以 --hidden 启动到托盘，磁贴层与任务栏材质自动恢复）。
- **设置开关全部真实化**：删除假开关（Dock 透明底、全屏沉浸、启用自定义右键、滑动翻页、空闲降频/按需加载/硬件加速）；「恢复经典右键菜单」开关现在直接写注册表切换 Win10/Win11 并询问重启资源管理器。
- **应用右上角清理**：顶栏右侧的 Ctrl+K 搜索按钮、磁贴层状态按钮、时钟、头像全部移除。
- **全局搜索接入全盘文件索引**：Ctrl+K / 搜索面板输入即搜计算机文件（Everything 式索引），文件条目回车直接打开（文件夹进文件管理器）；没建索引时一键「建立全盘索引」。
- **视频壁纸修复**：wallURL 把盘符冒号也 URL 编码导致 MEDIA_ERR_SRC_NOT_SUPPORTED（实测 err=4）；改用 encodeURI 保留盘符，CSP media-src 加 file:，实测视频真实播放（readyState=4，currentTime 推进）。桌面磁贴层同步播放。
- **磁贴层 Win+D 实测**：WS_EX_NOACTIVATE + WS_EX_TOOLWINDOW 组合使磁贴层天然免疫「显示桌面」（ToggleDesktop 实测 iconic=false）；watch 间隔 2500ms 改 600ms 兜底；surface HWND 落盘 surface-hwnd.json 便于诊断。
- **自检**：selftest 81/81；新增 --uitest 无界面 UI 回归通道（模拟真实点击开关/搜索/自启/视频）与 tests/win-d-test.ps1（Win+D 恢复实测）。

### v1.0.3（缺陷修复批次：界面连线 / 系统桥 / 桌面磁贴层）

这一版集中修掉一批「界面上能点能亮、实际没生效」和「核心交互直接失效」的问题。

**界面连线（`<html>` 属性污染）**

根因：`documentElement.dataset.*` 会把属性挂到 `<html>` 上，而 `closest('[data-x]')` 会一路向上找到 `<html>`，于是"点空白处"会误命中 `<html>`，"点别的分组"会串线。

- 动效区：点击任意设置项会把**全文档所有按钮**的选中高亮清掉（开关看起来全变成"关"），还会往存档里写垃圾键 `normal`。`panels.js` 的绑定改为限定 `.seg[data-fx]` 并加 `g.contains(b)` 兜底。
- 文件管理器：点右键菜单的空白处会抛 `items[NaN].act` 异常。选择器改为 `button[data-ctx]`。
- 首次引导：点弹窗空白处会立刻误选"磁贴模式"并关闭。选择器改为 `button[data-mode]`。
- 清掉 v3.13 重构后遗留的 `#console` 死代码（`paintConsole` / `bindConsole` 从未导出到 `global`）。

**系统原生桥**

- **任务栏布局整组失效**：`窗口合并`下发的是 Win11 的 `TaskbarGlomLevel`，而主进程与 PowerShell 的白名单只有 Win10 旧键 `TaskbarMn`；校验又用 `every()` 一票否决 → 对齐/图标大小/搜索框/窗口合并/小组件/任务视图**六项全部静默失效**。现在两个键都放行、两个键都写，校验改为逐项过滤（个别键不认识不再连坐整批）。
- **"还原系统默认"后材质自己长回来**：常驻 watch 进程带旧参数每 4 秒重刷一次。现在还原时先停 watch。
- 开始菜单"推荐内容"与任务栏布局的"推荐区"共用 `Start_IrisRecommendations`，互相覆盖。统一由 `smRec` 决定。
- 任务栏图标大小默认值 `medium` 不在映射表里 → 从来没被写进系统。已改默认值并加别名。
- 强调色写入时缺 alpha 位（系统格式是 `0xAABBGGRR`），开始菜单高亮发灰。已补 `0xFF`。
- 开始菜单圆角大小映射反了（选"大"反而更小）。按 DWM 官方枚举改正，文案同步改成"标准圆角 / 小圆角"。
- 桌面图标大小切换不再丢弃返回值——写入被拦时如实报错，不再假装成功。

**Windows 桌面磁贴层**

- **桌面上的磁贴拖不动**：`t.px/t.py` 一旦存在就永远覆盖网格位置，拖拽结束只写 `col/row`，紧接着 `place()` 又把磁贴弹回原处。现在桌面层拖拽直接写回 `px/py`；"整理磁贴"也会同步换算。
- `pointercancel`（被系统打断的拖拽）不再被当成"拖出窗口"而永久标记为已上桌面。
- **磁贴层可能被关掉且不自愈**：拆除磁贴层是异步的，期间再加磁贴会因为"窗口还在"而跳过重建，拆完磁贴就没了。现在记录期望态，拆完回头看。
- watch 进程退出后永不重启（Chromium 重建窗口 → HWND 失效 → 脚本直接退出）。现在 watch 循环包 try/catch，主进程加看门狗定时重启。
- 关闭磁贴层时桌面会闪出一个全屏透明窗口（unpin 用了 `SW_SHOW`）。改为直接隐藏。
- 位置尺寸存档只在首次写，之后从不刷新。现在每次 pin 都刷新。
- 开了视频壁纸后，磁贴层会**再画一遍视频**（CSS 的 `!important` 覆盖了 JS 的隐藏），盖住桌面图标且视频被解码两遍。已改为磁贴层保持透明。
- 没有桌面磁贴时 `surfCfg.on` 一直是 true → 点关闭按钮只隐藏窗口、进程常驻托盘。现在会真正退出。

**其它**

- 设置 › 桌面磁贴 补回「使用模式」切换，兑现首次引导里"之后随时可以切换"的承诺（此前设置里根本没有这个开关）。
- 首次引导文案指向的分区名同步更正为「桌面磁贴」。

**回归**

```bash
# 页面自检（93 条）
node_modules\electron\dist\electron.exe tools\run-selftest.js
# 系统桥接线契约（20 条：前端键 ↔ 主进程白名单 ↔ PowerShell 白名单）
set ELECTRON_RUN_AS_NODE=1 && node_modules\electron\dist\electron.exe tests\native-contract-test.mjs
# 全量 JS 解析
set ELECTRON_RUN_AS_NODE=1 && node_modules\electron\dist\electron.exe tools\syntax.js
# 静态审计：JS 引用了但不存在的 id / 没被处理的数据属性 / 死代码
set ELECTRON_RUN_AS_NODE=1 && node_modules\electron\dist\electron.exe tools\audit.js
# 单点诊断：选择器是否被 <html> 属性污染、设置高亮是否被误抹
node_modules\electron\dist\electron.exe tools\probe-fx.js
node_modules\electron\dist\electron.exe tools\probe-sel.js
```

> Edge 的 `--dump-dom` 会在异步断言跑完前就 dump，读不到自检结果，所以回归统一走 Electron。

### v3.12（拖拽上桌面 / 磁贴层全自动 / 独立功能窗格 / 此电脑双模式）
- **磁贴直接拖到 Windows 桌面**：工作台里的磁贴拖出应用窗口边界释放，即落到 Windows 桌面（落点即磁贴位置，px/py 取屏幕坐标），无需经过磁贴库。
- **磁贴层全自动开关**：删除应用内所有磁贴层手动开关（设置开关、控制台卡片按钮、托盘勾选）。桌面上有磁贴（desk:true）就自动开磁贴层，全部移走自动关闭（surface:auto IPC，磁贴增删 / 拖拽 / 跨窗口同步全部触发）。没有磁贴自然不开。
- **Win+D /「显示桌面」修复**：根因是 desktop.ps1 watch 只查 IsIconic，Windows 隐藏（而非最小化）磁贴层时永不恢复；现在 AboveDesk 加入 IsWindowVisible，watch 检测到隐藏/最小化立即还原（200ms），间隔 600→300ms；Electron 层再加 minimize 事件即时还原 + 500ms 兜底轮询。ToggleDesktop 实测磁贴层像素级不受影响（前后截图一致）。
- **独立功能窗格**：桌面磁贴点击此电脑 / 下载 / 文档 / 解压缩 / 工具箱 / 垃圾箱，开单独的轻量窗口（popup 模式，只显示对应功能界面），不再拉起整个控制面板。桌面快捷方式深链改 `--popup=fm --path=…`，未运行时直接只开弹窗不建主窗口。
- **此电脑磁贴双模式**：info（默认）显示各磁盘容量条（点击磁盘条打开该盘）；folder 模式与下载 / 文档统一文件夹样式，内嵌桌面 / 下载 / 文档 / 图片 / 视频快捷入口。磁贴菜单切换。
- **自检 84/84**（新增 syslink 双模式 / syncAuto / toggleDesk 断言）；uitest 断言改为状态翻转验证；新增 tests/wininfo.ps1、win-d-snap.ps1、--diag=、--popupshot= 调试通道。

### v1.0.4（八项功能级缺陷修复：对话框 / 系统桥 / 桌面图标 / 单磁动效）

这一版逐条修掉用户实测反馈的 8 个「点了没反应 / 点了没效果」问题。所有结论都来自**真机运行时证据**（像素采样 + 窗口枚举 + 窗口消息探针），不是推测。

**1. 应用内对话框（新增 `js/core/dialog.js`）**

根因：**Electron 根本不支持 `window.prompt()`**（运行时直接抛 `prompt() is not supported.`），而 `window.confirm()` 虽然能弹，却是系统原生阻塞框（样式不搭，还会卡住渲染进程）。原先 14 处交互全部依赖这两个 API，等于全部失效。

- 新增 `UI.prompt({title,value,placeholder})` → `Promise<string|null>`、`UI.confirm({title,message,danger})` → `Promise<bool>`；自绘对话框，串行排队，Esc / 回车 / 点遮罩均可取消。
- 替换全部 14 处：文件管理器（新建文件夹 ×2、重命名 ×2、回收站 ×2、FTP 地址、网络共享路径）、设置面板（方案重命名、方案删除、移除导入磁贴 ×2、重启资源管理器 ×4）、电源确认。

**2. 视频壁纸选文件**

根因：Electron 32+ 移除了 `File.path`，`file.path` 恒为 `undefined`，所以选完文件也拿不到路径。

- `electron/preload.js` 暴露 `getPathForFile(file)`（`webUtils.getPathForFile`）。
- 外观与风格里把「视频壁纸」拆成独立分区：**显示当前文件 + 「选择视频文件…」 + 「恢复渐变壁纸」**，不再藏在系统集成里。

**3. 任务栏美化真的生效了**

根因：在 Win11 26300 上 `ACCENT_POLICY` 对任务栏**完全无效**（切换前后截图像素级一致，采样值恒为 `D9DBDC`），且缺注册表前置条件。

- 重写 `native/taskbar.ps1`：真正起作用的是 `Themes\Personalize\ColorizationColor` 的 **alpha 字节 = 材质强度**（`00` → 完全透出壁纸、`FF` → 不透明、中间值 → 半透明 Mica 带强调色调），配合 `EnableTransparency=1`、`ColorizationAfterglow`、`ColorizationPrevalence=0`、DWM `ColorizationColor`、`TaskbarAl=1`。
- 首次 apply 后隔 350ms 再 apply 一次（实测必须，否则不生效）；watch 循环包 try/catch，单次异常只记日志不退出。
- 新增「还原强调色」（`-Action reset`），用首次写入前的备份原样回滚。

**实测四档像素采样**（任务栏区域平均色 + 6 点取样）：

| 档位 | 采样结果 | 结论 |
| --- | --- | --- |
| reset | `DADADA` | 不透明，已还原 |
| opaque | `D9DBDC` | 不透明 |
| clear | `CFE8EF` | 壁纸透出 |
| acrylic α64 | `D1E2EA` | 轻度半透明 |
| acrylic α180 | `D8DEEB` | 中度半透明 |
| blur | `D9DBDC` | 实测与 opaque 同值（本机不支持） |

强度滑块单调生效 —— 这是量化后才看得出来，肉眼全是「灰色」。

**4. 开始菜单美化真的生效了**

根因：Win11 26300 的开始菜单窗口**不是顶层窗口**，`EnumWindows` 枚举不到（扫全屏 26 个窗口都没有它），所以之前拿不到句柄、参数根本没写到。

- `native/startmenu.ps1` 的 `Find()` 增加 `ProbeAt(ScreenXs(), ScreenY())` 兜底：按菜单可能出现的位置用 `WindowFromPoint` 取点（x ∈ {屏宽/2, 60, 屏宽-60, 屏宽/4, 3屏宽/4}，y = 屏高-110），并保留原有顶层 / 子窗口枚举路径。
- Win 键改用 `SendInput` + `KEYEVENTF_EXTENDEDKEY`（`keybd_event(0x5B)` 在 Win11 上打不开菜单）。
- watcher 改为**菜单打开期间每次轮询都补写**（原来只在打开瞬间写一次，XAML 已画完所以看不到效果）。

实测：`list` 返回 `count:1, windows:["Windows.UI.Core.CoreWindow|1920x1032|65926"]`，`apply` 返回 `windows:1, accent:1, dwm:1`，截图确认菜单背景已透明。

**5. 磁贴加不到 Windows 桌面**

实测 v1.0.3 的链路是好的：点画廊卡片 → `desk:true` → 磁贴层渲染 `tileCount:1`（@ 850,42，252×252）。本轮未改代码，只补了诊断脚本 `tests/diag-desk2.js` 作为回归手段。

**6. 外观与风格同步到 Windows 系统**

原来「外观与风格」只换应用自己的皮肤，Windows 系统纹丝不动。

- 设置里新增「**同步到 Windows 系统**」分区：跟随系统的深/浅色、应用强调色、透明效果三个开关 + 「应用到系统」/「还原系统外观」。
- `js/core/native.js` 新增 `applyWinTheme()` / `applyWinAccent()` / `enableTransparency()` / `setTransparency()` / `restoreWinLook()`；`native/shell.ps1` 新增 `transparencyoff` 动作。
- 切换预设时若同步开关打开，会一并同步系统。

**7. 图标与右键补齐开关**

- `native/shell.ps1` 的 `$ALLOWED` 与主进程 `SHELL_KEYS` 新增 `HideFileExt` / `HideProtectedFiles` / `AutoArrangeIcons` / `HideDesktopIcons`。
- 设置里新增 6 个真实开关：显示文件扩展名 / 隐藏受保护的系统文件 / 自动排列桌面图标 / 隐藏全部桌面图标 / 隐藏「显示桌面」按钮 / 磁贴层接管桌面右键；另有「Windows 右键菜单设置」跳转按钮。
- `js/core/surface.js` 新增 `ctxEnabled()` / `applyCtxPolicy()`：磁贴层关闭右键接管时，桌面右键交回系统。

**8. 动效下沉到每个磁贴**

- 磁贴数据新增 `fxLevel` / `fxEnter`（未设置 = 跟随全局，不破坏既有习惯）；磁贴设置菜单里加「入场动画」「动效强度」两行，选项含「跟随全局」。
- `tiles/registry.js` 把设置写进 `el.dataset.fxLevel` / `el.dataset.fxEnter`；CSS 单磁覆盖规则特异度写成 `html[data-fx] .tile[data-fx-level=…]`（0,3,1）才能压过全局规则（0,2,1）。

**回归**

```bash
# 页面自检（104 条）
node_modules\electron\dist\electron.exe tools\run-selftest.js
# 系统桥接线契约（33 条：前端键 ↔ 主进程白名单 ↔ PowerShell 白名单）
set ELECTRON_RUN_AS_NODE=1 && node_modules\electron\dist\electron.exe tests\native-contract-test.mjs
# 全量 JS 解析（50 个）
set ELECTRON_RUN_AS_NODE=1 && node_modules\electron\dist\electron.exe tools\syntax.js
# 静态审计：JS 引用了但不存在的 id / 没被处理的数据属性 / 死代码
set ELECTRON_RUN_AS_NODE=1 && node_modules\electron\dist\electron.exe tools\audit.js
```

**已知限制（本版未改，属架构级改动）**

- 桌面磁贴层仍不是 Progman 的真子窗口，靠 Z 序实现；多显示器不支持。
- 专注模式独占系统 Esc 键。
- 部分系统构建上「模糊」材质与不透明表现一致（实测采样值相同），属系统本身不支持模糊背景。

### v1.0.5（磁贴上桌面三根因 / 栏目梳理 / 入口统一 / 窗口控制）
- 修掉「磁贴贴不到 Windows 桌面」的三根因：磁贴层窗口没有挂到 Progman 之上、Z 序判定写反、watch 进程退出后不重启。
- 设置栏目重新梳理，删除一批假开关；入口（系统入口磁贴 / 文件管理器 / 磁贴库）统一到同一套路径。
- 窗口控制（最小化 / 最大化 / 关闭）行为统一。

### v1.0.6（八条实测反馈 + 15 个磁贴全量真数据化）
- 按用户实测反馈修掉 8 个功能级问题；15 个系统磁贴全部换成真实数据（不再用演示数据）。
- 天气磁贴改为真实联网获取，`PRIVACY.md` 同步说明联网范围（天气 + 歌词）。
- 作废 `Store.state.quick` 这类假开关容器，从存档里迁移清掉。

### v1.0.7（排版 / 正在播放 / 展板 / 便签 / 工具箱 / 天气城市）
- 修排版与截图中暴露的一批问题：长文本折行、卡片高度错位、面板滚动重叠。
- 音乐磁贴补「正在播放」卡片与进度条；大文件夹展板交互重做；便签与工具箱细节修正；天气磁贴支持城市选择。

### v1.0.8（第四批实测反馈 10 条）
- 逐条修掉第四批 10 条实测反馈。
- 补打包版冷机首次启动的稳定性问题：桌面磁贴层首次 pin 现编 C# 超过 `runPS` 超时（12s）导致「窗口建了但桌面上看不见磁贴」，超时放宽到 25s 并加 900ms 重试。

### v1.0.9（顶部合层 / 音乐律动 / 设置精简）
- 顶部两层合并成一行（自绘最小化 / 最大化 / 关闭，双击空白最大化）。
- 音乐磁贴律动改真频谱（WebAudio `AnalyserNode`），SMTC 退回 CSS 动画；新增歌词窗口（LRC 解析 + 三行滚动）。
- 设置分类精简，细节收进折叠块。

### v1.0.10（设置按功能拆成 18 类 + 全量点击/排版审计）
- 设置从合并分类改回细分 18 类，一个 sec 只挂一个 tab；侧栏加分组标题。
- 新增 5 个运行时探针（命中测试 / 溢出 / 重叠 / 真实点击 / 截图），量出三个真 bug：折叠块内容不隐藏、面包屑溢出、`Desktop.tidy()` 跨行大磁贴压行。

### v1.0.11（磁贴交互重构 / 音乐遥控 + 歌词 / 磁盘口径 / 文案）
- **磁贴交互重构**：只有右下角缩放把手（`.tile-grip`）与底部中间的移动横条（`.tile-move`）能拖动，磁贴正文全部放行；3px 位移阈值提到 `pointermove` 层，修掉「按下就抖一下」。
- **文件夹磁贴里的应用能点了**：cover 视图（1 行高）原先根本不渲染 `t.apps`，补上前 4 个应用条目。
- **音乐遥控**：GSMTC 不可用时兜底发虚拟媒体键（`keybd_event(VK_MEDIA_*)`），上一首 / 下一首 / 播放暂停都能真控；歌词接入 lrclib.net。
- **磁盘口径统一**：`fs:drives` 与 `system:disks` 统一走 `system.ps1 -Action disks`，光驱 / 可移动盘也单独可点；「此电脑」磁贴加「磁盘 + 常用目录一起」档；文件管理器侧栏加合并开关。
- 删除「付费软件」「不联网」等不实文案（index.html + README + PRIVACY + LICENSE）。

### v1.0.12（任务栏透明真修复：能透出壁纸，而且点了立刻生效）

这一版把上一版「Win11 24H2 不能透明」的结论推翻了 —— 用户是对的，Windows 任务栏**可以**透明。所有结论都来自真机像素采样。

**根因：写完注册表没人叫醒它**

`Themes\Personalize\EnableTransparency` 才是决定任务栏透不透明的键（实测 ET=0 → 任务栏 `#1C1C1C` 实心；ET=1 → 壁纸真的透出来，像素逐点跟随壁纸起伏）。上一版写完注册表就退出，而 shell 只在 explorer 启动时重读 Personalize —— 所以界面上点了没反应。

- 改法：写完立刻广播 `WM_SETTINGCHANGE("ImmersiveColorSet")`（Windows 自己切「透明效果」用的就是这条路），shell 原地重绘，**不用重启资源管理器**；实测 ET 0↔1 来回切换任务栏像素实时跟随。
- 写完读回校验 `EnableTransparency`，被系统策略 / 安全软件拦下时如实报错，不假装成功。

**三档语义（全部实测有效）**

| 档位 | 做法 | 实测结果 |
| --- | --- | --- |
| 不透明 | `EnableTransparency=0` | 任务栏 `#1C1C1C` 实心 |
| 半透明 | `EnableTransparency=1` | 壁纸真的透出来（Mica 自带约两成压暗） |
| 全透明 | 半透明 + 触边隐藏 | 任务栏整条收走，壁纸 100% 露出，鼠标碰屏幕底边任务栏浮现 |

**触边隐藏是自己实现的**

系统的自动隐藏开关在 Win11 24H2 上改不动，两条系统路线都实测无效：`SHAppBarMessage(ABM_SETSTATE)` 返回成功但任务栏纹丝不动；`StuckRects3\Settings` 偏移 `0x08` 改成 `0x22` 并重启 explorer 也不生效。但 `ShowWindow(SW_HIDE/SW_SHOW)` 作用在 `Shell_TrayWnd` 上是有效的 —— 隐藏后任务栏区域像素变成壁纸原色。于是「全透明 / 触边隐藏」由我们自己实现：常驻进程轮询光标位置（120ms 一次），离开任务栏区域就藏起任务栏，碰到屏幕底边就浮现。退出应用时一定把任务栏还回去。

**顺带修掉的越权写入**

上一版每次 apply 都会写 `Personalize\ColorizationColor` / `DWM\ColorizationColor` —— 那是**系统强调色**，任务栏根本不吃（洋红探针 + explorer 重启后像素不变），却会改掉用户整个系统的配色。现在这些键一律不写，任务栏只管 `EnableTransparency`；系统强调色交回应用里独立的强调色功能。

**其它**

- 档位改名并做存档迁移：旧的 `off / blur / acrylic / clear` 自动映射到新的 `不透明 / 半透明 / 全透明`，老用户不用重设。
- `SetWindowCompositionAttribute` 的 `ACCENT_POLICY` 降级为 Win10 / 早期 Win11 的兼容路径（24H2 上实测是空操作：rc=1 但像素不变）。
- 常驻 watch 进程不再每 4 秒广播一次（首次 + 之后每 5 轮补一次），避免无谓的 shell 全局刷新。

### v1.0.16（开始菜单背景透出底层应用 / 告别纯色）

- **修复「开始菜单背景是纯色」**：方案里的「全透明」开始菜单档此前错映射到 `ACCENT_ENABLE_TRANSPARENTGRADIENT`（只画一层带 alpha 的纯色、不做背景模糊），而且不透明度直接用了滑条原始百分比，结果开始菜单被一整块浅色盖住、看不到后面的应用窗口。现在该档改走 `ACCENT_ENABLE_ACRYLICBLURBEHIND`（亚克力模糊），不透明度按设置页预览同一公式换算（滑条 62% ≈ 19% 着色），底层应用界面透出来并被模糊；「仿 macOS · 从容」「浮岛玻璃 · 晨曦」等内置方案随之恢复毛玻璃观感。

### v1.0.15（桌面风格方案 / 磁贴修复 / 音乐律动 / 删经典模式 / 强化小组件）

- **文件夹磁贴双击能打开添加的应用**：根因是应用条目绑了 `click` 启动、磁贴又绑了 `dblclick` 打开文件夹窗口，双击应用时两个事件都触发、还弹出文件夹窗口盖住观感；现在双击应用只启动应用（带 350ms 去重），绝不弹文件夹窗口。同时修复手动添加应用时把真实目标读成不存在的 `r.real` 字段（应为 `r.target`），UWP / 快捷方式嵌套目标也能正确启动。
- **音乐磁贴新增三种律动特效**：磁贴菜单里「律动特效」可选 频谱 / 涟漪 / 光晕 / 旋转，播放时封面按所选方式律动，暂停即静止；原来只有频谱条和黑胶变体。
- **美化方案改为切换整个 Windows 桌面风格**：方案应用时一次性下发系统明暗主题、强调色、任务栏材质与布局、开始菜单、桌面图标、右键样式、Dock 皮肤（只写 HKCU，随时可切回）。软件自身的预设退为配套视觉基调。
- **修复「原生质感方案让很多按钮消失」**：根因是 `[data-preset="win"] .menubar{display:none}` 把顶部菜单栏藏了；已删除，任何方案都不会隐藏功能入口。
- **新增「仿 macOS · 从容」内置方案**：浅色 + 玻璃 Dock + 居中隐藏搜索框的任务栏，一键切出 Mac 风桌面。
- **删除桌面磁贴经典模式**：设置与首次引导里的「经典模式」入口全部移除，统一为桌面磁贴模式；老存档里选过经典模式的开机自动归正。
- **强化小组件面板**：面板加系统风格顶栏（标题「小组件」+ 管理/收起入口），点「管理」直达磁贴设置增减小组件；面板高度测量计入顶栏，内容不再被截。说明：Windows 11 原生小组件面板是封闭的（只允许商店注册的官方 Widget Provider，连微软自家 ToDo 都进不去），第三方程序无法把内容塞进去，因此小组件由本软件自带、锚定在任务栏小组件按钮位置实现。

### v1.0.14（任务栏整条全透明 + 退出后保持透明）

- **任务栏「全透明」改成整条 100% 透明**：上一版用 `SetWindowRgn` 只能裁掉没有按钮的空白段，按钮所在的三段仍是不透明色块，看起来「只透明了一部分」。Win11 24H2 的任务栏背景由 XAML 内容桥里的两个背景 Rectangle（`BackgroundFill` / `BackgroundStroke`）绘制，改窗口材质属性透不透都盖不住它；唯一能做到「背景全透、图标实心」的办法是把这两个画刷置空（TranslucentTB / SlimTB 走的也是这条路）。本版随包附带 MIT 开源的 SlimTB 组件（`native/slimtb/`）：开启全透明时注入一次 explorer 改画刷，随即结束控制端进程 —— tap.dll 驻留 explorer、画刷保持置空，且没有控制端再「有最大化窗口就还原」，因此**无论是否有最大化窗口，整条任务栏都透明，图标照常实心可点**。
- **退出软件后透明继续保留**：常规美化在退出时会还原系统，但全透明档特意不还原 —— 控制端已结束、tap.dll 驻留，任务栏会一直透明到下次开机或手动重启 explorer。只有你在设置里主动切到「不透明 / 半透明」档（或点重置）才会还原。
- **SlimTB 内置为核心能力**：设置里不再出现「获取 TranslucentTB」的下载按钮，改为明确标注「已内置」——组件随软件一起分发，选「全透明」即生效，无需另外安装任何东西。
- **修复「点全透明没反应」**：explorer 重启 / 系统刷新后 tap.dll 会丢失、透明失效，但前端缓存和主进程缓存都以为「已经透明」，导致再点按钮被跳过。现在显式点档位一律强制重新注入，透明失效时点一下即可恢复。
- 兼容性：已在 Windows 11 build 26300 实测；个别安全软件可能对「向 explorer 注入 DLL」提示告警（与 TranslucentTB 同类行为），组件源码与许可见 `native/slimtb/LICENSE`。

### v1.0.17（真 Windows 小组件板：MSIX 原生提供程序 / 删除假小组件面板 / 删除开机引导）

- **真正接入 Windows 11 小组件板**：新增 `native/widget-provider/` —— 一个 C# / Windows App SDK 的进程外 COM 提供程序，实现官方 `IWidgetProvider`，在 MSIX 清单里用 `windows.appExtension`（名称 `com.microsoft.windows.widgets`）注册，声明 7 种小组件（时钟天气 / 系统监控 / 日历 / 便签 / 便签墙 / 音乐 / 快捷开关）。小组件板用 `CoCreateInstance` 激活它，卡片按 **Adaptive Cards** 渲染 —— 小组件板只认这个，不认 HTML/JS，所以每种小组件都单独写了卡片模板。
- **数据通道是进程外的**：提供程序是独立进程（官方明文：生存期与小组件无关），所以主进程把磁贴快照（天气 / CPU 内存 / 便签 / 音乐 / 快捷开关 / 42 格月历）写成 `widget-data.json`，提供程序读取；反向的「打开应用」走具名管道 `InfiniteDesk.WidgetPipe`。已实测：主程序真机启动写出了含真实天气/系统/便签/日历的文件，提供程序侧读得到，管道双向通。
- **删掉上一版的假小组件**：v1.0.13 那个「磁贴加入小组件 → 挂在任务栏小组件按钮上方弹出玻璃面板」是自绘窗口，**并不是 Windows 小组件板**，面板样式也与系统小组件完全不同，容易被误认为已经接进系统。现已连根拔除：删掉 `js/core/widget.js`、磁贴菜单的「加入小组件」入口、`?widget=1` 宿主窗口分支、`widget:*` IPC、`taskbar.ps1 -Action widgetrect` 与整套 `.widget-mode` 样式。任务栏的「小组件按钮」开关（系统自带的天气/资讯入口）保留不动 —— 那是真功能。
- **同时放弃 PWA/Edge 路线**：PWA 路线要求公网可安装的端点，且与 MSIX 包身份无法集成，对本场景工程上不可行。（不是「官方已弃用」——官方文档至今仍在维护那一页，别乱说。）
- **删除开机引导**：首次启动那个「无限桌面 · 磁贴模式」引导页整体移除（HTML / JS / CSS / `onboarded` 设置项 / 菜单入口），启动后直接进控制面板。

### v1.0.22（VPN 窗格与磁贴重做 / 此电脑磁贴主题统一 / 启动与内存再优化）

- **网络 VPN 独立窗格界面重做**（磁贴点进去的窗口）：从一整页纵向堆叠改成「左侧栏 + 右侧内容区」两栏布局。左栏固定显示品牌标识、状态卡（运行状态徽章 + 核心运行状态 + 当前模式 + 当前节点）、带计数的三个分页（订阅与配置 / 节点与策略组 / 核心与代理）以及底部的「配置只保存在这台电脑」说明；右栏顶部是面包屑（网络 VPN / 当前页）与合规声明，底部固定代理模式分段控件（规则 / 全局 / 直连）与内核控制器地址。订阅页改成卡片列表（图标、名称、文件/链接徽章、节点 / 策略组 / 规则数量与更新时间、更新 / 设为当前 / 删除按钮）与更紧凑的内联添加表单；节点页新增搜索框，可即时过滤节点与策略组、无匹配时给出空态；核心与代理页改成「代理核心 / 系统代理」双列卡片 + 深色终端风格的实时日志卡片，窄窗口自动折成一列。深色「夜色霓虹」预设同步适配（深色玻璃侧栏与卡片、墨色文字反转）。
- **网络 VPN 磁贴本体同步优化**：状态徽章改为带状态点的胶囊（运行中琥珀色 / 已连接绿色 / 已停止灰色），底部动作按钮对比度提高，磁贴内选择器全部限定在 `.tile.t-vpn` 作用域，避免与窗格样式互相污染。
- **「此电脑」磁贴不再是黑块，与其它白色磁贴统一**：原实现把 `.syslink-tile` 背景写死成深蓝渐变（#1E3A8A → #0C4A6E）配白字，在任何浅色预设里都像一块黑砖。现在改为随主题的半透明玻璃面板：浅色下为白色半透底 + 白色高光描边、图标使用强调色、标题与副标题跟随主题墨色；「夜色霓虹」深色预设下切换为深色玻璃底 + 浅色文字。原有磁盘容量条与「磁盘与常用目录」等模式结构不变，外层卡片材质仍由「磁贴美化」里的统一风格控制。
- **启动速度优化**：启动时磁贴在控制面板里被挂了两遍（`applyAll()` 挂一次、随后 `boot()` 再挂一次），且控制面板的磁贴容器 `#desktop` 本身是隐藏的 —— 等于每次启动白建两套隐藏磁贴 DOM 与定时器。现在 `applyAll({ skipTiles: true })` 跳过挂载，只在桌面磁贴层挂一次；控制面板不再挂隐藏磁贴（`Tiles.mountAll()` 在隐藏宿主中直接跳过，自测用 `force` 显式挂载），同时也省掉这些隐藏磁贴的天气联网 / 系统采样 / 轮询定时器。控制面板启动时磁贴库画廊延后到下一帧空闲再渲染，并且不再强制同步读取滚动容器布局。本机实测（同一环境多次采样）：`domReady` 681–717ms → 569–592ms，渲染层 `DOMContentLoaded` 530–562ms → 426–443ms，`did-finish-load` 722–758ms → 601–627ms。
- **内存与后台开销**：控制面板不再常驻十余颗隐藏磁贴的 DOM 与轮询（实测 Tab 私有内存约 98–101MB → 88–94MB）；时钟从每 15 秒唤醒改为对齐整分钟边界更新（每分钟一次，误差反而更小），窗口隐藏时不排下一次、恢复可见时立即补一次；垃圾箱清理定时器避免重复注册。
- **更新版本号**：1.0.22；样式版本 `app.css?v=133`。

### v1.0.21（仿 macOS 五套形态 / 图标美化 / 字体美化 / 磁贴统一风格 / 整套预设）

- **仿 macOS 五套 Dock 形态，随预设一键切换**：参照 Atrium Desktop、MacDock、LumeDesktop、Nexus，在原「仿 macOS · 从容」之外新增「浮岛 Atrium」（全透 + 大图标 + 仅图标，开始菜单大圆角通透）、「经典 MacDock」（毛玻璃条 + 图标与标题同显 + 亚克力开始菜单）、「极光 Lume」（深色极光壁纸 + 紫色强调色 + 圆形深色图标底板）、「玻璃 Nexus」（青色玻璃水环壁纸 + 玻璃底板 + 大占比图标）；每套配专属 2560×1440 壁纸与 Dock / 桌面图标 / 图标 / 字体 / 磁贴参数，在「美化方案」里点「一键应用」整套下发到 Windows（壁纸、标题栏着色、明暗、强调色、任务栏、开始菜单、桌面图标、去箭头与重绘、界面字体，随后自动重启资源管理器）。
- **图标美化（设置 › 图标美化）**：去掉快捷方式左下角箭头（写 `Shell Icons\29` 指向全透明图标，原值可还原）；把桌面快捷方式统一重绘为圆角方形 / 超椭圆 / 圆形 / 方形并套统一底板（自动 / 浅色 / 深色 / 强调色 / 玻璃 / 无底）与图标占比（小 / 标准 / 大）；实时读取系统当前状态；「一键自动优化」= 去箭头 + 按所选外形重绘 + 桌面图标中等大小 / 宽间距 / 隐藏扩展名；「还原图标」恢复所有原图标与箭头。仅修改当前用户与桌面 `.lnk`（公共桌面快捷方式需管理员权限，修改不了的会计入失败数并跳过），原图标位置与箭头原值自动备份。
- **字体美化（设置 › 字体美化）**：选择本机已安装字体（常用 / 全部已安装分组）+ 字号四档（小 / 标准 / 大 / 特大）+ 字体平滑（ClearType / 灰度 / 关闭），写入 `WindowMetrics` 六项 LOGFONT 与平滑注册表并通过系统接口即时广播（已打开的旧窗口标题栏新开窗口生效）；首次修改自动备份原字体，可「还原系统字体」；另可单独设置本应用界面字体（跟随系统 / 雅黑 / 等线 / 楷体 / 宋体）。字体预览实时展示所选字体、字号和平滑方式。
- **磁贴统一风格（设置 › 磁贴美化）**：新增统一的磁贴样式工具 —— 六种材质（玻璃 / 液态玻璃 / 纯色 / 描边 / 霓虹 / 纸感）、磁贴透明度与圆角、阴影四档、边框四档、内边距三档、背景模糊四档，一次设置软件内所有磁贴（天气 / 音乐 / 日历 / 便签 / 文件夹…）立即统一生效，并用真实磁贴做实时预览。
- **所有设置都能存成预设、一键切换**：预设快照新增图标美化、字体美化与磁贴统一风格；「美化方案」页提供「添加为预设」（可把当前全部设置另存命名）、导入 / 导出预设（含系统部分）、重命名 / 删除自定义预设，并按「仿 macOS · Mac 家族」「经典风格」「我的预设」分组展示，卡片上直接标出壁纸、Dock 形态、桌面图标、图标 / 字体 / 磁贴风格。
- **修复播放器全屏时顶部/底部功能栏无法触发**：原实现是让画面区 `#vidStage` 单独进全屏，而顶部工具栏 `.vhead` 与底部控制栏 `.vctl` 是它的兄弟节点、留在全屏层之外，所以全屏后两块功能栏既看不见也点不到。现在改为整窗 `#vwin` 进入全屏，两条栏改为 `position:absolute` 浮层 —— 鼠标移到屏幕顶部 64px 内浮出顶栏、移到底部 96px 内浮出控制栏，移开后延时自动收起（VLC / PotPlayer 的常规做法）。全屏态用浏览器原生 `:fullscreen` 伪类判定，不依赖 JS 事件是否派发，避免某些窗口环境下 `fullscreenchange` 不触发导致浮层规则失效。
- **播放器支持本地视频文件夹**：顶栏新增「添加文件夹」按钮，用系统原生「选择文件夹」对话框选目录（可多选），主进程递归扫描其中的视频与外挂字幕（最深 3 层、最多 800 个文件，自动跳过 `INDEX_SKIP` 之类的系统目录），结果直接进播放列表；也可以把文件夹拖进播放窗。播放列表里新增「已添加的文件夹」区块，可随时移除某个目录或整目录重新扫描。视频扩展名白名单统一扩充（rmvb / rm / m2ts / vob / divx / f4v / mts / asf / rmp），字幕补充 ass / ssa / sub —— 原先播放器与文件管理器两处白名单不一致。视频磁贴的设置菜单里也有「添加视频文件夹」入口。
- **新增「网络 VPN」磁贴**（2×2）：支持用订阅链接或 yml 配置文件添加 mihomo / clash / v2ray 方案 —— 链接可直接粘贴订阅地址（http/https，自动拉取），yml 文件用系统对话框选取，纯 v2ray 链接列表与 base64 订阅也会自动转成 Clash 格式导入。功能窗格（`?popup=vpn`）分三页：订阅/配置、节点、核心与代理 —— 节点可测延迟并一键切换，模式可切规则 / 全局 / 直连，可一键开关系统代理（写 HKCU 并广播 `InternetSetOption`），还能查看核心日志与实时上下行速率。
- **内置代理内核，开箱即用**：v1.0.21 起随包分发一个 Mihomo 内核（GPL-3.0，官方原版二进制未做任何修改，许可全文随包），装上就能用，**不必再自己装 Clash Verge 或 mihomo**。内核以独立子进程运行，本应用通过它的本机 controller 接口（`127.0.0.1:9097`，带密钥）管理节点、策略组与代理模式 —— 与 Clash Verge / CFW / NekoRay 同一架构。本机已装的 mihomo / clash 仍会被自动探测到，可在「核心与代理」页切换使用哪一个。安装包因此增大约 30 MB。
- **内核启停改得更可靠**：以前点「启动核心」只要子进程拉起来就算成功，内核因为端口占用或配置有问题秒退时，界面还显示「核心运行中」。现在启动前会先清理上次异常退出残留的内核进程、再检查控制器端口是否被占用（占用就明确告诉你被谁占着），启动后要等控制器**真的应答**才算成功；失败会把内核自己的报错行（端口占用、配置错误等）原样带出来。
- **合规声明**：网络 VPN 窗口顶部固定一行说明 —— 「本功能仅用于在合法授权的网络环境中访问资源，使用者须自行确保使用方式符合当地法律法规与网络服务条款。」仅作声明，不做任何地区限制或强制拦截。
- **修复「某些风格预设会隐藏相关按钮和文字」**：真凶不在桌面预设本身（227 条预设规则里 0 条隐藏元素），而在**开始菜单皮肤** —— `classic` / `min` 两种皮肤的 CSS 把整块「最近使用 + 快捷入口」（极速搜索 / 磁贴商店 / 添加磁贴 / 工作台 4 个按钮）`display:none` 掉了，而内置方案 `sch-win` / `sch-mac-macdock` 又把开始菜单皮肤写死成这两种，于是「一键应用方案」之后那 4 个入口就人间蒸发。现在两种皮肤的侧栏改为**面板底部的横排栏**（最近使用变成换行小标签，4 个快捷入口排成四列网格），任何皮肤、任何预设、任何方案下这 4 个按钮都在（已用 4 预设 × 3 皮肤 × Electron DOM 探针逐格验证）。另外经典右键菜单原本把每一项的图标全藏了（文字保留），现在恢复显示；切换桌面预设时开始菜单皮肤会自动回到「跟随预设」，不再被老存档里写死的皮肤卡住。
- **所有磁贴统一设计规格**：此前 16 个磁贴各写各的 —— 内边距有 7 类被写死覆盖（设置里的「内边距」档位对它们完全无效）、标题字号有 11 种写法、长标题有一半是硬裁切、右上角设置小点会和自绘头部内容重叠、还有磁贴把背景写死（蓝紫渐变 / 固定深色 / 固定白字）跟统一材质打架。现在 `css/app.css` 里有一份**单一规格表**（标题 / 副标题 / 角标 / 分区标题四套字号字重色 + 内边距 + 圆角 + 阴影 + 边框 + 右上角预留位），全部磁贴改用这套变量：内边距档位（紧凑 10 / 标准 14 / 宽松 18）对每一颗磁贴都真实生效，标题统一 12.5px/650、副标题 11px/500，长标题全部走省略号，右上角小点有了专门的预留位不再压住内容，材质档位也能作用到每一颗磁贴（包括之前写死背景的那几颗 —— 语义色块改成磁贴内部的圆角面板，外层卡片的材质照常生效）。
- **功能启动的内存占用优化**：核心思路是**看不见的东西不轮询**。控制面板与独立功能窗格里磁贴容器是隐藏的，却一直在跑定时器：每 5 秒问一次系统媒体会话、每 2 秒重写一次小组件板数据、每 200ms 滚动一次歌词条。现在统一先问「这个窗口里有没有看得见的这类磁贴」—— 没有就不启动对应的定时器（音乐磁贴有 15 秒看门狗，用户后加磁贴也能自动恢复）；窗口隐藏时停止绘制与推送；歌词滚动条改成自愈式监督器（磁贴进入桌面层后自动续上）；天气磁贴不再重复做反查、窗口不可见时暂停轮询。实测（同一构建内开/关对比，20 秒采样）：空闲场景下 `system:nowplaying` 由 6 次/20s 降到 0 次、`widgetBoard:data` 由 4 次/20s 降到 0 次；桌面磁贴层场景下 `widgetBoard:data` 由 6 次/20s 降到 0 次；功能窗格场景下 `nowplaying` 由 10 次/20s 降到 0 次、`system:stats` 由 22 次/20s 降到 12 次/20s。
- **更新版本号**：1.0.21；样式版本 `app.css?v=132`。

### v1.0.20（桌面应用栏目 / Dock 图标展示可选 / 桌面图标样式 / 方案配置补全）

- **设置 › 应用 › 桌面应用**：新增「桌面应用」栏目，把能放到 Windows 桌面的入口集中在一处 —— 10 个应用（可直接「打开」、「桌面图标」、带磁贴的还能投「磁贴」）、全部可添加到桌面的磁贴（含导入的磁贴包）、Windows 原生系统入口（此电脑 / 回收站 / 网络 …），点一下即可打开或放到桌面。
- **Dock 栏（任务栏）按钮可选「长条」或「仅图标」**：任务栏 › 布局 新增「已打开应用的按钮」三档：仅图标（像 Dock 一样只显示小图标）/ 挤满才合并 / 图标 + 标题（现在这种长条），切换后重启资源管理器生效。
- **桌面图标样式**：新增桌面图标完整的样式控制（大 / 中 / 小图标、紧凑 / 标准 / 宽间距、自动排列、隐藏扩展名、隐藏图标），修正原来「大 / 中 / 小」档位整体偏大一档的映射（96 / 48 / 32）；首次修改前自动备份原值，可一键还原。
- **美化方案配置补全**：4 套内置方案现在同时配置 Dock 与桌面图标 —— 仿 macOS 与浮岛玻璃 / 夜色霓虹：Dock 只显示图标（仿 macOS 用大图标 + 居中 + 全透明）、桌面图标中号 + 宽间距 + 隐藏扩展名；原生圆角：Dock 挤满才合并、桌面图标中号 + 标准间距 + 显示扩展名。老存档里的内置方案会自动升级到新版配置，自定义方案不受影响。
- **更新版本号**：1.0.20；样式版本 `app.css?v=130`。

### v1.0.19（整机美化方案 / 系统右键菜单 / 应用图标重做 / 视频缓冲优化）

- **美化方案真正改变整个 Windows 桌面**：内置 4 套方案（浮岛玻璃·晨曦 / 原生圆角·高效 / 夜色霓虹·沉浸 / 仿 macOS·从容）现在一键同时切换 —— 桌面壁纸（随包 4 张 2560×1440 壁纸，首次改壁纸前自动备份原壁纸，可「恢复原壁纸」）、窗口标题栏与边框着色（ColorPrevalence + 强调色，并用 DwmSetWindowAttribute 让已打开的窗口立刻变色）、系统明暗、强调色、任务栏 Dock（全透明 / 对齐 / 小图标 / 隐藏搜索 / 隐藏小组件 / 不合并）、开始菜单、右键样式、桌面图标大小，应用后自动重启资源管理器并重挂透明任务栏与开始菜单监听（约 10–20 秒）。自定义保存的方案也会记录壁纸与标题栏着色。
- **修复批量写入任务栏布局整组失败**：主进程批量校验不认带下划线的键名（`Start_IrisRecommendations` 等）、单个受保护键（新版 Win11 的 `TaskbarDa`）写失败会拖垮整批；现改为逐项容错写入并回报失败项，同时修复「还原强调色」误删整份备份导致壁纸备份丢失的问题。
- **文件管理器接入系统右键菜单**：新增 `native/ctxmenu.ps1`（常驻宿主，真实 IShellFolder + IContextMenu 弹出 Windows Shell 菜单，含打开方式 / 发送到 / 属性 / 第三方 Shell 扩展），主进程 `shell:ctxmenu` IPC 长连接复用；文件上右键走系统菜单，空白处右键走文件夹背景菜单，失败时自动回退到应用内菜单；双击视频直接进内置播放器。
- **应用栏目扩充与桌面图标重做**：应用由 7 个扩充到 10 个（新增 磁贴库 / 美化方案 / 全局搜索，音乐改为音乐播放器），全部可单独创建 Windows 桌面图标或投放到桌面磁贴；图标改为 Canvas 完整绘制（双色对角渐变 + 顶部柔光 + 斜向玻璃高光 + 底部压暗 + 内描边 + 带投影的白色符号），修复之前独立 SVG 引用不到页面图标导致桌面图标只剩纯色方块的问题，磁贴库卡片直接预览同一张图标。
- **视频播放器缓冲提速**：去掉播放窗大面积 backdrop-filter、video 改用 preload=auto、切换视频只设一次 src 不再重复 load() 打断缓冲，新增环形缓冲指示与按区间实时绘制的缓冲进度条（progress / seeking / canplay 等事件驱动）。
- **更新版本号**：1.0.19；样式版本 `app.css?v=129`。

### v1.0.18（磁贴库重做 / 视频播放器 / 应用栏目 / 对齐与设置修复）

- **磁贴库重做并与「磁贴包」整合**：补齐磁贴库窗口缺失的整套样式（标题栏、标签栏、滚动区、网格卡片），修复之前排版错乱、内容溢出、搜索与关闭按钮被挤到点不到的问题；每张卡片改用**真实磁贴缩略图**预览，不再用图标占位；设置里的「磁贴包」分区移除，导入的磁贴包并入磁贴库「磁贴包」标签页（启停 / 尺寸 / 上桌面 / 逐条开关 / 导出 / 移除 / 下载模板 / 去商店）。
- **新增视频播放器**：`#vidwin` 玻璃风格播放窗口（与 mac / win / min / neon 主题统一）：本地视频播放、播放列表、拖入文件、进度拖动、音量与静音、0.5×–3× 倍速、画面比例（适应 / 填充 / 铺满）、全屏、截图（保存到「图片\InfiniteDesk 截图」）、`.srt/.vtt` 外挂字幕、记忆播放进度；快捷键 Space / ←→ / ↑↓ / F / M / [ ] / N / P / S / C / Esc。独立窗格 `?popup=video`，从磁贴、桌面图标、应用栏目都能打开，同类型窗格单实例。
- **新增视频磁贴**：`tiles/video/`（2×2），显示当前文件名、播放 / 暂停、上一首 / 下一首、进度条与时间，点击打开播放器；桌面层通过跨窗口状态同步显示「播放中」与进度。
- **新增「应用」栏目**：磁贴库新增「应用」标签页（视频播放器 / 文件管理器 / 解压缩 / 实用工具箱 / 垃圾箱 / 音乐磁贴 / 控制面板），每项都可以单独创建 Windows 桌面图标或直接投放对应磁贴；桌面快捷方式直接指向 InfiniteDesk 本体并带 `--popup=…` 参数。
- **修复磁贴右上角设置跑到桌面左上角**：`TileMenu.position()` 在锚点被重绘替换后按磁贴 id 找回当前元素，找不到时居中显示并做视口边界裁剪。
- **完善磁贴对齐与缩放**：开启「自动对齐网格」时拖动整格吸附并显示参考线；关闭时按其它磁贴的真实位置吸附边线与中线（兼容桌面层像素坐标）；右下角缩放实时按网格单元吸附并显示 `W × H` 尺寸气泡；磁贴设置新增「对齐到网格」「水平居中」，右键菜单同步加入；尺寸列表包含更多档位并正确高亮当前尺寸。
- **修复磁贴提示（toast）上浮到其它应用**：桌面磁贴层被点击激活时立即释放焦点并尽快重新压回桌面正上方。
- **设置「音乐磁贴」分区移除**：音源名称输入迁到「桌面磁贴」分区底部，桌面磁贴相关设置集中在一处（设置分区现为 16 类）。

### v1.0.13（小组件归属 / Win+D 磁贴 / 预设不碰系统 / 任务栏真全透明 / 单关闭栏）

- **磁贴新增「加入小组件」**：每颗磁贴现在有两个归属 —— 「放到 Windows 桌面」和「加入小组件」，二者互斥。加入小组件后，鼠标压到任务栏最左侧的小组件按钮，磁贴就在按钮正上方的玻璃面板里弹出；面板高度自动贴合内容，数据与控制面板共用同一份存档，改一边另两边同步。按钮矩形用 UI Automation 认「小组件 / Widgets / 天气」，不写死坐标，任务栏布局变了每分钟重认一次。
- **Win+D / 显示桌面不再收走磁贴**：根因是 Win+D 把 Progman 提到最前，磁贴层（TOOLWINDOW）没被最小化却被压到桌面之下，此时 `SetWindowPos` / `BringWindowToTop` 全部无效。修法是 watch 状态机检测到「磁贴层在桌面之下」时给它 `HWND_TOPMOST`，桌面恢复后再撤掉；轮询提到 200ms。实测 Win+D 前后磁贴全程可见。
- **风格预设只作用于本应用**：预设与强调色不再联动改 Windows 系统。设置页「系统明暗」改成 `不修改 / 浅色 / 深色`，只有这一页会写系统；「外观与主题」分区里的操作仍按各自的明确语义执行。应用自身的深色判定改为读系统真实值（`AppsUseLightTheme`），不再从预设推断。
- **任务栏「全透明」真做到 100%**：任务栏材质是 XAML 内容桥画的，改材质属性透不透都是压暗的。改用 `SetWindowRgn` + `CombineRgn(RGN_DIFF)` 把没有按钮的空白段整段裁掉，那里不再绘制任何材质，壁纸原样透出；按钮照常显示可点。`clearrun` 常驻进程每 0.7s 用 UI Automation 重算按钮区间，布局变了自动跟上；`full` 档关掉旧的材质 watch（它会把窗口区域顶回去）。实测裁剪后任务栏空白段像素与隐藏任务栏后的纯壁纸完全一致。
- **文件管理器独立窗只剩一个关闭**：`popup-mode` 下隐藏应用内的关闭按钮，只保留系统标题栏那一个，不再出现上下两排 ×。
