/* ============================================================
   panels.js — 搜索、磁贴市场、设置
   ============================================================ */
(function (global) {
  'use strict';

  const { $, $$, toast, fmtSize } = UI;
  const T = zh => (global.I18N ? I18N.t(zh) : zh);

  const PRESET_NAME = { mac: '浮岛玻璃', win: '原生圆角', min: '极简纸感', neon: '夜色霓虹' };
  const PRESET_CYCLE = ['mac', 'win', 'min', 'neon'];

  /* v1.0.21：磁贴统一风格 / 图标 / 字体 / 壁纸 / 预设分组 的中文名表 */
  const TILE_STYLE_NAME = { glass: '玻璃', liquid: '液态玻璃', solid: '纯色', outline: '描边', neon: '霓虹', paper: '纸感', clear: '透明' };
  const TILE_SHADOW_NAME = { none: '无阴影', soft: '轻柔', standard: '标准', strong: '立体' };
  const TILE_BORDER_NAME = { none: '无边框', subtle: '细边', strong: '亮边', accent: '强调色' };
  const TILE_PAD_NAME = { compact: '紧凑', standard: '标准', roomy: '宽松' };
  const TILE_BLUR_NAME = { off: '无模糊', soft: '轻模糊', standard: '标准', strong: '强模糊' };
  const ICON_SHAPE_NAME = { original: '原图标', rounded: '圆角方形', squircle: '超椭圆', circle: '圆形', square: '方形' };
  const ICON_PLATE_NAME = { auto: '自动', light: '浅色', dark: '深色', accent: '强调色', glass: '玻璃', none: '无底' };
  const ICON_FIT_NAME = { small: '小', standard: '标准', large: '大' };
  const FONT_SIZE_NAME = { small: '小', standard: '标准', large: '大', xlarge: '特大' };
  const FONT_SMOOTH_NAME = { cleartype: 'ClearType', grayscale: '灰度', off: '关闭' };
  const WALL_NAME = {
    mac: '晨曦', win: '蓝调光晕', neon: '霓虹夜景', macos: '暖色流沙',
    atrium: '浮岛晨光', macdock: '深蓝光斑', lume: '极光夜幕', nexus: '玻璃水色'
  };
  const WALL_FILES = ['mac', 'win', 'neon', 'macos', 'atrium', 'macdock', 'lume', 'nexus'];
  const MAC_FAMILY = ['sch-macos', 'sch-mac-atrium', 'sch-mac-macdock', 'sch-mac-lume', 'sch-mac-nexus', 'sch-mac'];
  const UI_FONT_STACK = {
    system: '"Segoe UI Variable Display","Segoe UI","PingFang SC","Microsoft YaHei",system-ui,-apple-system,sans-serif',
    yahei: '"Microsoft YaHei UI","Microsoft YaHei","Segoe UI",sans-serif',
    dengxian: '"DengXian","等线","Microsoft YaHei UI","Microsoft YaHei",sans-serif',
    kaiti: '"KaiTi","楷体","STKaiti","Microsoft YaHei",serif',
    simsun: '"SimSun","宋体","NSimSun","Microsoft YaHei",serif'
  };
  const UI_FONT_NAME = { system: '跟随系统', yahei: '微软雅黑', dengxian: '等线', kaiti: '楷体', simsun: '宋体' };
  /* 字体下拉里的「常用字体」候选（本机装了才出现在常用组，没装的忽略） */
  const COMMON_FONTS = ['Microsoft YaHei UI', '微软雅黑', 'Noto Sans SC', 'Noto Serif SC', 'DengXian', '等线', 'KaiTi', '楷体', 'SimSun', '宋体', 'FangSong', '仿宋', 'SimHei', '黑体', 'Segoe UI', 'Segoe UI Variable Text', 'Georgia', 'Consolas'];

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
    { n: '磁贴统一风格', p: '设置 › 磁贴美化 › 材质风格', sec: 'tilelook' },
    { n: '快捷方式箭头', p: '设置 › 图标美化 › 快捷方式箭头', sec: 'iconlook' },
    { n: '重绘桌面图标', p: '设置 › 图标美化 › 统一外形', sec: 'iconlook' },
    { n: '字体美化', p: '设置 › 字体美化 › Windows 界面字体', sec: 'fontlook' },
    { n: '自动对齐网格', p: '设置 › 布局与整理 › 网格与对齐', sec: 'layout' },
    { n: '自动清理周期', p: '设置 › 布局与整理 › 垃圾箱保留', sec: 'layout' },
    { n: '音乐磁贴音源', p: '设置 › 桌面磁贴 › 音乐磁贴 · 音源名称', sec: 'tiles' },
    { n: '任务栏透明 / 亚克力', p: '设置 › 任务栏 › 任务栏材质', sec: 'taskbar' },
    { n: '任务栏自动隐藏', p: '设置 › 任务栏 › 任务栏材质', sec: 'taskbar' },
    { n: '任务栏图标靠左', p: '设置 › 任务栏 › 布局', sec: 'taskbar' },
    { n: '任务栏按钮仅图标 / 图标 + 标题', p: '设置 › 任务栏 › 布局 › 已打开应用的按钮', sec: 'taskbar' },
    { n: '隐藏小组件按钮', p: '设置 › 任务栏 › 布局 › 高级', sec: 'taskbar' },
    { n: '开始菜单皮肤', p: '设置 › 开始菜单 › 基础', sec: 'startmenu' },
    { n: '开始菜单内容', p: '设置 › 开始菜单 › 高级 › 内容', sec: 'startmenu' },
    { n: '桌面图标大小', p: '设置 › 桌面图标 › 桌面图标（真实桌面）', sec: 'icons' },
    { n: '显示文件扩展名', p: '设置 › 桌面图标 › 桌面图标（真实桌面）', sec: 'icons' },
    { n: '恢复经典右键菜单', p: '设置 › 右键菜单 › Windows 右键菜单', sec: 'ctxmenu' },
    { n: '本应用右键菜单', p: '设置 › 右键菜单 › 本应用右键菜单', sec: 'ctxmenu' },
    { n: '桌面应用', p: '设置 › 桌面应用', sec: 'apps' },
    { n: '桌面图标快捷方式', p: '设置 › 桌面应用 › 应用', sec: 'apps' },
    { n: '添加到桌面的磁贴', p: '设置 › 桌面应用 › 可添加到桌面的磁贴', sec: 'apps' },
    { n: '极速索引', p: '设置 › 文件与解压 › 文件管理器', sec: 'files' },
    { n: '默认压缩格式', p: '设置 › 文件与解压 › 默认压缩格式', sec: 'files' },
    { n: '删除特效', p: '设置 › 动效 › 删除特效', sec: 'fx' },
    { n: '解压特效', p: '设置 › 动效 › 解压特效', sec: 'fx' },
    { n: '开始菜单毛玻璃', p: '设置 › 动效 › 启动器', sec: 'fx' },
    { n: '全屏沉浸', p: '设置 › 专注模式', sec: 'focus' },
    { n: '系统明暗 / 强调色', p: '设置 › 同步到 Windows', sec: 'win' },
    { n: '当前负载', p: '设置 › 性能与能力 › 当前负载', sec: 'perf' },
    { n: '运行中的能力', p: '设置 › 性能与能力 › 运行中的能力', sec: 'perf' },
    { n: '导入磁贴包', p: '磁贴库 › 磁贴包 › 已导入的磁贴', sec: 'tiles' },
    { n: '许可协议与隐私', p: '设置 › 关于 › 法律信息', sec: 'about' }
  ];

  /** 一键外观方案：任务栏 + 布局 + 开始菜单一起改
   *  注意：推荐区只由 smRec 一个设置说了算（Start_IrisRecommendations 是
   *  开始菜单的键，任务栏布局再写一遍会和开始菜单互相覆盖）。 */
  const SHELL_PLANS = {
    /* merge：always = 仅图标（像 Dock 一样只显示小图标）；whenfull = 挤满才合并；never = 图标 + 标题长条 */
    mac: { taskbar: 'full', tbAlpha: 8, tbTint: 'light', align: 'center', iconSize: 'large', search: 'icon', widgets: 'off', taskview: 'off', merge: 'always', smRec: false, lnSkin: 'glass' },
    win: { taskbar: 'translucent', tbAlpha: 45, tbTint: 'auto', align: 'center', iconSize: 'default', search: 'box', widgets: 'on', taskview: 'on', merge: 'whenfull', smRec: true, lnSkin: 'classic' },
    min: { taskbar: 'full', tbAlpha: 0, tbTint: 'light', align: 'left', iconSize: 'small', search: 'hidden', widgets: 'off', taskview: 'off', merge: 'always', smRec: false, lnSkin: 'min' }
  };

  const Panels = {
    /* ---------------- 主题应用 ---------------- */
    applyAll(opts) {
      const s = Store.state.settings;
      document.documentElement.dataset.preset = s.preset;
      document.documentElement.dataset.fx = s.fxLevel || 'normal';
      document.documentElement.dataset.enter = s.fxEnter || 'rise';
      this.applyAccent(s.accent);
      document.documentElement.style.setProperty('--alpha', (s.alpha / 100).toFixed(2));
      document.documentElement.style.setProperty('--radius', s.radius + 'px');
      /* v1.0.21：磁贴统一风格（材质 / 阴影 / 边框 / 内边距 / 模糊）与软件界面字体 */
      this.applyTileLook();
      this.applyUiFont(s);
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
      /* v1.0.22：控制面板里 #desktop 是隐藏的（设置式主界面不画桌面磁贴），
         以前每次 applyAll 都在隐藏容器里重建全部磁贴并绑定定时器，开局白做一遍；
         只有桌面磁贴层（surface-mode）或启动时由 boot 显式挂载才需要。 */
      const surfLayer = document.documentElement.classList.contains('surface-mode');
      const panelOnly = document.documentElement.classList.contains('panel-mode');
      if (global.Tiles && !(opts && opts.skipTiles) && (surfLayer || !panelOnly)) Tiles.mountAll();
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
      root.setProperty('--accent-rgb', `${r},${g},${b}`);
    },

    /* ============================================================
       v1.0.21：磁贴统一风格 / 图标美化 / 字体美化 / 预设
       ============================================================ */

    /** 把磁贴统一风格的五项写进 <html data-tile*>（CSS 全量生效），再刷新设置页控件 */
    applyTileLook() {
      const s = Store.state.settings;
      const root = document.documentElement;
      root.dataset.tilestyle = s.tileStyle || 'glass';
      root.dataset.tileshadow = s.tileShadow || 'standard';
      root.dataset.tileborder = s.tileBorder || 'subtle';
      root.dataset.tilepad = s.tilePad || 'standard';
      root.dataset.tileblur = s.tileBlur || 'standard';
      root.style.setProperty('--tile-pad', ({ compact: '10px', standard: '14px', roomy: '18px' })[s.tilePad || 'standard']);
      /* 磁贴库里的一键方案：只有当前配置整套吻合时才点亮，手动改过就不冒充 */
      const MATCH = {
        embed: ['clear', 'none', 'none', 'compact', 'soft'],
        frost: ['liquid', 'standard', 'subtle', 'standard', 'soft'],
        clean: ['solid', 'none', 'subtle', 'standard', 'off'],
        default: ['glass', 'standard', 'subtle', 'standard', 'standard']
      };
      $$('#tilePresetGrid .tile-preset').forEach(b => {
        const m = MATCH[b.dataset.tilepreset];
        if (!m) return;
        b.classList.toggle('on', m[0] === root.dataset.tilestyle && m[1] === root.dataset.tileshadow &&
          m[2] === root.dataset.tileborder && m[3] === root.dataset.tilepad && m[4] === root.dataset.tileblur);
      });
      this.paintTileLook();
    },

    /** 本应用界面字体（跟随系统 / 雅黑 / 等线 / 楷体 / 宋体） */
    applyUiFont(s) {
      s = s || Store.state.settings;
      const k = s.uiFont || 'system';
      document.documentElement.dataset.uifont = k;
      document.documentElement.style.setProperty('--ui-font', UI_FONT_STACK[k] || UI_FONT_STACK.system);
    },

    /** 磁贴风格设置页：标签 / 选中态 / 滑杆 / 说明 + 真实磁贴预览 */
    paintTileLook() {
      const s = Store.state.settings;
      const style = s.tileStyle || 'glass';
      const tag = $('#tileLookTag');
      if (tag) tag.textContent = T(TILE_STYLE_NAME[style] || style);
      $$('#tileStyleGrid .ts-card').forEach(c => c.classList.toggle('on', c.dataset.tilestyle === style));
      const ar = $('#tileAlphaRange'), rr = $('#tileRadiusRange');
      if (ar) { ar.value = s.alpha; const av = $('#tileAlphaVal'); if (av) av.textContent = s.alpha + '%'; }
      if (rr) { rr.value = s.radius; const rv = $('#tileRadiusVal'); if (rv) rv.textContent = s.radius + 'px'; }
      const st = $('#tileLookState');
      if (st) {
        st.textContent = T('当前风格') + '：' + T(TILE_STYLE_NAME[style] || style) +
          ' · ' + T('阴影') + ' ' + T(TILE_SHADOW_NAME[s.tileShadow || 'standard'] || '') +
          ' · ' + T('边框') + ' ' + T(TILE_BORDER_NAME[s.tileBorder || 'subtle'] || '') +
          ' · ' + T('内边距') + ' ' + T(TILE_PAD_NAME[s.tilePad || 'standard'] || '') +
          ' · ' + T('背景模糊') + ' ' + T(TILE_BLUR_NAME[s.tileBlur || 'standard'] || '') +
          ' · ' + T('透明度') + ' ' + s.alpha + '% · ' + T('圆角') + ' ' + s.radius + 'px' +
          '。' + T('这些设置同样会存进预设，应用预设时整套切换。');
      }
      /* 实时预览：画一颗真实天气磁贴，样式随 <html data-tile*> 与 CSS 变量即时变化 */
      const wrap = $('#tileStylePrev');
      if (!wrap || !global.Tiles || typeof Tiles.tileHTML !== 'function' || !Tiles.DEFS || !Tiles.DEFS.weather) return;
      if (wrap.querySelector('.tile')) return;
      const gpx = n => n * 118 + (n - 1) * 16;
      const tw = gpx(2), th = gpx(2), sc = 0.74;
      let html = '';
      try {
        html = Tiles.tileHTML({
          id: '__tlprev', type: 'weather', col: 0, row: 0, w: 2, h: 2,
          variant: 'default', name: T('天气'), entry: 'pc', path: '', dir: ''
        });
      } catch (e) { html = ''; }
      if (!html) return;
      wrap.style.width = (tw * sc) + 'px';
      wrap.style.height = (th * sc) + 'px';
      wrap.innerHTML = `<span class="tg-real-in" style="--tg-scale:${sc}">${html}</span>`;
      const tile = wrap.querySelector('.tile');
      if (tile) {
        tile.style.width = tw + 'px';
        tile.style.height = th + 'px';
        tile.style.left = '0px';
        tile.style.top = '0px';
        tile.classList.remove('enter');
      }
    },

    /** 图标美化设置页：控件高亮 + 读取真实 Windows 桌面图标状态 */
    async paintIconLook() {
      const s = Store.state.settings;
      $$('[data-set]').forEach(g => {
        const k = g.dataset.set;
        $$('button', g).forEach(b => b.classList.toggle('on', b.dataset.v === s[k]));
      });
      const tag = $('#iconLookTag');
      const state = $('#iconLookState');
      const shape = s.iconShape || 'original';
      const arrowOff = s.iconArrow === 'off';
      const shapeName = T(ICON_SHAPE_NAME[shape] || shape);
      const plateName = T(ICON_PLATE_NAME[s.iconPlate || 'auto'] || '');
      const fitName = T(ICON_FIT_NAME[s.iconFit || 'standard'] || '');
      if (!global.Native || !Native.available || !Native.canLook) {
        if (tag) tag.textContent = T('仅桌面版');
        if (state) state.textContent = T('浏览器预览中：设置会保存进预设；在桌面版点「应用图标美化」或应用预设后，才会真正修改 Windows 桌面图标（去箭头 / 重绘外形）。');
        return;
      }
      if (tag) tag.textContent = T('读取中…');
      try {
        const st = await Native.getIconLook();
        if (!st || st.ok === false) {
          if (tag) tag.textContent = T('读取失败');
          if (state) state.textContent = T('读取桌面图标状态失败') + (st && st.error ? ' · ' + st.error : '');
          return;
        }
        const n = st.redrawn || 0;
        const aOff = st.arrow === 'off';
        if (tag) tag.textContent = (aOff ? T('已去箭头') : T('原样箭头')) + (n > 0 ? ' · ' + T('已重绘') + ' ' + n : '');
        const parts = [];
        parts.push(T('系统当前') + '：' + T('快捷方式箭头') + (aOff ? T('已去掉') : T('保留')));
        parts.push(n > 0
          ? (T('已重绘') + ' ' + n + ' ' + T('个桌面快捷方式') + (st.shape && st.shape !== 'original'
            ? '（' + T(ICON_SHAPE_NAME[st.shape] || st.shape) + (st.plate ? ' · ' + T(ICON_PLATE_NAME[st.plate] || st.plate) + T('底') : '') + '）' : ''))
          : T('桌面快捷方式还是原图标'));
        parts.push(T('当前选择') + '：' + shapeName + (shape !== 'original' ? ' · ' + plateName + T('底') + ' · ' + T('占比') + fitName : '') + ' · ' + T('箭头') + (arrowOff ? T('去掉') : T('保留')));
        if (state) state.textContent = parts.join(' · ') + '。' + T('改完点「应用图标美化」生效（会重启资源管理器刷新桌面）。');
      } catch (e) {
        if (tag) tag.textContent = T('读取失败');
        if (state) state.textContent = T('读取桌面图标状态失败');
      }
    },

    /** 字体美化设置页：字体下拉 / 预览 / 原生状态 */
    async paintFontLook() {
      const s = Store.state.settings;
      const fam = s.fontFamily || 'system';
      const size = s.fontSize || 'standard';
      const smooth = s.fontSmooth || 'cleartype';
      const sizeName = T(FONT_SIZE_NAME[size] || size);
      const smoothName = T(FONT_SMOOTH_NAME[smooth] || smooth);
      const famLabel = fam === 'system' ? T('系统默认') : fam;
      /* 字体预览：用所选字体 + 字号 + 平滑方式渲染一段模拟界面 */
      const prev = $('#fontPrev');
      if (prev) {
        const clean = String(fam).replace(/["\\]/g, '');
        prev.style.fontFamily = fam === 'system'
          ? '"Microsoft YaHei UI","Microsoft YaHei","Segoe UI","PingFang SC",sans-serif'
          : `"${clean}","Microsoft YaHei UI","Microsoft YaHei","Segoe UI",sans-serif`;
        prev.dataset.smooth = smooth;
        const px = ({ small: 12, standard: 13, large: 15, xlarge: 18 })[size] || 13;
        const body = $('#fontPrevBody');
        if (body) body.style.fontSize = px + 'px';
        const title = $('#fontPrevTitle');
        if (title) title.style.fontSize = Math.max(11, px - 0.5) + 'px';
        const nm = $('#fontPrevName');
        if (nm) nm.textContent = (fam === 'system' ? T('系统默认字体') : fam) + ' · ' + sizeName + ' · ' + smoothName;
      }
      /* 标签先写（同步），下拉与状态随后异步补齐 */
      const tag = $('#fontLookTag');
      if (tag) tag.textContent = famLabel + ' · ' + sizeName + ' · ' + smoothName;
      await this.fillFontSelect();
      const sel = $('#fontFamilySel');
      if (sel) {
        if ([...sel.options].some(o => o.value === fam)) sel.value = fam;
        else if (fam !== 'system') {
          const o = document.createElement('option');
          o.value = fam; o.textContent = fam;
          sel.appendChild(o); sel.value = fam;
        } else sel.value = 'system';
      }
      const state = $('#fontLookState');
      if (!state) return;
      if (!global.Native || !Native.available || !Native.canLook) {
        state.textContent = T('浏览器预览中：字体设置会保存进预设；在桌面版点「应用到 Windows」或应用预设后，才会真正修改 Windows 界面字体。');
        return;
      }
      try {
        const st = await Native.getFontState();
        if (st && st.ok !== false) {
          state.textContent = T('系统当前界面字体') + '：' + (st.family || '—') + ' · ' + T('平滑') + ' ' + T(FONT_SMOOTH_NAME[st.smooth] || st.smooth || '') +
            (st.pending ? ' · ' + T('已备份原字体，可随时还原') : '') +
            '。' + T('待应用') + '：' + famLabel + ' · ' + sizeName + ' · ' + smoothName +
            '。' + T('已打开的旧窗口标题栏需新开窗口后显示新字体。');
        }
      } catch (e) { /* 状态读取失败不影响设置与预览 */ }
    },

    /** 填字体下拉：本机已安装字体分组（常用 / 全部），桌面版读取一次后缓存 */
    async fillFontSelect(force) {
      const sel = $('#fontFamilySel');
      if (!sel) return;
      if (this._fontsLoaded && !force) return;
      const s = Store.state.settings;
      const cur = s.fontFamily || 'system';
      let fonts = [];
      if (global.Native && Native.available && Native.canLook) {
        try {
          const r = await Native.listFonts();
          if (r && r.ok && Array.isArray(r.fonts)) fonts = r.fonts.filter(x => typeof x === 'string' && x.trim());
        } catch (e) { fonts = []; }
      }
      this._fontsLoaded = true;
      const esc = x => this.esc(x);
      const lower = f => String(f).toLowerCase();
      if (!fonts.length) {
        sel.innerHTML = `<option value="system">${esc(T('系统默认（桌面版可读取本机字体）'))}</option>` +
          (cur !== 'system' ? `<option value="${esc(cur)}">${esc(cur)}</option>` : '');
        sel.value = cur;
        return;
      }
      const byLow = new Map();
      fonts.forEach(f => { const k = lower(f); if (!byLow.has(k)) byLow.set(k, f); });
      const common = [];
      COMMON_FONTS.forEach(f => { const hit = byLow.get(lower(f)); if (hit && !common.includes(hit)) common.push(hit); });
      const commonSet = new Set(common);
      const rest = [...byLow.values()].filter(f => !commonSet.has(f)).sort((a, b) => a.localeCompare(b, 'zh-CN'));
      let html = `<option value="system">${esc(T('系统默认（按系统语言自动选择）'))}</option>`;
      if (cur !== 'system' && !byLow.has(lower(cur))) {
        html += `<option value="${esc(cur)}">${esc(cur)}（${esc(T('本机未安装，将回退默认'))}）</option>`;
      }
      if (common.length) {
        html += `<optgroup label="${esc(T('常用字体'))}">` + common.map(f => `<option value="${esc(f)}">${esc(f)}</option>`).join('') + '</optgroup>';
      }
      html += `<optgroup label="${esc(T('全部已安装字体'))}（${rest.length}）">` + rest.map(f => `<option value="${esc(f)}">${esc(f)}</option>`).join('') + '</optgroup>';
      sel.innerHTML = html;
      sel.value = [...sel.options].some(o => o.value === cur) ? cur : 'system';
    },

    /** v1.0.21：绑定 磁贴美化 / 图标美化 / 字体美化 三页的控件 */
    bindLook() {
      const needDesk = msg => {
        if (global.Native && Native.available && Native.canLook) return true;
        toast(T(msg || '该功能需要桌面版'), 'warn');
        return false;
      };
      const sleep = ms => new Promise(r => setTimeout(r, ms));

      /* ---------- 磁贴库 · 一键预设方案 ---------- */
      $('#tilePresetGrid')?.addEventListener('click', e => {
        const b = e.target.closest('.tile-preset[data-tilepreset]');
        if (b) this.applyTilePreset(b.dataset.tilepreset);
      });

      /* ---------- 磁贴统一风格 ---------- */
      $('#tileStyleGrid')?.addEventListener('click', e => {
        const c = e.target.closest('.ts-card[data-tilestyle]');
        if (!c) return;
        Store.state.settings.tileStyle = c.dataset.tilestyle;
        Store.save();
        this.applyAll();
        toast(T('磁贴材质') + ' · ' + T(TILE_STYLE_NAME[c.dataset.tilestyle] || c.dataset.tilestyle));
      });
      $('#tileAlphaRange')?.addEventListener('input', e => {
        const v = Math.max(30, Math.min(96, +e.target.value || 66));
        Store.state.settings.alpha = v;
        document.documentElement.style.setProperty('--alpha', (v / 100).toFixed(2));
        const ar = $('#alphaRange'); if (ar) ar.value = v;
        const av = $('#alphaVal'); if (av) av.textContent = v + '%';
        Store.save();
        this.paintTileLook();
      });
      $('#tileRadiusRange')?.addEventListener('input', e => {
        const v = Math.max(8, Math.min(34, +e.target.value || 24));
        Store.state.settings.radius = v;
        document.documentElement.style.setProperty('--radius', v + 'px');
        const rr = $('#radiusRange'); if (rr) rr.value = v;
        const rv = $('#radiusVal'); if (rv) rv.textContent = v + 'px';
        Store.save();
        this.paintTileLook();
      });
      $('#tileLookReset')?.addEventListener('click', () => {
        const s = Store.state.settings;
        s.tileStyle = 'glass';
        s.tileShadow = 'standard';
        s.tileBorder = 'subtle';
        s.tilePad = 'standard';
        s.tileBlur = 'standard';
        Store.save();
        this.applyAll();
        toast(T('磁贴风格已恢复默认'));
      });
      $('#tileLookSavePreset')?.addEventListener('click', async () => {
        const n = (Store.state.schemes || []).filter(x => !x.builtin).length + 1;
        const name = await UI.prompt({ title: T('存为新预设'), value: T('我的预设') + ' ' + n });
        if (!name || !name.trim()) return;
        const sc = Store.saveScheme(name.trim());
        this.paintSchemes();
        toast(T('已存为新预设') + ' · ' + sc.name + ' · ' + T('可在「美化方案」里一键切换'));
      });

      /* ---------- 图标美化 ---------- */
      const runIconLook = async () => {
        const s = Store.state.settings;
        const r1 = await Native.applyIconArrow(s.iconArrow === 'off');
        if (!r1 || r1.ok === false) return { ok: false, step: 'arrow', error: (r1 && r1.error) || '' };
        let r2 = null;
        if (s.iconShape && s.iconShape !== 'original') {
          r2 = await Native.applyIconRedraw({
            shape: s.iconShape, plate: s.iconPlate || 'auto',
            fit: s.iconFit || 'standard', accent: s.accent || '#0A84FF'
          });
          if (!r2 || r2.ok === false) return { ok: false, step: 'redraw', error: (r2 && r2.error) || '' };
        } else {
          r2 = await Native.restoreIconRedraw();
        }
        return {
          ok: true,
          redrawn: r2 && r2.applied != null ? r2.applied : ((r2 && r2.restored) || 0),
          failed: (r2 && r2.failed) || 0
        };
      };
      const afterIcon = async () => {
        const rr = await Native.restartExplorer();
        await sleep(900);
        await this.paintIconLook();
        if (rr && rr.ok === false) toast(T('图标已写入，但重启资源管理器失败，请手动刷新桌面'), 'warn');
        return !(rr && rr.ok === false);
      };

      $('#iconLookApply')?.addEventListener('click', async () => {
        if (!needDesk('图标美化需要桌面版')) return;
        const btn = $('#iconLookApply');
        if (btn && btn.disabled) return;
        if (btn) btn.disabled = true;
        const state = $('#iconLookState');
        if (state) state.textContent = T('正在处理桌面快捷方式图标…');
        try {
          const r = await runIconLook();
          if (!r.ok) {
            toast(T('图标美化失败') + ' · ' + (r.error || r.step), 'warn');
            await this.paintIconLook();
            return;
          }
          const s = Store.state.settings;
          let msg = s.iconArrow === 'off' ? T('已去掉快捷方式箭头') : T('快捷方式箭头保持原样');
          if (s.iconShape !== 'original') {
            msg += ' · ' + T(ICON_SHAPE_NAME[s.iconShape] || s.iconShape) +
              (r.redrawn ? ' · ' + T('已重绘') + ' ' + r.redrawn + ' ' + T('个图标') : '') +
              (r.failed ? ' · ' + r.failed + ' ' + T('个无法修改（公共桌面快捷方式需管理员权限）') : '');
          } else {
            msg += ' · ' + T('图标外形保持原样');
          }
          toast(msg + ' · ' + T('正在刷新桌面…'));
          await afterIcon();
        } catch (e) {
          toast(T('图标美化失败') + ' · ' + ((e && e.message) || ''), 'warn');
          await this.paintIconLook();
        } finally { if (btn) btn.disabled = false; }
      });

      $('#iconLookOptimize')?.addEventListener('click', async () => {
        if (!needDesk('图标美化需要桌面版')) return;
        const btn = $('#iconLookOptimize');
        if (btn && btn.disabled) return;
        if (btn) btn.disabled = true;
        const s = Store.state.settings;
        /* 一键自动优化：去箭头 + 按所选外形（未选则圆角方形）重绘 + 桌面图标统一中等/宽间距/隐藏扩展名 */
        s.iconArrow = 'off';
        if (!s.iconShape || s.iconShape === 'original') s.iconShape = 'rounded';
        if (!s.iconPlate || s.iconPlate === 'auto') s.iconPlate = 'light';
        s.iconFit = 'large';
        s.iconSize = 'medium';
        s.deskSpacing = 'wide';
        s.winExt = false;
        Store.save();
        this.applyAll();
        const state = $('#iconLookState');
        if (state) state.textContent = T('正在自动统一桌面图标…');
        try {
          if (global.Native && typeof Native.applyDeskStyle === 'function') {
            await Native.applyDeskStyle({
              size: s.iconSize, spacing: s.deskSpacing,
              autoArrange: !!s.winAutoArrange, hideExt: s.winExt === false, hideIcons: !!s.winHideIcons
            });
          }
          const r = await runIconLook();
          if (!r.ok) {
            toast(T('图标美化失败') + ' · ' + (r.error || r.step), 'warn');
            await this.paintIconLook();
            return;
          }
          toast(T('桌面图标已自动统一') + ' · ' + T('去箭头') + ' · ' + T(ICON_SHAPE_NAME[s.iconShape] || s.iconShape) +
            ' · ' + T('中等大小 / 宽间距 / 隐藏扩展名') + ' · ' + T('正在刷新桌面…'));
          await afterIcon();
        } catch (e) {
          toast(T('图标美化失败') + ' · ' + ((e && e.message) || ''), 'warn');
          await this.paintIconLook();
        } finally { if (btn) btn.disabled = false; }
      });

      $('#iconLookRestore')?.addEventListener('click', async () => {
        if (!needDesk('图标美化需要桌面版')) return;
        const btn = $('#iconLookRestore');
        if (btn && btn.disabled) return;
        if (btn) btn.disabled = true;
        const state = $('#iconLookState');
        if (state) state.textContent = T('正在还原桌面图标…');
        try {
          const r1 = await Native.applyIconArrow(false);
          const r2 = await Native.restoreIconRedraw();
          const ok = (!r1 || r1.ok !== false) && (!r2 || r2.ok !== false);
          const s = Store.state.settings;
          s.iconArrow = 'keep'; s.iconShape = 'original';
          Store.save();
          this.applyAll();
          toast(ok
            ? T('已还原桌面图标') + (r2 && r2.restored ? ' · ' + r2.restored + ' ' + T('个快捷方式恢复原图标') : '') + ' · ' + T('箭头已恢复')
            : T('还原失败'), ok ? '' : 'warn');
          await afterIcon();
        } catch (e) {
          toast(T('还原失败') + ' · ' + ((e && e.message) || ''), 'warn');
          await this.paintIconLook();
        } finally { if (btn) btn.disabled = false; }
      });

      $('#iconLookRefresh')?.addEventListener('click', () => { this.paintIconLook(); });

      /* ---------- 字体美化 ---------- */
      $('#fontFamilySel')?.addEventListener('change', e => {
        Store.state.settings.fontFamily = e.target.value || 'system';
        Store.save();
        this.paintFontLook();
      });
      $('#fontApply')?.addEventListener('click', async () => {
        if (!needDesk('字体美化需要桌面版')) return;
        const btn = $('#fontApply');
        if (btn && btn.disabled) return;
        if (btn) btn.disabled = true;
        const s = Store.state.settings;
        const state = $('#fontLookState');
        if (state) state.textContent = T('正在写入 Windows 界面字体…');
        try {
          const r = await Native.applyFont({ family: s.fontFamily || 'system', size: s.fontSize || 'standard', smooth: s.fontSmooth || 'cleartype' });
          if (!r || r.ok === false) {
            toast(T('字体应用失败') + (r && r.error ? ' · ' + r.error : ''), 'warn');
          } else if (r.fallback) {
            toast(T('所选字体本机未安装，已改用系统默认字体') + (r.family ? ' · ' + r.family : ''), 'warn');
          } else {
            toast(T('字体已应用到 Windows 界面') + (r.family ? ' · ' + r.family : '') + ' · ' + T('新开窗口或重新登录后生效'));
          }
          await this.paintFontLook();
        } catch (e) {
          toast(T('字体应用失败') + ' · ' + ((e && e.message) || ''), 'warn');
          await this.paintFontLook();
        } finally { if (btn) btn.disabled = false; }
      });
      $('#fontRestore')?.addEventListener('click', async () => {
        if (!needDesk('字体美化需要桌面版')) return;
        const btn = $('#fontRestore');
        if (btn && btn.disabled) return;
        if (btn) btn.disabled = true;
        const state = $('#fontLookState');
        if (state) state.textContent = T('正在还原系统字体…');
        try {
          const r = await Native.restoreFont();
          if (!r || r.ok === false) {
            toast(T('还原系统字体失败'), 'warn');
          } else if (r.restored === false) {
            toast(T('当前系统字体未被本软件改过，无需还原'));
          } else {
            const s = Store.state.settings;
            s.fontFamily = 'system'; s.fontSize = 'standard'; s.fontSmooth = 'cleartype';
            Store.save();
            this.applyAll();
            toast(T('已还原系统字体') + ' · ' + T('新开窗口或重新登录后显示原字体'));
          }
          await this.paintFontLook();
        } catch (e) {
          toast(T('还原系统字体失败') + ' · ' + ((e && e.message) || ''), 'warn');
          await this.paintFontLook();
        } finally { if (btn) btn.disabled = false; }
      });
      $('#fontReload')?.addEventListener('click', async () => {
        this._fontsLoaded = false;
        await this.fillFontSelect(true);
        await this.paintFontLook();
        toast(T('字体列表已刷新'));
      });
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
      const out = { steps: [], failed: [] };
      const step = async (name, fn) => {
        try {
          const r = await fn();
          if (r && r.ok === false) out.failed.push(name); else out.steps.push(name);
          return r;
        } catch (e) { out.failed.push(name); return null; }
      };
      const theme = (sys.winTheme === 'light' || sys.winTheme === 'dark')
        ? sys.winTheme : ((s.winTheme === 'light' || s.winTheme === 'dark') ? s.winTheme : 'auto');
      const accent = sys.accent || s.accent;
      /* 1) 系统明暗（开始菜单 / 任务栏 / 应用窗口一起切） */
      if (theme !== 'auto') await step('theme', () => Native.applyWinTheme(theme));
      /* 2) 系统强调色（开始菜单高亮、标题栏着色都吃它） */
      if (accent && (sys.winAccent === 'app' || s.winAccent === 'app')) {
        await step('accent', () => Native.applyWinAccent(accent));
      }
      /* 3) 透明效果（任务栏 / 开始菜单材质前置） */
      await step('transparency', () => Native.enableTransparency());
      /* 4) 标题栏 / 窗口边框随强调色着色（ColorPrevalence） */
      const cp = sys.colorPrev == null ? 1 : (sys.colorPrev ? 1 : 0);
      await step('colorprev', () => Native.applyColorPrev(!!cp));
      s.winColorPrev = cp;
      /* 5) 已经打开的窗口立刻换明暗 + 标题栏颜色（DwmSetWindowAttribute） */
      const cap = /^#[0-9a-fA-F]{6}$/.test(String(sys.caption || '')) ? sys.caption : '';
      await step('dwm', () => Native.refreshDwmWindows({ mode: theme === 'auto' ? '' : theme, caption: cap }));
      /* 6) 桌面壁纸 */
      let wallOk = false;
      if (sys.wall) {
        const w = await step('wallpaper', () => Native.applySchemeWallpaper(sys.wall));
        wallOk = !!(w && w.ok !== false);
        if (wallOk) s.activeWall = sys.wall;
      }
      /* 7) 任务栏：材质 / 全透明 / 对齐 / 图标大小 / 搜索 / 合并 */
      await step('taskbar', () => Native.applyTaskbar(true));
      await step('layout', () => Native.applyLayout({ quiet: true }));
      /* 8) 开始菜单（材质 / 明暗 / 强调色 / 推荐区） */
      await step('menu', () => Native.applyStartMenuAll({ quiet: true }));
      /* 9) 右键样式（Win11 新式 / Win10 经典） */
      await step('ctx', () => Native.applyContextMenu());
      /* 10) 桌面图标：整套样式（大小 / 间距 / 自动排列 / 扩展名 / 显隐）
             + 兼容旧的单个开关（winExt 等，来自 settings） */
      await step('icons', () => Native.applyDesktopIcons());
      const desk = sys.desk || {};
      if (desk.size || desk.spacing || desk.hideExt !== undefined || desk.autoArrange !== undefined) {
        await step('deskstyle', () => Native.applyDeskStyle({
          size: desk.size || s.iconSize || 'medium',
          spacing: desk.spacing || s.deskSpacing || 'standard',
          autoArrange: desk.autoArrange !== undefined ? !!desk.autoArrange : !!s.winAutoArrange,
          hideExt: desk.hideExt !== undefined ? !!desk.hideExt : s.winExt === false,
          hideIcons: desk.hideIcons !== undefined ? !!desk.hideIcons : !!s.winHideIcons
        }));
      }
      /* 10.5) v1.0.21 图标美化：快捷方式箭头（去 / 恢复）+ 统一外形重绘（或还原原图标） */
      if (sys.icons) {
        const ic = sys.icons;
        await step('icon-arrow', () => Native.applyIconArrow(ic.arrow === 'off'));
        if (ic.shape && ic.shape !== 'original') {
          await step('icon-redraw', () => Native.applyIconRedraw({
            shape: ic.shape, plate: ic.plate || 'auto',
            fit: ic.fit || 'standard', accent: s.accent || '#0A84FF'
          }));
        } else {
          await step('icon-restore', () => Native.restoreIconRedraw());
        }
      }
      /* 10.6) v1.0.21 字体美化：Windows 界面字体 / 字号 / 平滑 */
      if (sys.font) {
        const ft = sys.font;
        await step('font', () => Native.applyFont({
          family: ft.family || 'system',
          size: ft.size || 'standard',
          smooth: ft.smooth || 'cleartype'
        }));
      }
      /* 11) 重启资源管理器：右键样式 / 图标大小与间距 / 任务栏全透明 / Dock 按钮只显示图标
             要重启后才彻底生效。重启前任务栏和已开窗口已经更新过，所以等待期间桌面不会「没变化」；
             重启完再把常驻的透明任务栏 / 开始菜单监听重挂一次。 */
      if (sys.restart !== false) {
        const rr = await step('explorer', () => Native.restartExplorer());
        if (rr && rr.ok !== false) {
          await new Promise(r => setTimeout(r, 900));
          await step('taskbar-re', () => Native.applyTaskbar(true));
          await step('menu-re', () => Native.applyStartMenuAll({ quiet: true }));
          await step('dwm-re', () => Native.refreshDwmWindows({ mode: theme === 'auto' ? '' : theme, caption: cap }));
        }
      }
      Store.save();
      out.wallOk = wallOk;
      out.ok = out.steps.length > 0 && (out.failed.length === 0 || out.failed.filter(k => k !== 'menu' && k !== 'ctx').length === 0);
      if (out.failed.includes('theme') && out.failed.includes('taskbar') && out.failed.includes('wallpaper')) out.ok = false;
      return out;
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
        <small>${activeSc ? T('当前方案 · 可在下方继续微调后重新存为预设') : T('把当前外观保存成一套方案，随时一键切换')}</small></div>
      </div>`;
      const schemes = Store.state.schemes || [];
      const card = sc => {
        const snap = sc.snap || {};
        const system = sc.system || (snap.system) || {};
        const themeName = system.winTheme === 'dark' ? T('深色') : (system.winTheme === 'light' ? T('浅色') : '');
        const shell = system.shell || {};
        const dockName = shell.lnSkin === 'glass' ? T('玻璃Dock') : (shell.lnSkin === 'classic' ? T('经典Dock') : (shell.lnSkin === 'min' ? T('极简条') : ''));
        const wallKey = system.wall || '';
        const wallName = WALL_NAME[wallKey] ? T(WALL_NAME[wallKey]) : '';
        const cp = system.colorPrev == null ? true : !!system.colorPrev;
        /* Dock 栏已打开应用的图标展示：仅图标 / 挤满才合并 / 图标+标题（长条） */
        const dockMode = shell.merge === 'never' ? T('图标+标题')
          : (shell.merge === 'whenfull' ? T('挤满才合并') : T('仅图标'));
        const dockChip = dockName ? dockName + '·' + dockMode : T('Dock') + '·' + dockMode;
        /* 桌面图标：大小 + 间距 */
        const desk = system.desk || {};
        const deskChip = (desk.size || desk.spacing)
          ? T('桌面图标') + (desk.size === 'large' ? T('大') : (desk.size === 'small' ? T('小') : T('中'))) + '·' +
            (desk.spacing === 'wide' ? T('宽间距') : (desk.spacing === 'compact' ? T('紧凑') : T('标准间距')))
          : '';
        /* v1.0.21：图标美化（去箭头 / 统一外形）与字体美化 */
        const ic = system.icons || {};
        const shapeKey = ic.shape && ic.shape !== 'original' ? ic.shape : '';
        const iconChip = (ic.arrow === 'off' || shapeKey)
          ? T('图标') + (ic.arrow === 'off' ? T('去箭头') : '') +
            (shapeKey ? (ic.arrow === 'off' ? '·' : '') + T(ICON_SHAPE_NAME[shapeKey] || shapeKey) : '')
          : '';
        const ft = system.font || {};
        const fontChip = (ft.family && ft.family !== 'system')
          ? T('字体') + ' ' + ft.family + (ft.size && ft.size !== 'standard' ? '·' + T(FONT_SIZE_NAME[ft.size] || ft.size) : '')
          : '';
        /* v1.0.21：磁贴统一风格 */
        const tsKey = snap.tileStyle || 'glass';
        const tileChip = T('磁贴') + T(TILE_STYLE_NAME[tsKey] || tsKey);
        const chips = [themeName, wallName, dockChip, deskChip, iconChip, fontChip, tileChip, cp ? T('标题栏着色') : T('原色标题栏')].filter(Boolean);
        const presetKey = ['mac', 'win', 'min', 'neon'].includes(snap.preset) ? snap.preset : 'mac';
        const hasWall = WALL_FILES.includes(wallKey);
        const thumbClass = hasWall ? 'isthumb' : ('sch-' + presetKey);
        const thumbStyle = hasWall ? ` style="background:url('assets/schemes/wall-${wallKey}.jpg') center/cover no-repeat"` : '';
        const isMac = MAC_FAMILY.includes(sc.id);
        const busy = this._applyingScheme === sc.id;
        return `<div class="scheme-card${sc.id === active ? ' on' : ''}${busy ? ' applying' : ''}" data-scheme="${this.esc(sc.id)}">
          <div class="scheme-thumb ${thumbClass}"${thumbStyle}><span></span><span></span><span></span></div>
          <div class="scheme-info">
            <b>${this.esc(sc.name)} ${sc.builtin ? `<em class="${isMac ? 'mac' : ''}">${T(isMac ? '仿 macOS' : '内置方案')}</em>` : `<em>${T('我的预设')}</em>`}</b>
            <small>${chips.map(c => this.esc(c)).join(' · ')}</small>
          </div>
          <div class="scheme-acts">
            <button class="ghost-btn" data-sch-apply="${this.esc(sc.id)}"${busy ? ' disabled' : ''}>${busy ? T('正在应用…') : T('一键应用')}</button>
            <button class="icon-btn" data-sch-rename="${this.esc(sc.id)}" title="${T('重命名')}"><svg class="ic"><use href="#i-note"/></svg></button>
            ${!sc.builtin ? `<button class="icon-btn" data-sch-del="${this.esc(sc.id)}" title="${T('删除')}"><svg class="ic"><use href="#i-trash"/></svg></button>` : ''}
          </div>
        </div>`;
      };
      const macs = MAC_FAMILY.map(id => schemes.find(s => s.id === id)).filter(Boolean);
      const classics = schemes.filter(s => s.builtin && !MAC_FAMILY.includes(s.id));
      const custom = schemes.filter(s => !s.builtin);
      const html = [];
      if (macs.length) {
        html.push(`<div class="scheme-group">${T('仿 macOS · Mac 家族')}<em>${T('五套 Dock 形态，一键切换')}</em></div>`);
        html.push(macs.map(card).join(''));
      }
      if (classics.length) {
        html.push(`<div class="scheme-group">${T('经典风格')}<em>${T('原生圆角 / 夜色霓虹')}</em></div>`);
        html.push(classics.map(card).join(''));
      }
      if (custom.length) {
        html.push(`<div class="scheme-group">${T('我的预设')}<em>${custom.length} ${T('套')}</em></div>`);
        html.push(custom.map(card).join(''));
      }
      if (!html.length) html.push(`<p class="muted">${T('还没有预设：在上方输入名称，把当前全部设置添加为预设。')}</p>`);
      list.innerHTML = html.join('');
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
            const system = sc.system || (sc.snap && sc.snap.system) || undefined;
            Store.state.schemes.push({
              id: 'sch-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5),
              name: sc.name || T('导入的方案'),
              builtin: false, at: Date.now(), snap: sc.snap, system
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
      $('#schemeWallRestore')?.addEventListener('click', async () => {
        if (!global.Native || !Native.available) return toast(T('仅桌面版可用'), 'warn');
        const r = await Native.applySchemeWallpaper('restore');
        if (r && r.ok && r.restored) {
          Store.state.settings.activeWall = '';
          Store.save(); this.paintSchemes();
          toast(T('已恢复原来的 Windows 壁纸'));
        } else if (r && r.ok) {
          toast(T('当前壁纸未被本软件改过，无需恢复'));
        } else {
          toast(T('恢复壁纸失败') + ((r && r.error) ? ' · ' + r.error : ''), 'warn');
        }
      });
      if (list) list.addEventListener('click', async e => {
        const apply = e.target.closest('[data-sch-apply]');
        if (apply) {
          if (this._applyingScheme) return;
          const sc = Store.getScheme(apply.dataset.schApply);
          if (!sc) return;
          this._applyingScheme = sc.id;
          Store.applyScheme(sc.id);
          this.applyAll(); this.paintSchemes();
          toast(T('正在应用方案') + ' · ' + sc.name + ' · ' + T('切换壁纸 / 标题栏 / 任务栏 / 开始菜单 / 右键样式…'));
          /* 方案切换的是整个 Windows 桌面风格：明暗 / 强调色 / 壁纸 / 标题栏着色 /
             任务栏 / 开始菜单 / 右键 / 桌面图标一起下发到系统，并重启资源管理器生效。 */
          const sys = await this.applySystemScheme(sc);
          this._applyingScheme = '';
          this.applyAll(); this.paintSchemes();
          if (!sys || sys.error === 'web') {
            toast(T('方案已应用') + ' · ' + sc.name + T('（当前为网页预览，系统项未下发）'));
          } else if (sys.ok === false) {
            toast(T('方案已应用') + ' · ' + sc.name + ' · ' + T('部分系统项未生效') +
              (sys.failed && sys.failed.length ? '：' + sys.failed.join(' / ') : ''), 'warn');
          } else {
            toast(T('方案已应用') + ' · ' + sc.name + ' · ' + T('Windows 壁纸、标题栏、任务栏、开始菜单与资源管理器已切换'));
          }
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
    openSettings(sec = 'tiles', opts) {
      this.switchSec(sec, opts);
    },

    switchSec(sec, opts) {
      const TITLE = {
        tiles: '桌面磁贴', layout: '布局与整理', wall: '壁纸',
        look: '外观与主题', fx: '动效',
        tilelook: '磁贴美化', iconlook: '图标美化', fontlook: '字体美化',
        taskbar: '任务栏', startmenu: '开始菜单', icons: '桌面图标',
        ctxmenu: '右键菜单', win: '同步到 Windows',
        apps: '桌面应用',
        files: '文件与解压', focus: '专注模式', perf: '性能与能力',
        schemes: '美化方案', general: '通用与启动', about: '关于'
      };
      /* 1.0.9 之前是 10 个粗分类，老存档里可能存着被拆掉的名字；
         1.0.18 起「音乐磁贴」并入桌面磁贴、「磁贴包」并入磁贴库 */
      const LEGACY = { shell: 'taskbar', system: 'files', dock: 'icons', music: 'tiles', plugin: 'tiles' };
      if (LEGACY[sec]) sec = LEGACY[sec];
      const tabs = $$('.set-tab');
      const host = tabs.find(t => t.dataset.sec === sec) || tabs[0];
      const cur = host ? host.dataset.sec : sec;
      tabs.forEach(t => t.classList.toggle('active', t === host));
      $$('.sec').forEach(s => { s.hidden = s.dataset.sec !== cur; });
      $('#setTitle').textContent = TITLE[cur] || '设置';
      /* 首屏还在 0 位：读 scrollTop 会强制整页布局（实测 ~30ms），启动时可跳过 */
      if (!(opts && opts.deferGallery)) $('.set-scroll').scrollTop = 0;
      if (cur === 'perf') this.renderPerf();
      if (cur === 'tiles') {
        if (opts && opts.deferGallery) {
          /* v1.0.22：首屏先让设置框架上屏，磁贴画廊（14 颗真实磁贴预览，约 40ms）
             等下一帧空闲再画，不再阻塞窗口首次可见。 */
          const raf = global.requestAnimationFrame || (cb => setTimeout(cb, 16));
          raf(() => setTimeout(() => {
            if (!document.querySelector('.set-tab[data-sec="tiles"]')?.classList.contains('active')) return;
            this.renderTileGallery();
          }, 0));
        } else {
          this.renderTileGallery();
        }
      }
      if (cur === 'tilelook') this.paintTileLook();
      if (cur === 'iconlook') this.paintIconLook();
      if (cur === 'fontlook') this.paintFontLook();
      if (cur === 'schemes') this.paintSchemes();
      if (cur === 'apps') this.renderDeskApps();
      if ((cur === 'taskbar' || cur === 'startmenu') && global.Native) Native.probe();
      Store.state.settings.lastSec = cur;
      Store.save();
    },

    /** 磁贴样式画廊：列出已有磁贴，点一下直接放到 Windows 桌面 */
    renderTileGallery() {
      const box = $('#tileGallery');
      if (!box || !global.Tiles || !Tiles.DEFS) return;
      const ORDER = ['weather', 'music', 'video', 'calendar', 'note', 'quick', 'sys',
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

    /** v1.0.26：磁贴库里的一键预设方案。
        一次把材质 / 阴影 / 边框 / 内边距 / 模糊配好，不用去「磁贴美化」逐项调。 */
    applyTilePreset(name) {
      const s = Store.state.settings;
      const P = {
        embed:   { tileStyle: 'clear',  alpha: 66, radius: 22, tileShadow: 'none',     tileBorder: 'none',   tilePad: 'compact', tileBlur: 'soft' },
        frost:   { tileStyle: 'liquid', alpha: 74, radius: 24, tileShadow: 'standard', tileBorder: 'subtle', tilePad: 'standard', tileBlur: 'soft' },
        clean:   { tileStyle: 'solid',  alpha: 96, radius: 18, tileShadow: 'none',     tileBorder: 'subtle', tilePad: 'standard', tileBlur: 'off' },
        default: { tileStyle: 'glass',  alpha: 66, radius: 24, tileShadow: 'standard', tileBorder: 'subtle', tilePad: 'standard', tileBlur: 'standard' }
      }[name];
      if (!P) return;
      Object.assign(s, P);
      Store.save();
      this.applyAll();
      $$('#tilePresetGrid .tile-preset').forEach(b => b.classList.toggle('on', b.dataset.tilepreset === name));
      toast(T('已应用磁贴方案') + ' · ' + T(({ embed: '嵌入式透明', frost: '磨砂玻璃', clean: '清爽纯色', default: '恢复默认' })[name]));
    },

    /** v1.0.20：设置 › 桌面应用 —— 把「能放到 Windows 桌面的东西」集中在一处：
        ① 应用（可直接打开 / 创建桌面图标 / 带磁贴的还能投放磁贴）
        ② 全部可添加到桌面的磁贴（磁贴库清单 + 导入的磁贴包）
        ③ Windows 原生系统入口（此电脑 / 回收站 / 网络 …） */
    renderDeskApps() {
      const appsBox = $('#deskAppsGrid');
      const tileBox = $('#deskTileGrid');
      const sysBox = $('#deskSysGrid');
      if (!appsBox) return;
      const esc = s => this.esc(s);
      const apps = (global.Apps && Array.isArray(Apps.LIST)) ? Apps.LIST : [];
      appsBox.innerHTML = apps.map(a => {
        const hasTile = !!(a.tile && global.Tiles && Tiles.DEFS[a.tile]);
        return `<div class="dapp-card" data-dapp="${esc(a.k)}">
          <img class="dapp-ic" data-dappimg="${esc(a.k)}" alt="" draggable="false">
          <div class="dapp-info">
            <b>${esc(T(a.n))}</b>
            <small>${esc(T(a.d))}</small>
          </div>
          <div class="dapp-acts">
            <button class="ghost-btn dapp-open" data-dapp-open="${esc(a.k)}">${T('打开')}</button>
            <button class="ghost-btn" data-dapp-icon="${esc(a.k)}"><svg class="ic"><use href="#i-plus"/></svg>${T('桌面图标')}</button>
            ${hasTile ? `<button class="ghost-btn" data-dapp-tile="${esc(a.k)}"><svg class="ic"><use href="#i-grid"/></svg>${T('磁贴')}</button>` : ''}
          </div>
        </div>`;
      }).join('');
      if (global.Apps && Apps.iconPng) {
        appsBox.querySelectorAll('img[data-dappimg]').forEach(img => {
          Apps.iconPng(img.dataset.dappimg).then(url => { if (url) img.src = url; });
        });
      }

      if (tileBox) {
        const lib = (global.Library && Array.isArray(Library.LIB)) ? Library.LIB : [];
        const tiles = lib.filter(x => x.type !== 'syslink');
        const customs = (Store.state.customTiles || []).map(c => ({
          type: 'custom', defId: c.id, n: c.name,
          d: c.desc || `${(c.items || []).length} 个入口 · ${c.author || '本地导入'}`,
          icon: c.icon || '#i-sparkle', w: c.w || 2, h: c.h || 2
        }));
        const all = tiles.concat(customs);
        tileBox.innerHTML = all.map(x => {
          const def = global.Tiles && Tiles.DEFS[x.type];
          const icon = x.icon || (def && def.icon) || '#i-sparkle';
          const w = x.w || (def && def.w) || 2, h = x.h || (def && def.h) || 2;
          const n = (Store.state.tiles || []).filter(t => t.type === x.type &&
            (x.type !== 'custom' || t.def === x.defId) && t.desk === true).length;
          return `<div class="dapp-tcard">
            <span class="dapp-tbadge"><svg class="ic"><use href="${esc(icon)}"/></svg></span>
            <div class="dapp-info">
              <b>${esc(T(x.n))}${n ? `<em>×${n}</em>` : ''}</b>
              <small>${esc(T(x.d))}</small>
            </div>
            <div class="dapp-acts">
              <span class="dapp-size">${w}×${h}</span>
              <button class="ghost-btn" data-dapp-tileadd="${esc(x.type)}" data-def="${esc(x.defId || '')}">${T('添加到桌面')}</button>
            </div>
          </div>`;
        }).join('');
      }

      if (sysBox) {
        const sys = ((global.Library && Array.isArray(Library.LIB)) ? Library.LIB : []).filter(x => x.type === 'syslink');
        sysBox.innerHTML = sys.map(x => `<div class="dapp-scard">
          <span class="dapp-sic"><svg class="ic"><use href="${esc(x.icon || '#i-link')}"/></svg></span>
          <div class="dapp-info"><b>${esc(T(x.n))}</b><small>${esc(T(x.d))}</small></div>
          <button class="ghost-btn" data-dapp-sysadd="${esc(x.entry)}">${T('添加到桌面')}</button>
        </div>`).join('');
      }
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
      if (global.VideoPlayer && typeof VideoPlayer.close === 'function') {
        try { VideoPlayer.close(); } catch (e) { /* 忽略 */ }
      } else {
        $('#vidwin')?.classList.remove('open');
      }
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
        /* v1.0.21：磁贴统一风格 / 字体设置页的说明与预览要跟着刷新（applyAll 已重画控件与桌面） */
        if (k === 'tileShadow' || k === 'tileBorder' || k === 'tilePad' || k === 'tileBlur') this.paintTileLook();
        if (k === 'fontSize' || k === 'fontSmooth' || k === 'uiFont') this.paintFontLook();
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

      /* 系统打开方式：登记 / 撤销文件关联 */
      const faBridge = () => window.InfiniteDeskBridge && window.InfiniteDeskBridge.system
        && window.InfiniteDeskBridge.system.fileAssoc;
      const paintFileAssoc = async () => {
        const set = await faBridge()?.({ action: 'status' });
        for (const kind of ['video', 'archive']) {
          const el = $(kind === 'video' ? '#faVideoState' : '#faArchiveState');
          if (!el) continue;
          const st = set && set[kind];
          if (!set || set.ok === false) { el.textContent = T('桌面版可查看本机状态'); continue; }
          el.textContent = st && st.registered
            ? T('已登记 · 关联 ') + st.linked + '/' + st.extensions + T(' 种扩展名')
            : T('未登记 · 可在右键「打开方式」里选它');
        }
      };
      if (faBridge()) paintFileAssoc();
      document.addEventListener('click', async e => {
        const btn = e.target.closest('#settings [data-fa]');
        if (!btn) return;
        e.preventDefault();
        const fn = faBridge();
        if (!fn) { toast(T('需要桌面版才能设置系统打开方式'), 'warn'); return; }
        btn.disabled = true;
        const r = await fn({ action: btn.dataset.fa, kind: btn.dataset.faKind });
        btn.disabled = false;
        toast(r && r.ok ? T('已更新系统打开方式') : ((r && r.error) || T('操作失败')), r && r.ok ? '' : 'warn');
        paintFileAssoc();
      });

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

      /* v1.0.21：磁贴美化 / 图标美化 / 字体美化 */
      this.bindLook();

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
        if (k === 'merge') {
          const lv = { always: '仅图标', whenfull: '挤满才合并', never: '图标 + 标题' }[b.dataset.v] || b.dataset.v;
          toast('任务栏按钮：' + lv + ' · 重启资源管理器后生效');
        }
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

      /* Windows 11 小组件板：勾选要发布的小组件 → 主进程写共享 JSON，
         由随包分发的 MSIX 原生提供程序（native/widget-provider）读取并渲染。 */
      {
        const B = window.InfiniteDeskBridge;
        const api = B && B.widgetBoard ? B.widgetBoard : null;
        const SET_KEY = 'wboard';

        /* 可发布的小组件目录（与 native/widget-provider/Cards.cs 的 CardDef 一致） */
        const CATALOG = [
          { key: 'clock', name: '时钟天气', desc: '实时天气 + 当前时间' },
          { key: 'sys', name: '系统监控', desc: 'CPU 与内存占用' },
          { key: 'calendar', name: '日历', desc: '当月月历' },
          { key: 'note', name: '便签', desc: '第一条便签' },
          { key: 'notes', name: '便签墙', desc: '最多五条便签' },
          { key: 'music', name: '音乐', desc: '当前播放的曲目' },
          { key: 'quick', name: '快捷开关', desc: '常用开关的当前状态' }
        ];

        const getSel = () => {
          const v = (Store.state.settings || {})[SET_KEY];
          /* 没设置过时默认全选：提供程序把「从未设置」当作全部启用 */
          return Array.isArray(v) ? v.slice() : CATALOG.map(c => c.key);
        };
        const setSel = list => {
          Store.state.settings[SET_KEY] = list;
          Store.save();
        };

        const statusEl = $('#wboardStatus');
        const setStatus = txt => {
          const el = statusEl;
          if (!el) return;
          el.textContent = txt;
        };

        const paintList = () => {
          const box = $('#wboardList');
          if (!box) return;
          const sel = getSel();
          box.innerHTML = CATALOG.map(c => `
            <label class="wb-item">
              <input type="checkbox" data-wb="${c.key}" ${sel.includes(c.key) ? 'checked' : ''}>
              <span><b>${c.name}</b><small>${c.desc}</small></span>
            </label>`).join('');
        };

        const paintStatus = (st) => {
          if (!st) return;
          if (!api) {
            setStatus(I18N.t('小组件板需要桌面版'));
            return;
          }
          if (!st.ok) {
            setStatus(I18N.t('数据通道未启动'));
            return;
          }
          /* 数据文件多久没更新了：提供程序读的就是它 */
          let extra = '';
          if (st.written && st.ageMs >= 0) {
            const sec = Math.round(st.ageMs / 1000);
            extra = I18N.t(' · 数据已同步') + (sec < 5 ? '' : ' ' + sec + I18N.t(' 秒前'));
          }
          /* 提供程序是否随当前安装形态就位 */
          const where = st.packaged
            ? I18N.t(' · MSIX 已安装')
            : (st.providerPresent ? I18N.t(' · 提供程序就位') : I18N.t(' · 需 MSIX 安装后生效'));
          setStatus(I18N.t('数据通道运行中，已发布 ') + getSel().length
            + I18N.t(' 个小组件') + where + extra);
        };

        if (!api) {
          setStatus(I18N.t('小组件板需要桌面版'));
        } else {
          paintList();
          api.status().then(paintStatus).catch(() => {});

          /* 勾选变化：存下来并立即同步给提供程序 */
          $('#wboardList')?.addEventListener('change', e => {
            const cb = e.target.closest('input[data-wb]');
            if (!cb) return;
            const sel = getSel();
            const k = cb.dataset.wb;
            const i = sel.indexOf(k);
            if (cb.checked && i < 0) sel.push(k);
            else if (!cb.checked && i >= 0) sel.splice(i, 1);
            setSel(sel);
            api.start(sel).then(paintStatus).catch(() => {});
            /* 立刻把当前数据推一份过去 */
            if (global.WidgetFeed) WidgetFeed.push(sel);
          });

          $('#wboardInstall')?.addEventListener('click', async () => {
            const sel = getSel();
            if (!sel.length) return toast(I18N.t('先勾选要发布的小组件'), 'warn');
            const st = await api.start(sel);
            paintStatus(st);
            /* 立刻把当前数据推一份过去，不等定时器 */
            if (global.WidgetFeed) WidgetFeed.push(sel);
            toast(I18N.t('已同步；首次使用请用 MSIX 包安装，再按 Win+W 在「添加小组件」里找到 InfiniteDesk'));
          });

          $('#wboardOpen')?.addEventListener('click', async () => {
            await api.openBoard();
          });

          $('#wboardStop')?.addEventListener('click', async () => {
            const st = await api.stop();
            paintStatus(st);
            toast(I18N.t('数据通道已停止'));
          });
        }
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

      /* 设置 › 桌面应用：打开 / 桌面图标 / 磁贴 / 磁贴添加到桌面 / 系统入口 */
      document.addEventListener('click', e => {
        const open = e.target.closest('[data-dapp-open]');
        if (open && global.Apps) { Apps.open(open.dataset.dappOpen); return; }
        const dicon = e.target.closest('[data-dapp-icon]');
        if (dicon && global.Apps) { Apps.addDesktopIcon(dicon.dataset.dappIcon); return; }
        const dtile = e.target.closest('[data-dapp-tile]');
        if (dtile && global.Apps) {
          const a = Apps.find(dtile.dataset.dappTile);
          if (a && a.tile && global.Library) Library.addToDesktop(a.tile);
          return;
        }
        const tadd = e.target.closest('[data-dapp-tileadd]');
        if (tadd && global.Library) {
          const ty = tadd.dataset.dappTileadd;
          Library.addToDesktop(ty === 'custom' ? 'custom' : ty, tadd.dataset.def || '').then(() => {
            if ($('#deskAppsGrid') && Store.state.settings.lastSec === 'apps') this.renderDeskApps();
          });
          return;
        }
        const sadd = e.target.closest('[data-dapp-sysadd]');
        if (sadd && global.SystemEntries) {
          SystemEntries.tile(sadd.dataset.dappSysadd).then(() => {
            if ($('#deskAppsGrid') && Store.state.settings.lastSec === 'apps') this.renderDeskApps();
          });
        }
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
