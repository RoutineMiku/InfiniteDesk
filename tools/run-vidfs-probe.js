/* ============================================================
   tools/run-vidfs-probe.js -- video fullscreen probe (v1.0.21)
   ------------------------------------------------------------
   Verifies the real behaviour of the player fullscreen fix:
     1. the fullscreen target is the whole player window (#vwin),
        so the top bar (.vhead) and bottom bar (.vctl) are inside
        the fullscreen element instead of being left behind;
     2. in fullscreen the bars become floating overlays that are
        hidden until the pointer comes near the top / bottom edge;
     3. the buttons inside the bars stay hit-testable once revealed.

   Electron is a GUI subsystem on Windows and does not print to
   stdout, so the result is written to the file in SELFTEST_OUT.

   NOTE: an offscreen window never produces frames, so CSS transitions
   stay frozen at frame 0 and every opacity read would return the
   pre-transition value. The probe forces frames with capturePage()
   before reading the computed styles.

   Usage:
     $env:ELECTRON_RUN_AS_NODE=''
     $env:SELFTEST_OUT="$root\.workbuddy\vidfs.txt"
     electron.exe tools\run-vidfs-probe.js
   ============================================================ */
const fs = require('fs');
const { app, BrowserWindow } = require('electron');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const PAGE = 'file:///' + path.join(ROOT, 'index.html').replace(/\\/g, '/');
const OUT = process.env.SELFTEST_OUT || '';
const TIMEOUT = Number(process.env.SELFTEST_TIMEOUT || 45000);

function emit(text) {
  try { console.log(text); } catch (e) { /* GUI subsystem has no stdout */ }
  if (OUT) {
    try { fs.appendFileSync(OUT, text + '\n', 'utf8'); } catch (e) { /* ignore */ }
  }
}

app.disableHardwareAcceleration();

