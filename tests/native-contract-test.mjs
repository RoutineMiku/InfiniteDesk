/* ============================================================
   tests/native-contract-test.mjs — 系统桥「接线契约」静态测试
   ------------------------------------------------------------
   背景：设置项在界面上能点、能亮，但实际没写进系统 —— 这类问题
   自检页测不出来（它只测 DOM 结构）。这里直接检查三层契约：
     前端 native.js  →  主进程 main.js 白名单  →  PowerShell $ALLOWED
   任何一层漏掉某个键，这组测试就红。
   运行：electron.exe --experimental-default-type=module tests/native-contract-test.mjs
        或 ELECTRON_RUN_AS_NODE=1 electron.exe tests/native-contract-test.mjs
   ============================================================ */
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '..');
const read = p => fs.readFileSync(path.join(ROOT, p), 'utf8');

const results = [];
/* 约定：返回 true = 通过；返回 false = 失败；返回字符串 = 失败并附带原因 */
function t(name, fn) {
  try {
    const r = fn();
    const ok = r === true;
    results.push({ name, ok, msg: ok ? '' : (r === false ? 'assert failed' : String(r)) });
  } catch (e) {
    results.push({ name, ok: false, msg: e.message });
  }
}

const nativeJs = read('js/core/native.js');
const mainJs = read('electron/main.js');
const shellPs1 = read('native/shell.ps1');
const startmenuPs1 = read('native/startmenu.ps1');
const desktopPs1 = read('native/desktop.ps1');
const panelsJs = read('js/core/panels.js');
const storeJs = read('js/core/store.js');
const indexHtml = read('index.html');
const lyricsJs = read('js/features/lyrics.js');
const syslinkTileJs = read('tiles/syslink/tile.js');
const folderTileJs = read('tiles/folder/tile.js');

/* ---------- 1. 主进程白名单 ---------- */
const shellKeysBlock = (mainJs.match(/const SHELL_KEYS\s*=\s*\[([\s\S]*?)\]/) || ['', ''])[1];
const MAIN_KEYS = [...shellKeysBlock.matchAll(/'([A-Za-z_]+)'/g)].map(m => m[1]);

/* ---------- 2. PowerShell 白名单 ---------- */
const allowedBlock = (shellPs1.match(/\$ALLOWED\s*=\s*@\(([\s\S]*?)\)/) || ['', ''])[1];
const PS_KEYS = [...allowedBlock.matchAll(/'([A-Za-z_]+)'/g)].map(m => m[1]);

/* ---------- 3. 前端 LAYOUT_KEYS ---------- */
const layoutBlock = (nativeJs.match(/const LAYOUT_KEYS\s*=\s*\[([\s\S]*?)\];/) || ['', ''])[1];
const LAYOUT = [...layoutBlock.matchAll(/\['(\w+)',\s*'([A-Za-z_]+)'\]/g)].map(m => ({ key: m[1], reg: m[2] }));

t('bridge: LAYOUT_KEYS 非空', () => LAYOUT.length > 0 ? true : 'empty');
t('bridge: LAYOUT_KEYS 每个注册表键都在主进程白名单里', () => {
  const bad = LAYOUT.filter(x => !MAIN_KEYS.includes(x.reg)).map(x => x.key + '→' + x.reg);
  return bad.length ? '未放行: ' + bad.join(', ') : true;
});
t('bridge: LAYOUT_KEYS 每个注册表键都在 PowerShell $ALLOWED 里', () => {
  const bad = LAYOUT.filter(x => !PS_KEYS.includes(x.reg)).map(x => x.key + '→' + x.reg);
  return bad.length ? '未放行: ' + bad.join(', ') : true;
});
t('bridge: 主进程白名单与 PowerShell 白名单一致', () => {
  const onlyMain = MAIN_KEYS.filter(k => !PS_KEYS.includes(k));
  const onlyPs = PS_KEYS.filter(k => !MAIN_KEYS.includes(k));
  return onlyMain.length || onlyPs.length
    ? `main独有:${onlyMain.join(',')} ps独有:${onlyPs.join(',')}` : true;
});
t('bridge: 窗口合并 TaskbarGlomLevel 已放行（Win11 22H2+）', () =>
  MAIN_KEYS.includes('TaskbarGlomLevel') && PS_KEYS.includes('TaskbarGlomLevel'));
t('bridge: 窗口合并同时写 Win10 旧键 TaskbarMn', () =>
  /TaskbarMn=\$\{2 - VALUE\.merge/.test(nativeJs) ? true : 'native.js 里没有写 TaskbarMn 兼容值');
t('bridge: batch 校验不是整批一票否决', () => {
  const block = (mainJs.match(/if \(action === 'batch'\) \{([\s\S]*?)\n  \}/) || ['', ''])[1];
  if (!block) return 'batch 分支没找到';
  return /\.every\(/.test(block) ? '仍然用 every()：一个键不认识就整批被拒' : true;
});

/* ---------- 4. 开始菜单内容键不许和任务栏布局撞键 ---------- */
t('bridge: 任务栏布局与开始菜单内容不共用注册表键', () => {
  const smBlock = (nativeJs.match(/applySmContent\(\)\s*\{([\s\S]*?)\n    \},/) || ['', ''])[1];
  const smKeys = [...(smBlock || '').matchAll(/'(Start_[A-Za-z_]+)'/g)].map(m => m[1]);
  const overlap = smKeys.filter(k => LAYOUT.some(x => x.reg === k));
  return overlap.length ? '撞键: ' + overlap.join(', ') : true;
});

/* ---------- 5. 还原系统默认必须先停常驻 watch ---------- */
t('reset: 还原系统默认会先停掉常驻 watch', () => {
  const block = (nativeJs.match(/async resetSystem\(\)\s*\{([\s\S]*?)\n    \},/) || ['', ''])[1];
  return /stopTaskbarWatch\(\)/.test(block) ? true : 'resetSystem 里没有 stopTaskbarWatch()：材质会在几秒后自己长回来';
});

/* ---------- 6. 强调色 alpha ---------- */
t('accent: 写 AccentColor 时补上 alpha 位（0xFF）', () => {
  const line = (shellPs1.match(/\$abgr\s*=([^\r\n]+)/) || ['', ''])[1];
  return /0xFF/.test(line) ? true : 'abgr 没有 alpha：$abgr = ' + line.trim();
});

/* ---------- 7. 开始菜单圆角映射 ---------- */
t('startmenu: 圆角映射语义正确（small=小 / large=标准）', () => {
  const line = (startmenuPs1.match(/\$cornerMap\s*=\s*@\{([^}]+)\}/) || ['', ''])[1];
  const m = Object.fromEntries([...line.matchAll(/'(\w+)'\s*=\s*(\d+)/g)].map(x => [x[1], x[2]]));
  if (!m.small || !m.large) return 'cornerMap 解析失败';
  if (Number(m.small) !== 3) return 'small 应为 3(ROUNDSMALL)，实际 ' + m.small;
  if (Number(m.large) !== 2) return 'large 应为 2(ROUND)，实际 ' + m.large;
  return true;
});

/* ---------- 8. 桌面磁贴层 watch 健壮性 ---------- */
t('desktop: watch 循环有 try/catch（单次异常不退出）', () => {
  const block = (desktopPs1.match(/'watch'\s*\{([\s\S]*?)\n  \}/) || ['', ''])[1];
  return /try\s*\{/.test(block) ? true : 'watch 循环没有 try/catch：一次 cmdlet 抛错脚本就退出且不会重启';
});
t('desktop: unpin 不会把窗口显示出来（避免闪全屏窗口）', () => {
  const block = (desktopPs1.match(/function Invoke-Unpin[\s\S]*?\n\}/) || ['', ''])[0];
  if (/ShowWindow\(\$h,\s*5\)/.test(block)) return '还在用 SW_SHOW';
  return /ShowWindow\(\$h,\s*0\)/.test(block) ? true : 'unpin 既不是 SW_SHOW 也不是 SW_HIDE';
});

/* ---------- 9. 磁贴层开关的期望态（竞态自愈） ---------- */
t('surface: 磁贴层有期望态字段，拆完会回头看', () => {
  if (!/let surfDesired\s*=/.test(mainJs)) return 'main.js 没有 surfDesired';
  const block = (mainJs.match(/ipcMain\.handle\('surface:auto'([\s\S]*?)\n\}\);/) || ['', ''])[0];
  return /surfDesired/.test(block) ? true : 'surface:auto 里没用 surfDesired';
});
t('surface: 没有桌面磁贴时不保留磁贴层模式（关得掉进程）', () => {
  const block = (mainJs.match(/ipcMain\.handle\('surface:auto'([\s\S]*?)\n\}\);/) || ['', ''])[0];
  return /surfCfg\.on\s*=\s*false/.test(block) ? true : 'surfCfg.on 不会被置 false：点关闭只会藏窗口、进程常驻托盘';
});

