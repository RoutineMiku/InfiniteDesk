/* ============================================================
   tiles/custom/tile.js — 导入磁贴的通用渲染器
   ------------------------------------------------------------
   导入的磁贴只有「声明」：标题、图标、颜色、若干条目（链接 / 路径 /
   应用）。这里负责把声明画成磁贴，不执行任何外来代码，因此可以安全
   地随商店版本一起分发。
   ============================================================ */
(function (global) {
  'use strict';

  const { $, toast } = UI;
  const en = () => I18N.lang() === 'en-US';

  const esc = s => String(s == null ? '' : s)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;');

  function defOf(t) {
    return (Store.state.customTiles || []).find(c => c.id === t.def) || null;
  }

  function render(t) {
    const d = defOf(t);
    if (!d) {
      return `<div class="ct-missing">
        <svg class="ic"><use href="#i-sparkle"/></svg>
        <b>${en() ? 'Tile removed' : '磁贴定义已移除'}</b>
        <small>${en() ? 'Import the package again to restore it' : '重新导入磁贴包即可恢复'}</small>
      </div>`;
    }
    const color = d.color || '#6C5CE7';
    const icon = d.iconImage
      ? `<img class="ct-img" src="${esc(d.iconImage)}" alt="">`
      : `<svg class="ic"><use href="${esc(d.icon || '#i-sparkle')}"/></svg>`;
    const all = Array.isArray(d.items) ? d.items : [];
    /* 被关掉的条目不画出来，但总数照实显示 */
    const items = all.filter(it => !it.off);
    const compact = t.w <= 1 || t.h <= 1;

    /* 停用的包：磁贴还在，但明确告诉用户它被关掉了 */
    if (d.disabled === true) {
      return `<div class="ct ct-off" style="--ct:${esc(color)}">
        <div class="ct-head">
          <span class="ct-badge">${icon}</span>
          <div class="ct-title"><b>${esc(d.title || d.name)}</b><small>${en() ? 'Disabled' : '已停用'}</small></div>
        </div>
        <div class="ct-items"><div class="ct-empty">${en() ? 'Disabled in settings' : '在「磁贴包」里重新启用即可'}</div></div>
        <div class="ct-foot"><span>${items.length} / ${all.length} ${en() ? 'entries' : '个入口'}</span><span class="ct-src">${en() ? 'Disabled' : '已停用'}</span></div>
      </div>`;
    }

    if (compact) {
      return `<div class="ct ct-compact" style="--ct:${esc(color)}">
        <span class="ct-badge">${icon}</span>
        <b class="ct-name">${esc(d.title || d.name)}</b>
        <small>${items.length} ${en() ? 'links' : '个入口'}</small>
      </div>`;
    }

    return `<div class="ct" style="--ct:${esc(color)}">
      <div class="ct-head">
        <span class="ct-badge">${icon}</span>
        <div class="ct-title"><b>${esc(d.title || d.name)}</b><small>${esc(d.desc || '')}</small></div>
      </div>
      <div class="ct-items">
        ${items.length ? items.slice(0, t.h >= 2 ? 8 : 4).map((it, i) => `
          <button class="ct-item" data-ci="${all.indexOf(it)}" title="${esc(it.label)}">
            <svg class="ic"><use href="${esc(it.icon || '#i-link')}"/></svg>
            <span>${esc(it.label)}</span>
          </button>`).join('') : `<div class="ct-empty">${en() ? 'No entries in this package' : '这个磁贴包还没有条目'}</div>`}
      </div>
      <div class="ct-foot"><span>${items.length}${items.length !== all.length ? ' / ' + all.length : ''} ${en() ? 'entries' : '个入口'}</span><span class="ct-src">${en() ? 'Imported' : '已导入'}</span></div>
    </div>`;
  }

  function bind(el, t) {
    el.addEventListener('click', e => {
      const b = e.target.closest('[data-ci]');
      if (!b) return;
      const d = defOf(t);
      if (!d || !d.items) return;
      const item = d.items[+b.dataset.ci];
      if (!item) return;
      e.stopPropagation();
      TileImport.run(item);
    });
  }

  TileKit.define('custom', {
    label: '导入磁贴',
    icon: '#i-sparkle',
    w: 2,
    h: 2,
    render,
    bind
  });
})(window);
