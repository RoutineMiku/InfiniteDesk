/* ============================================================
   tools/uxtest.js — 交互审计：模拟真实点击，找出“点了没反应 / 点了反而搞坏别的”
   用法：node_modules\electron\dist\electron.exe tools\uxtest.js
   ============================================================ */
const { app, BrowserWindow } = require('electron');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const PAGE = 'file:///' + path.join(ROOT, 'index.html').replace(/\\/g, '/') + '?seed=1&static=1&ob=1';

app.disableHardwareAcceleration();

app.whenReady().then(async () => {
  const win = new BrowserWindow({ width: 1600, height: 1000, show: false });
  const errors = [];
  win.webContents.on('console-message', (_e, level, message) => {
    if (level >= 2) errors.push(message);
  });
  await win.loadURL(PAGE);
  await new Promise(r => setTimeout(r, 2500));

  const probe = await win.webContents.executeJavaScript(`(() => {
    const out = [];
    const $$ = s => Array.from(document.querySelectorAll(s));
    const snap = () => JSON.parse(JSON.stringify(window.Store.state.settings));

    /* ---- A. [data-fx] 选择器污染 ---- */
    out.push({ id: 'A', title: '[data-fx] 命中元素',
      value: $$('[data-fx]').map(e => e.tagName.toLowerCase() + (e.className ? '.' + String(e.className).split(' ')[0] : '')) });

    /* ---- B. 点击任意 button[data-v]，观察全局动效属性是否被改坏 ---- */
    const before = { fx: document.documentElement.dataset.fx, level: window.Store.state.settings.fxLevel };
    const btn = document.querySelector('[data-shell="align"] button[data-v="left"]') || document.querySelector('button[data-v]');
    const bBefore = snap();
    btn.click();
    const after = { fx: document.documentElement.dataset.fx, level: window.Store.state.settings.fxLevel };
    const aAfter = snap();
    const junk = Object.keys(aAfter).filter(k => !(k in bBefore));
    out.push({ id: 'B', title: '点击设置分段按钮后的副作用',
      value: { clicked: btn.textContent.trim(), fxBefore: before.fx, fxAfter: after.fx,
               levelBefore: before.level, levelAfter: after.level, newSettingKeys: junk } });

    /* ---- C. 每个 switch[data-toggle] 是否真的改到对应 setting ---- */
    const toggles = [];
    $$('[data-toggle]').forEach(sw => {
      const key = sw.dataset.toggle;
      const b = snap();
      sw.click();
      const a = snap();
      const changed = JSON.stringify(b) !== JSON.stringify(a);
      toggles.push({ key, changed, value: a[key] });
    });
    out.push({ id: 'C', title: 'switch[data-toggle] 点击效果', value: toggles });

    /* ---- D. 每个 seg 分组按钮是否落到对应 setting 键 ---- */
    const segs = [];
    $$('[data-shell],[data-sm],[data-set],[data-sys],[data-fx]').forEach(g => {
      const attr = ['data-shell','data-sm','data-set','data-sys','data-fx'].find(a => g.hasAttribute(a));
      const key = g.getAttribute(attr);
      const b = snap();
      const btn = g.querySelector('button[data-v]');
      if (!btn) return;
      btn.click();
      const a = snap();
      const diff = Object.keys(a).filter(k => JSON.stringify(a[k]) !== JSON.stringify(b[k]));
      segs.push({ attr, key, diff, expected: key });
    });
    out.push({ id: 'D', title: 'seg 分组点击后实际变动的 setting 键', value: segs });

    /* ---- E. 死元素引用 ---- */
    /* v1.0.11 — #console 与 #dock 已在 v1.0.3 删除（改成设置式主界面），
       这里还查它们会让静态审计一直报「JS 引用了但 HTML 里不存在的 id」。
       换成现在真实存在的节点。 */
    out.push({ id: 'E', title: 'DOM 关键节点存在性', value: {
      desktop: !!document.querySelector('#desktop'),
      tiles: !!document.querySelector('#tiles'),
      settings: !!document.querySelector('#settings'),
      setTitle: !!document.querySelector('#setTitle'),
      gallery: !!document.querySelector('#tileGallery'),
      searchOverlay: !!document.querySelector('#searchOverlay'),
      searchInput: !!document.querySelector('#searchInput')
    }});

    return out;
  })()`);

  console.log(JSON.stringify(probe, null, 2));
  if (errors.length) {
    console.log('\n--- renderer console errors (' + errors.length + ') ---');
    errors.forEach(e => console.log('  ' + e));
  }
  app.exit(0);
}).catch(err => { console.log('FAIL ' + (err && err.stack || err)); app.exit(2); });