/* ---------- 10. 桌面磁贴定位 ---------- */
t('desktop: 拖拽结束会把新位置写回 px/py', () => {
  const djs = read('js/core/desktop.js');
  return /t\.px\s*=\s*nx/.test(djs) ? true : '拖拽没有写回 px/py：磁贴一拖到桌面就再也拖不动';
});
t('desktop: 整理磁贴会同步 px/py', () => {
  const djs = read('js/core/desktop.js');
  return /t\.px\s*=\s*gx\(t\.col\)/.test(djs) ? true : 'tidy() 没有同步 px/py';
});

/* ---------- 11. 设置里的系统项不能只改应用内状态 ---------- */
t('shell: Windows 任务栏材质只有一个入口（shell 分区）', () => {
  /* v1.0.5：Windows 任务栏本体的材质 / 强度只在「任务栏与开始菜单」分区设置。
     「图标与右键」分区以前还有一套 Dock 材质 / 透明度，写的是同一个 shell 键，
     两边互相覆盖。现在那一段整个删掉了。 */
  const hasShellEntry = /data-shell="taskbar"/.test(indexHtml);
  const dockSec = (indexHtml.match(/<div class="sec" data-sec="dock"[\s\S]*?<\/div>\s*<\/div>/) || [''])[0];
  const stillHasDock = /data-set="dockStyle"/.test(dockSec) || /data-dock-alpha/.test(dockSec);
  if (!hasShellEntry) return 'shell 分区里没有任务栏材质入口';
  if (stillHasDock) return '图标与右键分区还留着 Dock 材质 / 透明度：和 shell 分区共用同一批键，会互相覆盖';
  return /Native\.applyTaskbar\([^)]*\)/.test(panelsJs) ? true : 'shell 分区的任务栏材质没有下发到系统';
});
t('shell: 桌面图标大小会检查写入结果', () => {
  const block = (panelsJs.match(/if \(k === 'iconSize'\) \{([\s\S]*?)\n        \}/) || ['', ''])[0];
  return /\.then\(/.test(block) && /r && r\.ok/.test(block)
    ? true : 'iconSize 不看返回值：写入失败也提示成功';
});
t('shell: 任务栏图标大小默认值在映射表里', () => {
  const def = (storeJs.match(/iconSize:\s*'(\w+)',\s*\/\/[^\r\n]*任务栏/) || [])[1];
  const mapBlock = (nativeJs.match(/iconSize:\s*\{([^}]+)\}/) || ['', ''])[1];
  const keys = [...mapBlock.matchAll(/(\w+)\s*:/g)].map(m => m[1]);
  if (!def) return 'store.js 里没找到 shell.iconSize 默认值';
  return keys.includes(def) ? true : `默认值 '${def}' 不在映射表 {${mapBlock.trim()}}`;
});

/* ---------- 12. v1.0.4：Electron 桥与新开关的接线 ---------- */
const preloadJs = read('electron/preload.js');
const taskbarPs1 = read('native/taskbar.ps1');
const filemgrJs = read('js/features/filemgr.js');
const dialogJs = read('js/core/dialog.js');

