/* run-ps.js — 用 node 拉起一个 PowerShell 脚本并把 stdout/stderr 打到控制台
   用法：node tools/run-ps.js <脚本路径> [参数...] */
const { execFile } = require('child_process');
const path = require('path');

const script = process.argv[2];
const args = process.argv.slice(3);
if (!script) { console.error('usage: node tools/run-ps.js <script.ps1> [args...]'); process.exit(2); }

execFile('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', path.resolve(script), ...args],
  { encoding: 'buffer', maxBuffer: 8 * 1024 * 1024, windowsHide: true },
  (err, stdout, stderr) => {
    const dec = b => {
      if (!b) return '';
      const u = b.toString('utf8');
      if (!u.includes('\uFFFD')) return u;
      try { return new (require('util').TextDecoder)('gbk').decode(b); } catch (e) { return u; }
    };
    if (stdout && stdout.length) process.stdout.write(dec(stdout));
    if (stderr && stderr.length) process.stderr.write('[stderr] ' + dec(stderr));
    if (err) process.exit(err.code || 1);
  });
