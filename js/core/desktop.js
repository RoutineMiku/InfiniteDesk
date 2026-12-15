/* ============================================================
   desktop.js — 网格、拖拽缩放、吸附、右键菜单、Dock
   ============================================================ */
(function (global) {
  'use strict';

  const { $, $$, toast } = UI;

  const UNIT = 118, GAP = 16, OX = 46, OY = 42;
  const px = n => n * UNIT + (n - 1) * GAP;
  const gx = c => OX + c * (UNIT + GAP);
  const gy = r => OY + r * (UNIT + GAP);

  /* 现在是不是「Windows 桌面磁贴层」那个窗口。
     桌面层里磁贴用像素坐标（px/py）定位，和控制面板的网格坐标是两套。 */
  const inSurface = () =>
    (document.body && document.body.classList.contains('surface-mode')) ||
    !!(global.Surface && Surface.active);

  const Desktop = {
    UNIT, GAP,

    place(el, t) {
      /* 多显示器：桌面层窗口铺的是「整个虚拟桌面」，而磁贴坐标是相对主屏
         记录的，所以要补上主屏在虚拟桌面里的偏移。单屏时偏移是 0。 */
      const ox = (global.Surface && Surface.offX) || 0;
      const oy = (global.Surface && Surface.offY) || 0;
      el.style.left = ((Number.isFinite(t.px) ? t.px : gx(t.col)) + ox) + 'px';
      el.style.top = ((Number.isFinite(t.py) ? t.py : gy(t.row)) + oy) + 'px';
      /* 胶囊：固定小尺寸，展开时回到 t.w × t.h */
      if (t.capsule) {
        el.style.width = '64px';
        el.style.height = '64px';
        return;
      }
      el.style.width = px(t.w) + 'px';
      el.style.height = px(t.h) + 'px';
    },

    bounds() {
      const d = $('#desktop');
      /* 控制面板模式里画布是隐藏的：按整块屏幕估算磁贴层可容纳的行列 */
      if (!d || !d.clientWidth) {
        const w = (global.screen && screen.availWidth) || 1920;
        const h = (global.screen && screen.availHeight) || 1080;
        return {
          cols: Math.max(1, Math.floor((w - OX - 8 + GAP) / (UNIT + GAP))),
          rows: Math.max(1, Math.floor((h - OY - 8 + GAP) / (UNIT + GAP))),
          w, h
        };
      }
      return {
        cols: Math.max(1, Math.floor((d.clientWidth - OX - 8 + GAP) / (UNIT + GAP))),
        rows: Math.max(1, Math.floor((d.clientHeight - OY - 8 + GAP) / (UNIT + GAP))),
        w: d.clientWidth, h: d.clientHeight
      };
    },

    normalize(t) {
      const b = this.bounds();
      t.w = Math.max(1, Math.min(t.w, b.cols));
      t.h = Math.max(1, Math.min(t.h, b.rows));
      t.col = Math.max(0, Math.min(t.col, b.cols - t.w));
      t.row = Math.max(0, Math.min(t.row, b.rows - t.h));
    },

    bindDrag(el, t) {
      el.addEventListener('pointerdown', e => {
        /* v1.0.11 — 磁贴不再「整块都能拖」。
           只有底部中间的移动横条（.tile-move）能拖位置、右下角斜纹（.tile-grip）能改大小；
           正文区域一律放行 —— 磁贴里的按钮/条目该点哪里点哪里，不会被拖拽抢走。
           （以前 pointerdown 绑在磁贴根上，正文里任何非 button 的元素
             —— 日历日期格、文件夹条目、便签圆点 —— 都会被判成拖拽起点。） */
        const isGrip = !!e.target.closest('.tile-grip');
        const isMove = !!e.target.closest('.tile-move');
        if (!isGrip && !isMove) return;
        if (t.locked && !isGrip) return;
        e.preventDefault();

        const start = { mx: e.clientX, my: e.clientY, x: el.offsetLeft, y: el.offsetTop, w: el.offsetWidth, h: el.offsetHeight };
        el.setPointerCapture(e.pointerId);
        el.classList.add(isGrip ? 'resizing' : 'dragging');

        /* v1.0.11 — 位移阈值在「动手」这一层就生效，而不只是 up 的时候判断。
           以前是：move 里先把 el.style.left/top 改了、还跑了 magnetic() 吸附，
           到 pointerup 才发现位移太小、判断「没拖动」直接 return —— 但坐标早改了，
           磁贴会肉眼可见地「抖一下 / 跳一下」。
           现在：位移没超过阈值之前 move 什么都不做，超过之后才真正开始拖。 */
        let armed = false;
        const THRESHOLD = 3;

        const move = ev => {
          const dx = ev.clientX - start.mx, dy = ev.clientY - start.my;
          if (!armed) {
            if (Math.abs(dx) <= THRESHOLD && Math.abs(dy) <= THRESHOLD) return;
            armed = true;
          }
          const b = this.bounds();
          if (isGrip) {
            let w = Math.max(UNIT, start.w + dx), h = Math.max(UNIT, start.h + dy);
            w = Math.min(w, b.w - el.offsetLeft - 8);
            h = Math.min(h, b.h - el.offsetTop - 8);
            el.style.width = w + 'px';
            el.style.height = h + 'px';
            return;
          }
          let x = Math.max(8, Math.min(start.x + dx, b.w - el.offsetWidth - 8));
          let y = Math.max(8, Math.min(start.y + dy, b.h - el.offsetHeight - 8));
          el.style.left = x + 'px';
          el.style.top = y + 'px';
          if (Store.state.settings.snap) this.magnetic(el, x, y, t.id);
        };

        const up = ev => {
          el.releasePointerCapture(e.pointerId);
          el.classList.remove('dragging', 'resizing');
          this.clearGuides();

          /* 拖出应用窗口边界 = 直接放到 Windows 桌面（落点即磁贴位置）。
             pointercancel 是系统打断的拖拽，不算「拖出去了」，别把磁贴
             永久标记成已上桌面。 */
          const cancelled = ev && ev.type === 'pointercancel';
          /* 位移阈值：没真的拖动就别改坐标、不写档。
             （armed 已经在 move 里把阈值挡掉了，这里再兜一层，
               防止没有 move 事件的场景 —— 例如只按下又松开。） */
          const moved = armed || !ev || Math.abs(ev.clientX - start.mx) > 3 || Math.abs(ev.clientY - start.my) > 3;
          if (!moved) {
            el.removeEventListener('pointermove', move);
            el.removeEventListener('pointerup', up);
            el.removeEventListener('pointercancel', up);
            return;
          }
          if (!isGrip && !cancelled && ev && (ev.clientX < -6 || ev.clientY < -6 ||
              ev.clientX > innerWidth + 6 || ev.clientY > innerHeight + 6)) {
            t.desk = true;
            t.px = Math.max(0, Math.round(ev.screenX));
            t.py = Math.max(0, Math.round(ev.screenY));
            Store.save();
            Tiles.mountAll();
            if (global.Surface && Surface.syncAuto) Surface.syncAuto();
            toast(`已放到 Windows 桌面 · ${(Tiles.DEFS[t.type] || {}).label || ''}`);
            el.removeEventListener('pointermove', move);
            el.removeEventListener('pointerup', up);
            el.removeEventListener('pointercancel', up);
            return;
          }

          if (isGrip) {
            t.w = Math.max(1, Math.round((el.offsetWidth + GAP) / (UNIT + GAP)));
            t.h = Math.max(1, Math.round((el.offsetHeight + GAP) / (UNIT + GAP)));
          } else {
            const nx = Math.max(0, Math.round(el.offsetLeft));
            const ny = Math.max(0, Math.round(el.offsetTop));
            /* 桌面磁贴层用像素坐标定位：必须把新位置写回 px/py。
               只改 col/row 的话，下面 place() 会拿旧的 px/py 把磁贴弹回
               原处 —— 表现就是「磁贴一拖到 Windows 桌面就再也拖不动了」。 */
            if (inSurface()) { t.px = nx; t.py = ny; }
            t.col = Math.round((nx - OX) / (UNIT + GAP));
            t.row = Math.round((ny - OY) / (UNIT + GAP));
          }
          this.normalize(t);
          el.classList.add('no-anim');
          this.place(el, t);
          requestAnimationFrame(() => el.classList.remove('no-anim'));
          Store.save();
          el.removeEventListener('pointermove', move);
          el.removeEventListener('pointerup', up);
          el.removeEventListener('pointercancel', up);
        };

        el.addEventListener('pointermove', move);
        el.addEventListener('pointerup', up);
        el.addEventListener('pointercancel', up);
      });
    },

    magnetic(el, x, y, selfId) {
      const w = el.offsetWidth, h = el.offsetHeight;
      const others = Store.state.tiles.filter(t => t.id !== selfId);
      const xs = [], ys = [];
      others.forEach(t => {
        const tx = gx(t.col), ty = gy(t.row), tw = px(t.w), th = px(t.h);
        xs.push(tx, tx + tw / 2, tx + tw);
        ys.push(ty, ty + th / 2, ty + th);
      });
      let bx = null, by = null;
      [x, x + w / 2, x + w].forEach(edge => xs.forEach(tx => {
        const d = tx - edge;
        if (Math.abs(d) <= 7 && (!bx || Math.abs(d) < Math.abs(bx.d))) bx = { d, tx };
      }));
      [y, y + h / 2, y + h].forEach(edge => ys.forEach(ty => {
        const d = ty - edge;
        if (Math.abs(d) <= 7 && (!by || Math.abs(d) < Math.abs(by.d))) by = { d, ty };
      }));
      if (bx) el.style.left = (x + bx.d) + 'px';
      if (by) el.style.top = (y + by.d) + 'px';
      this.clearGuides();
      if (bx) this.guide('v', bx.tx);
      if (by) this.guide('h', by.ty);
    },

    guide(dir, pos) {
      const g = document.createElement('div');
      g.className = 'guide ' + dir;
      if (dir === 'v') { g.style.left = pos + 'px'; g.style.top = '0'; g.style.height = '100%'; }
      else { g.style.top = pos + 'px'; g.style.left = '0'; g.style.width = '100%'; }
      $('#guides').appendChild(g);
    },
    clearGuides() { $('#guides').innerHTML = ''; },

    /* ---------- 布局操作 ---------- */
    occupied(col, row, w, h, skipId) {
      return Store.state.tiles.some(t => {
        if (t.id === skipId) return false;
        return !(col + w <= t.col || t.col + t.w <= col || row + h <= t.row || t.row + t.h <= row);
      });
    },

    freeSpot(w, h) {
      const b = this.bounds();
      for (let r = 0; r < b.rows; r++) {
        for (let c = 0; c + w <= b.cols; c++) {
          if (!this.occupied(c, r, w, h)) return { col: c, row: r };
        }
      }
      return { col: 0, row: 0 };
    },

    addTile(type, opts = {}) {
      const def = Tiles.DEFS[type];
      if (!def) return;
      const id = type + '_' + Math.random().toString(36).slice(2, 6);
      const w = opts.w || def.w, h = opts.h || def.h;
      let spot;
      if (typeof opts.col === 'number' && typeof opts.row === 'number') {
        spot = { col: Math.max(0, opts.col), row: Math.max(0, opts.row) };
      } else {
        spot = this.freeSpot(w, h);
      }
      const t = { id, type, col: spot.col, row: spot.row, w, h, variant: opts.variant || 'default', name: opts.name, desk: opts.desk === true };
      /* 导入磁贴等需要携带实例参数：def / color / title 等 */
      ['def', 'color', 'title', 'icon', 'view', 'openMode', 'sort', 'entry', 'px', 'py'].forEach(k => {
        if (opts[k] !== undefined) t[k] = opts[k];
      });
      Store.state.tiles.push(t);
      if (!Store.state.installed.includes(type)) Store.state.installed.push(type);
      Store.save();
      Tiles.mountAll();
      if (t.desk && global.Surface && Surface.syncAuto) Surface.syncAuto();
      toast(t.desk ? `已放到 Windows 桌面 · ${def.label}` : `已添加磁贴 · ${def.label}`);
    },

    removeTile(id) {
      const i = Store.state.tiles.findIndex(t => t.id === id);
      if (i < 0) return;
      const [t] = Store.state.tiles.splice(i, 1);
      Store.save();
      Tiles.mountAll();
      if (t.desk && global.Surface && Surface.syncAuto) Surface.syncAuto();
      toast(`已移除磁贴 · ${Tiles.DEFS[t.type]?.label || ''}`);
    },

    tidy() {
      const order = { weather: 0, music: 1, trash: 2, archive: 3, folder: 4, sys: 5, note: 6 };
      const b = this.bounds();
      const cols = Math.max(1, b.cols | 0);
      /* 占用矩阵：原来按顺序往右填、换行时 row += rowH，
         只要前面有跨行的大磁贴（便签 3×3），后面换行就会压到它身上。
         改成「找第一个放得下的空位」，就不会再叠。 */
      const used = [];
      const fits = (c, r, w, h) => {
        if (c + w > cols) return false;
        for (let y = r; y < r + h; y++) {
          const rowArr = used[y];
          if (!rowArr) continue;
          for (let x = c; x < c + w; x++) if (rowArr[x]) return false;
        }
        return true;
      };
      const occupy = (c, r, w, h) => {
        for (let y = r; y < r + h; y++) {
          used[y] = used[y] || [];
          for (let x = c; x < c + w; x++) used[y][x] = true;
        }
      };
      [...Store.state.tiles].sort((a, c) => (order[a.type] ?? 9) - (order[c.type] ?? 9)).forEach(t => {
        const w = Math.min(Math.max(t.w || 2, 1), cols);
        const h = Math.max(t.h || 2, 1);
        let done = false;
        for (let r = 0; r < 400 && !done; r++) {
          for (let c = 0; c + w <= cols; c++) {
            if (fits(c, r, w, h)) { t.col = c; t.row = r; occupy(c, r, w, h); done = true; break; }
          }
        }
        if (!done) { t.col = 0; t.row = 0; occupy(0, 0, w, h); }
      });
      Store.state.tiles.forEach(t => {
        this.normalize(t);
        /* 桌面磁贴层用像素定位：整理完要把网格位置换算回像素，
           否则 px/py 还指着老地方，桌面上看起来什么都没动 */
        if (Number.isFinite(t.px) || Number.isFinite(t.py)) {
          t.px = gx(t.col); t.py = gy(t.row);
        }
      });
      Store.save();
      Tiles.mountAll();
      toast('磁贴已自动对齐');
    },

    reset() {
      Store.state.tiles = JSON.parse(JSON.stringify(Store.defaults().tiles));
      Store.save();
      Tiles.mountAll();
      toast('已恢复默认布局');
    }
  };

  /* ---------------- 右键菜单 ---------------- */
  const ctx = () => $('#ctxmenu');

  /* 菜单内容跟着「右键菜单外观」走：选「经典」就用 Win10 那套条目，
     之前内容由一个没人写得进去的 settings.classic 决定，选经典只换皮不换内容。 */
  const isClassic = () => (Store.state.settings.ctxMenu || 'modern') === 'classic';

  const MENU_MODERN = () => [
    { icon: '#i-plus', label: '新建磁贴', hint: '磁贴市场', act: () => Panels.openMarket() },
    { icon: '#i-grid', label: '整理磁贴', hint: '自动对齐', act: () => Desktop.tidy() },
    { icon: '#i-check', label: '自动对齐网格', hint: Store.state.settings.snap ? '已开启' : '已关闭', act: () => Panels.toggleSetting('snap') },
    { sep: true },
    { icon: '#i-palette', label: '桌面风格', arrow: true, act: () => Panels.cyclePreset() },
    { icon: '#i-monitor', label: '壁纸与主题', act: () => Panels.openSettings('look') },
    {
      icon: '#i-bolt', label: 'Windows 任务栏透明',
      hint: taskbarTransparent() ? '已透明' : '不透明',
      act: () => toggleTaskbarTransparent()
    },
    { sep: true },
    { icon: '#i-gear', label: '无限桌面设置…', act: () => Panels.openSettings('look') },
    { icon: '#i-info', label: '关于无限桌面', act: () => Panels.openSettings('about') }
  ];

  const MENU_CLASSIC = () => [
    { label: '查看', act: () => toast('查看 · 中图标') },
    { label: '排序方式', act: () => Desktop.tidy() },
    { label: '刷新', act: () => { Tiles.mountAll(); toast('桌面已刷新'); } },
    { sep: true },
    { label: '粘贴', act: () => toast('剪贴板为空') },
    { label: '粘贴快捷方式', act: () => toast('没有可粘贴的项目') },
    { sep: true },
    { label: '新建', act: () => Panels.openMarket() },
    { sep: true },
    { label: '显示设置', act: () => Panels.openSettings('look') },
    { label: '个性化', act: () => Panels.openSettings('look') }
  ];

  /* Windows 任务栏现在是不是透明的（读真实设置，不是存档里的一个假键） */
  function taskbarTransparent() {
    const sh = (Store.state.settings.shell) || {};
    return sh.taskbar === 'clear';
  }

  /* 右键菜单里直接切 Windows 任务栏透明 / 不透明 —— 真写系统，不是改个存档开关 */
  async function toggleTaskbarTransparent() {
    const N = global.Native;
    if (!N || !N.available) { toast('任务栏透明需要桌面版', 'warn'); return; }
    const sh = N.shell();
    const next = sh.taskbar === 'clear' ? 'acrylic' : 'clear';
    sh.taskbar = next;
    if (sh.tbAlpha == null) sh.tbAlpha = 42;
    Store.save();
    const r = await N.applyTaskbar();
    toast(r && r.ok
      ? 'Windows 任务栏：' + (next === 'clear' ? '全透明' : '亚克力')
      : '写入失败，可能被安全软件拦截', r && r.ok ? '' : 'warn');
  }

  function showMenu(x, y, items, classic) {
    const el = ctx();
    const cs = Store.state.settings;
    if (cs.ctxEnabled === false) return;  /* 关闭自定义右键：不接管 */
    const style = cs.ctxMenu || (classic ? 'classic' : 'modern');
    el.className = 'ctxmenu' + (style === 'classic' ? ' classic' : '') + (style === 'compact' ? ' compact' : '');
    el.innerHTML = items.map((it, i) => {
      if (it.sep) return '<div class="ctx-sep"></div>';
      return `<div class="ctx-item" data-i="${i}">
        ${it.icon ? `<svg class="ic"><use href="${it.icon}"/></svg>` : ''}
        <span>${it.label}</span>
        ${it.hint ? `<span class="ctx-hint">${it.hint}</span>` : ''}
        ${it.arrow ? '<span class="arrow"><svg class="ic" style="width:12px;height:12px"><use href="#i-chevron"/></svg></span>' : ''}
      </div>`;
    }).join('');
    el._items = items;
    el.classList.add('open');
    const w = el.offsetWidth, h = el.offsetHeight;
    el.style.left = Math.min(x, innerWidth - w - 10) + 'px';
    el.style.top = Math.min(y, innerHeight - h - 10) + 'px';
  }

  /* 右键菜单的点击派发 —— 必须**所有窗口**都绑。
     以前它跟桌面/磁贴层的右键绑在一起，只在控制面板模式里生效；
     于是「桌面磁贴层」和「独立功能窗格」里 showMenu 弹出来了，
     点了却没人接（菜单不消失、条目不执行）。
     v1.0.7 拆出来单独绑，桌面层 / 窗格 / 面板都能用。 */
  function bindCtxClick() {
    const el = ctx();
    if (!el || el._ctxBound) return;
    el._ctxBound = true;
    el.addEventListener('click', e => {
      const row = e.target.closest('.ctx-item');
      if (!row) return;
      const item = el._items[+row.dataset.i];
      el.classList.remove('open');
      item && item.act && item.act();
    });
    document.addEventListener('click', e => {
      if (!e.target.closest('#ctxmenu') && !e.target.closest('.tile')) el.classList.remove('open');
    });
    window.addEventListener('blur', () => el.classList.remove('open'));
  }

  function bindMenus() {
    const el = ctx();
    bindCtxClick();

    /* 控制面板模式没有 #desktop / #tiles 容器，磁贴右键走桌面磁贴层 */
    const deskEl = $('#desktop');
    const tilesEl = $('#tiles');
    if (deskEl) deskEl.addEventListener('contextmenu', e => {
      if (e.target.closest('.tile')) return;
      e.preventDefault();
      const classic = isClassic();
      showMenu(e.clientX, e.clientY, classic ? MENU_CLASSIC() : MENU_MODERN(), classic);
    });

    if (tilesEl) tilesEl.addEventListener('contextmenu', e => {
      const el2 = e.target.closest('.tile');
      if (!el2) return;
      /* 磁贴层里可以关掉「接管右键」：关掉后右键交还给 Windows 桌面 */
      if (inSurface() && document.body.classList.contains('no-surface-ctx')) return;
      e.preventDefault();
      const t = Store.state.tiles.find(x => x.id === el2.dataset.id);
      if (!t) return;
      showMenu(e.clientX, e.clientY, [
        { icon: '#i-monitor', label: t.desk ? '从 Windows 桌面移除' : '放到 Windows 桌面', act: () => TileMenu.toggleDesk(t) },
        { icon: '#i-grid', label: t.widget ? '移出小组件' : '加入小组件', act: () => TileMenu.toggleWidget(t) },
        { icon: '#i-sparkle', label: '更换磁贴样式', act: () => Panels.openMarket() },
        { icon: '#i-grid', label: '调整大小 2×2', act: () => { t.w = 2; t.h = 2; Desktop.normalize(t); Store.save(); Tiles.mountAll(); } },
        { icon: '#i-folder', label: '在文件窗口中打开', act: () => Panels.openTileWindow(t) },
        { sep: true },
        { icon: '#i-trash', label: '移除磁贴', act: () => Desktop.removeTile(t.id) }
      ], false);
    });
  }

  /* ---------------- 全屏沉浸 ---------------- */
  function toggleImmersive() {
    const stage = $('.stage');
    if (!stage) return toast('全屏沉浸需要桌面磁贴层', 'warn');
    if (!document.fullscreenElement) {
      document.documentElement.requestFullscreen?.().catch(() => {});
      stage.classList.add('immersive');
      toast('全屏沉浸已开启 · 鼠标移到屏幕底部或按 Esc 唤出 Dock');
    } else {
      document.exitFullscreen?.();
      stage.classList.remove('immersive');
      toast('已退出全屏沉浸');
    }
  }

  function bindImmersive() {
    const stage = () => $('.stage');
    const show = () => { const s = stage(); if (s) s.classList.remove('dock-hidden'); };
    document.addEventListener('mousemove', e => {
      if (!document.fullscreenElement) return;
      if (e.clientY > innerHeight - 12) show();
      else if (e.clientY < innerHeight - 120) { const s = stage(); if (s) s.classList.add('dock-hidden'); }
    });
    document.addEventListener('keydown', e => {
      if (e.key === 'Escape' && document.fullscreenElement) show();
    });
    document.addEventListener('fullscreenchange', () => {
      if (!document.fullscreenElement) { const s = stage(); if (s) s.classList.remove('immersive', 'dock-hidden'); }
    });
  }

  Object.assign(global, { Desktop, showMenu, bindMenus, bindCtxClick, toggleImmersive, bindImmersive, GRID: { UNIT, GAP, OX, OY } });
})(window);
