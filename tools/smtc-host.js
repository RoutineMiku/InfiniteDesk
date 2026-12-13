/* smtc-host.js — 用 Electron 播一段音频并注册 mediaSession，验证 Windows SMTC 会话 */
const { app, BrowserWindow } = require('electron');
const path = require('path');
const fs = require('fs');

app.commandLine.appendSwitch('enable-features', 'MediaSessionService');

const html = `<!doctype html><meta charset="utf-8"><body style="background:#111">
<audio id="a" src="tone.wav" loop></audio>
<script>
  const a = document.getElementById('a');
  if ('mediaSession' in navigator) {
    navigator.mediaSession.metadata = new MediaMetadata({
      title: 'S M T C 探针', artist: 'InfiniteDesk', album: 'Probe'
    });
    navigator.mediaSession.setActionHandler('pause', () => a.pause());
    navigator.mediaSession.setActionHandler('play', () => a.play());
  }
  a.play().catch(e => document.title = 'ERR ' + e.message);
</script>`;

const file = path.join(__dirname, '..', '.workbuddy', 'smtc.html');
fs.writeFileSync(file, html);

app.whenReady().then(() => {
  const w = new BrowserWindow({ width: 420, height: 200, show: false });
  w.loadFile(file);
  setTimeout(() => { app.quit(); }, 25000);
});
