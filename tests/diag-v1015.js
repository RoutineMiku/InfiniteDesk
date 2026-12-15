/* diag-v1015.js — v1.0.15 运行时验收：方案卡片 / 音乐律动 / 小组件顶栏
   结果写 .workbuddy/diag-v1015.json；截图写 .workbuddy/v1015-*.png */
const fs = require('fs');
const path = require('path');
const W = path.join(__dirname, '..', '.workbuddy');
module.exports = async function (win, app, quit) {
  const errs = [];
  win.webContents.on('console-message', (_e, level, msg) => { if (level >= 2) errs.push(String(msg).slice(0, 300)); });
  await new Promise(r => setTimeout(r, 1200));
  const r = await win.webContents.executeJavaScript(`(async () => {
    const out = {};
    /* 1) 方案页：4 个内置方案 + 仿macOS */
    Panels.openSettings('schemes');
    await new Promise(r => setTimeout(r, 300));
    out.schemes = [...document.querySelectorAll('#schemeList .scheme-card')].map(c => ({
      name: c.querySelector('.scheme-info b')?.textContent.trim(),
      meta: c.querySelector('.scheme-info small')?.textContent.trim(),
      thumb: c.querySelector('.scheme-thumb')?.className
    }));
    out.hasMac = out.schemes.some(s => /macOS/i.test(s.name || ''));
    /* 没有经典模式按钮 */
    out.inappButtons = document.querySelectorAll('[data-mode="inapp"]').length;
    return out;
  })()`).catch(e => ({ error: String(e && e.stack || e) }));

  const shot1 = path.join(W, 'v1015-schemes.png');
  try { fs.writeFileSync(shot1, (await win.webContents.capturePage()).toPNG()); } catch (e) {}

  /* 2) 验证方案应用会调系统接口（拦截 bridge 记录调用）*/
  const sysCalls = await win.webContents.executeJavaScript(`(async () => {
    const B = window.InfiniteDeskBridge;
    const calls = [];
    const wrap = (obj, key) => { if (obj && typeof obj[key] === 'function') { const o = obj[key]; obj[key] = function(){ calls.push(key); return o.apply(this, arguments); }; } };
    ['applyWinTheme','applyWinAccent','enableTransparency','applyTaskbar','applyLayout','applyStartMenuAll','applyContextMenu','applyDesktopIcons'].forEach(k => wrap(Native, k));
    const sc = Store.state.schemes.find(x => x.id === 'sch-macos');
    Native.shell = Native.shell; // noop
    Store.applyScheme('sch-macos');
    await Panels.applySystemScheme(sc);
    return calls;
  })()`).catch(e => ({ error: String(e && e.stack || e) }));

  const result = { renderer: r, systemCalls: sysCalls, consoleErrors: errs };
  fs.writeFileSync(path.join(W, 'diag-v1015.json'), JSON.stringify(result, null, 2), 'utf8');
  console.log('DIAG-V1015 ' + JSON.stringify(result));
  quit();
};
