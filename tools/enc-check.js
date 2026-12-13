/* tools/enc-check.js — 验证 native 脚本 stdout 的编码链路（主进程真实解法）
   用法：electron.exe --experimental-default-type=commonjs tools\enc-check.js */
const { execFile } = require('child_process');
const path = require('path');
const ROOT = path.resolve(__dirname, '..');

execFile('powershell.exe', [
  '-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass',
  '-File', path.join(ROOT, 'native', 'system.ps1'), '-Action', 'nowplaying'
], { encoding: 'buffer', maxBuffer: 2 * 1024 * 1024 }, (err, so) => {
  const b = Buffer.isBuffer(so) ? so : Buffer.from(so || '');
  const s = b.toString('utf8');
  const hasFffd = s.indexOf('\uFFFD') !== -1;
  const lines = [
    'UTF8 decode : ' + s.trim(),
    'has U+FFFD : ' + hasFffd
  ];
  if (hasFffd) {
    try { lines.push('GBK  decode : ' + new TextDecoder('gbk').decode(b).trim()); }
    catch (e) { lines.push('GBK decode failed: ' + e.message); }
  }
  const out = path.join(ROOT, '.workbuddy', 'enc-check.txt');
  require('fs').writeFileSync(out, lines.join('\n'), 'utf8');
});
