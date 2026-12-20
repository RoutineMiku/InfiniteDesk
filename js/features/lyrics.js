/* ============================================================
   lyrics.js — 音乐磁贴的歌词
   ------------------------------------------------------------
   三种来源按顺序找：
     1. 手动载入过一次的 .lrc（按「歌名|艺人」记住路径，下次自动带上）
     2. 本地音频同目录、同名的 .lrc（Song.mp3 → Song.lrc）
     3. v1.0.11 新增：联网查（lrclib.net，免密钥公开接口，只发曲名与艺人）
   歌词行按时间戳高亮；系统媒体会话（SMTC）拿不到进度时，
   靠主进程返回的 position + 时间戳自己往前走；
   连会话都没有（只读到窗口标题）时，用「这首曲子是什么时候被发现的」
   近似一个位置，最多差一个轮询周期。
   ============================================================ */
(function (global) {
  'use strict';

  const { $, $$, toast } = UI;

  const Lyrics = {
    /* 内存缓存：key → { lines, path } */
    cache: Object.create(null),
    /* v1.0.11 — 查不到的也记一笔：否则每次重画磁贴都要重新联网问一遍 */
    miss: Object.create(null),
    _tick: null,

    key(tr) {
      if (!tr) return '';
      return String(tr.song || '').trim() + '|' + String(tr.artist || '').trim();
    },

    /** LRC → [{ t, text }]，一行多个时间戳会展开成多条 */
    parse(text) {
      if (!text) return [];
      const out = [];
      String(text).split(/\r?\n/).forEach(raw => {
        const stamps = raw.match(/\[\d{1,3}:\d{1,2}(?:[.:]\d{1,3})?\]/g);
        if (!stamps) return;
        const body = raw.replace(/\[[^\]]*\]/g, '').trim();
        if (!body) return;
        stamps.forEach(st => {
          const m = st.match(/\[(\d{1,3}):(\d{1,2})(?:[.:](\d{1,3}))?\]/);
          if (!m) return;
          const frac = m[3] ? Number('0.' + m[3]) : 0;
          out.push({ t: Number(m[1]) * 60 + Number(m[2]) + frac, text: body });
        });
      });
      out.sort((a, b) => a.t - b.t);
      return out;
    },

    /** 当前该高亮第几行（没有歌词返回 -1） */
    indexAt(lines, sec) {
      if (!lines || !lines.length) return -1;
      let lo = 0, hi = lines.length - 1, ans = -1;
      while (lo <= hi) {
        const mid = (lo + hi) >> 1;
        if (lines[mid].t <= sec + 0.15) { ans = mid; lo = mid + 1; } else hi = mid - 1;
      }
      return ans;
    },

    /** 读一个 .lrc 文件（走主进程的文本预览通道） */
    async readFile(p) {
      const B = global.InfiniteDeskBridge;
      if (!B || !B.fs || !B.fs.preview) return null;
      try {
        const r = await B.fs.preview(p);
        if (!r || !r.ok || r.kind !== 'text' || !r.text) return null;
        return r.text;
      } catch (e) { return null; }
    },

    /** 同目录同名的 .lrc */
    async sidecar(track) {
      const path = (track && track.path)
        || ((global.Store.state.settings || {}).musicPath || '');
      if (!path) return null;
      const base = String(path).replace(/\.[^.\\/]+$/, '');
      const cands = [base + '.lrc', base + '.LRC'];
      for (const c of cands) {
        const txt = await this.readFile(c);
        if (txt) return { text: txt, path: c };
      }
      return null;
    },

    /** 在线查歌词（lrclib.net，免密钥公开接口）
        只在本地没有 .lrc 时才用；查的是「曲名 + 艺人」，不发任何本地数据。 */
    async online(track) {
      const song = String((track && track.song) || '').trim();
      const artist = String((track && track.artist) || '').trim();
      if (!song) return null;
      const api = 'https://lrclib.net/api';
      const q = s => encodeURIComponent(String(s || ''));
      let lines = [];
      let path = '';
      /* ① 精确匹配 */
      try {
        const u = api + '/get?artist_name=' + q(artist) + '&track_name=' + q(song);
        const r = await fetch(u);
        if (r && r.ok) {
          const j = await r.json();
          lines = this.parse(j.syncedLyrics || '');
          if (!lines.length && j.plainLyrics) {
            /* 没有时间轴的纯文本：按行平铺，不做高亮 */
            const plain = String(j.plainLyrics).split(/\r?\n/).map(s => s.trim()).filter(Boolean);
            lines = plain.map((text, i) => ({ t: i * 4, text }));
          }
          if (lines.length) path = 'lrclib:' + (j.id || song);
        }
      } catch (e) { /* 换搜索接口 */ }
      /* ② 精确匹配没有 → 模糊搜，挑最贴近的一首 */
      if (!lines.length) {
        try {
          const u = api + '/search?track_name=' + q(song) + (artist ? '&artist_name=' + q(artist) : '');
          const r = await fetch(u);
          if (r && r.ok) {
            const arr = await r.json();
            const hit = (Array.isArray(arr) ? arr : []).find(x => x && x.syncedLyrics) ||
                        (Array.isArray(arr) ? arr : []).find(x => x && x.plainLyrics);
            if (hit) {
              lines = this.parse(hit.syncedLyrics || '');
              if (!lines.length && hit.plainLyrics) {
                const plain = String(hit.plainLyrics).split(/\r?\n/).map(s => s.trim()).filter(Boolean);
                lines = plain.map((text, i) => ({ t: i * 4, text }));
              }
              if (lines.length) path = 'lrclib:' + (hit.id || song);
            }
          }
        } catch (e) { /* 没有就算了 */ }
      }
      if (!lines.length) return null;
      return { lines, path };
    },

    /** 解析并缓存：先找手动指定的，再找同目录同名，最后才联网 */
    async resolve(track) {
      const k = this.key(track);
      if (!k) return null;
      if (this.cache[k]) return this.cache[k];
      if (this.miss[k]) return null;
      const map = (global.Store.state.settings || {}).lyricMap || {};
      const manual = map[k];
      if (manual) {
        const txt = await this.readFile(manual);
        if (txt) {
          const lines = this.parse(txt);
          if (lines.length) {
            this.cache[k] = { lines, path: manual };
            return this.cache[k];
          }
        }
      }
      const sc = await this.sidecar(track);
      if (sc) {
        const lines = this.parse(sc.text);
        if (lines.length) {
          this.cache[k] = { lines, path: sc.path };
          return this.cache[k];
        }
      }
      /* v1.0.11 — 本地没有就联网查一次（免密钥公开接口，只发曲名与艺人） */
      try {
        const on = await this.online(track);
        if (on && on.lines.length) {
          this.cache[k] = on;
          return on;
        }
      } catch (e) { /* 离线就保持空 */ }
      this.miss[k] = true;
      return null;
    },

    /** 让用户选一个 .lrc，选中后记住「歌名|艺人」→ 路径 */
    pick(track, done) {
      const inp = document.createElement('input');
      inp.type = 'file';
      inp.accept = '.lrc,.txt,text/plain';
      inp.style.display = 'none';
      document.body.appendChild(inp);
      inp.addEventListener('change', async () => {
        const f = inp.files && inp.files[0];
        inp.remove();
        if (!f) return;
        const B = global.InfiniteDeskBridge;
        let p = '';
        if (B && typeof B.getPathForFile === 'function') {
          try { p = B.getPathForFile(f) || ''; } catch (e) { p = ''; }
        }
        if (!p) { toast(I18N.t('只有桌面版能读取本地歌词'), 'warn'); return; }
        const txt = await this.readFile(p);
        const lines = this.parse(txt || '');
        if (!lines.length) { toast(I18N.t('这个文件里没有可用的 LRC 时间轴'), 'warn'); return; }
        const k = this.key(track);
        this.cache[k] = { lines, path: p };
        const s = global.Store.state.settings;
        s.lyricMap = s.lyricMap || {};
        if (k) s.lyricMap[k] = p;
        global.Store.save();
        toast(I18N.t('歌词已载入') + ' · ' + lines.length + ' ' + I18N.t('行'));
        if (done) done(this.cache[k]);
      });
      inp.click();
    },

    /** 磁贴重绘后调用：把歌词铺到 .tm-lyrics 里 */
    mount(el, track) {
      const box = (el && el.matches && el.matches('[data-tmlyr]'))
        ? el
        : (el ? el.querySelector('[data-tmlyr]') : null);
      if (!box) return;
      const k = this.key(track);
      box.dataset.key = k || '';
      const hit = k ? this.cache[k] : null;
      if (hit) { this.paintBox(box, hit.lines); this.ensure(); return; }
      if (!k) { box.innerHTML = ''; box.dataset.state = 'empty'; this.ensure(); return; }
      box.innerHTML = `<span class="tm-lyr-hint">${I18N.t('正在找歌词…')}</span>`;
      box.dataset.state = 'loading';
      /* 磁贴又出现了 → 高亮表要跟着跑起来 */
      this.ensure();
      /* 后台找一遍：手动指定的 .lrc → 同目录同名 .lrc → 联网查 */
      this.resolve(track).then(res => {
        if (!box.isConnected) return;
        if (res) { box.dataset.state = 'ok'; this.paintBox(box, res.lines); return; }
        box.dataset.state = 'empty';
        box.innerHTML = `<div class="tm-lyr-acts">
          <button class="tm-lyr-load" data-lyronline>${I18N.t('在线查歌词')}</button>
          <button class="tm-lyr-load ghost" data-lyrload>${I18N.t('载入歌词')} · .lrc</button>
        </div>`;
      });
    },

    paintBox(box, lines) {
      box.dataset.state = 'ok';
      box.innerHTML = `<p data-lyr="0"></p><p data-lyr="1"></p><p data-lyr="2"></p>`;
      this.paintLines(box, lines, -1);
    },

    /** 三行窗口：上一行 / 当前行 / 下一行 */
    paintLines(box, lines, idx) {
      const ps = box.querySelectorAll('[data-lyr]');
      if (!ps.length || !lines) return;
      const at = i => (lines[i] ? lines[i].text : '');
      const vals = idx < 0 ? ['', at(0), at(1)] : [at(idx - 1), at(idx), at(idx + 1)];
      ps.forEach((p, i) => {
        const txt = vals[i] || '';
        if (p.textContent !== txt) p.textContent = txt;
        p.classList.toggle('cur', idx >= 0 && i === 1);
        p.classList.toggle('next', idx < 0 && i === 2);
      });
    },

    /** 页面上**看得见**的歌词盒。
        控制面板与独立功能窗格里磁贴容器是隐藏的
        （html.panel-mode #desktop{display:none}），看不见的歌词盒不需要高亮。 */
    _visibleBoxes() {
      const all = document.querySelectorAll('[data-tmlyr]');
      const out = [];
      for (let i = 0; i < all.length; i++) {
        const b = all[i];
        if (!b || !b.isConnected) continue;
        /* 隐藏的祖先会让 offsetParent 变成 null */
        if (b.offsetParent === null) continue;
        out.push(b);
      }
      return out;
    },

    /** 每 200ms 走一次：磁贴可能在桌面层，也可能在控制面板里。
        只在**看得见**的歌词盒上做活；看不见就自己停掉 ——
        原来这张表在每个窗口都跑，独立功能窗格里 5 次/秒地醒，
        却什么也画不出来。 */
    start() {
      if (this._tick) return;
      this._tick = setInterval(() => {
        const boxes = this._visibleBoxes();
        if (!boxes.length) { this.stop(); return; }
        const P = global.Player;
        if (!P) return;
        const tr = P.currentTrack ? P.currentTrack() : null;
        const k = this.key(tr);
        /* 换歌了（尤其是系统媒体会话换了曲目）→ 重新挂一次歌词 */
        boxes.forEach(b => {
          if ((b.dataset.key || '') !== (k || '')) this.mount(b, tr);
        });
        const hit = k ? this.cache[k] : null;
        if (!hit) return;
        const sec = P.pos ? P.pos() : 0;
        const idx = this.indexAt(hit.lines, sec);
        boxes.forEach(b => {
          if (b.dataset.state !== 'ok') return;
          if (b.dataset.idx !== String(idx)) {
            b.dataset.idx = String(idx);
            this.paintLines(b, hit.lines, idx);
          }
        });
      }, 200);
    },

    stop() {
      if (this._tick) { clearInterval(this._tick); this._tick = null; }
    },

    /** 慢表：磁贴可能后出现（桌面磁贴层要等 Surface.enter() 之后磁贴才看得见），
        定期看一眼有没有看得见的歌词盒，有就开快表，没有就关掉。 */
    ensure() {
      if (this._sup) return;
      this._sup = setInterval(() => {
        if (this._visibleBoxes().length) this.start();
        else this.stop();
      }, 2000);
    },

    boot() {
      /* 这里只绑事件；高亮表由 mount()（有音乐磁贴时）按需拉起，
         没有音乐磁贴的窗口一个定时器都不该有。 */
      /* 点「载入歌词」→ 选文件 */
      document.addEventListener('click', e => {
        const b = e.target.closest('[data-lyrload]');
        if (b) {
          e.preventDefault();
          e.stopPropagation();
          const P = global.Player;
          const tr = P && P.currentTrack ? P.currentTrack() : null;
          const box = b.closest('[data-tmlyr]');
          this.pick(tr, res => {
            if (box && box.isConnected) { box.dataset.idx = ''; this.paintBox(box, res.lines); }
            if (global.Tiles && tr) { /* 让磁贴重排一次，尺寸不变但内容刷新 */ }
          });
          return;
        }
        /* v1.0.11 — 点「在线查歌词」→ 立刻联网查一次 */
        const ob = e.target.closest('[data-lyronline]');
        if (!ob) return;
        e.preventDefault();
        e.stopPropagation();
        const P = global.Player;
        const tr = P && P.currentTrack ? P.currentTrack() : null;
        const box = ob.closest('[data-tmlyr]');
        if (!tr) return;
        if (box) { box.innerHTML = `<span class="tm-lyr-hint">${I18N.t('正在查歌词…')}</span>`; box.dataset.state = 'loading'; }
        this.online(tr).then(res => {
          if (!box || !box.isConnected) return;
          if (!res || !res.lines.length) {
            box.dataset.state = 'empty';
            box.innerHTML = `<div class="tm-lyr-acts">
              <button class="tm-lyr-load" data-lyronline>${I18N.t('再试一次')}</button>
              <button class="tm-lyr-load ghost" data-lyrload>${I18N.t('载入歌词')} · .lrc</button>
            </div>`;
            return;
          }
          const k = this.key(tr);
          if (k) this.cache[k] = res;
          box.dataset.state = 'ok';
          box.dataset.idx = '';
          this.paintBox(box, res.lines);
        });
      }, true);
    }
  };

  global.Lyrics = Lyrics;
})(window);
