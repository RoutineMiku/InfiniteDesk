# 系统监控磁贴

| 项 | 值 |
| --- | --- |
| 类型 id | `sys` |
| 默认尺寸 | 1×1 |
| 文件 | `tile.js`（渲染与交互）、`tile.css`（样式） |
| 可配置项 | sysRate 刷新秒数 |

## 说明

桌面端可由 InfiniteDeskBridge 提供真实占用率，浏览器内为演示值

## 约定

- 渲染函数 `render(t)` 只返回 HTML 字符串，不要在这里绑定事件。
- 交互写在 `bind(el, t)` 里，`el` 是这个磁贴的根节点。
- 需要刷新自己时调用 `Tiles.refreshTile(t.id)`。
- 需要改设置时写 `Store.state` 后调用 `Store.save()`。
- 所有用户可见文案用 `I18N.t('中文原文')`，英文词条在 `js/core/i18n.js`。
