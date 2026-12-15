/* ============================================================
   panels.js — 搜索、磁贴市场、设置
   ============================================================ */
(function (global) {
  'use strict';

  const { $, $$, toast, fmtSize } = UI;
  const T = zh => (global.I18N ? I18N.t(zh) : zh);

  const PRESET_NAME = { mac: '浮岛玻璃', win: '原生圆角', min: '极简纸感', neon: '夜色霓虹' };
  const PRESET_CYCLE = ['mac', 'win', 'min', 'neon'];

  /* v1.0.12 任务栏三档：旧名 → 新名（off/blur/acrylic/clear 是 v1.0.11 的档位） */
  const TB_STYLE_MAP = {
    off: 'opaque', opaque: 'opaque',
    blur: 'translucent', translucent: 'translucent',
    acrylic: 'translucent', accent: 'translucent', clear: 'translucent',
    full: 'full'
  };
  const tbStyle = v => TB_STYLE_MAP[v] || 'opaque';

  const MARKET = [
    { type: 'weather', variant: 'glass', n: '时钟天气 · 玻璃', cat: 'weather', icon: '#i-sun', bg: 'linear-gradient(140deg,#93C5FD,#6366F1)', author: '官方', size: '1.2 MB', desc: '时钟 + 逐时天气' },
    { type: 'weather', variant: 'min', n: '天气 · 极简线条', cat: 'weather', icon: '#i-sun', bg: 'linear-gradient(140deg,#FDE68A,#F59E0B)', author: '社区 · Aki', size: '0.6 MB', desc: '低饱和 · 无衬底' },
    { type: 'weather', variant: 'neon', n: '天气 · 霓虹', cat: 'weather', icon: '#i-sun', bg: 'linear-gradient(140deg,#7DD3FC,#0284C7)', author: '社区 · Nori', size: '2.4 MB', desc: '深色 + 光晕' },
    { type: 'music', variant: 'cover', n: '音乐 · 封面歌词', cat: 'music', icon: '#i-music', bg: 'linear-gradient(140deg,#F472B6,#8B5CF6)', author: '官方', size: '1.8 MB', desc: '封面 + 滚动歌词 + 音源切换' },
    { type: 'music', variant: 'vinyl', n: '音乐 · 黑胶唱机', cat: 'music', icon: '#i-music', bg: 'linear-gradient(140deg,#4B5563,#111827)', author: '社区 · 唱片机', size: '3.1 MB', desc: '旋转唱片动效' },
    { type: 'trash', variant: 'glass', n: '垃圾箱 · 玻璃', cat: 'tool', icon: '#i-trash', bg: 'linear-gradient(140deg,#A5B4FC,#4F46E5)', author: '官方', size: '0.4 MB', desc: '拖入即删 · 到期自清' },
    { type: 'trash', variant: 'min', n: '垃圾箱 · 极简', cat: 'tool', icon: '#i-trash', bg: 'linear-gradient(140deg,#CBD5E1,#64748B)', author: '社区 · Plain', size: '0.2 MB', desc: '纯列表 · 零动效' },
    { type: 'archive', variant: 'glass', n: '解压缩 · 标准', cat: 'tool', icon: '#i-archive', bg: 'linear-gradient(140deg,#C4A6FF,#8B5CF6)', author: '官方', size: '0.9 MB', desc: '拖入压缩 / 拖入解压' },
    { type: 'archive', variant: 'min', n: '解压缩 · 紧凑', cat: 'tool', icon: '#i-archive', bg: 'linear-gradient(140deg,#A7F3D0,#059669)', author: '社区 · Zip', size: '0.5 MB', desc: '小尺寸 · 快捷投递' },
    { type: 'folder', variant: 'default', n: '文件夹磁贴', cat: 'tool', icon: '#i-folder', bg: 'linear-gradient(140deg,#FCD34D,#F59E0B)', author: '官方', size: '0.3 MB', desc: '任意尺寸 · 拖入归档' },
    { type: 'bigfolder', variant: 'glass', n: '大文件夹展板', cat: 'tool', icon: '#i-folder', bg: 'linear-gradient(140deg,#FDE68A,#D97706)', author: '官方', size: '0.5 MB', desc: '一屏陈列所有文件 · 点击即开 · 可折叠' },
    { type: 'sys', variant: 'ring', n: '系统 · 双环监控', cat: 'system', icon: '#i-cpu', bg: 'linear-gradient(140deg,#94A3B8,#334155)', author: '官方', size: '0.4 MB', desc: 'CPU / 内存' },
    { type: 'note', variant: 'paper', n: '便签', cat: 'tool', icon: '#i-note', bg: 'linear-gradient(140deg,#FDE68A,#F59E0B)', author: '官方', size: '0.3 MB', desc: '自动保存' },
    { type: 'toolbox', variant: 'glass', n: '实用工具箱', cat: 'tool', icon: '#i-tool', bg: 'linear-gradient(140deg,#5EEAD4,#0D9488)', author: '官方', size: '0.6 MB', desc: '16 个本地工具 · 文本/转换/图片/网络' },
    { type: 'toolbox', variant: 'neon', n: '工具箱 · 霓虹', cat: 'tool', icon: '#i-tool', bg: 'linear-gradient(140deg,#22D3EE,#7C3AED)', author: '社区 · Neon', size: '0.6 MB', desc: '深色玻璃 + 霓虹描边' },
    { type: 'calendar', variant: 'glass', n: '日历 · 月视图', cat: 'tool', icon: '#i-cal', bg: 'linear-gradient(140deg,#FDA4AF,#E11D48)', author: '官方', size: '0.4 MB', desc: '月视图 · 今天高亮 · 可翻月' },
    { type: 'calendar', variant: 'min', n: '日历 · 极简', cat: 'tool', icon: '#i-cal', bg: 'linear-gradient(140deg,#E2E8F0,#94A3B8)', author: '社区 · Plain', size: '0.2 MB', desc: '只留日期与星期' },
    { type: 'quick', variant: 'glass', n: '快捷开关', cat: 'system', icon: '#i-bolt', bg: 'linear-gradient(140deg,#7DD3FC,#2563EB)', author: '官方', size: '0.5 MB', desc: 'Wi-Fi / 蓝牙 / 夜间 / 勿扰' },
    { type: 'hub', variant: 'glass', n: '聚合面板', cat: 'tool', icon: '#i-grid', bg: 'linear-gradient(140deg,#C4B5FD,#7C3AED)', author: '官方', size: '0.6 MB', desc: '回收站 / 文件 / 待办 / 任务' }
  ];

  const SETTINGS_ITEMS = [
    { n: '界面语言', p: '设置 › 通用与启动 › 界面语言', sec: 'general' },
    { n: '开机自启', p: '设置 › 通用与启动 › 启动', sec: 'general' },
    { n: '桌面风格预设', p: '设置 › 外观与主题 › 桌面风格预设', sec: 'look' },
    { n: '强调色', p: '设置 › 外观与主题 › 强调色', sec: 'look' },
    { n: '磁贴透明度 / 圆角', p: '设置 › 外观与主题 › 材质', sec: 'look' },
    { n: '动态视频壁纸', p: '设置 › 壁纸 › 视频壁纸', sec: 'wall' },
    { n: '使用模式', p: '设置 › 桌面磁贴 › 使用模式', sec: 'tiles' },
    { n: '磁贴样式', p: '设置 › 桌面磁贴 › 磁贴样式', sec: 'tiles' },
    { n: '自动对齐网格', p: '设置 › 布局与整理 › 网格与对齐', sec: 'layout' },
    { n: '自动清理周期', p: '设置 › 布局与整理 › 垃圾箱保留', sec: 'layout' },
    { n: '音乐磁贴音源', p: '设置 › 音乐磁贴 › 音源名称', sec: 'music' },
    { n: '任务栏透明 / 亚克力', p: '设置 › 任务栏 › 任务栏材质', sec: 'taskbar' },
    { n: '任务栏自动隐藏', p: '设置 › 任务栏 › 任务栏材质', sec: 'taskbar' },
    { n: '任务栏图标靠左', p: '设置 › 任务栏 › 布局', sec: 'taskbar' },
    { n: '隐藏小组件按钮', p: '设置 › 任务栏 › 布局 › 高级', sec: 'taskbar' },
    { n: '开始菜单皮肤', p: '设置 › 开始菜单 › 基础', sec: 'startmenu' },
    { n: '开始菜单内容', p: '设置 › 开始菜单 › 高级 › 内容', sec: 'startmenu' },
    { n: '桌面图标大小', p: '设置 › 桌面图标 › 桌面图标（真实桌面）', sec: 'icons' },
    { n: '显示文件扩展名', p: '设置 › 桌面图标 › 桌面图标（真实桌面）', sec: 'icons' },
    { n: '恢复经典右键菜单', p: '设置 › 右键菜单 › Windows 右键菜单', sec: 'ctxmenu' },
    { n: '本应用右键菜单', p: '设置 › 右键菜单 › 本应用右键菜单', sec: 'ctxmenu' },
    { n: '极速索引', p: '设置 › 文件与解压 › 文件管理器', sec: 'files' },
    { n: '默认压缩格式', p: '设置 › 文件与解压 › 默认压缩格式', sec: 'files' },
    { n: '删除特效', p: '设置 › 动效 › 删除特效', sec: 'fx' },
    { n: '解压特效', p: '设置 › 动效 › 解压特效', sec: 'fx' },
    { n: '开始菜单毛玻璃', p: '设置 › 动效 › 启动器', sec: 'fx' },
    { n: '全屏沉浸', p: '设置 › 专注模式', sec: 'focus' },
    { n: '系统明暗 / 强调色', p: '设置 › 同步到 Windows', sec: 'win' },
    { n: '当前负载', p: '设置 › 性能与能力 › 当前负载', sec: 'perf' },
    { n: '运行中的能力', p: '设置 › 性能与能力 › 运行中的能力', sec: 'perf' },
    { n: '导入磁贴包', p: '设置 › 磁贴包 › 已导入的磁贴', sec: 'plugin' },
    { n: '许可协议与隐私', p: '设置 › 关于 › 法律信息', sec: 'about' }
  ];

  /** 一键外观方案：任务栏 + 布局 + 开始菜单一起改
   *  注意：推荐区只由 smRec 一个设置说了算（Start_IrisRecommendations 是
   *  开始菜单的键，任务栏布局再写一遍会和开始菜单互相覆盖）。 */
  const SHELL_PLANS = {
    mac: { taskbar: 'full', tbAlpha: 8, tbTint: 'light', align: 'center', iconSize: 'default', search: 'icon', widgets: 'off', taskview: 'off', smRec: false, lnSkin: 'glass' },
    win: { taskbar: 'translucent', tbAlpha: 45, tbTint: 'auto', align: 'center', iconSize: 'default', search: 'box', widgets: 'on', taskview: 'on', smRec: true, lnSkin: 'classic' },
    min: { taskbar: 'full', tbAlpha: 0, tbTint: 'light', align: 'left', iconSize: 'small', search: 'hidden', widgets: 'off', taskview: 'off', smRec: false, lnSkin: 'min' }
  };

  const Panels = {
    /* ---------------- 主题应用 ---------------- */
    applyAll() {
      const s = Store.state.settings;
      document.documentElement.dataset.preset = s.preset;
      document.documentElement.dataset.fx = s.fxLevel || 'normal';
      document.documentElement.dataset.enter = s.fxEnter || 'rise';
      this.applyAccent(s.accent);
      document.documentElement.style.setProperty('--alpha', (s.alpha / 100).toFixed(2));
      document.documentElement.style.setProperty('--radius', s.radius + 'px');
      const dark = s.preset === 'neon';
      /* 应用内的夜间滤镜跟随「系统明暗」。
         v1.0.13：winTheme = auto 表示「不修改系统」，此时读 Windows 的真实值，
         而不是拿风格预设去猜（预设已经只管软件自己了）。 */
      const sysDark = global.Native && Native.sysDark ? Native.sysDark() : false;
      const appDark = s.winTheme === 'dark' || (s.winTheme !== 'light' && sysDark);
      document.documentElement.classList.toggle('night', appDark);
      /* 桌面图标大小（写系统 Shell 配置），其余图标外观类设置在 v113 改版时
         已经连同「假桌面」一起删掉了，CSS 作用的元素根本不存在，留着就是假开关。 */
      document.documentElement.dataset.iconSize = s.iconSize || 'default';
      /* 右键菜单 */
      document.documentElement.dataset.ctx = s.ctxMenu || 'modern';
      $$('[data-toggle]').forEach(sw => {
        const k = sw.dataset.toggle;
        if (k in s) sw.classList.toggle('on', !!s[k]);
      });
      $$('[data-set-toggle]').forEach(sw => {
        const k = sw.dataset.setToggle;
        sw.classList.toggle('on', s[k] !== false);
      });
      $$('[data-set]').forEach(g => {
        const k = g.dataset.set;
        $$('button', g).forEach(b => b.classList.toggle('on', b.dataset.v === s[k]));
      });
      $$('.preset').forEach(p => p.classList.toggle('active', p.dataset.preset === s.preset));
      $$('.sw').forEach(x => x.classList.toggle('active', x.dataset.c.toLowerCase() === s.accent.toLowerCase()));
      $$('[data-afmt]').forEach(b => b.classList.toggle('on', b.dataset.afmt === s.archiveFormat));
      $$('[data-ret]').forEach(b => b.classList.toggle('on', +b.dataset.ret === s.retention));
      /* 注意：必须限定 .seg，不能用 [data-fx]——<html> 上也挂着 data-fx，
         那样会匹配到整个文档，把所有按钮的 on 全部刷掉（开关点了不亮就是这个坑） */
      $$('.seg[data-fx]').forEach(g => {
        const k = g.dataset.fx;
        $$('button', g).forEach(b => b.classList.toggle('on', b.dataset.v === (s[k] || '')));
      });
      $$('[data-srcname]').forEach(inp => {
        const src = (Store.state.sources || []).find(x => x.k === inp.dataset.srcname);
        if (src && document.activeElement !== inp) inp.value = src.n;
      });
      $$('[data-lang]').forEach(b => b.classList.toggle('on', (s.lang || 'auto') === b.dataset.lang));
      this.paintShell();
      $('#stage')?.classList.toggle('ln-off', s.lnfx === false);
      const ar = $('#alphaRange'), rr = $('#radiusRange');
      if (ar) { ar.value = s.alpha; $('#alphaVal').textContent = s.alpha + '%'; }
      if (rr) { rr.value = s.radius; $('#radiusVal').textContent = s.radius + 'px'; }
      $('#stage')?.classList.toggle('video', !!s.video && !!$('#wpVideo')?.src);
      this.paintWall();
      this.paintWinSync();
      const mode = s.mode || 'desktop';
      document.documentElement.dataset.mode = mode;
      $$('#settings [data-mode]').forEach(b => b.classList.toggle('on', b.dataset.mode === mode));
      $('#desktop')?.classList.toggle('ws-mode', mode === 'inapp');
      if (global.Tiles) Tiles.mountAll();
      if ($('#schemeList')) this.paintSchemes();
    },

    /** 把 shell 设置画到控件上（不触发原生调用） */
    paintShell() {
      const sh = Store.state.settings.shell || {};
      $$('[data-shell]').forEach(g => {
        const k = g.dataset.shell;
        const cur = k === 'taskbar' ? tbStyle(sh[k] || 'off') : String(sh[k]);
        $$('button', g).forEach(b => b.classList.toggle('on', String(b.dataset.v) === cur));
      });
      $$('[data-shell-toggle]').forEach(sw => {
        const v = sh[sw.dataset.shellToggle];
        sw.classList.toggle('on', typeof v === 'boolean' ? v : v !== 'off');
      });
      $$('[data-shell-range]').forEach(r => {
        const v = sh[r.dataset.shellRange];
        r.value = v == null ? 25 : v;
      });
      $$('[data-shell-val]').forEach(v => {
        const n = sh[v.dataset.shellVal];
        v.textContent = (n == null ? 25 : n) + '%';
      });
      /* 系统集成：右键菜单模式 */
      $$('[data-sys]').forEach(g => {
        const cur = String((Store.state.settings.shell || {}).ctxMode || 'win11');
        $$('button', g).forEach(b => b.classList.toggle('on', b.dataset.v === cur));
      });
      const c = $('[data-shell-color]');
      if (c && global.Native) c.value = Native.tintHex(sh);
      document.documentElement.dataset.lnskin = sh.lnSkin || 'auto';
      this.paintSm();
      if (global.Native) Native.paintState();
    },

    /* ---------------- 开始菜单美化 ---------------- */

    /** 把 sm* 设置画到控件 + 预览上 */
    paintSm() {
      const sh = Store.state.settings.shell || {};
      $$('[data-sm]').forEach(g => {
        const k = g.dataset.sm;
        $$('button', g).forEach(b => b.classList.toggle('on', String(b.dataset.v) === String(sh[k])));
      });
      $$('[data-sm-toggle]').forEach(sw => {
        sw.classList.toggle('on', sh[sw.dataset.smToggle] !== false);
      });
      $$('[data-sm-range]').forEach(r => {
        const v = sh[r.dataset.smRange];
        r.value = v == null ? 62 : v;
      });
      $$('[data-sm-val]').forEach(v => {
        const n = sh[v.dataset.smVal];
        v.textContent = (n == null ? 62 : n) + '%';
      });
      $$('[data-sm-color]').forEach(c => {
        const k = c.dataset.smColor;
        const v = sh[k];
        if (/^#[0-9a-fA-F]{6}$/.test(v || '')) c.value = v;
        else if (k === 'smTint' && global.Native) c.value = Native.smTintHex();
      });
      this.paintSmPreview();
    },

    /** 预览：把设置换算成 CSS 变量，改一下就能立刻看到 */
    paintSmPreview() {
      const el = $('#smPrev');
      if (!el) return;
      const sh = Store.state.settings.shell || {};
      const dark = global.Native ? Native.smDark() : sh.smTheme === 'dark';
      const accent = (global.Native && Native.smAccentHex()) || Store.state.settings.accent || '#6C5CE7';
      const style = sh.smStyle || 'system';
      const pct = Math.max(0, Math.min(100, sh.smAlpha == null ? 62 : sh.smAlpha));
      const tint = (global.Native && Native.smTintHex()) || (dark ? '#141221' : '#F5F3FA');
      const rgb = this.hexRgb(tint);

      let alpha;
      if (style === 'system') alpha = dark ? 0.9 : 0.86;
      else if (style === 'opaque') alpha = 1;
      else if (style === 'clear') alpha = 0.05 + pct / 100 * 0.22;
      else alpha = 0.22 + pct / 100 * 0.68;

      const blur = style === 'system' ? 26 : style === 'opaque' ? 0 : Math.max(6, 44 - pct * 0.34);
      const radius = { default: '8px', small: '5px', large: '16px', none: '0px' }[sh.smCorner || 'default'];
      const bd = sh.smBorder;
      const border = bd === 'none' ? 'transparent'
        : /^#[0-9a-fA-F]{6}$/.test(bd || '') ? bd
          : (dark ? 'rgba(255,255,255,.14)' : 'rgba(255,255,255,.55)');

      el.style.setProperty('--sm-bg', `rgba(${rgb},${alpha.toFixed(2)})`);
      el.style.setProperty('--sm-ink', dark ? '#EDEBF5' : '#1b1a22');
      el.style.setProperty('--sm-sub', dark ? 'rgba(237,235,245,.58)' : 'rgba(27,26,34,.55)');
      el.style.setProperty('--sm-chip', dark ? 'rgba(255,255,255,.08)' : 'rgba(255,255,255,.62)');
      el.style.setProperty('--sm-line', dark ? 'rgba(255,255,255,.1)' : 'rgba(23,21,40,.08)');
      el.style.setProperty('--sm-accent', accent);
      el.style.setProperty('--sm-blur', blur + 'px');
      el.style.setProperty('--sm-radius', radius);
      el.style.setProperty('--sm-border', border);

      const rec = $('#smRecWrap');
      if (rec) rec.hidden = sh.smRec === false;

      const STYLE_NAME = {
        system: I18N.t('系统默认'), acrylic: I18N.t('亚克力'), blur: I18N.t('模糊'),
        clear: I18N.t('全透明'), opaque: I18N.t('纯色')
      };
      const name = $('#smPrevName');
      const tag = $('#smPrevTag');
      const hint = $('#smPrevHint');
      const en = I18N.lang() === 'en-US';
      if (tag) tag.textContent = dark ? I18N.t('深色') : I18N.t('浅色');
      if (name) {
        const cornerName = sh.smCorner === 'none' ? (en ? 'square' : '直角')
          : sh.smCorner === 'large' ? (en ? 'large radius' : '大圆角')
            : (en ? 'default radius' : '默认圆角');
        name.textContent = (STYLE_NAME[style] || I18N.t('系统默认')) + ' · ' + cornerName;
      }
      if (hint) {
        hint.textContent = sh.smAccent === 'off'
          ? (en ? 'Accent stays as the system has it. Preview updates live.' : '强调色保持系统原样；下面的选择会实时反映到预览。')
          : (en ? 'Accent follows your choice. Preview updates live.' : '强调色跟随你的选择；下面的选择会实时反映到预览。');
      }

      const specs = $('#smSpecs');
      if (specs) {
        const cornerName = sh.smCorner === 'none' ? (en ? 'Square' : '直角')
          : sh.smCorner === 'large' ? (en ? 'Large' : '大圆角')
            : sh.smCorner === 'small' ? (en ? 'Small' : '小圆角')
              : (en ? 'Default' : '默认');
        const borderName = sh.smBorder === 'none' ? (en ? 'None' : '无')
          : /^#[0-9a-fA-F]{6}$/.test(sh.smBorder || '') ? sh.smBorder
            : (en ? 'System' : '系统');
        const recName = [sh.smRecentApp !== false ? (en ? 'Apps' : '应用') : '',
          sh.smRec !== false ? (en ? 'Recommended' : '推荐') : '',
          sh.smRecentDoc !== false ? (en ? 'Documents' : '文档') : ''].filter(Boolean).join(' · ') || (en ? 'Off' : '关闭');
        const rows = [
          [en ? 'Material' : '材质', STYLE_NAME[style] || I18N.t('系统默认')],
          [en ? 'Strength' : '强度', (style === 'system' || style === 'opaque') ? '—' : pct + '%'],
          [en ? 'Corner' : '圆角', cornerName],
          [en ? 'Border' : '边框', borderName],
          [en ? 'Content' : '内容', recName]
        ];
        specs.innerHTML = rows.map(([k, v]) => `<li><span>${k}</span><b>${v}</b></li>`).join('');
      }
    },

    hexRgb(hex) {
      const h = String(hex || '').replace('#', '');
      if (h.length !== 6) return '245,243,250';
      return [0, 2, 4].map(i => parseInt(h.substr(i, 2), 16)).join(',');
    },

    /** 改一项后防抖推给系统，避免连续拖动时反复起进程 */
    pushSm() {
      clearTimeout(this._smT);
      this._smT = setTimeout(() => {
        if (global.Native && Native.available) Native.applyStartMenuAll();
      }, 420);
    },

    async resetSm() {
      const sh = Store.state.settings.shell;
      Object.assign(sh, {
        smTheme: 'auto', smAccent: 'off', smStyle: 'system', smAlpha: 62, smTint: 'auto',
        smCorner: 'default', smBorder: 'auto', smRec: true, smRecentApp: true, smRecentDoc: true
      });
      Store.save();
      this.paintSm();
      if (global.Native && Native.available) {
        await Native.resetStartMenu();
        await Native.applyStartMenuAll();
        toast('已恢复系统默认外观');
      } else {
        toast('已恢复默认设置（系统效果需在桌面版生效）', 'warn');
      }
    },

    /** 改完某一项后，按类别决定调哪个原生接口 */
    applyShell(key, force = false) {
      if (!global.Native) return;
      if (!Native.available) {
        if (!this._webHinted) {
          this._webHinted = true;
          toast(I18N.lang() === 'en-US'
            ? 'Saved. System changes apply in the desktop app.'
            : '设置已保存，系统效果需在桌面版生效', 'warn');
        }
        return;
      }
      if (['taskbar', 'tbAlpha', 'tbTint', 'tbSecondary'].includes(key)) Native.applyTaskbar(force);
      else if (key === 'tbAutoHide') Native.applyTaskbarAutoHide();
      else if (key === 'tbWatch') Native.syncTaskbarWatch();
      else if (['align', 'iconSize', 'search', 'merge', 'widgets', 'taskview', 'recommendations'].includes(key)) Native.applyLayout();
      if (key === 'lnSkin' && global.Launcher && $('#launcher').classList.contains('open')) {
        $('#launcher').dataset.skin = Launcher.skin();
      }
    },

    applyPlan(name) {
      if (name === 'reset') return this.resetShell();
      const plan = SHELL_PLANS[name];
      if (!plan) return;
      const sh = Store.state.settings.shell;
      Object.assign(sh, plan);
      Store.save();
      this.applyAll();
      const label = { mac: '仿 macOS', win: '原生增强', min: '极简' }[name];
      if (global.Native) {
        Native.apply({ layout: true }).then(r => {
          Native.probe();
          toast(r.ok ? `已套用方案 · ${label}` : `已套用方案 · ${label}（部分项被系统拦截）`, r.ok ? '' : 'warn');
        });
      } else {
        toast(`已套用方案 · ${label}`);
      }
    },

    async resetShell() {
      const sh = Store.state.settings.shell;
      Object.assign(sh, {
        taskbar: 'off', tbAlpha: 35, tbTint: 'auto', tbSecondary: true,
        align: 'center', iconSize: 'default', search: 'box',
        widgets: 'on', taskview: 'on', smRec: true
      });
      sh._applied = false;
      Store.save();
      this.applyAll();
      if (global.Native && Native.available) {
        await Native.resetSystem();
        toast('已还原系统任务栏外观');
      } else {
        toast('已还原默认设置');
      }
    },

    /** 把视频壁纸画到当前窗口：应用壁纸与 Windows 桌面层共用同一份设置 */
    applyWall() {
      const v = $('#wpVideo');
      if (!v) return;
      const s = Store.state.settings;
      const on = !!(s.video && s.wallPath);
      const wallURL = p => 'file:///' + encodeURI(String(p).replace(/\\/g, '/'))
        .replace(/#/g, '%23').replace(/\?/g, '%3F');
      if (on) {
        if (!v.src || v.dataset.wallPath !== s.wallPath) {
          v.src = wallURL(s.wallPath);
          v.dataset.wallPath = s.wallPath;
        }
        v.play().catch(() => {});
      } else {
        v.pause();
        if (v.src) { v.removeAttribute('src'); v.load(); }
        delete v.dataset.wallPath;
      }
      $('#stage')?.classList.toggle('video', on);
      document.body.classList.toggle('video-wall', on);
      /* 主窗口驱动独立壁纸窗口：视频由 Wallpaper Engine 式专属层渲染在
         桌面图标下方（surface / popup / 壁纸窗口自己不驱动，避免重复建窗） */
      const qs0 = new URLSearchParams(location.search);
      if (!qs0.has('surface') && !qs0.has('popup') && !qs0.has('wallplayer')) {
        const B2 = global.InfiniteDeskBridge;
        if (B2 && B2.wall && B2.wall.set) B2.wall.set(on, s.wallPath);
      }
      /* 视频壁纸渲染在桌面层：开关或换片后同步桌面层自动开关 */
      if (global.Surface && Surface.syncAuto) Surface.syncAuto();
    },

    /** 视频壁纸那行的状态文案（当前选了哪个文件） */
    paintWall() {
      const s = Store.state.settings;
      const box = $('#wpPath');
      if (box) {
        const p = s.wallPath || '';
        box.textContent = p ? p : '还没有选择视频文件';
        box.classList.toggle('has-file', !!p);
        box.title = p || '';
      }
      const sw = $('[data-toggle="video"]');
      /* 没选文件时开关不点亮：否则用户点亮了开关却什么也没发生，
         以为坏了 —— 之前就是这样，是个「看起来生效、其实没生效」的假开关。 */
      if (sw) sw.classList.toggle('on', s.video === true && !!s.wallPath);
      const wp = $('#wpVideo');
      if (wp) wp.style.display = (s.video && s.wallPath) ? '' : 'none';
    },

    applyAccent(hex) {      const r = parseInt(hex.slice(1, 3), 16), g = parseInt(hex.slice(3, 5), 16), b = parseInt(hex.slice(5, 7), 16);
      const light = `rgb(${Math.round(r + (255 - r) * .28)},${Math.round(g + (255 - g) * .28)},${Math.round(b + (255 - b) * .28)})`;
      const root = document.documentElement.style;
      root.setProperty('--accent', hex);
      root.setProperty('--accent-2', light);
      root.setProperty('--accent-soft', `rgba(${r},${g},${b},0.12)`);
    },

    toggleSetting(key) {
      const s = Store.state.settings;
      /* 视频壁纸：没选文件时开关点了也没用（开了什么都不会发生），
         直接把文件选择框叫出来，比让用户以为开关坏了强。 */
      if (key === 'video' && !s.wallPath) {
        $('#wpPick')?.click();
        return;
      }
      s[key] = !s[key];
      Store.save();
      $$(`[data-toggle="${key}"]`).forEach(sw => sw.classList.toggle('on', !!s[key]));
      this.applyAll();
      this.applyWall();
      const names = { snap: '自动对齐', video: '视频壁纸', lnfx: '启动器毛玻璃' };
      toast(`${names[key] || key} 已${s[key] ? '开启' : '关闭'}`);
    },

    /** Win10 经典右键 ↔ Win11 新式：写注册表 + 询问重启资源管理器 */
    async toggleClassicCtx() {
      const s = Store.state.settings;
      if (!s.shell) s.shell = {};
      const sh = s.shell;
      sh.ctxMode = sh.ctxMode === 'win10' ? 'win11' : 'win10';
      Store.save();
      $$('[data-sys]').forEach(g => $$('button', g).forEach(b => b.classList.toggle('on', b.dataset.v === sh.ctxMode)));
      if (!global.Native || !Native.available) return toast(I18N.t('系统右键菜单需要桌面版'), 'warn');
      const r = await Native.applyContextMenu();
      if (r && r.ok) {
        const go = await UI.confirm({
          title: I18N.t('重启资源管理器'),
          message: I18N.t('已写入注册表。重启资源管理器后生效，现在重启吗？')
        });
        if (go) {
          await Native.restartExplorer();
          toast(I18N.t('资源管理器已重启，右键菜单已切换'));
        } else {
          toast(I18N.t('已写入注册表，重启资源管理器后生效'), '');
        }
      } else {
        toast(I18N.t('写入失败，可能被安全软件拦截'), 'warn');
      }
    },

    /** 「同步到 Windows 系统」这组控件的状态 */
    paintWinSync() {
      const s = Store.state.settings;
      $$('[data-look]').forEach(g => {
        const k = g.dataset.look;
        $$('button', g).forEach(b => b.classList.toggle('on', b.dataset.v === (s[k] || 'auto')));
      });
      const wt = $('[data-look-toggle="winTransparency"]');
      if (wt) wt.classList.toggle('on', s.winTransparency !== false);
      /* 桌面图标 / 任务栏按钮那组开关 */
      $$('[data-win-toggle]').forEach(sw2 => {
        const k = sw2.dataset.winToggle;
        sw2.classList.toggle('on', s[k] === true);
      });
    },

    /** v1.0.15：把一套桌面风格方案真正下发到整个 Windows 桌面。
        覆盖用户选的：系统强调色 / 明暗主题 / 开始菜单 / 任务栏外观 /
        桌面图标 / 右键样式 / Dock（启动器皮肤）。全部只写 HKCU，可随时切回。 */
    async applySystemScheme(sc) {
      if (!global.Native || !Native.available) return { ok: false, error: 'web' };
      const sys = (sc && sc.system) || (sc && sc.snap && sc.snap.system) || {};
      const s = Store.state.settings;
      const out = {};
      try {
        /* 1) 系统明暗主题 */
        const theme = sys.winTheme || s.winTheme || 'auto';
        if (theme === 'light' || theme === 'dark') out.theme = await Native.applyWinTheme(theme);
        /* 2) 系统强调色 + DWM 着色 */
        const accent = sys.accent || s.accent;
        if (accent && (sys.winAccent === 'app' || s.winAccent === 'app')) {
          out.accent = await Native.applyWinAccent(accent);
        }
        /* 3) 透明效果（任务栏/开始菜单材质前置条件） */
        out.transparency = await Native.enableTransparency();
        /* 4) 任务栏材质 + 布局（对齐/图标大小/搜索框/小组件/任务视图/合并） */
        out.taskbar = await Native.applyTaskbar();
        out.layout = await Native.applyLayout({ quiet: true });
        /* 5) 开始菜单（皮肤 / 材质 / 明暗 / 强调色 / 推荐区） */
        out.menu = await Native.applyStartMenuAll({ quiet: true });
        /* 6) 右键样式（win11 新式 / win10 经典） */
        out.ctx = await Native.applyContextMenu();
        /* 7) 桌面图标大小 */
        out.icons = await Native.applyDesktopIcons();
      } catch (e) {
        return { ok: false, error: String(e && e.message || e), ...out };
      }
      return { ok: true, ...out };
    },

    /** 把「同步到 Windows」页的设置写给系统：明暗 / 强调色 / 透明效果。
        v1.0.13：这一页的每一项都是用户明确点的；风格预设不再触发这里。 */
    async pushWinSync() {
      if (!global.Native || !Native.available) return { ok: false, error: 'web' };
      const s = Store.state.settings;
      const out = {};
      /* 明暗：auto = 不动系统（以前是「跟随应用预设」，等于点预设就改系统） */
      const theme = s.winTheme || 'auto';
      if (theme === 'light' || theme === 'dark') out.theme = await Native.applyWinTheme(theme);
      /* 强调色 */
      if ((s.winAccent || 'off') === 'app') {
        out.accent = await Native.applyWinAccent(s.accent || '#6C5CE7');
      }
      /* 透明效果 */
      if (s.winTransparency !== false) out.transparency = await Native.enableTransparency();
      return { ok: true, ...out };
    },

    /* ---------------- 美化方案记忆 ---------------- */
    paintSchemes() {
      const cur = $('#schemeCurrent');
      const list = $('#schemeList');
      if (!cur || !list) return;
      const active = Store.state.settings.activeScheme;
      const activeSc = Store.getScheme(active);
      cur.innerHTML = `<div class="scheme-now">
        <svg class="ic"><use href="#i-palette"/></svg>
        <div><b>${activeSc ? this.esc(activeSc.name) : T('未使用方案')}</b>
        <small>${activeSc ? T('当前方案') : T('把当前外观保存成一套方案，随时一键切换')}</small></div>
      </div>`;
      const schemes = Store.state.schemes || [];
      list.innerHTML = schemes.map(sc => {
        const snap = sc.snap || {};
        const system = sc.system || (snap.system) || {};
        const themeName = system.winTheme === 'dark' ? T('深色') : (system.winTheme === 'light' ? T('浅色') : '');
        const shell = system.shell || {};
        const dockName = shell.lnSkin === 'glass' ? T('玻璃Dock') : (shell.lnSkin === 'classic' ? T('经典Dock') : '');
        const chips = [themeName, T('任务栏'), T('开始菜单'), dockName].filter(Boolean);
        const thumbKey = sc.id === 'sch-macos' ? 'macos' : (snap.preset || 'mac');
        return `<div class="scheme-card${sc.id === active ? ' on' : ''}" data-scheme="${this.esc(sc.id)}">
          <div class="scheme-thumb sch-${this.esc(thumbKey)}"><span></span><span></span><span></span></div>
          <div class="scheme-info">
            <b>${this.esc(sc.name)} ${sc.builtin ? `<em>${T('内置方案')}</em>` : ''}</b>
            <small>${chips.map(c => this.esc(c)).join(' · ')}</small>
          </div>
          <div class="scheme-acts">
            <button class="ghost-btn" data-sch-apply="${this.esc(sc.id)}">${T('切换到此方案')}</button>
            <button class="icon-btn" data-sch-rename="${this.esc(sc.id)}" title="${T('重命名')}"><svg class="ic"><use href="#i-note"/></svg></button>
            ${!sc.builtin ? `<button class="icon-btn" data-sch-del="${this.esc(sc.id)}" title="${T('删除')}"><svg class="ic"><use href="#i-trash"/></svg></button>` : ''}
          </div>
        </div>`;
      }).join('');
    },

    esc(s) {
      return String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    },

    bindSchemes() {
      this.paintSchemes();
      $('#schemeSave')?.addEventListener('click', () => {
        const inp = $('#schemeName');
        let name = (inp && inp.value.trim()) || '';
        if (!name) name = T('我的方案') + ' ' + ((Store.state.schemes || []).length + 1);
        const sc = Store.saveScheme(name);
        if (inp) inp.value = '';
        this.paintSchemes();
        toast(T('方案已保存') + ' · ' + sc.name);
      });
      $('#schemeImport')?.addEventListener('click', () => {
        const inp = document.createElement('input');
        inp.type = 'file'; inp.accept = '.json,application/json';
        inp.onchange = async () => {
          const f = inp.files[0]; if (!f) return;
          try {
            const data = JSON.parse(await f.text());
            const sc = data.scheme || data;
            if (!sc || !sc.snap) throw new Error('bad');
            Store.state.schemes.push({
              id: 'sch-' + Date.now().toString(36), name: sc.name || T('导入的方案'),
              builtin: false, at: Date.now(), snap: sc.snap
            });
            Store.save(); this.paintSchemes(); toast(T('方案已导入'));
          } catch (e) { toast(T('方案已导入') + ' · 格式错误', 'warn'); }
        };
        inp.click();
      });
      $('#schemeExport')?.addEventListener('click', () => {
        const active = Store.getScheme(Store.state.settings.activeScheme);
        const data = active ? active : { name: T('我的方案'), snap: Store.snapshot() };
        const blob = new Blob([JSON.stringify({ scheme: data }, null, 2)], { type: 'application/json' });
        UI.saveBlob(blob, 'infinitedesk-scheme.json');
        toast(T('导出方案'));
      });
      const list = $('#schemeList');
      if (list) list.addEventListener('click', async e => {
        const apply = e.target.closest('[data-sch-apply]');
        if (apply) {
          const sc = Store.getScheme(apply.dataset.schApply);
          if (!sc) return;
          Store.applyScheme(sc.id);
          this.applyAll(); this.paintSchemes();
          /* v1.0.15：方案切换的是整个 Windows 桌面风格，把明暗 / 强调色 /
             任务栏 / 开始菜单 / 桌面图标 / 右键 / Dock 一起下发到系统。 */
          const sys = await this.applySystemScheme(sc);
          toast(T('方案已应用') + ' · ' + sc.name +
            (sys && sys.ok === false && sys.error === 'web' ? T('（当前为网页预览）') : ''));
          if (global.FX) FX.pulse(document.documentElement);
          return;
        }
        const ren = e.target.closest('[data-sch-rename]');
        if (ren) {
          const sc = Store.getScheme(ren.dataset.schRename); if (!sc) return;
          const name = await UI.prompt({ title: T('方案名称'), value: sc.name });
          if (name && Store.renameScheme(sc.id, name.trim())) { this.paintSchemes(); toast(T('重命名') + ' · OK'); }
          return;
        }
        const del = e.target.closest('[data-sch-del]');
        if (del) {
          const sc = Store.getScheme(del.dataset.schDel); if (!sc) return;
          if (sc.builtin) return toast(T('不能删除内置方案'), 'warn');
          const ok = await UI.confirm({
            title: T('删除方案'),
            message: T('删除') + ' · ' + sc.name + ' ?',
            danger: true
          });
          if (!ok) return;
          Store.deleteScheme(sc.id); this.applyAll(); this.paintSchemes();
          toast(T('方案已删除'));
        }
      });
    },

    cyclePreset() {
      const i = PRESET_CYCLE.indexOf(Store.state.settings.preset);
      const next = PRESET_CYCLE[(i + 1) % PRESET_CYCLE.length];
      Store.state.settings.preset = next;
      Store.save();
      this.applyAll();
      toast(`桌面风格 · ${PRESET_NAME[next]}`);
    },

    /* ---------------- 搜索 ---------------- */
    buildIndex() {
      const out = [];
      Store.state.tiles.forEach(t => {
        const d = Tiles.DEFS[t.type];
        const custom = t.type === 'custom' ? (Store.state.customTiles || []).find(c => c.id === t.def) : null;
        out.push({
          n: custom ? custom.name : (d ? d.label : t.type),
          p: `桌面磁贴 · ${t.w}×${t.h}`, t: 'tile', m: '磁贴', act: () => Panels.focusTile(t.id)
        });
      });
      this.marketList().forEach(m => out.push({ n: m.n, p: `磁贴商店 · ${m.author}`, t: 'market', m: m.size, act: () => Panels.openMarket() }));
      SETTINGS_ITEMS.forEach(s => out.push({ n: s.n, p: s.p, t: 'setting', m: '设置', act: () => Panels.openSettings(s.sec) }));
      (Store.state.trash || []).forEach(it => out.push({
        n: it.name, p: '垃圾箱 · ' + new Date(it.deletedAt).toLocaleString('zh-CN'), t: 'file', m: fmtSize(it.size),
        act: () => Panels.openTrashWindow()
      }));
      Object.keys(Store.state.folders).forEach(fid => {
        (Store.state.folders[fid] || []).forEach(it => out.push({
          n: it.name, p: '文件夹磁贴 · ' + (Store.state.tiles.find(t => t.id === fid)?.name || fid), t: 'file', m: fmtSize(it.size),
          act: () => Panels.openFolderWindow(fid)
        }));
      });
      return out;
    },

    searchHits: [], searchSel: 0, searchFilter: 'all', _appHits: [], fileHits: [], fileState: '',

    openSearch() {
      $('#searchOverlay').classList.add('open');
      const input = $('#searchInput');
      input.value = '';
      this.searchFilter = 'all';
      this._appHits = [];
      this.fileHits = [];
      this.fileState = '';
      $$('.chip').forEach(c => c.classList.toggle('active', c.dataset.filter === 'all'));
      this.renderSearch('');
      setTimeout(() => input.focus(), 60);
    },

    renderSearch(q) {
      const kw = q.trim().toLowerCase();
      const all = this.buildIndex();
      const hits = all.filter(it => {
        const okType = this.searchFilter === 'all' || it.t === this.searchFilter ||
          (this.searchFilter === 'app' && it.t === 'market');
        return okType && (!kw || (it.n + it.p).toLowerCase().includes(kw));
      }).slice(0, 40);
      this._appHits = hits;
      this.searchSel = 0;
      const files = (this.searchFilter === 'all' || this.searchFilter === 'file') ? this.fileHits : [];
      this.renderList(hits, files, kw);
      $('#searchStat').textContent = `命中 ${hits.length} 项 · 正在查全盘文件索引…`;
      this.queryFiles(q);
    },

    /** 文件命中区（Everything 式索引，异步追加，不打断输入） */
    async queryFiles(q) {
      const kw = String(q || '').trim();
      clearTimeout(this._fqT);
      const B = window.InfiniteDeskBridge;
      if (!kw || !B || !B.fs) { this.fileHits = []; this.fileState = ''; this.renderList(this._appHits, [], kw); return; }
      this._fqT = setTimeout(async () => {
        try {
          const st = await B.fs.indexStatus();
          if (!st || !st.exists || !st.count) {
            this.fileHits = [];
            this.fileState = 'no-index';
          } else {
            const r = await B.fs.query({ q: kw, limit: 30 });
            this.fileHits = (r && r.ok) ? r.items : [];
            this.fileState = 'ok';
            this._fileInfo = { total: r.total, indexed: r.indexed, ms: r.ms };
          }
        } catch (e) {
          this.fileHits = [];
          this.fileState = 'err';
        }
        const kw2 = ($('#searchInput').value || '').trim().toLowerCase();
        const files = (this.searchFilter === 'all' || this.searchFilter === 'file') ? this.fileHits : [];
        this.renderList(this._appHits, files, kw2);
      }, 160);
    },

    /** 高亮关键词 */
    hi(name, kw) {
      let out = this.esc(name);
      if (kw) {
        const idx = name.toLowerCase().indexOf(kw);
        if (idx >= 0) {
          out = this.esc(name.slice(0, idx)) + '<b>' + this.esc(name.slice(idx, idx + kw.length)) + '</b>' + this.esc(name.slice(idx + kw.length));
        }
      }
      return out;
    },

    renderList(hits, files, kw) {
      const list = $('#searchList');
      const B = window.InfiniteDeskBridge;
      const ICONS = { file: '#i-file', tile: '#i-sparkle', setting: '#i-gear', market: '#i-archive' };
      /* 文件条目包装成可执行动作：文件夹进文件管理器，文件用系统默认程序打开 */
      const fileItems = files.map(f => ({
        n: f.name, p: f.path, t: 'file', m: f.isDir ? T('文件夹') : fmtSize(f.size),
        act: () => {
          if (f.isDir && global.FileMgr) FileMgr.open(f.path);
          else if (B && B.fs) B.fs.open(f.path).then(r => {
            if (r && !r.ok) toast(T('没有打开成功') + ' · ' + (r.error || ''), 'warn');
          });
        }
      }));
      this.searchHits = hits.concat(fileItems);
      const appRows = hits.map((it, i) => `<div class="sr ${this.searchSel === i ? 'sel' : ''}" data-i="${i}">
          <span class="sr-ic ${it.t}"><svg class="ic"><use href="${ICONS[it.t] || '#i-file'}"/></svg></span>
          <div class="sr-main"><div class="sr-name">${this.hi(it.n, kw)}</div><div class="sr-path">${this.esc(it.p)}</div></div>
          <div class="sr-meta">${this.esc(it.m)}</div>
        </div>`).join('');
      const fileRows = fileItems.map((f, j) => {
        const i = hits.length + j;
        return `<div class="sr ${this.searchSel === i ? 'sel' : ''}" data-i="${i}">
          <span class="sr-ic file"><svg class="ic"><use href="${f.n && !(/\.[a-z0-9]+$/i.test(f.n)) ? '#i-folder' : '#i-file'}"/></svg></span>
          <div class="sr-main"><div class="sr-name">${this.hi(f.n, kw)}</div><div class="sr-path">${this.esc(f.p)}</div></div>
          <div class="sr-meta">${this.esc(f.m)}</div>
        </div>`;
      }).join('');

      let html = '';
      if (hits.length) html += `<div class="sr-group">${T('应用与设置')}</div>${appRows}`;
      if (fileRows.length) html += `<div class="sr-group">${T('计算机文件')}${this._fileInfo && this._fileInfo.total ? ` · ${this._fileInfo.total} ${T('个命中')}` : ''}</div>${fileRows}`;
      if (!html) {
        if (this.fileState === 'no-index' && kw) {
          html = `<div class="sr" data-act="buildindex">
            <span class="sr-ic setting"><svg class="ic"><use href="#i-bolt"/></svg></span>
            <div class="sr-main"><div class="sr-name">${T('建立全盘索引，让搜索覆盖计算机文件')}</div><div class="sr-path">${T('约 5–45 秒，之后搜索瞬时返回')}</div></div>
            <div class="sr-meta">${T('点此开始')}</div>
          </div>`;
        } else {
          html = `<div class="empty">${T('没有找到')}「${this.esc(kw || '')}」<br>${T('试试文件名的一部分，或切换分类')}</div>`;
        }
      }
      list.innerHTML = html;
      const total = hits.length + fileItems.length;
      const fi = this._fileInfo;
      $('#searchStat').textContent = kw
        ? (fi ? `命中 ${total} 项 · 文件索引 ${fi.indexed} 条 · ${fi.ms}ms` : `命中 ${total} 项`)
        : `应用内对象 ${this.buildIndex().length} 项 · 输入即搜计算机文件`;
    },

    moveSel(dir) {
      const rows = $$('#searchList .sr[data-i]');
      if (!rows.length) return;
      this.searchSel = (this.searchSel + dir + rows.length) % rows.length;
      rows.forEach((r, i) => r.classList.toggle('sel', i === this.searchSel));
      rows[this.searchSel].scrollIntoView({ block: 'nearest' });
    },

    runSearch(i) {
      const it = this.searchHits[i];
      if (!it) return;
      this.closeAll();
      it.act && it.act();
    },

    focusTile(id) {
      const el = document.querySelector(`.tile[data-id="${id}"]`);
      if (!el) return;
      el.animate([
        { boxShadow: '0 0 0 0 rgba(108,92,231,.55)' },
        { boxShadow: '0 0 0 10px rgba(108,92,231,0)' }
      ], { duration: 900, iterations: 2 });
    },

    /* ---------------- 磁贴市场 ---------------- */
    marketCat: 'all',
    _list: [],

    marketList() {
      const custom = (Store.state.customTiles || []).map(c => ({
        type: 'custom', defId: c.id, cat: 'mine', custom: true,
        n: c.name, icon: c.icon || '#i-sparkle',
        bg: `linear-gradient(140deg,${c.color},#241C46)`,
        author: c.author || (I18N.lang() === 'en-US' ? 'Imported' : '本地导入'),
        size: 'JSON', desc: c.desc || `${(c.items || []).length} 个入口`
      }));
      return [...MARKET, ...custom];
    },

    openMarket() {
      $('#market').classList.add('open');
      this.renderMarket();
    },

    isInstalled(m) {
      if (m.custom) return Store.state.tiles.some(t => t.type === 'custom' && t.def === m.defId);
      return Store.state.tiles.some(t => t.type === m.type && (t.variant || 'default') === m.variant);
    },

    renderMarket() {
      const list = this.marketList().filter(m =>
        this.marketCat === 'all' || m.cat === this.marketCat ||
        (this.marketCat === 'mine' && m.custom));
      this._list = list;
      $('#marketGrid').innerHTML = list.length ? list.map((m, i) => {
        const on = this.isInstalled(m);
        return `<div class="mcard ${m.custom ? 'mcard-custom' : ''}">
          <div class="mcard-prev" style="background:${m.bg}">
            <div class="mini"><svg class="ic"><use href="${m.icon}"/></svg></div>
            ${m.custom ? `<button class="mcard-rm" data-rm="${m.defId}" title="移除"><svg class="ic"><use href="#i-close"/></svg></button>` : ''}
          </div>
          <div class="mcard-body">
            <div class="mcard-name">${m.n}${m.custom ? '<span class="mcard-tag">导入</span>' : ''}</div>
            <div class="mcard-meta">${m.author} · ${m.size}</div>
            <div class="mcard-desc">${m.desc}</div>
            <button class="mcard-btn ${on ? 'installed' : ''}" data-i="${i}">${on ? '已添加' : '添加到桌面'}</button>
          </div>
        </div>`;
      }).join('') : `<div class="market-empty">
        <svg class="ic"><use href="#i-import"/></svg>
        <b>还没有导入的磁贴</b>
        <span>把 .json 清单或 .zip 磁贴包拖进这个面板，或点右上角「导入」</span>
      </div>`;
    },

    install(idx) {
      const m = this._list[idx];
      if (!m) return;
      if (this.isInstalled(m)) {
        toast('这个样式已经在桌面上了');
        return;
      }
      if (m.custom) {
        const c = (Store.state.customTiles || []).find(x => x.id === m.defId);
        if (!c) return;
        Desktop.addTile('custom', { def: c.id, w: c.w, h: c.h, name: c.name, desk: true });
        this.renderMarket();
        return;
      }
      const existing = Store.state.tiles.find(t => t.type === m.type);
      if (existing) {
        existing.variant = m.variant;
        Store.save();
        Tiles.mountAll();
        toast(`已应用样式 · ${m.n}`);
      } else {
        Desktop.addTile(m.type, { variant: m.variant, desk: true });
      }
      this.renderMarket();
    },

    async removeCustom(defId) {
      if (!defId) return;
      const ok = await UI.confirm({
        title: I18N.t('移除导入磁贴'),
        message: I18N.t('移除这个导入磁贴？桌面上的同款磁贴也会一起移除。'),
        danger: true
      });
      if (!ok) return;
      CustomTiles.removeDef(defId);
      this.renderMarket();
    },

    /* ---------------- 设置（设置式主界面：常驻，不弹窗） ---------------- */
    openSettings(sec = 'tiles') {
      this.switchSec(sec);
    },

    switchSec(sec) {
      const TITLE = {
        tiles: '桌面磁贴', layout: '布局与整理', wall: '壁纸', music: '音乐磁贴',
        look: '外观与主题', fx: '动效',
        taskbar: '任务栏', startmenu: '开始菜单', icons: '桌面图标',
        ctxmenu: '右键菜单', win: '同步到 Windows',
        files: '文件与解压', focus: '专注模式', perf: '性能与能力',
        schemes: '美化方案', plugin: '磁贴包', general: '通用与启动', about: '关于'
      };
      /* 1.0.9 之前是 10 个粗分类，老存档里可能存着被拆掉的名字 */
      const LEGACY = { shell: 'taskbar', system: 'files', dock: 'icons' };
      if (LEGACY[sec]) sec = LEGACY[sec];
      const tabs = $$('.set-tab');
      const host = tabs.find(t => t.dataset.sec === sec) || tabs[0];
      const cur = host ? host.dataset.sec : sec;
      tabs.forEach(t => t.classList.toggle('active', t === host));
      $$('.sec').forEach(s => { s.hidden = s.dataset.sec !== cur; });
      $('#setTitle').textContent = TITLE[cur] || '设置';
      $('.set-scroll').scrollTop = 0;
      if (cur === 'perf') this.renderPerf();
      if (cur === 'tiles') this.renderTileGallery();
      if ((cur === 'taskbar' || cur === 'startmenu') && global.Native) Native.probe();
      if (cur === 'plugin') this.renderPlugin();
      Store.state.settings.lastSec = cur;
      Store.save();
    },

    /** 磁贴样式画廊：列出已有磁贴，点一下直接放到 Windows 桌面 */
    renderTileGallery() {
      const box = $('#tileGallery');
      if (!box || !global.Tiles || !Tiles.DEFS) return;
      const ORDER = ['weather', 'music', 'calendar', 'note', 'quick', 'sys',
        'trash', 'folder', 'archive', 'toolbox', 'hub', 'ime', 'bigfolder'];
      /* 网格尺寸要和 Desktop 对齐，预览才是等比缩放的真实磁贴 */
      const gpx = n => n * 118 + (n - 1) * 16;
      box.innerHTML = ORDER.map(type => {
        const def = Tiles.DEFS[type];
        if (!def) return '';
        const w = def.w || 2, h = def.h || 2;
        const label = (global.T && T(def.label || type)) || def.label || type;
        const icon = def.icon || '#i-sparkle';
        return `<button class="tg-card" data-tg-add="${type}" title="${label} · 点击放到 Windows 桌面">
          <span class="tg-shot-wrap" data-w="${w}" data-h="${h}" data-type="${type}"></span>
          <span class="tg-name">${label}</span>
          <span class="tg-plus"><svg class="ic"><use href="#i-plus"/></svg></span>
        </button>`;
      }).join('');

      /* 画廊里画的是**真实磁贴**（缩放后的本体），不是占位图标：
         用户点之前就能看清这颗磁贴放上去到底长什么样。 */
      box.querySelectorAll('.tg-shot-wrap').forEach(wrap => {
        const type = wrap.dataset.type;
        const def = Tiles.DEFS[type];
        if (!def) return;
        const w = +wrap.dataset.w || 2, h = +wrap.dataset.h || 2;
        let html = '';
        try {
          html = Tiles.tileHTML({
            id: '__pv_' + type, type, col: 0, row: 0, w, h,
            variant: 'default', name: def.label || type,
            entry: 'pc', path: '', dir: ''
          });
        } catch (e) { html = ''; }
        if (!html) {
          /* 个别磁贴渲染需要真实数据，失败就退回占位图 */
          wrap.className = 'tg-shot-wrap';
          wrap.innerHTML = `<span class="tg-shot tgs-${type}">
            <svg class="ic tg-ic"><use href="${def.icon || '#i-sparkle'}"/></svg>
            <span class="tg-size">${w}×${h}</span></span>`;
          return;
        }
        const tw = gpx(w), th = gpx(h);
        const scale = Math.min(1, 104 / tw, 74 / th);
        wrap.className = 'tg-shot-wrap tg-real';
        wrap.innerHTML = `<span class="tg-real-in" style="--tg-scale:${scale.toFixed(3)}">${html}</span>
          <span class="tg-size">${w}×${h}</span>`;
        const tile = wrap.querySelector('.tile');
        if (tile) {
          tile.style.width = tw + 'px';
          tile.style.height = th + 'px';
          tile.style.left = '0px';
          tile.style.top = '0px';
          tile.classList.remove('enter');
        }
      });

      box.querySelectorAll('[data-tg-add]').forEach(b => {
        b.addEventListener('click', () => this.addTileToDesk(b.dataset.tgAdd));
      });
    },

    /** 画廊点击：磁贴直接落到 Windows 桌面 */
    addTileToDesk(type) {
      if (global.Library && Library.addToDesktop) return Library.addToDesktop(type);
      if (global.Desktop && Desktop.addTile) Desktop.addTile(type, { desk: true });
    },

    renderPlugin() {
      const box = $('#plugCustom');
      if (!box) return;
      const list = Store.state.customTiles || [];
      const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c =>
        ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
      const SIZES = ['1x1', '2x2', '3x3', '4x4', '2x3', '3x2'];

      box.innerHTML = list.length ? list.map(c => {
        const inst = (Store.state.tiles || []).find(t => t.type === 'custom' && t.def === c.id);
        const items = Array.isArray(c.items) ? c.items : [];
        const cur = (c.w || 2) + 'x' + (c.h || 2);
        const sizes = SIZES.includes(cur) ? SIZES : SIZES.concat([cur]);
        const onDesk = !!inst && inst.desk === true;
        return `<div class="plug-card${c.disabled ? ' off' : ''}" data-plug="${esc(c.id)}">
          <div class="plug-row">
            <span class="plug-ic" style="background:${esc(c.color || '#6C5CE7')}"><svg class="ic"><use href="${esc(c.icon || '#i-link')}"/></svg></span>
            <div class="plug-meta">
              <strong>${esc(c.name)}${c.disabled ? '<em class="plug-off-tag">已停用</em>' : ''}</strong>
              <small>${esc(c.author || '本地导入')} · v${esc(c.version || '1.0.0')} · ${items.length} 个入口${inst ? '' : ' · 桌面上没有这个磁贴'}</small>
            </div>
            <div class="plug-acts">
              <button class="ghost-btn" data-plug-toggle="${esc(c.id)}">${c.disabled ? '启用' : '停用'}</button>
              <button class="ghost-btn" data-plug-export="${esc(c.id)}">导出</button>
              <button class="ghost-btn" data-plug-remove="${esc(c.id)}">移除</button>
            </div>
          </div>
          <div class="plug-opts">
            <div class="plug-opt">
              <span>磁贴尺寸</span>
              <div class="seg inline tiny" data-plug-size="${esc(c.id)}">
                ${sizes.map(s => `<button data-v="${s}"${s === cur ? ' class="on"' : ''}>${s.replace('x', '×')}</button>`).join('')}
              </div>
            </div>
            <div class="plug-opt">
              <span>放到 Windows 桌面</span>
              <button class="switch${onDesk ? ' on' : ''}" data-plug-desk="${esc(c.id)}"><i></i></button>
            </div>
          </div>
          <div class="plug-items">
            ${items.length ? items.map((it, i) => `
              <label class="plug-item${it.off ? ' off' : ''}">
                <input type="checkbox" data-plug-item="${esc(c.id)}" data-i="${i}"${it.off ? '' : ' checked'}>
                <span class="pi-ic"><svg class="ic"><use href="${esc(it.icon || '#i-link')}"/></svg></span>
                <span class="pi-label">${esc(it.label)}</span>
                <span class="pi-target">${esc(it.url || it.path || it.app || '')}</span>
              </label>`).join('') : '<div class="plugin-empty">这个包没有条目</div>'}
          </div>
        </div>`;
      }).join('') : `<div class="plugin-empty">还没有导入的磁贴包，导入后会出现在这里和磁贴商店</div>`;

      const n = $('#plugCount');
      if (n) n.textContent = `${list.length} 个导入`;
      this.paintCaps();
    },

    /** 「运行中的能力」那四行：显示真实状态，不是写死的标签 */
    paintCaps() {
      const s = Store.state.settings;
      const set = (id, text, muted) => {
        const el = $(id);
        if (!el) return;
        el.textContent = text;
        el.classList.toggle('muted-tag', !!muted);
      };
      set('#capZip', '运行中');
      set('#capTrash', '运行中');
      const td = $('#capTrashDesc');
      if (td) td.textContent = s.retention ? `到期自动清理 · 保留 ${s.retention} 天` : '到期自动清理 · 永久保留';
      set('#capIndex', s.fmIndex ? '运行中' : '未启用', !s.fmIndex);
      const idesc = $('#capIndexDesc');
      if (idesc) idesc.textContent = s.fmIndex ? '内存索引 · 搜索即时命中' : '内存索引 · 没开索引时搜索走普通遍历';
      const hasWall = !!s.wallPath;
      set('#capVideo', hasWall ? (s.video ? '运行中' : '已关闭') : '未选择文件', !(hasWall && s.video));
      const vdesc = $('#capVideoDesc');
      if (vdesc) vdesc.textContent = hasWall ? (s.wallPath.split(/[\\/]/).pop() || '本地视频循环') : '本地视频循环 · 静音播放';
    },

    renderPerf() {
      const trashBytes = (Store.state.trash || []).reduce((s, i) => s + (i.size || 0), 0);
      const el = $('#perfReal');
      if (!el) return;
      el.innerHTML = `
        <div class="perf-card"><span>磁贴数量</span><strong>${Store.state.tiles.length}<small>个</small></strong><em>可视区域外自动暂停</em></div>
        <div class="perf-card"><span>垃圾箱占用</span><strong>${fmtSize(trashBytes).split(' ')[0]}<small>${fmtSize(trashBytes).split(' ')[1] || ''}</small></strong><em>${Store.state.trash.length} 个待清理文件</em></div>
        <div class="perf-card"><span>索引对象</span><strong>${this.buildIndex().length}<small>项</small></strong><em>内存索引 · 即时命中</em></div>`;
    },

    /* ---------------- 窗口 ---------------- */
    openPC() { FileMgr.open('root'); },

    openTrashWindow() {
      UI.openWin({
        title: '垃圾箱',
        items: Store.state.trash,
        actions: ['restore', 'del'],
        hint: '到期后自动清理，可在磁贴上调整周期'
      });
      window.onFileAction = (act, item) => {
        if (act === 'restore') Trash.restore(item.id);
        if (act === 'del') Trash.remove(item.id);
      };
    },

    openFolderWindow(fid) { FileMgr.open('tile:' + fid); },

    openTileWindow(t) {
      if (t.type === 'trash') return this.openTrashWindow();
      if (t.type === 'folder') return this.openFolderWindow(t.id);
      this.openSettings('tiles');
    },

    closeAll() {
      $('#searchOverlay').classList.remove('open');
      $('#market').classList.remove('open');
      $('#settings').classList.remove('open');
      $('#ctxmenu').classList.remove('open');
      $('#launcher')?.classList.remove('open');
      $('#lnPower')?.setAttribute('hidden', '');
      $('#tilepop')?.classList.remove('open');
      $('#toolwin')?.classList.remove('open');
      $('#tilelib')?.classList.remove('open');
      $('#wswin')?.classList.remove('open');
      $('#fmwin')?.classList.remove('open');
      UI.closeWin();
    },

    /* ---------------- 事件绑定 ---------------- */
    bind() {
      /* 搜索 */
      $('#searchInput').addEventListener('input', e => this.renderSearch(e.target.value));
      $('#searchInput').addEventListener('keydown', e => {
        if (e.key === 'ArrowDown') { e.preventDefault(); this.moveSel(1); }
        if (e.key === 'ArrowUp') { e.preventDefault(); this.moveSel(-1); }
        if (e.key === 'Enter') this.runSearch(this.searchSel);
      });
      $('#searchChips').addEventListener('click', e => {
        const c = e.target.closest('.chip');
        if (!c) return;
        $$('.chip').forEach(x => x.classList.remove('active'));
        c.classList.add('active');
        this.searchFilter = c.dataset.filter;
        this.renderSearch($('#searchInput').value);
      });
      $('#searchList').addEventListener('click', e => {
        const row = e.target.closest('.sr');
        if (!row) return;
        if (row.dataset.act === 'buildindex') {
          this.closeAll();
          if (global.FileMgr) FileMgr.buildIndex(false);
          return;
        }
        if (row.dataset.i !== undefined) this.runSearch(+row.dataset.i);
      });
      $('#searchOverlay').addEventListener('click', e => { if (e.target.id === 'searchOverlay') this.closeAll(); });

      /* 市场 */
      $('#marketTabs').addEventListener('click', e => {
        const t = e.target.closest('.tab');
        if (!t) return;
        $$('.tab').forEach(x => x.classList.remove('active'));
        t.classList.add('active');
        this.marketCat = t.dataset.cat;
        this.renderMarket();
      });
      $('#marketGrid').addEventListener('click', e => {
        const rm = e.target.closest('[data-rm]');
        if (rm) return this.removeCustom(rm.dataset.rm);
        const b = e.target.closest('[data-i]');
        if (b) this.install(+b.dataset.i);
      });
      $('#marketImport')?.addEventListener('click', () => TileImport.open());

      /* 导入磁贴：启用停用 / 尺寸 / 上桌面 / 逐条启停 / 导出 / 移除 */
      $('#plugCustom')?.addEventListener('click', async e => {
        const tg = e.target.closest('[data-plug-toggle]');
        if (tg) { CustomTiles.setDisabled(tg.dataset.plugToggle); return this.renderPlugin(); }
        const dsk = e.target.closest('[data-plug-desk]');
        if (dsk) { CustomTiles.setDesk(dsk.dataset.plugDesk); return this.renderPlugin(); }
        const sizeBtn = e.target.closest('[data-plug-size] button[data-v]');
        if (sizeBtn) {
          const g = sizeBtn.closest('[data-plug-size]');
          const [w, h] = sizeBtn.dataset.v.split('x').map(Number);
          CustomTiles.setSize(g.dataset.plugSize, w, h);
          return this.renderPlugin();
        }
        const ex = e.target.closest('[data-plug-export]');
        if (ex) return CustomTiles.exportDef(ex.dataset.plugExport);
        const rm = e.target.closest('[data-plug-remove]');
        if (rm) {
          const ok = await UI.confirm({
            title: I18N.t('移除导入磁贴'),
            message: I18N.t('移除这个导入磁贴？桌面上的同款磁贴也会一起移除。'),
            danger: true
          });
          if (!ok) return;
          CustomTiles.removeDef(rm.dataset.plugRemove);
          this.renderPlugin();
        }
      });
      $('#plugCustom')?.addEventListener('change', e => {
        const ck = e.target.closest('[data-plug-item]');
        if (!ck) return;
        CustomTiles.toggleItem(ck.dataset.plugItem, +ck.dataset.i, ck.checked);
        this.renderPlugin();
      });
      $('#plugTemplate')?.addEventListener('click', () => CustomTiles.template());

      /* 设置导航 */
      $$('.set-tab').forEach(t => t.addEventListener('click', () => this.switchSec(t.dataset.sec)));

      /* 预设 / 颜色 —— v1.0.13：预设与强调色只改本应用，绝不写 Windows。
         以前点一下预设就顺手把系统明暗 / 强调色 / 透明效果全写了，
         用户只是换个软件皮肤，整个 Windows 跟着变色。
         系统那一层现在只在「同步到 Windows」页里由用户明确操作。 */
      $('#presets').addEventListener('click', e => {
        const p = e.target.closest('.preset');
        if (!p) return;
        Store.state.settings.preset = p.dataset.preset;
        Store.save();
        this.applyAll();
        toast(`已应用预设 · ${PRESET_NAME[p.dataset.preset]}`);
      });
      $('#swatches').addEventListener('click', e => {
        const s = e.target.closest('.sw');
        if (!s) return;
        Store.state.settings.accent = s.dataset.c;
        Store.save();
        this.applyAll();
        toast('强调色已更新');
      });

      /* 滑杆 */
      $('#alphaRange')?.addEventListener('input', e => {
        Store.state.settings.alpha = +e.target.value;
        $('#alphaVal').textContent = e.target.value + '%';
        document.documentElement.style.setProperty('--alpha', (e.target.value / 100).toFixed(2));
        Store.save();
      });
      $('#radiusRange')?.addEventListener('input', e => {
        Store.state.settings.radius = +e.target.value;
        $('#radiusVal').textContent = e.target.value + 'px';
        document.documentElement.style.setProperty('--radius', e.target.value + 'px');
        Store.save();
      });

      /* 开关 */
      $$('[data-toggle]').forEach(sw => sw.addEventListener('click', () => this.toggleSetting(sw.dataset.toggle)));

      /* 布尔型枚举开关（data-set-toggle）：启用 / 停用 */
      $$('[data-set-toggle]').forEach(sw => sw.addEventListener('click', () => {
        const k = sw.dataset.setToggle;
        const s = Store.state.settings;
        s[k] = s[k] === false;
        Store.save();
        sw.classList.toggle('on', s[k] !== false);
        if (k === 'ctxEnabled' && global.Surface && Surface.applyCtxPolicy) Surface.applyCtxPolicy();
        toast((k === 'ctxEnabled' ? '本应用右键菜单' : k) + '已' + (s[k] !== false ? '开启' : '关闭'));
      }));

      /* 枚举型设置：外观预设 / 强调色 / 桌面图标大小 / 右键菜单外观 等 */
      $$('[data-set]').forEach(g => g.addEventListener('click', e => {
        const b = e.target.closest('button[data-v]');
        if (!b) return;
        const k = g.dataset.set;
        Store.state.settings[k] = b.dataset.v;
        Store.save();
        $$('button', g).forEach(x => x.classList.toggle('on', x === b));
        this.applyAll();
        /* Windows 任务栏本体的材质与强度，唯一的入口在「任务栏与开始菜单」；
           这里不再跨区去写 shell.taskbar / shell.tbAlpha —— 两个分区共用一个键
           会互相覆盖，改完一边另一边显示就串了。 */
        /* 桌面图标大小 → Windows Shell 配置 */
        if (k === 'iconSize') {
          if (!global.Native || !Native.available) return toast(I18N.t('桌面图标大小需要桌面版'), 'warn');
          /* 以前这里不 await 也不看返回值：写入被安全软件拦掉时，
             界面照样弹「已应用」，用户完全不知道没生效。 */
          window.InfiniteDeskBridge.shell({ action: 'deskicons', iconSize: b.dataset.v })
            .then(r => {
              toast(r && r.ok
                ? 'Windows 桌面图标：' + b.textContent.trim() + ' · 按 F5 刷新桌面生效'
                : I18N.t('写入失败，可能被安全软件拦截'), r && r.ok ? '' : 'warn');
            })
            .catch(() => toast(I18N.t('写入失败，可能被安全软件拦截'), 'warn'));
          return;
        }
        toast(k + ' · ' + (b.textContent.trim()));
      }));

      /* 系统集成：右键菜单 Win10 / Win11 切换 */
      $$('[data-sys]').forEach(g => g.addEventListener('click', async e => {
        const b = e.target.closest('button[data-v]');
        if (!b) return;
        if (!global.Native || !Native.available) return toast(I18N.t('系统右键菜单需要桌面版'), 'warn');
        const sh = Native.shell();
        sh.ctxMode = b.dataset.v;
        Store.save();
        $$('button', g).forEach(x => x.classList.toggle('on', x === b));
        const r = await Native.applyContextMenu();
        if (r && r.ok) {
          const go = await UI.confirm({
            title: I18N.t('重启资源管理器'),
            message: I18N.t('已写入注册表。重启资源管理器后生效，现在重启吗？')
          });
          if (go) {
            await Native.restartExplorer();
            toast(I18N.t('资源管理器已重启，右键菜单已切换'));
          } else {
            toast(I18N.t('已写入注册表，重启资源管理器后生效'), '');
          }
        } else {
          toast(I18N.t('写入失败，可能被安全软件拦截'), 'warn');
        }
      }));

      $('#ctxRestart')?.addEventListener('click', async () => {
        if (!global.Native || !Native.available) return toast(I18N.t('需在桌面版使用'), 'warn');
        const ok = await UI.confirm({
          title: I18N.t('重启资源管理器'),
          message: I18N.t('重启资源管理器会短暂关闭任务栏与桌面图标，桌面磁贴会自动挂回。确定继续？'),
          danger: true
        });
        if (!ok) return;
        await Native.restartExplorer();
        toast(I18N.t('资源管理器已重启'));
      });

      /* 开机自启：登录后 --hidden 启动到托盘，磁贴层自动恢复 */
      const swAuto = $('#swAutoStart');
      if (swAuto) {
        const BA = window.InfiniteDeskBridge;
        const refreshAuto = async () => {
          if (!BA || !BA.autostart) { swAuto.disabled = true; return; }
          try {
            const r = await BA.autostart.get();
            swAuto.classList.toggle('on', !!(r && r.openAtLogin));
          } catch (e) { swAuto.disabled = true; }
        };
        refreshAuto();
        swAuto.addEventListener('click', async () => {
          if (!window.InfiniteDeskBridge || !window.InfiniteDeskBridge.autostart) {
            return toast(I18N.t('开机自启需要桌面版'), 'warn');
          }
          const want = !swAuto.classList.contains('on');
          const r = await window.InfiniteDeskBridge.autostart.set(want);
          swAuto.classList.toggle('on', !!(r && r.ok && r.openAtLogin));
          toast(r && r.ok
            ? (r.openAtLogin ? I18N.t('已开启开机自启 · 登录后自动恢复磁贴层') : I18N.t('已关闭开机自启'))
            : I18N.t('设置失败'), r && r.ok ? '' : 'warn');
        });
      }

      /* 极速索引开关 */
      const swIdx = $('#swIndex');
      if (swIdx) {
        const paintIdx = () => swIdx.classList.toggle('on', !!Store.state.settings.fmIndex);
        paintIdx();
        swIdx.addEventListener('click', async () => {
          if (!Store.state.settings.fmIndex) {
            swIdx.classList.add('on');
            if (global.FileMgr) await FileMgr.buildIndex(false);
            paintIdx();
          } else {
            Store.state.settings.fmIndex = false;
            Store.save();
            paintIdx();
            toast(I18N.t('已关闭索引搜索（索引数据保留，可随时开启）'));
          }
        });
      }

      /* 专注模式：隐藏 Windows 任务栏，Esc / 再点一次恢复 */
      const swFocus = $('#swFocus');
      const bridge_onFocusState = () => {
        const b = window.InfiniteDeskBridge;
        return !!(b && typeof b.onFocusState === 'function');
      };
      if (swFocus) {
        const paintFocus = on => swFocus.classList.toggle('on', !!on);
        swFocus.addEventListener('click', async () => {
          const bridge = window.InfiniteDeskBridge;
          if (!bridge || !bridge.taskbar) return toast(I18N.t('需在桌面版使用'), 'warn');
          const hide = !swFocus.classList.contains('on');
          swFocus.classList.toggle('on', hide);
          const r = await bridge.taskbar({ action: hide ? 'hide' : 'show' });
          paintFocus(r && r.ok ? hide : false);
          toast(r && r.ok
            ? (hide ? I18N.t('任务栏已隐藏 · 按 Esc 浮现') : I18N.t('任务栏已恢复'))
            : I18N.t('写入失败，可能被安全软件拦截'), r && r.ok ? '' : 'warn');
        });
        if (bridge_onFocusState()) {
          window.InfiniteDeskBridge.onFocusState(msg => paintFocus(msg && msg.hidden));
        }
      }

      /* 美化方案 */
      this.bindSchemes();

      /* 垃圾箱周期：统一走 Trash.setRetention —— 它会按新周期重算
         已进回收站文件的到期时间；在设置里只改设置值的话，
         旧文件的到期时间还停在老周期上，同一个设置两个行为。 */
      $$('[data-ret]').forEach(b => b.addEventListener('click', () => {
        if (global.Trash && Trash.setRetention) {
          Trash.setRetention(+b.dataset.ret);
        } else {
          Store.state.settings.retention = +b.dataset.ret;
          Store.save();
        }
        $$('[data-ret]').forEach(x => x.classList.toggle('on', x === b));
      }));

      /* 压缩格式 */
      $$('[data-afmt]').forEach(b => b.addEventListener('click', () => {
        Store.state.settings.archiveFormat = b.dataset.afmt;
        Store.save();
        $$('[data-afmt]').forEach(x => x.classList.toggle('on', x === b));
        Archive.syncDefault();
        if (b.dataset.afmt !== 'zip') toast('7Z / RAR 需桌面端引擎，浏览器内以 ZIP 打包', 'warn');
      }));

      /* 语言 */
      $$('[data-lang]').forEach(b => b.addEventListener('click', () => {
        Store.state.settings.lang = b.dataset.lang;
        Store.save();
        $$('[data-lang]').forEach(x => x.classList.toggle('on', x === b));
        I18N.apply(document.body);
        Tiles.mountAll();
        this.renderMarket();
        if ($('#searchOverlay').classList.contains('open')) this.renderSearch($('#searchInput').value);
        toast(I18N.lang() === 'en-US' ? 'Language updated' : '界面语言已切换');
      }));

      /* 系统外观：任务栏材质 / 布局 / 开始菜单 */
      $$('[data-shell]').forEach(g => g.addEventListener('click', e => {
        const b = e.target.closest('button[data-v]');
        if (!b) return;
        const k = g.dataset.shell;
        const sh = Native.shell();
        sh[k] = k === 'taskbar' ? tbStyle(b.dataset.v) : b.dataset.v;
        /* v1.0.14：全透明走内置 SlimTB 注入，不再靠自动隐藏。
           显式点档位一律 force 重新注入，保证 explorer 重启后透明失效时点按钮能恢复。 */
        if (k === 'taskbar') {
          Store.save();
          this.paintShell();
          this.applyShell(k, true);
          /* 换回其它档时主动收掉全透明（还原 explorer 里的画刷） */
          if (sh[k] !== 'full' && global.Native && Native.available) Native.applyTaskbarAutoHide();
          return;
        }
        Store.save();
        this.paintShell();
        this.applyShell(k);
      }));

      $$('[data-shell-toggle]').forEach(sw => sw.addEventListener('click', () => {
        const k = sw.dataset.shellToggle;
        const sh = Native.shell();
        if (typeof sh[k] === 'boolean') sh[k] = !sh[k];
        else sh[k] = sh[k] === 'off' ? 'on' : 'off';
        Store.save();
        this.paintShell();
        this.applyShell(k);
      }));

      /* ---- 桌面图标 / 任务栏按钮：直接写系统注册表 ---- */
      $$('[data-win-toggle]').forEach(sw => sw.addEventListener('click', () => {
        const k = sw.dataset.winToggle;
        const s = Store.state.settings;
        s[k] = s[k] !== true;
        Store.save();
        this.paintWinSync();
        if (k === 'surfaceCtx') {
          /* 磁贴层右键接管是应用内行为，不写注册表 */
          document.documentElement.dataset.surfaceCtx = s[k] ? 'on' : 'off';
          if (global.Surface && Surface.applyCtxPolicy) Surface.applyCtxPolicy();
          toast(I18N.t(s[k] ? '桌面磁贴层会接管空白处右键' : '桌面右键交还给 Windows'));
          return;
        }
        if (!global.Native || !Native.available) {
          toast(I18N.t('这个开关需要桌面版写入系统'), 'warn');
          return;
        }
        Native.applyDesktopIcons().then(r => {
          toast(r && r.ok ? I18N.t('已写入系统设置') : I18N.t('写入失败，可能被安全软件拦截'),
            r && r.ok ? '' : 'warn');
        });
      }));

      /* ---- 外观与风格 → Windows 系统外观同步 ----
         v1.0.13 起没有「自动同步」开关：这一页的每一项都是用户明确点的，
         点了才写系统；风格预设不再连带写。 */
      $$('[data-look]').forEach(g => g.addEventListener('click', e => {
        const b = e.target.closest('button[data-v]');
        if (!b) return;
        const s = Store.state.settings;
        s[g.dataset.look] = b.dataset.v;
        Store.save();
        this.paintWinSync();
        this.pushWinSync();
      }));

      $('[data-look-toggle="winTransparency"]')?.addEventListener('click', () => {
        const s = Store.state.settings;
        s.winTransparency = s.winTransparency === false;
        Store.save();
        this.paintWinSync();
        if (s.winTransparency !== false) {
          if (global.Native && Native.available) Native.enableTransparency();
        } else if (global.Native && Native.available) {
          Native.setTransparency(false);
        }
      });

      $('#winApply')?.addEventListener('click', async () => {
        if (!global.Native || !Native.available) return toast(I18N.t('系统外观需要桌面版生效'), 'warn');
        toast(I18N.t('正在写入 Windows 设置…'));
        const r = await this.pushWinSync();
        const lay = await Native.apply({ quiet: true, menu: true });
        toast(r && lay && lay.ok ? I18N.t('已应用到 Windows 系统') : I18N.t('部分设置没写进去，可能被系统策略拦截'),
          r && lay && lay.ok ? '' : 'warn');
      });

      $('#winRestore')?.addEventListener('click', async () => {
        if (!global.Native || !Native.available) return toast(I18N.t('系统外观需要桌面版生效'), 'warn');
        const ok = await UI.confirm({
          title: I18N.t('还原系统外观'),
          message: I18N.t('把系统强调色、明暗、透明效果恢复成 Windows 默认值？'),
          danger: true
        });
        if (!ok) return;
        await Native.restoreWinLook();
        toast(I18N.t('系统外观已还原'));
      });

      let tbTimer = null;
      $$('[data-shell-range]').forEach(r => r.addEventListener('input', () => {
        const k = r.dataset.shellRange;
        Native.shell()[k] = +r.value;
        const v = $(`[data-shell-val="${k}"]`);
        if (v) v.textContent = r.value + '%';
        Store.save();
        clearTimeout(tbTimer);
        tbTimer = setTimeout(() => this.applyShell(k), 160);
      }));

      $('[data-shell-color]')?.addEventListener('input', e => {
        const k = e.target.dataset.shellColor;
        Native.shell()[k] = e.target.value;
        Store.save();
        this.paintShell();
        this.applyShell(k);
      });

      $$('[data-shell-plan]').forEach(b => b.addEventListener('click', () => this.applyPlan(b.dataset.shellPlan)));

      $$('[data-shell-power]').forEach(b => b.addEventListener('click', async () => {
        if (!global.Native || !Native.available) return toast('电源操作需要桌面版', 'warn');
        const r = await Native.power(b.dataset.shellPower);
        if (!r.ok) toast('系统没有执行该操作', 'warn');
      }));

      $('#shApply')?.addEventListener('click', async () => {
        if (!global.Native || !Native.available) return toast('系统效果需在桌面版生效', 'warn');
        toast('正在应用外观…');
        const r = await Native.apply({ layout: true });
        await Native.probe();
        toast(r.ok ? '任务栏外观已应用' : '部分设置未写入，可能被系统策略或安全软件拦截', r.ok ? '' : 'warn');
      });

      $('#shRestart')?.addEventListener('click', async () => {
        if (!global.Native || !Native.available) return toast('需在桌面版使用', 'warn');
        const ok = await UI.confirm({
          title: I18N.t('重启资源管理器'),
          message: I18N.t('重启资源管理器会短暂关闭任务栏与桌面图标，确定继续？'),
          danger: true
        });
        if (!ok) return;
        await Native.restartExplorer();
        toast('资源管理器已重启');
      });

      $('#shTransparency')?.addEventListener('click', async () => {
        if (!global.Native || !Native.available) return toast('需在桌面版使用', 'warn');
        const r = await Native.forceTransparency();
        toast(r.ok ? '已开启系统透明效果' : '写入失败，请在系统设置里手动开启', r.ok ? '' : 'warn');
      });

      /* ---------------- 开始菜单美化 ---------------- */
      $$('[data-sm]').forEach(g => g.addEventListener('click', e => {
        const b = e.target.closest('button[data-v]');
        if (!b) return;
        Store.state.settings.shell[g.dataset.sm] = b.dataset.v;
        Store.save();
        this.paintSm();
        this.pushSm();
      }));

      $$('[data-sm-toggle]').forEach(sw => sw.addEventListener('click', () => {
        const k = sw.dataset.smToggle;
        const sh = Store.state.settings.shell;
        sh[k] = sh[k] === false;
        Store.save();
        this.paintSm();
        if (k === 'smWatcher') {
          if (global.Native && Native.available) Native.syncWatcher();
        } else {
          this.pushSm();
        }
      }));

      $$('[data-sm-range]').forEach(r => r.addEventListener('input', () => {
        const k = r.dataset.smRange;
        Store.state.settings.shell[k] = +r.value;
        const v = $(`[data-sm-val="${k}"]`);
        if (v) v.textContent = r.value + '%';
        Store.save();
        this.paintSmPreview();
        this.pushSm();
      }));

      $$('[data-sm-color]').forEach(c => c.addEventListener('input', () => {
        const k = c.dataset.smColor;
        Store.state.settings.shell[k] = c.value;
        Store.save();
        this.paintSm();
        this.pushSm();
      }));

      $('#smApply')?.addEventListener('click', async () => {
        if (!global.Native || !Native.available) return toast('系统效果需在桌面版生效', 'warn');
        toast('正在应用到系统开始菜单…');
        const r = await Native.applyStartMenuAll();
        const n = (r.menu && r.menu.windows) || 0;
        if (n > 0) {
          toast('已应用 · 命中 ' + n + ' 个开始菜单窗口');
        } else if ((Store.state.settings.shell || {}).smWatcher) {
          /* 开始菜单是懒创建的：没打开就没有窗口可套。
             以前一律报「系统不支持」，其实多数时候只是菜单当时没开。 */
          toast(I18N.t('开始菜单当时是关着的，已开启常驻监听 —— 下次打开菜单会自动套用'));
        } else {
          toast(I18N.t('颜色与明暗已写入系统。这个 Windows 版本的开始菜单不支持材质/圆角美化'), 'warn');
        }
      });

      $('#smReset')?.addEventListener('click', () => this.resetSm());

      $('#smOpen')?.addEventListener('click', async () => {
        if (!global.Native || !Native.available) return toast('打开系统开始菜单需要桌面版', 'warn');
        const r = await Native.openSystemStartMenu();
        if (!r || !r.ok) toast('未能唤起开始菜单，请直接按 Win 键', 'warn');
      });

      $('#smDiag')?.addEventListener('click', async () => {
        if (!global.Native || !Native.available) return toast('诊断需要桌面版', 'warn');
        const r = await Native.diagnoseStartMenu();
        if (!r || !r.ok) return toast('诊断失败：' + ((r && r.error) || '未知错误'), 'warn');
        if (r.count > 0) toast('识别到 ' + r.count + ' 个开始菜单窗口，材质可以正常套用');
        else toast('当前没有识别到开始菜单窗口 —— 先按 Win 键打开菜单，再点一次「诊断」', 'warn');
      });

      /* 桌面磁贴层：随磁贴自动开关（无手动开关），这里只显示状态 */
      {
        const supported = !!(global.Surface && Surface.supported);
        const paintSurf = s => {
          const on = !!(s && s.on);
          const pinned = !!(s && s.pinned);
          const n = (Store.state.tiles || []).filter(t => t.desk === true).length;
          const t = $('#surfTitle');
          const h = $('#surfHint');
          const note = $('#surfNote');
          if (note) note.classList.toggle('warn', n > 0 && on && !pinned);
          if (t) {
            t.textContent = !supported
              ? I18N.t('浏览器里只能看效果')
              : n > 0 ? (on ? (pinned ? I18N.t('磁贴已在桌面上') : I18N.t('磁贴层开着，但没挂进桌面')) : I18N.t('磁贴层正在打开…'))
              : I18N.t('还没有磁贴在桌面上');
          }
          if (h) {
            h.textContent = !supported
              ? I18N.t('桌面版会把磁贴挂到 Windows 桌面；网页里只保存设置')
              : n > 0
                ? (pinned ? I18N.t('壁纸是你自己的，桌面图标照常点。「显示桌面」后磁贴自动恢复。') : I18N.t('点「挂回桌面」重试；explorer 重启后会自动重挂。'))
                : I18N.t('磁贴层随磁贴自动开关：把磁贴放到桌面它就出现，全部移走就消失。');
          }
        };
        paintSurf(global.Surface ? Surface.state : null);
        if (global.Surface) {
          Surface.repaint = paintSurf;
          const api = window.InfiniteDeskBridge && window.InfiniteDeskBridge.surface;
          if (api) api.onState(paintSurf);
        }
      }
      $('#surfReopen')?.addEventListener('click', async () => {
        if (!global.Surface || !Surface.supported) return toast(I18N.t('挂回桌面需要桌面版'), 'warn');
        await Surface.reopen();
        if (Surface.repaint) Surface.repaint(Surface.state);
      });
      $('#surfDiag')?.addEventListener('click', async () => {
        if (!global.Surface || !Surface.supported) return toast(I18N.t('诊断需要桌面版'), 'warn');
        await Surface.diagnose();
        if (Surface.repaint) Surface.repaint(Surface.state);
      });
      $('#surfHide')?.addEventListener('click', () => {
        if (!global.Surface || !Surface.supported) return;
        if (!Surface.on) return toast(I18N.t('先把磁贴放到桌面'), 'warn');
        window.InfiniteDeskBridge.panel.hide();
      });

      /* 小组件：只显示状态（宿主窗口同样随磁贴自动开关，没有手动开关） */
      {
        const supported = !!(global.Widget && Widget.supported);
        const paintWidget = () => {
          const n = (Store.state.tiles || []).filter(t => t.widget === true).length;
          const t = $('#widgetTitle');
          const h = $('#widgetHint');
          if (!t || !h) return;
          if (!supported) {
            t.textContent = I18N.t('浏览器里只能看效果');
            h.textContent = I18N.t('桌面版会把磁贴挂到任务栏最左侧的小组件按钮上方；网页里只保存设置');
            return;
          }
          t.textContent = n > 0
            ? I18N.t('已有 ') + n + I18N.t(' 颗磁贴在小组件里')
            : I18N.t('还没有磁贴加入小组件');
          h.textContent = n > 0
            ? I18N.t('鼠标压到任务栏最左侧的小组件按钮上，面板就会在按钮正上方弹出；移开自动收起。')
            : I18N.t('在磁贴右上角的小点里选「加入小组件」，它就会挂到任务栏最左侧的小组件按钮上方。与「放到 Windows 桌面」互斥。');
        };
        paintWidget();
        if (global.Widget) Widget.repaint = paintWidget;
      }

      /* 动效 */


      /* 注意：必须限定 .seg —— <html> 上也挂着 data-fx（全局动效级别），
         用 [data-fx] 会把 <html> 一起选中；<html> 是所有元素的祖先，
         事件冒泡到它时 closest('button[data-v]') 会命中本次点击的按钮，
         于是这里会把「按钮是否属于本组」的判断彻底搞错。
         同理必须加 g.contains(b) 兜底：按钮必须落在本组里。 */
      $$('.seg[data-fx]').forEach(g => g.addEventListener('click', e => {
        const b = e.target.closest('button[data-v]');
        if (!b || !g.contains(b)) return;
        const k = g.dataset.fx;
        Store.state.settings[k] = b.dataset.v;
        Store.save();
        $$('button', g).forEach(x => x.classList.toggle('on', x === b));
        /* 全局动效要立刻反映到页面 */
        if (k === 'fxLevel') document.documentElement.dataset.fx = b.dataset.v;
        if (k === 'fxEnter') {
          document.documentElement.dataset.enter = b.dataset.v;
          if (global.Tiles) Tiles.mountAll();
        }
        toast(b.dataset.v === 'off' ? T('该特效已关闭') : T('特效已更新'));
      }));
      $$('[data-fxprev]').forEach(b => b.addEventListener('click', () => FX.preview(b.dataset.fxprev)));

      /* 音源名称 */
      $$('[data-srcname]').forEach(inp => {
        inp.addEventListener('input', () => {
          const src = (Store.state.sources || []).find(x => x.k === inp.dataset.srcname);
          if (src) { src.n = inp.value.slice(0, 12) || '音源'; Store.save(); }
        });
        inp.addEventListener('change', () => Tiles.refreshTile('music'));
      });

      /* 视频壁纸：本地视频循环；桌面版记录完整路径，桌面磁贴层也能播放
         Electron 32 起移除了 File.path，必须走 webUtils.getPathForFile 拿真实路径，
         否则只能拿到文件名，桌面版就播不出来。 */
      $('#wpPick')?.addEventListener('click', () => {
        const inp = document.createElement('input');
        inp.type = 'file';
        inp.accept = 'video/*';
        inp.onchange = () => {
          const f = inp.files[0];
          if (!f) return;
          const bridge = window.InfiniteDeskBridge;
          let path = '';
          if (bridge && typeof bridge.getPathForFile === 'function') {
            try { path = bridge.getPathForFile(f) || ''; } catch (e) { path = ''; }
          }
          if (!path) {
            /* 浏览器回退：只有文件名，桌面版无法加载真实文件 */
            toast(I18N.t('无法读取视频的完整路径，请用桌面版选择文件'), 'warn');
            return;
          }
          Store.state.settings.wallPath = path;
          Store.state.settings.video = true;
          Store.save();
          this.applyAll();
          this.applyWall();
          this.paintWall();
          toast('视频壁纸已应用 · ' + f.name + (bridge ? '（挂到桌面图标下方）' : ''));
        };
        inp.click();
      });
      $('#wpClear')?.addEventListener('click', () => {
        Store.state.settings.video = false;
        Store.save();
        this.applyAll();
        this.applyWall();
        toast('已恢复渐变壁纸');
      });
      this.applyWall();

      /* 布局操作 */
      $('#btnTidy')?.addEventListener('click', () => Desktop.tidy());
      $('#btnReset')?.addEventListener('click', () => Desktop.reset());

      /* 使用模式切换 */
      document.addEventListener('click', e => {
        const b = e.target.closest('#settings [data-mode], #wswin [data-mode]');
        if (b && global.setDesktopMode) setDesktopMode(b.dataset.mode);
      });

      /* 通用 data-open / data-close / data-toast */
      document.addEventListener('click', e => {
        const o = e.target.closest('[data-open]');
        if (o) {
          const k = o.dataset.open;
          if (k === 'search') this.openSearch();
          else if (k === 'market') this.openMarket();
          else if (k === 'settings') this.openSettings(o.dataset.sec || 'tiles');
          else if (k === 'about') this.openSettings('about');
          else if (k === 'tools') Toolbox.open('b64');
          else if (k === 'trash') this.openTrashWindow();
          else if (k === 'files') FileMgr.open('root');
          else if (k === 'archive') { global.Archiver ? Archiver.open() : toast(I18N.t('压缩包组件未加载'), 'warn'); }
          else if (k === 'settings-shell') this.openSettings('shell');
          else if (k === 'settings-system') this.openSettings('system');
          else if (k === 'projects') this.openFolderWindow('folder');
          else if (k === 'music') { Player.toggle(); Tiles.refreshTile('music'); }
          else if (k === 'launcher') {
            /* 默认打开系统开始菜单（美化过的那个）；开了自绘菜单才走浮层 */
            const sh = Store.state.settings.shell || {};
            if (sh.lnMenu === true) Launcher.toggle();
            else if (global.Native && Native.available) Native.openSystemStartMenu();
            else Launcher.toggle();
          }
          else if (k === 'library') { Library.open(); }
          else if (k === 'import') { TileImport.open(); }
          else if (k === 'workspace') { Workspace.open(); }
          else if (k === 'onboard') { Onboard.open(); }
          else if (k === 'fullscreen') toggleImmersive();
          else if (k === 'pc') this.openPC();
          else if (k === 'zip') { const el = document.querySelector('.tile[data-id="archive"]'); el && el.scrollIntoView({ block: 'center' }); this.focusTile('archive'); }
          return;
        }
        const c = e.target.closest('[data-close]');
        if (c) { $('#' + c.dataset.close)?.classList.remove('open'); return; }
        const t = e.target.closest('[data-toast]');
        if (t) toast(t.dataset.toast);
      });

      document.addEventListener('keydown', e => {
        if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); this.openSearch(); }
        if (e.key === 'Escape') {
          const anyOpen = $('#searchOverlay').classList.contains('open') || $('#market').classList.contains('open') ||
            $('#settings').classList.contains('open') || $('#filewin').classList.contains('open');
          if (anyOpen) this.closeAll();
          else $('#ctxmenu').classList.remove('open');
        }
      });
    }
  };

  global.Panels = Panels;
  global.MARKET = MARKET;
})(window);
