# 第三方与开源声明 · THIRD-PARTY NOTICES

无限桌面 InfiniteDesk 3.2.0 ｜ 更新：2026-12-03

## 1. 代码依赖

**前端：无。** `index.html` / `css` / `js` 里不包含任何 npm 包、框架、polyfill、CDN 资源或压缩后的第三方脚本，全部为原创实现，源码可直接阅读。

**桌面外壳（仅打包 exe 时）：Electron。** `dist/` 里的绿色版使用 Electron 33 作为窗口外壳，它会把 Chromium 一起打包进产物：

| 组件 | 版本 | 许可 | 说明 |
| --- | --- | --- | --- |
| Electron | 33.4.11 | MIT | 主进程只负责开窗、拦截外链、记忆窗口位置 |
| Chromium | 随 Electron | BSD-3-Clause 等 | 渲染引擎，许可全文见 `LICENSES.chromium.html` |
| Node.js | 随 Electron | MIT | Electron 内嵌运行时 |

以上组件均在 `dist/InfiniteDesk-win32-x64/` 内附带原始许可文件（`LICENSE`、`LICENSES.chromium.html`），未做修改。
如果改用 WinUI3/WPF + WebView2 宿主，则不再分发 Chromium，只依赖系统自带的 WebView2 运行时。

运行时仅使用浏览器/WebView 内建能力：

| 能力 | 来源 | 说明 |
| --- | --- | --- |
| `CompressionStream` / `DecompressionStream` | 操作系统运行时（Chromium / WebView2） | 提供 deflate 压缩流 |
| IndexedDB / localStorage | 操作系统运行时 | 本地数据存储 |
| File System Access API | 操作系统运行时 | 用户主动选择保存位置 |
| SVG 图标 | 本项目手绘（`index.html` 内 `<symbol>`） | 无图标库 |

## 2. 字体

**未打包任何字体文件。** 界面使用操作系统自带的系统字体栈（Segoe UI / 微软雅黑 / PingFang SC / system-ui），不随应用分发字体二进制。

## 3. 图像与品牌资产

| 资产 | 来源 | 授权 |
| --- | --- | --- |
| `brand/infinitedesk-icon.svg` 及导出的 PNG / ICO | 作者手绘矢量图 | © RoutineMiku，随应用分发 |
| `assets/qr-douyin-sq.png` | 作者本人抖音账号二维码 | 作者自有 |
| `assets/qr-wechat-sq.png` | 作者本人微信公众号二维码 | 作者自有 |
| 界面截图、渐变壁纸、磁贴缩略图 | 本项目 CSS 生成或作者制作 | © RoutineMiku |

**未使用**任何第三方图标包（如 Fluent UI Icons、Iconfont、Font Awesome）、插画素材、壁纸图库或皮肤包。

## 4. 示例内容

应用内演示数据（文件名、便签文字、示例曲名「夜航（示例曲目）」、艺人「InfiniteDesk Demo」、歌词占位文案）均为**本项目虚构或原创**，不对应任何真实作品，不涉及任何音乐作品著作权。

## 5. 工具箱算法

`js/features/toolbox.js` 与 `js/features/moon.js` 中的全部算法均为本项目实现，未复制第三方代码：

| 功能 | 实现方式 |
| --- | --- |
| Base64 / URL / 进制 / 单位 / 颜色 | 原生 `btoa` / `TextEncoder` / `BigInt` / 自写换算表 |
| Hash | 系统 WebCrypto（`crypto.subtle.digest`） |
| 密码 / UUID | `crypto.getRandomValues` |
| 文本差异 | 自写 LCS（最长公共子序列） |
| 图片压缩 / 取色 | Canvas 2D，无第三方图像库 |
| 月相 | 自写近似算法（以 2000-01-06 新月为基准，朔望月 29.530588853 天） |

## 5.1 系统外观与磁贴包

- 任务栏材质调用的是 Windows 未公开的 `SetWindowCompositionAttribute`（`user32.dll`），由本项目自行编写 P/Invoke 声明，**未使用、未复制 TranslucentTB、RoundedTB、StartAllBack、Start11、ExplorerPatcher 等任何第三方美化工具的代码或资源**。
- 任务栏布局、开始菜单推荐区只写当前用户的注册表键，键名与取值参照 Windows 公开设置项，不修改系统文件、不注入 `explorer.exe`。
- 这些第三方工具的名称仅在设置页的兼容性说明中作为对照出现，不代表任何合作或背书关系。
- 磁贴包导入格式（`tile.json`）为本项目自定义的声明式清单，不基于任何第三方插件规范；导入器不执行包内代码。

## 6. 多语言
中英文文案由本项目自行撰写，未使用第三方翻译服务、机翻 API 或本地化数据包。系统目录名（桌面、下载、文档等）仅为界面标签，不改变磁盘上的真实名称。

## 7. 商标说明

文中提及的第三方产品名称、格式名称与商标（包括但不限于 Microsoft、Windows、RAR）归其各自所有者所有，仅用于**客观描述兼容性或格式**，不构成任何隶属、赞助、认可或背书关系。本软件与 Microsoft Corporation 无隶属关系。

- 未使用 Microsoft、Windows 的徽标、启动音、图标或界面截图；
- 未使用 macOS / Apple 的徽标或界面素材，风格预设为原创设计（「浮岛玻璃」等命名亦为原创）；
- 未使用任何音乐平台的徽标、名称作为内置音源，音源标签由用户自行命名。

## 8. 压缩格式

- **ZIP**：容器格式由本项目实现，无专利许可要求。
- **7Z / RAR**：本版本不内置对应内核，界面中的相关选项仅为占位说明；RAR 压缩需向 RARLAB 取得授权，本项目不提供。

## 9. 随包分发的代理内核（v1.0.21 起）

「网络 VPN」功能**随包分发一个代理内核**，让用户不必自己另外安装：

| 组件 | 版本 | 许可 | 说明 |
| --- | --- | --- | --- |
| Mihomo Meta | v1.19.35（windows amd64） | **GPL-3.0** | 位于 `resources/vpn-core/mihomo.exe`，本应用以独立子进程调用它，通过它的本机 controller API 管理节点与代理模式 |

- 内核的**完整许可文本随包分发**，位于 `resources/vpn-core/LICENSE`（GPL-3.0 全文）。
- 源码获取：GPL-3.0 要求提供 Corresponding Source。该内核的完整源代码在其上游项目公开发行（本项目未对其做任何修改，随包分发的是官方发布的原始二进制）。本应用的其余部分与该内核之间**只通过命令行参数与本机 HTTP 接口交互，属于独立的程序聚合关系**，本应用源码亦完整公开于本项目仓库。
- 本应用**未修改**该内核的任何一行代码，随包分发的是上游官方发布的原始可执行文件。
- 用户本机已安装的 mihomo / clash / sing-box 仍会被自动探测到，可在「核心与代理」页手动切换使用哪一个。
- 该内核是通用网络代理实现，本项目只提供图形界面与配置管理，**不内置、不分发任何节点、订阅或账号**；使用者须自行确保使用方式符合当地法律法规与网络服务条款。

---

如你认为本项目侵犯了你的权利，请通过「关于 › 找到我」中的公众号联系，我们会在核实后 7 个工作日内处理。
