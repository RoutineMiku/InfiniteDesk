/* ============================================================
   video 磁贴 —— 本地视频播放器的桌面磁贴
   ------------------------------------------------------------
   显示当前视频名 / 播放状态 / 进度 / 时间；点画面或按钮打开
   视频播放器窗口。播放控制在播放器窗口里完成（跨窗口时
   桌面层只负责打开窗格，避免 <video> 出现在透明桌面层里）。
   ============================================================ */
(function (global) {
  'use strict';

  const esc = s => String(s == null ? '' : s)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;');

  const fmt = s => {
    if (!isFinite(s) || s < 0) s = 0;
    const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), x = Math.floor(s % 60);
    return h ? `${h}:${String(m).padStart(2, '0')}:${String(x).padStart(2, '0')}`
      : `${m}:${String(x).padStart(2, '0')}`;
  };

  const en = () => global.I18N && I18N.lang() === 'en-US';

  function info() {
    const VP = global.VideoPlayer;
    if (VP && typeof VP.info === 'function') {
      try { return VP.info(); } catch (e) { /* 回退空状态 */ }
    }
    return { has: false, name: '', playing: false, time: 0, duration: 0, count: 0, index: -1, loop: 'all' };
  }

  const video = {
    label: '视频播放', icon: '#i-video', w: 2, h: 2,

    render(t) {
      const inf = info();
      const title = inf.has ? inf.name : (en() ? 'No video yet' : '还没有选择视频');
      const sub = inf.has
        ? (en() ? 'Click the screen to open the player' : '点击画面打开播放器')
        : (en() ? 'Open player · drop a local video' : '打开播放器 · 拖入本地视频');
      const badge = inf.has ? (inf.playing ? (en() ? 'Playing' : '播放中') : (en() ? 'Paused' : '已暂停'))
        : (en() ? 'Local' : '本地播放');
      const pct = inf.duration > 0 ? Math.max(0, Math.min(100, (inf.time / inf.duration) * 100)) : 0;
      const icon = inf.playing ? '#i-pause' : '#i-play';
      const multi = inf.count > 1;
      const count = multi ? `${(inf.index >= 0 ? inf.index : 0) + 1} / ${inf.count}` : '';
      return `
        <div class="tv">
          <div class="tv-screen${inf.playing ? ' playing' : ''}${inf.has ? '' : ' empty'}" data-vact="open" title="${esc(en() ? 'Open video player' : '打开视频播放器')}">
            <span class="tv-glow"></span>
            <svg class="tv-art"><use href="#i-video"/></svg>
            <span class="tv-top">
              <span class="tv-badge${inf.playing ? ' live' : ''}" data-vid-badge>${badge}</span>
              ${multi ? `<span class="tv-count">${count}</span>` : ''}
            </span>
            <button class="tv-big" data-vact="play" title="${esc(en() ? 'Play / Pause' : '播放 / 暂停')}" aria-label="play">
              <svg class="ic"><use data-vid-playicon href="${icon}"/></svg>
            </button>
            <span class="tv-meta">
              <b class="tv-name" title="${esc(title)}">${esc(title)}</b>
              <small class="tv-sub">${esc(sub)}</small>
            </span>
          </div>
          <div class="tv-prog"><i data-vid-prog style="width:${pct.toFixed(2)}%"></i></div>
          <div class="tv-foot">
            <div class="tv-time"><span data-vid-cur>${fmt(inf.time)}</span><i>/</i><span data-vid-dur>${fmt(inf.duration)}</span></div>
            <div class="tv-ctrl">
              <button class="tv-btn" data-vact="prev" title="${esc(en() ? 'Previous' : '上一个')}"><svg class="ic"><use href="#i-prev"/></svg></button>
              <button class="tv-btn tv-play" data-vact="play" title="${esc(en() ? 'Play / Pause' : '播放 / 暂停')}"><svg class="ic"><use data-vid-playicon href="${icon}"/></svg></button>
              <button class="tv-btn" data-vact="next" title="${esc(en() ? 'Next' : '下一个')}"><svg class="ic"><use href="#i-next"/></svg></button>
              <button class="tv-btn tv-open" data-vact="open" title="${esc(en() ? 'Open player' : '打开播放器')}"><svg class="ic"><use href="#i-folder-open"/></svg></button>
            </div>
          </div>
        </div>`;
    },

    bind(el, t) {
      const openPlayer = () => {
        const VP = global.VideoPlayer;
        if (VP && typeof VP.open === 'function') VP.open('');
      };
      el.addEventListener('click', e => {
        const b = e.target.closest('[data-vact]');
        if (!b) return;
        e.preventDefault();
        e.stopPropagation();
        const act = b.dataset.vact;
        const VP = global.VideoPlayer;
        if (!VP) return;
        const modal = document.querySelector('#vidwin');
        const panelOpen = !!(modal && modal.classList.contains('open'));
        const isSurf = document.body.classList.contains('surface-mode') ||
          !!(global.Surface && Surface.active);
        /* 桌面层 / 窗格 / 弹窗未打开时：播放器窗口还没起来，统一先把窗口叫出来 */
        if (act === 'open' || isSurf || !panelOpen) { openPlayer(); return; }
        const inf = info();
        if (act === 'play') {
          if (!inf.has) { openPlayer(); return; }
          VP.togglePlay();
        } else if (act === 'prev') {
          if (inf.has) VP.prev(); else openPlayer();
        } else if (act === 'next') {
          if (inf.has) VP.next(false); else openPlayer();
        }
      });
    }
  };

  TileKit.define('video', video);
})(window);
