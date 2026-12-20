/* ============================================================
   native.js — 系统级能力桥（任务栏材质 / 任务栏布局 / 开始菜单 / 电源）
   ------------------------------------------------------------
   浏览器里打开时全部降级为「仅预览」：设置照常保存，但不会改动系统。
   桌面版通过 preload 暴露的 InfiniteDeskBridge 调用两个 PowerShell 脚本，
   不注入 explorer.exe、不改系统文件，只写 HKCU 与 DWM 合成参数。
   ============================================================ */
(function (global) {
  'use strict';

  const B = global.InfiniteDeskBridge;
  const native = B && B.taskbar && B.shell ? B : null;
  const smBridge = B && typeof B.startmenu === 'function' ? B.startmenu : null;
  /* v1.0.21：图标美化 / 字体美化（系统级，需桌面版） */
  const lookBridge = B && B.system && typeof B.system.icons === 'function' && typeof B.system.fonts === 'function' ? B.system : null;

  const LAYOUT_KEYS = [
    ['align', 'TaskbarAl'],
    ['iconSize', 'TaskbarSi'],
    ['search', 'SearchboxTaskbarMode'],
    ['merge', 'TaskbarGlomLevel'],
    ['widgets', 'TaskbarDa'],
    ['taskview', 'ShowTaskViewButton']
  ];

  const VALUE = {
    align: { center: 1, left: 0 },
    /* TaskbarSi：0=小 1=默认 2=大。medium 是旧存档留下的别名，等同默认 */
    iconSize: { small: 0, default: 1, medium: 1, large: 2 },
    search: { hidden: 0, icon: 1, box: 2 },
    /* TaskbarGlomLevel（Win11 22H2+）：0=总是合并 1=挤满才合并 2=不合并 */
    merge: { always: 0, whenfull: 1, never: 2 },
    widgets: { off: 0, on: 1 },
    taskview: { off: 0, on: 1 }
  };

  /* 桌面图标 / 文件名显示相关的注册表键。
     语义和 UI 上的开关相反或带位掩码，单独一张表处理。 */
  const DESKTOP_VALUE = {
    /* 显示文件扩展名 → HideFileExt（1=隐藏扩展名，所以开=0） */
    winExt: (v) => (v ? 0 : 1),
    /* 隐藏受保护的系统文件 → HideProtectedFiles（1=隐藏） */
    winHiddenFiles: (v) => (v ? 1 : 0),
    /* 自动排列桌面图标 → AutoArrangeIcons */
    winAutoArrange: (v) => (v ? 1 : 0),
    /* 隐藏全部桌面图标 → HideDesktopIcons（2=隐藏所有） */
    winHideIcons: (v) => (v ? 2 : 0),
    /* 任务栏「显示桌面」按钮 → TaskbarEndTask */
    tbEndTask: (v) => (v ? 1 : 0)
  };
  const DESKTOP_KEYS = {
    winExt: 'HideFileExt',
    winHiddenFiles: 'HideProtectedFiles',
    winAutoArrange: 'AutoArrangeIcons',
    winHideIcons: 'HideDesktopIcons',
    tbEndTask: 'TaskbarEndTask'
  };

  let chain = Promise.resolve();
  const enqueue = fn => (chain = chain.then(fn, fn));

  const Native = {
    get available() { return !!native; },
    get platform() { return (B && B.platform) || 'web'; },
    state: null,

    /* ---------------- 设置 → 原生参数 ---------------- */
    shell() {
      const s = Store.state.settings;
      if (!s.shell) s.shell = {};
      return s.shell;
    },

    tintHex(sh) {
      const t = sh.tbTint || 'auto';
      if (/^#[0-9a-fA-F]{6}$/.test(t)) return t;
      if (t === 'dark') return '#101018';
      if (t === 'light') return '#F4F2FB';
      /* auto：跟随系统真实明暗（v1.0.13 起不再看应用预设 —— 预设只管软件自己） */
      return this.sysDark() ? '#120E26' : '#F2F0F9';
    },

    /* v1.0.12：任务栏三档的旧名 → 新名（老设置里的 off/blur/acrylic/clear） */
    tbStyle(v) {
      const m = {
        off: 'opaque', opaque: 'opaque',
        blur: 'translucent', translucent: 'translucent',
        acrylic: 'translucent', accent: 'translucent', clear: 'translucent',
        full: 'full'
      };
      return m[v] || 'opaque';
    },

    accentArgs() {
      const sh = this.shell();
      const style = this.tbStyle(sh.taskbar || 'off');
      const pct = Math.max(0, Math.min(100, sh.tbAlpha == null ? 25 : sh.tbAlpha));
      return {
        style,
        alpha: Math.round(pct / 100 * 255),
        tint: this.tintHex(sh),
        secondary: sh.tbSecondary !== false,
        /* v1.0.13：「全透明」不再靠「触边隐藏」实现（那样任务栏整个没了），
           改为把任务栏空白段裁掉、按钮照常显示。两个一起开任务栏会整个消失，
           所以 full 档强制关掉自动隐藏。 */
        autoHide: style === 'full' ? false : sh.tbAutoHide === true
      };
    },

    /* ---------------- 开始菜单 ---------------- */
    smTintHex() {
      const sh = this.shell();
      const t = sh.smTint || 'auto';
      if (/^#[0-9a-fA-F]{6}$/.test(t)) return t;
      if (t === 'dark') return '#141221';
      if (t === 'light') return '#F5F3FA';
      return this.smDark() ? '#141221' : '#F5F3FA';
    },

    /** 预览与原生共用的「这块菜单是深是浅」判断 */
    smDark() {
      const sh = this.shell();
      if (sh.smTheme === 'dark') return true;
      if (sh.smTheme === 'light') return false;
      /* auto：跟随系统真实明暗，不跟随应用预设 */
      return this.sysDark();
    },

    smAccentHex() {
      const sh = this.shell();
      const a = sh.smAccent || 'off';
      if (a === 'app') return Store.state.settings.accent || '#6C5CE7';
      if (/^#[0-9a-fA-F]{6}$/.test(a)) return a;
      return null;
    },

    smArgs() {
      const sh = this.shell();
      const pct = Math.max(0, Math.min(100, sh.smAlpha == null ? 62 : sh.smAlpha));
      return {
        style: sh.smStyle || 'system',
        alpha: Math.round(pct / 100 * 255),
        tint: this.smTintHex(),
        corner: sh.smCorner || 'default',
        border: sh.smBorder || 'auto',
        theme: sh.smTheme || 'auto'
      };
    },

    /** 对系统开始菜单应用一次（它没打开时什么也不会发生，但不算失败） */
    applyStartMenu() {
      if (!smBridge) return Promise.resolve({ ok: false, error: 'web' });
      const args = this.smArgs();
      return enqueue(() => smBridge({ action: 'apply', ...args })).then(r => {
        this.lastSm = r;
        return r;
      });
    },

    /** 常驻监听：菜单每次出现时自动套用（跟随设置变化重建） */
    async syncWatcher() {
      if (!smBridge) return { ok: false, error: 'web' };
      const sh = this.shell();
      if (!sh.smWatcher) {
        this._watching = false;
        return smBridge({ action: 'stop' });
      }
      const args = this.smArgs();
      const key = JSON.stringify(args);
      if (this._watching && this._watchKey === key) return { ok: true, watching: true, reused: true };
      const r = await smBridge({ action: 'watch', ...args });
      this._watching = !!(r && r.ok);
      this._watchKey = this._watching ? key : null;
      return r;
    },

    /** 强调色：off 还原，app 跟随应用强调色，其余为自选 */
    applyAccent() {
      if (!native) return Promise.resolve({ ok: false, error: 'web' });
      const hex = this.smAccentHex();
      const job = hex
        ? () => native.shell({ action: 'accent', color: hex })
        : () => native.shell({ action: 'accentrestore' });
      return enqueue(job);
    },

    applyAppsTheme() {
      if (!native) return Promise.resolve({ ok: false, error: 'web' });
      const t = this.shell().smTheme || 'auto';
      if (t === 'auto') return Promise.resolve({ ok: true, skipped: true });
      return enqueue(() => native.shell({ action: 'appstheme', mode: t }));
    },

    /** 开始菜单的内容项（推荐区 / 最近添加 / 最近打开） */
    applySmContent() {
      if (!native) return Promise.resolve({ ok: false, error: 'web' });
      const sh = this.shell();
      const pairs = [
        ['Start_IrisRecommendations', sh.smRec !== false ? 1 : 0],
        ['Start_TrackProgs', sh.smRecentApp !== false ? 1 : 0],
        ['Start_TrackDocs', sh.smRecentDoc !== false ? 1 : 0]
      ].map(([k, v]) => `${k}=${v}`).join(';');
      return enqueue(() => native.shell({ action: 'batch', values: pairs }));
    },

    /** 一次性把开始菜单的全部设置推给系统 */
    async applyStartMenuAll({ quiet = true } = {}) {
      if (!native) return { ok: false, error: 'web' };
      const accent = await this.applyAccent();
      const theme = await this.applyAppsTheme();
      const content = await this.applySmContent();
      const menu = await this.applyStartMenu();
      await this.syncWatcher();
      return { ok: true, accent, theme, content, menu };
    },

    async openSystemStartMenu() {
      if (!smBridge) return { ok: false, error: 'web' };
      return smBridge({ action: 'winkey' });
    },

    async diagnoseStartMenu() {
      if (!smBridge) return { ok: false, error: 'web' };
      return smBridge({ action: 'list' });
    },

    async resetStartMenu() {
      if (!smBridge) return { ok: false, error: 'web' };
      const r = await smBridge({ action: 'reset' });
      await this.applyAccent();
      return r;
    },

    /* ---------------- 应用 ---------------- */
    applyTaskbar(force = false) {
      if (!native) return Promise.resolve({ ok: false, error: 'web' });
      const sh = this.shell();
      const full = this.tbStyle(sh.taskbar || 'off') === 'full';
      /* v1.0.14：全透明档由内置 SlimTB 改 explorer 画刷实现，不需要也不应该
         先跑材质 apply —— apply 会写注册表并广播 shell 重绘，紧接着的注入
         赶上 explorer 重绘会失败（点了没反应）。全透明档直接走 clearrun。 */
      if (full) {
        this.markOn();
        this.syncTaskbarWatch();
        return this.syncTaskbarClear(force).then(r => Object.assign({ style: 'full' }, r || {}));
      }
      const args = this.accentArgs();
      return enqueue(() => native.taskbar({ action: 'apply', ...args })).then(r => {
        if (r && r.ok) this.markOn();
        this.syncTaskbarWatch();
        this.syncTaskbarClear(force);
        return r;
      });
    },

    /** 「全透明」的真实现：给任务栏的内容桥设窗口区域（SetWindowRgn），
        把没有按钮的空白段整段裁掉，壁纸 100% 原样透出；按钮照常显示可点。
        常驻进程 clearrun 每 0.7s 按 UI Automation 重算一次，任务栏布局变了会自动跟上。 */
    /** force=true 用于用户显式点「全透明」：绕过缓存重新注入（explorer 重启后
        tap.dll 丢失，光靠 _tbClear 缓存会误判成「已经透明」而跳过，点按钮没反应）。 */
    syncTaskbarClear(force = false) {
      if (!native) return Promise.resolve({ ok: false, error: 'web' });
      const sh = this.shell();
      const want = this.tbStyle(sh.taskbar || 'off') === 'full';
      if (!force && want === !!this._tbClear) return Promise.resolve({ ok: true, reused: true });
      this._tbClear = want;
      return enqueue(() => native.taskbar({ action: want ? 'clearrun' : 'clearstop', force: !!force }));
    },

    /** 任务栏自动隐藏：这是唯一能让壁纸 100% 露出来的做法（SHAppBarMessage 即时生效） */
    applyTaskbarAutoHide() {
      if (!native) return Promise.resolve({ ok: false, error: 'web' });
      const sh = this.shell();
      const on = sh.tbAutoHide === true;
      return enqueue(() => native.taskbar({ action: 'autohide', on })).then(r => {
        if (r && r.ok === false) toast('自动隐藏没有生效（可能被系统策略锁定）', 'warn');
        return r;
      });
    },

    /** 常驻保持：explorer 重启或系统刷新后自动把材质补回去（TranslucentTB 行为） */
    syncTaskbarWatch() {
      if (!native) return Promise.resolve({ ok: false, error: 'web' });
      const sh = this.shell();
      const style = this.tbStyle(sh.taskbar || 'off');
      /* full 档不跑材质 watch：它每 4 秒重刷一次合成属性，实测会把内容桥的
         窗口区域顶回去，裁出来的透明段隔几秒就自己长回来。full 只需要
         clearrun 常驻重裁，材质属性 apply 一次就够。 */
      if (style === 'opaque' || style === 'full' || sh.tbWatch === false) return this.stopTaskbarWatch();
      const args = { action: 'watch', ...this.accentArgs() };
      const key = JSON.stringify(args);
      if (this._tbWatching && this._tbWatchKey === key) return Promise.resolve({ ok: true, reused: true });
      return enqueue(() => native.taskbar(args)).then(r => {
        this._tbWatching = !!(r && r.ok);
        this._tbWatchKey = this._tbWatching ? key : null;
        return r;
      });
    },

    stopTaskbarWatch() {
      if (!native) return Promise.resolve({ ok: false, error: 'web' });
      if (!this._tbWatching && !this._tbWatchKey) return Promise.resolve({ ok: true, stopped: true });
      this._tbWatching = false;
      this._tbWatchKey = null;
      return enqueue(() => native.taskbar({ action: 'stop' }));
    },

    /** Win10 / Win11 系统右键菜单切换（需要重启资源管理器生效） */
    applyContextMenu({ restartExplorer = false } = {}) {
      if (!native) return Promise.resolve({ ok: false, error: 'web' });
      const sh = this.shell();
      const mode = sh.ctxMode === 'win10' ? 'win10' : 'win11';
      const run = () => enqueue(() => native.shell({ action: 'ctxmenu', ctxMode: mode }));
      if (!restartExplorer) return run();
      return run().then(r => {
        if (r && r.ok) return native.shell({ action: 'restart' });
        return r;
      });
    },

    applyLayout({ quiet = true } = {}) {
      if (!native) return Promise.resolve({ ok: false, error: 'web' });
      const sh = this.shell();
      const pairs = [];
      for (const [k, name] of LAYOUT_KEYS) {
        if (sh[k] === undefined) continue;
        const v = VALUE[k] ? VALUE[k][sh[k]] : undefined;
        if (v === undefined) continue;
        pairs.push(`${name}=${v}`);
      }
      /* 窗口合并：Win11 22H2+ 读 TaskbarGlomLevel，Win10 读 TaskbarMn（取值相反）。
         两个都写，老系统和新系统都能生效。 */
      if (sh.merge !== undefined && VALUE.merge[sh.merge] !== undefined) {
        pairs.push(`TaskbarMn=${2 - VALUE.merge[sh.merge]}`);
      }
      if (!pairs.length) return Promise.resolve({ ok: true, applied: 0 });
      return enqueue(() => native.shell({ action: 'batch', values: pairs.join(';') }));
    },

    /** 桌面图标 / 文件名显示 / 任务栏按钮：写 HKCU\...\Explorer\Advanced */
    applyDesktopIcons() {
      if (!native) return Promise.resolve({ ok: false, error: 'web' });
      const s = Store.state.settings;
      const pairs = [];
      for (const k of Object.keys(DESKTOP_VALUE)) {
        if (s[k] === undefined) continue;
        pairs.push(`${DESKTOP_KEYS[k]}=${DESKTOP_VALUE[k](s[k] === true)}`);
      }
      if (!pairs.length) return Promise.resolve({ ok: true, applied: 0 });
      return enqueue(() => native.shell({ action: 'batch', values: pairs.join(';') }));
    },

    /** v1.0.20：桌面图标整套样式（大小 / 间距 / 自动排列 / 隐藏扩展名 / 隐藏图标）。
        spacing：compact 60px · standard 75px（系统默认）· wide 100×90px；
        hideExt=true 表示隐藏扩展名（HideFileExt=1）。方案应用与「桌面图标」页共用。 */
    applyDeskStyle(desk = {}, { quiet = true } = {}) {
      if (!native) return Promise.resolve({ ok: false, error: 'web' });
      const d = desk || {};
      const size = ['large', 'medium', 'small'].includes(d.size) ? d.size : 'medium';
      const spacing = ['compact', 'standard', 'wide'].includes(d.spacing) ? d.spacing : 'standard';
      const pairs = [`size=${size}`, `spacing=${spacing}`];
      if (d.autoArrange !== undefined) pairs.push(`arrange=${d.autoArrange ? 1 : 0}`);
      if (d.hideExt !== undefined) pairs.push(`ext=${d.hideExt ? 1 : 0}`);
      if (d.hideIcons !== undefined) pairs.push(`icons=${d.hideIcons ? 1 : 0}`);
      return enqueue(() => native.shell({ action: 'deskstyle', values: pairs.join(';') }));
    },

    restoreDeskStyle() {
      if (!native) return Promise.resolve({ ok: false, error: 'web' });
      return enqueue(() => native.shell({ action: 'deskstylerestore' }));
    },

    /** 一次性同步全部设置（启动、切换方案、改开关后调用） */
    async apply({ quiet = true, layout = true, menu = true } = {}) {
      if (!native) return { ok: false, error: 'web' };
      const sh = this.shell();
      let tb = null, lay = null, sm = null;
      if ((sh.taskbar || 'off') !== 'off' || sh._applied) tb = await this.applyTaskbar();
      if (layout && sh.autoApply !== false) lay = await this.applyLayout({ quiet });
      if (menu) sm = await this.applyStartMenuAll({ quiet });
      return {
        ok: !(tb && tb.ok === false) && !(lay && lay.ok === false),
        taskbar: tb,
        layout: lay,
        menu: sm
      };
    },

    markOn() {
      const sh = this.shell();
      if (sh.taskbar !== 'off' && !sh._applied) {
        sh._applied = true;
        Store.save();
      }
    },

    /* ---------------- 查询 ---------------- */
    /** 系统是不是深色（AppsUseLightTheme = 0）。
        v1.0.13：应用内的深色不再跟着「风格预设」走，改为读系统真实值 ——
        预设只管软件自己长什么样，不替用户改 Windows。 */
    sysDark() {
      const st = this.state;
      if (!st || !st.ok) return false;
      if (st.appsLight === 0 || st.appsLight === 1) return st.appsLight === 0;
      return false;
    },

    async probe() {
      if (!native) {
        this.state = { ok: false, error: 'web' };
        this.paintState();
        return this.state;
      }
      const r = await native.shell({ action: 'get' });
      this.state = r && r.ok ? r : null;
      this.paintState();
      return r;
    },

    paintState() {
      const tag = document.getElementById('shState');
      if (!tag) return;
      const st = this.state;
      const en = I18N.lang() === 'en-US';
      if (!this.available) {
        tag.textContent = en ? 'Preview only' : '仅预览';
        tag.className = 'tag muted-tag';
      } else if (st && st.ok) {
        tag.textContent = `${en ? 'Win' : 'Win'} ${st.build || ''} · ${en ? 'connected' : '已连接'}`.replace(/\s+/g, ' ').trim();
        tag.className = 'tag';
      } else if (!st) {
        tag.textContent = en ? 'Checking…' : '检测中…';
        tag.className = 'tag muted-tag';
      } else {
        tag.textContent = en ? 'Not connected' : '未连接';
        tag.className = 'tag warn-tag';
      }
    },

    /* ---------------- 动作 ---------------- */
    async power(action) {
      if (!native) return { ok: false, error: 'web' };
      return native.shell({ action: 'power', power: action });
    },

    async restartExplorer() {
      if (!native) return { ok: false, error: 'web' };
      /* shell.ps1 会等新的 explorer / 任务栏窗口起来后再返回（最多约 12 秒） */
      const r = await native.shell({ action: 'restart' });
      /* explorer 重启后 tap.dll 注入与开始菜单监听都会丢，缓存清零以便重挂 */
      this._tbClear = false;
      this._tbWatching = false;
      this._tbWatchKey = null;
      this._watching = false;
      this._watchKey = null;
      setTimeout(() => this.probe(), 1200);
      return r || { ok: true, restarted: true };
    },

    async forceTransparency() {
      if (!native) return { ok: false, error: 'web' };
      return native.shell({ action: 'transparency' });
    },

    /* ---------------- Windows 系统外观同步 ----------------
       「外观与风格」以前只改本应用，Windows 那边一点没动。
       这里把明暗、强调色、透明效果真正写进系统。 */

    /** 系统明暗：mode = light | dark（写 AppsUseLightTheme + SystemUsesLightTheme） */
    applyWinTheme(mode) {
      if (!native) return Promise.resolve({ ok: false, error: 'web' });
      const m = mode === 'dark' ? 'dark' : 'light';
      return enqueue(() => native.shell({ action: 'appstheme', mode: m }));
    },

    /** 系统强调色：写 DWM AccentColor / ColorizationColor / 开始菜单高亮 */
    applyWinAccent(color) {
      if (!native) return Promise.resolve({ ok: false, error: 'web' });
      if (!/^#[0-9a-fA-F]{6}$/.test(String(color || ''))) {
        return Promise.resolve({ ok: false, error: 'bad-color' });
      }
      return enqueue(() => native.shell({ action: 'accent', color }));
    },

    /** 系统透明效果：EnableTransparency = 1（任务栏/开始菜单要有透明必须先开） */
    enableTransparency() {
      if (!native) return Promise.resolve({ ok: false, error: 'web' });
      return enqueue(() => native.shell({ action: 'transparency' }));
    },

    /* ---------- v1.0.19：整机风格（标题栏着色 / DWM 即时重绘 / 壁纸 / 可靠重启） ---------- */
    /** 标题栏和窗口边框是否随强调色着色（ColorPrevalence） */
    applyColorPrev(on) {
      if (!native) return Promise.resolve({ ok: false, error: 'web' });
      return enqueue(() => native.shell({ action: 'colorprev', on: !!on }));
    },

    /** 让已经打开的所有窗口立刻换明暗 / 标题栏颜色（DwmSetWindowAttribute） */
    refreshDwmWindows({ mode, caption } = {}) {
      if (!native) return Promise.resolve({ ok: false, error: 'web' });
      const o = { action: 'dwm' };
      if (mode === 'light' || mode === 'dark') o.mode = mode;
      if (/^#[0-9a-fA-F]{6}$/.test(String(caption || ''))) o.caption = String(caption);
      return enqueue(() => native.shell(o));
    },

    /** 美化方案壁纸：key = mac | win | neon | macos，'restore' 还原原壁纸 */
    applySchemeWallpaper(key) {
      const sys = B && B.system;
      if (!sys || typeof sys.setWallpaper !== 'function') return Promise.resolve({ ok: false, error: 'web' });
      if (key === 'restore' || key === 'original') return sys.setWallpaper({ restore: true });
      return sys.setWallpaper({ key });
    },

    restoreWallpaper() {
      return this.applySchemeWallpaper('restore');
    },

    /* ---------- v1.0.21：图标美化 / 字体美化 ---------- */
    /** 图标美化桥是否可用（桌面版才有） */
    get canLook() { return !!lookBridge && !!native; },

    /** 读取图标美化现状：{arrow:'keep'|'off', redrawn, shape, plate, fit} */
    async getIconLook() {
      if (!lookBridge || !native) return { ok: false, error: 'web' };
      return lookBridge.icons({ action: 'state' });
    },

    /** 快捷方式箭头：off=true 去掉，false 还原 */
    applyIconArrow(off) {
      if (!lookBridge || !native) return Promise.resolve({ ok: false, error: 'web' });
      return lookBridge.icons({ action: 'arrow', remove: off === true });
    },

    /** 统一重绘桌面快捷方式图标：{shape, plate, fit, accent} */
    applyIconRedraw(opts = {}) {
      if (!lookBridge || !native) return Promise.resolve({ ok: false, error: 'web' });
      const o = {
        action: 'redraw',
        shape: opts.shape || 'rounded',
        plate: opts.plate || 'auto',
        fit: opts.fit || 'standard',
        accent: opts.accent || Store.state.settings.accent || '#0A84FF'
      };
      return lookBridge.icons(o);
    },

    /** 还原重绘过的快捷方式图标（恢复成原来的 IconLocation） */
    restoreIconRedraw() {
      if (!lookBridge || !native) return Promise.resolve({ ok: false, error: 'web' });
      return lookBridge.icons({ action: 'restore' });
    },

    /** 字体列表 / 现状 / 应用 / 还原 */
    async listFonts() {
      if (!lookBridge || !native) return { ok: false, error: 'web', fonts: [] };
      return lookBridge.fonts({ action: 'list' });
    },
    async getFontState() {
      if (!lookBridge || !native) return { ok: false, error: 'web' };
      return lookBridge.fonts({ action: 'state' });
    },
    applyFont({ family, size, smooth } = {}) {
      if (!lookBridge || !native) return Promise.resolve({ ok: false, error: 'web' });
      return lookBridge.fonts({ action: 'apply', family: family || 'system', size: size || 'standard', smooth: smooth || 'cleartype' });
    },
    restoreFont() {
      if (!lookBridge || !native) return Promise.resolve({ ok: false, error: 'web' });
      return lookBridge.fonts({ action: 'restore' });
    },

    /** 系统透明效果开关：关掉就是回到 Windows 默认 */
    setTransparency(on) {
      if (!native) return Promise.resolve({ ok: false, error: 'web' });
      return enqueue(() => native.shell({ action: on ? 'transparency' : 'transparencyoff' }));
    },

    /** 还原系统外观：强调色还原 + 透明效果关掉 */
    restoreWinLook() {
      if (!native) return Promise.resolve({ ok: false, error: 'web' });
      return enqueue(() => native.shell({ action: 'accentrestore' }))
        .then(r => enqueue(() => native.shell({ action: 'transparencyoff' })))
        .then(() => r);
    },

    async resetSystem() {
      if (!native) return { ok: false, error: 'web' };
      /* 先停常驻 watch：watch 进程带的是旧参数，每 4 秒无条件重刷一次，
         不先停的话「还原系统默认」之后材质会在几秒内自己长回来。 */
      await this.stopTaskbarWatch();
      const r = await native.shell({ action: 'reset' });
      /* 任务栏材质：连强调色一起还原成系统原本的值 */
      await enqueue(() => native.taskbar({ action: 'reset' }));
      /* 壁纸还原成第一次换方案之前的原壁纸 */
      try { await this.restoreWallpaper(); } catch (e) { /* 忽略 */ }
      this._tbClear = false;
      this.shell()._applied = false;
      this.shell().taskbar = 'off';
      Store.state.settings.activeWall = '';
      Store.save();
      return r;
    },

    /** 打开导入磁贴里的条目：url / path / app */
    openTarget(item) {
      if (!item) return;
      if (item.url && /^https?:\/\//i.test(item.url)) {
        if (B && B.openExternal) return B.openExternal(item.url);
        global.open(item.url, '_blank', 'noopener');
        return;
      }
      const target = item.path || item.app;
      if (!target) return;
      if (native && B.openPath) return B.openPath(target);
      UI.toast(I18N.lang() === 'en-US' ? 'Opening local apps needs the desktop app' : '打开本地应用需要桌面版', 'warn');
    }
  };

  global.Native = Native;
})(window);
