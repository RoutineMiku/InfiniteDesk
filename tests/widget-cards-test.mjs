/* Verify: every ${var} in Cards.cs templates has a matching key in the data assembly.
   The C# builds template strings with sb.Append("...${x").Append(i).Append("}..."),
   so we reconstruct the effective variable names from that chain. */
'use strict';
import fs from 'fs';

const CARDS_CS = 'C:/Users/15656/Desktop/infinitedesk/native/widget-provider/Cards.cs';
const cardsSrc = fs.readFileSync(CARDS_CS, 'utf8');

/* 取某个方法体（从方法签名到下一个 "private static string" 之前），并去掉注释行 */
function methodBody(name) {
  /* 模板方法签名都带 bool en 参数 */
  const m = new RegExp('private static string ' + name + '\\([^)]*\\)');
  const idx = cardsSrc.search(m);
  if (idx < 0) throw new Error('method not found: ' + name);
  const rest = cardsSrc.slice(idx);
  const next = rest.indexOf('private static string', 10);
  let body = next > 0 ? rest.slice(0, next) : rest;
  /* 注释里的 ${xxx} 只是说明文字，不是真的绑定变量 */
  body = body.split(/\r?\n/)
    .filter(l => !/^\s*(\/\/|\/\*|\*)/.test(l))
    .join('\n');
  return body;
}

/* 模板侧：找出所有 ${...} 变量
   形式 A：sb.Append("...${city}...")               → 直接取字面量里的 ${name}
   形式 B：sb.Append("...${h").Append(i).Append("}...") → ${h + i}（i 由 for 循环给出） */
function templateVars(body) {
  const out = new Set();

  /* 形式 A：字面量里完整的 ${name} */
  const reA = /\\?\$\{([A-Za-z0-9_$]+)\}/g;
  let m;
  while ((m = reA.exec(body)) !== null) {
    /* 排除形式 B 的残留（后面紧跟 .Append(i)） */
    const after = body.slice(m.index + m[0].length, m.index + m[0].length + 40);
    if (/^\"?\s*\)?\s*\.Append\(i\)/.test(after)) continue;
    out.add(m[1]);
  }

  /* 形式 B："${prefix" + .Append(<var>) + .Append("suffix}" */
  const reB = /\\?\$\{([A-Za-z]+)"?\s*\)?\s*\.Append\(([A-Za-z0-9_]+)\)\s*\.Append\("([^"\\]*)\\?"/g;
  while ((m = reB.exec(body)) !== null) {
    const pre = m[1];
    const loopVar = m[2];
    const suf = m[3].replace(/\\?"$/, '');
    if (pre === 'h' && loopVar === 'i') { for (let i = 0; i < 4; i++) out.add('h' + i); }
    else if (pre === 'd' && loopVar === 'idx') { for (let i = 0; i < 42; i++) out.add('d' + i); }
    else if (pre === 'n' && loopVar === 'i') { for (let i = 0; i < 5; i++) out.add('n' + i); }
    else if (pre === 'q' && loopVar === 'i') {
      const tail = suf.replace(/\\?"$/, '').replace(/\}$/, '');
      for (let i = 0; i < 6; i++) out.add('q' + i + tail);
    }
  }
  /* $host.* 是 Adaptive Cards 宿主内置绑定（如 $host.widgetSize），不是我们的数据字段 */
  for (const v of [...out]) {
    if (v.startsWith('$')) out.delete(v);
  }
  return out;
}

/* 数据侧：Data() 方法里各 case 写入的 key */
function dataKeysOf(caseName) {
  const dataIdx = cardsSrc.indexOf('public static string Data(');
  if (dataIdx < 0) throw new Error('Data() not found');
  const marker = 'case "' + caseName + '":';
  const idx = cardsSrc.indexOf(marker, dataIdx);
  if (idx < 0) throw new Error('case not found: ' + caseName);
  const rest = cardsSrc.slice(idx + marker.length);
  /* 花括号配平找块尾 */
  let depth = 0, started = false, end = -1;
  for (let k = 0; k < rest.length; k++) {
    const c = rest[k];
    if (c === '{') { depth++; started = true; }
    else if (c === '}') { depth--; if (started && depth === 0) { end = k; break; } }
  }
  if (end < 0) { console.error('no block end for ' + caseName); process.exit(1); }
  const body = rest.slice(0, end);

  const out = new Set();
  const re = /d\["([^"]+)"\]/g;
  let m;
  while ((m = re.exec(body)) !== null) out.add(m[1]);
  if (/d\["h" \+ i\]/.test(body)) for (let i = 0; i < 4; i++) out.add('h' + i);
  if (/d\["d" \+ i\]/.test(body)) for (let i = 0; i < 42; i++) out.add('d' + i);
  if (/d\["n" \+ i\]/.test(body)) for (let i = 0; i < 5; i++) out.add('n' + i);
  if (/d\["q" \+ i \+ "N"\]/.test(body)) for (let i = 0; i < 6; i++) { out.add('q' + i + 'N'); out.add('q' + i + 'S'); }
  return out;
}

const PAIRS = [
  ['clock', 'ClockTemplate'],
  ['sys', 'SysTemplate'],
  ['calendar', 'CalendarTemplate'],
  ['note', 'NoteTemplate'],
  ['notes', 'NotesTemplate'],
  ['music', 'MusicTemplate'],
  ['quick', 'QuickTemplate']
];

let bad = 0;
for (const [key, method] of PAIRS) {
  const tvars = templateVars(methodBody(method));
  const dkeys = dataKeysOf(key);
  const missing = [...tvars].filter(v => !dkeys.has(v));
  const extra = [...dkeys].filter(k => !tvars.has(k));
  const ok = missing.length === 0 && extra.length === 0;
  if (!ok) bad++;
  console.log((ok ? 'PASS · ' : 'FAIL · ') + key
    + '  模板变量=' + tvars.size + ' 数据字段=' + dkeys.size
    + (missing.length ? ' 缺数据=' + missing.join(',') : '')
    + (extra.length ? ' 多数据=' + extra.slice(0, 8).join(',') + (extra.length > 8 ? '…' : '') : ''));
}
console.log(`${PAIRS.length - bad}/${PAIRS.length} 通过`);
process.exit(bad ? 1 : 0);
