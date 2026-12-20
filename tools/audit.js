/* ============================================================
   tools/audit.js — 静态审计：找出 HTML 与 JS 之间的接线缺口
   用法：ELECTRON_RUN_AS_NODE=1 electron.exe tools\audit.js
   ============================================================ */
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');

function walk(dir, out = []) {
  for (const name of fs.readdirSync(dir)) {
    /* .workbuddy 是开发笔记 / 截图 / 临时产物的目录，
       里面可能有打包出来的旧版本代码，扫进来会报一堆假问题。
       vendor 是 Electron 运行时，.shots 是自检抽取的临时文件，同样不是本项目源码。 */
    if (name === 'node_modules' || name === 'dist' || name === '.git' || name === '.workbuddy'
      || name === 'vendor' || name === '.shots') continue;
    const p = path.join(dir, name);
    const st = fs.statSync(p);
    if (st.isDirectory()) walk(p, out);
    else out.push(p);
  }
  return out;
}

const all = walk(ROOT);
const jsFiles = all.filter(f => /\.(js|mjs)$/.test(f) && !f.includes(path.join('node_modules')));
const htmlFiles = all.filter(f => /\.html$/.test(f) && !f.includes(path.join('node_modules')));

const read = f => fs.readFileSync(f, 'utf8');
const rel = f => path.relative(ROOT, f).replace(/\\/g, '/');

// ---------- 1. HTML 里的 id ----------
const htmlIds = new Set();
const htmlSrc = htmlFiles.map(f => read(f)).join('\n');
for (const m of htmlSrc.matchAll(/\bid\s*=\s*["']([^"']+)["']/g)) htmlIds.add(m[1]);

// JS 动态创建的 id 也算数
const jsSrc = jsFiles.map(f => ({ f, s: read(f) }));
for (const { s } of jsSrc)
  for (const m of s.matchAll(/\bid\s*=\s*["']([^"']+)["']/g)) htmlIds.add(m[1]);

