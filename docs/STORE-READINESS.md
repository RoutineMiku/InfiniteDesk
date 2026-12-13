# 上架微软应用商店 · 准备清单

> 面向「无限桌面 InfiniteDesk」付费上架。本文分两部分：**当前版本已做到的** 与 **提审前必须补齐的**。
> 最后更新：2026-12-04

---

## 一、当前形态（务必先理解）

仓库里现在是一个**零依赖的纯前端应用**（HTML + CSS + 原生 JS），可以在浏览器里完整运行并演示全部交互。

它已经实现的：磁贴布局 / 拖拽缩放吸附 / 4 套预设 / 视频壁纸 / 搜索 / 磁贴市场 / 垃圾箱到期清理 / 真实 ZIP 打包解压 / 文件夹磁贴 / 便签 / 系统磁贴 / 日历 / 快捷开关 / 聚合面板 / 开始菜单 / 右键菜单切换 / 动效 / 法律信息页 / **中英双语** / **文件管理器（替代此电脑：导航、搜索、隐藏文件、排序、视图切换、新建与重命名）**。

它**还不能**直接上架，因为商店要求提交 **MSIX 安装包**，而下面这些能力浏览器沙箱给不了：

| 需求 | 浏览器 | 需要宿主层 |
| --- | --- | --- |
| 替换/美化真实桌面与图标 | ✗ | Win32 + 桌面窗口（WorkerW）注入 |
| 任务栏透明化 | ✗ | DWM / 任务栏 API |
| 经典右键菜单切换 | ✗ | 注册表 `HKCU\...\CLSID` 或 Shell 扩展 |
| 强制结束占用进程 | 模拟 | Restart Manager (`RmStartSession`) |
| Win 键拦截 | ✗ | 低级键盘钩子 `WH_KEYBOARD_LL` |
| 其他应用全屏时隐藏任务栏 | ✗ | 前台窗口轮询 + `ShowWindow` |
| 全盘毫秒级索引 | ✗ | USN Journal / MFT 读取 |
| 真实目录浏览 | 虚拟索引 | **已由 Electron 主进程 `fs:*` 通道实现**（`fs/promises`，非 Shell 命名空间） |
| 快捷开关（Wi-Fi/蓝牙/夜间） | 仅 UI 状态 | `Windows.Devices.Radios` / 注册表 |

**结论：** 需要一个宿主壳。推荐 **WinUI 3 / WPF + WebView2** 承载现有 UI，原生能力用 C# 暴露成 `window.InfiniteDeskBridge`（本项目已预留该桥接口，见 `js/filetiles.js` 的 `ForceClose.bridge()`）。

```js
// 宿主注入示例（WebView2 AddHostObjectToScript）
window.InfiniteDeskBridge = {
  scanHandles: (names) => ...,   // 返回占用数量
  listHandles: (names) => ...,   // 返回 [{name,pid,note}]
  killHandles: (pids) => ...,    // 结束进程
};
```

---

## 二、版权与合规（本次已完成）

- [x] **无第三方代码依赖**：不打包任何 npm 包、图标库、字体文件、CDN 资源。
- [x] **无第三方图像素材**：图标为手绘 SVG，二维码为作者本人账号，壁纸为 CSS 生成。
- [x] **示例内容原创化**：示例曲名/艺人/歌词改为虚构内容（原名属真实作品，已移除）。
- [x] **去商标化命名**：风格预设改为「浮岛玻璃 / 原生圆角 / 极简纸感 / 夜色霓虹」，不使用 macOS、Windows 作为产品名或样式名。
- [x] **音源去品牌**：不内置任何音乐平台名称与徽标，标签由用户自定义（`Store.state.sources`）。
- [x] **商标免责声明**：关于页与 `THIRD-PARTY-NOTICES.md` 明确“名称归各自所有者、无隶属关系”。
- [x] **EULA**：`LICENSE.md`（付费授权、禁止转售、删除不可撤销、免责）。
- [x] **隐私政策**：`PRIVACY.md`（不联网、不收集、本地存储说明）。
- [x] **压缩格式合规**：仅内置 ZIP；不提供 RAR 压缩（需 RARLAB 授权）。
- [x] **多语言**：界面文案以中文原文为键，运行时替换为英文；无第三方翻译数据或字体。新增语种只需在 `js/i18n.js` 增加一份字典。