t('bridge: preload 用 webUtils 取本地文件真实路径', () => {
  if (!/webUtils/.test(preloadJs)) return 'preload 里没有 webUtils';
  if (!/getPathForFile/.test(preloadJs)) return 'preload 没有暴露 getPathForFile';
  return true;
});
t('bridge: 渲染进程不再依赖 File.path（Electron 32+ 已移除）', () => {
  const bad = [];
  /* 只认「从 input.files 里取出来的 File 对象」这一种用法，
     应用自己的文件条目对象也有 .path，那不是一回事 */
  const re = /\.files\s*\[\s*\d+\s*\]\s*\.\s*path\b|\bfile\s*\.\s*path\b/;
  for (const f of ['js/core/panels.js', 'js/features/filemgr.js', 'js/core/desktop.js', 'js/features/library.js']) {
    const src = read(f);
    if (re.test(src)) bad.push(f);
  }
  return bad.length ? '还在读 File.path: ' + bad.join(', ') : true;
});
t('dialog: 应用内对话框模块存在并导出 prompt / confirm', () => {
  if (!dialogJs) return 'js/core/dialog.js 不存在';
  if (!/prompt\s*\(opts/.test(dialogJs) || !/confirm\s*\(opts/.test(dialogJs)) return 'dialog.js 没有导出 prompt / confirm';
  return true;
});
t('dialog: 源码里没有裸的 prompt( / confirm( 调用', () => {
  const files = ['js/core/panels.js', 'js/features/filemgr.js', 'js/features/launcher.js', 'js/core/native.js'];
  const bad = [];
  for (const f of files) {
    const src = read(f);
    const stripped = src.replace(/UI\.(prompt|confirm)\s*\(/g, '').replace(/Dialog\.(prompt|confirm)\s*\(/g, '');
    if (/(^|[^.\w])(prompt|confirm)\s*\(/.test(stripped)) bad.push(f);
  }
  return bad.length ? '还有裸调用: ' + bad.join(', ') : true;
});
t('shell: 透明效果可以开关（transparency / transparencyoff 两头都有）', () => {
  if (!/transparencyoff/.test(shellPs1)) return 'shell.ps1 没有 transparencyoff 动作';
  if (!/transparencyoff/.test(mainJs)) return 'main.js 没有路由 transparencyoff';
  if (!/setTransparency/.test(nativeJs)) return 'native.js 没有 setTransparency()';
  return true;
});
t('shell: 桌面图标 / 任务栏按钮的键三层对账', () => {
  const block = (nativeJs.match(/const DESKTOP_KEYS\s*=\s*\{([\s\S]*?)\};/) || ['', ''])[1];
  if (!block) return 'native.js 里没有 DESKTOP_KEYS';
  const regs = [...block.matchAll(/(\w+)\s*:\s*'(\w+)'/g)].map(m => m[2]);
  if (!regs.length) return 'DESKTOP_KEYS 解析失败';
  const bad = regs.filter(r => !MAIN_KEYS.includes(r) || !PS_KEYS.includes(r));
  return bad.length ? '未放行: ' + bad.join(', ') : true;
});
t('taskbar: 会写 ColorizationColor 与 EnableTransparency（Win11 前置条件）', () => {
  if (!/ColorizationColor/.test(taskbarPs1)) return 'taskbar.ps1 没写 ColorizationColor';
  if (!/EnableTransparency/.test(taskbarPs1)) return 'taskbar.ps1 没写 EnableTransparency';
  return true;
});
t('taskbar: 材质强度只喂给合成参数，不再写系统强调色（24H2 上实测无效）', () => {
  /* v1.0.12：ColorizationColor / DWM\ColorizationColor 对 24H2 任务栏无效，
     写了只会改掉用户的系统配色 —— 所以脚本不再写它们，
     材质强度只用于 Win10 / 早期 Win11 的 ACCENT_POLICY 兼容路径。 */
  if (/Write-Reg \$PER 'ColorizationColor'/.test(taskbarPs1.replace(/function Restore-Original[\s\S]*?\n\}/, ''))) {
    return 'taskbar.ps1 还在写 Personalize\\ColorizationColor';
  }
  if (!/\$color\s*=\s*\(\$gradAlpha\s*-shl\s*24\)/.test(taskbarPs1)) {
    return '合成参数没有按材质强度算 alpha';
  }
  return true;
});
t('startmenu: 用坐标取点找窗口（Win11 26300 枚举不到）', () => {
  if (!/WindowFromPoint/.test(startmenuPs1)) return 'startmenu.ps1 没有 WindowFromPoint 取点';
  if (!/ProbeAt/.test(startmenuPs1)) return 'startmenu.ps1 没有 ProbeAt 兜底探测';
  return true;
});
t('startmenu: winkey 走 SendInput（keybd_event 打不开菜单）', () => {
  if (!/SendInput/.test(startmenuPs1)) return 'startmenu.ps1 没有用 SendInput';
  if (!/KEYEVENTF_EXTENDEDKEY|0x0001/.test(startmenuPs1)) return 'SendInput 没带扩展键标志';
  return true;
});
t('startmenu: watcher 在菜单打开时持续补写，不只写一次', () => {
  const block = (startmenuPs1.match(/'watch'\s*\{([\s\S]*?)\n  \}/) || ['', ''])[1];
  if (!block) return 'watch 分支没找到';
  return /if \(\$open\)[\s\S]{0,200}Apply-To/.test(block)
    ? true : 'watch 只在打开瞬间写一次：菜单已经画完了，看不到效果';
});
t('fm: 网络位置能存进设置并渲染到侧栏', () => {
  if (!/data-netadd/.test(filemgrJs)) return 'filemgr.js 没有 data-netadd 入口';
  if (!/fmNet/.test(filemgrJs)) return 'filemgr.js 没有把网络位置存进设置';
  return true;
});
t('fm: 新建文件夹 / 网络路径走应用内对话框', () => {
  if (!/UI\.prompt\(\{ title: I18N\.t\('新建文件夹'\)/.test(filemgrJs)) {
    return '新建文件夹没有走 UI.prompt';
  }
  if (!/UI\.prompt\(\{\s*\n\s*title: I18N\.t\('网络共享路径'\)/.test(filemgrJs)) {
    return '网络共享路径没有走 UI.prompt';
  }
  return true;
});

/* ---------- 13. v1.0.6：新桥接与原生修正的接线契约 ---------- */
const systemPs1 = read('native/system.ps1');
const handlesPs1 = read('native/handles.ps1');
const filetilesJs = read('js/features/filetiles.js');
const weatherJs = read('js/features/weather.js');
const quickTileJs = read('tiles/quick/tile.js');
const sysTileJs = read('tiles/sys/tile.js');
const archiveTileJs = read('tiles/archive/tile.js');
const tilemenuJs = read('js/features/tilemenu.js');
const appJs = read('js/core/app.js');

/* 去掉注释再判断：源码注释里常出现「以前是 xxx」的历史说明，
   不去掉会把「已经修好的旧写法」当成残留。 */
const stripComments = s => s
  .replace(/\/\*[\s\S]*?\*\//g, ' ')
  .replace(/^\s*#.*$/gm, ' ')
  .replace(/(^|[^:])\/\/[^\n]*/g, '$1 ');

t('bridge: system.disks 桥与主进程 IPC 对得上', () => {
  if (!/disks:\s*\(\)\s*=>\s*ipcRenderer\.invoke\('system:disks'\)/.test(preloadJs)) {
    return 'preload 没有暴露 system.disks：此电脑磁贴永远「没有检测到磁盘」';
  }
  if (!/ipcMain\.handle\('system:disks'/.test(mainJs)) return '主进程没有 system:disks';
  return true;
});
t('bridge: system.resolve / stats / openSettings 三层接线齐全', () => {
  const need = [
    { k: 'resolve', ipc: 'system:resolve' },
    { k: 'stats', ipc: 'system:stats' },
    { k: 'openSettings', ipc: 'system:opensettings' }
  ];
  const bad = [];
  for (const n of need) {
    const re = new RegExp(n.k + ':\\s*(?:\\([^)]*\\)|[A-Za-z_$][\\w$]*)\\s*=>\\s*ipcRenderer\\.invoke\\(\'' + n.ipc + '\'');
    if (!re.test(preloadJs)) bad.push('preload 缺 system.' + n.k);
    if (!new RegExp('ipcMain\\.handle\\(\'' + n.ipc + '\'').test(mainJs)) bad.push('main 缺 ' + n.ipc);
  }
  if (!/'resolve'/.test(systemPs1)) bad.push('system.ps1 缺 resolve 动作');
  return bad.length ? bad.join('；') : true;
});
t('bridge: 占用检测三件套 preload ↔ main ↔ handles.ps1', () => {
  const bad = [];
  for (const k of ['scanhandles', 'listhandles', 'killhandles']) {
    if (!new RegExp('ipcMain\\.handle\\(\'fs:' + k + '\'').test(mainJs)) bad.push('main 缺 fs:' + k);
  }
  for (const k of ['scanHandles', 'listHandles', 'killHandles']) {
    if (!new RegExp(k + ':\\s*').test(preloadJs)) bad.push('preload 缺 ' + k);
  }
  if (!/RestartManager|rstrtmgr/i.test(handlesPs1)) bad.push('handles.ps1 没有用 Restart Manager');
  return bad.length ? bad.join('；') : true;
});
t('bridge: win:settitle 在 preload 与 main 都有（独立窗格标题要能改）', () => {
  if (!/setTitle/.test(preloadJs)) return 'preload 没有 winCtl.setTitle';
  if (!/ipcMain\.handle\('win:settitle'/.test(mainJs)) return '主进程没有 win:settitle';
  return true;
});
t('taskbar: opaque 档写 EnableTransparency=0（真不透明，不是 alpha=255）', () => {
  /* taskbar.ps1 里有多处提到 opaque（$flags 赋值、Sync-Registry 分支……），
     要的是「opaque 分支里写了 EnableTransparency 0」这一处。 */
  const hits = [...taskbarPs1.matchAll(/if \(\$EFF -eq 'opaque'\)/g)];
  if (!hits.length) return 'taskbar.ps1 里找不到 opaque 分支';
  const ok = hits.some(h => {
    const seg = taskbarPs1.slice(h.index, h.index + 400);
    return /EnableTransparency'\s+0/.test(seg);
  });
  return ok ? true : 'opaque 分支没有写 EnableTransparency=0：不透明档跟半透明看起来一样';
});
t('taskbar: clear 档用 flags=2（ACCENT_FLAG_DRAW_BACKGROUND）', () => {
  const line = (taskbarPs1.match(/\$flags\s*=\s*if\s*\(\$EFF -eq 'opaque'\)\s*\{\s*\d+\s*\}\s*else\s*\{\s*(\d+)\s*\}/) || ['', ''])[1];
  if (!line) return 'taskbar.ps1 里找不到 $flags 赋值';
  return Number(line) === 2 ? true : 'clear 档的 flags 是 ' + line + '：ACCENT_POLICY 打不穿任务栏（实测 flags=0 像素不变）';
});
t('taskbar: opaque 不再被当成 reset 传（否则不透明档失效）', () => {
  const block = (taskbarPs1.match(/function Invoke-Apply[^{]*\{([\s\S]*?)\n\}/) || ['', ''])[1];
  if (!block) return 'Invoke-Apply 没找到';
  const code = stripComments(block);
  return /opaque/.test(code) ? 'Invoke-Apply 里又出现 opaque：这一档会被当 reset 处理' : true;
});
t('startmenu: 「跟随系统」= 真的什么都不做（noop）', () => {
  if (!/\$noop\s*=/.test(startmenuPs1)) return 'startmenu.ps1 没有 noop 分支';
  if (!/if \(\$noop\)\s*\{ return/.test(startmenuPs1)) return 'noop 分支没有提前返回';
  return true;
});
t('startmenu: 圆角=default / 边框=auto 时不写 DWM 属性（保住系统圆角与描边）', () => {
  if (!/if \(-not \$Reset -and \$Corner -ne 'default'\)/.test(startmenuPs1)) {
    return 'Corner=default 时仍然写 DWMWA(33)：每 140ms 把开始菜单圆角压成直角';
  }
  if (!/if \(\$applyBorder\)/.test(startmenuPs1)) return '边框仍然无条件写 DWMWA(34)';
  return true;
});
t('startmenu: 「全透明」档走亚克力模糊（透出底层应用），不是纯色渐变', () => {
  const m = startmenuPs1.match(/'clear'\s*\{\s*return\s+(\d+)/);
  if (!m) return 'Get-AccentState 里没有 clear 分支';
  if (Number(m[1]) !== 4) return 'clear 映射到 ' + m[1] + '：只画纯色填充，看不到下层应用界面';
  if (!/Style -eq 'clear'\)\s*\{[\s\S]{0,240}?0\.05/.test(startmenuPs1)) return 'clear 档没有按预览公式压低不透明度';
  return true;
});
t('desktop: 有 AtDeskLevel 判据（不再只靠 Z 序猜桌面层级）', () => {
  const code = stripComments(desktopPs1);
  if (!/AtDeskLevel\s*\(IntPtr/.test(code)) return 'desktop.ps1 没有 AtDeskLevel：磁贴可能压在桌面图标上面';
  if (!/\[IDDesk\]::AtDeskLevel\(/.test(code)) return 'desktop.ps1 没有调用 AtDeskLevel';
  return true;
});
t('archive: 格式清单只有一份（filetiles 定义，磁贴与设置都用它）', () => {
  if (!/const ARCHIVE_FORMATS\s*=/.test(filetilesJs)) return 'filetiles.js 没有 ARCHIVE_FORMATS';
  if (!/Archive\.formats\(\)/.test(archiveTileJs)) return 'archive 磁贴没有用 Archive.formats()';
  if (!/Archive\.formats\(\)/.test(tilemenuJs)) return '磁贴设置菜单没有用 Archive.formats()';
  if (/\['zip',\s*'7z',\s*'rar'\]/.test(archiveTileJs)) return '磁贴里还写死着 zip/7z/rar';
  return true;
});
t('weather: 走真实接口（不是写死字面量），CSP 放行了对应域名', () => {
  for (const host of ['api.open-meteo.com', 'ipapi.co', 'api.bigdatacloud.net']) {
    if (!weatherJs.includes(host)) return 'weather.js 没有用到 ' + host;
    if (!indexHtml.includes(host)) return 'index.html 的 CSP 没有放行 ' + host;
  }
  if (/24\s*°|always sunny/.test(weatherJs)) return 'weather.js 里还有写死的天气字面量';
  return true;
});
t('weather: IP 定位必须有多家备选（ipapi.co 实测 403），且 CSP 放行了备选域名', () => {
  for (const host of ['ipwho.is', 'ipapi.co', 'ipinfo.io', 'ip-api.com']) {
    if (!weatherJs.includes(host)) return 'weather.js 没有用到 ' + host;
    if (!indexHtml.includes(host)) return 'index.html 的 CSP 没有放行 ' + host;
  }
  if (!/for \(const p of API\.ip\)/.test(weatherJs)) return 'weather.js 没有依次尝试多家 IP 定位';
  if (!/haveCoords/.test(weatherJs)) return 'weather.js 没有「沿用上次坐标」的兜底';
  return true;
});
t('weather: 预报请求必须带 daily（否则三日预报永远是 --/--）', () => {
  if (!/daily=temperature_2m_max/.test(weatherJs)) return 'weather.js 的预报请求没有要 daily 数据，d.daily 恒为 undefined';
  if (!/code:\s*\(dd\.weather_code \|\| \[\]\)\[i\]/.test(weatherJs)) return 'weather.js 没有把 daily 的天气码取出来';
  return true;
});
t('quick: 快捷开关写的是真实系统设置，不再是本地假布尔', () => {
  if (!/Native\.applyWinTheme/.test(quickTileJs)) return 'quick 磁贴没有写系统明暗';
  if (!/Native\.applyTaskbar/.test(quickTileJs)) return 'quick 磁贴没有写任务栏材质';
  if (/state\.quick\b/.test(quickTileJs)) return 'quick 磁贴还在读已废弃的 state.quick';
  return true;
});
t('sys: 系统监控走 system.stats，不再用 Math.random 造数', () => {
  if (!/system\.stats/.test(sysTileJs)) return 'sys 磁贴没有读 system.stats';
  if (/Math\.random\(\)/.test(stripComments(sysTileJs))) return 'sys 磁贴里还有 Math.random 造出来的假数据';
  return true;
});
t('music: 播放器用真 audio 元素（进度 / 时长来自音频本身）', () => {
  if (!/document\.createElement\('audio'\)/.test(appJs)) return 'app.js 没有创建 audio 元素';
  if (/夜航（示例曲目）/.test(stripComments(appJs))) return '还在写死示例曲名';
  return true;
});
t('forceclose: 扫占用传绝对路径（裸文件名解析不到占用进程）', () =>
  /i\.path \|\| i\.name/.test(filetilesJs) ? true : 'ForceClose 还在传裸文件名：Restart Manager 解析不到');
t('tiles: 「探测完就重画」必须带一次性守卫（否则死循环卡死渲染进程）', () => {
  /* 症状：磁贴 bind 里探测完就 refreshTile → 重画会重新 bind →
     再探测 → 再重画 …… 渲染进程被卡死，页面永远加载不出来
     （v1.0.6 就在 archive / hub 两个磁贴上踩过）。 */
  const guards = [
    ['tiles/archive/tile.js', /Archive\.probed\(\)/, /Archive\.probe\(\)\.then/],
    ['tiles/hub/tile.js', /docsProbed/, /probeDocs\(\)\.then/]
  ];
  const bad = [];
  for (const [file, guard, probe] of guards) {
    const src = read(file);
    if (!probe.test(src)) continue;               // 没有「探测后重画」就无需守卫
    if (!guard.test(src)) bad.push(file + ' 缺一次性守卫');
  }
  return bad.length ? bad.join('；') : true;
});
t('weather: 数据订阅可解绑（磁贴重绘会重新订阅）', () => {
  if (!/return \(\) => \{/.test(weatherJs)) return 'weather.js 的 onChange 没有返回解绑函数';
  if (!/_tileOff/.test(read('tiles/weather/tile.js'))) return '天气磁贴没有在重新绑定前解绑旧订阅';
  return true;
});
t('quick: 开关写的是真实设置键（hideicons/ext → winHideIcons/winExt）', () => {
  /* 以前写的是 s[k]（settings.hideicons / settings.ext），
     而状态判断读的是 winHideIcons / winExt ——
     键名对不上，开关点了不亮，也根本没写进系统。 */
  if (!/winHideIcons/.test(quickTileJs)) return 'quick 磁贴没有写 winHideIcons';
  if (!/winExt/.test(quickTileJs)) return 'quick 磁贴没有写 winExt';
  if (/s\[k\] = s\[k\] !== true/.test(quickTileJs)) return 'quick 磁贴还在直接写 s[k]：键名对不上，等于假开关';
  return true;
});
t('tilemenu: ime 分段的 seg() 传参完整（少传当前值会抛 opts.map）', () =>
  /seg\('imeMode',\s*\w+,\s*\[/.test(tilemenuJs)
    ? true : "seg('imeMode', ...) 少传了当前值：opts 是 undefined，点开输入法磁贴的设置就是空白");

/* ---------- 14. v1.0.7：第三批反馈的接线契约 ---------- */
const bigfolderJs = read('tiles/bigfolder/tile.js');
const noteTileJs = read('tiles/note/tile.js');
const musicTileJs = read('tiles/music/tile.js');
const toolboxTileJs = read('tiles/toolbox/tile.js');
const desktopJs = read('js/core/desktop.js');
const winctlJs = read('js/core/winctl.js');
const registryJs = read('tiles/registry.js');
const appCss = read('css/app.css');

t('nowplaying: preload → main → system.ps1 三层接通', () => {
  if (!/nowPlaying:\s*\(\)\s*=>\s*ipcRenderer\.invoke\('system:nowplaying'\)/.test(preloadJs)) return 'preload 没有暴露 system.nowPlaying';
  if (!/ipcMain\.handle\('system:nowplaying'/.test(mainJs)) return 'main 没有 system:nowplaying 的 IPC';
  if (!/'nowplaying'/.test(systemPs1)) return 'system.ps1 没有 nowplaying 动作';
  return true;
});
t('nowplaying: 优先系统媒体会话（GSMTC），窗口标题只做兜底', () => {
  if (!/GlobalSystemMediaTransportControlsSessionManager/.test(systemPs1)) return 'system.ps1 没有用 GSMTC 会话管理器';
  if (!/TryGetMediaPropertiesAsync/.test(systemPs1)) return 'system.ps1 没有取会话的曲目属性';
  if (!/source\s*=\s*'smtc'/.test(systemPs1)) return 'system.ps1 没有标 source=smtc';
  if (!/GetWindowText/.test(systemPs1)) return 'system.ps1 没有保留窗口标题兜底';
  return true;
});
t('mediacmd: 播放暂停/上一首下一首真的发给系统会话', () => {
  if (!preloadJs.includes("system:mediacmd")) return 'preload 没有 mediaCmd';
  if (!mainJs.includes("'system:mediacmd'")) return 'main 没有 system:mediacmd 的 IPC';
  if (!systemPs1.includes('TryTogglePlayPauseAsync') || !systemPs1.includes('TrySkipNextAsync')) return 'system.ps1 没有下发会话命令';
  return true;
});
t('radios: Wi-Fi / 蓝牙走 WinRT Radio（AsTask 包装后可用）', () => {
  if (!preloadJs.includes("system:radiotoggle")) return 'preload 没有 radioToggle';
  if (!systemPs1.includes('Windows.Devices.Radios.Radio')) return 'system.ps1 没有用 Radio API';
  if (!systemPs1.includes('SetStateAsync')) return 'system.ps1 没有真正切换无线电';
  if (!systemPs1.includes('AsTask')) return 'system.ps1 没有 AsTask 包装（PS5.1 里 WinRT 异步必须包）';
  return true;
});
t('eyecare: 夜间护眼浮层三段接好', () => {
  if (!preloadJs.includes("eyecare:set")) return 'preload 没有 eyeCare';
  if (!mainJs.includes("'eyecare:set'")) return 'main 没有 eyecare:set';
  if (!mainJs.includes('setIgnoreMouseEvents(true)')) return '护眼浮层没有穿透鼠标（会挡住桌面点击）';
  return true;
});
t('taskbar: 自动隐藏走 SHAppBarMessage（唯一能让壁纸 100% 露出来的做法）', () => {
  if (!taskbarPs1.includes('SHAppBarMessage')) return 'taskbar.ps1 没有 SHAppBarMessage';
  if (!taskbarPs1.includes('SetAutoHide')) return 'taskbar.ps1 没有 SetAutoHide';
  if (!storeJs.includes('tbAutoHide')) return 'store 没有 tbAutoHide 默认值';
  return true;
});
t('focus: Esc 只旁听不独占（WH_KEYBOARD_LL + CallNextHookEx）', () => {
  if (!taskbarPs1.includes('SetWindowsHookEx')) return 'taskbar.ps1 没有低级键盘钩子';
  if (!taskbarPs1.includes('CallNextHookEx')) return '钩子没有把 Esc 传下去（会独占系统 Esc）';
  if (mainJs.includes("globalShortcut.register('Escape'")) return 'main 还在用 globalShortcut 抢 Esc';
  return true;
});
t('bigfolder: 删除文件到回收站（不是只删条目）', () => {
  if (!filetilesJs.includes('deleteFile')) return 'filetiles 没有 deleteFile';
  if (!filetilesJs.includes('fs.trash')) return 'deleteFile 没有走回收站';
  if (!bigfolderJs.includes('删除文件（回收站）')) return '展板右键没有「删除文件（回收站）」';
  return true;
});

t('reveal: 「在文件夹中显示」三段接好', () => {
  if (!/revealPath:\s*\w+\s*=>\s*ipcRenderer\.invoke\('native:reveal'/.test(preloadJs)) return 'preload 没有 revealPath';
  if (!/ipcMain\.handle\('native:reveal'/.test(mainJs)) return 'main 没有 native:reveal 的 IPC';
  if (!/showItemInFolder/.test(mainJs)) return 'native:reveal 没有调 shell.showItemInFolder';
  if (!/reveal\(item\)/.test(filetilesJs)) return 'filetiles 没有 reveal 封装';
  return true;
});
t('win:close: 独立窗格里的应用内 × 关掉整个窗口（不是留个空壳）', () => {
  if (!/close:\s*\(\)\s*=>\s*ipcRenderer\.invoke\('win:close'\)/.test(preloadJs)) return 'preload 没有 winCtl.close';
  if (!/ipcMain\.handle\('win:close'/.test(mainJs)) return 'main 没有 win:close 的 IPC';
  if (!/bindPopupClose/.test(winctlJs)) return 'winctl 没有 bindPopupClose';
  return true;
});
t('bigfolder: 必须声明 const global = window（否则每个事件处理函数一进去就抛 ReferenceError）', () => {
  if (/\bglobal\b/.test(stripComments(bigfolderJs)) && !/const global = window/.test(bigfolderJs)) {
    return 'tiles/bigfolder/tile.js 用了 global 却没有 const global = window：加号 / 右键 / 点击全哑';
  }
  return true;
});
t('bigfolder: 条目可拖动排序 + 右键菜单 + 行内重命名 + 移除', () => {
  if (!/draggable="true"/.test(bigfolderJs)) return '展板条目没有设为可拖动';
  if (!/Folder\.moveFile/.test(bigfolderJs) || !/Folder\.moveApp/.test(bigfolderJs)) return '展板没有移动条目的调用';
  if (!/Folder\.renameFile/.test(bigfolderJs)) return '展板没有行内重命名';
  if (!/Folder\.removeFile/.test(bigfolderJs)) return '展板没有移除条目';
  return true;
});
t('bigfolder: 拖动后排序必须落成 manual（否则下次重画按时间排回去，看着像没反应）', () => {
  if (!/t\.sort = 'manual'/.test(filetilesJs)) return 'filetiles 没有把排序置为 manual';
  if (!/mode === 'manual'/.test(registryJs)) return 'registry 不认识 manual 排序';
  return true;
});
t('ctxmenu: 桌面层的右键菜单点击派发必须绑定（以前只在控制面板模式绑，桌面层点了没反应）', () => {
  if (!/function bindCtxClick/.test(desktopJs)) return 'desktop.js 没有导出 bindCtxClick';
  if (!/bindCtxClick\(\)/.test(appJs)) return 'app.js 启动时没有调用 bindCtxClick';
  return true;
});
t('便签: 多条便签的数据结构与增删改 API', () => {
  if (!/notes:\s*\[/.test(storeJs)) return 'store 默认值没有 notes';
  if (!/addNote/.test(storeJs) || !/updateNote/.test(storeJs) || !/removeNote/.test(storeJs)) return 'store 缺少便签增删改 API';
  if (!/note-row/.test(noteTileJs)) return '便签磁贴没有渲染成多条';
  if (!/note-add/.test(noteTileJs)) return '便签磁贴没有新建按钮';
  return true;
});
t('便签: 老存档的单块 note 自动迁移成多条', () => {
  if (!/this\.state\.notes\.length && this\.state\.note/.test(storeJs)) return 'store 没有做老存档迁移';
  return true;
});
t('音乐磁贴: 显示系统正在播放的曲目', () => {
  if (!/data-tmsong/.test(musicTileJs)) return '音乐磁贴没有歌名槽位';
  if (!/Player\.currentTrack/.test(musicTileJs)) return '音乐磁贴没有读 Player.currentTrack';
  if (!/startNowPlaying/.test(appJs)) return 'app.js 没有启动正在播放的轮询';
  return true;
});
t('工具箱: 磁贴本体开独立窗口（不再只是应用内面板）', () => {
  if (!/popup\.open\(\{\s*type:\s*'tools'/.test(toolboxTileJs)) return '工具箱磁贴没有走 popup.open';
  return true;
});
t('popup 窗口: 不重复画应用内控制组（原生标题栏已经有一套）', () => {
  if (!/body\.popup-mode \.modal \.win-ctrl\{\s*display:none/.test(appCss)) return 'css 没有在 popup-mode 隐藏 win-ctrl';
  return true;
});
t('排版: 磁贴设置面板宽度够放下标签（以前 264px 把「音源」压成竖排单字）', () => {
  if (!/\.tilepop\{[^}]*width:min\(360px/.test(appCss)) return '.tilepop 宽度没放宽到 360px';
  if (!/\.tp-label\{[^}]*min-width:96px/.test(appCss)) return '.tp-label 没有最小宽度（标签会被压成单字）';
  if (!/\.tp-row\{[^}]*flex-wrap:wrap/.test(appCss)) return '.tp-row 没有换行';
  return true;
});
t('天气: 城市名按界面语言本地化（不再直接显示英文城市名）', () => {
  if (!/localityLanguage/.test(weatherJs)) return 'weather 没有用 localityLanguage';
  if (!/function localizedCity/.test(weatherJs)) return 'weather 没有 localizedCity';
  if (!/language=' \+ geoLang\(\)/.test(weatherJs)) return '手动城市 geocoding 没有带语言参数';
  return true;
});

/* ---------- v1.0.11 契约 ---------- */
t('磁贴交互: 只有 .tile-grip / .tile-move 能拖（正文完全放行）', () => {
  if (!/closest\('\.tile-grip'\)/.test(desktopJs)) return 'bindDrag 没有识别 .tile-grip';
  if (!/closest\('\.tile-move'\)/.test(desktopJs)) return 'bindDrag 没有识别 .tile-move';
  if (!/<div class="tile-move"/.test(registryJs)) return 'tileHTML 没有插入 .tile-move';
  return true;
});
t('磁贴交互: 位移阈值 3px（点一下磁贴不重排不写档）', () => {
  if (!/Math\.abs\(ev\.clientX - start\.mx\) > 3/.test(desktopJs)) return '没有位移阈值判断';
  /* v1.0.11 追加：阈值必须在 move 里就挡住 —— 否则 move 先改了 left/top
     再由 up 判断「没拖动」，磁贴会肉眼可见地抖一下。 */
  if (!/const THRESHOLD = 3/.test(desktopJs)) return 'move 里没有阈值常量';
  if (!/if \(!armed\)/.test(desktopJs)) return 'move 里没有 armed 门禁';
  return true;
});
t('音乐: mediacmd 有虚拟媒体键兜底（GSMTC 无会话时仍能控）', () => {
  if (!/keybd_event/.test(systemPs1)) return 'system.ps1 没有虚拟媒体键';
  if (!/mediacmd/.test(systemPs1)) return 'system.ps1 没有 mediacmd 动作';
  return true;
});
t('音乐: 在线歌词走 lrclib.net 且 CSP 放行', () => {
  if (!/lrclib\.net/.test(lyricsJs)) return 'lyrics.js 没有 lrclib.net';
  if (!/lrclib\.net/.test(indexHtml)) return 'index.html 的 CSP 没放行 lrclib.net';
  return true;
});
t('磁盘: disks 取 DriveType 2/3/4/5（含光驱）并带 type', () => {
  if (!/DriveType -in @\(2,3,4,5\)/.test(systemPs1)) return 'disks 没有覆盖可移动/网络/光驱';
  if (!/type\s*=\s*\[int\]/.test(systemPs1)) return 'disks 没有 type 字段';
  return true;
});
t('磁盘: fs:drives 与 system:disks 口径统一（走 ps1）', () => {
  if (!/runPS\('system\.ps1', \['-Action', 'disks'\]/.test(mainJs)) return 'fs:drives 没有走 system.ps1 disks';
  return true;
});
t('此电脑: 磁贴有「磁盘 + 常用目录」第三档', () => {
  if (!/mode === 'both'/.test(syslinkTileJs)) return 'syslink/tile 没有 both 模式';
  if (!/pc-both/.test(syslinkTileJs)) return 'syslink/tile 没有 pc-both 样式';
  return true;
});
t('文件管理器: 侧边栏有合并 / 分组开关', () => {
  if (!/fmSideMixed/.test(filemgrJs)) return 'filemgr 没有 fmSideMixed';
  return true;
});
t('文件夹磁贴: cover 视图也渲染应用条目（原来只有文件）', () => {
  if (!/coverApps/.test(folderTileJs)) return 'folder/tile 没有 coverApps 分支';
  if (!/data-app=/.test(folderTileJs)) return 'folder/tile 应用条目没有 data-app';
  return true;
});
t('文案: 关于页不再出现「付费软件」与「不联网」', () => {
  if (/付费软件/.test(indexHtml)) return 'index.html 还有「付费软件」';
  if (/仅天气磁贴联网/.test(indexHtml)) return 'index.html 还有「仅天气磁贴联网」';
  return true;
});
t('任务栏: SlimTB 内置化，无对外下载入口', () => {
  if (!/完全无压暗的透明 · 已内置/.test(indexHtml)) return 'index.html 没有标注 SlimTB 已内置';
  if (!/SlimTB 组件已随软件一起分发/.test(indexHtml)) return 'index.html 没有内置说明';
  if (/id="tbTtbBtn"/.test(indexHtml)) return 'index.html 还留着 TranslucentTB 下载按钮';
  if (/translucenttb\.dev/.test(panelsJs)) return 'panels.js 还有 translucenttb.dev 外链';
  return true;
});

/* ---------- v1.0.12：任务栏透明三档的前后端契约 ---------- */
const mainStyles = (mainJs.match(/const TASKBAR_STYLES\s*=\s*\[([^\]]*)\]/) || ['', ''])[1]
  .match(/'([^']+)'/g).map(s => s.replace(/'/g, ''));
const ps1Styles = (taskbarPs1.match(/ValidateSet\('opaque'([^)]*)\)/) || ['', ''])[0]
  .match(/'([^']+)'/g).map(s => s.replace(/'/g, ''));
t('任务栏: 主进程白名单的三档都在 PowerShell 的 Style 取值里', () => {
  const miss = mainStyles.filter(s => !ps1Styles.includes(s));
  if (!mainStyles.length) return 'main.js 没解析到 TASKBAR_STYLES';
  if (miss.length) return 'ps1 不接受这些档位：' + miss.join(', ');
  return true;
});
t('任务栏: 前端旧档位名都有映射（off/blur/acrylic/clear）', () => {
  for (const old of ['off', 'blur', 'acrylic', 'clear']) {
    const re = new RegExp("(?:'" + old + "'|" + old + ")\\s*:");
    if (!re.test(mainJs)) return 'main.js 少了旧档位映射：' + old;
    if (!re.test(nativeJs)) return 'native.js 少了旧档位映射：' + old;
  }
  return true;
});
t('任务栏: 前端档位值都在主进程白名单里', () => {
  const used = [...new Set([...panelsJs.matchAll(/data-v="(opaque|translucent|full)"/g)].map(m => m[1]))];
  const miss = used.filter(s => !mainStyles.includes(s));
  if (miss.length) return '前端用了主进程不认的档位：' + miss.join(', ');
  return true;
});
t('任务栏: 写完必须广播 ImmersiveColorSet（否则改了没反应）', () => {
  if (!/Broadcast\('ImmersiveColorSet'\)/.test(taskbarPs1)) return 'taskbar.ps1 没有广播 ImmersiveColorSet';
  return true;
});
t('任务栏: 不越权改系统强调色（ColorizationColor 不由任务栏写）', () => {
  /* 允许 Restore-Original 把旧版本改脏的强调色还原回去，
     但除此之外任务栏脚本不许再碰这些系统配色键。 */
  const restoreBlock = (taskbarPs1.match(/function Restore-Original\s*\{[\s\S]*?\n\}/) || [''])[0];
  const outside = taskbarPs1.replace(restoreBlock, '');
  if (/Write-Reg \$PER 'ColorizationColor'/.test(outside)) return 'taskbar.ps1 还在写 Personalize\\ColorizationColor';
  if (/Write-Reg \$DWM 'Colorization/.test(outside)) return 'taskbar.ps1 还在写 DWM\\Colorization*';
  return true;
});
t('任务栏: 触边隐藏有 edgewatch 动作且主进程能起停', () => {
  if (!/'edgewatch'/.test(taskbarPs1)) return 'taskbar.ps1 没有 edgewatch 动作';
  if (!/function startEdgeWatcher/.test(mainJs)) return 'main.js 没有 startEdgeWatcher';
  if (!/function stopEdgeWatcher/.test(mainJs)) return 'main.js 没有 stopEdgeWatcher';
  return true;
});
t('任务栏: 退出应用时把任务栏还回去', () => {
  if (!/stopEdgeWatcher\(true\)/.test(mainJs)) return 'will-quit 没有 stopEdgeWatcher(true)';
  return true;
});

/* ---------- 13. Windows 11 小组件板：MSIX 原生提供程序 ---------- */
const wpDir = 'native/widget-provider/';
const wpFiles = ['WidgetProvider.csproj', 'Program.cs', 'FactoryHelper.cs',
  'WidgetProviderImpl.cs', 'Cards.cs', 'DataChannel.cs', 'AppBridge.cs', 'Package.appxmanifest'];
t('小组件: 提供程序源码文件齐全', () => {
  const miss = wpFiles.filter(f => !fs.existsSync(path.join(ROOT, wpDir + f)));
  if (miss.length) return '缺文件：' + miss.join(', ');
  return true;
});
t('小组件: 清单注册了 windows.appExtension + 名称 com.microsoft.windows.widgets', () => {
  const m = read(wpDir + 'Package.appxmanifest');
  if (!/Category="windows\.appExtension"/.test(m)) return '缺 windows.appExtension 扩展';
  if (!/Name="com\.microsoft\.windows\.widgets"/.test(m)) return '缺 com.microsoft.windows.widgets 名称';
  if (!/Category="windows\.comServer"/.test(m)) return '缺 windows.comServer（进程外 COM）';
  if (!/rescap:Capability Name="runFullTrust"/.test(m)) return '缺 runFullTrust';
  return true;
});
t('小组件: 清单里的 CLSID 与源码一致', () => {
  const m = read(wpDir + 'Package.appxmanifest');
  const f = read(wpDir + 'FactoryHelper.cs');
  const src = (f.match(/ClassFactoryGuidString\s*=\s*"([0-9A-Fa-f-]+)"/) || [])[1];
  if (!src) return 'FactoryHelper.cs 里没有 ClassFactoryGuidString';
  const inCom = m.includes(src);
  const inCreate = /<CreateInstance ClassId="([0-9A-Fa-f-]+)"/.test(m)
    && m.match(/<CreateInstance ClassId="([0-9A-Fa-f-]+)"/)[1] === src;
  if (!inCom) return '清单 <com:Class Id> 与源码 GUID 不一致';
  if (!inCreate) return '清单 <CreateInstance ClassId> 与源码 GUID 不一致';
  return true;
});
t('小组件: 提供程序实现了 IWidgetProvider 的官方方法', () => {
  const s = read(wpDir + 'WidgetProviderImpl.cs');
  for (const m of ['CreateWidget', 'DeleteWidget', 'OnActionInvoked',
    'OnWidgetContextChanged', 'Activate', 'Deactivate']) {
    if (!s.includes('void ' + m + '(')) return '缺 IWidgetProvider.' + m;
  }
  return true;
});
t('小组件: 进程入口注册了 COM 类工厂', () => {
  const s = read(wpDir + 'Program.cs');
  if (!/CoRegisterClassObject/.test(s)) return 'Program.cs 没有 CoRegisterClassObject';
  if (!/ComWrappersSupport\.InitializeComWrappers/.test(s)) return '没有初始化 WinRT COM 包装';
  return true;
});
t('小组件: 每个卡片都有 Adaptive Card 模板与数据绑定', () => {
  const s = read(wpDir + 'Cards.cs');
  for (const k of ['clock', 'sys', 'calendar', 'note', 'notes', 'music', 'quick']) {
    if (!s.includes('"' + k + '"')) return 'Cards.cs 缺卡片 ' + k;
  }
  if (!/AdaptiveCard/.test(s)) return '模板不是 AdaptiveCard';
  if (!/\$schema/.test(s)) return '模板缺 $schema';
  return true;
});
t('小组件: 数据通道两端对齐（Electron 写的字段 = 提供程序读的字段）', () => {
  const feed = read('js/core/widget-feed.js');
  const dc = read(wpDir + 'DataChannel.cs');
  for (const f of ['weather', 'sys', 'notes', 'music', 'quick', 'calendar']) {
    if (!feed.includes(f + ':')) return 'widget-feed.js 缺字段 ' + f;
    if (!dc.includes('"' + f + '"')) return 'DataChannel.cs 缺字段 ' + f;
  }
  return true;
});
t('小组件: 主进程写共享文件并监听提供程序的管道', () => {
  const b = read('electron/widget-bridge.js');
  if (!/widget-data\.json/.test(b)) return 'widget-bridge.js 没有写 widget-data.json';
  if (!/InfiniteDesk\.WidgetPipe/.test(b)) return 'widget-bridge.js 没有监听具名管道';
  if (!/widgetBoard:data/.test(mainJs)) return 'main.js 没有 widgetBoard:data';
  if (!/widgetBoard:start/.test(mainJs)) return 'main.js 没有 widgetBoard:start';
  return true;
});
t('小组件: 假小组件面板已彻底移除', () => {
  if (fs.existsSync(path.join(ROOT, 'js/core/widget.js'))) return 'js/core/widget.js 还在';
  if (/toggleWidget/.test(read('js/features/tilemenu.js'))) return '磁贴菜单还有 toggleWidget';
  if (/widget:state|widget:auto|widget:over|widget:size/.test(preloadJs)) return 'preload 还有假小组件桥';
  return true;
});

/* ---------- 输出 ---------- */
const fail = results.filter(r => !r.ok);
results.forEach(r => console.log(`  ${r.ok ? 'PASS' : 'FAIL'} · ${r.name}${r.msg ? ' — ' + r.msg : ''}`));
console.log(`${results.length - fail.length}/${results.length} 通过`);
process.exit(fail.length ? 1 : 0);