// ---------- 2. JS 里引用但 HTML 没有的 id ----------
const missingIds = new Map(); // id -> [files]
for (const { f, s } of jsSrc) {
  for (const m of s.matchAll(/(?:querySelector(?:All)?\s*\(\s*|\$\$\s*\(\s*|\$\s*\(\s*)['"`]#([A-Za-z0-9_-]+)/g)) {
    const id = m[1];
    if (htmlIds.has(id)) continue;
    if (!missingIds.has(id)) missingIds.set(id, new Set());
    missingIds.get(id).add(rel(f));
  }
}

// ---------- 3. HTML 里的 data-* 交互属性 ----------
const htmlDataAttrs = new Map(); // attr -> Set(values or '')
const attrDefs = [
  'data-set', 'data-shell', 'data-shell-toggle', 'data-shell-range', 'data-shell-plan',
  'data-fx', 'data-enter', 'data-preset', 'data-skin', 'data-sec', 'data-variant'
];
for (const m of htmlSrc.matchAll(/\b(data-[a-z-]+)\s*=\s*"([^"]*)"/g)) {
  const a = m[1];
  if (!attrDefs.includes(a)) continue;
  if (!htmlDataAttrs.has(a)) htmlDataAttrs.set(a, new Set());
  htmlDataAttrs.get(a).add(m[2]);
}

// JS 里哪些属性被真正处理（作为选择器或 dataset 读取）
const handled = new Map(attrDefs.map(a => [a, new Set()]));
for (const { s } of jsSrc) {
  for (const a of attrDefs) {
    // 选择器形式 [data-set="x"] / [data-set]
    for (const m of s.matchAll(new RegExp(`\\[${a}(?:=["']([^"']*)["'])?\\]`, 'g'))) {
      handled.get(a).add(m[1] === undefined ? '*' : m[1]);
    }
    // dataset 形式 el.dataset.xxx / getAttribute('data-x')
    const camel = a.replace(/^data-/, '').replace(/-([a-z])/g, (_, c) => c.toUpperCase());
    if (s.includes('dataset.' + camel) || s.includes(`getAttribute('${a}')`) || s.includes(`getAttribute("${a}")`))
      handled.get(a).add('*');
  }
}

// ---------- 4. 未被处理的数据属性 ----------
const unhandled = [];
for (const [a, vals] of htmlDataAttrs) {
  const h = handled.get(a);
  for (const v of vals) {
    const ok = h.has('*') || h.has(v) ||
      Array.from(h).some(x => x !== '*' && !x && v !== '');
    if (!ok) unhandled.push(`${a}="${v}"`);
  }
}

// ---------- 5. 死代码：定义了但从没被调用 ----------
const allText = jsSrc.map(x => x.s).join('\n');
const deadFns = [];
for (const { f, s } of jsSrc) {
  if (f.includes(path.join('tools', 'audit.js'))) continue;
  for (const m of s.matchAll(/(?:^|\n)\s*(?:async\s+)?function\s+([A-Za-z_$][\w$]*)\s*\(/g)) {
    const name = m[1];
    if (['boot', 'main'].includes(name)) continue;
    /* 用词边界计数：函数可能只出现在导出表里（`Object.assign(global, { foo })`），
       只匹配 `name(` 会把这种误判成死代码。 */
    const uses = (allText.match(new RegExp(`\\b${name}\\b`, 'g')) || []).length;
    if (uses <= 1) deadFns.push(`${rel(f)} :: ${name}()`);
  }
}

// ---------- 6. TODO / FIXME / 待办 ----------
const todos = [];
for (const { f, s } of jsSrc) {
  const lines = s.split('\n');
  lines.forEach((line, i) => {
    if (/(TODO|FIXME|XXX|HACK|待办|未完成|暂时)/.test(line))
      todos.push(`${rel(f)}:${i + 1}  ${line.trim().slice(0, 110)}`);
  });
}

/* ---------- 7. 对象字面量里的重名成员 ----------
   同一个对象字面量里把同一个方法/属性写了两遍，后写的会**静默覆盖**先写的。
   症状是「刚修好的功能又失灵了」，而且没有任何报错，极难发现 ——
   v1.0.5 就踩过一次：panels.js 里 paintWall() 写了两遍，
   新版（负责点亮视频开关、显示视频元素）被旧版整个覆盖掉。

   只认两种写法，避免把函数调用误判成成员：
     1) 简写方法   name(...) {
     2) 属性       name: 值
   判定：按花括号深度定位成员所属作用域，同深度同名、且中间没有掉出该深度
   （说明仍在同一个对象字面量里）→ 判为重复定义。 */
function stripNoise(src) {
  return src
    .replace(/\/\*[\s\S]*?\*\//g, m => ' '.repeat(m.length))     // 块注释
    .replace(/\/\/[^\n]*/g, m => ' '.repeat(m.length))            // 行注释
    .replace(/'(?:\\.|[^'\\])*'/g, m => ' '.repeat(m.length))      // 单引号串
    .replace(/"(?:\\.|[^"\\])*"/g, m => ' '.repeat(m.length))      // 双引号串
    .replace(/`(?:\\.|[^`\\])*`/g, m => ' '.repeat(m.length));     // 模板串
}
const KEYWORDS = /^(if|for|while|switch|catch|return|function|class|else|do|case|default|try|finally|new|typeof|delete|void|await|const|let|var)$/;
const dupMembers = [];
for (const { f, s } of jsSrc) {
  const lines = stripNoise(s).split('\n');
  let depth = 0;
  const depthAt = [];
  const seen = new Map(); // name -> { line, depth }
  for (let i = 0; i < lines.length; i++) {
    depthAt[i] = depth;
    const line = lines[i];
    let name = null;
    /* 简写方法：name(...) {   —— 单行方法体（{ return 1; }）也算 */
    const mm = line.match(/^\s*([A-Za-z_$][\w$]*)\s*\([^)]*\)\s*\{/);
    if (mm && !KEYWORDS.test(mm[1])) name = mm[1];
    /* 属性：name: 值（冒号后必须有内容，且不是标签语句） */
    if (!name) {
      const mp = line.match(/^\s*([A-Za-z_$][\w$]*)\s*:\s*\S/);
      if (mp && !KEYWORDS.test(mp[1])) name = mp[1];
    }
    if (name) {
      const prev = seen.get(name);
      if (prev && prev.depth === depth) {
        /* 中间只要掉出过这个深度，就说明不是同一个对象字面量 */
        let sameScope = true;
        for (let k = prev.line; k < i; k++) if (depthAt[k] < depth) { sameScope = false; break; }
        if (sameScope) dupMembers.push(`${rel(f)}:${prev.line + 1} 与 ${i + 1}  ${name} 同名成员，后者覆盖前者`);
      }
      seen.set(name, { line: i, depth });
    }
    for (const ch of line) {
      if (ch === '{' || ch === '(' || ch === '[') depth++;
      else if (ch === '}' || ch === ')' || ch === ']') depth--;
    }
  }
}

/* ---------- 8. 原生 prompt / confirm ----------
   Electron 渲染进程里 window.prompt 会直接抛
   "prompt() is not supported."，window.confirm 会同步阻塞整个渲染进程 ——
   两种都等于把按钮做坏（v1.0.6 之前 bigfolder 的「添加应用」就是这么坏的）。
   项目自己的 UI.prompt / UI.confirm 才是能用的，所以只认裸调用。 */
const nativeDialogs = [];
for (const { f, s } of jsSrc) {
  if (f.includes(path.join('tools', 'audit.js'))) continue;
  /* asar-verify.js 自己就带 stripComments 的合成样本（注释 / 字符串里故意写坏词），
     它不是渲染进程代码，不参与同一条扫描规则 */
  if (f.includes(path.join('tools', 'asar-verify.js'))) continue;
  const srcLines = s.split('\n');
  const cleanLines = stripNoise(s).split('\n');
  cleanLines.forEach((line, i) => {
    /* 定义不算调用：function prompt(...) / prompt(...) { 这类是自己实现的对话框 */
    if (/^\s*(async\s+)?function\b/.test(line)) return;
    if (/^\s*(prompt|confirm)\s*\(/.test(line)) return;
    if (/(^|[^.\w])(prompt|confirm)\s*\(/.test(line) || /\bwindow\.(prompt|confirm)\s*\(/.test(line)) {
      nativeDialogs.push(`${rel(f)}:${i + 1}  ${srcLines[i].trim().slice(0, 110)}`);
    }
  });
}

/* ---------- 9. 用了 global 但没声明 ----------
   浏览器 / Electron 渲染进程里**没有**全局的 `global`（那是 Node 的）。
   磁贴里写 `global.Folder`、`global.InfiniteDeskBridge` 却没在文件里
   `const global = window`（或 IIFE 传参）的话，一执行就抛 ReferenceError。

   症状极隐蔽：HTML 正常渲染、磁贴画得出来，但**所有事件处理函数一碰就死** ——
   v1.0.7 的「文件夹展板加号点了没反应 / 右键没反应 / 条目打不开」就是这一行害的
   （bigfolder/tile.js 是全项目唯一一个漏声明的磁贴）。 */
const undeclaredGlobal = [];
/** 返回 true = 这个文件里用了 global 却没有声明（会抛 ReferenceError） */
function hasUndeclaredGlobal(clean) {
  if (!/(?<![.\w$])global\s*[.[(]/.test(clean)) return false;
  if (/(?:const|let|var)\s+global\s*=/.test(clean)) return false;          /* const global = window */
  if (/\(\s*function\s*\(\s*global\b/.test(clean)) return false;             /* IIFE 传参 */
  return true;
}
for (const { f, s } of jsSrc) {
  if (f.includes(path.join('tools', 'audit.js'))) continue;
  const clean = stripNoise(s);
  if (!hasUndeclaredGlobal(clean)) continue;
  const lines = s.split('\n');
  const cleanLines = clean.split('\n');
  let hit = -1;
  for (let i = 0; i < cleanLines.length; i++) {
    if (/(?<![.\w$])global\s*[.[(]/.test(cleanLines[i])) { hit = i; break; }
  }
  undeclaredGlobal.push(`${rel(f)}:${hit + 1}  用了 global. 但没有声明（${lines[hit] ? lines[hit].trim().slice(0, 90) : ''}）`);
}

/* 检测器自证：合成样本必须能抓到真阳性，且不能误报已声明的写法。 */
(function selfTestGlobal() {
  const bad = [
    "(function(){ 'use strict'; el.addEventListener('click',()=>{ global.Folder.x(); }); })();",
    "(function(){ 'use strict'; const g = global.InfiniteDeskBridge; })();"
  ];
  const good = [
    "(function(){ 'use strict'; const global = window; global.Folder.x(); })();",
    "(function(global){ 'use strict'; global.Folder.x(); })(window);",
    "(function(){ 'use strict'; const g = window.global; g.x(); })();",
    "(function(){ 'use strict'; const el = obj.global; })();"
  ];
  const errs = [];
  bad.forEach((src, i) => { if (!hasUndeclaredGlobal(stripNoise(src))) errs.push(`真阳性样本 ${i + 1} 没抓到`); });
  good.forEach((src, i) => { if (hasUndeclaredGlobal(stripNoise(src))) errs.push(`样本 ${i + 1} 误报`); });
  if (errs.length) {
    console.log('FAIL · global 未声明检测器自证: ' + errs.join(' / '));
    process.exitCode = 2;
  } else {
    console.log('PASS · global 未声明检测器自证（2 个真阳性 + 4 个不误报样本）');
  }
})();

// ---------- 输出 ----------
const sec = t => console.log('\n=== ' + t + ' ===');
sec('JS 引用了但 HTML 里不存在的 id  (' + missingIds.size + ')');
for (const [id, files] of [...missingIds].sort((a, b) => a[0].localeCompare(b[0])))
  console.log(`  #${id}  <- ${[...files].join(', ')}`);

sec('HTML 里有但 JS 没处理的数据属性  (' + unhandled.length + ')');
unhandled.forEach(u => console.log('  ' + u));

sec('从未被调用的函数  (' + deadFns.length + ')');
deadFns.forEach(d => console.log('  ' + d));

sec('对象字面量里的重名成员（后者静默覆盖前者）  (' + dupMembers.length + ')');
dupMembers.forEach(d => console.log('  ' + d));

sec('TODO / 待办  (' + todos.length + ')');
todos.forEach(t => console.log('  ' + t));

sec('原生 prompt / confirm（Electron 里会坏）  (' + nativeDialogs.length + ')');
nativeDialogs.forEach(d => console.log('  ' + d));

sec('用了 global 但没声明（渲染进程里会抛 ReferenceError）  (' + undeclaredGlobal.length + ')');
undeclaredGlobal.forEach(d => console.log('  ' + d));

if (dupMembers.length || nativeDialogs.length || undeclaredGlobal.length) process.exitCode = 1;
