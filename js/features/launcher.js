/* ============================================================
   launcher.js — 开始菜单（Ctrl+Space / Dock 左端 / 深链 ?launcher=1）
   ------------------------------------------------------------
   三种皮肤：glass 浮岛 / classic 经典 / min 极简，跟随设置里的
   shell.lnSkin，auto 时随桌面预设。菜单只做「入口」，不接管系统组件。
   ============================================================ */
(function (global) {
  'use strict';

  const { $, $$, toast, fmtSize } = UI;
  const en = () => I18N.lang() === 'en-US';
  const T = zh => I18N.t(zh);

  const APPS = [
    { n: '文件管理器', icon: '#i-folder', bg: 'linear-gradient(150deg,#FFD36E,#F0A32C)', act: () => FileMgr.open('root') },
    { n: '磁贴市场', icon: '#i-sparkle', bg: 'linear-gradient(150deg,#A78BFA,#6D28D9)', act: () => Panels.openMarket() },
    { n: '垃圾箱', icon: '#i-trash', bg: 'linear-gradient(150deg,#A5B4FC,#4F46E5)', act: () => Panels.openTrashWindow() },
    { n: '解压缩', icon: '#i-archive', bg: 'linear-gradient(150deg,#C4A6FF,#7C3AED)', act: () => Panels.focusTile('archive') },
    { n: '极速搜索', icon: '#i-search', bg: 'linear-gradient(150deg,#67C8FF,#2E7DE8)', act: () => Panels.openSearch() },
    { n: '设置', icon: '#i-gear', bg: 'linear-gradient(150deg,#A8B0C8,#6C7690)', act: () => Panels.openSettings('look') },
    { n: '音乐', icon: '#i-music', bg: 'linear-gradient(150deg,#FF8FB4,#E0457B)', act: () => { Player.toggle(); Tiles.refreshTile('music'); } },
    { n: '日历', icon: '#i-cal', bg: 'linear-gradient(150deg,#FDA4AF,#E11D48)', act: () => Panels.focusTile('calendar') },
    { n: '快捷开关', icon: '#i-bolt', bg: 'linear-gradient(150deg,#7DD3FC,#2563EB)', act: () => Panels.focusTile('quick') },
    { n: '实用工具箱', icon: '#i-tool', bg: 'linear-gradient(150deg,#5EEAD4,#0D9488)', act: () => Toolbox.open('b64') },
    { n: '工作台', icon: '#i-layout', bg: 'linear-gradient(150deg,#C4B5FD,#7C3AED)', act: () => Workspace.open() },
    { n: '全屏沉浸', icon: '#i-monitor', bg: 'linear-gradient(150deg,#6EE7D0,#12A594)', act: () => toggleImmersive() }
  ];

  const POWER_LABEL = {
    lock: '锁屏', sleep: '睡眠', signout: '注销', restart: '重启', shutdown: '关机'
  };

  let hits = [], sel = 0;

  const Launcher = {
    allMode: false,

    /* 皮肤：设置里显式选了就用选的；auto 时跟随桌面风格预设。
       v1.0.21：以前 classic / min 皮肤会把整个侧栏（最近使用 + 四个快捷入口
       按钮）display:none，用户以为功能没了。现在侧栏改成主区下方的紧凑横条，
       三种皮肤的功能入口一个不少，这里只管配色与布局。 */
    skin() {
      const sh = Store.state.settings.shell || {};
      const s = sh.lnSkin || 'auto';
      if (s !== 'auto') return s;
      const p = Store.state.settings.preset;
      return p === 'neon' ? 'glass' : p === 'min' ? 'min' : p === 'win' ? 'classic' : 'glass';
    },

    open() {
      const el = $('#launcher');
      el.dataset.skin = this.skin();
      el.classList.add('open');
      const inp = $('#lnInput');
      inp.value = '';
      hits = []; sel = 0;
      this.allMode = false;
      this.renderPinned();
      this.renderAllApps();
      this.renderRecent();
      this.showBrowse(true);
      const mode = (Store.state.settings.mode || 'desktop') === 'inapp';
      const m = $('#lnMode');
      if (m) m.textContent = mode ? T('经典模式') : T('磁贴模式');
      setTimeout(() => inp.focus(), 60);
    },

    close() {
      $('#launcher').classList.remove('open');
      this.hidePower();
    },

    toggle() { $('#launcher').classList.contains('open') ? this.close() : this.open(); },

    /* ---------------- 渲染 ---------------- */
    renderPinned() {
      $('#lnGrid').innerHTML = APPS.map((a, i) => `
        <button class="ln-app" data-app="${i}">
          <span class="ln-app-ic" style="background:${a.bg}"><svg class="ic"><use href="${a.icon}"/></svg></span>
          <span>${T(a.n)}</span>
        </button>`).join('');
    },

    allList() {
      /* 内置磁贴里，APPS 已经覆盖的类型不再重复列出 */
      const covered = new Set(['calendar', 'music', 'quick', 'toolbox', 'trash', 'archive']);
      const extra = (global.TILE_LIB || []).filter(x => !covered.has(x.type)).map(x => ({
        n: x.n, icon: (Tiles.DEFS[x.type] || {}).icon || '#i-grid',
        bg: 'linear-gradient(150deg,#CBD5E1,#64748B)',
        act: () => { Panels.focusTile(Store.state.tiles.find(t => t.type === x.type)?.id || ''); Library.open(); }
      }));
      const custom = (Store.state.customTiles || []).map(c => ({
        n: c.name, icon: '#i-sparkle', bg: c.color || '#6C5CE7',
        act: () => { Panels.openMarket(); }
      }));
      return [...APPS, ...extra, ...custom];
    },

    renderAllApps() {
      const list = this.allList();
      $('#lnAllApps').innerHTML = list.map((a, i) => `
        <button class="ln-allapp" data-all="${i}">
          <span class="ln-app-ic" style="background:${a.bg}"><svg class="ic"><use href="${a.icon}"/></svg></span>
          <span>${T(a.n)}</span>
        </button>`).join('');
    },

    renderRecent() {
      const items = [];
      Object.keys(Store.state.folders).forEach(fid => {
        (Store.state.folders[fid] || []).slice(0, 3).forEach(it => items.push({ ...it, fid }));
      });
      (Store.state.trash || []).slice(0, 2).forEach(it => items.push({ ...it, trash: true }));
      const list = items.slice(0, 4);
      $('#lnRecent').innerHTML = list.length ? list.map(it => `
        <button class="ln-file" data-file="${it.id}">
          <svg class="ic"><use href="#${it.kind === 'img' ? 'i-image' : it.kind === 'zip' ? 'i-archive' : it.kind === 'audio' ? 'i-music' : 'i-file'}"/></svg>
          <span>${it.name}</span>
          <small>${fmtSize(it.size)}</small>
        </button>`).join('') : `<div class="ln-empty">${T('还没有最近文件，拖一个到磁贴上试试')}</div>`;
    },

    showBrowse(on) {
      const q = $('#lnInput').value.trim();
      const searching = !on || !!q;
      $('#lnPinnedWrap').hidden = searching || this.allMode;
      $('#lnAllApps').hidden = searching || !this.allMode;
      $('#lnSide').hidden = searching;
      $('#lnResults').hidden = !searching;
      $('#lnAllBtn').classList.toggle('on', this.allMode);
    },

    toggleAll() {
      this.allMode = !this.allMode;
      $('#lnInput').value = '';
      $('#lnResults').hidden = true;
      this.showBrowse(true);
    },

    /* ---------------- 搜索 ---------------- */
    search(q) {
      const kw = q.trim().toLowerCase();
      if (!kw) { this.showBrowse(true); return; }
      this.showBrowse(false);

      const apps = this.allList().map(a => ({ n: T(a.n), p: T('应用'), t: 'app', act: a.act }));
      hits = [...apps, ...Panels.buildIndex()]
        .filter(it => (it.n + ' ' + it.p).toLowerCase().includes(kw))
        .slice(0, 10);
      sel = 0;

      const box = $('#lnResults');
      box.innerHTML = hits.length ? hits.map((it, i) => `
        <button class="ln-res ${i === 0 ? 'sel' : ''}" data-res="${i}">
          <svg class="ic"><use href="#${it.t === 'file' ? 'i-file' : it.t === 'setting' ? 'i-gear' : it.t === 'market' ? 'i-archive' : it.t === 'app' ? 'i-apps' : 'i-sparkle'}"/></svg>
          <span class="ln-res-name">${it.n}</span>
          <small>${it.p}</small>
        </button>`).join('') : `<div class="ln-empty">${T('没有找到')}「${q}」</div>`;
    },

    move(dir) {
      const rows = $$('.ln-res');
      if (!rows.length) return;
      sel = (sel + dir + rows.length) % rows.length;
      rows.forEach((r, i) => r.classList.toggle('sel', i === sel));
      rows[sel].scrollIntoView({ block: 'nearest' });
    },

    runHit(i) {
      const it = hits[i];
      if (!it) return;
      this.close();
      it.act && it.act();
    },

    /* ---------------- 电源 ---------------- */
    togglePower() {
      const box = $('#lnPower');
      if (!box.hidden) return this.hidePower();
      box.hidden = false;
      const btn = $('#lnPowerBtn').getBoundingClientRect();
      const r = box.getBoundingClientRect();
      let left = btn.right - r.width;
      left = Math.max(12, Math.min(left, innerWidth - r.width - 12));
      let top = btn.top - r.height - 8;
      if (top < 12) top = btn.bottom + 8;
      box.style.left = left + 'px';
      box.style.top = top + 'px';
    },

    hidePower() { const b = $('#lnPower'); if (b) b.hidden = true; },

    async power(action) {
      this.hidePower();
      if (!global.Native || !Native.available) {
        toast(en() ? 'Power actions need the desktop app' : '电源操作需要桌面版', 'warn');
        return;
      }
      if (action === 'shutdown' || action === 'restart' || action === 'signout') {
        const ok = await UI.confirm({
          title: T(POWER_LABEL[action]),
          message: (en() ? 'Run ' : '确定执行「') + T(POWER_LABEL[action]) + (en() ? '?' : '」吗？'),
          danger: true
        });
        if (!ok) return;
      }
      const r = await Native.power(action);
      if (r && r.ok) this.close();
      else toast(en() ? 'The system refused the request' : '系统没有执行该操作', 'warn');
    },

    bind() {
      const el = $('#launcher');
      el.addEventListener('click', e => {
        if (e.target === el) return this.close();
        const p = e.target.closest('[data-ln-power]');
        if (p) {
          if (p.dataset.lnPower === 'menu') this.togglePower();
          else this.power(p.dataset.lnPower);
          return;
        }
        if (!e.target.closest('.ln-power')) this.hidePower();
        if (e.target.closest('[data-open]')) this.close();
      });

      $('#lnInput').addEventListener('input', e => this.search(e.target.value));
      $('#lnInput').addEventListener('keydown', e => {
        if (e.key === 'ArrowDown') { e.preventDefault(); this.move(1); }
        if (e.key === 'ArrowUp') { e.preventDefault(); this.move(-1); }
        if (e.key === 'Enter') {
          if (hits.length) this.runHit(sel);
          else if (APPS[0]) { this.close(); APPS[0].act(); }
        }
      });

      $('#lnAllBtn').addEventListener('click', () => this.toggleAll());

      $('#lnGrid').addEventListener('click', e => {
        const b = e.target.closest('[data-app]');
        if (!b) return;
        this.close();
        APPS[+b.dataset.app].act();
      });

      $('#lnAllApps').addEventListener('click', e => {
        const b = e.target.closest('[data-all]');
        if (!b) return;
        const list = this.allList();
        this.close();
        list[+b.dataset.all] && list[+b.dataset.all].act();
      });

      $('#lnResults').addEventListener('click', e => {
        const b = e.target.closest('[data-res]');
        if (b) this.runHit(+b.dataset.res);
      });

      $('#lnRecent').addEventListener('click', e => {
        const b = e.target.closest('[data-file]');
        if (!b) return;
        this.close();
        const it = (Store.state.trash || []).find(x => x.id === b.dataset.file);
        if (it) return Panels.openTrashWindow();
        Panels.openFolderWindow('folder');
      });

      document.addEventListener('keydown', e => {
        if (e.key === 'Escape' && el.classList.contains('open')) {
          if (!$('#lnPower').hidden) return this.hidePower();
          return this.close();
        }
        /* 只有显式打开「自绘开始菜单」时才接管快捷键，默认不抢 Win 键 */
        const sh = Store.state.settings.shell || {};
        if (sh.lnMenu !== true) return;
        const isWin = e.key === 'Meta' || e.key === 'OS' || e.code === 'OSLeft' || e.code === 'OSRight';
        if (isWin && !e.ctrlKey && !e.altKey) {
          e.preventDefault();
          this.toggle();
        }
      });
    }
  };

  global.Launcher = Launcher;
})(window);
