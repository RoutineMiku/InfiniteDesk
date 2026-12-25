/* ============================================================
   app.js — 启动、时钟、播放器、清理调度
   ============================================================ */
(function (global) {
  'use strict';

  const { $, $$, toast } = UI;

  /* ---------------- 磁贴可见性 ----------------
     控制面板与独立功能窗格里，磁贴容器 #desktop 是隐藏的
     （html.panel-mode #desktop{display:none!important}），只有桌面磁贴层
     （?surface=1）里磁贴才真的看得见。
     很多定时器存在的理由只是「让磁贴上的内容保持新鲜」—— 在看不见磁贴的
     窗口里跑它们就是白烧 CPU 与内存。这里统一问一句：
     这个窗口里有没有**看得见**的某类磁贴？ */
  function visibleTile(type) {
    let list = null;
    try { list = document.querySelectorAll('#tiles .tile[data-type="' + type + '"]'); }
    catch (e) { return false; }
    for (let i = 0; i < list.length; i++) {
      const el = list[i];
      if (!el || !el.isConnected) continue;
      /* 隐藏的祖先会让 offsetParent 变成 null */
      if (el.offsetParent === null) continue;
      return true;
    }
    return false;
  }

  /* ---------------- 音乐播放状态 ----------------
     以前这里是一个定时器：进度条自己在涨，曲名写死「夜航（示例曲目）」，
     点播放其实什么声音都没有 —— 看着像播放器，其实是个动画。
     现在是真的本地音频播放：用户选一个音频文件，用 <audio> 放，
     进度 / 时长 / 播放暂停全部来自 audio 元素本身。 */
  const Player = {
    audio: null,
    playing: false,
    progress: 0,
    duration: 0,
    title: '',
    _timer: null,
    /* v1.0.7 — 系统当前正在播放的曲目 */
    now: null,          // { song, artist, album, app }
    _npTimer: null,
    _npBusy: false,

    ensure() {
      if (this.audio) return this.audio;
      const a = document.createElement('audio');
      a.id = 'tmAudio';
      a.preload = 'metadata';
      a.addEventListener('timeupdate', () => {
        if (!a.duration) return;
        this.progress = (a.currentTime / a.duration) * 100;
        this.paint();
      });
      a.addEventListener('loadedmetadata', () => { this.duration = a.duration || 0; this.paint(); });
      a.addEventListener('play', () => { this.playing = true; this.paint(); });
      a.addEventListener('pause', () => { this.playing = false; this.stopSpectrum(); this.paint(); });
      a.addEventListener('ended', () => { this.playing = false; this.progress = 0; this.stopSpectrum(); this.paint(); });
      document.body.appendChild(a);
      this.audio = a;
      return a;
    },

    /** 载入本地音频（绝对路径） */
    load(path) {
      const a = this.ensure();
      if (!path) return;
      const url = 'file:///' + encodeURI(String(path).replace(/\\/g, '/'));
      if (a.src !== url) { a.src = url; a.load(); }
      this.title = String(path).split(/[\\/]/).pop();
    },

    /* ---------- 律动：本地音频接 WebAudio 取真频谱 ----------
       系统媒体会话（SMTC）拿不到音频流，那种情况仍然用 CSS 动画的假波形。 */
    _analyser: null,
    _raf: 0,
    _bars: null,

    setupSpectrum() {
      if (this._analyser) return;
      const a = this.audio;
      if (!a) return;
      try {
        const AC = global.AudioContext || global.webkitAudioContext;
        if (!AC) return;
        const ctx = new AC();
        const src = ctx.createMediaElementSource(a);
        const an = ctx.createAnalyser();
        an.fftSize = 64;
        an.smoothingTimeConstant = 0.78;
        src.connect(an);
        an.connect(ctx.destination);
        this._actx = ctx;
        this._analyser = an;
        this.drawSpectrum();
      } catch (e) {
        /* 拿不到就退回 CSS 动画，不影响播放 */
        this._analyser = null;
      }
    },

    drawSpectrum() {
      const an = this._analyser;
      if (!an || this._raf) return;
      /* 窗口看不见就别烧 CPU：频谱只是装饰，隐藏时没有观众 */
      if (document.hidden) return;
      const buf = new Uint8Array(an.frequencyBinCount);
      const step = () => {
        if (!this._analyser) return;
        /* 隐藏了就停；重新可见时由 visibilitychange 恢复 */
        if (document.hidden) { this._raf = 0; return; }
        const bars = $$('.tm-bars.on');
        if (bars.length) {
          an.getByteFrequencyData(buf);
          bars.forEach(box => {
            if (!box.classList.contains('live')) box.classList.add('live');
            const items = box.children;
            for (let i = 0; i < items.length; i++) {
              /* 低频给多一点权重，看着更像「跟着鼓点跳」 */
              const v = buf[Math.min(i + 1, buf.length - 1)] / 255;
              const h = Math.max(12, Math.min(100, 14 + v * 96));
              items[i].style.height = h + '%';
            }
          });
        }
        this._raf = requestAnimationFrame(step);
      };
      step();
    },

    /** 暂停 / 换歌时停掉频谱绘制，别白烧 CPU */
    stopSpectrum() {
      if (this._raf) { cancelAnimationFrame(this._raf); this._raf = 0; }
      $$('.tm-bars.live').forEach(b => {
        b.classList.remove('live');
        Array.prototype.forEach.call(b.children, i => { i.style.height = ''; });
      });
    },

    /** 窗口被隐藏：只停绘制，保留已有的柱高（重新可见时接着画） */
    onHidden() {
      if (this._raf) { cancelAnimationFrame(this._raf); this._raf = 0; }
    },

    /* ---------- 什么时候才需要动 ----------
       音乐磁贴只有「看得见」的时候才需要刷新：桌面磁贴层里那颗可见的音乐磁贴，
       或者是小组件板（它要的是「现在在放什么」）。
       控制面板与独立功能窗格里磁贴容器是隐藏的，在那里每 5 秒问一次系统媒体
       会话、每秒重画一次进度条，全是白费 —— 一个都不启动。 */
    needMusic() {
      if (this.audio && this.audio.src) return true;   /* 本窗口在放本地音频 */
      if (visibleTile('music')) return true;           /* 有看得见的音乐磁贴 */
      const F = global.WidgetFeed;
      if (F && typeof F.isActive === 'function' && F.isActive()) return true; /* 小组件板要曲目 */
      return false;
    },

    start() {
      this.recheck();
      /* 看门狗：磁贴可能后出现（用户新加了音乐磁贴），定期问一次还需不需要。
         15 秒问一次，代价可以忽略；不需要的定时器一律不启动。 */
      if (!this._watch) this._watch = setInterval(() => this.recheck(), 15000);
    },

    /** 按「需不需要」启停轮询与兜底刷新 */
    recheck() {
      if (this.needMusic()) {
        if (!this._timer) {
          /* 定时器只负责兜底刷新（部分环境 timeupdate 不够勤）。
             系统会话（SMTC）没有 timeupdate，进度条靠这里每秒走一格。 */
          this._timer = setInterval(() => {
            const a = this.audio;
            if (a && a.duration) this.duration = a.duration;
            if ((a && a.duration) || (this.now && this.now.source === 'smtc')) this.paint();
          }, 1000);
        }
        if (!this._npTimer) this.startNowPlaying();
      } else {
        this.stopNowPlaying();
        if (this._timer) { clearInterval(this._timer); this._timer = null; }
      }
    },

    /* ---------- 系统正在播放的曲目 ----------
       桌面版能问主进程要「现在在放什么」；浏览器里没有这个能力，
       拿不到就当没有，不会显示半截数据。 */
    startNowPlaying() {
      clearInterval(this._npTimer);
      this._npTimer = null;
      const B = global.InfiniteDeskBridge;
      if (!B || !B.system || typeof B.system.nowPlaying !== 'function') return;
      const pull = async () => {
        if (this._npBusy) return;
        this._npBusy = true;
        try {
          const r = await B.system.nowPlaying();
          const np = (r && r.playing && r.song)
            ? {
              song: r.song || '', artist: r.artist || '', album: r.album || '',
              app: r.app || '', exe: r.exe || '',
              /* smtc = 系统媒体会话（能遥控、能拿进度）；title = 只读到窗口标题 */
              source: r.source || 'title', status: r.status || '',
              /* 进度：会话给的是「某一刻的位置」，配上时间戳才能自己往前走 */
              position: Number(r.position) || 0,
              duration: Number(r.duration) || 0,
              at: Date.now(),
              canNext: r.canNext !== false, canPrev: r.canPrev !== false
            }
            : null;
          /* v1.0.11 — 换歌时刻。
             以前拿「整包 JSON」比较，而 at 每次轮询都变 → changed 永远是 true，
             于是每 5 秒就重画一次磁贴；而且没有「这首歌是什么时候开始的」，
             只读到窗口标题时进度永远算不出来（歌词也就没法高亮）。 */
          const npKey = np ? (np.song + '|' + np.artist + '|' + np.album) : '';
          const changed = npKey !== this._npKey;
          if (changed) {
            this._npKey = npKey;
            this.nowAt = np ? Date.now() : 0;
          }
          this.now = np;
          if (changed) this.paint();
        } catch (e) {
          /* 拿不到就保持原样 */
        } finally {
          this._npBusy = false;
        }
      };
      this.pull = pull;
      pull();
      this._npTimer = setInterval(pull, 5000);
    },

    /** 停止系统媒体会话轮询（窗口里没有需要显示的曲目时） */
    stopNowPlaying() {
      if (this._npTimer) { clearInterval(this._npTimer); this._npTimer = null; }
    },

    /** 磁贴上要显示的曲目：优先系统正在播放的，其次本地选的文件 */
    currentTrack() {
      if (this.now && this.now.song) {
        return {
          song: this.now.song, artist: this.now.artist, album: this.now.album,
          app: this.now.app, exe: this.now.exe || '', sys: true, source: this.now.source || 'title'
        };
      }
      const path = (Store.state.settings || {}).musicPath || '';
      if (path) {
        return { song: String(path).split(/[\\/]/).pop(), artist: '', album: '', app: '', sys: false, path };
      }
      return null;
    },

    /** 当前播放位置（秒）：本地音频读 audio.currentTime，系统会话按时间戳自己走 */
    pos() {
      const a = this.audio;
      if (a && a.src && !a.paused && a.duration) return a.currentTime || 0;
      if (a && a.src && a.duration && this.playing) return a.currentTime || 0;
      const n = this.now;
      if (n && n.source === 'smtc' && n.position) {
        const drift = n.status === 'Playing' || n.status === 'playing'
          ? (Date.now() - (n.at || Date.now())) / 1000 : 0;
        return Math.min((n.position || 0) + drift, n.duration || Infinity);
      }
      /* v1.0.11 — 只读到窗口标题时拿不到真实进度（没有会话、没有 duration）。
         用「这首曲子是什么时候被发现的」近似一个播放位置：误差最多一个轮询周期（5 秒）。
         歌词高亮就靠它 —— 没有这一步，系统正在播放的歌曲永远停在第一行。 */
      if (n && n.song && this.nowAt) {
        return (Date.now() - this.nowAt) / 1000;
      }
      return a ? (a.currentTime || 0) : 0;
    },

    /** 当前曲目总长（秒） */
    dur() {
      const a = this.audio;
      if (a && a.duration) return a.duration;
      if (this.now && this.now.duration) return this.now.duration;
      return this.duration || 0;
    },

    paint() {
      const dur = this.dur();
      const pos = this.pos();
      if (dur > 0) this.progress = Math.max(0, Math.min(100, (pos / dur) * 100));
      $$('[data-prog]').forEach(el => el.style.width = this.progress + '%');
      const fmt = s => `${Math.floor((s || 0) / 60)}:${String(Math.floor((s || 0) % 60)).padStart(2, '0')}`;
      $$('[data-tcur]').forEach(el => el.textContent = fmt(pos));
      $$('[data-tdur]').forEach(el => el.textContent = fmt(dur));
      /* 播放器不给时长（部分会话没有 timeline）时，0:00/0:00 不如不显示 */
      $$('[data-tmprog]').forEach(el => { el.hidden = !(dur > 0); });
      $$('.tm-cover').forEach(c => c.classList.toggle('playing', this.playing));
      $$('.tm-bars').forEach(b => b.classList.toggle('on', this.playing));
      const use = $('.tm-play .ic use');
      if (use) use.setAttribute('href', this.playing ? '#i-pause' : '#i-play');
      /* 正在播放的曲名 / 艺人（系统级） */
      const tr = this.currentTrack();
      const tEl = $('[data-tmsong]');
      if (tEl) tEl.textContent = tr ? tr.song : '';
      const aEl = $('[data-tmartist]');
      if (aEl) aEl.textContent = tr ? (tr.artist || (tr.sys ? tr.app : '')) : '';
      const lEl = $('[data-tmlive]');
      if (lEl) {
        const en = global.I18N && I18N.lang() === 'en-US';
        lEl.textContent = tr && tr.sys ? (en ? 'Now playing' : '正在播放') : '';
        lEl.classList.toggle('live', !!(tr && tr.sys));
      }
      $$('.tm-cover').forEach(c => c.classList.toggle('playing', this.playing || !!(tr && tr.sys)));
      $$('.tm-bars').forEach(b => b.classList.toggle('on', this.playing || !!(tr && tr.sys)));
    },

    toggle() {
      const a = this.ensure();
      const path = (Store.state.settings || {}).musicPath;
      const B = global.InfiniteDeskBridge;
      /* 没有本地音源、但系统里在放 → 直接遥控系统播放器。
         v1.0.11：不再要求 source==='smtc' —— 实测很多播放器根本不发布会话，
         底层现在有虚拟媒体键兜底，只要知道系统正在放什么就能真控。 */
      if (!path && this.now && this.now.song && B && B.system && B.system.mediaCmd) {
        B.system.mediaCmd('playpause').then(r => {
          if (!r || !r.ok) toast('这个播放器不接受遥控，点磁贴可以切到它', 'warn');
          setTimeout(() => { if (this.pull) this.pull(); }, 400);
        });
        return;
      }
      if (!path) {
        toast('先选一个本地音乐文件');
        const b = document.getElementById('tmPickBtn');
        if (b) b.click();
        return;
      }
      if (this.audio && !this.audio.src) this.load(path);
      if (a.paused) {
        a.play().then(() => {
          this.setupSpectrum();
          if (this._actx && this._actx.state === 'suspended') this._actx.resume().catch(() => {});
          if (this._analyser) this.drawSpectrum();
        }).catch(() => toast('这个音频文件放不了', 'warn'));
      } else { a.pause(); this.stopSpectrum(); }
    },

    next() { const a = this.ensure(); if (a.src) { a.currentTime = 0; a.play().catch(() => {}); } }
  };

  /* ---------------- 时钟 ---------------- */
  function tickClock() {
    const d = new Date();
    const hh = String(d.getHours()).padStart(2, '0');
    const mm = String(d.getMinutes()).padStart(2, '0');
    /* v3.11 已经把顶栏时钟移除了，这里原来还留着 #mbClock 的死引用 */
    $$('[data-clock]').forEach(x => x.textContent = `${hh}:${mm}`);
    const en = global.I18N && I18N.lang() === 'en-US';
    const dateText = en
      ? d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', weekday: 'short' })
      : `${d.getMonth() + 1}月${d.getDate()}日 ${['周日', '周一', '周二', '周三', '周四', '周五', '周六'][d.getDay()]}`;
    $$('[data-date]').forEach(x => x.textContent = dateText);
  }

  /* ---------------- 时钟调度 ----------------
     钟面显示的是 HH:MM，15 秒一跳只是白白多醒 3 次。
     对齐到整分钟边界后误差比原来还小（最多 1 秒），唤醒次数降到 1/60。
     窗口隐藏时不排下一次 —— 重新可见时立刻补一次。 */
  let clockTimer = null;
  function scheduleClock() {
    clearTimeout(clockTimer);
    clockTimer = null;
    if (document.hidden) return;
    const now = new Date();
    const wait = 60000 - (now.getSeconds() * 1000 + now.getMilliseconds()) + 120;
    clockTimer = setTimeout(() => { tickClock(); scheduleClock(); }, wait);
  }

  /* ---------------- 垃圾箱到期调度 ---------------- */
  let trashTimer = null;
  function scheduleTrash() {
    clearInterval(trashTimer);
    trashTimer = setInterval(() => {
      const removed = Store.cleanExpired();
      if (removed) {
        Tiles.refreshTile('trash');
        toast(`已自动清理 ${removed} 个过期文件`);
      } else if (Store.state.trash.length) {
        Tiles.refreshTile('trash');
      }
    }, 30000);
  }

  /* ---------------- 深链 ---------------- */
  function deepLink(search) {
    const q = new URLSearchParams(search || location.search);
    const lang = q.get('lang');
    if (lang) {
      Store.state.settings.lang = lang;
      Tiles.mountAll();
      I18N.apply(document.body);
    }
    const preset = q.get('preset');
    if (preset) {
      Store.state.settings.preset = preset;
      Panels.applyAll();
    }
    const mode = q.get('mode');
    if (mode && global.setDesktopMode) {
      Store.state.settings.mode = mode === 'inapp' ? 'desktop' : mode;
      Store.save();
      setDesktopMode(mode);
    }
    const pop = q.get('popup');
    if (pop === 'fm') FileMgr.open(q.get('path') || 'root');
    else if (pop === 'archive' && global.Archiver) Archiver.open(q.get('path') || null);
    else if (pop === 'tools' && global.Toolbox) Toolbox.open(q.get('tool') || 'b64');
    else if (pop === 'trash') Panels.openTrashWindow();
    else if (pop === 'vpn' && global.VPN) VPN.open();
    else if (pop === 'video' && global.VideoPlayer) {
      let vp = q.get('path') || '';
      try { vp = vp ? decodeURIComponent(vp) : ''; } catch (e) { /* 保持原样 */ }
      VideoPlayer.open(vp);
    }
    const panel = q.get('panel');
    if (panel === 'search') Panels.openSearch();
    if (panel === 'market') Panels.openMarket();
    if (panel === 'library' && global.Library) Library.open(q.get('cat') || undefined);
    if (panel === 'settings') Panels.openSettings(q.get('sec') || 'look');
    if (panel === 'trash') Panels.openTrashWindow();
    if (panel === 'archive' && global.Archiver) Archiver.open(q.get('path'));
    if (panel === 'files') Panels.openFolderWindow('folder');
    if (panel === 'fm') {
      if (q.get('all') === '1') Store.state.settings.searchAll = true;
      if (q.get('view') === 'grid' || q.get('view') === 'list') Store.state.settings.fmView = q.get('view');
      if (q.get('index') === '1') Store.state.settings.fmIndex = true;
      FileMgr.open(q.get('path') || 'root');
      /* ?q=关键字 自动搜索、?sel=1 自动选中第一个文件，用于截图与深链分享 */
      const term = q.get('q');
      if (term) {
        setTimeout(() => {
          const inp = document.querySelector('#fmSearch');
          if (inp) { inp.value = term; inp.dispatchEvent(new Event('input', { bubbles: true })); }
        }, 500);
      }
      if (q.get('sel') === '1') {
        setTimeout(() => {
          const first = FileMgr.visible().find(x => !x.isDir);
          if (first) FileMgr.select(first.path);
        }, 2400);
      }
    }
    if (panel === 'library') Library.open(q.get('cat') || undefined);
    if (panel === 'video' && global.VideoPlayer) VideoPlayer.open('');
    if (panel === 'workspace') Workspace.open();
    if (panel === 'tools') Toolbox.open(q.get('tool') || 'b64');
    if (panel === 'import') TileImport.open();
    if (q.get('tipdemo') === '1') {
      TileImport.open();
      TileImport.preview(CustomTiles.sanitize({
        name: '我的常用链接', title: '常用链接', desc: '四个随手可点的入口',
        author: 'RoutineMiku', version: '1.0.0', icon: 'link', color: '#6C5CE7',
        items: [
          { label: '项目主页', icon: 'folder', path: 'D:\\Projects' },
          { label: 'RoutineMiku', icon: 'globe', url: 'https://github.com/RoutineMiku' },
          { label: '记事本', icon: 'note', app: 'notepad.exe' },
          { label: '下载目录', icon: 'download', path: 'C:\\Users\\Public\\Downloads' }
        ]
      }));
      $('#tipDrop').hidden = true;
      $('#tipResult').hidden = false;
      $('#tipInstall').disabled = false;
      $('#tipInstall').textContent = '安装 · 我的常用链接';
    }
    if (q.get('moon') === '1') { const d = new Date(); Moon.openChart(d.getFullYear(), d.getMonth() + 1); }
    if (q.get('launcher') === '1') {
      Launcher.open();
      if (q.get('all') === '1') Launcher.toggleAll();
    }
    const tp = q.get('tilepop');
    if (tp) {
      const dot = document.querySelector(`.tile[data-id="${tp}"] [data-dot]`);
      if (dot) TileMenu.open(tp, dot);
    }
    if (q.get('lock') === '1') setTimeout(() => ForceClose.ensure(Store.state.trash), 260);
    const scrollTo = q.get('scroll');
    if (scrollTo) {
      setTimeout(() => {
        const box = document.querySelector('#market.open .market-grid') ||
          document.querySelector('#settings.open .set-scroll') ||
          document.querySelector('#tilelib.open .tlib-grid');
        if (!box) return;
        if (scrollTo === 'bottom') { box.scrollTop = box.scrollHeight; return; }
        const anchor = document.getElementById(scrollTo) || document.querySelector('[data-sec="' + scrollTo + '"]');
        if (anchor) box.scrollTop = Math.max(0, anchor.offsetTop - 70);
      }, 700);
    }
  }

  /* ---------------- 壁纸窗口（wallplayer=1）----------------
     独立视频壁纸层：只渲染视频，不加载磁贴 / 面板 / 任何外壳。
     设置变化（storage 事件）跟着换片；窗口不透明，合成走 GPU 快速路径。 */
  function wallBoot() {
    document.documentElement.classList.add('wallplayer');
    document.body.classList.add('wallplayer');
    Store.load();
    const apply = () => { if (global.Panels && Panels.applyWall) Panels.applyWall(); };
    apply();
    window.addEventListener('storage', e => {
      if (e.key !== 'infinitedesk.state.v1') return;
      clearTimeout(apply._t);
      apply._t = setTimeout(() => {
        try { Store.load(); apply(); } catch (err) { /* 解析失败保持原样 */ }
      }, 120);
    });
  }

  /* ---------------- 启动 ---------------- */
  let booted = false;
  if (location.search.includes('probe')) {
    setTimeout(() => {
      const t = document.querySelector('.tile');
      const cs = t && getComputedStyle(t);
      document.title = JSON.stringify({
        bg: cs && cs.backgroundColor,
        panel: getComputedStyle(document.documentElement).getPropertyValue('--panel'),
        preset: document.documentElement.dataset.preset,
        radius: cs && cs.borderRadius,
        w: t && Math.round(t.getBoundingClientRect().width)
      });
    }, 700);
  }

  function boot() {
    if (booted) return;
    booted = true;
    /* 启动性能标记：启动探针（tools/run-startup-probe.js）与 DevTools 可读 */
    try { performance.mark('id:bootStart'); } catch (e) { /* 忽略 */ }

    /* ?wallplayer=1 是挂在桌面图标下方的视频壁纸层：只渲染视频 */
    if (new URLSearchParams(location.search).get('wallplayer') === '1') return wallBoot();

    /* ?surface=1 是挂在 Windows 桌面上的那一层：只渲染磁贴 */
    const isSurf = !!(global.Surface && Surface.active);
    /* ?popup=fm 等是磁贴点击拉起的独立功能窗格：只显示对应功能窗口 */
    const qs0 = new URLSearchParams(location.search);
    const popupType = qs0.get('popup');
    const isPopup = !!(popupType && !isSurf);

    Store.load();
    /* 商店版能力标注：不申请 unvirtualizedResources，系统级 HKCU 写入不可用 */
    try {
      const BEd = global.InfiniteDeskBridge;
      if (BEd && BEd.system && BEd.system.edition) {
        BEd.system.edition().then(ed => {
          if (ed && ed.store) {
            document.documentElement.classList.add('store-edition');
            const note = document.getElementById('storeEditionNote');
            if (note) note.hidden = false;
          }
        }).catch(() => {});
      }
    } catch (e) { /* 忽略 */ }
    /* --wall=<视频路径> / ?wall=：本次启动强制开启视频壁纸（端到端验证与调试） */
    const wallArg = qs0.get('wall');
    if (wallArg) {
      Store.state.settings.video = true;
      Store.state.settings.wallPath = decodeURIComponent(wallArg);
      Store.save();
    }
    /* 应用内的夜间滤镜跟随「系统明暗」设置。
       v1.0.13：winTheme = auto 时读 Windows 的真实明暗（Native.sysDark），
       不再拿风格预设去猜 —— 预设只管软件自己。 */
    const sysDark0 = global.Native && Native.sysDark ? Native.sysDark() : false;
    const theme0 = Store.state.settings.winTheme;
    document.documentElement.classList.toggle('night', theme0 === 'dark' || (theme0 !== 'light' && sysDark0));
    /* 独立功能窗格只显示那一个功能，磁贴容器 #desktop 是隐藏的 ——
       在那里挂 12 颗磁贴等于白挂 12 套定时器（天气联网、系统采样、歌词 200ms 表…），
       纯属白费内存与 CPU。applyAll() 内部会调 Tiles.mountAll()，先把它按住。 */
    if (isPopup && global.Tiles && Tiles.mountAll) {
      /* 留一份原来的挂载函数（诊断/对照用） */
      Tiles._realMountAll = Tiles.mountAll;
      Tiles.mountAll = function () { /* 独立窗格里不挂磁贴 */ };
    }
    Panels.applyAll({ skipTiles: true });
    /* 系统真实明暗要读一次注册表才有值；读到后把应用内的深色滤镜补上。
       只改 <html> 上的一个 class，不重画磁贴。 */
    try {
      if (global.Native && Native.available && Native.probe) {
        Native.probe().then(() => {
          const sd = Native.sysDark ? Native.sysDark() : false;
          const th = Store.state.settings.winTheme;
          document.documentElement.classList.toggle('night', th === 'dark' || (th !== 'light' && sd));
        }).catch(() => {});
      }
    } catch (e) { /* 忽略 */ }
    /* 右键菜单的点击派发：所有窗口都要绑（桌面磁贴层 / 独立窗格 / 控制面板）。
       v1.0.7 之前它只在控制面板模式下绑，桌面层里 showMenu 弹出来点了没反应。 */
    if (global.bindCtxClick) bindCtxClick();
    /* 视频壁纸：启动时就要画上（桌面层窗口尤其如此 —— 它只在
       storage 事件里补画，自己启动时从来没画过，导致重启后视频桌面黑屏） */
    if (global.Panels && Panels.applyWall) Panels.applyWall();
    /* 夜间护眼滤镜：上次开着就恢复（浮层由主进程建，重启后不会自己回来） */
    try {
      const B0 = global.InfiniteDeskBridge;
      if (Store.state.settings.eyeCare === true && B0 && B0.system && B0.system.eyeCare) {
        B0.system.eyeCare({ on: true, level: Store.state.settings.eyeLevel || 2 });
      }
    } catch (e) { /* 忽略 */ }
    /* 独立功能窗格只显示那一个功能，磁贴容器是隐藏的 ——
       在那里挂 12 颗磁贴等于白挂 12 套定时器（天气联网、系统采样、歌词 200ms 表…），
       纯属白费内存与 CPU。控制面板与桌面磁贴层照旧挂。 */
    /* v1.0.22：控制面板里不再挂隐藏磁贴（省掉一次整套 DOM 构建 + 定时器）；
       桌面磁贴层才挂，而且只挂这一次（applyAll 启动时已跳过，避免挂两遍）。 */
    if (isSurf) Tiles.mountAll();

    UI.bindWin();
    FileMgr.bind();
    if (global.bindArchiver) bindArchiver();
    if (global.Toolbox && Toolbox.bind) Toolbox.bind(); /* 工具箱：关闭按钮与工具选择 */
    if (global.VideoPlayer && VideoPlayer.boot) VideoPlayer.boot(); /* 视频播放器窗口 */
    Panels.bind();
    TileMenu.bind();
    Library.bind();
    /* 功能窗口右上角：缩小 / 放大 / 全屏 */
    if (global.WinCtl && WinCtl.boot) WinCtl.boot();
    /* 歌词：.lrc 解析 + 逐行高亮（磁贴可能在桌面层，也可能在控制面板里） */
    if (global.Lyrics && Lyrics.boot) Lyrics.boot();
    /* Windows 小组件板：把磁贴数据快照推给主进程，主进程写进共享 JSON，
       由随包分发的 MSIX 原生提供程序读取。
       只有用户真的启用了小组件板才需要这个推送 —— 没启用时主进程那边根本没有
       数据文件可写，每 8 秒采一次完整快照就是白费。独立窗格不开（那边只显示
       一个功能），由控制面板 / 桌面磁贴层负责供数据。 */
    if (!isPopup && global.WidgetFeed && WidgetFeed.startIfEnabled) {
      WidgetFeed.startIfEnabled(30000);
    }

    if (isSurf) {
      /* 桌面层：磁贴挂在真实 Windows 桌面上，没有窗口外壳 */
      Surface.enter();
    } else if (isPopup) {
      /* 独立功能窗格：磁贴点击打开的单独小窗，不出现控制面板外壳 */
      document.documentElement.classList.add('panel-mode', 'popup-mode');
      document.body.classList.add('popup-mode');
      /* 窗口标题跟着功能走 —— HTML 的 <title> 会覆盖 BrowserWindow 的 title，
         不改的话这个独立小窗标题永远写着「InfiniteDesk · 无限桌面」。 */
      const POPUP_TITLE = { fm: '文件管理器', archive: '解压缩', tools: '实用工具箱', trash: '垃圾箱', video: '视频播放', vpn: '网络 VPN' };
      const pt = POPUP_TITLE[popupType];
      if (pt) {
        document.title = pt + ' · InfiniteDesk';
        const B = global.InfiniteDeskBridge;
        if (B && B.winCtl && B.winCtl.setTitle) { try { B.winCtl.setTitle(pt + ' · InfiniteDesk'); } catch (e) { /* 忽略 */ } }
      }
    } else {
      /* 控制面板模式：不做假桌面，只保留控制台与设置 */
      document.documentElement.classList.add('panel-mode');
      bindMenus();
      bindImmersive();
      Launcher.bind();
      bindPanelRequest();
      /* 设置式主界面：默认落到上次看的分类（首次为「桌面磁贴」） */
      if (global.Panels) Panels.openSettings(Store.state.settings.lastSec || 'tiles', { deferGallery: true });
      }

    tickClock();
    scheduleClock();
    Player.start();
    /* 垃圾箱到期清理：独立功能窗格不开（那边磁贴不可见，清理由控制面板 /
       桌面磁贴层负责），控制面板与桌面磁贴层照旧。 */
    if (!isPopup) scheduleTrash();

    if (!isSurf) {
      if (!isPopup) {
        /* 系统外观：按保存的设置套用（桌面版才真正执行） */
        if (global.Native) setTimeout(() => { Native.apply({ quiet: true }).catch(() => {}); }, 900);
      }
      syncSurfaceFlag();
      /* 磁贴层自动开关：有磁贴才开 */
      syncSurfaceAuto();
      bindTileSync();
    }

    window.addEventListener('resize', () => {
      if (!isSurf) return;
      Store.state.tiles.forEach(t => {
        Desktop.normalize(t);
        const el = document.querySelector(`.tile[data-id="${t.id}"]`);
        if (el) Desktop.place(el, t);
      });
    });

    staticMode();
    seedDemo();
    I18N.apply(document.body);
    I18N.startObserver();
    deepLink();
    try { performance.mark('id:bootEnd'); } catch (e) { /* 忽略 */ }
  }

  /* 控制面板里读一次桌面层开关，用来切换界面提示 */
  function syncSurfaceFlag() {
    if (!global.Surface || !Surface.supported) return;
    const api = window.InfiniteDeskBridge.surface;
    api.state().then(s => {
      Surface.state = s;
      document.documentElement.classList.toggle('has-surface', !!(s && s.on));
    }).catch(() => {});
    api.onState(s => {
      Surface.state = s;
      document.documentElement.classList.toggle('has-surface', !!(s && s.on));
    });
  }

  /* 磁贴层自动开关：桌面上有磁贴（desk:true）就开磁贴层，没有就不开。
     不需要也不提供手动开关 —— 加磁贴自然出现，删光自然消失。 */
  function syncSurfaceAuto() {
    if (!global.Surface) return;
    if (Surface.syncAuto) Surface.syncAuto();
  }

  /* 磁贴层窗口 / 弹窗改了磁贴数据时（storage 事件），这边跟着刷新并同步磁贴层。
     v1.0.24：以前任意一次 state 写入都 mountAll() 全量重建所有磁贴。
     播放器每 2 秒写一次播放进度（saveTime → Store.save），于是桌面上所有
     磁贴每两秒被拆掉重建一遍 —— 这就是「磁贴疯狂刷新 / 跳动」的根因。
     现在先比对磁贴与布局相关的切片，没变就只更新内存里的 state，不碰 DOM。 */
  function bindTileSync() {
    const tileSig = () => {
      const s = Store.state || {};
      try {
        return JSON.stringify([s.tiles, s.folders, s.settings && s.settings.mode,
          s.settings && s.settings.preset, s.settings && s.settings.accent,
          s.settings && s.settings.fxLevel, s.settings && s.settings.fxEnter,
          s.settings && s.settings.tileStyle, s.settings && s.settings.tileShadow,
          s.settings && s.settings.tileBorder, s.settings && s.settings.tilePad,
          s.settings && s.settings.tileBlur, s.settings && s.settings.alpha,
          s.settings && s.settings.radius]);
      } catch (e) { return ''; }
    };
    let last = tileSig();
    window.addEventListener('storage', e => {
      if (e.key !== 'infinitedesk.state.v1') return;
      clearTimeout(syncSurfaceAuto._t);
      syncSurfaceAuto._t = setTimeout(() => {
        try {
          Store.load();
          const sig = tileSig();
          if (sig === last) return;   /* 只是播放进度 / 统计之类，别重建磁贴 */
          last = sig;
          Tiles.mountAll();
          syncSurfaceAuto();
        } catch (err) { /* 解析失败保持原样 */ }
      }, 120);
    });
  }

  /* 托盘或桌面层把控制面板叫起来时，落到对应分区 */
  function bindPanelRequest() {
    const B = window.InfiniteDeskBridge;
    if (!B || !B.panel || typeof B.panel.on !== 'function') return;
    B.panel.on(name => {
      const map = {
        settings: () => Panels.openSettings('look'),
        market: () => Panels.openMarket(),
        search: () => Panels.openSearch(),
        library: () => Library.open(),
        workspace: () => Workspace.open(),
        import: () => TileImport.open(),
        tools: () => Toolbox.open('b64'),
        files: () => FileMgr.open('root'),
        fm: () => FileMgr.open('root'),
        archive: () => (global.Archiver ? Archiver.open() : FileMgr.open('root')),
        trash: () => Panels.openTrashWindow(),
        video: () => (global.VideoPlayer ? VideoPlayer.open('') : null),
        about: () => Panels.openSettings('about')
      };
      const fn = map[name];
      if (fn) {
        Panels.closeAll();
        setTimeout(fn, 90);
      }
    });
    /* 桌面快捷方式（此电脑 / 下载 / 文档）带来的 --panel=fm --path=… 深链 */
    if (typeof B.onDeeplink === 'function') {
      B.onDeeplink(qs => { try { deepLink('?' + String(qs || '')); } catch (e) { /* 忽略 */ } });
    }
  }

  /* 截图/演示：关闭动画（?static=1） */
  function staticMode() {
    if (!location.search.includes('static=1')) return;
    const st = document.createElement('style');
    st.textContent = '*,*::before,*::after{transition:none!important;animation:none!important}';
    document.head.appendChild(st);
  }

  /* 演示数据（仅 ?seed=1） */
  function seedDemo() {
    if (!location.search.includes('seed=1')) return;
    const q = new URLSearchParams(location.search);
    if (q.get('custom') === '1' && !(Store.state.customTiles || []).length) {
      CustomTiles.install({
        id: 'demo-links', name: '我的常用链接', title: '常用链接', desc: '四个随手可点的入口',
        author: 'RoutineMiku', version: '1.0.0', icon: '#i-link', iconImage: '', color: '#6C5CE7',
        w: 2, h: 2, warnings: [],
        items: [
          { label: '项目主页', icon: '#i-folder', path: 'D:\\Projects' },
          { label: 'RoutineMiku', icon: '#i-link', url: 'https://github.com/RoutineMiku' },
          { label: '记事本', icon: '#i-note', app: 'notepad.exe' },
          { label: '下载目录', icon: '#i-file', path: 'C:\\Users\\Public\\Downloads' }
        ]
      });
    }
    if (Store.state.trash.length) return;
    const now = Date.now();
    Store.state.trash = [
      { id: 'demo1', name: '旧版安装包_2.3.1.exe', size: 18600000, kind: 'file', deletedAt: now - 3600e3, expireAt: now + 3 * 864e5 - 3600e3, locked: true, proc: 'explorer.exe' },
      { id: 'demo2', name: '季度汇报_废弃.pptx', size: 7200000, kind: 'file', deletedAt: now - 864e5, expireAt: now + 2 * 864e5 },
      { id: 'demo3', name: '截图_2026-11-28.png', size: 2400000, kind: 'img', deletedAt: now - 2 * 864e5, expireAt: now + 864e5 }
    ];
    Tiles.mountAll();
  }

  /* ---------------- 窗口可见性 ----------------
     看不见的时候：时钟不排下一次、频谱停、轮询停；
     重新可见时立刻补一次（钟面不能停在旧时间，磁贴也不能停在旧数据）。 */
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
      scheduleClock();
      if (global.Player && Player.onHidden) Player.onHidden();
      return;
    }
    tickClock();
    scheduleClock();
    if (global.Player && Player.recheck) Player.recheck();
    if (global.Player && Player.playing && Player.drawSpectrum) Player.drawSpectrum();
  });

  global.Player = Player;
  global.Clock = { tick: tickClock };
  global.visibleTile = visibleTile;
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})(window);

if (location.search.includes('measure')) {
  setTimeout(() => {
    const d = document.querySelector('#market');
    const c = document.querySelector('.mcard');
    const mini = document.querySelector('.mcard-prev .mini .ic');
    const tp = document.querySelector('#tilepop');
    const tcs = tp ? getComputedStyle(tp) : null;
    document.title = JSON.stringify({
      vw: innerWidth,
      drawer: d.getBoundingClientRect().toJSON(),
      card: c && c.getBoundingClientRect().toJSON(),
      miniIconColor: mini && getComputedStyle(mini).stroke,
      miniBg: document.querySelector('.mcard-prev .mini') && getComputedStyle(document.querySelector('.mcard-prev .mini')).backgroundColor,
      tp: tcs && { cls: tp.className, op: tcs.opacity, disp: tcs.display, z: tcs.zIndex, rect: tp.getBoundingClientRect().toJSON() }
    });
  }, 500);
}
