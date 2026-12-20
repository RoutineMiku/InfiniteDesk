/* ============================================================
   apps.js — 应用栏目：把软件功能单独做成 Windows 桌面图标 / 磁贴
   ------------------------------------------------------------
   每个入口对应一个可以独立打开的窗口或磁贴：
     · 桌面图标 → 在真实桌面创建 .lnk（带重新设计的 ICO），双击直接
       拉起对应功能窗口（--popup=video / fm / archive / tools / trash）
     · 磁贴     → 直接放到 Windows 桌面磁贴层（有对应磁贴类型时）

   v1.0.19：图标不再走「渐变色块 + <use> 外链 SVG」——独立 SVG 文档
   引用不到页面里的 <symbol>，画出来只剩纯色方块。现在整个图标都在
   Canvas 里完成：双色渐变基底 + 顶部柔光 + 斜向玻璃高光 + 底部压暗
   + 内描边 + 带投影的白色符号，和品牌图标的 ∞ 紫粉渐变一个路子。
   ============================================================ */
(function (global) {
  'use strict';

  /* glyph：24×24 坐标系里的描边路径；fills：填充路径；dots：[cx, cy, r] 实心圆 */
  const LIST = [
    {
      k: 'video', n: '视频播放器', d: '独立播放窗口 · 本地视频、播放列表、字幕、截图',
      icon: '#i-video', color: '#0EA5E9', color2: '#4F46E5', flag: '--popup=video', tile: 'video',
      glyph: [
        'M3.2 7.4A2.9 2.9 0 0 1 6.1 4.5h6.2a2.9 2.9 0 0 1 2.9 2.9v8.2a2.9 2.9 0 0 1-2.9 2.9H6.1a2.9 2.9 0 0 1-2.9-2.9z',
        'M15.2 10.2l4.4-2.5a.7.7 0 0 1 1.1.6v6.4a.7.7 0 0 1-1.1.6l-4.4-2.5z'
      ],
      fills: ['M7.6 8.5l5 3.2-5 3.2z']
    },
    {
      k: 'music', n: '音乐播放器', d: '本地音频 + 系统正在播放 · 律动与歌词',
      icon: '#i-music', color: '#EC4899', color2: '#9333EA', flag: '--panel=settings&sec=tiles', tile: 'music',
      glyph: ['M9 17.4V6.3l10-2v11.1'],
      dots: [[6.4, 17.4, 2.6], [16.4, 15.4, 2.6]]
    },
    {
      k: 'fm', n: '文件管理器', d: '像资源管理器一样浏览、搜索、管理本机文件',
      icon: '#i-folder', color: '#6366F1', color2: '#3B82F6', flag: '--popup=fm', tile: null,
      glyph: [
        'M3 7.3A2.3 2.3 0 0 1 5.3 5h3.4l2.1 2.3h8A2.2 2.2 0 0 1 21 9.5v7.2a2.3 2.3 0 0 1-2.3 2.3H5.3A2.3 2.3 0 0 1 3 16.7z',
        'M7 13.6h6.4M7 16.4h4.2'
      ]
    },
    {
      k: 'archive', n: '解压缩', d: 'ZIP / 7Z / TAR.GZ 压缩与解压',
      icon: '#i-archive', color: '#F59E0B', color2: '#EA580C', flag: '--popup=archive', tile: 'archive',
      glyph: [
        'M3.6 5.6A1.6 1.6 0 0 1 5.2 4h13.6a1.6 1.6 0 0 1 1.6 1.6v1.9a1.6 1.6 0 0 1-1.6 1.6H5.2a1.6 1.6 0 0 1-1.6-1.6z',
        'M5.4 9.1v8.3a2.1 2.1 0 0 0 2.1 2.1h9a2.1 2.1 0 0 0 2.1-2.1V9.1',
        'M12 5.3v2.6'
      ],
      fills: ['M10 12.1h4v2.3h-4z']
    },
    {
      k: 'tools', n: '实用工具箱', d: '十多个纯本地小工具 · 编码、哈希、时钟、换算',
      icon: '#i-tool', color: '#10B981', color2: '#0D9488', flag: '--popup=tools', tile: 'toolbox',
      glyph: [
        'M3.8 9.4A2.2 2.2 0 0 1 6 7.2h12a2.2 2.2 0 0 1 2.2 2.2v8.2a2.2 2.2 0 0 1-2.2 2.2H6a2.2 2.2 0 0 1-2.2-2.2z',
        'M9 7.2V5.8A1.8 1.8 0 0 1 10.8 4h2.4A1.8 1.8 0 0 1 15 5.8v1.4',
        'M3.8 12.7h16.4'
      ],
      fills: ['M10.4 12.3h3.2v2.9h-3.2z']
    },
    {
      k: 'trash', n: '垃圾箱', d: '定时清理，可还原',
      icon: '#i-trash', color: '#64748B', color2: '#334155', flag: '--popup=trash', tile: 'trash',
      glyph: [
        'M5 7.2h14',
        'M9.2 7V5.4A1.4 1.4 0 0 1 10.6 4h2.8a1.4 1.4 0 0 1 1.4 1.4V7',
        'M6.4 7l.9 11.6a1.6 1.6 0 0 0 1.6 1.4h6.2a1.6 1.6 0 0 0 1.6-1.4L18.6 7',
        'M10 11.2v5.2M14 11.2v5.2'
      ]
    },
    {
      k: 'vpn', n: '网络 VPN', d: '订阅 · 节点 · mihomo / clash 内核 · 系统代理',
      icon: '#i-shield', color: '#6366F1', color2: '#0EA5E9', flag: '--popup=vpn', tile: 'vpn',
      glyph: [
        'M12 3.4l7 2.6v5.4c0 4.2-2.9 7.6-7 9.2-4.1-1.6-7-5-7-9.2V6z',
        'M9.2 12.1l2 2 3.6-3.9'
      ]
    },
    {
      k: 'settings', n: '控制面板', d: '打开 InfiniteDesk 控制面板，调整外观与系统',
      icon: '#i-gear', color: '#8B5CF6', color2: '#6D28D9', flag: '--panel=settings&sec=look', tile: null,
      glyph: [
        'M12 15.1a3.1 3.1 0 1 0 0-6.2 3.1 3.1 0 0 0 0 6.2z',
        'M12 3v2.2M12 18.8V21M3 12h2.2M18.8 12H21M5.7 5.7l1.6 1.6M16.7 16.7l1.6 1.6M18.3 5.7l-1.6 1.6M7.3 16.7l-1.6 1.6'
      ]
    },
    {
      k: 'library', n: '磁贴库', d: '全部桌面磁贴与磁贴包，一键添加到桌面',
      icon: '#i-apps', color: '#F97316', color2: '#EC4899', flag: '--panel=library&cat=all', tile: null,
      glyph: [
        'M4 5.6A1.6 1.6 0 0 1 5.6 4h3.3A1.6 1.6 0 0 1 10.5 5.6v3.3A1.6 1.6 0 0 1 8.9 10.5H5.6A1.6 1.6 0 0 1 4 8.9z',
        'M13.5 5.6A1.6 1.6 0 0 1 15.1 4h3.3A1.6 1.6 0 0 1 20 5.6v3.3a1.6 1.6 0 0 1-1.6 1.6h-3.3a1.6 1.6 0 0 1-1.6-1.6z',
        'M4 14.5a1.6 1.6 0 0 1 1.6-1.6h3.3a1.6 1.6 0 0 1 1.6 1.6v3.3A1.6 1.6 0 0 1 8.9 19.4H5.6A1.6 1.6 0 0 1 4 17.8z',
        'M16.8 13.6v6.6M13.5 16.9h6.6'
      ]
    },
    {
      k: 'schemes', n: '美化方案', d: '一键改变整个 Windows 桌面：壁纸、标题栏、任务栏、开始菜单',
      icon: '#i-palette', color: '#A855F7', color2: '#F43F5E', flag: '--panel=settings&sec=schemes', tile: null,
      glyph: ['M6.6 18.2C4.5 16.5 4 13.6 4 11.5', 'M14.6 6.2l3.2 3.2'],
      fills: [
        'M12 3.2l1.9 4.8 4.8 1.9-4.8 1.9L12 16.8l-1.9-4.9L5.3 9.9l4.8-1.9z',
        'M18.2 15.2l.9 2.2 2.2.9-2.2.9-.9 2.2-.9-2.2-2.2-.9 2.2-.9z'
      ]
    },
    {
      k: 'search', n: '全局搜索', d: '搜索磁贴、设置项与本机文件',
      icon: '#i-search', color: '#06B6D4', color2: '#2563EB', flag: '--panel=search', tile: null,
      glyph: ['M10.8 4.4a6.4 6.4 0 1 0 0 12.8 6.4 6.4 0 0 0 0-12.8z', 'M15.7 15.7l4.6 4.6']
    }
  ];

  const EN_NAMES = {
    video: 'InfiniteDesk Video', music: 'InfiniteDesk Music', fm: 'InfiniteDesk Files',
    archive: 'InfiniteDesk Archive', tools: 'InfiniteDesk Tools', trash: 'InfiniteDesk Trash',
    settings: 'InfiniteDesk Panel', library: 'InfiniteDesk Library',
    schemes: 'InfiniteDesk Schemes', search: 'InfiniteDesk Search'
  };

  function roundRect(ctx, x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }

  function shade(hex, amt) {
    const m = /^#?([0-9a-fA-F]{6})$/.exec(String(hex || ''));
    if (!m) return '#241C46';
    const n = parseInt(m[1], 16);
    const ch = i => Math.max(0, Math.min(255, Math.round(((n >> (i * 8)) & 255) * (1 + amt))));
    return '#' + [2, 1, 0].map(i => ch(i).toString(16).padStart(2, '0')).join('');
  }

  /** 在 Canvas 里画一张 256×256 的精致应用图标（同步完成，返回 PNG dataURL） */
  function drawIcon(a) {
    const S = 256, M = 10, size = S - M * 2, R = size * 0.245;
    const cv = document.createElement('canvas');
    cv.width = S; cv.height = S;
    const ctx = cv.getContext('2d');
    const c1 = a.color || '#6C5CE7';
    const c2 = a.color2 || shade(c1, -0.35);

    /* 1) 外投影：让图标在浅色桌面/卡片上有悬浮感 */
    ctx.save();
    ctx.shadowColor = 'rgba(14,10,40,.32)';
    ctx.shadowBlur = 18;
    ctx.shadowOffsetY = 8;
    ctx.fillStyle = '#0E0A28';
    roundRect(ctx, M, M, size, size, R);
    ctx.fill();
    ctx.restore();

    /* 2) 双色对角渐变基底 */
    const g = ctx.createLinearGradient(M, M, M + size, M + size);
    g.addColorStop(0, shade(c1, 0.12));
    g.addColorStop(0.52, c1);
    g.addColorStop(1, c2);
    roundRect(ctx, M, M, size, size, R);
    ctx.fillStyle = g;
    ctx.fill();

    /* 3) 内部光影（裁剪在圆角内） */
    ctx.save();
    roundRect(ctx, M, M, size, size, R);
    ctx.clip();
    const rg = ctx.createRadialGradient(M + size * 0.24, M + size * 0.04, 4, M + size * 0.24, M + size * 0.10, size * 0.86);
    rg.addColorStop(0, 'rgba(255,255,255,.46)');
    rg.addColorStop(0.42, 'rgba(255,255,255,.10)');
    rg.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = rg;
    ctx.fillRect(M, M, size, size);
    const lg = ctx.createLinearGradient(0, M + size * 0.42, 0, M + size);
    lg.addColorStop(0, 'rgba(10,6,32,0)');
    lg.addColorStop(1, 'rgba(10,6,32,.28)');
    ctx.fillStyle = lg;
    ctx.fillRect(M, M, size, size);
    /* 斜向玻璃高光条 */
    ctx.save();
    ctx.globalAlpha = 0.15;
    ctx.fillStyle = '#fff';
    ctx.beginPath();
    ctx.moveTo(M, M + size * 0.54);
    ctx.lineTo(M + size * 0.64, M);
    ctx.lineTo(M + size * 0.88, M);
    ctx.lineTo(M, M + size * 0.88);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
    /* 内侧细亮线 */
    ctx.strokeStyle = 'rgba(255,255,255,.12)';
    ctx.lineWidth = 2;
    roundRect(ctx, M + 7, M + 7, size - 14, size - 14, Math.max(8, R - 6));
    ctx.stroke();
    ctx.restore();

    /* 4) 外沿描边：上亮下暗的玻璃边框 */
    ctx.lineWidth = 2.4;
    ctx.strokeStyle = 'rgba(255,255,255,.46)';
    roundRect(ctx, M + 1.2, M + 1.2, size - 2.4, size - 2.4, R - 1.1);
    ctx.stroke();
    ctx.lineWidth = 1.4;
    ctx.strokeStyle = 'rgba(10,6,32,.20)';
    roundRect(ctx, M + 0.7, M + 0.7, size - 1.4, size - 1.4, R - 0.5);
    ctx.stroke();

    /* 5) 白色符号（带轻微投影） */
    const gl = size * 0.52 / 24;
    const off = M + (size - 24 * gl) / 2;
    ctx.save();
    ctx.translate(off, off);
    ctx.scale(gl, gl);
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.shadowColor = 'rgba(12,8,36,.38)';
    ctx.shadowBlur = 3.5;
    ctx.shadowOffsetY = 1.1;
    ctx.strokeStyle = '#FFFFFF';
    ctx.fillStyle = '#FFFFFF';
    ctx.lineWidth = 1.72;
    (a.glyph || []).forEach(d => { try { ctx.stroke(new Path2D(d)); } catch (e) { /* 忽略无效路径 */ } });
    (a.fills || []).forEach(d => { try { ctx.fill(new Path2D(d)); } catch (e) { /* 忽略 */ } });
    (a.dots || []).forEach(([x, y, r]) => {
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
    });
    ctx.restore();

    return cv.toDataURL('image/png');
  }

  const _pngCache = new Map();

  const Apps = {
    LIST,
    find(key) { return LIST.find(a => a.k === key) || null; },

    /** 应用图标 PNG（dataURL，带缓存；磁贴库预览与桌面图标共用同一张） */
    iconPng(key) {
      const a = this.find(key);
      if (!a) return Promise.resolve('');
      if (_pngCache.has(key)) return Promise.resolve(_pngCache.get(key));
      let url = '';
      try { url = drawIcon(a); } catch (e) { url = ''; }
      _pngCache.set(key, url);
      return Promise.resolve(url);
    },

    async addDesktopIcon(key) {
      const a = this.find(key);
      if (!a) return false;
      const B = global.InfiniteDeskBridge;
      if (!B || !B.system || !B.system.deskIcon) {
        UI.toast(I18N.t('创建桌面图标需要桌面版'), 'warn');
        return false;
      }
      const name = I18N.lang() === 'en-US' ? (EN_NAMES[key] || a.n) : I18N.t(a.n);
      const png = await this.iconPng(key);
      UI.toast(I18N.t('正在创建桌面图标') + ' · ' + name);
      const r = await B.system.deskIcon({ name, app: a.flag || '', png });
      UI.toast(r && r.ok
        ? I18N.t('桌面图标已创建') + ' · ' + name + '（桌面）'
        : I18N.t('创建失败') + ' · ' + ((r && r.error) || ''), r && r.ok ? '' : 'warn');
      return !!(r && r.ok);
    },

    /** 作为磁贴放到 Windows 桌面 */
    async addTile(key) {
      const a = this.find(key);
      if (!a || !a.tile || !global.Tiles || !Tiles.DEFS[a.tile]) return false;
      if (global.Library && Library.addToDesktop) return Library.addToDesktop(a.tile);
      if (global.Desktop) Desktop.addTile(a.tile, { desk: true });
      return true;
    },

    /** 在应用内直接打开（控制面板/桌面层都可用） */
    open(key) {
      const B = global.InfiniteDeskBridge;
      if (key === 'video') {
        if (global.VideoPlayer) return VideoPlayer.open('');
        return;
      }
      if (key === 'fm' && global.FileMgr) return FileMgr.open('root');
      if (key === 'archive' && global.Archiver) return Archiver.open();
      if (key === 'tools' && global.Toolbox) return Toolbox.open('b64');
      if (key === 'trash' && global.Panels) return Panels.openTrashWindow();
      /* v1.0.24：桌面应用里的「网络 VPN」之前没有分支，点了直接掉到
         B.system.open(key)（system:open 只认系统入口白名单），所以毫无反应。 */
      if (key === 'vpn' && global.VPN) return VPN.open();
      if (key === 'music') {
        if (global.Panels) Panels.openSettings('tiles');
        if (global.Tiles && Tiles.refreshTile) Tiles.refreshTile('music');
        return;
      }
      if (key === 'settings' && global.Panels) return Panels.openSettings('look');
      if (key === 'library' && global.Library) return Library.open('apps');
      if (key === 'schemes' && global.Panels) return Panels.openSettings('schemes');
      if (key === 'search' && global.Panels) return Panels.openSearch();
      if (B && B.system && B.system.open) B.system.open(key);
    }
  };

  global.Apps = Apps;
})(window);
