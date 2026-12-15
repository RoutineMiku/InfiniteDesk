/* ============================================================
   tiles/registry.js — 磁贴注册表与公共工具
   ------------------------------------------------------------
   每个磁贴放在 tiles/<类型>/ 目录下，用 TileKit.define() 注册：
     TileKit.define('weather', { label, icon, w, h, render(t), bind(el, t) })
   新增磁贴只需新建文件夹 + 在 index.html 里加一行 <script>。
   ============================================================ */
(function (global) {
  'use strict';

  const { $, $$, fmtSize, toast } = UI;

  /** 所有已注册的磁贴：类型 → 定义 */
  const DEFS = {};

  function define(name, def) {
    if (!name || !def || typeof def.render !== 'function') {
      console.warn('[TileKit] 磁贴定义不完整：', name);
      return;
    }
    DEFS[name] = def;
  }

  /* ---------------- 渲染公共件 ---------------- */
  function head(icon, title, badge) {
    return `<div class="tile-head">
      <span class="th-title"><svg class="ic"><use href="${icon}"/></svg>${title}</span>
      ${badge || ''}
    </div>`;
  }

  const KIND_ICON = {
    zip: '#i-archive', img: '#i-image', video: '#i-video',
    audio: '#i-music', file: '#i-file'
  };
  const kindIcon = k => KIND_ICON[k] || '#i-file';

  function sortFolder(items, mode) {
    const list = items.slice();
    /* 'manual' = 保持用户自己排的顺序（拖动排序后必须用这个，
       否则下一次重画又按时间倒序排回去，看起来像「拖了没反应」）。 */
    if (mode === 'manual') return list;
    if (mode === 'name') list.sort((a, b) => a.name.localeCompare(b.name, 'zh-Hans-CN'));
    else if (mode === 'size') list.sort((a, b) => (b.size || 0) - (a.size || 0));
    else list.sort((a, b) => (b.addedAt || 0) - (a.addedAt || 0));
    return list;
  }

  async function downloadItem(item) {
    const blob = await Store.getBlob(item.id);
    if (!blob) return toast('演示数据没有实际文件内容', 'warn');
    UI.saveBlob(blob, item.name);
  }

  /* ---------------- 日历公共件 ---------------- */
  const WEEK_ZH = ['日', '一', '二', '三', '四', '五', '六'];
  const WEEK_EN = ['S', 'M', 'T', 'W', 'T', 'F', 'S'];

  function ymOf(t) {
    const now = new Date();
    const ym = t.ym || `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
    const [y, m] = ym.split('-').map(Number);
    return { y, m, key: ym };
  }

  /* ---------------- 磁贴运行时 ---------------- */
  const Tiles = {
    DEFS,

    tileHTML(t) {
      const def = DEFS[t.type];
      if (!def) return '';
      /* 胶囊模式（借鉴 DeskBox）：磁贴收起成一颗小胶囊，点击展开回完整磁贴 */
      if (t.capsule) {
        return `<div class="tile cap" data-id="${t.id}" data-type="${t.type}" title="${def.label || t.type} · 点击展开">
          <svg class="ic"><use href="${def.icon || '#i-sparkle'}"/></svg>
        </div>`;
      }
      const extra = (t.type === 'bigfolder' && t.collapsed) ? ' v-collapsed' : '';
      /* 右上角那个小点只在「这个磁贴真的有专属设置」时才出现。
         否则点开只有一句「这个磁贴没有专属设置」，纯摆设。 */
      const hasQuick = !global.TileMenu || typeof TileMenu.hasSpecific !== 'function'
        || TileMenu.hasSpecific(t.type);
      return `<div class="tile t-${t.type} v-${t.variant || 'default'}${extra}" data-id="${t.id}" data-type="${t.type}">
        ${def.render(t)}
        ${hasQuick ? `<button class="tile-dot" data-dot title="磁贴设置" aria-label="磁贴设置"></button>` : ''}
        <div class="tile-move" title="拖动磁贴位置"></div>
        <div class="tile-grip" title="拖动调整大小"></div>
      </div>`;
    },

    mountAll() {
      /* 桌面磁贴层（?surface=1）永远挂在 #tiles 上。
         「使用模式」(desktop / inapp) 只决定控制面板里磁贴放哪儿，
         不该影响桌面层 —— 经典模式下桌面层一旦跟着走 #wsTiles 就会早退，
         新加的磁贴永远画不出来（而且残留上一颗的旧磁贴）。 */
      const isSurf = (document.body.classList.contains('surface-mode')) ||
        !!(global.Surface && Surface.active);
      /* 小组件宿主（?widget=1）：只画 t.widget === true 的磁贴，流式排进玻璃面板 */
      const isWidget = !!(global.Widget && Widget.active) ||
        document.body.classList.contains('widget-mode');
      const flow = isWidget || (!isSurf && (Store.state.settings.mode || 'desktop') === 'inapp');
      const layer = (!isWidget && flow) ? $('#wsTiles') : $('#tiles');
      if (!layer) return;
      if (!isWidget && flow && !$('#wswin').classList.contains('open')) {
        if (global.Clock) global.Clock.tick();
        return;
      }
      /* 分页工作台：容器里已有 .ws-page，交给 Workspace 自己渲染，避免被覆盖 */
      if (!isWidget && flow && layer.querySelector('.ws-page')) {
        if (global.Workspace) Workspace.render();
        return;
      }
      if (!flow && $('#wsTiles')) $('#wsTiles').innerHTML = '';

      /* 工作台里按尺寸从大到小排列，配合 dense 网格排得更整齐 */
      const all = flow
        ? [...Store.state.tiles].sort((a, b) => (b.h - a.h) || (b.w - a.w))
        : Store.state.tiles;
      /* 磁贴归属决定画在哪一层：
           · 桌面磁贴层  → t.desk === true
           · 小组件宿主  → t.widget === true
           · 控制面板    → 全部
         磁贴菜单里可逐个「放到 Windows 桌面 / 加入小组件」，两者互斥。 */
      const list = isWidget ? all.filter(t => t.widget === true)
        : isSurf ? all.filter(t => t.desk === true)
          : all;

      layer.innerHTML = list.map(t => this.tileHTML(t)).join('');
      list.forEach(t => {
        const el = layer.querySelector(`.tile[data-id="${t.id}"]`);
        if (!el) return;
        /* 每个磁贴自己的动效：没设置就跟随全局（CSS 里的 html[data-fx] / html[data-enter]） */
        if (t.fxLevel) el.dataset.fxLevel = t.fxLevel;
        else delete el.dataset.fxLevel;
        if (t.fxEnter) el.dataset.fxEnter = t.fxEnter;
        else delete el.dataset.fxEnter;
        if (flow) {
          el.classList.add('flow');
          el.style.gridColumn = `span ${t.w}`;
          el.style.gridRow = `span ${t.h}`;
        } else {
          Desktop.place(el, t);
        }
        this.bindTile(el, t);
        el.classList.add('enter');
      });
      setTimeout(() => $$('.tile.enter').forEach(e => e.classList.remove('enter')), 600);
      if (global.Clock) global.Clock.tick();
    },

    bindTile(el, t) {
      const def = DEFS[t.type];
      if (def && def.bind) def.bind(el, t);

      const dot = $('[data-dot]', el);
      if (dot) {
        dot.addEventListener('pointerdown', e => e.stopPropagation());
        dot.addEventListener('click', e => {
          e.stopPropagation();
          e.preventDefault();
          TileMenu.openQuick(t.id, dot);
        });
      }
      /* 胶囊：点击展开，不拖拽不缩放 */
      if (t.capsule) {
        el.addEventListener('click', () => {
          t.capsule = false;
          Store.save();
          Tiles.mountAll();
          toast('已展开 · ' + ((DEFS[t.type] || {}).label || t.type));
        });
        return;
      }
      /* 小组件面板里不拖拽：面板本身随光标弹出收起，拖动磁贴会把手感搞乱 */
      const inWidget = !!(global.Widget && Widget.active) ||
        document.body.classList.contains('widget-mode');
      if (!inWidget && (Store.state.settings.mode || 'desktop') !== 'inapp') Desktop.bindDrag(el, t);
    },

    refreshTile(id) {
      const t = Store.state.tiles.find(x => x.id === id);
      const old = document.querySelector(`.tile[data-id="${id}"]`);
      if (!t || !old) return;
      const tmp = document.createElement('div');
      tmp.innerHTML = this.tileHTML(t);
      const nu = tmp.firstElementChild;
      if (nu.classList.contains('flow') || old.classList.contains('flow')) {
        nu.classList.add('flow');
        nu.style.gridColumn = `span ${t.w}`;
        nu.style.gridRow = `span ${t.h}`;
      } else {
        Desktop.place(nu, t);
      }
      old.replaceWith(nu);
      this.bindTile(nu, t);
    }
  };

  global.Tiles = Tiles;
  global.TileKit = {
    define, defs: DEFS,
    head, kindIcon, KIND_ICON,
    sortFolder, downloadItem,
    ymOf, WEEK_ZH, WEEK_EN
  };
})(window);
