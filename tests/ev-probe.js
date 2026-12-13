/* tests/ev-probe.js — 探路：看主窗口里磁贴到底长什么样、能不能截到 */
const fs = require('fs');
const path = require('path');

module.exports = async function (win, app, quit) {
  const OUT = path.join(__dirname, '..', '.workbuddy', 'shots', 'v107');
  fs.mkdirSync(OUT, { recursive: true });
  const report = {};

  const r = await win.webContents.executeJavaScript(`(async () => {
    const sleep = ms => new Promise(r => setTimeout(r, ms));
    const out = {};
    out.bodyClass = document.body.className;
    out.htmlClass = document.documentElement.className;
    out.onboard = (() => { const o = document.querySelector('#onboard'); return o ? { hidden: o.hasAttribute('hidden'), display: getComputedStyle(o).display } : null; })();
    out.winCtl = (() => { const c = document.querySelector('.win-ctrl'); return c ? getComputedStyle(c).display : 'none-el'; })();
    out.tilesRoot = ['#tiles', '#wsTiles', '#wswin', '#tilepop'].map(s => {
      const e = document.querySelector(s);
      if (!e) return s + ': MISSING';
      const b = e.getBoundingClientRect();
      const cs = getComputedStyle(e);
      return s + ': ' + JSON.stringify({ w: Math.round(b.width), h: Math.round(b.height), x: Math.round(b.left), y: Math.round(b.top), display: cs.display, vis: cs.visibility, cls: e.className });
    });
    out.tileList = Array.from(document.querySelectorAll('.tile')).slice(0, 40).map(el => {
      const b = el.getBoundingClientRect();
      return {
        type: el.dataset.type, id: el.dataset.id,
        x: Math.round(b.left), y: Math.round(b.top), w: Math.round(b.width), h: Math.round(b.height),
        vis: getComputedStyle(el).visibility, disp: getComputedStyle(el).display
      };
    });
    out.winSize = { w: window.innerWidth, h: window.innerHeight, dpr: window.devicePixelRatio };
    out.scroll = (() => {
      const r = [];
      document.querySelectorAll('#tiles, #wsViewport, .panel, .panel-body, .ws-viewport').forEach(e => {
        r.push({ sel: e.id || e.className, sh: e.scrollHeight, ch: e.clientHeight, st: e.scrollTop });
      });
      return r;
    })();
    return out;
  })()`, true);
  report.dom = r;

  try {
    const img = await win.webContents.capturePage();
    fs.writeFileSync(path.join(OUT, '00-panel.png'), img.toPNG());
    report.shot = img.getSize();
  } catch (e) {
    report.shotErr = String(e && e.message || e);
  }

  fs.writeFileSync(path.join(OUT, 'probe.json'), JSON.stringify(report, null, 1), 'utf8');
  quit();
};
