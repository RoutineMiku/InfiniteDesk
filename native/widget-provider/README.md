# InfiniteDesk —— Windows 11 小组件板原生提供程序

Windows 11 的小组件板（Widgets Board）只接受 **Adaptive Cards**，而且第三方要注册进去，
官方只有两条路：

| 路线 | 说明 | 本仓库采用 |
| --- | --- | --- |
| **MSIX 打包的 Win32 应用实现 `IWidgetProvider`** | 包内一个进程外 COM 服务器，小组件板用 `CoCreateInstance` 激活它 | ✅ 本目录 |
| PWA 在清单里声明 `widgets[]` | 需要公网可访问端点 + Service Worker；PWABuilder 不支持 localhost | ❌ 已放弃 |

---

## 目录结构

```
native/widget-provider/
├── WidgetProvider.csproj      工程文件（net8.0-windows10.0.19041.0, win-x64, 自包含）
├── Program.cs                 进程入口：注册 COM 类工厂 + 主循环定时刷新 + `--selftest`
├── FactoryHelper.cs           IClassFactory / WidgetProviderFactory<T>（把托管对象包成 WinRT）
├── WidgetProviderImpl.cs      IWidgetProvider 实现（CreateWidget / Activate / OnActionInvoked / …）
├── Cards.cs                   Adaptive Cards 模板 + 数据组装（7 种卡片，中英双语）
├── DataChannel.cs             读 Electron 写的 widget-data.json（多候选路径）
├── AppBridge.cs               提供程序 → Electron 的具名管道通道
├── app.manifest               WinExe 的清单
├── Package.appxmanifest       清单参考片段（已合并进 packaging/msix/AppxManifest.template.xml）
└── Assets/                    图标与小组件选择器截图
```

---

## 数据怎么流动

```
渲染进程 (js/core/widget-feed.js)
      │ 采集天气 / 系统 / 便签 / 音乐 / 快捷开关 / 日历（变化时 8 秒内补推）
      │ IPC: widgetBoard:data
      ▼
主进程 (electron/widget-bridge.js)
      │ 写 widget-data.json（本地临时文件 + rename；所有候选路径都写）
      │   · %LOCALAPPDATA%\Packages\RoutineMiku.InfiniteDesk_<publisherId>\LocalState\
      │   · %LOCALAPPDATA%\InfiniteDesk\
      │   · Electron userData / %APPDATA%\InfiniteDesk\
      │ 监听具名管道 InfiniteDesk.WidgetPipe（按钮回传「打开无限桌面」）
      ▼
提供程序进程 (WidgetProvider\WidgetProvider.exe，由小组件板启动)
      │ DataChannel.Read() 依次读候选路径里最新的快照
      │ Cards.Template(key, en) / Cards.Data(key, snap) 组装 Adaptive Card
      │ WidgetManager.UpdateWidget(...)
      ▼
Windows 11 小组件板
```

- **正向数据用文件**：提供程序是独立进程、随时可能被激活或释放；文件通道简单、跨会话，
  提供程序晚于主程序启动也能补读。写文件用临时文件 + rename，避免读到半截 JSON。
- **反向指令用管道**：卡片底部的「打开无限桌面 / 刷新」按钮（`Action.Execute`）走
  `OnActionInvoked`；`open` 通过一行 JSON 通知主程序弹出设置面板，`refresh` 立刻重推快照。
- **勾选语义**：设置页「Windows 小组件板」勾选结果存 `settings.wboard`；
  `enabled` 字段缺失（null）视为全部启用，`[]` 表示全部停用（卡片显示占位提示）。

---

## 关键 GUID（三处必须一致）

| 位置 | GUID |
| --- | --- |
| `FactoryHelper.cs` → `WidgetProviderFactory<T>.ClassFactoryGuidString` | `6B3F8A21-9C4D-4E7A-B5F2-1D8E3C7A4B90` |
| `packaging/msix/AppxManifest.template.xml` → `<com:Class Id="…">` | 同上 |
| `packaging/msix/AppxManifest.template.xml` → `<CreateInstance ClassId="…">` | 同上 |

改了任何一个，另外两个必须同步改，否则小组件板激活不了提供程序。

