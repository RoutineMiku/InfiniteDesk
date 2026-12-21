/* ============================================================
   surface.js — 桌面磁贴层
   ------------------------------------------------------------
   磁贴不在应用窗口里，它在 Windows 桌面上：主进程另开一个透明、
   无边框、铺满屏幕的窗口，SetParent 进 Progman。这个模块负责
   桌面层窗口里的那半边逻辑：
     · 只留磁贴，隐藏壁纸/菜单条/Dock/假图标（壁纸用你自己的）
     · 鼠标穿透：空白处点击直接落到桌面图标，进到磁贴上才接管
     · 要打开设置、磁贴市场这些面板时，叫出控制面板窗口
     · 两个窗口共用一份 localStorage，改一边另一边立刻跟上
   ============================================================ */
(function (global) {
  'use strict';

  const { $, toast } = UI;
  const B = global.InfiniteDeskBridge;
  const api = B && B.surface ? B.surface : null;
  const KEY = 'infinitedesk.state.v1';

  /* 命中这些元素才接管鼠标，其余一律穿透。
     这里必须把「所有浮层」都算进来：桌面层窗口默认整屏穿透，只在鼠标压到
     磁贴上时才关掉穿透。以前漏了 .apppick-ov（展板的「选择应用」）——
     浮层画得出来，但鼠标一移上去窗口又变回穿透，于是既点不动条目、也点不
     到关闭按钮，看起来就是「加号导入不了、添加页关不掉」。 */
  const HIT_SEL = '.tile, #tilepop, .ctxmenu, #ctxmenu, #launcher, .launcher, .dock, #settings, #market, #fmwin, .surf-empty-hint,'
    + ' #vidwin, .vwin, .rs-tip, .apppick-ov, .dlg-ov, .dialog-ov, .modal-ov, .toast, .menu, .popmenu, .sheet, .tool-win, .fwin, .ov';

  /* 浮层识别缓存：mousemove 里不能反复 getComputedStyle */
  const _fixed = new WeakMap();

  const Surface = {
    state: null,
    _locked: false,
    _over: false,
    _force: false,
    /* 主屏在虚拟桌面里的偏移（多显示器时窗口铺满所有屏） */
    offX: (() => { const v = new URLSearchParams(location.search).get('vx'); return Number(v) || 0; })(),
    offY: (() => { const v = new URLSearchParams(location.search).get('vy'); return Number(v) || 0; })(),
    _syncT: 0,

    /** 当前窗口是不是桌面层（?surface=1） */
    get active() { return /(?:^|[?&])surface=1/.test(location.search); },
    /** 有没有桌面层能力（只有桌面版有） */
    get supported() { return !!api; },
    get on() { return !!(this.state && this.state.on); },
    get pinned() { return !!(this.state && this.state.pinned); },

    /** 原生桌面视频壁纸：用户选了本地视频且开关打开 */
    videoWall() {
      const s = (global.Store.state.settings) || {};
      return !!(s.video && s.wallPath);
    },

    /** 磁贴层是否接管桌面空白处右键（设置 › 图标与右键 里可关） */
    ctxEnabled() {
      const s = (global.Store && global.Store.state.settings) || {};
      return s.surfaceCtx !== false;
    },

    /** 把「接管右键」的开关状态写到 body 上，磁贴右键菜单据此决定要不要接管 */
    applyCtxPolicy() {
      document.body.classList.toggle('no-surface-ctx', !this.ctxEnabled());
    },

    /* ---------------- 桌面层窗口进入 ---------------- */
    enter() {
      document.documentElement.classList.add('surface-mode');
      document.body.classList.add('surface-mode');
      this.applyCtxPolicy();

      /* #desktop 在 index.html 里写死了 hidden（控制面板是设置式界面，不需要画布）。
         可桌面磁贴层正是靠这个容器挂磁贴的 —— 不把 hidden 去掉，
         容器就是 display:none，磁贴 DOM 在、屏幕上什么都看不见。
         （这就是「磁贴加不到 Windows 桌面」的真正原因。） */
      const desk = $('#desktop');
      if (desk) { desk.removeAttribute('hidden'); desk.style.display = ''; }
      const tiles = $('#tiles');
      if (tiles) tiles.style.display = '';

      /* 外壳全部拿掉，只留磁贴。视频壁纸由独立壁纸窗口渲染在图标下方，
         磁贴层永远保持透明（视频画在这里会挡图标，还慢） */
      ['.menubar', '#dock', '#deskIcons', '#wsHint', '#deskHint', '#guides', '.wallpaper']
        .forEach(sel => { const el = $(sel); if (el) el.style.display = 'none'; });

      this.bindHover();
      this.bindSync();
      this.bindPanels();
      this.updateEmptyHint();

      if (api) {
        api.state().then(s => this.applyState(s)).catch(() => {});
        api.onState(s => this.applyState(s));
      }
      /* 桌面层里没有标题栏，给个键盘兜底：Esc 收起浮层 */
      document.addEventListener('keydown', e => {
        if (e.key !== 'Escape') return;
        const open = $('#tilepop.open') || $('#ctxmenu.open');
        if (open) open.classList.remove('open');
      });
    },

    applyState(s) {
      this.state = s || null;
      document.body.classList.toggle('surface-pinned', !!(s && s.pinned));
    },

    /* ---------------- 鼠标穿透 ----------------
       窗口默认整屏穿透（主进程设的）。这里只在鼠标真的
       落在磁贴/浮层上时关掉穿透，离开就恢复，桌面图标
       于是始终能点。拖拽期间锁住，免得拖到磁贴外面时
       半路丢了指针捕获。 */
    bindHover() {
      if (!api) return;
      const hit = (x, y) => {
        const el = document.elementFromPoint(x, y);
        if (!el) return false;
        if (el.closest(HIT_SEL)) return true;
        /* 兜底：任何 fixed 定位的浮层（弹窗 / 选择器 / 菜单 / 提示）都接管。
           新加的浮层忘了登记也不会再变成「看得见、点不动」。 */
        let n = el;
        while (n && n !== document.body && n !== document.documentElement) {
          /* #desktop / #stage 是「桌面外壳」本身（surface-mode 下都是 position:fixed
             的整屏容器），它们是空白处，不能算浮层，否则整屏都不再穿透 */
          if (n.id === 'desktop' || n.id === 'stage') return false;
          let f = _fixed.get(n);
          if (f === undefined) {
            const cs = getComputedStyle(n);
            f = (cs.position === 'fixed' && cs.display !== 'none' && cs.visibility !== 'hidden');
            _fixed.set(n, f);
          }
          if (f) return true;
          n = n.parentElement;
        }
        return false;
      };
      const set = v => {
        const want = !!(v || this._force);
        if (want === this._over) return;
        this._over = want;
        api.hit(want);
      };

      const onMove = e => {
        if (this._locked) { set(true); return; }
        set(hit(e.clientX, e.clientY));
      };
      window.addEventListener('mousemove', onMove, true);
      window.addEventListener('mouseleave', () => { if (!this._locked) set(false); });

      /* 浮层（选择器 / 弹窗 / 菜单）一出现就强制接管鼠标。
         只靠 mousemove 不够：用户点完「+」后手没动就直接点浮层，
         此时窗口还处在穿透状态，点击会穿到桌面图标上 ——
         表现就是「添加页打不开/关不掉」。
         判据：启动之后才插进 body 的、fixed 定位的、有实际尺寸的元素。
         （#stage / #desktop 这些启动就有的整屏外壳必须排除，否则整屏都不穿透。） */
      const baseline = new Set(Array.from(document.body.children));
      const overlayOpen = () => {
        for (const n of document.body.children) {
          if (!n || baseline.has(n)) continue;
          const tag = n.tagName;
          if (tag === 'SCRIPT' || tag === 'AUDIO' || tag === 'STYLE' || tag === 'TEMPLATE') continue;
          if (!n.classList || n.classList.contains('toast')) continue;
          const cs = getComputedStyle(n);
          if (cs.position !== 'fixed' || cs.display === 'none' || cs.visibility === 'hidden') continue;
          if (parseFloat(cs.opacity || '1') < 0.05) continue;
          const r = n.getBoundingClientRect();
          if (r.width > 120 && r.height > 60) return true;
        }
        /* 启动时就存在、靠 .open 显示的浮层（磁贴设置面板 / 右键菜单 / 各类弹窗） */
        return !!document.querySelector('#tilepop.open, #ctxmenu.open, .modal.open, .dlg-ov.open, .sheet.open, #vidwin.open');
      };
      this._dbgOverlay = overlayOpen;   /* 诊断用：直接问「现在算不算有浮层」 */
      const syncOverlay = () => {
        const on = overlayOpen();
        if (on === this._force) return;
        this._force = on;
        if (on) { this._over = true; api.hit(true); }
        else { this._over = false; api.hit(false); }
      };
      try {
        new MutationObserver(syncOverlay).observe(document.body, {
          childList: true, attributes: true, attributeFilter: ['class', 'style']
        });
      } catch (e) { /* 忽略 */ }
      /* 光靠 MutationObserver 在这类「不聚焦的桌面窗口」里不一定及时，
         再加一个轻量轮询兜底：500ms 一次，只读几个元素的 computedStyle。 */
      setInterval(syncOverlay, 500);
      setTimeout(syncOverlay, 600);

      /* 拖拽 / 缩放磁贴期间强制接管 */
      document.addEventListener('pointerdown', e => {
        if (e.target.closest('.tile')) { this._locked = true; set(true); }
      }, true);
      const release = () => {
        if (!this._locked) return;
        this._locked = false;
        set(this._over);
      };
      window.addEventListener('pointerup', release, true);
      window.addEventListener('pointercancel', release, true);

      /* 磁贴上右键会弹我们自己的菜单，这时也要接管 */
      document.addEventListener('contextmenu', e => {
        if (e.target.closest('.tile')) { this._locked = true; set(true); }
        else if (this._locked && !e.target.closest('.ctxmenu')) this._locked = false;
      }, true);
    },

    /* ---------------- 桌面层 → 控制面板 ---------------- */
    /** 磁贴层为空时给一个小入口，从资料库挑磁贴放到桌面 */
    updateEmptyHint() {
      const old = document.querySelector('.surf-empty-hint');
      const hasDesk = (global.Store && (Store.state.tiles || []).some(t => t.desk === true));
      if (hasDesk) { if (old) old.remove(); return; }
      if (old) return;
      const chip = document.createElement('button');
      chip.className = 'surf-empty-hint';
      chip.textContent = I18N.t('磁贴层是空的 · 从资料库挑几个放到桌面');
      chip.addEventListener('click', () => {
        if (api) api.openPanel('library');
      });
      document.body.appendChild(chip);
    },

    bindPanels() {
      if (!api) return;
      const call = name => { api.openPanel(name); };
      /* 磁贴点击打开独立功能窗格（文件管理器 / 解压缩 / 工具箱 / 垃圾箱），
         不拉起整个控制面板窗口；需要完整面板的（设置 / 市场 / 资料库）才叫主窗口 */
      const pop = (type, extra) => {
        const B = global.InfiniteDeskBridge;
        if (B && B.popup) { B.popup.open(Object.assign({ type }, extra || {})); return true; }
        return false;
      };

      const wrap = (obj, fn, name) => {
        if (!obj || typeof obj[fn] !== 'function') return;
        obj[fn] = () => call(name);
      };
      wrap(global.Panels, 'openSettings', 'settings');
      wrap(global.Panels, 'openMarket', 'market');
      wrap(global.Panels, 'openSearch', 'search');
      wrap(global.Library, 'open', 'library');
      wrap(global.Workspace, 'open', 'workspace');
      wrap(global.TileImport, 'open', 'import');
      wrap(global.Launcher, 'open', 'search');
      wrap(global.Launcher, 'toggle', 'search');
      /* 视频播放器：桌面层里没有 <video> 元素，打开 = 叫出独立播放窗格 */
      wrap(global.VideoPlayer, 'open', 'video');

      /* 功能型入口：独立窗格 */
      if (global.FileMgr && typeof FileMgr.open === 'function') {
        FileMgr.open = target => pop('fm', { path: (!target || target === 'root') ? '' : String(target) });
      }
      if (global.Panels) {
        if (typeof Panels.openPC === 'function') Panels.openPC = () => pop('fm', {});
        if (typeof Panels.openFolderWindow === 'function') Panels.openFolderWindow = () => pop('fm', {});
        if (typeof Panels.openTrashWindow === 'function') Panels.openTrashWindow = () => pop('trash', {});
      }
      if (global.Archiver && typeof Archiver.open === 'function') {
        Archiver.open = src => pop('archive', { path: src ? String(src) : '' });
      }
      if (global.Toolbox && typeof Toolbox.open === 'function') {
        Toolbox.open = tool => pop('tools', { tool: tool || 'b64' });
      }

      /* 直接写在 HTML 上的 data-open（磁贴内联按钮）也走同一条路 */
      document.addEventListener('click', e => {
        const o = e.target.closest('[data-open]');
        if (!o) return;
        const k = o.dataset.open;
        const popMap = { files: 'fm', pc: 'fm', projects: 'fm', tools: 'tools', trash: 'trash', archive: 'archive', video: 'video' };
        if (popMap[k]) {
          e.preventDefault();
          e.stopPropagation();
          pop(popMap[k], {});
          return;
        }
        const map = {
          settings: 'settings', market: 'market', search: 'search',
          library: 'library', import: 'import', workspace: 'workspace', launcher: 'search'
        };
        if (!map[k]) return;
        e.preventDefault();
        e.stopPropagation();
        call(map[k]);
      }, true);
    },

    /* ---------------- 跨窗口数据同步 ----------------
       两个窗口（控制面板 / 桌面层）共用同一个 localStorage，
       一边改了磁贴，另一边收 storage 事件后重新读一遍。 */
    bindSync() {
      /* v1.0.24：只有磁贴 / 布局 / 主题相关字段变了才重建 DOM。
         播放器的播放进度每 2 秒写一次 state，以前会让整个桌面层把磁贴
         全量重挂一遍，看上去像「疯狂刷新」，还会打断正在进行的拖放。 */
      const tileSig = () => {
        const s = Store.state || {};
        try {
          return JSON.stringify([s.tiles, s.folders, s.settings && s.settings.mode,
            s.settings && s.settings.preset, s.settings && s.settings.accent,
            s.settings && s.settings.fxLevel, s.settings && s.settings.fxEnter,
            s.settings && s.settings.tileStyle, s.settings && s.settings.tileShadow,
            s.settings && s.settings.tileBorder, s.settings && s.settings.tilePad,
            s.settings && s.settings.tileBlur, s.settings && s.settings.alpha,
            s.settings && s.settings.radius, s.settings && s.settings.wallpaper]);
        } catch (e) { return ''; }
      };
      let last = tileSig();
      window.addEventListener('storage', e => {
        if (e.key !== KEY) return;
        clearTimeout(this._syncT);
        this._syncT = setTimeout(() => {
          try {
            Store.load();
            const sig = tileSig();
            if (sig === last) return;
            last = sig;
            if (global.Panels && Panels.applyAll) Panels.applyAll();
            if (global.Panels && Panels.applyWall) Panels.applyWall();
            Tiles.mountAll();
            this.updateEmptyHint();
            if (global.I18N) I18N.apply(document.body);
          } catch (err) { /* 解析失败时保持原样 */ }
        }, 90);
      });
    },

    /* ---------------- 控制面板里的开关 ---------------- */
    /** 磁贴层自动开关：桌面上有磁贴（desk:true）就开；没有就不开。
        视频壁纸有独立的壁纸窗口，不经过磁贴层。
        磁贴增删 / 拖拽上桌面 / 磁贴菜单切换 / 壁纸设置变化后调用一次。 */
    syncAuto() {
      if (!this.supported || this.active) return;
      const has = (global.Store.state.tiles || []).some(t => t.desk === true);
      try { api.auto(has); } catch (e) { /* 忽略 */ }
    },

    async set(on) {
      if (!api) { toast(I18N.t('把磁贴放到桌面需要桌面版'), 'warn'); return false; }
      const s = await api.set(on);
      this.state = s;
      return !!(s && s.on);
    },

    async reopen() {
      if (!api) return;
      const r = await api.pin(true);
      if (r && r.ok) {
        this.state = Object.assign({}, this.state, { pinned: true });
        toast(I18N.t('磁贴已挂回桌面'));
      } else {
        toast(I18N.t('没能挂到桌面') + ' · ' + ((r && r.error) || ''), 'warn');
      }
      return r;
    },

    async diagnose() {
      if (!api) { toast(I18N.t('诊断需要桌面版'), 'warn'); return null; }
      const r = await api.diag();
      if (!r || !r.ok) { toast(I18N.t('诊断失败') + ' · ' + ((r && r.error) || ''), 'warn'); return r; }
      const info = r.info || {};
      const host = (r.hosts && r.hosts.progman) ? r.hosts.progman : {};
      if (info.parent && info.child) {
        toast(I18N.t('磁贴已经挂在桌面上') + ' · ' + (info.parentCls || 'Progman'));
      } else if (info.alive) {
        toast(I18N.t('窗口在，但还没挂进桌面层') + ' · 点「挂回桌面」重试', 'warn');
      } else {
        toast(I18N.t('没找到桌面磁贴窗口') + ' · ' + (host.hwnd || ''), 'warn');
      }
      return r;
    }
  };

  global.Surface = Surface;
})(window);
