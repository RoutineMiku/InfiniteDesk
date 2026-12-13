/* ============================================================
   tests/import-test.mjs — 磁贴包清单校验的单元测试
   运行：node tests/import-test.mjs
   ============================================================ */
import fs from 'node:fs';
import vm from 'node:vm';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const src = fs.readFileSync(path.join(root, 'js/features/tileimport.js'), 'utf8');

const sandbox = {
  console,
  btoa: s => Buffer.from(s, 'binary').toString('base64'),
  TextDecoder,
  Uint8Array,
  window: {},
  UI: { $: () => null, $$: () => [], toast: () => {} },
  I18N: { lang: () => 'zh-CN' },
  Store: { state: { customTiles: [], tiles: [], settings: { mode: 'desktop' } }, save: () => {} },
  Desktop: { addTile: () => {} },
  Tiles: { mountAll: () => {} },
  Blob, File
};
sandbox.window = sandbox;
sandbox.global = sandbox;
vm.createContext(sandbox);
vm.runInContext(src, sandbox);

const { sanitize, readFile } = sandbox.CustomTiles;
let pass = 0, fail = 0;
const ok = (cond, name) => { if (cond) { pass++; } else { fail++; console.log('FAIL:', name); } };

/* 1. 正常清单 */
const good = sanitize({
  id: 'My Links!', name: '我的链接', desc: '测试', color: '#0ea5e9',
  w: 9, h: 0, icon: 'globe',
  items: [
    { label: '网页', icon: 'link', url: 'https://example.com' },
    { label: '文件夹', icon: 'folder', path: 'D:\\Work' },
    { label: '应用', icon: 'note', app: 'notepad.exe' }
  ]
});
ok(good.id === 'my-links', 'id 归一化为 slug');
ok(good.color === '#0EA5E9', '颜色转大写');
ok(good.w === 4 && good.h === 2, '尺寸夹在 1..4，非法高度回落到 2');
ok(good.icon === '#i-link', 'globe 映射到 link 图标');
ok(good.items.length === 3, '三个入口都保留');
ok(good.items[0].url === 'https://example.com', 'url 保留');

/* 2. 危险协议被丢弃 */
const mixed = sanitize({
  name: '安全测试',
  items: [
    { label: '坏链接', url: 'javascript:alert(1)' },
    { label: '本地文件', url: 'file:///C:/Windows/System32/calc.exe' },
    { label: '好链接', url: 'https://example.com' }
  ]
});
ok(mixed.items.length === 1 && mixed.items[0].url === 'https://example.com', 'javascript/file 协议被丢弃');
ok(mixed.warnings.length === 2, '丢弃项写入 warnings');

/* 3. 空条目 → 抛错 */
let threw = false;
try { sanitize({ name: '空的', items: [] }); } catch (e) { threw = e.message === 'no-items'; }
ok(threw, '没有入口时抛 no-items');

/* 4. 缺名称 → 抛错 */
threw = false;
try { sanitize({ items: [{ label: 'a', url: 'https://a.com' }] }); } catch (e) { threw = e.message === 'no-name'; }
ok(threw, '缺 name 时抛 no-name');

/* 5. HTML 注入字段被原样保留为文本（渲染层再转义） */
const xss = sanitize({
  name: '<img src=x onerror=alert(1)>',
  items: [{ label: '<b>x</b>', url: 'https://example.com' }]
});
ok(xss.name.includes('<img'), '名称按纯文本保存');
ok(xss.items[0].label === '<b>x</b>', '条目名称按纯文本保存');

/* 6. 从 JSON 文件读取 */
const file = new File([JSON.stringify({
  name: '文件导入', icon: 'folder', color: '#10B981',
  items: [{ label: '下载', path: 'C:\\Users\\Public\\Downloads' }]
})], 'demo.tile.json', { type: 'application/json' });
const fromFile = await readFile(file);
ok(fromFile.name === '文件导入' && fromFile.items.length === 1, 'readFile 读取 json');
ok(fromFile.color === '#10B981', 'readFile 保留颜色');

/* 7. 超长文本被截断 */
const long = sanitize({
  name: 'x'.repeat(100),
  items: [{ label: 'y'.repeat(100), url: 'https://example.com' }]
});
ok(long.name.length === 40 && long.items[0].label.length === 24, '文本长度受限');

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
