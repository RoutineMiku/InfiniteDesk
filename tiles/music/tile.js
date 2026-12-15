/* ============================================================
   music 磁贴 —— 渲染与交互
   适配本机已安装的音乐软件（Win32 + UWP），点击直接拉起应用。
   新增/修改磁贴请看同目录 README.md
   ============================================================ */
(function () {
  'use strict';

  const global = window;

  const { $, $$, fmtSize, toast } = UI;
  const { head, kindIcon, sortFolder, downloadItem, ymOf, WEEK_ZH, WEEK_EN } = TileKit;

  /* ---------------- 本机音乐软件检测（带 10 分钟缓存） ---------------- */
  async function localApps() {
    const B = global.InfiniteDeskBridge;
    if (!B || !B.system || !B.system.musicApps) return [];
    const s = Store.state;
    const fresh = s.musicAppsAt && (Date.now() - s.musicAppsAt) < 10 * 60e3;
    if (Array.isArray(s.musicApps) && fresh) return s.musicApps;
    try {
      const r = await B.system.musicApps();
      if (r && r.ok && Array.isArray(r.apps)) {
        s.musicApps = r.apps.slice(0, 8);
        s.musicAppsAt = Date.now();
        Store.save();
        return s.musicApps;
      }
    } catch (e) { /* 桌面版之外拿不到 */ }
    return Array.isArray(s.musicApps) ? s.musicApps : [];
  }

  const esc = s => String(s == null ? '' : s)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;');

  function launchApp(ev, app) {
    ev.preventDefault();
    ev.stopPropagation();
    const B = global.InfiniteDeskBridge;
    if (!B || !B.system || !B.system.launchApp) return toast(I18N.t('启动本机应用需要桌面版'), 'warn');
    B.system.launchApp(app.target).then(r => {
      if (r && r.ok) toast(I18N.t('正在打开') + ' · ' + app.name);
      else toast(I18N.t('没有启动成功') + ' · ' + ((r && r.error) || ''), 'warn');
    });
  }

/* ---------------- 音乐 ---------------- */
  const music = {
    label: '音乐', icon: '#i-music', w: 2, h: 2,
    render(t) {
      const playing = global.Player ? Player.playing : false;
      const srcName = Store.sourceName(t.src || 'local');
      const srcUrl = Store.sourceUrl(t.src || 'local');
      const en = I18N.lang() === 'en-US';
      /* v1.0.15 — 律动特效：频谱 / 涟漪 / 光晕 / 旋转，播放时封面给不同动效 */
      const fx = ['bars', 'ripple', 'halo', 'spin'].includes(t.musicFx) ? t.musicFx : 'bars';
      /* v1.0.7 — 优先显示「系统正在播放」的曲目，其次才是本地选的文件 */
      const tr = global.Player && Player.currentTrack ? Player.currentTrack() : null;
      const sys = !!(tr && tr.sys);
      const song = tr ? tr.song : '';
      const artist = tr ? (tr.artist || (sys ? tr.app : '')) : '';
      const title = song || (en ? 'No music selected' : '还没有选音乐');
      const sub = sys
        ? (en ? 'Now playing' : '正在播放')
        : (song ? (en ? 'Local file' : '本地音频') : '');
      return `
        <div class="tm-head fx-${fx}">
          <div class="tm-cover fx-${fx} ${playing || sys ? 'playing' : ''}">
            ${fx === 'ripple' ? '<span class="tm-ripple"></span><span class="tm-ripple"></span>' : ''}
            ${fx === 'halo' ? '<span class="tm-halo"></span>' : ''}
          </div>
          <div class="tm-meta">
            <div class="tm-title" data-tmsong title="${esc(title)}">${esc(title)}</div>
            <div class="tm-artist" data-tmartist title="${esc(artist)}">${esc(artist || (en ? 'Pick an audio file to play' : '选一个本地音频文件就能真播放'))}</div>
            <div class="tm-tags">
              <span class="tm-tag ${sys ? 'live' : ''}" data-tmlive>${esc(sys ? sub : (sub || ''))}</span>
              <button class="tm-src" data-src title="${en ? 'Switch source' : '切换音源'}">${srcName}</button>
            </div>
          </div>
          <div class="tm-bars ${playing || sys ? 'on' : ''}"><i></i><i></i><i></i><i></i><i></i><i></i><i></i></div>
        </div>
        <div class="tm-lyrics" data-tmlyr data-state="empty"></div>
        <div class="tm-progwrap" data-tmprog>
          <div class="tm-progress"><i data-prog style="width:${Player ? Player.progress : 0}%"></i></div>
          <div class="tm-time"><span data-tcur>0:00</span><span data-tdur>0:00</span></div>
        </div>
        <div class="tm-ctrl">
          <button class="tm-btn" data-act="prev" title="${en ? 'Previous' : '上一首'}"><svg class="ic"><use href="#i-prev"/></svg></button>
          <button class="tm-btn tm-play" data-act="play" title="${en ? 'Play / Pause' : '播放 / 暂停'}"><svg class="ic"><use href="#${playing ? 'i-pause' : 'i-play'}"/></svg></button>
          <button class="tm-btn" data-act="next" title="${en ? 'Next' : '下一首'}"><svg class="ic"><use href="#i-next"/></svg></button>
          <button class="tm-btn tm-pick" data-act="pick" id="tmPickBtn" title="${en ? 'Pick a local audio file' : '选择本地音乐文件'}"><svg class="ic"><use href="#i-note"/></svg></button>
          ${srcUrl ? `<button class="tm-btn tm-open" data-openmusic title="${I18N.t('打开音源网页版')} · ${srcName}"><svg class="ic"><use href="#i-export"/></svg></button>` : ''}
        </div>
        <div class="tm-apps" data-tmapps><span class="tm-apps-hint">${I18N.t('检测本机音乐软件…')}</span></div>`;
    },
    bind(el, t) {
      /* 歌词：同名 .lrc / 上次载入过的 / 点「载入歌词」现选 */
      if (global.Lyrics) {
        const tr = global.Player && Player.currentTrack ? Player.currentTrack() : null;
        global.Lyrics.mount(el, tr);
      }

      /* 选一个本地音频文件 → 真播放 */
      const pick = () => {
        const inp = document.createElement('input');
        inp.type = 'file';
        inp.accept = 'audio/*';
        inp.style.display = 'none';
        document.body.appendChild(inp);
        inp.addEventListener('change', () => {
          const f = inp.files && inp.files[0];
          inp.remove();
          if (!f) return;
          const bridge = global.InfiniteDeskBridge;
          let p = '';
          if (bridge && typeof bridge.getPathForFile === 'function') {
            try { p = bridge.getPathForFile(f) || ''; } catch (e) { p = ''; }
          }
          if (!p) {
            toast(I18N.lang() === 'en-US' ? 'Desktop version only' : '只有桌面版能读取本地音乐路径', 'warn');
            return;
          }
          Store.state.settings.musicPath = p;
          Store.save();
          if (global.Player) { Player.load(p); Player.toggle(); }
          Tiles.refreshTile(t.id);
          toast('已载入 ' + String(p).split(/[\\/]/).pop());
        });
        inp.click();
      };

      /* 本机音乐软件：异步检测后填充 chips */
      const appsBox = el.querySelector('[data-tmapps]');
      if (appsBox) {
        localApps().then(apps => {
          if (!appsBox.isConnected) return;
          if (!apps.length) {
            appsBox.innerHTML = `<span class="tm-apps-hint">${I18N.t('没有检测到已安装的音乐软件')}</span>`;
            return;
          }
          appsBox.innerHTML = apps.slice(0, 4).map(a =>
            `<button class="tm-app" data-mapp="${esc(a.target)}" title="${esc(I18N.t('打开') + ' ' + a.name + (a.uwp ? ' · UWP' : ''))}"><svg class="ic"><use href="#i-music"/></svg>${esc(a.name)}</button>`
          ).join('');
        });
        appsBox.addEventListener('click', e => {
          const b = e.target.closest('[data-mapp]');
          if (!b) return;
          const target = b.dataset.mapp;
          const app = (Store.state.musicApps || []).find(x => x.target === target);
          if (app) launchApp(e, app);
        });
      }

      el.addEventListener('click', e => {
        const openBtn = e.target.closest('[data-openmusic]');
        if (openBtn) {
          const url = Store.sourceUrl(t.src || 'local');
          if (url) {
            const bridge = global.InfiniteDeskBridge;
            if (bridge && bridge.openExternal) bridge.openExternal(url);
            else window.open(url, '_blank');
          }
          return;
        }
        const srcBtn = e.target.closest('[data-src]');
        if (srcBtn) {
          const list = Store.state.sources;
          const i = list.findIndex(s => s.k === (t.src || 'local'));
          const nx = list[(i + 1) % list.length];
          t.src = nx.k;
          Store.save();
          Tiles.refreshTile(t.id);
          toast(`音源已切换 · ${nx.n}`);
          return;
        }
        const act = e.target.closest('[data-act]');
        if (!act) return;
        if (act.dataset.act === 'play') {
          /* 系统正在播放时，按钮真的去控制那个播放器。
             v1.0.11：以前只有拿到 GSMTC 会话才走遥控，而实测很多播放器
             （网易云）根本不发布会话 → 按钮只会「切到前台」。
             现在底层加了虚拟媒体键兜底，只要知道是系统正在播放就能真控。 */
          const tr = global.Player && Player.currentTrack ? Player.currentTrack() : null;
          if (tr && tr.sys) {
            const B = global.InfiniteDeskBridge;
            if (B && B.system && B.system.mediaCmd) {
              B.system.mediaCmd('playpause').then(r => {
                if (!r || !r.ok) toast(I18N.lang() === 'en-US' ? 'Player did not respond' : '播放器没有响应', 'warn');
                setTimeout(() => { if (global.Player) Player.pull(); }, 400);
              });
              return;
            }
            if (tr.exe && B && B.system && B.system.launchApp) {
              B.system.launchApp(tr.exe).then(r => {
                toast(r && r.ok ? ('已切到 ' + (tr.app || '播放器')) : '没能切到播放器', r && r.ok ? '' : 'warn');
              });
            } else {
              toast((I18N.lang() === 'en-US' ? 'Now playing: ' : '正在播放：') + tr.song);
            }
            return;
          }
          Player.toggle();
          Tiles.refreshTile(t.id);
        }
        if (act.dataset.act === 'next' || act.dataset.act === 'prev') {
          const tr = global.Player && Player.currentTrack ? Player.currentTrack() : null;
          const B = global.InfiniteDeskBridge;
          if (tr && tr.sys && B && B.system && B.system.mediaCmd) {
            B.system.mediaCmd(act.dataset.act).then(r => {
              if (!r || !r.ok) toast(I18N.lang() === 'en-US' ? 'Player did not respond' : '播放器没有响应', 'warn');
              setTimeout(() => { if (global.Player) Player.pull(); }, 400);
            });
          } else if (act.dataset.act === 'prev') {
            /* 本地音频只有一首：上一首 = 回到开头 */
            if (global.Player && Player.audio && Player.audio.src) Player.audio.currentTime = 0;
            else Player.next();
          } else {
            Player.next();
          }
          Tiles.refreshTile(t.id);
        }
        if (act.dataset.act === 'pick') { pick(); }
      });
    }
  };

  

  TileKit.define('music', music);
})();