app.whenReady().then(async () => {
  const win = new BrowserWindow({ width: 1400, height: 900, show: false });
  const errors = [];
  win.webContents.on('console-message', (_e, level, message) => {
    if (level >= 2) errors.push(message);
  });

  try {
    await win.loadURL(PAGE);
  } catch (err) {
    emit('LOAD-FAIL ' + err.message);
    app.exit(2);
    return;
  }

  /* Let the app boot and the player bind its controls. */
  await new Promise(r => setTimeout(r, 2500));

  const deadline = Date.now() + TIMEOUT;
  let res = null;
  while (Date.now() < deadline) {
    try {
      /* Step 1: open the player and enter fullscreen from the page side. */
      await win.webContents.executeJavaScript(`(async () => {
        const vwin = document.getElementById('vwin');
        if (!vwin) return;
        if (window.VideoPlayer && VideoPlayer.open) VideoPlayer.open('');
        await new Promise(r => setTimeout(r, 300));
        try { if (vwin.requestFullscreen) await vwin.requestFullscreen(); } catch (e) { /* ignore */ }
      })()`);

      /* Step 2: the bars fade in/out through a CSS transition, and an
         offscreen window never produces frames, so the transition would stay
         frozen at frame 0 and every opacity read would be meaningless.
         The probe therefore disables the transition for its duration and
         reads the target values directly -- that is what proves the rule
         applies. (The auto-hide timer is re-armed before every read.) */
      await win.webContents.executeJavaScript(`(() => {
        let st = document.getElementById('vidfs-probe-style');
        if (!st) {
          st = document.createElement('style');
          st.id = 'vidfs-probe-style';
          document.head.appendChild(st);
        }
        st.textContent = '#vidwin .vhead, #vidwin .vctl { transition: none !important; }';
      })()`);
      const forceFrames = async (n) => {
        await win.webContents.executeJavaScript(`(async () => {
          for (let i = 0; i < ${n}; i++) await new Promise(r => requestAnimationFrame(() => r()));
        })()`);
      };
      await forceFrames(4);

      /* Step 3: read the state and assert. */
      res = await win.webContents.executeJavaScript(`(async () => {
        const out = [];
        const ok = (name, cond, detail) => out.push({ name, pass: !!cond, detail: detail || '' });

        const vwin = document.getElementById('vwin');
        const head = document.querySelector('#vidwin .vhead');
        const ctl = document.querySelector('#vidwin .vctl');
        ok('player-dom-present', !!vwin && !!head && !!ctl);

        const fe = document.fullscreenElement;
        ok('fullscreen-element-is-vwin', fe === vwin,
          'fullscreenElement=' + (fe ? (fe.id || fe.className) : 'null'));

        /* the bars must be inside the fullscreen element -- this was the bug:
           they used to be siblings of the fullscreen target and stayed behind
           in the normal window layout, so they could never be reached */
        ok('head-inside-fullscreen', fe ? fe.contains(head) : false);
        ok('ctl-inside-fullscreen', fe ? fe.contains(ctl) : false);

        /* in fullscreen the bars become floating overlays that stay hidden
           until the pointer comes near the top / bottom edge */
        const csHead = getComputedStyle(head);
        const csCtl = getComputedStyle(ctl);
        ok('head-is-overlay', csHead.position === 'absolute', 'position=' + csHead.position);
        ok('ctl-is-overlay', csCtl.position === 'absolute', 'position=' + csCtl.position);
        ok('head-hidden-until-hover', parseFloat(csHead.opacity) < 0.05, 'opacity=' + csHead.opacity);
        ok('ctl-hidden-until-hover', parseFloat(csCtl.opacity) < 0.05, 'opacity=' + csCtl.opacity);
        ok('head-not-clickable-when-hidden', csHead.pointerEvents === 'none', 'pointerEvents=' + csHead.pointerEvents);

        /* the hover reveal must actually work -- the player toggles
           .vfs-top / .vfs-bottom on the container.
           NOTE: only one bar can be shown at a time (the pointer is either
           near the top edge or near the bottom edge), so each bar is
           probed in its own turn. The pointer stays where it was put, so
           the bar keeps its reveal class while the frames are produced. */
        vwin.dispatchEvent(new MouseEvent('mousemove', { bubbles: true, clientY: 20, clientX: 400 }));
        await new Promise(r => setTimeout(r, 120));
        ok('hover-sets-top-class', vwin.classList.contains('vfs-top'), 'cls=' + vwin.className);
        window.__probeTop = true;

        return out;
      })()`);

      /* Step 4: re-arm the hover, then read the top bar.
         The player auto-hides the bars a couple of seconds after the
         pointer stops moving -- that is intended behaviour, so the probe
         has to re-arm the hover right before reading. */
      const hoverTop = () => win.webContents.executeJavaScript(`(() => {
        const vwin = document.getElementById('vwin');
        vwin.dispatchEvent(new MouseEvent('mousemove', { bubbles: true, clientY: 20, clientX: 400 }));
      })()`);
      const hoverBottom = () => win.webContents.executeJavaScript(`(() => {
        const vwin = document.getElementById('vwin');
        vwin.dispatchEvent(new MouseEvent('mousemove', { bubbles: true, clientY: window.innerHeight - 30, clientX: 400 }));
      })()`);

      await hoverTop();
      const shownTop = await win.webContents.executeJavaScript(`(() => {
        const vwin = document.getElementById('vwin');
        const head = document.querySelector('#vidwin .vhead');
        return { opacity: getComputedStyle(head).opacity, cls: vwin.className };
      })()`);
      if (res && res.length) {
        res.push({ name: 'head-visible-after-top-hover', pass: parseFloat(shownTop.opacity) > 0.9, detail: 'opacity=' + shownTop.opacity + ' cls=' + shownTop.cls });
      }

      /* now the bottom edge: the bottom bar must appear AND its buttons
         must be hit-testable (that is the actual user complaint) */
      await hoverBottom();
      const shownBottom = await win.webContents.executeJavaScript(`(() => {
        const vwin = document.getElementById('vwin');
        const ctl = document.querySelector('#vidwin .vctl');
        const btn = document.getElementById('vidPlay');
        let hit = null;
        if (btn) {
          const r2 = btn.getBoundingClientRect();
          const h = document.elementFromPoint(Math.round(r2.left + r2.width / 2), Math.round(r2.top + r2.height / 2));
          hit = h ? (h.id || h.tagName) : null;
        }
        return { opacity: getComputedStyle(ctl).opacity, cls: vwin.className, hit: hit };
      })()`);
      if (res && res.length) {
        res.push({ name: 'hover-sets-bottom-class', pass: shownBottom.cls.indexOf('vfs-bottom') >= 0, detail: 'cls=' + shownBottom.cls });
        res.push({ name: 'ctl-visible-after-bottom-hover', pass: parseFloat(shownBottom.opacity) > 0.9, detail: 'opacity=' + shownBottom.opacity });
        res.push({ name: 'ctl-button-reachable', pass: !!shownBottom.hit && shownBottom.hit !== 'vidEmpty' && shownBottom.hit !== 'video',
          detail: 'hit=' + shownBottom.hit });
      }

      /* Step 5: leaving fullscreen restores the normal layout */
      await win.webContents.executeJavaScript(`(async () => {
        try { if (document.exitFullscreen) await document.exitFullscreen(); } catch (e) { /* ignore */ }
      })()`);
      await forceFrames(4);
      const restored = await win.webContents.executeJavaScript(`(() => {
        const head = document.querySelector('#vidwin .vhead');
        return { pos: getComputedStyle(head).position };
      })()`);
      if (res && res.length) {
        res.push({ name: 'bars-restored-outside-fullscreen', pass: restored.pos !== 'absolute', detail: 'position=' + restored.pos });
      }
    } catch (err) {
      res = null;
      emit('PROBE-ERROR ' + (err && err.message || err));
      await new Promise(r => setTimeout(r, 500));
    }
    if (res && res.length) break;
    await new Promise(r => setTimeout(r, 600));
  }

  if (!res || !res.length) {
    emit('VIDFS TIMEOUT after ' + TIMEOUT + 'ms');
    app.exit(2);
    return;
  }

  let pass = 0, fail = 0;
  res.forEach(r => {
    if (r.pass) { pass++; emit('PASS  ' + r.name + (r.detail ? '  (' + r.detail + ')' : '')); }
    else { fail++; emit('FAIL  ' + r.name + (r.detail ? '  (' + r.detail + ')' : '')); }
  });
  emit('VIDFS-SUMMARY ' + pass + '/' + (pass + fail) + ' pass');
  if (errors.length) {
    emit('--- renderer console errors (' + errors.length + ') ---');
    errors.slice(0, 12).forEach(e => emit('  ' + e));
  }
  app.exit(fail ? 1 : 0);
}).catch(err => {
  emit('RUNNER-FAIL ' + (err && err.stack || err));
  app.exit(2);
});
