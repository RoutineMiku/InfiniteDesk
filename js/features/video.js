/* ============================================================
   video.js — 视频播放器（VLC 风格，样式与应用统一）
   ------------------------------------------------------------
   · 真实本地播放：<video> + file:// 路径，全程本地，不上传
   · 播放列表：多选添加 / 拖拽 / 上一首下一首 / 移除 / 清空
   · 进度拖动、音量与静音、0.5×–3× 倍速、画面比例、全屏、截图
   · 外挂字幕：.srt / .vtt 解析成字幕轨，按时间逐条显示
   · 记忆上次播放位置、播放列表、音量与倍速
   窗口形态：
     · 控制面板里是 #vidwin 弹窗
     · 桌面磁贴/桌面图标打开的是独立窗格（?popup=video）
   ============================================================ */
(function (global) {
  'use strict';

  const { $, toast } = UI;
  const B = global.InfiniteDeskBridge;

  const VT = 'mp4|m3u8|mkv|webm|mov|m4v|avi|wmv|flv|ts|ogv|mpg|mpeg|3gp|rmvb|rm|m2ts|vob|divx|f4v|mts|asf|rmp';
  const VIDEO_RE = new RegExp('\\.(' + VT + ')$', 'i');
  const SUB_RE = /\.(srt|vtt|ass|ssa|sub)$/i;
  const RATES = [0.5, 0.75, 1, 1.25, 1.5, 2, 3];
  const FITS = [
    { k: 'contain', n: '适应', c: '' },
    { k: 'cover', n: '填充', c: 'vfit-cover' },
    { k: 'fill', n: '铺满', c: 'vfit-fill' }
  ];
  const LOOPS = [
    { k: 'all', n: '全部' },
    { k: 'one', n: '单个' },
    { k: 'off', n: '关闭' }
  ];

  const esc = s => String(s == null ? '' : s)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;');

  const baseName = p => String(p || '').split(/[\\/]/).pop() || '';
  const dirName = p => String(p || '').replace(/[\\/][^\\/]*$/, '');

  const fmtTime = s => {
    if (!isFinite(s) || s < 0) s = 0;
    const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), x = Math.floor(s % 60);
    return h ? `${h}:${String(m).padStart(2, '0')}:${String(x).padStart(2, '0')}` : `${m}:${String(x).padStart(2, '0')}`;
  };

  function fileUrl(p) {
    if (/^(file|blob|https?):/i.test(p)) return p;
    return 'file:///' + encodeURI(String(p).replace(/\\/g, '/')).replace(/#/g, '%23').replace(/\?/g, '%3F');
  }

  /* 跨窗口播放状态（独立播放窗格 ↔ 桌面磁贴层共用一份 localStorage）：
     桌面层没有真正在播的 <video>，磁贴靠这条轻量广播显示「播放中 / 进度 / 图标」 */
  const PLAYKEY = 'infinitedesk.video.play';
  /* v1.0.24：播放进度单独存一个轻量 key。以前每 2 秒 saveTime() 都调用
     Store.save() 把整个 state（磁贴、文件夹、方案…）序列化一遍，既慢又会
     触发其它窗口的 storage 同步全量重建磁贴。 */
  const TIMESKEY = 'infinitedesk.video.times';
  function readPlay() {
    try { return JSON.parse(localStorage.getItem(PLAYKEY) || 'null'); } catch (e) { return null; }
  }
  function readTimes() {
    try { return JSON.parse(localStorage.getItem(TIMESKEY) || 'null'); } catch (e) { return null; }
  }

  function vidState() {
    if (!Store.state.video) Store.state.video = { list: [], index: -1, volume: 100, muted: false, rate: 1, loop: 'all', fit: 'contain', subs: 'on', times: {} };
    const s = Store.state.video;
    if (!Array.isArray(s.list)) s.list = [];
    if (!Array.isArray(s.folders)) s.folders = [];
    if (!s.times || typeof s.times !== 'object') s.times = {};
    /* 老版本把进度写进 state；新版写独立 key。首次读时合并进来，避免丢进度 */
    const savedTimes = readTimes();
    if (savedTimes && typeof savedTimes === 'object') {
      for (const k in savedTimes) if (!(k in s.times)) s.times[k] = savedTimes[k];
    }
    if (!Number.isFinite(s.index)) s.index = -1;
    return s;
  }

  function pathOfFile(f) {
    try {
      if (B && typeof B.getPathForFile === 'function') {
        const p = B.getPathForFile(f);
        if (p) return p;
      }
    } catch (e) { /* 忽略 */ }
    return '';
  }

  /** 解析 .srt / .vtt 文本成 { s, e, t } 字幕轨 */
  function parseSubtitle(text) {
    const src = String(text || '').replace(/^\uFEFF/, '').replace(/\r/g, '');
    const cues = [];
    const blocks = src.split(/\n{2,}/);
    const TIME = /(?:(\d{1,2}):)?(\d{1,2}):(\d{2})[.,](\d{1,3})\s*-->\s*(?:(\d{1,2}):)?(\d{1,2}):(\d{2})[.,](\d{1,3})/;
    const sec = (h, m, s, ms) => (+(h || 0)) * 3600 + (+m) * 60 + (+s) + (+String(ms).padEnd(3, '0')) / 1000;
    blocks.forEach(block => {
      const lines = block.split('\n').map(l => l.trim()).filter(Boolean);
      const ti = lines.findIndex(l => l.includes('-->'));
      if (ti < 0) return;
      const m = TIME.exec(lines[ti]);
      if (!m) return;
      const st = sec(m[1], m[2], m[3], m[4]);
      const en = sec(m[5], m[6], m[7], m[8]);
      const txt = lines.slice(ti + 1).join('\n')
        .replace(/<[^>]+>/g, '').replace(/\{[^}]*\}/g, '')
        .replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>')
        .trim();
      if (txt && en > st) cues.push({ s: st, e: en, t: txt });
    });
    cues.sort((a, b) => a.s - b.s);
    return cues;
  }

  const VideoPlayer = {
    cues: [],
    subOn: true,
    _bound: false,
    _src: '',
    _savingAt: 0,
    _toastT: 0,
    _tileAt: 0,
    _dragging: false,

    /* ---------------- 供磁贴 / 外部读取 ---------------- */
    info() {
      const s = vidState();
      const cur = s.list[s.index] || null;
      const v = $('#vidEl');
      const open = !!cur;
      let playing = false, time = 0, duration = 0;
      /* 桌面磁贴层（没 boot 播放器事件）：读播放窗格广播的状态 */
      if (!this._bound && global.Surface && Surface.active) {
        const p = readPlay();
        const curId = cur ? (cur.path || cur.name || '') : '';
        if (p && cur && (p.id === curId || p.name === (cur.name || ''))) {
          duration = Number(p.d) || 0;
          time = Number(p.t) || 0;
          if (p.playing) {
            time += Math.max(0, (Date.now() - (Number(p.at) || 0)) / 1000);
            playing = true;
          }
          if (duration > 0) time = Math.max(0, Math.min(duration, time));
        }
      } else {
        playing = !!(v && !v.paused && !v.ended && v.readyState > 1);
        time = (v && open) ? (v.currentTime || 0) : 0;
        duration = (v && open) ? (v.duration || 0) : 0;
      }
      return {
        has: open,
        name: cur ? cur.name : '',
        playing,
        time,
        duration,
        count: s.list.length,
        index: s.index,
        loop: s.loop || 'all',
        subName: s.subName || '',
        folders: (s.folders || []).length
      };
    },

    /** 把当前播放状态广播给桌面磁贴层（1 秒节流；播放/暂停切换立即发）
        节流 400ms 时每 0.4 秒就要 stringify 一份状态写进 localStorage，
        播放期间别的窗口还会各收一次 storage 事件 —— 1 秒一次足够，
        桌面磁贴上的进度条本来就是秒级显示。 */
    pushPlay(force) {
      if (!this._bound) return;
      const now = Date.now();
      if (!force && now - (this._playAt || 0) < 1000) return;
      this._playAt = now;
      try {
        const s = vidState();
        const cur = s.list[s.index] || null;
        const v = this.v();
        const playing = !!(v && cur && !v.paused && !v.ended && v.readyState > 1);
        this._playState = playing;
        localStorage.setItem(PLAYKEY, JSON.stringify({
          playing,
          t: (v && cur) ? (v.currentTime || 0) : 0,
          d: (v && cur && isFinite(v.duration)) ? v.duration : 0,
          id: cur ? (cur.path || cur.name || '') : '',
          name: cur ? cur.name : '',
          at: now
        }));
      } catch (e) { /* 存储不可用时忽略 */ }
    },

    /* ---------------- 启动绑定 ---------------- */
    boot() {
      if (this._bound) return;
      if (global.Surface && Surface.active) {
        /* 桌面层：只监听播放窗格的状态广播，原地刷新磁贴上的进度 / 图标 */
        if (!this._surfBound) {
          this._surfBound = true;
          window.addEventListener('storage', e => {
            if (e.key !== PLAYKEY) return;
            try { this.paintTile(); } catch (err) { /* 忽略 */ }
          });
          setTimeout(() => { try { this.paintTile(); } catch (err) { /* 忽略 */ } }, 300);
        }
        return;
      }
      this._bound = true;
      this.bindVideo();
      this.bindControls();
      this.bindKeys();
      this.bindDrop();
      this.bindFullscreenBars();
      /* 窗格被系统标题栏直接关掉时，也把广播状态改成「已停止」 */
      const bye = () => {
        try {
          localStorage.setItem(PLAYKEY, JSON.stringify({ playing: false, t: 0, d: 0, id: '', name: '', at: Date.now() }));
        } catch (e) { /* 忽略 */ }
      };
      window.addEventListener('beforeunload', bye);
      window.addEventListener('pagehide', bye);
      this.applyPrefs();
      this.paintList();
      this.paint();
    },

    v() { return $('#vidEl'); },

    applyPrefs() {
      const s = vidState();
      const v = this.v();
      if (v) {
        v.volume = Math.max(0, Math.min(1, (Number(s.volume) || 100) / 100));
        v.muted = !!s.muted;
        v.playbackRate = Number(s.rate) || 1;
        v.loop = false;
      }
      this.applyFit();
      this.paintLoop();
      this.paintRate();
      this.paintVol();
    },

    /* ---------------- 打开 / 关闭 ---------------- */
    open(path) {
      const modal = $('#vidwin');
      if (!modal) return;
      modal.classList.add('open');
      this.applyPrefs();
      this.paintList();
      if (path) {
        this.playPath(String(path));
      } else {
        const s = vidState();
        const v = this.v();
        if (!this._src && s.list[s.index]) this.loadIndex(s.index, false);
        if (v && !v.src) this.paint();
      }
      this.paint();
      setTimeout(() => { if (modal.classList.contains('open')) this.paint(); }, 80);
    },

    close() {
      const modal = $('#vidwin');
      const v = this.v();
      if (document.fullscreenElement) { try { document.exitFullscreen(); } catch (e) { /* 忽略 */ } }
      if (v && !v.paused) { this.saveTime(true); try { v.pause(); } catch (e) { /* 忽略 */ } }
      if (modal) modal.classList.remove('open');
      this.paint();
    },

    closeBtn() {
      if (document.body.classList.contains('popup-mode') && B && B.winCtl && B.winCtl.close) {
        this.saveTime(true);
        B.winCtl.close();
        return;
      }
      this.close();
    },

    /* ---------------- 播放列表 ---------------- */
    playPath(path) {
      const s = vidState();
      const p = String(path);
      const name = baseName(p);
      let i = s.list.findIndex(x => x.path === p);
      if (i < 0) {
        s.list.push({ path: p, name });
        i = s.list.length - 1;
      }
      s.index = i;
      Store.save();
      this.loadIndex(i, true);
    },

    /** 拖入 / 多选的文件：视频进播放列表，.srt/.vtt 自动当外挂字幕 */
    addFiles(files) {
      const list = Array.from(files || []);
      if (!list.length) return;
      const s = vidState();
      let added = 0, firstNew = -1;
      const subs = [];
      list.forEach(f => {
        const nm = f.name || baseName(pathOfFile(f));
        let p = pathOfFile(f);
        let url = false;
        if (!p) {
          /* 浏览器/无桥接回退：用 blob 地址临时播放 */
          try { p = URL.createObjectURL(f); url = true; } catch (e) { p = ''; }
        }
        if (!p) return;
        if (SUB_RE.test(nm)) { subs.push({ f, name: nm }); return; }
        if (!VIDEO_RE.test(nm) && list.length > 1) return;
        if (s.list.some(x => x.path === p)) return;
        s.list.push({ path: p, name: nm, url: url || undefined });
        if (firstNew < 0) firstNew = s.list.length - 1;
        added++;
      });
      if (added) {
        Store.save();
        this.paintList();
        this.paintTitle();
        this.pIn(strSub(added));
        if (!this.v().src) this.loadIndex(firstNew, true);
      }
      if (subs.length) {
        const sub = subs[0];
        if (sub.f && typeof sub.f.text === 'function') {
          sub.f.text().then(txt => {
            this.attachSubtitle(txt, sub.name);
            /* 同名视频自动配对：如果列表里有同名视频，直接切过去 */
            const stem = sub.name.replace(SUB_RE, '').toLowerCase();
            const st2 = vidState();
            const hit = st2.list.findIndex(x => x.name.replace(/\.[^.]+$/, '').toLowerCase() === stem);
            if (hit >= 0 && hit !== st2.index) this.loadIndex(hit, true);
          }).catch(() => this.pIn('读取字幕失败'));
        }
      } else if (!added) {
        this.pIn('没有可播放的视频文件');
      }
    },

    loadIndex(i, autoplay) {
      const s = vidState();
      const v = this.v();
      const entry = s.list[i];
      if (!v || !entry) { this.paint(); this.paintList(); return; }
      this.saveTime(true);
      s.index = i;
      const src = entry.url ? entry.path : fileUrl(entry.path);
      this._src = src;
      /* v1.0.19：只设一次 src（赋值本身就会开始 load）。以前紧接着再调 v.load()
         会打断刚启动的缓冲从头再来，切换剧集时明显变慢。 */
      if (v.dataset.vsrc !== src) {
        v.dataset.vsrc = src;
        v.src = src;
      }
      this.setBuffering(!!autoplay, autoplay ? '正在载入…' : '');
      /* 切换前先清掉旧缓冲进度条，避免显示上一集的白条 */
      const bufEl = $('#vidBuf'); if (bufEl) bufEl.style.width = '0%';
      /* 字幕跟着视频走：换了视频就清掉上一条外挂字幕 */
      this.cues = [];
      this.subOn = false;
      s.subName = '';
      this._syncSubUI();
      this.paintSub();
      this.paint();
      this.paintList();
      this.paintTitle();
      this.notifyTiles();
      if (autoplay) {
        const p = v.play();
        if (p && typeof p.catch === 'function') {
          p.catch(() => { this.pIn('无法播放 · 可能是编码格式不受支持'); });
        }
      }
      Store.save();
    },

    /** 缓冲 / 载入中的转圈提示（v1.0.19） */
    setBuffering(on, text) {
      const el = $('#vidSpin');
      if (!el) return;
      if (on) {
        const t = el.querySelector('span');
        if (t && text) t.textContent = text;
        el.hidden = false;
      } else {
        el.hidden = true;
      }
    },

    /** 只更新缓冲进度条（progress / suspend 事件里高频调用，不碰其它 UI） */
    _paintBuf() {
      const v = this.v();
      const s = vidState();
      const cur = s.list[s.index];
      const dur = (v && cur && isFinite(v.duration)) ? v.duration : 0;
      const buf = $('#vidBuf');
      if (!buf || !v || !dur) return;
      try {
        let end = 0;
        const b = v.buffered;
        for (let i = 0; i < b.length; i++) {
          if (v.currentTime >= b.start(i) - 1 && v.currentTime <= b.end(i) + 1) { end = b.end(i); break; }
          if (b.end(i) > end) end = b.end(i);
        }
        buf.style.width = Math.min(100, (end / dur) * 100) + '%';
      } catch (e) { /* 忽略 */ }
    },

    /** 播放器内轻提示 */
    pIn(msg) {
      const el = $('#vidToast');
      if (!el) return;
      el.textContent = msg;
      el.classList.add('show');
      clearTimeout(this._toastT);
      this._toastT = setTimeout(() => el.classList.remove('show'), 1800);
    },

    next(auto) {
      const s = vidState();
      if (!s.list.length) return;
      const v = this.v();
      if (auto && s.loop === 'one') {
        if (v) { v.currentTime = 0; const p = v.play(); if (p && p.catch) p.catch(() => {}); }
        return;
      }
      let ni = s.index + 1;
      if (ni >= s.list.length) {
        if (s.loop === 'off') {
          if (v) { v.pause(); this.paint(); }
          return;
        }
        ni = 0;
      }
      this.loadIndex(ni, true);
    },

    prev() {
      const s = vidState();
      const v = this.v();
      if (!s.list.length) return;
      if (v && v.currentTime > 3) { try { v.currentTime = 0; } catch (e) { /* 忽略 */ } return; }
      let pi = s.index - 1;
      if (pi < 0) pi = s.loop === 'off' ? 0 : s.list.length - 1;
      this.loadIndex(pi, true);
    },

    removeAt(i) {
      const s = vidState();
      if (i < 0 || i >= s.list.length) return;
      const wasCur = i === s.index;
      const v = this.v();
      s.list.splice(i, 1);
      if (!s.list.length) {
        s.index = -1;
        this._src = '';
        if (v) { v.pause(); v.removeAttribute('src'); v.load(); }
        this.cues = [];
        this.subOn = false;
        s.subName = '';
        this._syncSubUI();
        this.paintSub();
      } else if (wasCur) {
        const ni = Math.min(i, s.list.length - 1);
        Store.save();
        this.loadIndex(ni, !!(v && !v.paused));
        return;
      } else if (i < s.index) {
        s.index--;
      }
      Store.save();
      this.paintList();
      this.paint();
      this.paintTitle();
      this.notifyTiles();
    },

    clearList() {
      const s = vidState();
      const v = this.v();
      s.list = [];
      s.index = -1;
      this._src = '';
      if (v) { v.pause(); v.removeAttribute('src'); v.load(); }
      this.cues = [];
      this.subOn = false;
      s.subName = '';
      this._syncSubUI();
      this.paintSub();
      Store.save();
      this.paintList();
      this.paint();
      this.paintTitle();
      this.notifyTiles();
      this.pIn('播放列表已清空');
    },

    /* ---------------- 文件选择 ---------------- */
    pickVideos() {
      const inp = document.createElement('input');
      inp.type = 'file';
      inp.accept = 'video/*,.mkv,.mp4,.webm,.mov,.m4v,.avi,.flv,.wmv,.ts,.srt,.vtt';
      inp.multiple = true;
      inp.style.display = 'none';
      document.body.appendChild(inp);
      inp.addEventListener('change', () => {
        const files = inp.files ? Array.from(inp.files) : [];
        inp.remove();
        if (files.length) this.addFiles(files);
      });
      inp.click();
    },

    /* ---------------- 本地视频文件夹（v1.0.21） ----------------
       路径：原生「选择文件夹」对话框 → 主进程递归嗅探视频与外挂字幕 → 入列表。
       没有 B.fs.pickDir / B.fs.scanVideos 时（浏览器预览版）退回 webkitdirectory。 */
    async pickFolder() {
      const B2 = B;
      if (!B2 || !B2.fs || typeof B2.fs.pickDir !== 'function' || typeof B2.fs.scanVideos !== 'function') {
        this.pickFolderFallback();
        return;
      }
      let r;
      try { r = await B2.fs.pickDir({ multi: true }); }
      catch (e) { this.pIn('打开文件夹选择失败'); return; }
      if (!r || !r.ok) {
        if (r && r.canceled) return;
        this.pIn('打开文件夹选择失败');
        return;
      }
      const dirs = (r.paths || []).filter(Boolean);
      if (!dirs.length) return;
      await this.addFolders(dirs);
    },

    /** 浏览器回退：用 webkitdirectory 选整个文件夹 */
    pickFolderFallback() {
      const inp = document.createElement('input');
      inp.type = 'file';
      inp.webkitdirectory = true;
      inp.multiple = true;
      inp.style.display = 'none';
      document.body.appendChild(inp);
      inp.addEventListener('change', () => {
        const files = inp.files ? Array.from(inp.files) : [];
        inp.remove();
        if (files.length) this.addFiles(files);
      });
      inp.click();
    },

    /** 递归扫描若干目录，把视频与字幕并进播放列表 */
    async addFolders(dirs) {
      const s = vidState();
      let added = 0, subs = 0, firstNew = -1, scanned = 0, truncated = false;
      const subTexts = [];
      for (const dir of dirs) {
        let r;
        try { r = await B.fs.scanVideos({ dir, limit: 800, depth: 3, subs: true }); }
        catch (e) { continue; }
        if (!r || !r.ok || !Array.isArray(r.items)) continue;
        scanned++;
        if (r.truncated) truncated = true;
        for (const it of r.items) {
          if (it.kind === 'sub') {
            /* 字幕：稍后统一读入并自动配对同名视频 */
            subTexts.push(it);
            continue;
          }
          if (s.list.some(x => x.path === it.path)) continue;
          s.list.push({ path: it.path, name: it.name, dir: dir });
          if (firstNew < 0) firstNew = s.list.length - 1;
          added++;
        }
      }
      /* 记下已添加的文件夹，下次打开播放器可以「重新扫描」 */
      for (const dir of dirs) {
        if (!s.folders.some(f => f.path === dir)) {
          s.folders.push({ path: dir, name: (String(dir).split(/[\\/]/).filter(Boolean).pop() || dir), at: Date.now() });
        }
      }
      if (added) {
        s.list.sort((a, b) => a.path.localeCompare(b.path, 'zh-Hans-CN'));
        if (firstNew >= 0) firstNew = s.list.findIndex(x => x.path && x.name === s.list[firstNew].name);
        Store.save();
        this.paintList();
        this.paintTitle();
        this.pIn('已添加 ' + added + ' 个视频到播放列表');
        if (!this.v().src && firstNew >= 0) this.loadIndex(firstNew, true);
      } else if (scanned) {
        this.pIn('这个文件夹里没有找到新视频');
      } else {
        this.pIn('文件夹读取失败');
      }
      /* 字幕：逐个读入并按同名配对 */
      for (const sub of subTexts) {
        try {
          const res = await fetch(fileUrl(sub.path));
          const txt = await res.text();
          const stem = sub.name.replace(SUB_RE, '').toLowerCase();
          const hit = s.list.findIndex(x => (x.name || '').replace(/\.[^.]+$/, '').toLowerCase() === stem);
          if (hit >= 0) {
            this.attachSubtitle(txt, sub.name);
            subs++;
            if (hit !== s.index && !this.v().src) this.loadIndex(hit, true);
          }
        } catch (e) { /* 字幕读不出来就算了，不影响视频 */ }
      }
      if (subs) this.pIn('已自动配对 ' + subs + ' 个外挂字幕');
      if (truncated) this.pIn('文件较多，只扫描了前一部分');
    },

    /** 重新扫描已添加的文件夹（把新下载的视频补进列表） */
    async rescanFolders() {
      const s = vidState();
      if (!s.folders.length) { this.pIn('还没有添加过视频文件夹'); return; }
      this.pIn('正在重新扫描…');
      await this.addFolders(s.folders.map(f => f.path));
    },

    /** 从播放列表移除某个文件夹（同时移除它带进来的视频） */
    removeFolder(path) {
      const s = vidState();
      const before = s.list.length;
      s.folders = s.folders.filter(f => f.path !== path);
      s.list = s.list.filter(x => x.dir !== path);
      if (s.list.length !== before) {
        if (s.index >= s.list.length) s.index = s.list.length - 1;
        Store.save();
        this.paintList();
        this.paint();
        this.paintTitle();
        this.pIn('已移除文件夹及其视频');
      } else {
        Store.save();
        this.paintList();
      }
    },

    pickSubtitle() {
      const s = vidState();
      if (!s.list.length) { this.pIn('先打开一个视频，再载入字幕'); return; }
      const inp = document.createElement('input');
      inp.type = 'file';
      inp.accept = '.srt,.vtt,text/vtt,application/x-subrip';
      inp.style.display = 'none';
      document.body.appendChild(inp);
      inp.addEventListener('change', () => {
        const f = inp.files && inp.files[0];
        inp.remove();
        if (!f) return;
        if (typeof f.text === 'function') {
          f.text().then(t => this.attachSubtitle(t, f.name)).catch(() => this.pIn('读取字幕失败'));
        }
      });
      inp.click();
    },

    attachSubtitle(text, name) {
      const cues = parseSubtitle(text);
      const s = vidState();
      if (!cues.length) {
        this.pIn('没有识别到字幕条目（支持 .srt / .vtt）');
        return false;
      }
      this.cues = cues;
      this.subOn = true;
      s.subName = name || '字幕';
      s.subs = 'on';
      Store.save();
      this._syncSubUI();
      this.paintSub();
      this.pIn(`字幕已载入 · ${cues.length} 条 · ${s.subName}`);
      return true;
    },

    toggleSub() {
      if (!this.cues.length) {
        const s = vidState();
        if (s.subName) { this.pIn('字幕文件已失效，请重新载入字幕'); return; }
        this.pickSubtitle();
        return;
      }
      this.subOn = !this.subOn;
      vidState().subs = this.subOn ? 'on' : 'off';
      Store.save();
      this._syncSubUI();
      this.paintSub();
      this.pIn(this.subOn ? '字幕已开启' : '字幕已关闭');
    },

    _syncSubUI() {
      const btn = $('#vidSubBtn');
      if (btn) btn.classList.toggle('on', this.subOn && this.cues.length > 0);
      const s = vidState();
      const pick = $('#vidSubPick');
      if (pick) pick.title = s.subName ? ('外挂字幕：' + s.subName + '（点击更换）') : '载入字幕 (.srt / .vtt)';
    },

    paintSub() {
      const box = $('#vidSubText');
      const v = this.v();
      if (!box) return;
      if (!this.subOn || !this.cues.length || !v || !v.src) { box.hidden = true; return; }
      const t = v.currentTime || 0;
      let hit = null;
      /* 二分找当前字幕 */
      let lo = 0, hi = this.cues.length - 1;
      while (lo <= hi) {
        const mid = (lo + hi) >> 1;
        const c = this.cues[mid];
        if (t < c.s) hi = mid - 1;
        else if (t >= c.e) lo = mid + 1;
        else { hit = c; break; }
      }
      if (!hit) { box.hidden = true; return; }
      if (box.textContent !== hit.t) box.textContent = hit.t;
      box.hidden = false;
    },

    /* ---------------- 播放控制 ---------------- */
    togglePlay() {
      const v = this.v();
      const s = vidState();
      if (!v) return;
      if (!v.src) {
        if (s.list[s.index]) { this.loadIndex(s.index, true); return; }
        this.pickVideos();
        return;
      }
      if (v.paused || v.ended) {
        const p = v.play();
        if (p && typeof p.catch === 'function') p.catch(() => this.pIn('无法播放 · 可能是编码格式不受支持'));
      } else v.pause();
    },

    stop() {
      const v = this.v();
      if (!v) return;
      try { v.pause(); v.currentTime = 0; } catch (e) { /* 忽略 */ }
      this.paint();
      this.paintTile();
    },

    seekBy(sec) {
      const v = this.v();
      if (!v || !v.duration) return;
      v.currentTime = Math.max(0, Math.min(v.duration - 0.05, (v.currentTime || 0) + sec));
      this.paintTime();
    },

    volumeBy(delta) {
      const s = vidState();
      s.volume = Math.max(0, Math.min(100, Math.round((Number(s.volume) || 0) + delta)));
      if (s.volume > 0) s.muted = false;
      this.applyVolume();
      Store.save();
      this.pIn('音量 ' + s.volume + '%');
    },

    toggleMute() {
      const s = vidState();
      s.muted = !s.muted;
      this.applyVolume();
      Store.save();
      this.pIn(s.muted ? '已静音' : '取消静音');
    },

    applyVolume() {
      const s = vidState();
      const v = this.v();
      if (v) {
        v.volume = Math.max(0, Math.min(1, (Number(s.volume) || 100) / 100));
        v.muted = !!s.muted;
      }
      this.paintVol();
    },

    cycleRate() {
      const s = vidState();
      const cur = Number(s.rate) || 1;
      const i = RATES.indexOf(cur);
      s.rate = RATES[(i + 1) % RATES.length];
      const v = this.v();
      if (v) v.playbackRate = s.rate;
      Store.save();
      this.paintRate();
      this.pIn('播放速度 ' + s.rate + '×');
    },

    cycleFit() {
      const s = vidState();
      const cur = s.fit || 'contain';
      const i = FITS.findIndex(f => f.k === cur);
      s.fit = FITS[(i + 1) % FITS.length].k;
      Store.save();
      this.applyFit();
      this.pIn('画面比例 · ' + (FITS.find(f => f.k === s.fit) || FITS[0]).n);
    },

    cycleLoop() {
      const s = vidState();
      const cur = s.loop || 'all';
      const i = LOOPS.findIndex(l => l.k === cur);
      s.loop = LOOPS[(i + 1) % LOOPS.length].k;
      Store.save();
      this.paintLoop();
      this.pIn('循环模式 · ' + LOOPS.find(l => l.k === s.loop).n);
    },

    applyFit() {
      const s = vidState();
      const st = $('#vidStage');
      if (!st) return;
      FITS.forEach(f => { if (f.c) st.classList.toggle(f.c, f.k === (s.fit || 'contain')); });
      const fit = FITS.find(f => f.k === (s.fit || 'contain')) || FITS[0];
      const t = $('#vidFitTxt');
      if (t) t.textContent = fit.n;
      $('#vidFit')?.classList.toggle('on', fit.k !== 'contain');
    },

    /* v1.0.21：全屏目标是整个播放器窗口（#vwin），不再是画面区（#vidStage）。
       以前只让 #vidStage 进全屏 —— 而顶部工具栏 .vhead 与底部控制栏 .vctl
       是它的「兄弟节点」，全屏时被留在原窗口布局里，根本不在全屏层上，
       于是全屏后顶部/底部怎么点都没有反应。
       现在整窗进全屏，两条栏跟着一起进；全屏时它们默认半透明收起，
       鼠标移到顶部/底部才浮现（VLC / PotPlayer 的常规做法）。 */
    toggleFull() {
      const win = $('#vwin');
      const st = $('#vidStage');
      const target = win || st;
      if (!target) return;
      if (document.fullscreenElement) {
        try { document.exitFullscreen(); } catch (e) { /* 忽略 */ }
        return;
      }
      if (target.requestFullscreen) {
        const p = target.requestFullscreen();
        if (p && typeof p.catch === 'function') p.catch(() => this.pIn('当前窗口不允许全屏'));
      }
    },

    /* 全屏时：顶栏 / 底栏随鼠标位置浮现。
       鼠标进入顶部 64px → 显示 .vhead；进入底部 96px → 显示 .vctl；
       离开后延时 2.6s 收起，避免一直挡住画面。 */
    bindFullscreenBars() {
      const win = $('#vwin');
      if (!win) return;
      let hideT = 0;
      const show = which => {
        win.classList.toggle('vfs-top', which === 'top');
        win.classList.toggle('vfs-bottom', which === 'bottom');
        clearTimeout(hideT);
        hideT = setTimeout(() => {
          win.classList.remove('vfs-top', 'vfs-bottom');
        }, 2600);
      };
      win.addEventListener('mousemove', e => {
        if (!document.fullscreenElement) return;
        const h = window.innerHeight || 1;
        if (e.clientY <= 64) show('top');
        else if (e.clientY >= h - 96) show('bottom');
        else {
          win.classList.remove('vfs-top', 'vfs-bottom');
          clearTimeout(hideT);
        }
      });
      /* 指针从窗口里出去 → 两条栏都收起 */
      win.addEventListener('mouseleave', () => {
        if (!document.fullscreenElement) return;
        clearTimeout(hideT);
        hideT = setTimeout(() => {
          win.classList.remove('vfs-top', 'vfs-bottom');
        }, 1200);
      });
    },

    async snapshot() {
      const v = this.v();
      const s = vidState();
      const cur = s.list[s.index];
      if (!v || !cur || !v.videoWidth || v.readyState < 2) { this.pIn('还没有可截取的画面'); return; }
      try {
        const cv = document.createElement('canvas');
        cv.width = v.videoWidth; cv.height = v.videoHeight;
        const ctx = cv.getContext('2d');
        ctx.drawImage(v, 0, 0, cv.width, cv.height);
        const png = cv.toDataURL('image/png');
        const stamp = new Date();
        const pad = n => String(n).padStart(2, '0');
        const name = (cur.name.replace(/\.[^.]+$/, '') || 'video') + '_' +
          stamp.getFullYear() + pad(stamp.getMonth() + 1) + pad(stamp.getDate()) + '_' +
          pad(stamp.getHours()) + pad(stamp.getMinutes()) + pad(stamp.getSeconds()) + '.png';
        if (B && B.system && B.system.snapshot) {
          const r = await B.system.snapshot({ name, png });
          if (r && r.ok) {
            this.pIn('截图已保存 · ' + (r.path || name));
            if (UI.toast) toast(I18N.t('截图已保存') + ' · ' + name);
            return;
          }
        }
        const blob = await (await fetch(png)).blob();
        const mode = await UI.saveBlob(blob, name);
        this.pIn(mode === 'cancel' ? '已取消截图保存' : '截图已保存 · ' + name);
      } catch (e) {
        this.pIn('截图失败');
      }
    },

    saveTime(force) {
      const s = vidState();
      const v = this.v();
      const cur = s.list[s.index];
      if (!v || !cur || v.url || !cur.path || /^(blob|https?):/i.test(cur.path)) return;
      const now = Date.now();
      if (!force && now - this._savingAt < 2000) return;
      this._savingAt = now;
      if (isFinite(v.currentTime) && v.currentTime > 1) s.times[cur.path] = Math.round(v.currentTime);
      /* 轻量写：只存进度表，不碰整个 state（避免跨窗口重建磁贴） */
      try { localStorage.setItem(TIMESKEY, JSON.stringify(s.times)); } catch (e) { /* 忽略 */ }
    },

    /* ---------------- 界面刷新 ---------------- */
    paintTitle() {
      const s = vidState();
      const cur = s.list[s.index] || null;
      const t = cur ? cur.name : '视频播放';
      const sub = cur
        ? `${s.index + 1} / ${s.list.length}${s.subName ? ' · 字幕 ' + s.subName : ''}`
        : '还没有打开视频 · 本地播放，不上传任何文件';
      const tt = $('#vidTitle'); if (tt) tt.textContent = cur ? t : '视频播放';
      const ss = $('#vidSub'); if (ss) ss.textContent = sub;
      if (document.body.classList.contains('popup-mode')) {
        const title = (cur ? cur.name + ' · ' : '') + '视频播放 · InfiniteDesk';
        document.title = title;
        try { if (B && B.winCtl && B.winCtl.setTitle) B.winCtl.setTitle(title); } catch (e) { /* 忽略 */ }
      }
    },

    paint() {
      const s = vidState();
      const v = this.v();
      const cur = s.list[s.index] || null;
      const hasSrc = !!(v && v.src);
      const empty = $('#vidEmpty');
      if (empty) empty.classList.toggle('on', !hasSrc);
      const stage = $('#vidStage');
      if (stage) stage.classList.toggle('vempty-on', !hasSrc);
      const playUse = $('#vidPlay use');
      const playing = !!(hasSrc && v && !v.paused && !v.ended);
      if (playUse) playUse.setAttribute('href', playing ? '#i-pause' : '#i-play');
      const big = $('#vidBigPlay');
      if (big) {
        big.classList.toggle('show', !playing && hasSrc);
        const u = big.querySelector('use');
        if (u) u.setAttribute('href', playing ? '#i-pause' : '#i-play');
      }
      const pl = $('#vidPl');
      if (pl) pl.hidden = !this._plOpen;
      const plT = $('#vidPlToggle');
      if (plT) plT.classList.toggle('on', !!this._plOpen);
      this.paintTitle();
      this.paintTime();
      this.paintVol();
      this.applyFit();
      this.paintRate();
      this.paintLoop();
      this._syncSubUI();
      this.paintList();
      this.paintTile();
      this.pushPlay(true);
    },

    paintTime() {
      const v = this.v();
      const s = vidState();
      const cur = s.list[s.index];
      const dur = (v && cur && isFinite(v.duration)) ? v.duration : 0;
      const pos = (v && cur) ? (v.currentTime || 0) : 0;
      const pct = dur > 0 ? Math.max(0, Math.min(100, (pos / dur) * 100)) : 0;
      const fill = $('#vidFill'), knob = $('#vidKnob');
      if (fill) fill.style.width = pct + '%';
      if (knob) knob.style.left = pct + '%';
      const curEl = $('#vidCur'); if (curEl) curEl.textContent = fmtTime(pos);
      const durEl = $('#vidDur'); if (durEl) durEl.textContent = fmtTime(dur);
      this.pushPlay(false);
      this._paintBuf();
    },

    paintVol() {
      const s = vidState();
      const vol = $('#vidVol');
      if (vol) vol.value = String(Math.round(s.volume == null ? 100 : s.volume));
      const use = $('#vidMute use');
      const muted = !!s.muted || (Number(s.volume) || 0) <= 0;
      if (use) use.setAttribute('href', muted ? '#i-mute' : '#i-vol');
      $('#vidMute')?.classList.toggle('on', muted);
    },

    paintRate() {
      const s = vidState();
      const r = Number(s.rate) || 1;
      const el = $('#vidRateTxt'); if (el) el.textContent = r.toFixed(2).replace(/0$/, '').replace(/\.$/, '') + '×';
      $('#vidRate')?.classList.toggle('on', r !== 1);
    },

    paintLoop() {
      const s = vidState();
      const l = LOOPS.find(x => x.k === (s.loop || 'all')) || LOOPS[0];
      const el = $('#vidLoopTag'); if (el) el.textContent = l.n;
      $('#vidLoop')?.classList.toggle('on', l.k !== 'all');
    },

    paintList() {
      const s = vidState();
      const box = $('#vidPlList');
      const count = $('#vidPlCount');
      if (count) count.textContent = s.list.length + ' 项';
      if (!box) return;
      /* v1.0.21：已添加的文件夹单列一块，让用户知道「哪些视频来自哪个目录」，
         并能整体移除或重新扫描。 */
      let foldersHTML = '';
      if (s.folders.length) {
        foldersHTML = `<div class="vpl-folders">
          <div class="vpl-fh">已添加的文件夹</div>
          ${s.folders.map(f => `<div class="vpl-folder" data-vfolder="${esc(f.path)}" title="${esc(f.path)}">
            <svg class="ic"><use href="#i-folder-open"/></svg>
            <span class="vpl-fname">${esc(f.name)}</span>
            <button class="vpl-rm" data-vfrm="${esc(f.path)}" title="移除这个文件夹及其视频"><svg class="ic"><use href="#i-close"/></svg></button>
          </div>`).join('')}
          <button class="vpl-rescan" id="vidRescan"><svg class="ic"><use href="#i-repeat"/></svg>重新扫描文件夹</button>
        </div>`;
      }
      if (!s.list.length) {
        box.innerHTML = foldersHTML + `<div class="vpl-empty">播放列表还是空的<br>点「打开视频」「添加文件夹」或把视频文件拖进来</div>`;
        return;
      }
      box.innerHTML = foldersHTML + s.list.map((it, i) => {
        const dir = it.url ? '本地文件' : (it.dir || dirName(it.path));
        return `<div class="vpl-item${i === s.index ? ' on' : ''}" data-vi="${i}">
          <span class="vpl-idx">${i === s.index ? '▶' : (i + 1)}</span>
          <div class="vpl-main">
            <div class="vpl-name" title="${esc(it.name)}">${esc(it.name)}</div>
            <div class="vpl-sub" title="${esc(dir)}">${esc(i === s.index ? '正在播放' : dir.slice(-30))}</div>
          </div>
          <button class="vpl-rm" data-vrm="${i}" title="从列表移除"><svg class="ic"><use href="#i-close"/></svg></button>
        </div>`;
      }).join('');
    },

    /** 同步磁贴上的进度 / 歌名 / 按钮（页面里所有视频磁贴）
        v1.0.24：以前这里对每颗视频磁贴调 Tiles.refreshTile() —— 那会把整颗
       磁贴 innerHTML 换掉并重新绑定事件。播放时 play / playing / pause / timeupdate
       都会触发，桌面层看着就是「磁贴疯狂刷新 / 跳动」，还会打断正在进行的拖放。
       现在只原地改几个数字和 class，节点身份不变。 */
    notifyTiles() {
      this.paintTile(true);
    },

    paintTile(force) {
      const now = Date.now();
      if (!force && now - this._tileAt < 180) return;
      this._tileAt = now;
      const inf = this.info();
      const pct = inf.duration > 0 ? Math.max(0, Math.min(100, (inf.time / inf.duration) * 100)) : 0;
      document.querySelectorAll('[data-vid-prog]').forEach(el => {
        if (el.style.width !== pct + '%') el.style.width = pct + '%';
      });
      const cur = fmtTime(inf.time), dur = fmtTime(inf.duration);
      document.querySelectorAll('[data-vid-cur]').forEach(el => { if (el.textContent !== cur) el.textContent = cur; });
      document.querySelectorAll('[data-vid-dur]').forEach(el => { if (el.textContent !== dur) el.textContent = dur; });
      const icon = inf.playing ? '#i-pause' : '#i-play';
      document.querySelectorAll('[data-vid-playicon]').forEach(el => {
        if (el.getAttribute('href') !== icon) el.setAttribute('href', icon);
      });
      const badge = inf.has ? (inf.playing ? '播放中' : '已暂停') : '本地播放';
      document.querySelectorAll('[data-vid-badge]').forEach(el => {
        if (el.textContent !== badge) el.textContent = badge;
        el.classList.toggle('live', inf.playing);
      });
      document.querySelectorAll('.tv-screen').forEach(el => {
        el.classList.toggle('playing', !!inf.playing);
      });
      document.querySelectorAll('.tv-name').forEach(el => {
        if (el.textContent !== inf.name) el.textContent = inf.name;
      });
      document.querySelectorAll('.tv-count').forEach(el => {
        const txt = inf.count > 1 ? `${(inf.index >= 0 ? inf.index : 0) + 1} / ${inf.count}` : '';
        if (el.textContent !== txt) el.textContent = txt;
      });
    },

    /* ---------------- 事件绑定 ---------------- */
    bindVideo() {
      const v = this.v();
      if (!v) return;
      v.addEventListener('play', () => { this.paint(); this.notifyTiles(); });
      v.addEventListener('pause', () => { this.setBuffering(false); this.saveTime(true); this.paint(); this.notifyTiles(); });
      v.addEventListener('playing', () => { this.setBuffering(false); this.paint(); this.notifyTiles(); });
      v.addEventListener('waiting', () => { this.setBuffering(true, '缓冲中…'); this.pIn('缓冲中…'); });
      v.addEventListener('progress', () => this._paintBuf());
      v.addEventListener('suspend', () => this._paintBuf());
      v.addEventListener('seeking', () => { if (v.readyState < 3) this.setBuffering(true, '定位中…'); });
      v.addEventListener('seeked', () => { if (v.readyState >= 3) this.setBuffering(false); });
      v.addEventListener('canplay', () => { this.setBuffering(false); });
      v.addEventListener('canplaythrough', () => { this.setBuffering(false); });
      v.addEventListener('emptied', () => { this.setBuffering(false); });
      v.addEventListener('durationchange', () => { this.paintTime(); this._paintBuf(); });
      v.addEventListener('loadedmetadata', () => {
        const s = vidState();
        const cur = s.list[s.index];
        if (cur && cur.path && !cur.url) {
          const saved = Number(s.times[cur.path]) || 0;
          const dur = isFinite(v.duration) ? v.duration : 0;
          if (saved > 3 && (!dur || saved < dur - 3)) {
            try { v.currentTime = saved; this.pIn('已回到上次位置 ' + fmtTime(saved)); } catch (e) { /* 忽略 */ }
          }
        }
        v.playbackRate = Number(s.rate) || 1;
        this.paint();
      });
      v.addEventListener('timeupdate', () => {
        this.paintTime();
        this.paintSub();
        this.saveTime(false);
        this.paintTile();
      });
      v.addEventListener('ended', () => {
        this.setBuffering(false);
        const s = vidState();
        const cur = s.list[s.index];
        if (cur && cur.path) delete s.times[cur.path];
        try { localStorage.setItem(TIMESKEY, JSON.stringify(s.times)); } catch (e) { /* 忽略 */ }
        this.next(true);
      });
      v.addEventListener('error', () => {
        this.setBuffering(false);
        if (!v.src) return;
        this.pIn('无法播放该视频 · 编码可能不受支持');
        this.paint();
      });
      v.addEventListener('volumechange', () => this.paintVol());
      document.addEventListener('fullscreenchange', () => {
        const on = !!document.fullscreenElement;
        $('#vidFull')?.classList.toggle('on', on);
        const use = $('#vidFull use');
        if (use) use.setAttribute('href', on ? '#i-unfull' : '#i-full');
        /* v1.0.21：把全屏态同步出去。
           CSS 侧的浮层规则刻意不依赖这个类（用原生 :fullscreen 伪类判定），
           这里只补两件 CSS 伪类管不了的事：
             · 按钮图标切换（原来的行为）
             · 播放列表侧栏的开关状态（全屏时默认让位，用户点按钮仍能拉出） */
        const win = $('#vwin');
        if (win) {
          if (!on) {
            win.classList.remove('vfs-top', 'vfs-bottom');
            win.classList.remove('vfs-pl-open');
          }
        }
      });
    },

    bindControls() {
      const click = (sel, fn) => {
        const el = $(sel);
        if (el) el.addEventListener('click', e => { e.preventDefault(); e.stopPropagation(); fn(e); });
      };
      click('#vidPlay', () => this.togglePlay());
      click('#vidBigPlay', () => this.togglePlay());
      click('#vidPick', () => this.pickVideos());
      click('#vidOpen', () => this.pickVideos());
      click('#vidAdd', () => this.pickVideos());
      /* v1.0.21：本地视频文件夹 */
      click('#vidFolder', () => this.pickFolder());
      click('#vidAddFolder', () => this.pickFolder());
      click('#vidRescan', () => this.rescanFolders());
      click('#vidPrev', () => this.prev());
      click('#vidNext', () => this.next(false));
      click('#vidStop', () => this.stop());
      click('#vidMute', () => this.toggleMute());
      click('#vidRate', () => this.cycleRate());
      click('#vidFit', () => this.cycleFit());
      click('#vidLoop', () => this.cycleLoop());
      click('#vidShot', () => this.snapshot());
      click('#vidSubBtn', () => this.toggleSub());
      click('#vidSubPick', () => this.pickSubtitle());
      click('#vidFull', () => this.toggleFull());
      click('#vidPlClear', () => this.clearList());
      click('[data-vid-close]', () => this.closeBtn());
      click('#vidPlToggle', () => {
        this._plOpen = !this._plOpen;
        const pl = $('#vidPl');
        if (pl) pl.hidden = !this._plOpen;
        const btn = $('#vidPlToggle');
        if (btn) btn.classList.toggle('on', !!this._plOpen);
        /* v1.0.21：全屏时侧栏默认让位给画面，但用户点按钮仍要能拉出来看列表 */
        const win = $('#vwin');
        if (win) win.classList.toggle('vfs-pl-open', !!this._plOpen);
      });

      const stage = $('#vidStage');
      if (stage) {
        stage.addEventListener('click', e => {
          if (e.target.closest('button')) return;
          if (e.target.closest('#vidEmpty')) return;
          this.togglePlay();
        });
        stage.addEventListener('dblclick', e => {
          if (e.target.closest('button')) return;
          if (e.target.closest('#vidEmpty')) return;
          this.toggleFull();
        });
      }

      const vol = $('#vidVol');
      if (vol) {
        vol.addEventListener('input', () => {
          const s = vidState();
          s.volume = Math.max(0, Math.min(100, Math.round(+vol.value || 0)));
          if (s.volume > 0) s.muted = false;
          this.applyVolume();
        });
        vol.addEventListener('change', () => Store.save());
      }

      const list = $('#vidPlList');
      if (list) {
        list.addEventListener('click', e => {
          const rmFolder = e.target.closest('[data-vfrm]');
          if (rmFolder) { e.stopPropagation(); this.removeFolder(rmFolder.dataset.vfrm); return; }
          const rm = e.target.closest('[data-vrm]');
          if (rm) { e.stopPropagation(); this.removeAt(+rm.dataset.vrm); return; }
          const row = e.target.closest('.vpl-item');
          if (row) this.loadIndex(+row.dataset.vi, true);
        });
      }

      /* 进度条拖动 / 点击 */
      const seek = $('#vidSeek');
      if (seek) {
        const ratioAt = ev => {
          const r = seek.getBoundingClientRect();
          return Math.max(0, Math.min(1, (ev.clientX - r.left) / Math.max(1, r.width)));
        };
        const preview = ratio => {
          const v = this.v();
          const fill = $('#vidFill'), knob = $('#vidKnob');
          if (fill) fill.style.width = (ratio * 100) + '%';
          if (knob) knob.style.left = (ratio * 100) + '%';
          if (v && v.duration) {
            const curEl = $('#vidCur');
            if (curEl) curEl.textContent = fmtTime(ratio * v.duration);
          }
        };
        const commit = ratio => {
          const v = this.v();
          if (!v || !v.duration) return;
          const target = Math.max(0, Math.min(v.duration - 0.05, ratio * v.duration));
          try {
            /* v1.0.24：先估一下这段有没有缓存。跳到没缓冲的位置时，
               Chromium 会重开一个 range 请求，直接设 currentTime 会卡半拍；
               preload=auto + 提前给个缓冲提示，体感上快很多。 */
            if (v.preload !== 'auto') v.preload = 'auto';
            this.setBuffering(true, '定位中…');
            v.currentTime = target;
            /* 目标已落在已缓冲区间就立刻收起提示（seeked 有时不触发） */
            setTimeout(() => {
              try {
                const b = v.buffered;
                for (let i = 0; i < b.length; i++) {
                  if (target >= b.start(i) - 0.5 && target <= b.end(i) + 0.5) {
                    this.setBuffering(false); return;
                  }
                }
              } catch (e) { /* 忽略 */ }
            }, 220);
          } catch (e) { this.setBuffering(false); }
        };
        seek.addEventListener('pointerdown', e => {
          e.preventDefault();
          seek.classList.add('drag');
          this._dragging = true;
          try { seek.setPointerCapture(e.pointerId); } catch (err) { /* 忽略 */ }
          preview(ratioAt(e));
        });
        seek.addEventListener('pointermove', e => {
          if (!this._dragging) return;
          preview(ratioAt(e));
        });
        const end = e => {
          if (!this._dragging) return;
          this._dragging = false;
          seek.classList.remove('drag');
          commit(ratioAt(e));
          try { seek.releasePointerCapture(e.pointerId); } catch (err) { /* 忽略 */ }
        };
        seek.addEventListener('pointerup', end);
        seek.addEventListener('pointercancel', () => { this._dragging = false; seek.classList.remove('drag'); this.paintTime(); });
      }
    },

    bindKeys() {
      document.addEventListener('keydown', e => {
        const modal = $('#vidwin');
        if (!modal || !modal.classList.contains('open')) return;
        if (document.querySelector('.dlg-mask.open')) return;
        const tag = (e.target && e.target.tagName) || '';
        if (/^(INPUT|SELECT|TEXTAREA)$/.test(tag) && !e.target.closest('#vidSeek')) return;
        if (e.key === 'Escape') {
          if (document.fullscreenElement) return;
          e.preventDefault();
          this.closeBtn();
          return;
        }
        if (e.ctrlKey || e.metaKey || e.altKey) return;
        const k = e.key;
        if (k === ' ' || k === 'k' || k === 'K') { e.preventDefault(); this.togglePlay(); }
        else if (k === 'ArrowLeft') { e.preventDefault(); this.seekBy(e.shiftKey ? -1 : -5); this.pIn((e.shiftKey ? '后退 1 秒' : '后退 5 秒')); }
        else if (k === 'ArrowRight') { e.preventDefault(); this.seekBy(e.shiftKey ? 1 : 5); this.pIn((e.shiftKey ? '快进 1 秒' : '快进 5 秒')); }
        else if (k === 'ArrowUp') { e.preventDefault(); this.volumeBy(5); }
        else if (k === 'ArrowDown') { e.preventDefault(); this.volumeBy(-5); }
        else if (k === 'f' || k === 'F') { e.preventDefault(); this.toggleFull(); }
        else if (k === 'm' || k === 'M') { e.preventDefault(); this.toggleMute(); }
        else if (k === '[') { e.preventDefault(); this.stepRate(-1); }
        else if (k === ']') { e.preventDefault(); this.stepRate(1); }
        else if (k === 'n' || k === 'N') { e.preventDefault(); this.next(false); }
        else if (k === 'p' || k === 'P') { e.preventDefault(); this.prev(); }
        else if (k === 's' || k === 'S') { e.preventDefault(); this.snapshot(); }
        else if (k === 'c' || k === 'C') { e.preventDefault(); this.toggleSub(); }
      });
    },

    stepRate(dir) {
      const s = vidState();
      const cur = Number(s.rate) || 1;
      let i = RATES.indexOf(cur);
      if (i < 0) i = RATES.indexOf(1);
      i = Math.max(0, Math.min(RATES.length - 1, i + dir));
      if (RATES[i] === cur) return;
      s.rate = RATES[i];
      const v = this.v();
      if (v) v.playbackRate = s.rate;
      Store.save();
      this.paintRate();
      this.pIn('播放速度 ' + s.rate + '×');
    },

    bindDrop() {
      const win = $('#vwin');
      if (!win) return;
      let depth = 0;
      const dropEl = $('#vidDrop');
      const show = on => { if (dropEl) dropEl.classList.toggle('on', on); };
      win.addEventListener('dragenter', e => {
        if (!e.dataTransfer || !Array.from(e.dataTransfer.types || []).includes('Files')) return;
        e.preventDefault();
        depth++;
        show(true);
      });
      win.addEventListener('dragover', e => {
        if (!e.dataTransfer || !Array.from(e.dataTransfer.types || []).includes('Files')) return;
        e.preventDefault();
        e.dataTransfer.dropEffect = 'copy';
      });
      win.addEventListener('dragleave', e => {
        depth = Math.max(0, depth - 1);
        if (!depth) show(false);
      });
      win.addEventListener('drop', e => {
        if (!e.dataTransfer || !e.dataTransfer.files) return;
        e.preventDefault();
        depth = 0;
        show(false);
        this.addFiles(e.dataTransfer.files);
      });
    }
  };

  /* 供上方提示用的两个小工具 */
  function strSub(n) { return `已添加 ${n} 个视频到播放列表`; }

  global.VideoPlayer = VideoPlayer;
})(window);
