# 磁贴开发指南

每个磁贴都是 `js/tiles/<类型>/` 下的一个独立小包：**一个 `tile.js` 负责渲染与交互，一个 `tile.css` 负责样式，一个 `README.md` 说明它能配什么**。核心注册表在 `js/tiles/registry.js`，它不关心具体磁贴，只负责挂载、刷新、拖拽和右上角设置点。

## 目录结构

```
index.html                  页面骨架 + 图标 sprite + 各窗口
css/app.css                 全局样式：壁纸、Dock、窗口、面板、磁贴通用件
js/
  core/                     内核，与具体磁贴无关
    zip.js                  ZIP 打包/解包（CompressionStream）
    store.js                状态、localStorage、IndexedDB
    i18n.js                 中英词条
    ui.js                   提示、文件窗口、保存对话框
    desktop.js              网格、拖拽缩放、右键菜单、Dock
    panels.js               搜索、市场、设置、文件窗口调度
    fx.js                   粉碎 / 释放 / 脉冲特效
    app.js                  启动流程
  features/                 功能窗口，不是磁贴
    filetiles.js            回收站 / 压缩 / 文件夹的数据层
    filemgr.js              文件管理器（替代「此电脑」）
    moon.js                 月相计算与月相图
    toolbox.js              16 个本地小工具
    tilemenu.js             磁贴右上角小点的设置弹层
    launcher.js             开始菜单（三种皮肤 / 所有应用 / 电源）
    library.js              磁贴库 / 工作台 / 首次引导
    tileimport.js           磁贴包导入 / 导出 / 清单校验
  tiles/                    每个磁贴一个文件夹
    registry.js             TileKit.define + 挂载运行时
    weather/  music/  trash/  archive/  folder/  sys/
    note/  calendar/  quick/  hub/  toolbox/  custom/
```

> `custom/` 是导入磁贴的通用渲染器：第三方磁贴包不写代码，只提供 JSON 清单。
> 如果你只是想做一个「常用链接 / 常用文件夹」磁贴，不写 JS 也能完成，
> 见 [TILE-IMPORT.md](TILE-IMPORT.md)。

## 新增一个磁贴（3 步）

### 1. 建文件夹

```
js/tiles/clock/
  tile.js
  tile.css
  README.md
```

### 2. 写 tile.js

```js
(function () {
  'use strict';

  const { $, $$, fmtSize, toast } = UI;          // 通用工具
  const { head } = TileKit;                       // 磁贴公共件

  const clock = {
    label: '时钟',        // 磁贴库里显示的名字
    icon: '#i-clock',     // 图标 sprite id
    w: 2, h: 1,           // 默认占几格

    render(t) {
      return `
        ${head('#i-clock', I18N.t('时钟'))}
        <div class="ck-time" data-ck>--:--</div>`;
    },

    bind(el, t) {
      const paint = () => {
        const d = new Date();
        $('[data-ck]', el).textContent =
          `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
      };
      paint();
      const timer = setInterval(() => {
        if (!el.isConnected) return clearInterval(timer);
        paint();
      }, 10000);
    }
  };

  TileKit.define('clock', clock);
})();
```

### 3. 挂上页面

`index.html` 里加两行：

```html
<link rel="stylesheet" href="js/tiles/clock/tile.css">
...
<script src="js/tiles/clock/tile.js"></script>
```

再在 `js/features/library.js` 的 `LIB` 数组里加一条，磁贴库就会出现这张卡片：

```js
{ type: 'clock', cat: 'show', n: '时钟', d: '大号时间显示' },
```

> 想让它出现在磁贴市场的「样式」列表里，再到 `js/core/panels.js` 的 `MARKET` 数组加一条即可。

## 约定与注意事项

| 事项 | 做法 |
| --- | --- |
| 渲染 | `render(t)` 只返回 HTML 字符串，不绑定事件、不读 DOM |
| 交互 | `bind(el, t)` 里绑定；`el` 是磁贴根节点 |
| 刷新自己 | `Tiles.refreshTile(t.id)` |
| 改设置 | 写 `Store.state.settings` 后 `Store.save()` |
| 拖文件进来 | `FileDrop.bindDrop(el, files => ...)` |
| 文案 | `I18N.t('中文原文')`，英文词条加到 `js/core/i18n.js` |
| 样式 | 只写自己前缀的类名（如 `.ck-*`），不要改 `.tile` 本体 |
| 设置面板 | 在 `js/features/tilemenu.js` 的 `specific()` 里加一个 `case` |
| 图标 | 在 `index.html` 的 sprite 里加 `<symbol id="i-xxx">` |

## 内置公共件（`TileKit`）

| 成员 | 用途 |
| --- | --- |
| `TileKit.define(type, def)` | 注册磁贴 |
| `TileKit.defs` | 已注册的磁贴表，等同 `Tiles.DEFS` |
| `TileKit.head(icon, title, badge)` | 磁贴顶部标题栏 |
| `TileKit.kindIcon(kind)` | 文件类型 → 图标 id |
| `TileKit.sortFolder(items, mode)` | 文件夹条目排序 |
| `TileKit.downloadItem(item)` | 从 IndexedDB 取文件并另存 |
| `TileKit.ymOf(t)` | 日历磁贴的年月解析 |
| `TileKit.WEEK_ZH / WEEK_EN` | 星期表头 |

## 调试

- 地址加 `?probe=1` 会在标题栏输出首个磁贴的计算样式，便于排查 CSS。
- 地址加 `?static=1` 关闭所有动画，方便截图。
- 地址加 `?panel=library` / `?panel=tools` / `?panel=workspace` 直接打开对应窗口。
- `tests/selftest.html` 是回归自检页，改动磁贴后跑一遍（当前 75 条断言）。