### 仍需你确认的两件事

1. **图标与「无限」符号**：`brand/infinitedesk-icon.svg` 为原创手绘，但请在提交前做一次商标检索（中国商标网 + USPTO），确认“无限桌面/InfiniteDesk”在第 9 类（计算机软件）无在先冲突。
2. **抖音/公众号二维码**：属于你本人账号，可以展示；但**不要**在商店截图里出现第三方平台 UI（如抖音界面截图），商店对“包含其他平台界面”的截图审核较严。

---

## 三、Partner Center 提审材料

| 项目 | 要求 | 你的准备 |
| --- | --- | --- |
| 应用名称 | 全局唯一，不得含他人商标 | 无限桌面 InfiniteDesk |
| 包类型 | MSIX / MSIX bundle，x64 + arm64 | 见第四节 |
| 图标 | 44×44、150×150、50×50（StoreLogo） | 已有 1024/512/256/128/64/48/32/16 PNG |
| 截图 | 至少 1 张，建议 1366×768 起，4–6 张 | 用 `?static=1` 截，无动画、无水印 |
| 隐私政策 URL | 必填（即使不收集数据） | 把 `PRIVACY.md` 托管到公开页面 |
| 支持联系方式 | 必填 | 公众号 / 邮箱 |
| 年龄分级 | IARC 问卷 | 全年龄（无用户生成内容、无社交） |
| 定价 | 一次性买断 | 建议 ¥18–38 区间，先低价冲量 |
| 支持语言 | 商店元数据需与 UI 一致 | 已支持 zh-CN / en-US，商店填写两种语言 |
| 试用 | Store 不支持“限时试用”，只能免费下载 + 应用内购买解锁 | 见第五节 |

### 描述里必须写清的能力（否则易被判“功能描述不符”）

> 本应用会修改桌面外观、任务栏透明度与右键菜单，并可在你确认后结束占用目标文件的进程。所有修改均可在应用内一键还原。

---

## 四、打包

### 4.1 现在就能用的：Electron 绿色版 exe

```bash
bash packaging/fetch-electron.sh    # 只跑一次，下载 Electron 33.4.11 运行时（约 110 MB）
bash packaging/build-exe.sh         # 产出 dist/InfiniteDesk-win32-x64/InfiniteDesk.exe
```

Windows 上等价命令：

```bat
powershell -ExecutionPolicy Bypass -File packaging\build-exe.ps1
```

产物结构：

```
dist/InfiniteDesk-win32-x64/
  InfiniteDesk.exe          <- 双击即用
  resources/app/            <- 本仓库前端代码 + electron/main.js
  *.dll, locales/, ...      <- Chromium 运行时
dist/InfiniteDesk-3.5.0-win64.zip
```

- 改完代码只要重跑 `build-exe.sh`，不会重新下载运行时。
- 窗口位置与大小存在 `%APPDATA%\InfiniteDesk\window-state.json`，下次启动沿用。
- 外链统一交给系统浏览器；渲染进程开启 `contextIsolation` + `sandbox`，只通过 preload 暴露 `openExternal`。

#### 文件系统通道（`fs:*`）说明

商店审核会关注「应用为什么需要读我的磁盘」，需要能一句话答清：

| 通道 | 用途 | 范围 |
| --- | --- | --- |
| `fs:drives` / `fs:home` | 列出盘符与快速访问入口 | 只读目录名，不读内容 |
| `fs:list` | 列目录（名称/大小/时间/是否隐藏） | 用户主动打开的那个目录 |
| `fs:search` | 文件名搜索 | 默认当前目录；勾选「在全盘搜索」才递归，且限制 `limit` / `depth` / 时间预算 |
| `fs:preview` | 预览 | 图片与文本读前若干字节；其余只给元数据 |
| `fs:open` / `fs:reveal` | 交给系统默认程序打开 / 定位 | 调用 `shell.openPath`、`explorer /select` |
| `fs:mkdir` / `fs:rename` / `fs:trash` | 新建 / 重命名 / 删除 | 只在用户点击并确认后执行，删除走回收站 |

