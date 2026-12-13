/* diag-v109.js — 1.0.9 三项改动的运行时取证
   1) 顶部融合：主窗口是否无边框、菜单栏里有没有窗口按钮
   2) 音乐磁贴：律动条数量 / 播放态、歌词三行与高亮、上一首·下一首按钮
   3) 设置简化：分类数量、每个分类挂了哪些分区、高级折叠块数量 */
const fs = require('fs');
const path = require('path');
module.exports = async function (win, app, quit) {
  const out = {};
  try {
    out.frame = await win.webContents.executeJavaScript(`(() => {
      const bar = document.querySelector('.menubar');
      const btns = [...document.querySelectorAll('#winBtns [data-wb]')].map(b => b.dataset.wb);
      const r = bar ? bar.getBoundingClientRect() : null;
      return { barH: r ? Math.round(r.height) : 0, btns, drag: bar ? getComputedStyle(bar).webkitAppRegion : '' };
    })()`, true);

    out.tabs = await win.webContents.executeJavaScript(`(() => {
      const tabs = [...document.querySelectorAll('.set-nav .set-tab')].map(t => ({ sec: t.dataset.sec, also: t.dataset.also || '', label: t.textContent.trim() }));
      const secs = [...document.querySelectorAll('.set-body .sec')].map(s => s.dataset.sec);
      const adv = document.querySelectorAll('.set-body details.adv').length;
      return { count: tabs.length, tabs, secs: secs.length, adv };
    })()`, true);

    /* 造一份临时歌词，挂到当前曲目上，看磁贴有没有铺出三行并高亮 */
    const lrc = ['[00:00.00]第一行 测试歌词', '[00:04.00]第二行 测试歌词', '[00:08.00]第三行 测试歌词',
      '[00:12.00]第四行 测试歌词', '[00:16.00]第五行 测试歌词'].join('\r\n');
    const lrcPath = path.join(app.getPath('temp'), 'id-v109-test.lrc');
    fs.writeFileSync(lrcPath, lrc, 'utf8');
    out.lrcPath = lrcPath;

    out.music = await win.webContents.executeJavaScript(`(async () => {
      const P = Player;
      const tr = P.currentTrack ? P.currentTrack() : null;
      const key = window.Lyrics ? Lyrics.key(tr) : '';
      if (key) {
        const s = Store.state.settings;
        s.lyricMap = s.lyricMap || {};
        s.lyricMap[key] = ${JSON.stringify(lrcPath)};
        Store.save();
      }
      if (window.Lyrics) { Lyrics.cache = Object.create(null); }
      Tiles.refreshTile('music');
      await new Promise(r => setTimeout(r, 900));
      const el = document.querySelector('.tile[data-id="music"]');
      const box = el ? el.querySelector('[data-tmlyr]') : null;
      const lines = box ? [...box.querySelectorAll('[data-lyr]')].map(p => ({ t: p.textContent, cur: p.classList.contains('cur') })) : [];
      const acts = el ? [...el.querySelectorAll('[data-act]')].map(b => b.dataset.act) : [];
      const bars = el ? el.querySelectorAll('.tm-bars i').length : 0;
      const barsOn = el ? !!el.querySelector('.tm-bars.on') : false;
      const pos = P.pos ? Math.round(P.pos()) : -1;
      return { key, track: tr && tr.song, state: box && box.dataset.state, lines, acts, bars, barsOn, pos };
    })()`, true);

    out.lyricParse = await win.webContents.executeJavaScript(`(() => {
      const ls = window.Lyrics ? Lyrics.parse('[00:01.50]a\\n[00:03.00][00:05.00]b') : [];
      return ls.map(x => x.t + ':' + x.text);
    })()`, true);
  } catch (e) {
    out.fatal = String(e && e.stack || e);
  }
  fs.writeFileSync(path.join(__dirname, '..', '.workbuddy', 'diag-v109.json'), JSON.stringify(out, null, 2));
  console.log('DIAG-V109 ' + JSON.stringify(out));
  quit();
};
