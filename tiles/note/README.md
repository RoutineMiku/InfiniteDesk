# 便签磁贴

| 项 | 值 |
| --- | --- |
| 类型 id | `note` |
| 默认尺寸 | 1×1 |
| 文件 | `tile.js`（渲染与交互）、`tile.css`（样式） |
| 可配置项 | noteSize 字号 |

## 说明

内容存 Store.state.note，失焦自动保存

## 约定

- 渲染函数 `render(t)` 只返回 HTML 字符串，不要在这里绑定事件。
- 交互写在 `bind(el, t)` 里，`el` 是这个磁贴的根节点。
- 需要刷新自己时调用 `Tiles.refreshTile(t.id)`。
- 需要改设置时写 `Store.state` 后调用 `Store.save()`。
- 所有用户可见文案用 `I18N.t('中文原文')`，英文词条在 `js/core/i18n.js`。