所有 `fs:*` 都在主进程做绝对路径校验与参数白名单，渲染进程拿不到 Node API；**不上传、不缓存、不建立后台索引**。

> 提示：Electron 版本没有声明 MSIX 的 `broadFileSystemAccess` 能力，用户无权限的路径（如 `C:\Windows\System32\config`）会返回 `EPERM`，应用只提示「这个位置需要管理员权限」，不会提权。

### 4.2 上架 Microsoft Store 的 MSIX

商店只收 MSIX/APPX。有两条路：

**A. Electron + electron-builder（改动最小）**

```bash
npm i -D electron-builder
npx electron-builder --win appx --x64
```

需要在 `package.json` 里补 `build.appx` 段（`applicationId` / `identityName` / `publisher` / `publisherDisplayName`），并用 Partner Center 的 Publisher 主题签名。electron-builder 打 APPX 依赖 Windows SDK 的 `MakeAppx.exe`。

**B. WinUI3 / WPF + WebView2（推荐给正式版）**

```bat
dotnet publish .\host\InfiniteDesk.Host.csproj -c Release -r win-x64 --self-contained true -o .\out\win-x64
xcopy /E /I .\index.html .\out\win-x64\web
xcopy /E /I .\css .\out\win-x64\web\css
xcopy /E /I .\js  .\out\win-x64\web\js
MakeAppx.exe pack /d .\out\win-x64 /p .\out\InfiniteDesk_3.5.0.0_x64.msix /nv
signtool sign /fd SHA256 /a /f .\certs\store.pfx /p <password> .\out\InfiniteDesk_3.5.0.0_x64.msix
```

- `Identity Name` 必须与 Partner Center 分配的产品标识一致，`Publisher` 必须与证书主题一致，否则上传即失败。
- WebView2 运行时：Win11 自带；Win10 建议在清单中声明 `Microsoft.WebView2` 框架依赖，由商店自动安装。
- 这条路才能真正接管桌面（壁纸、任务栏、Win 键），也是 `window.InfiniteDeskBridge` 要对接的地方。

### 4.3 体积与签名

| 项 | 绿色版 exe | MSIX（WebView2 宿主） |
| --- | --- | --- |
| 安装包 | 约 112 MB（含 Chromium） | 约 8 MB（依赖系统 WebView2） |
| 安装后 | 约 300 MB | 约 20 MB |
| 签名 | 可选（未签名会触发 SmartScreen 提示） | 必须，商店代签 |

如果在意体积，正式版走 B 方案；绿色版适合先在抖音 / 公众号做内测分发。

### 4.4 项目结构（v3.3 起）

```
js/core/         内核：store / i18n / ui / native / desktop / panels / fx / zip / app
js/features/     功能窗口：文件管理器、工具箱、月相、磁贴库、导入器、开始菜单
js/tiles/<类型>/  每个磁贴一个文件夹：tile.js + tile.css + README.md
native/          系统桥：taskbar.ps1（DWM 合成参数）、shell.ps1（HKCU / 电源）
samples/         示例磁贴包
```

新增磁贴不再需要改核心文件，只要新建文件夹 + 两行引用，详见 `docs/TILE-DEV.md`。磁贴市场、磁贴库都从 `Tiles.DEFS` 自动读取，不会漏登记。

### 4.5 系统级能力与商店合规

任务栏透明 / 亚克力、任务栏布局、开始菜单推荐区这些能力，走的是**用户级设置 + DWM 合成参数**，不是 shell patch：

