/* ============================================================
   quick 磁贴 —— 渲染与交互
   新增/修改磁贴请看同目录 README.md
   ------------------------------------------------------------
   以前这 6 个开关只翻一个本地布尔值：夜间模式只给 <html> 加个 class，
   勿扰模式只是让本应用不弹 toast，Wi-Fi / 蓝牙 / 飞行模式 / 投屏更是
   点了什么都不会发生 —— 看起来像系统开关，其实跟系统没关系。
   现在换成**每一个都真写 Windows** 的开关；
   确实需要管理员权限才能切换的那几项（无线网 / 蓝牙 / 飞行模式 / 夜间模式）
   移到磁贴的「快速设置」里，改成直达系统自己的设置页，不假装自己能改。
   ============================================================ */
(function () {
  'use strict';

  const global = window;

  const { $, $$, fmtSize, toast } = UI;
  const { head, kindIcon, sortFolder, downloadItem, ymOf, WEEK_ZH, WEEK_EN } = TileKit;

/* ---------------- 快捷开关 ----------------
   v1.0.8：Wi-Fi / 蓝牙改成真的开关（WinRT Radio + AsTask 包装，桌面程序可用），
   夜间模式换成真正会改屏幕色温的暖色滤镜浮层（系统夜间模式状态在 CloudStore
   二进制里，本机实测写入不生效；伽马表在部分驱动上被忽略）。 */
  const QUICK = [
    { k: 'dark', n: '深色模式', icon: '#i-moon' },
    { k: 'tb', n: '透明任务栏', icon: '#i-monitor' },
    { k: 'focus', n: '专注模式', icon: '#i-eye' },
    { k: 'wifi', n: 'Wi-Fi', icon: '#i-wifi' },
    { k: 'bt', n: '蓝牙', icon: '#i-bt' },
    { k: 'night', n: '夜间护眼', icon: '#i-sun' },
    { k: 'hideicons', n: '隐藏桌面图标', icon: '#i-pc' },
    { k: 'ext', n: '显示扩展名', icon: '#i-note' },
    { k: 'ctx', n: '磁贴层右键', icon: '#i-bell' }
  ];

  /* 专注模式是运行时状态（任务栏被隐藏），存在模块级 */
  let focusOn = false;
  /* 无线电真实状态（异步拉取，拿不到就当关着） */
  let radios = { wifi: false, bt: false, ready: false };

  const quick = {
    label: '快捷开关', icon: '#i-bolt', w: 2, h: 1,

    /** 读真实状态 —— 亮着 = 现在就是这个状态 */
    states() {
      const s = Store.state.settings;
      const sh = s.shell || {};
      return {
        dark: s.winTheme === 'dark',
        tb: (sh.taskbar || 'off') !== 'off',
        focus: focusOn,
        wifi: radios.wifi,
        bt: radios.bt,
        night: s.eyeCare === true,
        hideicons: s.winHideIcons === true,
        ext: s.winExt === true,
        ctx: s.surfaceCtx !== false
      };
    },

    /** 拉一次真实的无线电状态（Wi-Fi / 蓝牙） */
    async syncRadios() {
      const B = global.InfiniteDeskBridge;
      if (!B || !B.system || typeof B.system.radios !== 'function') return;
      try {
        const r = await B.system.radios();
        if (!r || !r.ok) return;
        const pick = k => (r.radios || []).find(x => String(x.kind).toLowerCase().startsWith(k));
        const w = pick('wifi');
        const b = pick('bluetooth');
        radios = { wifi: !!(w && w.on), bt: !!(b && b.on), ready: true };
        if (global.Tiles) Tiles.refreshTile('quick');
      } catch (e) { /* 拿不到就维持原样 */ }
    },

    render(t) {
      const st = this.states();
      const n = +t.qn || (t.h > 1 ? 6 : 4);
      const list = QUICK.slice(0, n);
      const on = list.filter(x => st[x.k]).length;
      /* 每帧渲染时顺手拉一次真实无线电状态（有节流，不会打满） */
      const now = Date.now();
      if (!this._lastSync || now - this._lastSync > 8000) {
        this._lastSync = now;
        setTimeout(() => { this.syncRadios(); }, 300);
      }
      return `
        ${head('#i-bolt', I18N.t('快捷功能'), `<span class="th-badge">${on}/${list.length}</span>`)}
        <div class="qgrid qn-${list.length}">
          ${list.map(x => `
            <button class="qt ${st[x.k] ? 'on' : ''}" data-q="${x.k}" title="${I18N.t(x.n)}">
              <span class="qt-ic"><svg class="ic"><use href="${x.icon}"/></svg></span>
              <span class="qt-n">${I18N.t(x.n)}</span>
            </button>`).join('')}
        </div>`;
    },

    bind(el, t) {
      /* 专注模式的真实状态由主进程推回来 */
      const br0 = global.InfiniteDeskBridge;
      if (br0 && typeof br0.onFocusState === 'function') {
        /* v1.0.26：以前这里每次重绘都直接订阅、从不退订。
           专注模式推一次状态 → N 个回调 → N 次 refreshTile → 又多 N 个回调，
           磁贴于是疯狂反复刷新。把退订函数交给 Tiles 统一回收。 */
        el.__tileOff = br0.onFocusState(msg => {
          focusOn = !!(msg && msg.hidden);
          if (el.isConnected) Tiles.refreshTile(t.id);
        });
      }

      el.addEventListener('click', async e => {
        const b = e.target.closest('[data-q]');
        if (!b) return;
        e.stopPropagation();
        const k = b.dataset.q;
        const s = Store.state.settings;
        const br = global.InfiniteDeskBridge;
        const nativeOk = global.Native && Native.available;
        const en = I18N.lang() === 'en-US';
        let ok = true;
        let msg = '';

        if (k === 'dark') {
          const next = s.winTheme === 'dark' ? 'light' : 'dark';
          s.winTheme = next;
          Store.save();
          /* 应用内的夜间滤镜跟着系统明暗走 */
          document.documentElement.classList.toggle('night', next === 'dark');
          if (nativeOk) {
            const r = await Native.applyWinTheme(next);
            ok = !!(r && r.ok !== false);
          }
          msg = (next === 'dark' ? (en ? 'Dark mode on' : '深色模式已开启') : (en ? 'Dark mode off' : '深色模式已关闭'));
        } else if (k === 'tb') {
          const sh = Native.shell();
          const next = (sh.taskbar || 'off') === 'off' ? 'clear' : 'off';
          sh.taskbar = next;
          Store.save();
          if (nativeOk) {
            const r = await Native.applyTaskbar();
            ok = !!(r && r.ok !== false);
          }
          msg = next === 'off'
            ? (en ? 'Taskbar restored' : '任务栏材质已恢复')
            : (en ? 'Transparent taskbar on' : '透明任务栏已开启');
        } else if (k === 'focus') {
          if (!br || !br.taskbar) { ok = false; msg = en ? 'Desktop version only' : '需要桌面版'; }
          else {
            const hide = !focusOn;
            const r = await br.taskbar({ action: hide ? 'hide' : 'show' });
            ok = !!(r && r.ok);
            focusOn = ok ? hide : focusOn;
            msg = ok
              ? (hide ? (en ? 'Taskbar hidden · press Esc' : '任务栏已隐藏 · 按 Esc 浮现') : (en ? 'Taskbar restored' : '任务栏已恢复'))
              : (en ? 'Failed' : '写入失败，可能被安全软件拦截');
          }
        } else if (k === 'wifi' || k === 'bt') {
          /* 真开关：走 WinRT Radio。Wi-Fi 断开会短暂掉网，蓝牙会断开外设，
             所以点之前先确认一次（用户主动点就不再多问，直接切）。 */
          if (!br || !br.system || typeof br.system.radioToggle !== 'function') {
            ok = false; msg = en ? 'Desktop version only' : '需要桌面版';
          } else {
            const target = radios[k];
            b.classList.add('busy');
            const r = await br.system.radioToggle({ app: k === 'wifi' ? 'wifi' : 'bluetooth', on: !target });
            b.classList.remove('busy');
            ok = !!(r && r.ok);
            if (ok) {
              radios[k] = !target;
              const name = k === 'wifi' ? (en ? 'Wi-Fi' : 'Wi-Fi') : (en ? 'Bluetooth' : '蓝牙');
              msg = name + (!target ? (en ? ' on' : ' 已开启') : (en ? ' off' : ' 已关闭'));
            } else {
              msg = (en ? 'Could not switch it (driver refused)' : '系统拒绝切换（驱动不支持）');
            }
          }
        } else if (k === 'night') {
          const next = s.eyeCare !== true;
          s.eyeCare = next;
          Store.save();
          if (br && br.system && typeof br.system.eyeCare === 'function') {
            const r = await br.system.eyeCare({ on: next, level: s.eyeLevel || 2 });
            ok = !!(r && r.ok);
          } else { ok = false; }
          msg = next ? (en ? 'Night filter on' : '夜间护眼已开启') : (en ? 'Night filter off' : '夜间护眼已关闭');
        } else if (k === 'hideicons' || k === 'ext') {
          /* 键名要映射到真正的设置项。
             以前直接写 s[k]（settings.hideicons / settings.ext），
             而系统里读的是 winHideIcons / winExt ——
             开关点了不亮，也根本没写进系统（典型的假开关）。 */
          const key = k === 'hideicons' ? 'winHideIcons' : 'winExt';
          s[key] = s[key] !== true;
          Store.save();
          if (nativeOk) {
            const r = await Native.applyDesktopIcons();
            ok = !!(r && r.ok !== false);
          } else { ok = false; }
          const name = k === 'hideicons' ? (en ? 'Hide desktop icons' : '隐藏桌面图标') : (en ? 'Show file extensions' : '显示文件扩展名');
          msg = ok ? (s[key] ? name + (en ? ' on' : '已开启') : name + (en ? ' off' : '已关闭'))
            : (en ? 'Desktop version only' : '需要桌面版写入系统');
        } else if (k === 'ctx') {
          s.surfaceCtx = s.surfaceCtx === false;
          Store.save();
          document.documentElement.dataset.surfaceCtx = s.surfaceCtx ? 'on' : 'off';
          if (global.Surface && Surface.applyCtxPolicy) Surface.applyCtxPolicy();
          msg = s.surfaceCtx
            ? (en ? 'Tile layer handles right-click' : '桌面磁贴层接管空白处右键')
            : (en ? 'Right-click back to Windows' : '桌面右键交还给 Windows');
        }

        Store.save();
        Tiles.refreshTile(t.id);
        if (msg) toast(msg, ok ? '' : 'warn');
      });
    }
  };

  /* 供磁贴菜单使用：需要管理员权限才能真切换的系统项，直达系统设置页 */
  global.QuickTile = quick;

  TileKit.define('quick', quick);
})();
