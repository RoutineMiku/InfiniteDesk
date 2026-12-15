/* ============================================================
   store.js — 状态持久化（localStorage 存元数据，IndexedDB 存文件字节）
   ============================================================ */
(function (global) {
  'use strict';

  const KEY = 'infinitedesk.state.v1';
  const DB_NAME = 'infinitedesk';
  const DB_STORE = 'blobs';

  const DEFAULTS_VFS = () => {
    const now = Date.now();
    const d = n => now - n * 864e5;
    return [
      { id: 'pc-desktop',   name: '桌面', parent: 'root', kind: 'folder', sys: true, mtime: d(0) },
      { id: 'pc-downloads', name: '下载', parent: 'root', kind: 'folder', sys: true, mtime: d(1) },
      { id: 'pc-docs',      name: '文档', parent: 'root', kind: 'folder', sys: true, mtime: d(2) },
      { id: 'pc-pics',      name: '图片', parent: 'root', kind: 'folder', sys: true, mtime: d(3) },
      { id: 'pc-videos',    name: '视频', parent: 'root', kind: 'folder', sys: true, mtime: d(4) },
      { id: 'pc-music',     name: '音乐', parent: 'root', kind: 'folder', sys: true, mtime: d(5) },

      { id: 'n1', name: '季度汇报_终稿.pptx', parent: 'pc-docs', kind: 'file', size: 7550000, mtime: d(2) },
      { id: 'n2', name: '预算表_2027.xlsx',   parent: 'pc-docs', kind: 'file', size: 342000,  mtime: d(6) },
      { id: 'n3', name: '.gitignore',        parent: 'pc-docs', kind: 'file', size: 180,     mtime: d(9), hidden: true },
      { id: 'n4', name: 'desktop.ini',       parent: 'pc-desktop', kind: 'file', size: 320,  mtime: d(20), hidden: true },
      { id: 'n5', name: '会议记录.md',        parent: 'pc-desktop', kind: 'file', size: 4096, mtime: d(1) },
      { id: 'n6', name: 'wallpaper.mp4',     parent: 'pc-videos', kind: 'file', size: 132000000, mtime: d(4) },
      { id: 'n7', name: '封面_01.png',        parent: 'pc-pics',  kind: 'file', size: 2400000, mtime: d(3) },
      { id: 'n8', name: '安装包_3.0.exe',     parent: 'pc-downloads', kind: 'file', size: 18600000, mtime: d(1) },
      { id: 'n9', name: '.thumbcache_256.db', parent: 'pc-pics',  kind: 'file', size: 88000, mtime: d(8), hidden: true }
    ];
  };

  const DEFAULTS = () => ({
    v: 1,
    tiles: [
      { id: 'weather', type: 'weather', col: 0, row: 0, w: 2, h: 2, variant: 'glass', desk: false },
      { id: 'music',   type: 'music',   col: 2, row: 0, w: 2, h: 2, variant: 'cover', desk: false },
      { id: 'trash',   type: 'trash',   col: 0, row: 2, w: 2, h: 2, variant: 'glass', desk: false },
      { id: 'archive', type: 'archive', col: 2, row: 2, w: 2, h: 2, variant: 'glass', desk: false },
      { id: 'folder',  type: 'folder',  col: 4, row: 0, w: 2, h: 1, variant: 'default', desk: false },
      { id: 'sys',     type: 'sys',     col: 4, row: 1, w: 1, h: 1, variant: 'ring', desk: false },
      { id: 'note',    type: 'note',    col: 5, row: 1, w: 1, h: 1, variant: 'paper', desk: false },
      { id: 'calendar', type: 'calendar', col: 4, row: 2, w: 2, h: 2, variant: 'glass', desk: false },
      { id: 'quick',   type: 'quick',   col: 0, row: 4, w: 2, h: 1, variant: 'glass', desk: false },
      { id: 'toolbox', type: 'toolbox', col: 2, row: 4, w: 2, h: 2, variant: 'glass', desk: false },
      { id: 'hub',     type: 'hub',     col: 4, row: 4, w: 2, h: 2, variant: 'glass', desk: false },
      { id: 'bigfolder_demo', type: 'bigfolder', col: 0, row: 6, w: 4, h: 3, variant: 'glass', name: '项目资料 · 展板', desk: false }
    ],
    settings: {
      accent: '#6C5CE7',
      preset: 'mac',
      alpha: 66,
      radius: 24,
      snap: true,
      video: false,
      retention: 3,          // 天，0 = 永久
      archiveFormat: 'zip',  // zip | 7z | tar.gz
      forceClose: true,      // 删除前结束占用文件的进程
      fxDelete: 'shatter',   // shatter | fade | off
      fxUnzip: 'release',    // release | fade | off
      lnfx: true,            // 启动器毛玻璃与动效
      sysRate: '3',          // 系统磁贴刷新秒数
      noteSize: 'md',        // sm | md | lg
      mode: 'desktop',       // desktop 磁贴铺在桌面 | inapp 收进工作台
      onboarded: false,      // 是否完成首次引导
      lang: 'auto',          // auto | zh-CN | en-US
      showHidden: false,     // 文件管理器显示隐藏文件
      fmView: 'list',        // list | grid
      fmSort: 'time',        // time | name | size | type
      searchAll: false,      // 文件管理器全盘搜索
      fmIndex: false,        // 文件管理器优先使用极速索引（Everything 式）

      /* ---- 桌面图标（真实 Windows 桌面） ---- */
      iconSize: 'medium',    // large | medium | small

      /* ---- 本地媒体（音乐 / 视频壁纸） ---- */
      musicPath: '',         // 本地音频绝对路径（音乐磁贴真的用它播放）
      wallPath: '',          // 本地视频绝对路径（视频壁纸）

      /* ---- 天气 ---- */
      wCity: '',             // 手动指定城市（空 = 自动定位）
      wUnit: 'C',            // C | F

      /* ---- 右键菜单 ---- */
      ctxMenu: 'modern',     // modern | classic | compact
      ctxEnabled: true,      // 启用本应用自定义右键菜单

      /* ---- 动效 ---- */
      fxLevel: 'normal',     // off | subtle | normal | vivid
      fxEnter: 'rise',       // rise | pop | fade | flip   磁贴入场
      slideAnim: true,       // 工作台滑动翻页

      /* ---- 同步到 Windows 系统（v1.0.13：只有这一页会写系统） ----
         winSync 已删除：风格预设不再连带写系统，点预设只换软件自己的皮肤。 */
      winTheme: 'auto',      // auto（不修改）| light | dark   系统明暗
      winAccent: 'off',      // off | app            系统强调色跟随应用
      winTransparency: true, // 系统透明效果

      /* ---- 桌面图标 / 任务栏按钮（图标与右键分区） ---- */
      winExt: true,          // 显示文件扩展名（写 HideFileExt=0）
      winHiddenFiles: false, // 隐藏受保护的系统文件
      winAutoArrange: false, // 自动排列桌面图标
      winHideIcons: false,   // 隐藏全部桌面图标
      tbEndTask: true,       // 任务栏「显示桌面」按钮
      surfaceCtx: true,      // 磁贴层接管桌面右键

      /* ---- 美化方案记忆 ---- */
      activeScheme: '',      // 当前方案 id

      /* 系统外观：任务栏材质、任务栏布局、开始菜单（见 js/core/native.js） */
      shell: {
        taskbar: 'translucent', // opaque | translucent | accent | full —— 出厂即透明任务栏
        tbAlpha: 25,         // 0-100，越大越实
        tbTint: 'auto',      // auto | light | dark | #RRGGBB
        tbSecondary: true,   // 同步副屏任务栏
        align: 'center',     // center | left
        iconSize: 'default',  // small | default | large（任务栏图标大小）
        search: 'box',       // hidden | icon | box
        merge: 'whenfull',   // always | whenfull | never —— Start11 式窗口合并方式
        widgets: 'on',
        taskview: 'on',
        recommendations: 'on',
        autoApply: true,     // 启动时自动套用布局项
        lnSkin: 'auto',      // auto | glass | classic | min
        lnMenu: false,       // 增强菜单：可选，默认关闭，系统开始菜单为主

        tbWatch: true,       // 常驻保持：explorer 重启后自动补写材质
        tbAutoHide: false,   // 任务栏自动隐藏（唯一能让壁纸 100% 露出来的做法）
        ctxMode: 'win11',    // win11 系统 Win11 风格 | win10 还原经典右键

        /* ---- 开始菜单美化（作用在系统开始菜单本身） ---- */
        smTheme: 'auto',     // auto | light | dark        应用明暗
        smAccent: 'off',     // off | app | #RRGGBB      强调色跟随
        smStyle: 'system',   // system | acrylic | blur | clear | opaque
        smAlpha: 62,         // 0-100 材质强度
        smTint: 'auto',      // auto | light | dark | #RRGGBB
        smCorner: 'default', // default | small | large | none
        smBorder: 'auto',    // auto | none | #RRGGBB
        smRec: true,         // 显示推荐内容
        smRecentApp: true,   // 显示最近添加的应用
        smRecentDoc: true,   // 显示最近打开的项目
        smWatcher: true      // 常驻监听，开始菜单每次打开时自动套用
      }
    },
    /** 导入的磁贴定义（只声明、不执行代码） */
    customTiles: [],
    /** 文件管理器的虚拟索引：替代「此电脑」的浏览体验 */
    vfs: DEFAULTS_VFS(),
    /** 音乐音源：本地播放 + 主流音乐平台网页版直达 */
    sources: [
      { k: 'local', n: '本地播放器' },
      { k: 'netease', n: '网易云', url: 'https://music.163.com' },
      { k: 'qq', n: 'QQ音乐', url: 'https://y.qq.com' },
      { k: 'kugou', n: '酷狗', url: 'https://www.kugou.com' },
      { k: 'spotify', n: 'Spotify', url: 'https://open.spotify.com' }
    ],
    trash: [],
    installed: ['trash', 'archive', 'weather', 'music'],
    /* 文件夹磁贴的初始内容：**演示数据**，只有名字和大小，没有真实字节。
       拖进来的文件才是真的（带 path / blob）。界面上要标出来，
       免得用户以为下载会拿到东西。 */
    folders: {
      folder: [
        { id: 'f1', name: '季度汇报_终稿.pptx', size: 7550000, type: 'pptx', addedAt: Date.now() - 864e5 * 2, demo: true },
        { id: 'f2', name: 'desktop-wallpaper.mp4', size: 132000000, type: 'mp4', addedAt: Date.now() - 864e5 * 5, demo: true },
        { id: 'f3', name: '夜航_示例.flac', size: 44100000, type: 'flac', addedAt: Date.now() - 864e5 * 9, demo: true }
      ],
      'bigfolder_demo': [
        { id: 'bf1', name: '项目提案_v3.pdf', kind: 'file', size: 2400000, addedAt: Date.now() - 864e5, demo: true },
        { id: 'bf2', name: '产品封面.png', kind: 'img', size: 4800000, addedAt: Date.now() - 864e5 * 2, demo: true },
        { id: 'bf3', name: '发布会录屏.mp4', kind: 'video', size: 268000000, addedAt: Date.now() - 864e5 * 3, demo: true },
        { id: 'bf4', name: '演示样带.flac', kind: 'audio', size: 88000000, addedAt: Date.now() - 864e5 * 4, demo: true },
        { id: 'bf5', name: '素材打包.zip', kind: 'zip', size: 132000000, addedAt: Date.now() - 864e5 * 5, demo: true },
        { id: 'bf6', name: '需求清单.md', kind: 'file', size: 4200, addedAt: Date.now() - 864e5, demo: true },
        { id: 'bf7', name: '流程图.png', kind: 'img', size: 1200000, addedAt: Date.now() - 864e5 * 2, demo: true },
        { id: 'bf8', name: '合同扫描.pdf', kind: 'file', size: 6400000, addedAt: Date.now() - 864e5 * 6, demo: true }
      ]
    },
    note: '记得把右键\n换回经典版',
    /* v1.0.7 — 便签改成「多条」：以前只有一整块文本，加不了第二条 */
    notes: [
      { id: 'nt_1', text: '记得把右键换回经典版', at: 0 }
    ],
    /** 多套桌面风格方案：一键切换的是整个 Windows 桌面（系统明暗 / 强调色 /
        任务栏 / 开始菜单 / 桌面图标 / 右键样式 / Dock），软件自身的预设只作为
        配套视觉基调，绝不再隐藏任何功能按钮。system 字段描述要下发到系统的值。 */
    schemes: [
      { id: 'sch-mac', name: '浮岛玻璃 · 晨曦', builtin: true, at: 0,
        snap: { preset: 'mac', accent: '#6C5CE7', alpha: 66, radius: 24, iconSize: 'medium', ctxMenu: 'modern', fxLevel: 'normal' },
        system: { winTheme: 'light', accent: '#6C5CE7', winAccent: 'app',
          shell: { taskbar: 'full', tbAlpha: 12, tbTint: 'light', align: 'center', iconSize: 'small', search: 'icon',
            widgets: 'off', taskview: 'off', merge: 'never', ctxMode: 'win11', lnSkin: 'glass', smTheme: 'light', smStyle: 'clear', smRec: false } } },
      { id: 'sch-win', name: '原生圆角 · 高效', builtin: true, at: 0,
        snap: { preset: 'win', accent: '#4A90E2', alpha: 82, radius: 12, iconSize: 'small', ctxMenu: 'modern', fxLevel: 'subtle' },
        system: { winTheme: 'light', accent: '#4A90E2', winAccent: 'app',
          shell: { taskbar: 'translucent', tbAlpha: 45, tbTint: 'auto', align: 'center', iconSize: 'default', search: 'box',
            widgets: 'on', taskview: 'on', merge: 'whenfull', ctxMode: 'win11', lnSkin: 'classic', smTheme: 'light', smStyle: 'system', smRec: true } } },
      { id: 'sch-neon', name: '夜色霓虹 · 沉浸', builtin: true, at: 0,
        snap: { preset: 'neon', accent: '#A78BFA', alpha: 58, radius: 28, iconSize: 'large', ctxMenu: 'compact', fxLevel: 'vivid' },
        system: { winTheme: 'dark', accent: '#A78BFA', winAccent: 'app',
          shell: { taskbar: 'full', tbAlpha: 8, tbTint: 'dark', align: 'center', iconSize: 'large', search: 'icon',
            widgets: 'off', taskview: 'off', merge: 'never', ctxMode: 'win11', lnSkin: 'glass', smTheme: 'dark', smStyle: 'blur', smRec: false } } },
      { id: 'sch-macos', name: '仿 macOS · 从容', builtin: true, at: 0,
        snap: { preset: 'mac', accent: '#0A84FF', alpha: 62, radius: 22, iconSize: 'medium', ctxMenu: 'modern', fxLevel: 'normal' },
        system: { winTheme: 'light', accent: '#0A84FF', winAccent: 'app',
          shell: { taskbar: 'full', tbAlpha: 6, tbTint: 'light', align: 'center', iconSize: 'small', search: 'hidden',
            widgets: 'off', taskview: 'off', merge: 'never', ctxMode: 'win11', lnSkin: 'glass', smTheme: 'light', smStyle: 'clear', smRec: false } } }
    ]
  });

  const Store = {
    state: null,

    load() {
      let raw = null;
      try { raw = JSON.parse(localStorage.getItem(KEY) || 'null'); } catch (e) { raw = null; }
      const def = DEFAULTS();
      if (!raw || raw.v !== 1) {
        this.state = def;
      } else {
        this.state = {
          ...def, ...raw,
          settings: {
            ...def.settings, ...(raw.settings || {}),
            shell: { ...def.settings.shell, ...((raw.settings || {}).shell || {}) }
          },
          folders: { ...def.folders, ...(raw.folders || {}) },
          vfs: Array.isArray(raw.vfs) && raw.vfs.length ? raw.vfs : def.vfs,
          sources: Array.isArray(raw.sources) && raw.sources.length >= 5 ? raw.sources : def.sources,
          customTiles: Array.isArray(raw.customTiles) ? raw.customTiles : [],
          /* 方案：老存档没有就用默认内置；有则按 id 对齐内置定义，
             补上新字段(system)与新增的内置方案(仿 macOS)，保留用户改过的名字。
             v1.0.15 之前所有方案都共用 def.schemes[0].snap 兜底，会把 mac 的
             preset 混进 win/neon，这里一并修正。 */
          schemes: (() => {
            const saved = Array.isArray(raw.schemes) ? raw.schemes : [];
            const out = saved.map(s => {
              const d = def.schemes.find(x => x.id === s.id);
              if (!d) return { ...s, snap: { ...(s.snap || {}) } };
              if (s.builtin) return { ...d, ...s, name: s.name || d.name,
                snap: { ...d.snap, ...(s.snap || {}) }, system: s.system || d.system };
              return { ...s, snap: { ...(s.snap || {}) }, system: s.system || d.system };
            });
            def.schemes.forEach(d => { if (!out.some(s => s.id === d.id)) out.push({ ...d }); });
            return out.length ? out : def.schemes;
          })()
        };
        /* 迁移：磁贴按用户选择逐个放到 Windows 桌面磁贴层（desk 标志），
           老存档里的磁贴默认不自动上桌面，由磁贴菜单里「放到 Windows 桌面」逐个添加 */
        (this.state.tiles || []).forEach(t => { if (t.desk === undefined) t.desk = false; });
        /* v1.0.15：经典模式（inapp 收进工作台）已删除，统一为桌面磁贴模式。
           老存档里选过经典模式的，开机自动归正，界面上也不再有入口。 */
        if (this.state.settings.mode === 'inapp') this.state.settings.mode = 'desktop';
        /* 迁移：桌面图标大小改用 Windows 真实三档（大/中/小） */
        const isz = this.state.settings.iconSize;
        if (isz === 'default') this.state.settings.iconSize = 'medium';
        if (isz === 'rounded' || isz === 'circle' || isz === 'square' || isz === 'outline') this.state.settings.iconSize = 'medium';
        /* 迁移：透明任务栏出厂即开（v1.0.1）。只迁「从未启用过」的存档，
           用户明确关掉过的（resetShell 会写 shellV）不再打扰 */
        const sh = this.state.settings.shell;
        if (sh.shellV == null) {
          sh.shellV = 2;
          if ((sh.taskbar || 'off') === 'off' && !sh._applied) {
            sh.taskbar = 'clear';
            sh.tbAlpha = 25;
          }
        }
        /* 迁移：v1.0.12 任务栏三档重新定义。
           旧名 blur（模糊）/ acrylic（亚克力）/ clear（最轻）都归到 translucent，
           因为在 Win11 24H2+ 上只有「实心 / 半透明 / 全透明」是实测有效的三档。 */
        if (sh.shellV < 3) {
          const TB_MAP = { blur: 'translucent', acrylic: 'translucent', clear: 'translucent', accent: 'translucent' };
          if (TB_MAP[sh.taskbar]) sh.taskbar = TB_MAP[sh.taskbar];
          sh.shellV = 3;
        }
        /* 迁移：视频壁纸默认关闭（v1.0.2）。没选过片子的存档不该一开机就
           拉起壁纸层；选过片子的保留用户选择 */
        if (!this.state.settings.wallPath && this.state.settings.video) {
          this.state.settings.video = false;
        }
        /* 迁移：清掉 v1.0.5 之前遗留的死键（对应控件在界面改版时已被删除，
           代码里也没有元素可作用）。留着它们，切换旧方案时会被 Object.assign
           带回来，变成「用户从没设置过的值」。 */
        const DEAD = ['dock', 'classic', 'immersive', 'archiveAsk',
          'dockStyle', 'dockAlpha', 'dockPos', 'dockSize', 'dockMagnify',
          'dockAutoHide', 'iconStyle', 'iconLabel', 'iconShadow'];
        DEAD.forEach(k => { delete this.state.settings[k]; });
        /* v1.0.5 之前的「假开关容器」state.quick：v1.0.6 起代码里已无引用，
           但老存档里还留着，展开 ...raw 时会被原样带回来 —— 直接删掉 */
        delete this.state.quick;
        (this.state.schemes || []).forEach(sc => {
          if (!sc || !sc.snap) return;
          DEAD.forEach(k => { delete sc.snap[k]; });
        });
        /* 迁移：老存档只有一整块便签文本（state.note），搬成第一条便签 */
        if (!Array.isArray(this.state.notes)) this.state.notes = [];
        if (!this.state.notes.length && this.state.note) {
          const lines = String(this.state.note).split(/\n+/).map(s => s.trim()).filter(Boolean);
          if (lines.length) {
            this.state.notes = lines.map((t, i) => ({ id: 'nt_' + (i + 1), text: t, at: 0 }));
          }
        }
        this.state.notes = (this.state.notes || []).filter(n => n && typeof n.text === 'string')
          .map((n, i) => ({ id: n.id || ('nt_' + (i + 1)), text: n.text, at: n.at || 0 }));
      }
      this.cleanExpired();
      return this.state;
    },

    save() {
      clearTimeout(this._t);
      this._t = setTimeout(() => {
        try { localStorage.setItem(KEY, JSON.stringify(this.state)); } catch (e) {}
      }, 120);
    },

    /** 清理过期垃圾箱条目 */
    cleanExpired() {
      const now = Date.now();
      const keep = [];
      const drop = [];
      (this.state.trash || []).forEach(it => {
        if (it.expireAt && it.expireAt <= now) drop.push(it.id);
        else keep.push(it);
      });
      if (drop.length) {
        this.state.trash = keep;
        drop.forEach(id => this.delBlob(id));
        this.save();
      }
      return drop.length;
    },

    /* ---------- 便签（多条） ---------- */
    notes() {
      if (!Array.isArray(this.state.notes)) this.state.notes = [];
      return this.state.notes;
    },
    addNote(text) {
      const n = { id: 'nt_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6), text: String(text || ''), at: Date.now() };
      this.notes().unshift(n);
      this.save();
      return n;
    },
    updateNote(id, text) {
      const n = this.notes().find(x => x.id === id);
      if (!n) return false;
      n.text = String(text == null ? '' : text);
      this.save();
      return true;
    },
    removeNote(id) {
      const list = this.notes();
      const i = list.findIndex(x => x.id === id);
      if (i < 0) return false;
      list.splice(i, 1);
      this.save();
      return true;
    },

    /* ---------- 文件字节：IndexedDB，失败则退化为内存 ---------- */
    _db: null,
    _mem: new Map(),
    _idbBroken: false,
    persistOk: true,

    db() {
      if (this._db) return Promise.resolve(this._db);
      if (this._idbBroken) return Promise.reject(new Error('idb-unavailable'));
      return new Promise((res, rej) => {
        let settled = false;
        const timer = setTimeout(() => {
          if (settled) return;
          settled = true;
          this._idbBroken = true;
          this.persistOk = false;
          rej(new Error('idb-timeout'));
        }, 1500);
        let req;
        try { req = indexedDB.open(DB_NAME, 1); } catch (e) {
          clearTimeout(timer); this._idbBroken = true; this.persistOk = false; return rej(e);
        }
        req.onupgradeneeded = () => {
          const db = req.result;
          if (!db.objectStoreNames.contains(DB_STORE)) db.createObjectStore(DB_STORE);
        };
        req.onsuccess = () => {
          if (settled) return;
          settled = true;
          clearTimeout(timer);
          this._db = req.result;
          res(this._db);
        };
        req.onerror = () => {
          if (settled) return;
          settled = true;
          clearTimeout(timer);
          this._idbBroken = true;
          this.persistOk = false;
          rej(req.error);
        };
      });
    },

    async putBlob(id, blob) {
      try {
        const db = await this.db();
        await new Promise((res, rej) => {
          const tx = db.transaction(DB_STORE, 'readwrite');
          tx.objectStore(DB_STORE).put(blob, id);
          tx.oncomplete = () => res(true);
          tx.onerror = () => rej(tx.error);
        });
        return true;
      } catch (e) {
        this._mem.set(id, blob);
        return false;
      }
    },

    async getBlob(id) {
      try {
        if (!this._idbBroken) {
          const db = await this.db();
          const blob = await new Promise((res, rej) => {
            const tx = db.transaction(DB_STORE, 'readonly');
            const r = tx.objectStore(DB_STORE).get(id);
            r.onsuccess = () => res(r.result || null);
            r.onerror = () => rej(r.error);
          });
          if (blob) return blob;
        }
      } catch (e) { /* 走内存 */ }
      return this._mem.get(id) || null;
    },

    async delBlob(id) {
      this._mem.delete(id);
      try {
        if (this._idbBroken) return;
        const db = await this.db();
        const tx = db.transaction(DB_STORE, 'readwrite');
        tx.objectStore(DB_STORE).delete(id);
      } catch (e) {}
    },

    /** 音源显示名（主流平台默认内置，可改） */
    sourceName(k) {
      const s = (this.state.sources || []).find(x => x.k === k);
      return (s && s.n) || '音源';
    },

    sourceUrl(k) {
      const s = (this.state.sources || []).find(x => x.k === k);
      return (s && s.url) || '';
    },

    async clearBlobs(ids) {
      for (const id of ids) await this.delBlob(id);
    },

    /* ---------- 美化方案记忆 ---------- */
    /** 从当前 settings 抓一份外观快照 */
    snapshot() {
      const s = this.state.settings;
      /* 只抓真正还有 UI 入口、且切换后确实有效果的键。
         以前把 dock* / icon* / immersive 这些「界面上早就删掉了、
         代码里也没有元素可作用」的键也一并存进方案，
         结果切换方案会带回一堆用户从没设置过的值。 */
      const keys = ['preset', 'accent', 'alpha', 'radius', 'iconSize',
        'ctxMenu', 'ctxEnabled', 'fxLevel', 'fxEnter',
        'slideAnim', 'mode', 'lnfx', 'video'];
      const snap = {};
      keys.forEach(k => { if (k in s) snap[k] = s[k]; });
      snap.shell = JSON.parse(JSON.stringify(s.shell || {}));
      /* v1.0.15：方案 = 整个 Windows 桌面风格，把系统级外观也存进快照 */
      snap.system = {
        winTheme: s.winTheme || 'auto',
        winAccent: s.winAccent || 'off',
        accent: s.accent
      };
      return snap;
    },

    /** 保存一个方案；同名覆盖，返回方案对象 */
    saveScheme(name, opts = {}) {
      const id = opts.id || ('sch-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6));
      const list = this.state.schemes || (this.state.schemes = []);
      const old = list.find(x => x.id === id || x.name === name);
      const obj = {
        id: old ? old.id : id,
        name: name || (old ? old.name : '我的方案'),
        builtin: false, at: Date.now(),
        snap: this.snapshot(),
        system: this.snapshot().system
      };
      if (old) list[list.indexOf(old)] = obj; else list.push(obj);
      this.state.settings.activeScheme = obj.id;
      this.save();
      return obj;
    },

    getScheme(id) {
      return (this.state.schemes || []).find(x => x.id === id) || null;
    },

    /** 应用方案：把快照写回 settings（不动磁贴数据）。
        v1.0.15：system 字段（系统明暗 / 强调色 / shell 系统外观）也一并按
       方案恢复，真正的系统下发由 Panels.applySystemScheme 完成。 */
    applyScheme(id) {
      const sc = this.getScheme(id);
      if (!sc) return null;
      const s = this.state.settings;
      Object.assign(s, sc.snap || {});
      if (sc.snap && sc.snap.shell) s.shell = { ...s.shell, ...sc.snap.shell };
      const sys = (sc.system || (sc.snap && sc.snap.system));
      if (sys) {
        if (sys.winTheme) s.winTheme = sys.winTheme;
        if (sys.winAccent) s.winAccent = sys.winAccent;
        if (sys.accent) s.accent = sys.accent;
        if (sys.shell) s.shell = { ...s.shell, ...sys.shell };
      }
      s.activeScheme = sc.id;
      this.save();
      return sc;
    },

    renameScheme(id, name) {
      const sc = this.getScheme(id);
      if (!sc || !name) return false;
      sc.name = name; sc.builtin = false; this.save();
      return true;
    },

    deleteScheme(id) {
      const list = this.state.schemes || [];
      const i = list.findIndex(x => x.id === id);
      if (i < 0) return false;
      list.splice(i, 1);
      if (this.state.settings.activeScheme === id) this.state.settings.activeScheme = '';
      this.save();
      return true;
    }
  };

  Store.defaults = DEFAULTS;

  global.Store = Store;
})(window);
