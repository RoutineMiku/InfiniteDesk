# 垃圾箱磁贴

| 项 | 值 |
| --- | --- |
| 类型 id | `trash` |
| 默认尺寸 | 2×2 / 2×3 |
| 文件 | `tile.js`（渲染与交互）、`tile.css`（样式） |
| 可配置项 | retention 清理周期 · forceClose 结束占用进程 · fxDelete 删除特效 |

## 说明

Trash 负责数据，FileDrop 负责拖入，ForceClose 负责占用扫描

## 约定

- 渲染函数 `render(t)` 只返回 HTML 字符串，不要在这里绑定事件。
- 交互写在 `bind(el, t)` 里，`el` 是这个磁贴的根节点。
- 需要刷新自己时调用 `Tiles.refreshTile(t.id)`。
- 需要改设置时写 `Store.state` 后调用 `Store.save()`。
- 所有用户可见文案用 `I18N.t('中文原文')`，英文词条在 `js/core/i18n.js`。
