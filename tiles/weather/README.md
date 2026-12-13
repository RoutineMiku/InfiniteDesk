# 时钟天气磁贴

| 项 | 值 |
| --- | --- |
| 类型 id | `weather` |
| 默认尺寸 | 2×2 |
| 文件 | `tile.js`（渲染与交互）、`tile.css`（样式） |
| 可配置项 | city 城市 · unit C/F |

## 说明

Clock 每 15 秒刷新 [data-clock]；日期由 app.js 的 tickClock 写入

## 约定

- 渲染函数 `render(t)` 只返回 HTML 字符串，不要在这里绑定事件。
- 交互写在 `bind(el, t)` 里，`el` 是这个磁贴的根节点。
- 需要刷新自己时调用 `Tiles.refreshTile(t.id)`。
- 需要改设置时写 `Store.state` 后调用 `Store.save()`。
- 所有用户可见文案用 `I18N.t('中文原文')`，英文词条在 `js/core/i18n.js`。
