# 磁贴包规范（Tile Package）

无限桌面的磁贴商店除了内置样式，还可以导入第三方做的磁贴包。
一个磁贴包就是**一份声明式清单**：标题、图标、颜色、若干入口。
导入后由内置渲染器 `js/tiles/custom/tile.js` 统一绘制。

> 为什么不做「执行代码」的插件？
> 上架 Microsoft Store 的包需要可预期的安全边界。执行外部脚本意味着任意文件读写、
> 网络请求和进程调用，既过不了商店审查，也会让用户承担风险。声明式清单能覆盖
> 90% 的「快捷入口 / 常用文件夹 / 常用网页」需求，而且可以随时导出、审查、移除。

## 1. 文件形式

| 形式 | 说明 |
| --- | --- |
| `*.tile.json` / `*.json` | 单文件清单，最简单 |
| `*.zip` / `*.idf` | 压缩包，根目录或唯一子目录里有 `tile.json`；可选 `icon.png` |

ZIP 结构示例：

```
我的磁贴.zip
├─ tile.json
└─ icon.png        # 可选，≤ 200 KB，png / jpg / webp
```

`tile.json` 也接受命名为 `manifest.json`。压缩包上限 8 MB。

## 2. 字段

| 字段 | 类型 | 必填 | 说明 |
| --- | --- | --- | --- |
| `id` | string | 否 | 唯一标识，建议小写字母/数字/短横线；缺省时由名称生成 |
| `name` | string | **是** | 磁贴库里的名称，≤ 40 字 |
| `title` | string | 否 | 磁贴上显示的标题，缺省用 `name` |
| `desc` | string | 否 | 一句话描述，≤ 80 字 |
| `author` | string | 否 | 作者署名，缺省「本地导入」 |
| `version` | string | 否 | 版本号，缺省 `1.0.0` |
| `icon` | string | 否 | 内置图标名，见下表，缺省 `link` |
| `color` | string | 否 | 主色 `#RRGGBB`，缺省强调色 `#6C5CE7` |
| `w` / `h` | number | 否 | 默认尺寸（1–4 格），缺省 `2 × 2` |
| `items` | array | **是** | 入口列表，1–12 项 |

每个 `item`：

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `label` | string | 按钮文字，≤ 24 字 |
| `icon` | string | 内置图标名 |
| `url` | string | 仅 `http://` / `https://`，用系统浏览器打开 |
| `path` | string | 本地路径（文件 / 文件夹），用默认程序打开 |
| `app` | string | 可执行文件名或绝对路径，如 `notepad.exe` |

`url` / `path` / `app` 三选一，按 `url → path → app` 的顺序取第一个有效的。
控制字符会被清掉，超长字段会被截断。

### 可用图标名

```
link folder file image video music note cal clock search gear grid sparkle
bolt tool trash archive cpu monitor power apps wifi moon sun pin shield
key code hash ruler layout plus check info import export
```

别名：`globe` → `link`、`star` → `sparkle`、`download` → `import`、`upload` → `export`、
`settings` → `gear`。无法识别的名称会回落到 `link`。

## 3. 最小示例

```json
{
  "id": "quick-links",
  "name": "常用链接",
  "title": "常用链接",
  "desc": "四个随手可点的入口",
  "author": "RoutineMiku",
  "version": "1.0.0",
  "icon": "link",
  "color": "#6C5CE7",
  "w": 2,
  "h": 2,
  "items": [
    { "label": "项目主页", "icon": "folder", "path": "D:\\Projects" },
    { "label": "RoutineMiku", "icon": "globe", "url": "https://github.com/RoutineMiku" },
    { "label": "记事本", "icon": "note", "app": "notepad.exe" },
    { "label": "下载目录", "icon": "download", "path": "C:\\Users\\Public\\Downloads" }
  ]
}
```

仓库里的 `samples/quick-links.tile.json` 与 `samples/quick-links.tile.zip`
就是这份示例，可以直接拖进磁贴商店试。

## 4. 导入 / 导出 / 移除

- **导入**：磁贴商店右上角「导入」、磁贴库右上角「导入」、设置 › 插件 › 导入磁贴包，
  或把文件直接拖进磁贴商店 / 导入弹窗。
- 导入成功会立刻在桌面放一张磁贴，同时在「我的」标签和磁贴库里出现。
- **导出**：磁贴右上角小点 › 导出磁贴包；设置 › 插件里也有导出按钮。
  导出的是原始清单（不含 `iconImage`，需要图标时请放 `icon.png`）。
- **移除**：商店卡片右上角 ×、插件列表的「移除」，或磁贴小点里的移除磁贴。
  移除定义会同时移除桌面上所有同款磁贴。

## 5. 安全边界

导入器会做这些检查：

1. 只接受 JSON 对象，字段白名单，未知字段忽略；
2. `url` 必须是 `http` / `https`，`javascript:`、`data:`、`file:` 一律丢弃；
3. `path` / `app` 只保存字符串，**只有用户点击时**才交给系统打开，导入本身不执行任何东西；
4. 图标只接受 `png` / `jpg` / `webp` 的 data URL 或包内 `icon.png`，不接受 SVG；
5. 所有文本在渲染时做 HTML 转义，不会注入标签或脚本；
6. 尺寸、条目数、字符串长度都有上限。

## 6. 与商店上架的关系

第三方磁贴包是**用户本机导入的数据**，不是应用包的一部分，因此：

- 应用安装包本身仍然只包含第一方代码，签名与审查范围不变；
- 若你打算在商店里分发「磁贴包合集」，建议作为独立的数据文件提供，
  并在描述里注明内容来源与许可。
