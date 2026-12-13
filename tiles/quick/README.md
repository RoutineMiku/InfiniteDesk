# 快捷开关磁贴

| 项 | 值 |
| --- | --- |
| 类型 id | `quick` |
| 默认尺寸 | 2×1 / 2×2 |
| 文件 | `tile.js`（渲染与交互）、`tile.css`（样式） |
| 可配置项 | qn 开关数量 4/6 |

## 说明

夜间模式给 <html> 加 .night；勿扰关掉 toast；桌面端可交给 InfiniteDeskBridge

## 约定

- 渲染函数 `render(t)` 只返回 HTML 字符串，不要在这里绑定事件。
- 交互写在 `bind(el, t)` 里，`el` 是这个磁贴的根节点。
- 需要刷新自己时调用 `Tiles.refreshTile(t.id)`。
- 需要改设置时写 `Store.state` 后调用 `Store.save()`。
- 所有用户可见文案用 `I18N.t('中文原文')`，英文词条在 `js/core/i18n.js`。
