/* ============================================================
   widget.js — 小组件宿主窗口（?widget=1）
   ------------------------------------------------------------
   磁贴的第二种归属。除了「放到 Windows 桌面」（?surface=1），
   还可以「加入小组件」：挂到任务栏最左侧那个小组件按钮的正上方。
     · 只渲染 t.widget === true 的磁贴，流式排布在一块玻璃面板里
     · 面板的弹出 / 收起由主进程按光标位置管（压到小组件按钮就出现）
     · 数据和另外两个窗口共用同一份 localStorage，改一边另外两边跟上
   ============================================================ */
(function (global) {
  'use strict';

  const { $ } = UI;
  const B = global.InfiniteDeskBridge;
  const api = B && B.widget ? B.widget : null;
  const KEY = 'infinitedesk.state.v1';

  const Widget = {
    state: null,
    _over: false,
    _syncT: 0,

    /** 当前窗口是不是小组件宿主（?widget=1） */
    get active() { return /(?:^|[?&])widget=1/.test(location.search); },
    /** 有没有小组件能力（只有桌面版有） */
    get supported() { return !!api; },

    /* ---------------- 宿主窗口进入 ---------------- */
    enter() {
      document.documentElement.classList.add('widget-mode');
      document.body.classList.add('widget-mode');

      /* #desktop 在 index.html 里写死了 hidden：控制面板不需要画布，
         但磁贴正是挂在这个容器里的 —— 不去掉 hidden 面板就是空的。 */
      const desk = $('#desktop');
      if (desk) { desk.removeAttribute('hidden'); desk.style.display = ''; }
      const tiles = $('#tiles');
      if (tiles) tiles.style.display = '';

      /* v1.0.15：给面板加一条系统风格顶栏（标题 + 管理入口），
         让它看起来就是「任务栏小组件面板」该有的样子。 */
      this.buildHeader();

      /* 外壳全部拿掉，只留磁贴面板 */
      ['.menubar', '#dock', '#deskIcons', '#wsHint', '#deskHint', '#guides', '.wallpaper']
        .forEach(sel => { const el = $(sel); if (el) el.style.display = 'none'; });

      this.bindHover();
      this.bindSync();
      this.bindPanels();
      this.updateEmptyHint();
      this.bindSize();

      if (api) {
        api.state().then(s => this.applyState(s)).catch(() => {});
        api.onState(s => this.applyState(s));
      }
      /* 宿主窗口没有标题栏，Esc 收起浮层 */
      document.addEventListener('keydown', e => {
        if (e.key !== 'Escape') return;
        const open = $('#tilepop.open') || $('#ctxmenu.open');
        if (open) open.classList.remove('open');
      });
    },

    /** 系统风格顶栏：标题「小组件」+ 管理入口（打开磁贴设置）。
        插在 #desktop 里、#tiles 之前；点「管理」把控制面板叫出来。 */
    buildHeader() {
      if (document.querySelector('.widget-topbar')) return;
      const desk = $('#desktop');
      const tiles = $('#tiles');
      if (!desk || !tiles) return;
      const bar = document.createElement('div');
      bar.className = 'widget-topbar';
      bar.innerHTML = `<div class="wt-title"><svg class="ic"><use href="#i-grid"/></svg>${I18N ? I18N.t('小组件') : '小组件'}</div>
        <div class="wt-acts">
          <button class="wt-manage" title="${I18N ? I18N.t('管理小组件') : '管理小组件'}">
            <svg class="ic"><use href="#i-note"/></svg>${I18N ? I18N.t('管理') : '管理'}
          </button>
          <button class="wt-close" title="${I18N ? I18N.t('收起') : '收起'}"><svg class="ic"><use href="#i-close"/></svg></button>
        </div>`;
      desk.insertBefore(bar, tiles);
      bar.querySelector('.wt-manage')?.addEventListener('click', e => {
        e.stopPropagation();
        /* 叫出主控制面板的设置页，让用户给磁贴勾选「加入小组件」 */
        if (api && api.openPanel) api.openPanel('settings');
        else if (B && B.openPanel) B.openPanel('settings');
        else document.dispatchEvent(new CustomEvent('widget:manage'));
      });
      bar.querySelector('.wt-close')?.addEventListener('click', e => {
        e.stopPropagation();
        try { if (api) api.over(false); } catch (err) { /* 忽略 */ }
        document.body.classList.remove('widget-visible');
      });
    },

    applyState(s) {
      this.state = s || null;
      document.body.classList.toggle('widget-visible', !!(s && s.visible));
    },

    /* ---------------- 浮层开着就别收起 ----------------
       主进程自己会判断光标在不在面板矩形里，这里只补一种情况：
       面板里弹出了设置 / 菜单 / 对话框（它们可能压在面板边缘甚至越界），
       这时候收起面板等于把正在点的浮层一起吞掉。 */
    bindHover() {
      if (!api) return;
      const overlayOpen = () => !!document.querySelector(
        '#tilepop.open, #ctxmenu.open, .modal.open, .dlg-ov.open, .sheet.open, .apppick-ov');
      const sync = () => {
        const v = overlayOpen();
        if (v === this._over) return;
        this._over = v;
        api.over(v);
      };
      try {
        new MutationObserver(sync).observe(document.body, {
          childList: true, subtree: true, attributes: true, attributeFilter: ['class']
        });
      } catch (e) { /* 忽略 */ }
      setInterval(sync, 500);
      setTimeout(sync, 600);
    },

    /* ---------------- 面板里点「设置 / 市场 / 文件管理器」 ----------------
       和桌面层走同一套路由：功能型入口开独立窗格，完整面板才叫主窗口。 */
    bindPanels() {
      if (global.Surface && typeof Surface.bindPanels === 'function') Surface.bindPanels();
    },

    /* ---------------- 跨窗口数据同步 ---------------- */
    bindSync() {
      window.addEventListener('storage', e => {
        if (e.key !== KEY) return;
        clearTimeout(this._syncT);
        this._syncT = setTimeout(() => {
          try {
            Store.load();
            if (global.Panels && Panels.applyAll) Panels.applyAll();
            Tiles.mountAll();
            this.updateEmptyHint();
            if (global.I18N) I18N.apply(document.body);
          } catch (err) { /* 解析失败时保持原样 */ }
        }, 90);
      });
    },

    /* ---------------- 面板高度跟着内容走 ----------------
       主进程按光标弹出面板时用的是默认高度；这里把真实内容高度报上去，
       面板就会收缩到刚好包住磁贴，不留一大片空白。 */
    bindSize() {
      if (!api || !api.size) return;
      const measure = () => {
        /* 量网格本身而不是面板：面板是 position:fixed; inset:8px，
           scrollHeight 永远等于窗口高度，量不出真实内容。
           空面板时网格高度是 0，要把提示条也算进去。 */
        const g = $('#tiles');
        const hint = document.querySelector('.widget-empty-hint');
        const bar = document.querySelector('.widget-topbar');
        const h = (bar ? bar.offsetHeight + 12 : 0) + (g ? g.offsetHeight : 0) + (hint ? hint.offsetHeight + 10 : 0);
        if (h > 0) { try { api.size(h); } catch (e) { /* 忽略 */ } }
      };
      this._measure = measure;
      try {
        new MutationObserver(() => { clearTimeout(this._sizeT); this._sizeT = setTimeout(measure, 60); })
          .observe(document.body, { childList: true, subtree: true, attributes: true });
      } catch (e) { /* 忽略 */ }
      window.addEventListener('resize', () => { clearTimeout(this._sizeT); this._sizeT = setTimeout(measure, 60); });
      setTimeout(measure, 400);
      setInterval(measure, 2000);
    },

    /** 面板里一个磁贴都没有时给一句提示 */
    updateEmptyHint() {
      const old = document.querySelector('.widget-empty-hint');
      const has = (global.Store && (Store.state.tiles || []).some(t => t.widget === true));
      if (has) { if (old) old.remove(); return; }
      if (old) return;
      const chip = document.createElement('div');
      chip.className = 'widget-empty-hint';
      chip.innerHTML = '<b>小组件还是空的</b><small>在任意磁贴右上角的小点里选「加入小组件」，它就会出现在这里。<br>鼠标压到任务栏最左侧的小组件按钮即可唤出，点「管理」可随时增减磁贴。</small>';
      document.body.appendChild(chip);
    },

    /* ---------------- 有小组件磁贴才开宿主窗口 ----------------
       控制面板和宿主窗口自己都要能调：把最后一颗磁贴移出小组件时，
       宿主窗口要把自己拆掉（不然会留一个永远空着的面板）。 */
    syncAuto() {
      if (!this.supported) return;
      const has = (global.Store.state.tiles || []).some(t => t.widget === true);
      try { api.auto(has); } catch (e) { /* 忽略 */ }
      if (typeof this.repaint === 'function') { try { this.repaint(); } catch (e) { /* 忽略 */ } }
    }
  };

  global.Widget = Widget;
})(window);