---

## 构建与打包

### 1. 编译提供程序

需要 .NET 8 SDK（本机没有全局安装时，仓库用 `.workbuddy\dotnet` 放了一份）：

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File tools\build-widget-provider.ps1
```

脚本会用 `dotnet publish -c Release -r win-x64 --self-contained true` 输出到
`native\widget-provider\bin\Release\net8.0-windows10.0.19041.0\win-x64\publish\`，
并执行 `WidgetProvider.exe --selftest` 自检 7 张卡片的模板与数据 JSON。

> 本机没有装 Windows SDK，cswinrt.exe 无法现场生成投影，所以 csproj 里设了
> `CsWinRTEnabled=false`，直接使用 `Microsoft.WindowsAppSDK.Widgets` 包自带的
> `Microsoft.Windows.Widgets.Projection.dll`。

### 2. 打 Electron 包

```powershell
node node_modules\electron-builder\cli.js --win --x64
```

产出 `dist\installer\win-unpacked\` 与 `dist\installer\InfiniteDesk-Setup-1.0.17.exe`。
`package.json` 的 `build.files` 已排除 `native/widget-provider/**`（避免把 `bin`/`obj` 带进 asar.unpacked），
只通过 `{from: "native/widget-provider", to: "WidgetProvider"}` 带一份源码进 `app.asar.unpacked\WidgetProvider\`。

### 3. 打 MSIX

```powershell
node tools\build-msix.js
```

`build-msix.js` 会：
1. 复制 `win-unpacked` → staging；
2. 复制编译好的提供程序 `publish\*` → `staging\WidgetProvider\`（清单里 `com:ExeServer` 指向 `WidgetProvider\WidgetProvider.exe`）；
3. 建 `Public\` 目录（appExtension 的 `PublicFolder="Public"` 约定）；
4. 用 `packaging\msix\identity.json` 填充清单（含 `windows.comServer` + `windows.appExtension` 的小组件注册）并用 `makeappx` 打包。

产物：`dist\msix\InfiniteDesk_1.0.17.0_x64.msix`（+ `.sha256` 与 `package-info.json`）。

> 商店会在认证通过后用自己的证书重签，本地不用签名。

---

## 自检模式

不装进小组件板也能验模板：

```powershell
native\widget-provider\bin\Release\net8.0-windows10.0.19041.0\win-x64\publish\WidgetProvider.exe --selftest
```

输出形如：

```
=== InfiniteDesk WidgetProvider selftest ===
data file: ...\widget-data.json
snapshot: ok
--- clock (时钟天气) tpl=1205 data=146 ok=True
...
```

数据为 `(none)` 说明还没写过 `widget-data.json`，卡片数据侧会按占位文案渲染。

---

## 验证（安装 MSIX 后）

1. 安装 `dist\msix\InfiniteDesk_1.0.17.0_x64.msix`（需开启开发者模式或走商店签名）
2. 启动 InfiniteDesk，设置 → 桌面磁贴 → Windows 小组件板 应显示「数据通道运行中 · MSIX 已安装」
3. 按 `Win+W` 打开小组件板 →「添加小组件」→ 找到「无限桌面 小组件」→ 固定
4. 卡片应显示真实的天气 / CPU / 便签 / 音乐 / 快捷开关 / 日历；点「刷新」或「打开无限桌面」有响应

---

## 官方参考

- 实现提供程序（C#）：https://learn.microsoft.com/en-us/windows/apps/develop/widgets/implement-widget-provider-cs
- 清单 XML 格式：https://learn.microsoft.com/en-us/windows/apps/develop/widgets/widget-provider-manifest
- `IWidgetProvider`：https://learn.microsoft.com/en-us/windows/windows-app-sdk/api/winrt/microsoft.windows.widgets.providers.iwidgetprovider
- `WidgetManager`：https://learn.microsoft.com/en-us/windows/windows-app-sdk/api/winrt/microsoft.windows.widgets.providers.widgetmanager
- NuGet 包 `Microsoft.WindowsAppSDK.Widgets`：https://www.nuget.org/packages/Microsoft.WindowsAppSDK.Widgets
