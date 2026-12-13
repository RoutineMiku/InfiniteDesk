/* diag-lyrmap.js — 看存档里现在有没有歌词映射，以及磁贴为什么还显示歌词 */
const fs = require('fs');
const path = require('path');
module.exports = async function (win, app, quit) {
  const out = await win.webContents.executeJavaScript(`(() => {
    const s = Store.state.settings;
    const tr = Player.currentTrack ? Player.currentTrack() : null;
    const key = window.Lyrics ? Lyrics.key(tr) : '';
    return {
      map: s.lyricMap || {},
      musicPath: s.musicPath || '',
      key,
      cached: window.Lyrics ? Object.keys(Lyrics.cache) : [],
      sidecarCand: (s.musicPath || '').replace(/\\.[^.\\\\/]+$/, '') + '.lrc'
    };
  })()`, true).catch(e => ({ err: String(e) }));
  fs.writeFileSync(path.join(__dirname, '..', '.workbuddy', 'diag-lyrmap.json'), JSON.stringify(out, null, 2));
  console.log('DIAG-LYRMAP ' + JSON.stringify(out));
  quit();
};