| 能力 | 实现 | 风险面 |
| --- | --- | --- |
| 任务栏材质 | `SetWindowCompositionAttribute`（未公开 API） | 与 TranslucentTB / RoundedTB 互斥，系统更新可能失效；失效只影响观感，不影响系统 |
| 布局 / 推荐区 | `HKCU\...\Explorer\Advanced` 下与「设置」相同的键 | 与手动改设置等价，可一键还原 |
| 透明效果 | `HKCU\...\Themes\Personalize\EnableTransparency` | 同上 |
| 电源 | `shutdown.exe` / `rundll32.exe` | 用户显式点击并二次确认 |

几点需要在上架材料里说明：

1. **不注入、不 Hook、不改系统文件**，因此不会被 Smart App Control / Defender 判为 shell patcher（StartAllBack、ExplorerPatcher 那一类）。
2. 不申请管理员权限，全部写当前用户配置，卸载后系统回到原样。
3. 与第三方美化工具同时运行会互相覆盖（写同一组 DWM 参数），设置页已给出提示。
4. MSIX 全信任打包下，`powershell.exe` 子进程调用是允许的；若商店审核问起，说明用途是「读写本用户的任务栏外观设置」并附上 `native/*.ps1` 源码。
5. 如果审核对子进程敏感，可把两个脚本换成 WebView2 宿主的原生实现（同一组 API），前端 `js/core/native.js` 的接口不用改。

### 4.6 磁贴包导入的合规边界

商店版本允许用户导入自己的磁贴包，但**不执行任何外来代码**：

- 包内只有 JSON 清单 + 可选 PNG 图标，由内置 `js/tiles/custom/tile.js` 渲染；
- `url` 限定 `http/https`，`path/app` 只在用户点击时交给 `shell.openPath`；
- 因此不构成「应用内下载并执行代码」，不需要额外的动态代码审查；
- 规范与校验逻辑见 `docs/TILE-IMPORT.md` 与 `tests/import-test.mjs`。

---

## 五、付费模式建议

1. **一次性买断（最简单）**：Store 定价 → 用户付款 → 直接可用。缺点是无试用。
2. **免费 + 应用内购买解锁 Pro**（推荐）：
   - 免费版：3 个磁贴、2 套预设、ZIP 解压；
   - Pro（add-on，¥28）：无限磁贴、全部预设、动效、视频壁纸、强制结束进程。
   - 用 `Windows.Services.Store` 查询 add-on 授权，前端通过 bridge 读取 `isPro`。
3. **订阅不推荐**：桌面美化是低频一次性需求，订阅退订率高、评价差。

---

## 六、提审前自检

- [ ] 冷启动 < 1.5s，常驻内存 < 80MB（当前前端原型约 30–40MB，加 WebView2 后需实测）
- [ ] 所有“删除”操作有二次确认或明确提示，且文案写明“不可撤销”
- [ ] 结束进程前有确认弹窗，列出进程名与 PID
- [ ] 卸载后不残留注册表项与开机启动项
- [ ] 无网络请求（F12 网络面板为空）——这是隐私政策“不联网”的证据
- [ ] 应用内可打开 EULA 与隐私政策
- [ ] 关于页含作者署名、版本号、联系方式
- [ ] 用 Windows App Certification Kit 跑一遍（`appcert.exe`），全部通过再提交

---

## 七、常见拒审原因（提前规避）

| 拒审理由 | 触发点 | 规避 |
| --- | --- | --- |
| 10.1 功能缺失/无实际价值 | 只有壳、点了没反应 | 确保每个按钮都有真实行为；占位功能要么隐藏，要么标注“即将推出” |
| 10.4 商标侵权 | 名称/图标含他人商标 | 已去品牌化；图标做商标检索 |
| 10.5 误导性内容 | 截图与实际不符 | 截图全部用真实运行画面 |
| 10.2 稳定性 | 崩溃、白屏 | WebView2 加载失败要有兜底页 |
| 隐私政策缺失 | 未填 URL | 托管 `PRIVACY.md` 为公开网页 |
| 修改系统设置未声明 | 静默改注册表 | 描述中明示，且提供一键还原 |
