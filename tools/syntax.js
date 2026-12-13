/* tools/syntax.js — 解析检查：只 parse 不执行 */
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const ROOT = path.resolve(__dirname, '..');
const dirs = ['js', 'tiles', 'electron', 'tools'];
let bad = 0, n = 0;
for (const d of dirs) {
  const base = path.join(ROOT, d);
  if (!fs.existsSync(base)) continue;
  const walk = dir => {
    for (const name of fs.readdirSync(dir)) {
      const p = path.join(dir, name);
      if (fs.statSync(p).isDirectory()) { walk(p); continue; }
      if (!name.endsWith('.js')) continue;
      n++;
      try { new vm.Script(fs.readFileSync(p, 'utf8'), { filename: p }); }
      catch (e) { bad++; console.log('SYNTAX FAIL ' + path.relative(ROOT, p) + '  ' + e.message); }
    }
  };
  walk(base);
}
console.log(bad === 0 ? `ALL ${n} JS PARSE OK` : `FAILED ${bad}/${n}`);
process.exit(bad ? 1 : 0);
