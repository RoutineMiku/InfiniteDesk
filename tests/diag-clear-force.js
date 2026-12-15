/* diag-clear-force.js — v1.0.14 修复验证：点「全透明」必须强制重新注入
   用法：electron.exe . --ob=1 --diag=tests/diag-clear-force.js
   结果写 .workbuddy/diag-clear-force.json
   验证：把缓存 _tbClear 置 true（模拟 explorer 重启后透明失效），
         再走真实档位按钮的点击处理链路，确认 force 传到了 applyTaskbar
         且 IPC clearrun 带 force=true、explorer 最终注入了 tap.dll。 */
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

const OUT = path.join(__dirname, '..', '.workbuddy', 'diag-clear-force.json');

function probe() {
  const ps = 'C:\\Windows\\System32\\WindowsPowerShell\\v1.0\\powershell.exe';
  const script = [
    "$e = Get-Process explorer -ErrorAction SilentlyContinue | ForEach-Object { $_.Modules | Where-Object { $_.ModuleName -eq 'SlimTBTap.dll' } | ForEach-Object { 'TAP' } }",
    "Write-Output (($e -join ','))"
  ].join('; ');
  try {
    const out = execFileSync(ps, ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', script],
      { encoding: 'utf8', timeout: 15000, stdio: ['ignore', 'pipe', 'ignore'] });
    return { tap: /TAP/.test(out) };
  } catch (e) { return { error: e.message.slice(0, 150) }; }
}

module.exports = async function (win, app, quit) {
  const errs = [];
  win.webContents.on('console-message', (_e, level, message) => {
    if (level >= 2) errs.push(String(message).slice(0, 300));
  });

  const r = await win.webContents.executeJavaScript(`(async () => {
    const out = {};
    const sleep = ms => new Promise(r => setTimeout(r, ms));
    /* 模拟 explorer 重启后缓存误判：内部缓存说「已经透明」，但实际没注入 */
    Native._tbClear = true;
    /* 拦截 applyTaskbar 记录 force 参数 */
    const origApply = Native.applyTaskbar;
    window.__applyLog = [];
    Native.applyTaskbar = function (force) { window.__applyLog.push(force); return origApply.apply(this, arguments); };
    /* 走档位按钮的真实点击处理：force=true */
    Panels.applyShell('taskbar', true);
    await sleep(5200);
    out.applyForceLog = window.__applyLog.slice();
    out.taskbar = Native.shell().taskbar;
    out.cache = Native._tbClear;
    Native.applyTaskbar = origApply;
    return out;
  })()`).catch(e => ({ error: String(e && e.stack || e) }));

  const result = { renderer: r, probe: probe(), consoleErrors: errs };
  try { fs.writeFileSync(OUT, JSON.stringify(result, null, 2), 'utf8'); } catch (e) { /* ignore */ }
  console.log('DIAG-CLEAR-FORCE ' + JSON.stringify(result));
  quit();
};
