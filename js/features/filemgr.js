/* ============================================================
   filemgr.js — 文件管理器
   ------------------------------------------------------------
   桌面版直接读真实磁盘（主进程 fs:* 通道），浏览器里退回
   演示用的虚拟索引。左边是快速访问与磁盘，右边是可收起的预览。
   ============================================================ */
(function (global) {
  'use strict';

  const { $, $$, fmtSize, kindOf, toast } = UI;
  const B = global.InfiniteDeskBridge;
  const FS = (B && B.fs) || null;

  const ICON = {
    folder: '#i-folder', file: '#i-file', image: '#i-image', video: '#i-video',
    music: '#i-music', zip: '#i-archive', doc: '#i-note', pdf: '#i-note',
    sheet: '#i-grid', slide: '#i-monitor', code: '#i-code', exe: '#i-apps', note: '#i-note'
  };

  const esc = s => String(s == null ? '' : s)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;');

  /* 细分文件类型：图标、配色、缩略图都按这个走 */
  const EXT_MAP = [
    [/\.(png|jpe?g|gif|webp|bmp|svg|ico|tif|tiff|heic)$/i, 'image'],
    [/\.(mp4|mkv|avi|mov|wmv|flv|webm|m4v|ts|rmvb)$/i, 'video'],
    [/\.(mp3|flac|wav|aac|ogg|m4a|wma|ape|opus)$/i, 'music'],
    [/\.(zip|7z|rar|tar|gz|tgz|bz2|cab|iso)$/i, 'zip'],
    [/\.pdf$/i, 'pdf'],
    [/\.(docx?|rtf|odt|pages|wps)$/i, 'doc'],
    [/\.(xlsx?|csv|ods|et)$/i, 'sheet'],
    [/\.(pptx?|odp|dps)$/i, 'slide'],
    [/\.(js|mjs|cjs|ts|tsx|jsx|py|java|c|cpp|h|hpp|cs|go|rs|swift|kt|php|rb|sh|bat|cmd|ps1|lua|sql|json|xml|yml|yaml|toml|ini|html?|css|scss|vue)$/i, 'code'],
    [/\.(exe|msi|bat|cmd|appx|msix|lnk|apk|dmg|deb|rpm)$/i, 'exe'],
    [/\.(txt|md|markdown|log|conf|cfg)$/i, 'note']
  ];

  const kindOfName = name => {
    const n = String(name || '');
    for (const [re, k] of EXT_MAP) if (re.test(n)) return k;
    return 'file';
  };

  const dateStr = ms => ms
    ? new Date(ms).toLocaleString(I18N.lang() === 'en-US' ? 'en-US' : 'zh-CN', {
      year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit'
    })
    : '—';

  const FileMgr = {
    mode: 'real',
    cwd: '',
    parent: null,
    items: [],
    hits: null,
    hist: [],
    hi: -1,
    q: '',
    sel: '',
    pv: null,
    pvBusy: false,
    showPv: true,
    busy: false,
    side: { shortcuts: [], drives: [] },
    _searchT: null,
    _pvT: null,

    get real() { return !!FS; },

    /* ---------------- 打开 / 关闭 ---------------- */
    async open(target = 'root') {
      $('#fmwin').classList.add('open');
      /* 预热系统右键菜单宿主：首次 Add-Type 编译约 1s，提前跑掉，用户真正右键时立即弹出 */
      try {
        if (B && B.system && typeof B.system.ctxMenu === 'function') {
          const w = B.system.ctxMenu({ warm: true });
          if (w && typeof w.catch === 'function') w.catch(() => {});
        }
      } catch (e) { /* 忽略 */ }
      if (!FS) return this.vopen(target);
      if (typeof target === 'string' && target.startsWith('tile:')) return this.vopen(target);

      await this.initSide();
      const start = (typeof target === 'string' && /^[a-zA-Z]:[\\/]/.test(target))
        ? target
        : (Store.state.settings.fmLast || (this.side.shortcuts[0] && this.side.shortcuts[0].path) || '');
      this.hist = [];
      this.hi = -1;
      await this.go(start, { push: true });
    },

    close() { $('#fmwin').classList.remove('open'); },

    async initSide() {
      /* v1.0.11 — 原来只在第一次拉磁盘（`if (this.side.drives.length) return;`），
         插 U 盘 / 插光盘之后侧边栏一直不变。改成 30 秒内复用、超时重取。 */
      const now = Date.now();
      if (this.side.drives.length && (now - (this.side.at || 0)) < 30000) return;
      try {
        const [h, d] = await Promise.all([FS.home(), FS.drives()]);
        if (h && h.ok) this.side.shortcuts = h.shortcuts || [];
        if (d && d.ok) this.side.drives = d.drives || [];
        this.side.at = now;
      } catch (e) { /* 忽略 */ }
      /* 记住上次用的 FTP 服务器 */
      this.side.ftp = Store.state.settings.fmFtp || 'ftp://';
    },

    /* ---------------- 导航 ---------------- */
    async go(dir, { push = true } = {}) {
      if (!FS) return;
      if (/^ftp:\/\//i.test(String(dir))) return this.ftpOpen(dir, { push });
      this.mode = 'real';
      if (!dir) { toast(I18N.t('没有可打开的目录'), 'warn'); return; }
      this.busy = true;
      this.hits = null;
      this.render();
      const r = await FS.list(dir);
      this.busy = false;
      if (!r.ok) {
        toast((r.error === 'EPERM' || r.error === 'EACCES')
          ? I18N.t('这个位置需要管理员权限')
          : I18N.t('打不开这个位置') + ' · ' + (r.error || ''), 'warn');
        this.render();
        return;
      }
      this.cwd = r.dir;
      this.parent = r.parent;
      this.items = r.items || [];
      this.q = '';
      const s = $('#fmSearch'); if (s) s.value = '';
      this.sel = '';
      this.pv = null;
      if (push) {
        this.hist = this.hist.slice(0, this.hi + 1);
        this.hist.push(r.dir);
        this.hi = this.hist.length - 1;
      }
      Store.state.settings.fmLast = r.dir;
      Store.save();
      this.render();
    },

    refresh() {
      if (this.mode === 'ftp') return this.ftpOpen(this.cwd, { push: false });
      if (this.real) this.go(this.cwd, { push: false }); else this.vrender();
    },
    up() {
      if (this.mode === 'ftp') {
        const p = this.ftpParent(this.cwd);
        if (p) return this.ftpOpen(p === 'ftp://' + this.ftpHost(this.cwd).host + '/' ? p : p);
        return;
      }
      if (this.real) { if (this.parent) this.go(this.parent); return; }
      if (this.vcwd === 'root') return;
      const n = (Store.state.vfs || []).find(x => x.id === this.vcwd);
      this.vopen(n && n.parent ? n.parent : 'root');
    },
    back() {
      if (!this.real && this.mode !== 'ftp') {
        if (!this.vhist || this.vhi <= 0) return;
        this.vhi--;
        this.vcwd = this.vhist[this.vhi];
        this.q = ''; this.sel = ''; this.pv = null;
        this.vrender();
        return;
      }
      if (this.hi <= 0) return;
      this.hi--;
      const tgt = this.hist[this.hi];
      if (/^ftp:\/\//i.test(tgt)) return this.ftpOpen(tgt, { push: false });
      this.mode = 'real';
      this.go(tgt, { push: false });
    },
    fwd() {
      if (!this.real && this.mode !== 'ftp') {
        if (!this.vhist || this.vhi >= this.vhist.length - 1) return;
        this.vhi++;
        this.vcwd = this.vhist[this.vhi];
        this.q = ''; this.sel = ''; this.pv = null;
        this.vrender();
        return;
      }
      if (this.hi >= this.hist.length - 1) return;
      this.hi++;
      const tgt = this.hist[this.hi];
      if (/^ftp:\/\//i.test(tgt)) return this.ftpOpen(tgt, { push: false });
      this.mode = 'real';
      this.go(tgt, { push: false });
    },

    /* ---------------- 视图 / 排序 ---------------- */
    view() { return Store.state.settings.fmView === 'grid' ? 'grid' : 'list'; },
    sort() { return Store.state.settings.fmSort || 'time'; },
    showHidden() { return !!Store.state.settings.showHidden; },
    scopeAll() { return !!Store.state.settings.searchAll; },

    setView(v) {
      Store.state.settings.fmView = v === 'grid' ? 'grid' : 'list';
      Store.save();
      this.render();
    },
    setSort(k) {
      Store.state.settings.fmSort = k;
      Store.save();
      this.render();
    },
    toggleHidden() {
      Store.state.settings.showHidden = !Store.state.settings.showHidden;
      Store.save();
      toast(Store.state.settings.showHidden ? I18N.t('已显示隐藏文件') : I18N.t('已隐藏系统文件'));
      this.render();
    },
    toggleScope() {
      Store.state.settings.searchAll = !Store.state.settings.searchAll;
      Store.save();
      if (this.q) this.runSearch(this.q, true);
      else this.render();
    },
    /** Everything 式索引：建过索引就优先走它，否则退回逐层扫描 */
    useIndex() { return !!Store.state.settings.fmIndex && this.real; },

    async indexStatus() {
      if (!this.real || !FS.indexStatus) return { exists: false, count: 0 };
      try { return await FS.indexStatus(); } catch (e) { return { exists: false, count: 0 }; }
    },

    async buildIndex(allDrives = false) {
      if (!this.real || !FS.index) return toast(I18N.t('索引需要桌面版'), 'warn');
      toast(I18N.t('正在建立文件索引，期间可以继续用其他功能…'));
      const roots = allDrives ? (this.side.drives || []).map(d => d.path) : undefined;
      const r = await FS.index({ roots, max: 40000, budget: 45000 });
      if (!r.ok) return toast(I18N.t('索引建立失败') + ' · ' + (r.error || ''), 'warn');
      Store.state.settings.fmIndex = true;
      Store.save();
      const sc = $('#fmScope');
      if (sc) sc.textContent = I18N.t('索引极速搜索');
      toast(`${I18N.t('索引完成')} · ${r.count} ${I18N.t('项')} · ${(r.ms / 1000).toFixed(1)}s`);
      if (this.q) this.runSearch(this.q, true);
      else this.render();
    },

    togglePreview() {
      this.showPv = !this.showPv;
      this.render();
    },

    sorted(list) {
      const arr = list.slice();
      const k = this.sort();
      const dir = 0;
      arr.sort((a, b) => {
        if (a.isDir !== b.isDir) return a.isDir ? -1 : 1;
        if (k === 'name') return String(a.name).localeCompare(String(b.name), 'zh-CN');
        if (k === 'size') return (b.size || 0) - (a.size || 0);
        if (k === 'type') {
          const ea = (a.name.split('.').pop() || '').toLowerCase();
          const eb = (b.name.split('.').pop() || '').toLowerCase();
          return ea.localeCompare(eb);
        }
        return (b.mtime || 0) - (a.mtime || 0) || dir;
      });
      return arr;
    },

    visible() {
      const q = this.q.trim().toLowerCase();
      let list = this.hits || this.items;
      if (!this.showHidden()) list = list.filter(x => !x.hidden);
      if (this.q && !this.hits) list = list.filter(x => x.name.toLowerCase().includes(q));
      return this.sorted(list);
    },

    /* ---------------- 搜索 ---------------- */
    onSearchInput(v) {
      this.q = v;
      clearTimeout(this._searchT);
      if (!v.trim()) { this.hits = null; this.render(); return; }
      this._searchT = setTimeout(() => this.runSearch(v), 280);
    },

    async runSearch(q, force = false) {
      const term = String(q || '').trim();
      if (!term) { this.hits = null; this.render(); return; }
      if (!this.real) { this.render(); return; }

      if (!this.scopeAll() && !force) {
        this.hits = null;
        this.render();
        return;
      }

      /* 优先走 Everything 式索引；没有索引时退回逐层扫描 */
      if (this.useIndex() && FS.query) {
        this.searching = true;
        this.render();
        const r = await FS.query({ q: term, limit: 500, sort: 'relevance' });
        this.searching = false;
        if (r && r.ok) {
          this.hits = r.items || [];
          this.searchInfo = { ms: r.ms, truncated: r.truncated, root: 'index', total: r.total, indexed: r.indexed };
          this.render();
          return;
        }
        if (r && r.error === 'no-index') {
          toast(I18N.t('还没有索引，点工具栏「索引」建一个'), 'warn');
          this.searching = false;
          return this.runSearch(term, force);
        }
      }

      const root = this.scopeAll() ? (this.cwd.slice(0, 3) || this.cwd) : this.cwd;
      this.searching = true;
      this.render();
      const r = await FS.search({ path: root, q: term, depth: this.scopeAll() ? 5 : 8, limit: 400 });
      this.searching = false;
      if (!r.ok) { this.hits = []; this.searchInfo = { err: r.error }; this.render(); return; }
      this.hits = r.items || [];
      this.searchInfo = { ms: r.ms, truncated: r.truncated, root };
      this.render();
      if (this.hits.length === 1) this.select(this.hits[0].path);
    },

    /* ---------------- 渲染 ---------------- */
    render() {
      this.renderSide();
      this.renderCrumbs();
      this.renderBody();
      this.renderPrev();
      this.renderFoot();
    },

    renderSide() {
      const box = $('#fmSide');
      if (!box) return;
      const cur = this.cwd;

      if (!this.real) {
        box.innerHTML = `<div class="fm-side-t">${I18N.t('快速访问')}</div>
          <button class="fm-side-item on"><svg class="ic"><use href="#i-drive"/></svg><span>${I18N.t('此电脑')}</span></button>
          <div class="fm-side-t">${I18N.t('提示')}</div>
          <p class="pv-empty">${I18N.t('桌面版可以浏览真实磁盘')}</p>`;
        return;
      }

      const item = (label, p, icon, sub) => `<button class="fm-side-item ${p === cur ? 'on' : ''}" data-go="${esc(p)}" title="${esc(label)}">
        <svg class="ic"><use href="${icon}"/></svg><span>${esc(label)}</span>${sub ? `<small>${esc(sub)}</small>` : ''}</button>`;

      const quick = this.side.shortcuts
        .map(s => item(I18N.t(s.name), s.path, s.name === '下载' ? '#i-export' : s.name === '图片' ? '#i-image' : s.name === '文档' ? '#i-note' : s.name === '音乐' ? '#i-music' : s.name === '视频' ? '#i-video' : '#i-folder'))
        .join('');

      /* v1.0.11 — 每个盘符单独一条，并带上卷标 / 容量；光驱也单独一条 */
      const fmtGB = n => {
        const gb = n / 1073741824;
        return gb >= 100 ? Math.round(gb) + ' GB' : gb >= 10 ? gb.toFixed(0) + ' GB' : gb.toFixed(1) + ' GB';
      };
      const drives = this.side.drives
        .map(d => {
          const isCd = d.type === 5;
          const sub = isCd
            ? (I18N.lang() === 'en-US' ? 'optical' : '光驱')
            : (d.label || (d.total ? fmtGB(d.free) + ' 可用' : ''));
          return item(d.name, d.path, '#i-drive', sub);
        })
        .join('');

      /* 已保存的网络位置：Windows 的「网络驱动器」在别处加，这里是应用内快捷方式 */
      const nets = (Store.state.settings.fmNet || []).map(n => `
        <div class="fm-side-net">
          <button class="fm-side-item ${n.path === cur ? 'on' : ''}" data-go="${esc(n.path)}" title="${esc(n.path)}">
            <svg class="ic"><use href="#i-network"/></svg><span>${esc(n.name || n.path)}</span></button>
          <button class="fm-net-del" data-netdel="${esc(n.path)}" title="${I18N.t('移除')}"><svg class="ic"><use href="#i-close"/></svg></button>
        </div>`).join('');

      /* v1.0.11 — 「常用文件夹 + 磁盘」可以合并成一张列表（原来只有分开的两组）。
         开关放在侧边栏顶上，随时切。 */
      const mixed = !!(Store.state.settings || {}).fmSideMixed;
      const sideTop = `<div class="fm-side-t fm-side-t-row">
          <span>${I18N.t(mixed ? '位置' : '快速访问')}</span>
          <button class="fm-side-mode" data-fmmode title="${I18N.t(mixed ? '按类型分组显示' : '把常用文件夹和磁盘合并成一张列表')}">${I18N.t(mixed ? '分组' : '合并')}</button>
        </div>`;

      box.innerHTML = `
        ${mixed ? `${sideTop}${quick}${drives || `<p class="pv-empty">${I18N.t('没有检测到磁盘')}</p>`}` : `
        ${sideTop}
        ${quick}
        <div class="fm-side-t">${I18N.t('此电脑')}</div>
        ${drives || `<p class="pv-empty">${I18N.t('没有检测到磁盘')}</p>`}`}
        <div class="fm-side-t">${I18N.t('网络')}</div>
        ${nets}
        <button class="fm-side-item" data-netadd="1">
          <svg class="ic"><use href="#i-newfolder"/></svg><span>${I18N.t('添加网络位置')}</span></button>
        <button class="fm-side-item ${String(this.cwd).startsWith('ftp:') ? 'on' : ''}" data-ftp="${esc(this.side.ftp || 'ftp://')}">
          <svg class="ic"><use href="#i-network"/></svg><span>${I18N.t('FTP 服务器')}</span></button>
        <button class="fm-side-item" data-net="\\\\">
          <svg class="ic"><use href="#i-network"/></svg><span>${I18N.t('网络共享 (SMB)')}</span></button>`;
    },

    renderCrumbs() {
      const box = $('#fmCrumbs');
      const addr = $('#fmAddr');
      /* 地址栏：始终显示当前路径（虚拟模式显示「此电脑」） */
      if (addr && document.activeElement !== addr) {
        addr.value = this.real ? this.cwd : (String(this.vcwd) === 'root' ? '' : String(this.vcwd));
      }
      if (!box) return;
      if (!this.real) {
        const parts = this.vpath();
        box.innerHTML = parts.map((p, i) =>
          `${i ? '<span class="fm-sep">›</span>' : ''}<button class="fm-crumb ${i === parts.length - 1 ? 'cur' : ''}" data-vcrumb="${i}">${esc(p)}</button>`
        ).join('');
        return;
      }
      const parts = this.cwd.split(/[\\/]/).filter(Boolean);
      const out = [];
      let acc = '';
      parts.forEach((p, i) => {
        acc = i === 0 ? p + '\\' : acc.replace(/\\?$/, '') + '\\' + p;
        out.push({ label: p, path: acc });
      });
      box.innerHTML = out.map((c, i) =>
        `${i ? '<span class="fm-sep">›</span>' : ''}<button class="fm-crumb ${i === out.length - 1 ? 'cur' : ''}" data-go="${esc(c.path)}">${esc(c.label)}</button>`
      ).join('');
    },

    /* 地址栏跳转：本地路径 / UNC 共享 / ftp:// */
    goAddr(raw) {
      const v = String(raw || '').trim();
      if (!v) return;
      if (/^ftp:\/\//i.test(v)) return this.ftpOpen(v);
      if (/^\\\\/.test(v)) return this.go(v.endsWith('\\') ? v : v + '\\');
      this.go(v);
    },

    /* ---------------- FTP（桌面版内置轻客户端） ---------------- */
    ftpHost(url) {
      const m = /^ftp:\/\/([^/?#]+)(\/[^?#]*)?$/i.exec(String(url || ''));
      return m ? { host: m[1], path: m[2] || '/' } : null;
    },
    async ftpOpen(url, { push = true } = {}) {
      if (!FS || !FS.ftp) return toast(I18N.t('FTP 需要桌面版'), 'warn');
      this.busy = true;
      this.render();
      const r = await FS.ftp({ op: 'list', url });
      this.busy = false;
      if (!r || !r.ok) {
        toast(I18N.t('FTP 打不开') + ' · ' + ((r && r.error) || ''), 'warn');
        this.render();
        return;
      }
      this.mode = 'ftp';
      this.cwd = url.replace(/\/+$/, '') || 'ftp://';
      this.parent = this.ftpParent(url);
      this.items = r.items || [];
      this.q = ''; this.sel = ''; this.pv = null; this.hits = null;
      const s = $('#fmSearch'); if (s) s.value = '';
      if (push) {
        this.hist = this.hist.slice(0, this.hi + 1);
        this.hist.push(this.cwd);
        this.hi = this.hist.length - 1;
      }
      this.render();
    },
    ftpParent(url) {
      const m = /^ftp:\/\/([^\/]+)(\/.*)$/i.exec(String(url || ''));
      if (!m) return null;
      const p = m[2].replace(/\/+$/, '');
      if (!p || p === '/') return null;
      return 'ftp://' + m[1] + p.slice(0, p.lastIndexOf('/')) || ('ftp://' + m[1] + '/');
    },

    /* 空白处右键菜单（此电脑级：新建 / 排序 / 视图 / 刷新 / 显示隐藏） */
    blankMenu(e) {
      const T = zh => I18N.t(zh);
      const mk = items => {
        const old = $('#fmCtx');
        if (old) old.remove();
        const box = document.createElement('div');
        box.id = 'fmCtx';
        box.className = 'ctxmenu';
        box.style.left = Math.min(e.clientX, innerWidth - 240) + 'px';
        box.style.top = Math.min(e.clientY, innerHeight - 220) + 'px';
        box.innerHTML = items.map((it, i) =>
          it.sep ? '<div class="ctx-sep"></div>'
            : `<button class="ctx-item" data-ctx="${i}">${it.icon ? `<svg class="ic"><use href="${it.icon}"/></svg>` : ''}${it.label}${it.on ? '<em style="margin-left:auto;font-style:normal;opacity:.6">✓</em>' : ''}</button>`
        ).join('');
        document.body.appendChild(box);
        requestAnimationFrame(() => box.classList.add('open'));
        box.addEventListener('click', ev => {
          /* 必须限定 button：<html> 上挂着 data-ctx（全局右键菜单风格），
             点菜单空白处时 closest 会一路找到 <html>，items[NaN].act 直接抛错 */
          const b = ev.target.closest('button[data-ctx]');
          if (!b) return;
          box.remove();
          items[+b.dataset.ctx].act && items[+b.dataset.ctx].act();
        });
        setTimeout(() => document.addEventListener('pointerdown', function off(pe) {
          if (!box.contains(pe.target)) { box.remove(); document.removeEventListener('pointerdown', off); }
        }), 0);
      };
      const sortItem = (k, label) => ({
        label, on: this.sort() === k, icon: '#i-listview',
        act: () => { this.setSort(k); }
      });
      mk([
        { label: T('新建文件夹'), icon: '#i-newfolder', act: () => this.mkdir() },
        { sep: true },
        sortItem('time', T('按修改时间排序')),
        sortItem('name', T('按名称排序')),
        sortItem('size', T('按大小排序')),
        sortItem('type', T('按类型排序')),
        { sep: true },
        { label: T(this.view() === 'grid' ? '切换为列表视图' : '切换为图标视图'), icon: '#i-gridview', act: () => this.setView(this.view() === 'grid' ? 'list' : 'grid') },
        { label: this.showHidden() ? T('隐藏系统文件') : T('显示隐藏文件'), icon: '#i-hidden', act: () => this.toggleHidden() },
        { label: T('刷新'), icon: '#i-restore', act: () => this.refresh() }
      ]);
    },

    /* 文件条目右键菜单（虚拟索引 / 没有桌面桥接时的回退；真实磁盘走系统右键菜单） */
    fileMenu(e, path, isDir) {
      const old = $('#fmCtx');
      if (old) old.remove();
      const box = document.createElement('div');
      box.id = 'fmCtx';
      box.className = 'ctxmenu';
      box.style.left = Math.min(e.clientX, innerWidth - 260) + 'px';
      box.style.top = Math.min(e.clientY, innerHeight - 190) + 'px';
      const items = [
        { label: I18N.t('打开'), icon: '#i-folder', act: () => this.openNode(path, isDir) },
        { label: I18N.t('在资源管理器中显示'), icon: '#i-export', act: () => this.reveal(path) },
        ...(this.isArchive(path) ? [
          { label: I18N.t('打开压缩包'), icon: '#i-archive', act: () => this.openArchive(path) },
          { label: I18N.t('解压到当前文件夹'), icon: '#i-export', act: () => this.extractSel(path) }
        ] : []),
        { sep: true },
        { label: I18N.t('压缩为 ZIP'), icon: '#i-archive', act: () => this.compressSel(path) },
        { label: I18N.t('重命名'), icon: '#i-note', act: () => this.rename(path) },
        { label: I18N.t('删除'), icon: '#i-trash', act: () => this.trash(path) }
      ];
      box.innerHTML = items.map((it, i) =>
        it.sep ? '<div class="ctx-sep"></div>'
          : `<button class="ctx-item" data-ctx="${i}">${it.icon ? `<svg class="ic"><use href="${it.icon}"/></svg>` : ''}${it.label}</button>`
      ).join('');
      document.body.appendChild(box);
      requestAnimationFrame(() => box.classList.add('open'));
      box.addEventListener('click', ev => {
        /* 必须限定 button：<html> 上挂着 data-ctx（全局右键菜单风格），
           点菜单空白处时 closest 会一路找到 <html>，items[NaN].act 直接抛错 */
        const b = ev.target.closest('button[data-ctx]');
        if (!b) return;
        box.remove();
        items[+b.dataset.ctx].act && items[+b.dataset.ctx].act();
      });
      setTimeout(() => document.addEventListener('pointerdown', function off(pe) {
        if (!box.contains(pe.target)) { box.remove(); document.removeEventListener('pointerdown', off); }
      }), 0);
    },

    renderBody() {
      const body = $('#fmBody');
      if (!body) return;

      $$('#fmSort button').forEach(b => b.classList.toggle('on', b.dataset.sort === this.sort()));
      $$('.fm-ib').forEach(b => {
        if (b.dataset.fm === 'hidden') b.classList.toggle('on', this.showHidden());
        if (b.dataset.fm === 'preview') b.classList.toggle('on', this.showPv);
        if (b.dataset.fm === 'view') {
          b.innerHTML = `<svg class="ic"><use href="#${this.view() === 'grid' ? 'i-listview' : 'i-gridview'}"/></svg>`;
        }
      });
      const sc = $('#fmScope');
      if (sc) {
        sc.textContent = this.useIndex()
          ? I18N.t('索引极速搜索')
          : (this.scopeAll() ? I18N.t('在全盘搜索') : I18N.t('仅当前文件夹'));
        sc.title = I18N.t('支持 ext:png size:>10m path:Downloads 关键词');
      }

      if (this.busy || this.searching) {
        body.className = 'fm-body';
        body.innerHTML = `<div class="fm-loading"><i class="fm-spin"></i>${this.searching ? I18N.t('正在搜索…') : I18N.t('正在读取…')}</div>`;
        return;
      }

      const items = this.visible();
      if (!items.length) {
        body.className = 'fm-body empty';
        body.innerHTML = `<div class="fm-empty">
          <svg class="ic"><use href="#i-folder"/></svg>
          <b>${I18N.t(this.q ? '没有找到' : '空文件夹')}</b>
          <span>${this.q ? I18N.t('试试文件名的一部分，或切换搜索范围') : I18N.t('这个位置没有可见的项目')}</span>
        </div>`;
        return;
      }

      if (this.view() === 'grid') {
        body.className = 'fm-body grid';
        body.innerHTML = `<div class="fm-grid">${items.map(n => {
          const k = n.isDir ? 'folder' : kindOfName(n.name);
          const thumb = !n.isDir ? ` data-thumb="${esc(n.path)}" data-thumb-k="${esc(String(n.mtime || 0) + ':' + (n.size || 0))}"` : '';
          return `
          <div class="fm-card ${this.sel === n.path ? 'sel' : ''} ${n.hidden ? 'dim' : ''}" data-node="${esc(n.path)}" data-dir="${n.isDir ? 1 : 0}">
            <span class="fm-card-ic ${k}"${thumb}>
              <svg class="ic"><use href="${ICON[k] || ICON.file}"/></svg>
            </span>
            <span class="fm-card-n">${esc(n.name)}</span>
            <small>${n.isDir ? '—' : fmtSize(n.size)}</small>
          </div>`;
        }).join('')}</div>`;
        this.loadThumbs();
      } else {
        body.className = 'fm-body list';
        body.innerHTML = `<div class="fm-head-row">
            <span></span>
            <span class="c-name">${I18N.t('名称')}</span>
            <span class="c-time">${I18N.t('修改时间')}</span>
            <span class="c-type">${I18N.t('类型')}</span>
            <span class="c-size">${I18N.t('大小')}</span>
          </div>
          ${items.map(n => {
            const k = n.isDir ? 'folder' : kindOfName(n.name);
            const thumb = !n.isDir ? ` data-thumb="${esc(n.path)}" data-thumb-k="${esc(String(n.mtime || 0) + ':' + (n.size || 0))}"` : '';
            return `
          <div class="fm-row ${this.sel === n.path ? 'sel' : ''} ${n.hidden ? 'dim' : ''}" data-node="${esc(n.path)}" data-dir="${n.isDir ? 1 : 0}">
            <span class="fm-ic ${k}"${thumb}>
              <svg class="ic"><use href="${ICON[k] || ICON.file}"/></svg>
            </span>
            <span class="fm-name"><span>${esc(n.name)}</span>${this.hits ? `<small class="fm-sub">${esc(n.path.replace(/\\[^\\]+$/, ''))}</small>` : ''}</span>
            <span class="fm-time">${dateStr(n.mtime)}</span>
            <span class="fm-type">${n.isDir ? I18N.t('文件夹') : (n.name.split('.').pop() || '').toUpperCase()}</span>
            <span class="fm-size">${n.isDir ? '—' : fmtSize(n.size)}</span>
          </div>`;
          }).join('')}`;
        this.loadThumbs();
      }
    },

    /* ---------------- 文件封面（Windows Shell 缩略图） ----------------
       每个文件都取资源管理器同款封面：图片 / 视频 / PDF / Office 是真实缩略图，
       其它类型退回系统文件类型图标（由 native/thumbs.ps1 提供，主进程缓存）。
       用 IntersectionObserver 只给滚动到可见区域附近的条目排队，滚动时再加载，
       这样大文件夹不会在打开瞬间一口气取上百张图。 */
    _thumbCache: new Map(),
    _thumbIO: null,
    _thumbQ: [],
    _thumbRuns: 0,

    ensureThumbIO() {
      if (this._thumbIO || typeof IntersectionObserver === 'undefined') return this._thumbIO;
      this._thumbIO = new IntersectionObserver(entries => {
        for (const en of entries) {
          if (!en.isIntersecting) continue;
          this._thumbIO.unobserve(en.target);
          this._thumbQ.push(en.target);
        }
        this.pumpThumbs();
      }, { root: null, rootMargin: '160px 0px' });
      return this._thumbIO;
    },

    loadThumbs() {
      const body = $('#fmBody');
      if (!body || !FS) return;
      const io = this.ensureThumbIO();
      const els = [...body.querySelectorAll('[data-thumb]:not([data-thumb-queued])')];
      for (const el of els) {
        el.dataset.thumbQueued = '1';
        if (io) io.observe(el);
        else this._thumbQ.push(el);
      }
      if (!io) this.pumpThumbs();
    },

    pumpThumbs() {
      const MAX = 6;
      while (this._thumbRuns < MAX && this._thumbQ.length) {
        const el = this._thumbQ.shift();
        if (!el || !el.isConnected) continue;
        this._thumbRuns++;
        this.thumbOne(el).catch(() => {}).then(() => {
          this._thumbRuns--;
          this.pumpThumbs();
        });
      }
    },

    async thumbOne(el) {
      const p = el.dataset.thumb;
      const k = p + '|' + (el.dataset.thumbK || '');
      let url = this._thumbCache.get(k);
      if (url === undefined) {
        let r = null;
        try {
          if (FS && typeof FS.thumb === 'function') r = await FS.thumb(p, 128);
          /* 旧主进程 / 浏览器环境没有 fs:thumb 时，图片退回读原图 */
          if ((!r || !r.ok) && /\.(png|jpe?g|gif|webp|bmp|svg|ico)$/i.test(p)) {
            r = await FS.preview(p);
            if (r && r.kind === 'image') r = { ok: true, data: r.data };
          }
        } catch (e) { /* 忽略 */ }
        url = (r && r.ok && r.data) ? r.data : '';
        if (this._thumbCache.size < 500) this._thumbCache.set(k, url);
      }
      if (!el.isConnected) return;
      el.dataset.thumbDone = '1';
      if (url) {
        el.innerHTML = `<img class="fm-thumb" src="${url}" alt="">`;
        el.classList.add('thumbed');
      }
    },

    renderFoot() {
      const st = $('#fmStat');
      const pt = $('#fmPath');
      const items = this.visible();
      const total = items.reduce((s, n) => s + (n.isDir ? 0 : (n.size || 0)), 0);
      if (st) {
        let txt = `${items.length} ${I18N.t('个项目')} · ${fmtSize(total)}`;
        if (this.hits && this.searchInfo) {
          txt = `${this.hits.length} ${I18N.t('个结果')} · ${this.searchInfo.ms} ms${this.searchInfo.truncated ? ' · ' + I18N.t('已截断') : ''}`;
        }
        st.textContent = txt;
      }
      if (pt) pt.textContent = this.real ? this.cwd : this.vpath().join(' / ');
    },

    /* ---------------- 预览 ---------------- */
    select(path) {
      this.sel = path;
      $$('#fmBody [data-node]').forEach(el => el.classList.toggle('sel', el.dataset.node === path));
      clearTimeout(this._pvT);
      this._pvT = setTimeout(() => this.preview(path), 110);
    },

    async preview(path) {
      const it = (this.items || []).concat(this.hits || []).find(x => x.path === path);
      if (!it) return;
      if (!this.real) { this.pv = { item: it, res: { kind: 'virtual' } }; this.renderPrev(); return; }
      if (it.isDir) {
        this.pv = { item: it, res: { kind: 'folder' } };
        this.renderPrev();
        const props = await FS.props(path);
        if (props && props.ok && this.pv && this.pv.item.path === path) {
          this.pv.props = props;
          this.renderPrev();
        }
        return;
      }
      this.pvBusy = true;
      this.pv = { item: it, res: null };
      this.renderPrev();
      const r = await FS.preview(path);
      if (!this.pv || this.pv.item.path !== path) return;
      this.pvBusy = false;
      this.pv.res = r;
      if (!this.showPv) this.showPv = true;
      this.renderPrev();
      /* 压缩包：预览面板里直接列出内容（BandZip 风格） */
      if (this.isArchive(path) && global.InfiniteDeskBridge.archive) {
        try {
          const ar = await global.InfiniteDeskBridge.archive.list(path);
          if (!this.pv || this.pv.item.path !== path) return;
          if (ar && ar.ok) {
            this.pv.res = { kind: 'archive', entries: ar.entries || [], format: ar.format, engine: ar.engine };
            this.renderPrev();
          }
        } catch (err) { /* 列表失败就保留普通预览 */ }
      }
      /* 其它类型（PDF / 文档 / 视频 / 程序…）：预览面板也显示系统封面，
         没有缩略图时保留原来的文件图标占位 */
      if (!this.isArchive(path) && r && r.ok && r.kind === 'other' && FS && typeof FS.thumb === 'function') {
        try {
          const t = await FS.thumb(path, 192);
          if (t && t.ok && t.data && this.pv && this.pv.item.path === path) {
            this.pv.res = Object.assign({}, r, { thumb: t.data });
            this.renderPrev();
          }
        } catch (err) { /* 忽略 */ }
      }
    },

    renderPrev() {
      const box = $('#fmPrev');
      if (!box) return;
      box.hidden = !this.showPv;
      if (!this.showPv) return;

      if (!this.pv) {
        box.innerHTML = `<div class="pv-empty">${I18N.t('选中一个文件就能在这里预览')}</div>`;
        return;
      }

      const it = this.pv.item;
      const res = this.pv.res;
      const kind = res && res.kind;

      let view = '';
      if (this.pvBusy) {
        view = `<div class="fm-loading"><i class="fm-spin"></i>${I18N.t('正在读取…')}</div>`;
      } else if (kind === 'image') {
        view = `<div class="pv-thumb"><img src="${res.data}" alt=""></div>`;
      } else if (kind === 'text') {
        view = `<div class="pv-text">${esc(res.text || '')}</div>`;
      } else if (kind === 'folder') {
        view = `<div class="pv-thumb"><svg class="ic" style="width:38px;height:38px;color:var(--ink-3)"><use href="#i-folder"/></svg></div>`;
      } else if (kind === 'toolarge') {
        view = `<div class="pv-empty">${I18N.t('文件太大，不在这里预览')}</div>`;
      } else if (kind === 'other') {
        view = res.thumb
          ? `<div class="pv-thumb"><img src="${res.thumb}" alt=""></div>`
          : `<div class="pv-thumb"><svg class="ic" style="width:38px;height:38px;color:var(--ink-3)"><use href="#i-file"/></svg></div>`;
      } else if (kind === 'archive') {
        const ents = (res.entries || []).slice(0, 12);
        view = `<div class="pv-arch">
          <div class="pv-arch-tag">${I18N.t('压缩包')} · ${(res.format || '').toUpperCase()} · ${res.engine || ''}</div>
          ${ents.map(e => `<div class="pv-arch-row"><svg class="ic"><use href="${e.isDir ? '#i-folder' : '#i-archive'}"/></svg><span>${esc(e.name)}</span><small>${e.isDir ? '—' : fmtSize(e.size)}</small></div>`).join('')}
          ${res.entries && res.entries.length > 12 ? `<div class="pv-arch-more">${I18N.t('还有')} ${res.entries.length - 12} ${I18N.t('项')}…</div>` : ''}
          <div class="pv-arch-acts">
            <button data-act="aropen">${I18N.t('打开压缩包')}</button>
            <button data-act="arextract">${I18N.t('解压到当前文件夹')}</button>
          </div>
        </div>`;
      } else if (kind === 'virtual') {
        view = `<div class="pv-empty">${I18N.t('演示条目没有实际文件内容')}</div>`;
      } else if (res && res.ok === false) {
        view = `<div class="pv-empty">${I18N.t('读不了这个文件')}</div>`;
      }

      const props = this.pv.props;
      const rows = [
        [I18N.t('大小'), it.isDir ? (props && props.count != null ? props.count + ' ' + I18N.t('项') : '—') : fmtSize(it.size)],
        [I18N.t('修改时间'), dateStr(it.mtime)],
        [I18N.t('类型'), it.isDir ? I18N.t('文件夹') : (it.name.split('.').pop() || '').toUpperCase() || '—']
      ];

      const acts = it.isDir
        ? `<button data-act="open">${I18N.t('打开')}</button><button data-act="reveal">${I18N.t('在资源管理器中显示')}</button>`
        : `<button data-act="open">${I18N.t('打开')}</button>
           <button data-act="reveal">${I18N.t('定位')}</button>
           <button data-act="rename">${I18N.t('重命名')}</button>
           <button data-act="trash">${I18N.t('删除')}</button>`;

      box.innerHTML = `
        <div class="pv-head">
          <svg class="ic"><use href="${it.isDir ? '#i-folder' : ICON[kindOfName(it.name)]}"/></svg>
          <b>${esc(it.name)}</b>
        </div>
        ${view}
        <div class="pv-meta">
          ${rows.map(([k, v]) => `<div class="pv-row"><span>${k}</span><b>${esc(v)}</b></div>`).join('')}
        </div>
        <div class="pv-acts">${acts}</div>`;
    },

    /* ---------------- 操作 ---------------- */
    async openNode(path, isDir) {
      /* FTP：目录进入，文件先下载到临时目录再用系统程序打开 */
      if (this.mode === 'ftp' || /^ftp:\/\//i.test(String(path))) {
        const url = String(path);
        if (isDir) return this.ftpOpen(url);
        if (!FS || !FS.ftp) return toast(I18N.t('FTP 需要桌面版'), 'warn');
        toast(I18N.t('正在从 FTP 下载…'));
        const r = await FS.ftp({ op: 'download', url });
        if (!r || !r.ok) return toast(I18N.t('下载失败') + ' · ' + ((r && r.error) || ''), 'warn');
        const opened = await FS.open(r.local);
        if (!opened.ok) toast(I18N.t('打不开这个文件') + ' · ' + (opened.error || ''), 'warn');
        return;
      }
      if (!this.real) {
        if (isDir) return this.vopen(path);
        this.select(path);
        return this.preview(path);
      }
      if (isDir) return this.go(path);
      /* 视频文件：交给内置视频播放器（独立播放窗格），不再拉起笨重的系统默认播放器 */
      if (/\.(mp4|mkv|webm|mov|m4v|avi|wmv|flv|ts|ogv|mpg|mpeg|3gp)$/i.test(String(path))) {
        try {
          if (B && B.popup && typeof B.popup.open === 'function') {
            const r = await B.popup.open({ type: 'video', path });
            if (r) return;
          }
          if (global.VideoPlayer) { global.VideoPlayer.open(path); return; }
        } catch (e) { /* 回退系统默认程序 */ }
      }
      const r = await FS.open(path);
      if (!r.ok) toast(I18N.t('打不开这个文件') + ' · ' + (r.error || ''), 'warn');
    },

    async trash(path) {
      const name = path.split(/[\\/]/).pop();
      if (!this.real) {
        const n = (Store.state.vfs || []).find(x => x.id === path);
        if (!n) return;
        if (!await UI.confirm({
          title: I18N.t('移到回收站'),
          message: I18N.t('把「') + name + I18N.t('」移到回收站？'),
          danger: true
        })) return;
        n.trashed = true;
        Store.save();
        if (this.sel === path) { this.sel = ''; this.pv = null; }
        this.vrender();
        return toast(I18N.t('已移到回收站') + ' · ' + name);
      }
      if (!await UI.confirm({
        title: I18N.t('移到回收站'),
        message: I18N.t('把「') + name + I18N.t('」移到回收站？'),
        danger: true
      })) return;
      const r = await FS.trash(path);
      if (!r.ok) { toast(I18N.t('删除失败') + ' · ' + r.error, 'warn'); return; }
      toast(I18N.t('已移到回收站') + ' · ' + name);
      if (this.sel === path) { this.sel = ''; this.pv = null; }
      this.refresh();
    },

    async rename(path) {
      if (!this.real) {
        const n = (Store.state.vfs || []).find(x => x.id === path);
        if (!n) return;
        const next = await UI.prompt({ title: I18N.t('重命名'), value: n.name });
        if (!next || next === n.name) return;
        n.name = next;
        Store.save();
        this.vrender();
        return;
      }
      const old = path.split(/[\\/]/).pop();
      const next = await UI.prompt({ title: I18N.t('重命名'), value: old });
      if (!next || next === old) return;
      const r = await FS.rename(path, next);
      if (!r.ok) { toast(I18N.t('重命名失败') + ' · ' + r.error, 'warn'); return; }
      this.sel = r.path;
      this.refresh();
      this.preview(r.path);
    },

    async mkdir() {
      if (!this.real) {
        if (String(this.vcwd).startsWith('tile:')) return toast(I18N.t('这里不能新建文件夹'), 'warn');
        const name = await UI.prompt({ title: I18N.t('新建文件夹'), value: I18N.t('新建文件夹') });
        if (!name) return;
        const id = 'v' + Date.now().toString(36);
        Store.state.vfs = Store.state.vfs || [];
        Store.state.vfs.push({ id, name, parent: this.vcwd, kind: 'folder', mtime: Date.now() });
        Store.save();
        this.vrender();
        return;
      }
      const name = await UI.prompt({ title: I18N.t('新建文件夹'), value: I18N.t('新建文件夹') });
      if (!name) return;
      const r = await FS.mkdir(this.cwd, name);
      if (!r.ok) { toast(I18N.t('创建失败') + ' · ' + r.error, 'warn'); return; }
      this.refresh();
    },

    async reveal(path) {
      if (!this.real) return toast(I18N.t('定位需要桌面版'), 'warn');
      await FS.reveal(path);
    },

    /* ---------------- 解压缩集成（BandZip 风格） ---------------- */
    isArchive(p) { return /\.(zip|7z|rar|tar|tgz|gz)$/i.test(String(p || '')); },

    async openArchive(path) {
      const src = path || this.sel;
      if (!this.isArchive(src)) return toast(I18N.t('先选中一个压缩包'), 'warn');
      if (!global.Archiver) return toast(I18N.t('压缩包组件未加载'), 'warn');
      return Archiver.open(src);
    },

    async extractSel(path) {
      if (!this.real) return toast(I18N.t('解压到磁盘需要桌面版'), 'warn');
      const src = path || this.sel;
      if (!this.isArchive(src)) return toast(I18N.t('先选中一个压缩包'), 'warn');
      const dest = src.replace(/[\\/][^\\/]*$/, '');
      const r = await (global.InfiniteDeskBridge.archive || {}).extract
        ? global.InfiniteDeskBridge.archive.extract({ archive: src, dest })
        : { ok: false, error: 'no-bridge' };
      if (!r.ok) return toast(I18N.t('解压失败') + ' · ' + (r.error || ''), 'warn');
      toast(`${I18N.t('已解压')} ${r.count} ${I18N.t('个文件')} → ${dest}`);
      this.refresh();
    },

    async compressSel(path) {
      if (!this.real) return toast(I18N.t('压缩到磁盘需要桌面版'), 'warn');
      const src = path || this.sel;
      if (!src) return toast(I18N.t('先选中一个文件或文件夹'), 'warn');
      const dir = src.replace(/[\\/][^\\/]*$/, '');
      const base = src.split(/[\\/]/).pop().replace(/\.[^.]+$/, '');
      const out = dir + '\\' + base + '.zip';
      if (!global.Archiver) return toast(I18N.t('压缩包组件未加载'), 'warn');
      await Archiver.compress([src], out, 'zip');
      this.refresh();
    },

    /* ---------------- 虚拟模式（浏览器 / 磁贴文件夹） ---------------- */
    vopen(target) {
      this.mode = 'virtual';
      const next = target || 'root';
      if (!this.vhist || !this.vhist.length) {
        this.vhist = [next];
        this.vhi = 0;
      } else if (this.vhist[this.vhi] !== next) {
        this.vhist = this.vhist.slice(0, this.vhi + 1);
        this.vhist.push(next);
        this.vhi = this.vhist.length - 1;
      }
      this.vcwd = next;
      this.q = '';
      this.sel = '';
      this.pv = null;
      this.vrender();
    },

    vnodes() { return (Store.state.vfs || []).filter(n => !n.trashed); },

    vpath() {
      if (this.vcwd === 'root') return [I18N.t('此电脑')];
      if (String(this.vcwd).startsWith('tile:')) {
        const t = Store.state.tiles.find(x => x.id === String(this.vcwd).slice(5));
        return [I18N.t('此电脑'), (t && t.name) || I18N.t('文件夹')];
      }
      const n = this.vnodes().find(x => x.id === this.vcwd);
      return [I18N.t('此电脑'), n ? I18N.t(n.name) : String(this.vcwd)];
    },

    vitems() {
      const all = this.vnodes();
      if (String(this.vcwd).startsWith('tile:')) {
        const id = String(this.vcwd).slice(5);
        return (Store.state.folders[id] || []).map(f => ({
          name: f.name, path: f.id, isDir: false, size: f.size || 0, mtime: f.time || 0
        }));
      }
      const map = n => ({
        name: I18N.t(n.name), path: n.id, isDir: n.kind === 'folder',
        size: n.size || 0, mtime: n.mtime || 0, hidden: !!n.hidden
      });
      if (this.vcwd === 'root') return all.filter(n => n.parent === 'root' || !n.parent).map(map);
      return all.filter(n => n.parent === this.vcwd).map(map);
    },

    vrender() {
      this.cwd = '';
      this.items = this.vitems();
      this.renderSide();
      this.renderCrumbs();
      this.renderBody();
      this.renderPrev();
      this.renderFoot();
    },

    /* ---------------- 绑定 ---------------- */
    bind() {
      const win = $('#fmwin');
      if (!win || win.dataset.bound) return;
      win.dataset.bound = '1';

      const body = $('#fmBody');

      body.addEventListener('click', e => {
        const el = e.target.closest('[data-node]');
        if (el) this.select(el.dataset.node);
      });

      body.addEventListener('dblclick', e => {
        const el = e.target.closest('[data-node]');
        if (el) this.openNode(el.dataset.node, el.dataset.dir === '1');
      });

      /* 右键：真实磁盘 → 调用 Windows 系统右键菜单（IContextMenu，含打开方式 /
         发送到 / 复制为路径 / 属性以及系统安装的第三方 Shell 扩展）；
         虚拟索引、FTP 或系统菜单宿主不可用时回退到应用内菜单。 */
      const sysCtx = opts => {
        const S = B && B.system;
        if (!FS || !S || typeof S.ctxMenu !== 'function') return null;
        try { return S.ctxMenu(opts); } catch (err) { return null; }
      };
      const looksReal = p => /^[a-zA-Z]:[\\/]/.test(String(p || '')) || /^\\\\/.test(String(p || ''));
      body.addEventListener('contextmenu', e => {
        const el = e.target.closest('[data-node]');
        const cx = e.clientX, cy = e.clientY;
        if (!el) {
          e.preventDefault();
          if (this.real && this.mode !== 'ftp' && looksReal(this.cwd)) {
            const p = sysCtx({ path: this.cwd, background: true });
            if (p) {
              p.then(r => {
                if (!r || !r.ok) this.blankMenu({ clientX: cx, clientY: cy });
                else setTimeout(() => this.refresh(), 260);
              });
              return;
            }
          }
          this.blankMenu(e);
          return;
        }
        e.preventDefault();
        this.select(el.dataset.node);
        const path = el.dataset.node;
        const isDir = el.dataset.dir === '1';
        if (this.real && this.mode !== 'ftp' && looksReal(path)) {
          const p = sysCtx({ path, background: false });
          if (p) {
            p.then(r => {
              if (!r || !r.ok) this.fileMenu({ clientX: cx, clientY: cy }, path, isDir);
              else setTimeout(() => this.refresh(), 260);
            });
            return;
          }
        }
        this.fileMenu({ clientX: cx, clientY: cy }, path, isDir);
      });

      win.addEventListener('click', async e => {
        const nav = e.target.closest('[data-fm]');
        if (nav) {
          const k = nav.dataset.fm;
          if (k === 'back') this.back();
          else if (k === 'fwd') this.fwd();
          else if (k === 'up') this.up();
          else if (k === 'hidden') this.toggleHidden();
          else if (k === 'view') this.setView(this.view() === 'grid' ? 'list' : 'grid');
          else if (k === 'preview') this.togglePreview();
          else if (k === 'newfolder') this.mkdir();
          else if (k === 'refresh') this.refresh();
          else if (k === 'index') this.buildIndex(e.shiftKey);
          else if (k === 'archive') this.openArchive();
          return;
        }
        const go = e.target.closest('[data-go]');
        if (go) {
          this.hits = null;
          this.mode = 'real';
          if (!this.real) this.vopen(go.dataset.go);
          else this.go(go.dataset.go);
          return;
        }
        /* v1.0.11 — 侧边栏「合并 / 分组」开关 */
        const fmm = e.target.closest('[data-fmmode]');
        if (fmm) {
          e.stopPropagation();
          const s = Store.state.settings;
          s.fmSideMixed = !s.fmSideMixed;
          Store.save();
          this.renderSide();
          return;
        }
        const ftp = e.target.closest('[data-ftp]');
        if (ftp) {
          const u = await UI.prompt({
            title: I18N.t('FTP 服务器地址'),
            value: ftp.dataset.ftp || 'ftp://',
            placeholder: 'ftp://host/path'
          });
          if (!u) return;
          Store.state.settings.fmFtp = u;
          Store.save();
          this.side.ftp = u;
          this.goAddr(u);
          return;
        }
        const netAdd = e.target.closest('[data-netadd]');        if (netAdd) {
          const u = await UI.prompt({
            title: I18N.t('添加网络位置'),
            value: '\\\\',
            placeholder: '\\\\服务器\\共享'
          });
          if (!u) return;
          const path = u.startsWith('\\\\') ? u : '\\\\' + u;
          const list = Store.state.settings.fmNet || (Store.state.settings.fmNet = []);
          const name = path.split('\\').filter(Boolean).pop() || path;
          if (!list.some(x => x.path.toLowerCase() === path.toLowerCase())) {
            list.push({ path, name });
            Store.save();
          }
          this.renderSide();
          this.goAddr(path);
          return;
        }
        const netDel = e.target.closest('[data-netdel]');
        if (netDel) {
          const list = Store.state.settings.fmNet || [];
          const i = list.findIndex(x => x.path === netDel.dataset.netdel);
          if (i >= 0) { list.splice(i, 1); Store.save(); this.renderSide(); }
          return;
        }
        const net = e.target.closest('[data-net]');
        if (net) {
          const u = await UI.prompt({
            title: I18N.t('网络共享路径'),
            value: '\\\\',
            placeholder: '\\\\服务器\\共享'
          });
          if (!u) return;
          this.goAddr(u.startsWith('\\\\') ? u : '\\\\' + u);
          return;
        }
        const vc = e.target.closest('[data-vcrumb]');
        if (vc) {
          if (+vc.dataset.vcrumb === 0) this.vopen('root');
          return;
        }
        const act = e.target.closest('#fmPrev [data-act]');
        if (act && this.pv) {
          const p = this.pv.item.path;
          const k = act.dataset.act;
          if (k === 'open') this.openNode(p, this.pv.item.isDir);
          else if (k === 'reveal') this.reveal(p);
          else if (k === 'rename') this.rename(p);
          else if (k === 'trash') this.trash(p);
          else if (k === 'aropen') this.openArchive(p);
          else if (k === 'arextract') this.extractSel(p);
          return;
        }
        const sort = e.target.closest('#fmSort button');
        if (sort) this.setSort(sort.dataset.sort);
        if (e.target.closest('#fmScope')) this.toggleScope();
      });

      const input = $('#fmSearch');
      if (input) {
        input.addEventListener('input', () => this.onSearchInput(input.value));
        input.addEventListener('keydown', e => {
          if (e.key === 'Escape') { input.value = ''; this.onSearchInput(''); input.blur(); }
          if (e.key === 'Enter') this.runSearch(input.value, true);
        });
      }

      /* 地址栏：回车跳转（本地盘 / UNC 共享 / ftp://） */
      const addr = $('#fmAddr');
      if (addr) {
        addr.addEventListener('keydown', e => {
          if (e.key === 'Enter') { this.goAddr(addr.value); addr.blur(); }
          if (e.key === 'Escape') { this.renderCrumbs(); addr.blur(); }
        });
      }

      win.addEventListener('keydown', e => {
        if (e.target.tagName === 'INPUT') return;
        const sel = this.sel;
        if (e.key === 'Enter' && sel) {
          const it = (this.items || []).concat(this.hits || []).find(x => x.path === sel);
          if (it) { e.preventDefault(); this.openNode(sel, it.isDir); }
        } else if (e.key === 'Delete' && sel) {
          e.preventDefault(); this.trash(sel);
        } else if (e.key === 'F2' && sel) {
          e.preventDefault(); this.rename(sel);
        } else if (e.key === 'Backspace') {
          e.preventDefault(); this.up();
        } else if (e.key === 'F5') {
          e.preventDefault(); this.refresh();
        }
      });
    }
  };

  global.FileMgr = FileMgr;
})(window);
