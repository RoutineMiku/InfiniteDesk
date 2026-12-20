/* ============================================================
   library.js — 磁贴库（真实磁贴预览 + 应用 + 磁贴包）/ 工作台 / 首次引导
   ============================================================ */
(function (global) {
  'use strict';

  const { $, $$, toast } = UI;
  const en = () => I18N.lang() === 'en-US';
  const T = zh => I18N.t(zh);

  /* 磁贴库清单：cat = show 展示类 / ctrl 设置与工具 / file 文件类 / system 系统入口 */
  const LIB = [
    { type: 'weather', cat: 'show', n: '时钟天气', d: '时间、日期与一周天气' },
    { type: 'calendar', cat: 'show', n: '日历月相', d: '月视图 · 当天月相 · 月相图' },
    { type: 'music', cat: 'show', n: '音乐封面', d: '播放控制与歌词占位' },
    { type: 'video', cat: 'show', n: '视频播放', d: '本地视频 · 播放列表 · 字幕 · 截图' },
    { type: 'note', cat: 'show', n: '便签', d: '随手记，自动保存' },
    { type: 'sys', cat: 'show', n: '系统监控', d: 'CPU / 内存双环' },
    { type: 'hub', cat: 'show', n: '聚合面板', d: '回收站、文件、待办、任务一屏看' },
    { type: 'quick', cat: 'ctrl', n: '快捷开关', d: '无线、蓝牙、夜间、勿扰' },
    { type: 'vpn', cat: 'ctrl', n: '网络 VPN', d: '订阅 / 节点 / 核心 / 系统代理', w: 2, h: 2 },
    { type: 'ime', cat: 'ctrl', n: '输入法切换', d: '微软拼音 全拼/双拼(含小鹤)/五笔 一键切换', w: 2, h: 2 },
    { type: 'toolbox', cat: 'ctrl', n: '实用工具箱', d: '16 个纯本地小工具' },
    { type: 'folder', cat: 'file', n: '文件夹磁贴', d: '任意大小，拖文件进来' },
    { type: 'bigfolder', cat: 'file', n: '大文件夹展板', d: '一屏看清所有文件，点击即开，可折叠展开', w: 4, h: 3 },
    { type: 'trash', cat: 'file', n: '回收站', d: '定时清理，可还原' },
    { type: 'archive', cat: 'file', n: '解压缩', d: '拖进来就压 / 解压' },
    { type: 'syslink', cat: 'system', entry: 'pc', n: '此电脑', d: 'Windows 原生磁盘入口', icon: '#i-monitor' },
    { type: 'syslink', cat: 'system', entry: 'recycle', n: '回收站', d: 'Windows 原生回收站', icon: '#i-trash' },
    { type: 'syslink', cat: 'system', entry: 'network', n: '网络', d: '网络与共享位置', icon: '#i-network' },
    { type: 'syslink', cat: 'system', entry: 'control', n: '控制面板', d: 'Windows 原生控制面板', icon: '#i-sliders' },
    { type: 'syslink', cat: 'system', entry: 'settings', n: 'Windows 设置', d: '系统设置入口', icon: '#i-sliders' },
    { type: 'syslink', cat: 'system', entry: 'downloads', n: '下载', d: '下载文件夹', icon: '#i-download' },
    { type: 'syslink', cat: 'system', entry: 'documents', n: '文档', d: '文档文件夹', icon: '#i-folder' }
  ];

  const LCATS = [
    { k: 'all', n: '全部' },
    { k: 'show', n: '展示类' },
    { k: 'ctrl', n: '设置与工具' },
    { k: 'file', n: '文件类' },
    { k: 'system', n: 'Windows 系统' },
    { k: 'apps', n: '应用' },
    { k: 'custom', n: '磁贴包' }
  ];

  /** 导入的磁贴也进磁贴库，和内置磁贴一样可添加 / 拖到桌面 */
  function customEntries() {
    return (Store.state.customTiles || []).map(c => ({
      type: 'custom',
      cat: 'custom',
      n: c.name,
      d: c.desc || `${(c.items || []).length} 个入口 · ${c.author || '本地导入'}`,
      defId: c.id,
      icon: c.icon || '#i-sparkle',
      w: c.w,
      h: c.h
    }));
  }

  /** 应用栏目：可以单独放到 Windows 桌面的软件功能入口 */
  function appEntries() {
    return (global.Apps && Array.isArray(Apps.LIST)) ? Apps.LIST : [];
  }

  const inapp = () => (Store.state.settings.mode || 'desktop') === 'inapp';

  const gpx = n => n * 118 + (n - 1) * 16;

  /** 用真实磁贴渲染一张等比缩略图（和磁贴样式画廊同一套手法） */
  function previewHTML(x) {
    const def = Tiles.DEFS[x.type];
    const w = x.w || (def && def.w) || 2, h = x.h || (def && def.h) || 2;
    const probe = {
      id: '__lib_' + x.type + '_' + (x.entry || '') + '_' + (x.defId || ''),
      type: x.type, col: 0, row: 0, w, h,
      variant: (def && def.defaultVariant) || 'default',
      name: T(x.n), entry: x.entry || 'pc', path: '', dir: '', def: x.defId || ''
    };
    let html = '';
    try { html = Tiles.tileHTML(probe); } catch (e) { html = ''; }
    if (!html) return '';
    const tw = gpx(w), th = gpx(h);
    const scale = Math.min(1, 166 / tw, 124 / th);
    return `<span class="tg-real-in" data-tw="${tw}" data-th="${th}" style="--tg-scale:${scale.toFixed(3)}">${html}</span>`;
  }

  /* ---------------- 磁贴库 ---------------- */
  const Library = {
    cat: 'all',
    q: '',
    LIB,
    LCATS,
    APPS: appEntries,

    open(cat) {
      const ov = $('#tilelib');
      if (!ov) return;
      /* 深链 --panel=library --cat=system 直接落到对应分区 */
      let want = cat || '';
      try {
        const c = new URLSearchParams(location.search).get('cat');
        if (c) want = c;
      } catch (e) { /* 忽略 */ }
      if (want === 'pack' || want === 'plugin') want = 'custom';
      if (want && LCATS.some(x => x.k === want)) this.cat = want;
      if (!LCATS.some(x => x.k === this.cat)) this.cat = 'all';
      ov.classList.add('open');
      this.render();
      setTimeout(() => { const s = $('#tlibSearch'); if (s) s.focus(); }, 80);
    },
    close() { const ov = $('#tilelib'); if (ov) ov.classList.remove('open'); },

    /** 数据变了（导入/移除磁贴包、添加磁贴）后刷新已打开的库 */
    refresh() {
      const ov = $('#tilelib');
      if (ov && ov.classList.contains('open')) this.render();
    },

    count(type, defId) {
      return Store.state.tiles.filter(t => t.type === type && (type !== 'custom' || t.def === defId)).length;
    },

    render() {
      const tabs = $('#tlibTabs');
      if (!tabs) return;
      const customs = customEntries();
      const apps = appEntries();
      const tabCount = k => {
        if (k === 'all') return LIB.length + customs.length + apps.length;
        if (k === 'custom') return customs.length;
        if (k === 'apps') return apps.length;
        return 0;
      };
      tabs.innerHTML = LCATS.map(c => {
        const n = tabCount(c.k);
        return `<button class="ltab ${c.k === this.cat ? 'on' : ''}" data-lcat="${c.k}">${T(c.n)}${n ? `<em>${n}</em>` : ''}</button>`;
      }).join('');

      /* 磁贴包管理面板只在「磁贴包」标签页出现 */
      const plug = $('#tlibPlug');
      if (plug) {
        const showPlug = this.cat === 'custom';
        plug.hidden = !showPlug;
        if (showPlug && global.Panels && typeof Panels.renderPlugin === 'function') {
          try { Panels.renderPlugin(); } catch (e) { /* 渲染失败不阻塞磁贴列表 */ }
        }
      }

      const q = this.q.toLowerCase();
      const hitQ = s => !q || String(s || '').toLowerCase().includes(q);

      let list;
      if (this.cat === 'apps') {
        list = apps.filter(a => hitQ(T(a.n)) || hitQ(a.d) || hitQ(a.k));
      } else if (this.cat === 'custom') {
        list = customs.filter(x => hitQ(T(x.n)) || hitQ(x.d));
      } else {
        list = [...LIB, ...customs].filter(x =>
          (this.cat === 'all' || x.cat === this.cat) &&
          (hitQ(T(x.n)) || hitQ(x.type) || hitQ(T(x.d)) || hitQ(x.entry || '')));
        if (this.cat === 'all') {
          list = list.concat(apps.filter(a => hitQ(T(a.n)) || hitQ(a.d) || hitQ(a.k)));
        }
      }

      const grid = $('#tlibGrid');
      if (!list.length) {
        grid.innerHTML = `<div class="tlib-empty">${en() ? 'No tile matches that search' : '没有匹配的磁贴'}</div>`;
        if (global.I18N) I18N.refresh();
        return;
      }

      grid.innerHTML = list.map(x => {
        /* 应用卡片：不是磁贴，而是可单独放到 Windows 桌面的功能窗口 */
        if (x.k && x.flag !== undefined) {
          const hasTile = !!x.tile && Tiles.DEFS[x.tile];
          return `<div class="lcard lcard-app" data-cat="apps" data-app="${x.k}">
            <div class="lcard-prev lc-apps">
              <img class="app-icon" data-appimg="${x.k}" alt="${T(x.n)}" draggable="false">
            </div>
            <div class="lcard-meta">
              <b>${T(x.n)}</b>
              <small>${T(x.d)}</small>
            </div>
            <div class="lcard-foot">
              <span class="lcard-size">${hasTile ? T('磁贴 / 图标') : T('桌面图标')}</span>
              ${hasTile ? `<button class="lcard-btn ghost" data-apptile="${x.k}" title="${T('添加到 Windows 桌面磁贴')}"><svg class="ic"><use href="#i-grid"/></svg>${T('磁贴')}</button>` : ''}
              <button class="lcard-btn" data-appicon="${x.k}" title="${T('在 Windows 桌面创建图标')}"><svg class="ic"><use href="#i-plus"/></svg>${T('桌面图标')}</button>
            </div>
          </div>`;
        }

        const def = Tiles.DEFS[x.type];
        const icon = x.icon || (def && def.icon) || '#i-sparkle';
        const n = this.count(x.type, x.defId);
        const w = x.w || (def && def.w) || 2, h = x.h || (def && def.h) || 2;
        const sys = x.type === 'syslink';
        const preview = previewHTML(x);
        return `<div class="lcard ${sys ? 'lcard-system' : ''}" draggable="true" data-type="${x.type}" data-cat="${x.cat}" data-def="${x.defId || ''}" data-entry="${x.entry || ''}">
          <div class="lcard-prev lc-${x.cat}">
            ${preview || `<svg class="ic"><use href="${icon}"/></svg>`}
            ${n ? `<span class="lcard-n">×${n}</span>` : ''}
            ${sys ? `<span class="lcard-native">${T('原生 Windows')}</span>` : ''}
          </div>
          <div class="lcard-meta">
            <b>${T(x.n)}</b>
            <small>${T(x.d)}</small>
          </div>
          <div class="lcard-foot">
            <span class="lcard-size">${sys ? T('直接投放') : w + '×' + h}</span>
            ${sys
              ? `<button class="lcard-add" data-sysadd="${x.entry}"><svg class="ic"><use href="#i-plus"/></svg>${T('添加')}</button>`
              : `<button class="lcard-add" data-desk="${x.type}" data-def="${x.defId || ''}"><svg class="ic"><use href="#i-plus"/></svg>${T('添加')}</button>`}
          </div>
        </div>`;
      }).join('');

      /* 应用卡片：填上 Canvas 画出来的应用图标（和桌面图标同一张） */
      if (global.Apps && Apps.iconPng) {
        grid.querySelectorAll('img[data-appimg]').forEach(img => {
          Apps.iconPng(img.dataset.appimg).then(url => { if (url) img.src = url; });
        });
      }
      /* 缩略图里的真实磁贴按原始像素尺寸排版后整体缩放，保证和桌面上一模一样 */
      grid.querySelectorAll('.lcard-prev .tg-real-in').forEach(wrap => {
        const tile = wrap.querySelector('.tile');
        if (!tile) return;
        const tw = +wrap.dataset.tw || 252, th = +wrap.dataset.th || 252;
        tile.style.width = tw + 'px';
        tile.style.height = th + 'px';
        tile.style.left = '0px';
        tile.style.top = '0px';
        tile.classList.remove('enter');
        tile.removeAttribute('draggable');
      });
      if (global.I18N) I18N.refresh();
    },

    add(type, at, defId, entry) {
      const def = Tiles.DEFS[type];
      if (!def) return;
      if (type === 'syslink') {
        Desktop.addTile(type, Object.assign({}, at || {}, { entry: entry || 'pc', desk: true }));
      } else if (type === 'custom') {
        const c = (Store.state.customTiles || []).find(x => x.id === defId);
        if (!c) return;
        Desktop.addTile('custom', { ...(at || {}), def: c.id, w: c.w, h: c.h, name: c.name });
      } else {
        Desktop.addTile(type, at || {});
      }
      this.render();
      if (inapp()) {
        Workspace.open();
      } else if (!at) {
        this.close();
      }
    },

    /** 把磁贴放到真实 Windows 桌面：写进共享 tiles，桌面层自动同步显示 */
    async addToDesktop(type, defId) {
      const def = Tiles.DEFS[type];
      if (!def) return;
      const bridge = window.InfiniteDeskBridge;
      if (!bridge || !bridge.surface) {
        toast(T('桌面版才能把磁贴拖到真实桌面'), 'warn');
        return;
      }
      let opts = {};
      if (type === 'custom') {
        const c = (Store.state.customTiles || []).find(x => x.id === defId);
        if (!c) return;
        opts = { def: c.id, w: c.w, h: c.h, name: c.name };
      }
      Desktop.addTile(type, Object.assign({ desk: true }, opts));
      /* 桌面层没开就打开，确保磁贴真的出现在桌面上 */
      const st = await bridge.surface.state();
      if (!st || !st.on) await bridge.surface.set(true);
      this.close();
      toast(T('已添加到 Windows 桌面') + ' · ' + T(def.label || type));
      if (global.FX) FX.pulse(document.documentElement);
    },

    bind() {
      const ov = $('#tilelib');
      if (!ov) return;
      ov.addEventListener('click', e => {
        if (e.target === ov || e.target.closest('[data-lib-close]')) return this.close();
        const tab = e.target.closest('[data-lcat]');
        if (tab) {
          this.cat = tab.dataset.lcat;
          return this.render();
        }
        /* 应用：放到桌面磁贴 / 创建真实 Windows 桌面图标 */
        const appTileBtn = e.target.closest('[data-apptile]');
        if (appTileBtn) {
          const a = (global.Apps && Apps.find) ? Apps.find(appTileBtn.dataset.apptile) : null;
          if (a && a.tile) this.addToDesktop(a.tile);
          return;
        }
        const appIconBtn = e.target.closest('[data-appicon]');
        if (appIconBtn) {
          if (global.Apps && Apps.addDesktopIcon) Apps.addDesktopIcon(appIconBtn.dataset.appicon);
          return;
        }
        /* 唯一入口「添加」：点击直接放到 Windows 桌面 */
        const sa = e.target.closest('[data-sysadd]');
        if (sa) { SystemEntries.tile(sa.dataset.sysadd); return; }
        const add = e.target.closest('[data-add]');
        if (add) { this.add(add.dataset.add, null, add.dataset.def, add.dataset.entry); return; }
        const desk = e.target.closest('[data-desk]');
        if (desk) { this.addToDesktop(desk.dataset.desk, desk.dataset.def); return; }
        if (e.target.closest('#tlibImport, #tlibImport2')) return TileImport.open();
        if (e.target.closest('#tlibGoMarket')) {
          this.close();
          if (global.Panels && Panels.openMarket) Panels.openMarket();
          return;
        }
      });
      const s = $('#tlibSearch');
      s.addEventListener('input', () => { this.q = s.value.trim(); this.render(); });

      /* 拖出控制面板、落到原生桌面：syslink 落成图标/磁贴（WindowFromPoint 校验落点） */
      ov.addEventListener('dragstart', e => {
        const card = e.target.closest('.lcard');
        if (!card) return;
        this._dragEntry = card.dataset.entry || null;
        this._dragMode = 'tile';
        e.dataTransfer.setData('application/x-id-tile', card.dataset.type);
        e.dataTransfer.effectAllowed = 'copy';
        card.classList.add('dragging');
      });
      ov.addEventListener('dragend', e => {
        const card = e.target.closest('.lcard');
        if (card) card.classList.remove('dragging');
        if (card && this._dragEntry && e.clientX > 0 && e.clientY > 0) {
          const outside = e.clientX < 0 || e.clientY < 0 ||
            e.clientX > window.innerWidth || e.clientY > window.innerHeight;
          if (outside) SystemEntries.drop(this._dragEntry, this._dragMode, e);
        }
        this._dragEntry = null;
      });
    }
  };

  /* ---------------- 工作台（分页 + 滑动翻页） ---------------- */
  const PER_PAGE = 12;
  const Workspace = {
    page: 0,
    open() {
      const ov = $('#wswin');
      if (!ov) return;
      ov.classList.add('open');
      this.render();
    },
    close() { const ov = $('#wswin'); if (ov) ov.classList.remove('open'); },

    render() {
      const grid = $('#wsTiles');
      if (!grid) return;
      if (!inapp()) {
        grid.innerHTML = `<div class="ws-empty">
          <svg class="ic"><use href="#i-layout"/></svg>
          <b>${en() ? 'Tile mode is on' : '当前是磁贴模式'}</b>
          <span>${en() ? 'Tiles live on the desktop. Switch to classic mode to collect them here.'
            : '磁贴现在铺在桌面上。切换到经典模式后，它们会集中显示在这里。'}</span>
          <button class="tbtn" data-mode="inapp">${en() ? 'Switch to classic mode' : '切换到经典模式'}</button>
        </div>`;
        const dots = $('#wsDots'); if (dots) dots.innerHTML = '';
        return;
      }
      /* 按尺寸从大到小排列，配合 dense 网格 */
      const list = [...Store.state.tiles].sort((a, b) => (b.h - a.h) || (b.w - a.w));
      const pages = [];
      for (let i = 0; i < list.length; i += PER_PAGE) pages.push(list.slice(i, i + PER_PAGE));
      if (!pages.length) pages.push([]);
      if (this.page >= pages.length) this.page = pages.length - 1;

      grid.innerHTML = pages.map((pg, pi) =>
        `<div class="ws-page${pi === this.page ? ' active' : ''}" data-page="${pi}">
          ${pg.length ? pg.map(t => Tiles.tileHTML(t)).join('') : `<div class="ws-empty"><b>${en() ? 'Empty page' : '这一页还是空的'}</b><span>${en() ? 'Add tiles from the library' : '从「磁贴库」里拖一些过来吧'}</span></div>`}
        </div>`).join('');

      /* 绑定每页磁贴 */
      grid.querySelectorAll('.ws-page').forEach((pgEl, pi) => {
        pgEl.querySelectorAll('.tile').forEach(el => {
          const tile = pages[pi][Array.from(pgEl.querySelectorAll('.tile')).indexOf(el)];
          el.classList.add('flow');
          el.style.gridColumn = `span ${tile.w}`;
          el.style.gridRow = `span ${tile.h}`;
          Tiles.bindTile(el, tile);
          el.classList.add('enter');
        });
      });
      setTimeout(() => grid.querySelectorAll('.tile.enter').forEach(e => e.classList.remove('enter')), 600);

      /* 指示点 */
      const dots = $('#wsDots');
      if (dots) dots.innerHTML = pages.length > 1
        ? pages.map((_, i) => `<button class="ws-dot${i === this.page ? ' on' : ''}" data-page="${i}" title="${i + 1}"></button>`).join('')
        : '';
      this._applyPage();
    },

    goto(n) {
      const grid = $('#wsTiles');
      if (!grid) return;
      const count = grid.children.length;
      if (count <= 1) return;
      this.page = Math.max(0, Math.min(count - 1, n));
      grid.querySelectorAll('.ws-page').forEach((p, i) => p.classList.toggle('active', i === this.page));
      $$('.ws-dot').forEach((d, i) => d.classList.toggle('on', i === this.page));
      this._applyPage();
    },
    _applyPage() {
      const track = $('#wsTiles');
      const vp = $('#wsViewport');
      if (!track || !vp) return;
      const w = vp.clientWidth;
      track.style.transform = `translateX(${-this.page * w}px)`;
    },
    bind() {
      const ov = $('#wswin');
      if (!ov) return;
      ov.addEventListener('click', e => {
        if (e.target === ov || e.target.closest('[data-ws-close]')) return this.close();
        if (e.target.closest('#wsTidy')) { Desktop.tidy(); this.render(); return; }
        const dot = e.target.closest('.ws-dot');
        if (dot) { this.goto(+dot.dataset.page); return; }
      });

      /* 滑动翻页：触摸 + 鼠标拖动 */
      const vp = $('#wsViewport');
      if (vp && (Store.state.settings.slideAnim !== false)) {
        let sx = null, dx = 0;
        const down = x => { sx = x; dx = 0; };
        const move = x => { if (sx == null) return; dx = x - sx; };
        const up = () => {
          if (sx == null) return;
          const threshold = Math.min(90, vp.clientWidth * 0.15);
          if (dx < -threshold) this.goto(this.page + 1);
          else if (dx > threshold) this.goto(this.page - 1);
          sx = null; dx = 0;
        };
        vp.addEventListener('touchstart', e => down(e.touches[0].clientX), { passive: true });
        vp.addEventListener('touchmove', e => move(e.touches[0].clientX), { passive: true });
        vp.addEventListener('touchend', up);
        vp.addEventListener('mousedown', e => { if (e.target.closest('.tile')) return; down(e.clientX); });
        window.addEventListener('mousemove', e => move(e.clientX));
        window.addEventListener('mouseup', up);
        /* 滚轮横向翻页 */
        vp.addEventListener('wheel', e => {
          if (Math.abs(e.deltaX) > Math.abs(e.deltaY) && Math.abs(e.deltaX) > 18) {
            this.goto(this.page + (e.deltaX > 0 ? 1 : -1));
          }
        }, { passive: true });
        window.addEventListener('resize', () => this._applyPage());
      }
    }
  };

  /* 设置里切换模式。v1.0.15：经典模式已删除，只剩桌面磁贴模式；
     任何 inapp 请求都归正为 desktop，避免误入已删除的工作台。 */
  function setMode(mode) {
    mode = mode === 'inapp' ? 'desktop' : mode;
    Store.state.settings.mode = mode;
    Store.save();
    document.documentElement.dataset.mode = mode;
    $('#desktop')?.classList.toggle('ws-mode', mode === 'inapp');
    Tiles.mountAll();
    Workspace.render();
    if (mode === 'inapp') Workspace.open();
    else Workspace.close();
    /* 刷新设置里的选中态：不调 applyAll 的话，「使用模式」两个按钮
       点了不会高亮，用户看不出当前是哪一种。 */
    if (global.Panels && Panels.applyAll) Panels.applyAll();
    toast(mode === 'inapp'
      ? (en() ? 'Switched to classic mode' : '已切换到经典模式')
      : (en() ? 'Switched to tile mode' : '已切换到磁贴模式'));
  }

  global.Library = Library;
  global.Workspace = Workspace;
  global.setDesktopMode = setMode;
  global.TILE_LIB = LIB;
})(window);
