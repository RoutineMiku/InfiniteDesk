/* 探测：把 fm-tools 的完整 HTML 打出来 */
module.exports = async function (win, app, quit) {
  const r = await win.webContents.executeJavaScript(`(() => {
    const out = {};
    try {
      const bar = document.querySelector('#fmwin .fm-tools');
      out.kidsBefore = bar.children.length;
      out.kidsBeforeClasses = Array.prototype.map.call(bar.children, c => c.tagName + '.' + (c.getAttribute('class') || '')).join(' , ');
      window.WinCtl.inject();
      out.kidsAfter = bar.children.length;
      out.kidsAfterClasses = Array.prototype.map.call(bar.children, c => c.tagName + '.' + (c.getAttribute('class') || '')).join(' , ');
      out.html = bar.innerHTML.replace(/\\s+/g, ' ');
      out.docMatches = document.querySelectorAll('.win-ctl').length;
      out.docMatchesR = document.querySelectorAll('.win-ctrl').length;
      out.barMatches = bar.querySelectorAll('.win-ctl').length;
    } catch (e) {
      out.err = String(e && e.stack || e);
    }
    return out;
  })()`);
  console.log('PROBE ' + JSON.stringify(r));
  quit();
};
