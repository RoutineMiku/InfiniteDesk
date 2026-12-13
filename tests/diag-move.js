/* tests/diag-move.js — 单独查 .tile-move / .tile-grip 为什么 rect 是 0 */
module.exports = async function (win, app, quit) {
  const fs = require('fs');
  const path = require('path');
  try {
    const r = await win.webContents.executeJavaScript(`(() => {
      const o = { tiles: [] };
      const all = Array.from(document.querySelectorAll('.tile'));
      o.total = all.length;
      all.slice(0, 6).forEach(t => {
        const tr = t.getBoundingClientRect();
        const mv = t.querySelector('.tile-move');
        const gr = t.querySelector('.tile-grip');
        const info = (el) => {
          if (!el) return null;
          const cs = getComputedStyle(el);
          const rr = el.getBoundingClientRect();
          return {
            w: Math.round(rr.width), h: Math.round(rr.height),
            display: cs.display, position: cs.position, opacity: cs.opacity,
            visibility: cs.visibility, zIndex: cs.zIndex,
            left: cs.left, bottom: cs.bottom, width: cs.width, height: cs.height,
            offsetParent: el.offsetParent ? el.offsetParent.className || el.offsetParent.tagName : null,
            parentChain: (function (p) { const a = []; let n = p; while (n && a.length < 6) { a.push((n.className || n.tagName) + ''); n = n.parentElement; } return a; })(el.parentElement),
            parentDisplay: el.parentElement ? getComputedStyle(el.parentElement).display : null,
            parentRect: el.parentElement ? (r2 => ({ w: Math.round(r2.width), h: Math.round(r2.height) }))(el.parentElement.getBoundingClientRect()) : null
          };
        };
        o.tiles.push({
          cls: t.className,
          rect: { w: Math.round(tr.width), h: Math.round(tr.height), x: Math.round(tr.left), y: Math.round(tr.top) },
          display: getComputedStyle(t).display,
          move: info(mv),
          grip: info(gr)
        });
      });
      return o;
    })()`);
    fs.writeFileSync(path.join(__dirname, '..', '.workbuddy', 'diag-move.json'), JSON.stringify(r, null, 2));
  } catch (e) {
    fs.writeFileSync(path.join(__dirname, '..', '.workbuddy', 'diag-move.json'), JSON.stringify({ err: String(e && e.stack || e) }, null, 2));
  }
  quit(0);
};
