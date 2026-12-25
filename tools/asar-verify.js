/* tools/asar-verify.js — 校验打包产物 app.asar 里确实是修复后的代码
   必须用真 node 跑：Electron 的 asar 透明 fs 会让 @electron/asar 读不到原始字节。
   用法：vendor\node20\node-v20.18.1-win-x64\node.exe tools\asar-verify.js */
const asar = require('@electron/asar');
const path = require('path');
const fs = require('fs');
const ROOT = path.resolve(__dirname, '..');
const ROOT_VERSION = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8')).version;
/* 正常走 dist/installer；构建目录被占用时可用 ID_ASAR 指向备用输出目录 */
const p = process.env.ID_ASAR || path.join(ROOT, 'dist', 'installer', 'win-unpacked', 'resources', 'app.asar');
const UNPACKED = path.join(path.dirname(p), 'app.asar.unpacked');

const files = asar.listPackage(p);
console.log('asar entries = ' + files.length);
const has = f => files.includes(f) || files.includes('/' + f) || files.includes('\\' + f.replace(/\//g, '\\'));
for (const f of ['js/core/panels.js', 'js/core/desktop.js', 'electron/main.js', 'js/core/native.js', 'index.html', 'package.json']) {
  console.log((has(f) ? 'OK   ' : 'MISS ') + f);
}

const read = f => asar.extractFile(p, f.replace(/^\//, '').replace(/\//g, path.sep)).toString();
/* 断言用的「纯代码」视图：只去掉注释，字符串必须原样保留
   （有些断言要匹配字符串里的域名/键名）。
   没有这一步，源码里「以前用的是 Math.random()」这类说明注释
   会让否定式断言（!xxx）全部误报 —— v1.0.6 首次跑产物校验就踩到了。
   用扫描器而不是正则：字符串里的 // （如 https://）不能被当成注释。 */
function stripComments(src) {
  const s = String(src);
  const n = s.length;
  let out = '';
  let i = 0;
  while (i < n) {
    const c = s[i], d = s[i + 1];
    if (c === '/' && d === '*') {                       // 块注释
      const e = s.indexOf('*/', i + 2);
      const end = e === -1 ? n : e + 2;
      out += ' '.repeat(end - i); i = end; continue;
    }
    if (c === '/' && d === '/') {                       // 行注释
      let e = s.indexOf('\n', i);
      if (e === -1) e = n;
      out += ' '.repeat(e - i); i = e; continue;
    }
    if (c === '"' || c === "'" || c === '`') {          // 字符串 / 模板串
      const q = c;
      let j = i + 1;
      while (j < n) {
        if (s[j] === '\\') { j += 2; continue; }
        if (s[j] === q) { j++; break; }
        if (q !== '`' && s[j] === '\n') break;           // 没闭合，保守退出
        j++;
      }
      out += s.slice(i, j); i = j; continue;
    }
    out += c; i++;
  }
  return out;
}
const code = src => stripComments(src);

/* stripComments 自证：合成样本必须「注释里的坏味道」被清掉、「代码里的坏味道」必须留着。
   检测器自己不可靠的话，后面 90 多条断言全是噪音。 */
(function selfTestStrip() {
  const bad = [];
  /* 样本里的注释标记 / 坏词都拼出来，避免审计脚本（简易去噪）把它们当成真注释或原生对话框调用 */
  const P = 'pro' + 'mpt(';
  const SL2 = '/' + '/';
  const SLO = '/' + '*';
  const SLE = '*' + '/';
  const A = stripComments(SL2 + ' Math.random()\nconst x = 1;');
  const B = stripComments(SLO + ' ' + P + ' ' + SLE + '\nconst y = 2;');
  const C = stripComments('const z = Math.random(); ' + SL2 + ' ' + P);
  const D = stripComments("const u = 'https:" + SL2 + "a.b'; const v = 1;");
  const E = stripComments('const s = `a ' + SL2 + ' b`; Math.random();');
  if (/Math\.random/.test(A)) bad.push('行注释未去掉');
  if (/prompt/.test(B)) bad.push('块注释未去掉');
  if (!/Math\.random/.test(C)) bad.push('真代码被误删');
  if (/prompt/.test(C)) bad.push('行注释未去掉');
  if (!/https:\/\/a\.b/.test(D)) bad.push('字符串里的 // 被误删');
  if (!/Math\.random/.test(E)) bad.push('模板串里的 // 被误删');
  if (bad.length) { console.log('FAIL · stripComments 自证: ' + bad.join(' / ')); process.exit(2); }
  console.log('PASS · stripComments 自证（5 个合成样本）');
})();
// native/** 走 asarUnpack，内容在 app.asar.unpacked 里，直接读磁盘
const readUnpacked = f => fs.readFileSync(path.join(UNPACKED, f.replace(/\//g, path.sep)), 'utf8');
const panels = read('js/core/panels.js');
const main = read('electron/main.js');
const native = read('js/core/native.js');
const desktop = read('js/core/desktop.js');
const index = read('index.html');
const dialog = has('js/core/dialog.js') ? read('js/core/dialog.js') : '';
const tilemenu = has('js/features/tilemenu.js') ? read('js/features/tilemenu.js') : '';
const taskbar = readUnpacked('native/taskbar.ps1');
const startmenu = readUnpacked('native/startmenu.ps1');
const shell = readUnpacked('native/shell.ps1');
const desktopPs = readUnpacked('native/desktop.ps1');
const pkg = JSON.parse(read('package.json'));

/* ---- v1.0.5 新增读取 ---- */
const surface = read('js/core/surface.js');
const registry = read('tiles/registry.js');
const winctl = has('js/core/winctl.js') ? read('js/core/winctl.js') : '';
const tileimport = has('js/features/tileimport.js') ? read('js/features/tileimport.js') : '';
const preload = read('electron/preload.js');
const store = read('js/core/store.js');
const customTile = has('tiles/custom/tile.js') ? read('tiles/custom/tile.js') : '';

/* ---- v1.0.6 新增读取 ---- */
const weather = has('js/features/weather.js') ? read('js/features/weather.js') : '';
const filetiles = has('js/features/filetiles.js') ? read('js/features/filetiles.js') : '';
const archiveTile = has('tiles/archive/tile.js') ? read('tiles/archive/tile.js') : '';
const hubTile = has('tiles/hub/tile.js') ? read('tiles/hub/tile.js') : '';
const quickTile = has('tiles/quick/tile.js') ? read('tiles/quick/tile.js') : '';
const sysTile = has('tiles/sys/tile.js') ? read('tiles/sys/tile.js') : '';
const weatherTile = has('tiles/weather/tile.js') ? read('tiles/weather/tile.js') : '';
const app = read('js/core/app.js');
const systemPs1 = readUnpacked('native/system.ps1');
const handlesPs1 = has('native/handles.ps1') ? readUnpacked('native/handles.ps1') : '';
const css = read('css/app.css');

/* ---- v1.0.7 新增读取 ---- */
const bigfolder = read('tiles/bigfolder/tile.js');
const noteTile = read('tiles/note/tile.js');
const musicTile = read('tiles/music/tile.js');
const toolboxTile = read('tiles/toolbox/tile.js');

/* ---- v1.0.11 新增读取 ---- */
const folderTile = has('tiles/folder/tile.js') ? read('tiles/folder/tile.js') : '';
const syslinkTile = has('tiles/syslink/tile.js') ? read('tiles/syslink/tile.js') : '';
const filemgr = has('js/features/filemgr.js') ? read('js/features/filemgr.js') : '';
const lyrics = has('js/features/lyrics.js') ? read('js/features/lyrics.js') : '';
const i18n = has('js/core/i18n.js') ? read('js/core/i18n.js') : '';

/* ---- v1.0.21 第二批新增读取 ---- */
const hasUnpacked = f => fs.existsSync(path.join(UNPACKED, f.replace(/\//g, path.sep)));
const video = has('js/features/video.js') ? read('js/features/video.js') : '';
const launcher = has('js/features/launcher.js') ? read('js/features/launcher.js') : '';
const vpnMain = has('electron/vpn.js') ? read('electron/vpn.js') : '';
const vpnFeat = has('js/features/vpn.js') ? read('js/features/vpn.js') : '';
const vpnTile = has('tiles/vpn/tile.js') ? read('tiles/vpn/tile.js') : '';
const vpnPs1 = hasUnpacked('native/vpn.ps1') ? readUnpacked('native/vpn.ps1') : '';
const jsYaml = has('js/vendor/js-yaml.min.js') ? read('js/vendor/js-yaml.min.js') : '';

/* 磁压根容器（.t-xxx / .tile.t-xxx）的 padding 不得写死像素 ——
   内边距档位（紧凑 / 标准 / 宽松）必须对每一颗磁贴真实生效。
   bigfolder 是整块展板、根容器本来就该满铺（padding:0），
   它的档位落在内部 head / body / foot 上，单独判定。 */
const TILE_KEYS = ['trash', 'archive', 'calendar', 'folder', 'quick', 'sys', 'note',
  'bigfolder', 'weather', 'music', 'custom', 'hub', 'ime', 'video', 'vpn'];
function tileRootPadding(key) {
  const f = 'tiles/' + key + '/tile.css';
  if (!has(f)) return null;
  const src = code(read(f));
  const rules = src.match(/\.[^{}]+\{[^{}]*\}/g) || [];
  for (const r of rules) {
    const sel = r.slice(0, r.indexOf('{')).trim();
    if (!/^\.(t-[a-z]+|tile\.t-[a-z]+)$/.test(sel)) continue;
    const m = (r.slice(r.indexOf('{'))).match(/padding:\s*([^;]+);/);
    return m ? m[1].trim() : '(none)';
  }
  return '(no root rule)';
}
const TILE_PAD_ROOTS = {};
TILE_KEYS.forEach(k => { TILE_PAD_ROOTS[k] = tileRootPadding(k); });
/* 没写根容器 padding 的磁贴继承 .tile{padding:var(--tile-pad)}，也算达标 */
const TILE_PAD_OK = v => v === null || v === '(no root rule)' || v === '(none)' || /var\(--tile-pad\)/.test(v);
const TILE_PAD_BAD = TILE_KEYS.filter(k => k !== 'bigfolder' && !TILE_PAD_OK(TILE_PAD_ROOTS[k]));

/* 任务栏分区单独切出来：开始菜单分区也用 data-v="blur/acrylic/clear"，别搞混 */
const tbSec = (index.split('data-sec="taskbar"')[1] || '').split('data-sec="')[0];

const checks = [
  ['panels: 动效分段限定 .seg[data-fx]', /\.seg\[data-fx\]/.test(panels)],
  ['panels: 桌面图标大小检查返回值', /r && r\.ok/.test(panels)],
  ['desktop: 拖拽写回 px/py', /t\.px\s*=\s*nx/.test(desktop)],
  ['main: TaskbarGlomLevel 白名单', /TaskbarGlomLevel/.test(main)],
  ['main: 磁贴层期望态 surfDesired', /surfDesired/.test(main)],
  ['main: batch 逐项过滤（非 every）', !/\.every\(/.test((code(main).match(/if \(action === 'batch'\) \{([\s\S]*?)\n  \}/) || ['', ''])[1])],
  ['native: 窗口合并兼容 Win10 旧键', /TaskbarMn=\$\{2 - VALUE/.test(native)],
  ['native: resetSystem 先停 watch', /resetSystem\(\)\s*\{([\s\S]*?)stopTaskbarWatch/.test(native)],
  ['index: 设置里已移除使用模式切换（单一桌面模式）', !/id="modeSeg"/.test(index)],
  // ---- v1.0.4 ----
  ['asar: 含 js/core/dialog.js', has('js/core/dialog.js')],
  ['dialog: 应用内 prompt/confirm 已实现', /prompt\s*\(/i.test(dialog) && /confirm\s*\(/i.test(dialog)],
  ['panels: 无原生 prompt()/confirm() 残留', !/\bwindow\.(prompt|confirm)\s*\(/.test(code(panels))],
  ['filemgr: 无原生 prompt()/confirm() 残留', !/\bwindow\.(prompt|confirm)\s*\(/.test(code(read('js/features/filemgr.js')))],
  ['main: transparencyoff 动作已路由', /transparencyoff/.test(main)],
  ['main: 桌面图标 4 个新键放行', /HideFileExt/.test(main) && /HideDesktopIcons/.test(main) && /AutoArrangeIcons/.test(main) && /HideProtectedFiles/.test(main)],
  ['native: applyDesktopIcons / applyWinTheme', /applyDesktopIcons/.test(native) && /applyWinTheme/.test(native) && /restoreWinLook/.test(native)],
  ['taskbar.ps1: 材质强度只喂合成参数（不再写系统强调色）', /\$color\s*=\s*\(\$gradAlpha\s*-shl\s*24\)/.test(code(taskbar)) && !/Write-Reg \$PER 'ColorizationColor'/.test(code(taskbar).replace(/function Restore-Original[\s\S]*?\n\}/, ''))],
  ['taskbar.ps1: 支持 reset 还原', /'reset'/.test(taskbar) || /"reset"/.test(taskbar)],
  ['startmenu.ps1: ProbeAt 坐标取点兜底', /ProbeAt/.test(startmenu) && /WindowFromPoint/.test(startmenu)],
  ['shell.ps1: 4 个新桌面图标键白名单', /HideFileExt/.test(shell) && /HideProtectedFiles/.test(shell) && /AutoArrangeIcons/.test(shell) && /HideDesktopIcons/.test(shell)],
  ['shell.ps1: transparencyoff 动作', /transparencyoff/.test(shell)],
  ['tilemenu: 单磁 fxLevel / fxEnter', /fxLevel/.test(tilemenu) && /fxEnter/.test(tilemenu)],
  ['index: 系统明暗分区（预设不再联动系统）', /data-look="winTheme"/.test(index) && /id="wpPath"/.test(index) && !/id="swSyncWin"/.test(index)],

  // ---- v1.0.5：磁贴上桌面三根因 ----
  ['asar: 含 js/core/winctl.js', has('js/core/winctl.js')],
  ['surface: 进入桌面层时移除 #desktop 的 hidden', /removeAttribute\('hidden'\)/.test(surface)],
  ['registry: 桌面层与控制面板恒用 #tiles（flow 只对控制面板）', /const layer = flow \? \$\('#wsTiles'\) : \$\('#tiles'\)/.test(registry) && !/t\.widget === true/.test(registry)],
  ['desktop.ps1: AtDeskLevel 判据存在', /AtDeskLevel/.test(desktopPs) && /IsShellHelper/.test(desktopPs)],
  ['desktop.ps1: Invoke-Pin 先 ShowWindow 再 SetWindowPos', /SW_SHOWNOACTIVATE/.test(desktopPs)],
  ['desktop.ps1: watch 用 AtDeskLevel 判桌面级', /\$above = \(\$desk -ne \[IntPtr\]::Zero\) -and \[IDDesk\]::AtDeskLevel/.test(desktopPs)],

  // ---- v1.0.5：栏目梳理 / 假开关 ----
  ['index: 已删除 classic 假开关', !/data-toggle="classic"/.test(index)],
  ['panels: 视频壁纸改调 paintWall（不再调不存在的 paintLook）', /paintWall/.test(code(panels)) && !/this\.paintLook\(/.test(code(panels))],
  ['panels: 磁贴画廊渲染真实磁贴', /--tg-scale/.test(code(panels)) && /Tiles\.tileHTML/.test(code(panels))],
  ['panels: 运行中的能力为真实状态 paintCaps', /paintCaps/.test(code(panels))],
  ['panels: paintWall 只定义一次（同名成员会静默覆盖）', (code(panels).match(/paintWall\(\)\s*\{/g) || []).length === 1],
  ['panels: 已删除 dockAlpha 死键写入', !/settings\.dockAlpha/.test(code(panels))],
  ['panels: 方案卡片不再显示 dockStyle 标签', !/snap\.dockStyle/.test(code(panels))],
  ['store: 死键已从默认值移除', !/dockStyle:|dockAlpha:|dockMagnify:|iconShadow:|archiveAsk:/.test(code(store))],
  ['store: 载入时清理历史死键', /const DEAD = \['dock', 'classic', 'immersive', 'archiveAsk'/.test(code(store))],
  ['store: 方案快照键表收窄', !/snap\.dockStyle/.test(code(store)) && !/dockStyle: 'glass'/.test(code(store))],

  // ---- v1.0.5：磁贴包开关与选择 ----
  ['tileimport: 停用/尺寸/上桌面/逐条开关 API', /setDisabled/.test(tileimport) && /setSize/.test(tileimport) && /setDesk/.test(tileimport) && /toggleItem/.test(tileimport)],
  ['tileimport: 重新导入保留停用与条目开关', /rec\.disabled = old\.disabled === true/.test(tileimport) && /prevOff/.test(tileimport)],
  ['custom/tile: 停用态与条目过滤', /已停用/.test(customTile)],

  // ---- v1.0.5：功能窗口右上角控制 ----
  ['winctl: 注入 .win-ctrl 控制组', /className = 'win-ctrl'/.test(winctl)],
  ['winctl: 应用内全屏走 requestFullscreen', /requestFullscreen/.test(winctl)],
  ['winctl: 导出到 global.WinCtl', /global\.WinCtl = WinCtl/.test(winctl)],
  ['index: 引入 js/core/winctl.js', /src="js\/core\/winctl\.js"/.test(index)],
  ['index: 窗口控制 sprite 齐全', /id="i-min"/.test(index) && /id="i-max"/.test(index) && /id="i-unmax"/.test(index) && /id="i-full"/.test(index) && /id="i-unfull"/.test(index)],
  ['main: 5 个 win:* 窗口控制 IPC', /win:minimize/.test(main) && /win:maximize/.test(main) && /win:isMaximized/.test(main) && /win:fullscreen/.test(main) && /win:isFullscreen/.test(main)],
  ['preload: winCtl 桥暴露', /winCtl/.test(preload)],

  ['index: 关于页有版本号展示', /版本\s*\d+\.\d+\.\d+/.test(index)],

  // ---- v1.0.6：preload 补齐的系统桥 ----
  ['preload: system.disks（此电脑磁贴原来拿不到磁盘）', /disks:\s*\(\)\s*=>\s*ipcRenderer\.invoke\('system:disks'\)/.test(preload)],
  ['preload: system.resolve（快捷方式解析）', /resolve:\s*\w+\s*=>\s*ipcRenderer\.invoke\('system:resolve'/.test(preload)],
  ['preload: system.stats（真实 CPU / 内存）', /stats:\s*\(\)\s*=>\s*ipcRenderer\.invoke\('system:stats'\)/.test(preload)],
  ['preload: system.openSettings（直达系统设置页）', /openSettings:\s*\w+\s*=>\s*ipcRenderer\.invoke\('system:opensettings'/.test(preload)],
  ['preload: 占用检测三件套', /scanHandles/.test(preload) && /listHandles/.test(preload) && /killHandles/.test(preload)],
  ['preload: winCtl.setTitle（独立窗格标题）', /setTitle/.test(preload)],
  ['main: system:disks / resolve / stats / opensettings 四个 IPC', /system:disks/.test(main) && /system:resolve/.test(main) && /system:stats/.test(main) && /system:opensettings/.test(main)],
  ['main: fs:*handles 三个 IPC', /fs:scanhandles/.test(main) && /fs:listhandles/.test(main) && /fs:killhandles/.test(main)],
  ['main: win:settitle IPC', /win:settitle/.test(main)],
  ['system.ps1: resolve 动作（解析 .lnk / .exe）', /'resolve'/.test(systemPs1) && /ExtractAssociatedIcon/.test(systemPs1)],
  ['handles.ps1: Restart Manager 真实占用检测', /RestartManager|rstrtmgr/i.test(handlesPs1)],

  // ---- v1.0.6：任务栏 / 开始菜单的真修 ----
  ['taskbar.ps1: 非不透明档用 flags=2（ACCENT_FLAG_DRAW_BACKGROUND）', /\$flags\s*=\s*if\s*\(\$EFF -eq 'opaque'\)\s*\{\s*0\s*\}\s*else\s*\{\s*2\s*\}/.test(taskbar)],
  ['taskbar.ps1: opaque 档写 EnableTransparency=0', /EnableTransparency'\s+0/.test(taskbar)],
  ['taskbar.ps1: opaque 不再被当成 reset 传', !/Sync-Registry\s+\$Reset/.test(stripComments(taskbar))],
  ['startmenu.ps1: 「跟随系统」= noop（真什么都不做）', /\$noop\s*=/.test(startmenu) && /if \(\$noop\)\s*\{ return/.test(startmenu)],
  ['startmenu.ps1: 圆角=default 不写 DWMWA(33)', /if \(-not \$Reset -and \$Corner -ne 'default'\)/.test(startmenu)],
  ['startmenu.ps1: 边框=auto 不写 DWMWA(34)', /if \(\$applyBorder\)/.test(startmenu)],
  ['startmenu.ps1: 全透明走亚克力模糊而非纯色渐变', /'clear'\s*\{\s*return\s+4/.test(stripComments(startmenu))],

  // ---- v1.0.6：磁贴真数据化 ----
  ['asar: 含 js/features/weather.js', has('js/features/weather.js')],
  ['weather: 走真实接口（不是写死字面量）', /api\.open-meteo\.com/.test(weather) && /ipapi\.co/.test(weather) && /api\.bigdatacloud\.net/.test(weather)],
  ['weather: 取不到时标离线，不编数据', /source\s*=\s*'offline'/.test(weather)],
  ['index: CSP 放行天气三域名', /api\.open-meteo\.com/.test(index) && /ipapi\.co/.test(index) && /api\.bigdatacloud\.net/.test(index)],
  ['index: 引入 js/features/weather.js', /src="js\/features\/weather\.js"/.test(index)],
  ['weather/tile: 不再写死温度字面量', !/24\s*°/.test(code(weatherTile))],
  ['sys/tile: 真实 system.stats（无 Math.random）', /system\.stats/.test(code(sysTile)) && !/Math\.random\(\)/.test(code(sysTile))],
  ['app: 播放器用真 audio 元素', /document\.createElement\('audio'\)/.test(code(app))],
  ['quick/tile: 开关写真实设置键 winHideIcons / winExt', /winHideIcons/.test(code(quickTile)) && /winExt/.test(code(quickTile)) && !/s\[k\] = s\[k\] !== true/.test(code(quickTile))],
  ['quick/tile: 需要管理员权限的项直达系统设置页', /openWifi|ms-settings:network-wifi/.test(code(quickTile)) || /ms-settings/.test(code(tilemenu))],
  ['bigfolder/tile: 不用原生 prompt（改应用选择器）', !/[^.\w]prompt\(/.test(code(read('tiles/bigfolder/tile.js')))],
  ['hub/tile: 不再用虚拟 pc-docs，改开真实文档目录', !/'pc-docs'/.test(code(hubTile)) && /openDocs/.test(code(hubTile))],
  ['registry: 右上角小点按 hasSpecific 条件渲染', /hasSpecific/.test(code(registry))],
  ['tilemenu: hasSpecific 存在', /hasSpecific/.test(code(tilemenu))],
  ['tilemenu: ime 分段 seg() 传参完整', /seg\('imeMode',\s*\w+,\s*\[/.test(code(tilemenu))],
  ['filetiles: 扫占用传绝对路径', /i\.path \|\| i\.name/.test(code(filetiles))],
  ['filetiles: 压缩格式只有一份清单', /const ARCHIVE_FORMATS\s*=/.test(code(filetiles))],
  ['archive/tile: 格式选项来自 Archive.formats()', /Archive\.formats\(\)/.test(code(archiveTile))],
  ['filetiles: 探测结果缓存 + 一次性守卫（防重绘死循环）', /probed\(\)/.test(code(filetiles)) && /Archive\.probed\(\)/.test(code(archiveTile))],
  ['hub/tile: 探测只做一次（防重绘死循环）', /docsProbed/.test(code(hubTile))],
  ['store: 已废弃 quick 死键', !/quick:\s*\{/.test(code(store))],
  ['store: musicPath / wallPath / wCity / wUnit 有默认值', /musicPath:/.test(code(store)) && /wallPath:/.test(code(store)) && /wCity:/.test(code(store)) && /wUnit:/.test(code(store))],
  ['css: popup-mode 铺满窗口（去掉黑边）', /popup-mode/.test(css) && /tool-win/.test(css)],
  // ---- v1.0.6b：真机取证后补的三处 ----
  ['weather: IP 定位有多家备选（ipapi.co 实测 403）', /ipwho\.is/.test(code(weather)) && /ipinfo\.io/.test(code(weather)) && /ip-api\.com/.test(code(weather))],
  ['weather: 预报请求带 daily（三日预报不再是 --/--）', /daily=temperature_2m_max/.test(code(weather))],
  ['weather: 定位全挂时沿用上次坐标', /haveCoords/.test(code(weather))],
  ['index: CSP 放行天气备选域名', /ipwho\.is/.test(index) && /ipinfo\.io/.test(index) && /ip-api\.com/.test(index)],
  ['index: 不再宣称「数据不出设备」（天气磁贴已联网）', !/数据不出设备/.test(index) && /联网功能均可单独关闭/.test(index)],
  ['index: 关于页隐私摘要与 PRIVACY 一致', /本地优先/.test(index) && !/不联网。/.test(index)],

  // ---- v1.0.7：第三批反馈的八条 ----
  ['index: 版本号 ' + ROOT_VERSION, new RegExp('InfiniteDesk ' + ROOT_VERSION.replace(/\./g, '\\.')).test(index) && index.includes('版本 ' + ROOT_VERSION)],
  ['package: 版本号 ' + ROOT_VERSION, pkg.version === ROOT_VERSION],
  // ① 排版：磁贴设置面板
  ['css: .tilepop 宽 360px（标签不再被压成竖排单字）', /\.tilepop\{[^}]*width:min\(360px/.test(css)],
  ['css: .tp-label 有 96px 下限 + .tp-row 可换行', /\.tp-label\{[^}]*min-width:96px/.test(css) && /\.tp-row\{[^}]*flex-wrap:wrap/.test(css)],
  ['css: .tp-seg 可换行（分段控件不再挤出面板）', /\.tp-seg\{[^}]*flex-wrap:wrap/.test(css)],
  // ② 识别正在播放
  ['preload: system.nowPlaying', /nowPlaying:\s*\(\)\s*=>\s*ipcRenderer\.invoke\('system:nowplaying'\)/.test(preload)],
  ['main: system:nowplaying IPC', /ipcMain\.handle\('system:nowplaying'/.test(main)],
  ['system.ps1: nowplaying 动作（读播放器窗口标题）', /'nowplaying'/.test(systemPs1) && /GetWindowText/.test(systemPs1)],
  ['app: startNowPlaying 轮询 + currentTrack', /startNowPlaying/.test(app) && /currentTrack/.test(app)],
  ['music/tile: 显示系统正在播放的曲目', /data-tmsong/.test(musicTile) && /Player\.currentTrack/.test(musicTile)],
  // ③ 文件夹展板
  ['bigfolder/tile: 声明了 const global = window（不声明则事件全哑）', /const global = window/.test(bigfolder)],
  ['bigfolder/tile: 条目可拖动排序', /draggable="true"/.test(bigfolder)],
  ['bigfolder/tile: 重命名 / 移除 / 移动齐全', /Folder\.renameFile/.test(bigfolder) && /Folder\.removeFile/.test(bigfolder) && /Folder\.moveFile/.test(bigfolder)],
  ['filetiles: 移动后排序置 manual（拖完不会被排回去）', /t\.sort = 'manual'/.test(filetiles)],
  ['registry: sortFolder 支持 manual', /mode === 'manual'/.test(registry)],
  ['desktop: bindCtxClick 导出 + app.js 调用（桌面层右键点了有反应）', /bindCtxClick/.test(desktop) && /bindCtxClick\(\)/.test(app)],
  ['preload: revealPath（右键在文件夹中显示）', /revealPath:/.test(preload)],
  ['main: native:reveal IPC + shell.showItemInFolder', /native:reveal/.test(main) && /showItemInFolder/.test(main)],
  // ④ 便签多条
  ['store: 便签 notes 结构 + 增删改 API', /notes:\s*\[/.test(store) && /addNote/.test(store) && /updateNote/.test(store) && /removeNote/.test(store)],
  ['note/tile: 便签渲染成多条（note-row / note-add / note-del）', /note-row/.test(noteTile) && /note-add/.test(noteTile) && /note-del/.test(noteTile)],
  // ⑤ 实用工具箱
  ['toolbox/tile: 磁贴本体开独立窗口', /popup\.open\(\{\s*type:\s*'tools'/.test(toolboxTile)],
  ['css: popup-mode 隐藏应用内控制组（不与原生标题栏重复）', /body\.popup-mode \.modal \.win-ctrl\{[^}]*display:none/.test(css)],
  ['preload: winCtl.close（独立窗格应用内 × 关整窗）', /close:\s*\(\)\s*=>\s*ipcRenderer\.invoke\('win:close'\)/.test(preload)],
  ['main: win:close IPC', /ipcMain\.handle\('win:close'/.test(main)],
  ['winctl: bindPopupClose 已绑定', /bindPopupClose/.test(winctl)],
  // ⑥ 天气城市中文
  ['weather: 城市名按界面语言本地化（localityLanguage）', /localityLanguage/.test(weather) && /function localizedCity/.test(weather)],
  ['weather: 手动城市 geocoding 带语言参数', /language=' \+ geoLang\(\)/.test(code(weather))],

  // ---- v1.0.7b：真机取证时抓到的乱码 ----
  ['system.ps1: stdout 强制 UTF-8（不设的话歌名中文日文全乱码）', /Console\]::OutputEncoding\s*=\s*\[System\.Text\.Encoding\]::UTF8/.test(systemPs1)],
  ['main: runPS 解码兜底（UTF-8 失败按 GBK 再解一次）', /decodePSOutput/.test(main) && /TextDecoder\('gbk'\)/.test(main)],
  ['main: runPS 用 buffer 收 stdout（不能只靠 encoding:utf8）', /encoding:\s*'buffer'/.test(main)],

  // ---- v1.0.11：第七批实测反馈（磁贴交互 / 文件夹应用 / 音乐遥控+歌词 / 任务栏 / 磁盘 / 文案）----
  // ① 磁贴交互重构：正文完全放行，只有两条横条可拖
  ['registry: tileHTML 插入 .tile-move（底部中间移动横条）', /<div class="tile-move"/.test(registry)],
  ['css: .tile-move 有样式且 .tile 不再是 grab 光标', /\.tile-move\{/.test(css) && !/\.tile\{[^}]*cursor:\s*grab/.test(css)],
  ['desktop: bindDrag 只认 .tile-grip / .tile-move（正文放行）', /closest\('\.tile-grip'\)/.test(desktop) && /closest\('\.tile-move'\)/.test(desktop)],
  ['desktop: 位移阈值 3px（点一下不重排不写档）', /Math\.abs\(ev\.clientX - start\.mx\) > 3/.test(desktop)],
  ['desktop: 阈值在 move 里就挡住（否则磁贴会抖一下）', /const THRESHOLD = 3/.test(desktop) && /if \(!armed\)/.test(desktop)],
  // ② 文件夹磁贴：cover 视图也要渲染应用条目
  ['folder/tile: cover 视图渲染应用条目（fl-app）', /coverApps/.test(folderTile) && /fl-app/.test(folderTile)],
  ['folder/tile: 应用条目带 data-app 可点', /data-app=/.test(folderTile)],
  // ③ 音乐：虚拟媒体键兜底 + 在线歌词
  ['system.ps1: mediacmd 有虚拟媒体键兜底', /keybd_event/.test(systemPs1) && /VK_MEDIA|0xB0|0xAD/.test(systemPs1)],
  ['system.ps1: mediacmd 返回 method 字段（smtc / key）', /method\s*=/.test(systemPs1)],
  ['music/tile: 播放控制不再限定 source===\'smtc\'', /mediaCmd/.test(musicTile) && !/tr\.source === 'smtc'/.test(musicTile)],
  ['lyrics: 在线查歌词走 lrclib.net', /lrclib\.net/.test(lyrics)],
  ['index: CSP 放行 lrclib.net', /lrclib\.net/.test(index)],
  ['app: nowAt 近似播放位置（title 来源时）', /nowAt/.test(app) && /\(Date\.now\(\) - this\.nowAt\)/.test(app)],
  // ④ 任务栏：SlimTB 内置化，无对外下载入口
  ['index: 全透明标注「已内置」', /完全无压暗的透明 · 已内置/.test(index)],
  ['index: 不再有 TranslucentTB 下载按钮', !/id="tbTtbBtn"/.test(index) && !/获取 TranslucentTB/.test(index)],
  ['index: 全透明说明指向内置 SlimTB', /SlimTB 组件已随软件一起分发/.test(index)],
  ['panels: 无 translucenttb.dev 外链', !/translucenttb\.dev/.test(panels) && !/tbTtbBtn/.test(panels)],
  ['native: syncTaskbarClear 支持 force（点按钮能重新注入）', /syncTaskbarClear\(force = false\)/.test(native) && /force: !!force/.test(native)],
  ['native: 全透明档跳过材质 apply（注入不被 shell 重绘打断）', /const full = this\.tbStyle\(sh\.taskbar \|\| 'off'\) === 'full'/.test(native) && /if \(full\) \{[\s\S]{0,200}syncTaskbarClear\(force\)/.test(native)],
  ['main: clearrun 传 force 给 startClearWatcher', /startClearWatcher\(opts\.force === true\)/.test(main)],
  ['main: startClearWatcher force 绕过 slimActive 缓存', /function startClearWatcher\(force = false\)/.test(main) && /if \(slimActive && !force\) return true/.test(main)],
  // ⑤ 磁盘 / 常用目录
  ['system.ps1: disks 取 DriveType 2/3/4/5（含光驱）', /DriveType -in @\(2,3,4,5\)/.test(systemPs1)],
  ['system.ps1: disks 带 type 字段', /type\s*=\s*\[int\]/.test(systemPs1)],
  ['main: fs:drives 统一走 system.ps1 disks', /runPS\('system\.ps1', \['-Action', 'disks'\]/.test(main)],
  ['syslink/tile: 有 both 模式（磁盘 + 常用目录）', /pc-both/.test(syslinkTile) && /mode === 'both'/.test(syslinkTile)],
  ['filemgr: 侧边栏合并开关 fmSideMixed', /fmSideMixed/.test(filemgr)],
  // ⑥ 删除付费提示与不联网提示
  ['index: 关于页不再出现「付费软件」', !/付费软件/.test(index)],
  ['index: 关于页不再出现 Microsoft Store 购买句', !/在 Microsoft Store 完成购买/.test(index)],
  ['index: 设置侧栏不再写「仅天气磁贴联网」', !/仅天气磁贴联网/.test(index)],
  ['index: 隐私摘要提到两个联网场景', /lrclib\.net/.test(index)],
  ['i18n: 有歌词与磁盘相关新词条', /在线查歌词/.test(i18n) && /光驱/.test(i18n)],
  // ⑦ v1.0.13 小组件 / Win+D / 预设 / 全透明 / 单关闭
  ['taskbar.ps1: 写完广播 ImmersiveColorSet（改了立刻生效）', /Broadcast\('ImmersiveColorSet'\)/.test(code(taskbar))],
  ['taskbar.ps1: 广播走 WM_SETTINGCHANGE 且有回退', /SendMessageTimeout/.test(taskbar) && /0x1A/.test(taskbar)],
  ['taskbar.ps1: 写完读回校验 EnableTransparency', /Read-Back/.test(code(taskbar)) && /verified/.test(code(taskbar))],
  ['taskbar.ps1: 不再越权写系统强调色 ColorizationColor', !/Write-Reg \$PER 'ColorizationColor'/.test(code(taskbar).replace(/function Restore-Original[\s\S]*?\n\}/, ''))],
  ['taskbar.ps1: 不再写 DWM ColorizationColor', !/Write-Reg \$DWM 'Colorization/.test(code(taskbar))],
  ['taskbar.ps1: 档位映射含 opaque / translucent', /'opaque'\s*\{/.test(taskbar) && /'translucent'\s*\{/.test(taskbar)],
  ['taskbar.ps1: 触边隐藏 edgewatch 动作', /'edgewatch'/.test(taskbar) && /CursorY/.test(taskbar)],
  ['main: 触边隐藏进程 startEdgeWatcher / stopEdgeWatcher', /function startEdgeWatcher/.test(code(main)) && /function stopEdgeWatcher/.test(code(main))],
  ['main: 退出时把任务栏还回去', /stopEdgeWatcher\(true\)/.test(code(main))],
  ['main: 任务栏三档白名单', /TASKBAR_STYLES\s*=\s*\['opaque',\s*'translucent',\s*'full'\]/.test(code(main))],
  ['main: 旧档位名映射表', /TASKBAR_STYLE_ALIAS/.test(code(main))],
  ['native: 旧档位名映射 tbStyle', /tbStyle\(v\)/.test(code(native))],
  ['index: 任务栏三档按钮', /data-v="opaque"/.test(index) && /data-v="translucent"/.test(index) && /data-v="full"/.test(index)],
  ['index: 任务栏分区旧档位名按钮已移除', !/data-v="blur"/.test(tbSec) && !/data-v="acrylic"/.test(tbSec) && !/data-v="clear"/.test(tbSec)],
  ['index: 触边隐藏文案', /触边隐藏任务栏/.test(index)],
  ['store: 存档迁移到 shellV 3', /shellV < 3/.test(code(store))],
  ['panels: 全透明不再靠触边隐藏', !/tbAutoHide = \(sh\[k\] === 'full'\)/.test(code(panels))],
  ['pkg: 版本 ' + ROOT_VERSION, pkg.version === ROOT_VERSION],

  // ⑧ v1.0.14：SlimTB 整条全透明 + 退出不还原
  ['main: 托管 SlimTB（slimPaths / startClearWatcher / stopClearWatcher）', /function slimPaths/.test(code(main)) && /function startClearWatcher/.test(code(main)) && /function stopClearWatcher/.test(code(main))],
  ['main: 注入后强杀控制端保持透明', /p\.kill\(\)/.test(code(main)) && /slimCtrl/.test(code(main))],
  ['main: will-quit 退出不还原（stopClearWatcher(false)）', /stopClearWatcher\(false\)/.test(code(main))],
  ['main: 主动切档/reset 才还原（stopClearWatcher(true) 仍在 clearstop/reset）', /clearstop'\) \{ stopClearWatcher\(true\)/.test(code(main))],
  ['native: 全透明档走 clearrun 而非旧材质 watch', /clearrun/.test(code(native)) && /clearstop/.test(code(native))],
  ['native: native/** 已进包（desktop.ps1 / taskbar.ps1）', has('native/desktop.ps1') && has('native/taskbar.ps1')],
  ['组件: app.asar.unpacked/native/slimtb 含 SlimTB.exe + SlimTBTap.dll',
    fs.existsSync(path.join(UNPACKED, 'native', 'slimtb', 'SlimTB.exe')) &&
    fs.existsSync(path.join(UNPACKED, 'native', 'slimtb', 'SlimTBTap.dll'))],

  // ⑨ v1.0.15：文件夹磁贴双击 / 音乐律动 / 系统级桌面风格方案 / 仿macOS / 删经典模式 / 真小组件
  ['folder/tile: 双击应用不弹文件夹窗口（data-app 在 dblclick 里被拦）', /closest\('\[data-app\]'\)\)\s*\{\s*e\.stopPropagation\(\); e\.preventDefault\(\)/.test(code(folderTile)) && /closest\('\[data-app\]'\)\) return;/.test(code(folderTile))],
  ['folder/tile: 应用单击启动（v1.0.24 改为按启动中去重，不再吞双击）', /Folder\.launch\(app\)/.test(code(folderTile)) && /launchApp\._busy/.test(code(folderTile))],
  ['filetiles: addApp 真实目标读 r.target（非 r.real）', /real = r\.target \|\| ''/.test(code(filetiles))],
  ['music/tile: 律动特效四档', /\['bars', 'ripple', 'halo', 'spin'\]/.test(code(musicTile)) && /fx-\$\{fx\}/.test(code(musicTile))],
  ['tilemenu: 音乐磁贴律动特效选项', /musicFx/.test(code(tilemenu)) && /\{ v: 'ripple', n: '涟漪' \}/.test(code(tilemenu))],
  ['music/tile.css: 涟漪与光晕动画存在', /@keyframes tmRipple/.test(read('tiles/music/tile.css')) && /@keyframes tmHalo/.test(read('tiles/music/tile.css'))],
  ['css: 预设不再隐藏顶部菜单栏（按钮不再消失）', !/\[data-preset="win"\]\s*\.menubar\{[^}]*display:none/.test(code(css))],
  ['store: 内置方案含 system 系统级快照', /sch-macos/.test(code(store)) && /system: \{[^}]*winTheme:/.test(code(store)) && /lnSkin: 'glass'/.test(code(store))],
  ['store: 内置方案含桌面图标样式（desk）与 rev', /desk: \{ size: 'medium', spacing: 'wide'/.test(code(store)) && /rev: 3/.test(code(store))],
  ['store: 方案快照/应用包含 desk 字段', /desk: \{\s*size: s\.iconSize/.test(code(store)) && /sys\.desk/.test(code(store))],
  ['panels: 方案应用下发桌面图标样式', /applyDeskStyle/.test(code(panels)) && /Native\.applyDeskStyle\(/.test(code(panels))],
  ['native: 桌面图标样式写入接口', /applyDeskStyle\(/.test(code(native)) && /deskstylerestore/.test(code(native))],
  ['shell.ps1: 桌面图标样式 / 还原动作', /'deskstyle'/.test(shell) && /'deskstylerestore'/.test(shell) && /IconVerticalSpacing/.test(shell)],
  ['main: native:shell 支持 deskstyle', /action === 'deskstyle'/.test(code(main)) && /deskstylerestore/.test(code(main))],
  ['index: 设置侧栏有「桌面应用」栏目与分区', /data-sec="apps"/.test(index) && /id="deskAppsGrid"/.test(index) && /id="deskTileGrid"/.test(index)],
  ['index: 任务栏按钮可选仅图标 / 图标 + 标题', /data-shell="merge"/.test(index) && /仅图标/.test(index) && /图标 \+ 标题/.test(index)],
  ['panels: 桌面应用栏目渲染与点击', /renderDeskApps\(\)/.test(code(panels)) && /data-dapp-open/.test(code(panels)) && /data-dapp-tileadd/.test(code(panels))],
  ['store: applyScheme 恢复 system 字段', /sys\.winTheme/.test(code(store)) && /sys\.shell/.test(code(store))],
  ['panels: applySystemScheme 下发明暗/强调色/任务栏/开始菜单/右键/图标', /applySystemScheme/.test(code(panels)) && /applyWinTheme/.test(code(panels)) && /applyWinAccent/.test(code(panels)) && /applyContextMenu/.test(code(panels)) && /applyDesktopIcons/.test(code(panels)) && /applyStartMenuAll/.test(code(panels))],
  ['panels: 方案应用调用 applySystemScheme', /await this\.applySystemScheme\(sc\)/.test(code(panels))],
  ['index: 美化方案区说明切整个 Windows 桌面', /整个 Windows 桌面/.test(index)],
  ['index: 桌面磁贴使用模式已删除经典模式按钮', !/data-mode="inapp"/.test(index)],
  ['tilemenu: 「加入小组件」入口已删除', !/data-tp="widget"/.test(code(tilemenu)) && !/toggleWidget/.test(code(tilemenu))],
  ['widget: 自绘小组件面板宿主已删除', !has('js/core/widget.js')],
  ['widget: PWA 路线文件已删除（PWA/Edge 路线整体放弃）', !has('electron/widget-host.js') && !has('electron/widget-cards.js')],
  ['widget: MSIX 提供程序源码随包分发（WidgetProvider/）', fs.existsSync(path.join(UNPACKED, 'WidgetProvider', 'WidgetProvider.csproj'))
    && /com\.microsoft\.windows\.widgets/.test(readUnpacked('WidgetProvider/Package.appxmanifest'))],
  ['widget: 提供程序实现了 IWidgetProvider', /IWidgetProvider/.test(readUnpacked('WidgetProvider/WidgetProviderImpl.cs'))
    && /CoRegisterClassObject/.test(readUnpacked('WidgetProvider/Program.cs'))],
  ['widget: 清单注册了 comServer + appExtension 两处', /windows\.comServer/.test(readUnpacked('WidgetProvider/Package.appxmanifest'))
    && /windows\.appExtension/.test(readUnpacked('WidgetProvider/Package.appxmanifest'))],
  ['widget: 数据通道已接线（主进程写共享 JSON + 监听管道）',
    /widgetBoard:data/.test(code(main)) && /widget-data\.json/.test(read('electron/widget-bridge.js'))
    && /InfiniteDesk\.WidgetPipe/.test(read('electron/widget-bridge.js'))],
  ['widget: 渲染进程采集快照并推给主进程', has('js/core/widget-feed.js')
    && /WidgetFeed\.start/.test(code(read('js/core/app.js')))],
  ['widget: 设置页有「Windows 小组件板」区块', /wboardList/.test(index) && /wboardInstall/.test(index)],
  ['onboard: 开机引导已彻底移除', !/id="onboard"/.test(index) && !/\.onboard\{/.test(css)],

  // ⑩ v1.0.21：五套 Mac Dock 形态 / 图标美化 / 字体美化 / 磁贴统一风格 / 预设整包
  ['store: 仿 macOS 五套形态 + 原有 sch-mac 齐全', ['sch-mac', 'sch-macos', 'sch-mac-atrium', 'sch-mac-macdock', 'sch-mac-lume', 'sch-mac-nexus'].every(id => code(store).includes("id: '" + id + "'"))],
  ['store: 新 Mac 预设壁纸 / 图标 / 字体字段', /wall: 'atrium'/.test(code(store)) && /wall: 'macdock'/.test(code(store)) && /wall: 'lume'/.test(code(store)) && /wall: 'nexus'/.test(code(store)) && /shape: 'squircle'/.test(code(store)) && /font: \{ family:/.test(code(store))],
  ['store: 快照包含磁贴统一风格与本应用字体', /'tileStyle', 'tileShadow', 'tileBorder', 'tilePad', 'tileBlur', 'uiFont'/.test(code(store))],
  ['store: 快照 / 应用方案包含 icons 与 font', /icons: \{\s*arrow:/.test(code(store)) && /font: \{\s*family:/.test(code(store)) && /sys\.icons/.test(code(store)) && /sys\.font/.test(code(store))],
  ['store: 方案迁移深合并 icons / font（rev 3）', /icons: stale \? \{ \.\.\.\(d\.system\.icons/.test(code(store)) && /font: stale \? \{ \.\.\.\(d\.system\.font/.test(code(store))],
  ['store: 存档方案不覆盖内置方案', /!hit\.builtin/.test(code(store))],
  ['panels: 磁贴统一风格 applyTileLook / applyUiFont', /applyTileLook\(\)/.test(code(panels)) && /applyUiFont\(s\)/.test(code(panels)) && /dataset\.tilestyle/.test(code(panels)) && /dataset\.uifont/.test(code(panels))],
  ['panels: 图标 / 字体 / 磁贴美化页渲染与绑定', /paintIconLook\(\)/.test(code(panels)) && /paintFontLook\(\)/.test(code(panels)) && /paintTileLook\(\)/.test(code(panels)) && /bindLook\(\)/.test(code(panels))],
  ['panels: 图标美化调用去箭头 / 重绘 / 还原', /applyIconArrow/.test(code(panels)) && /applyIconRedraw/.test(code(panels)) && /restoreIconRedraw/.test(code(panels))],
  ['panels: 字体美化调用读取字体 / 应用 / 还原', /listFonts\(\)/.test(code(panels)) && /applyFont\(/.test(code(panels)) && /restoreFont\(\)/.test(code(panels))],
  ['panels: 方案应用下发图标与字体（icon-arrow / icon-redraw / font）', /icon-arrow/.test(code(panels)) && /icon-redraw/.test(code(panels)) && /Native\.applyFont\(/.test(code(panels))],
  ['panels: 预设页按 Mac 家族 / 经典 / 我的预设分组', /仿 macOS · Mac 家族/.test(panels) && /MAC_FAMILY/.test(code(panels)) && /我的预设/.test(panels)],
  ['native: 图标 / 字体美化桥接方法', /getIconLook\(\)/.test(code(native)) && /applyIconArrow\(/.test(code(native)) && /applyIconRedraw\(/.test(code(native)) && /listFonts\(\)/.test(code(native)) && /getFontState\(\)/.test(code(native)) && /applyFont\(/.test(code(native)) && /restoreFont\(\)/.test(code(native))],
  ['main: native:icons / native:fonts IPC 与壁纸映射', /ipcMain\.handle\('native:icons'/.test(code(main)) && /ipcMain\.handle\('native:fonts'/.test(code(main)) && /atrium: 'wall-atrium\.jpg'/.test(code(main)) && /nexus: 'wall-nexus\.jpg'/.test(code(main))],
  ['preload: system.icons / system.fonts 暴露', /icons: opts => ipcRenderer\.invoke\('native:icons'/.test(code(preload)) && /fonts: opts => ipcRenderer\.invoke\('native:fonts'/.test(code(preload))],
  ['native: icons.ps1 / fonts.ps1 随包分发', has('native/icons.ps1') && has('native/fonts.ps1')],
  ['native/icons.ps1: 去箭头 + 重绘 + 还原动作齐全', /'redraw'/.test(code(readUnpacked('native/icons.ps1'))) && /'arrow'/.test(code(readUnpacked('native/icons.ps1'))) && /Shell Icons/.test(readUnpacked('native/icons.ps1')) && /Resolve-IconSource \$sc \(\[string\]\$repo\.items\[\$key\]\)/.test(readUnpacked('native/icons.ps1'))],
  ['native/fonts.ps1: 写入 WindowMetrics / 平滑 / 备份还原', /'apply'/.test(code(readUnpacked('native/fonts.ps1'))) && /FontSmoothingType/.test(readUnpacked('native/fonts.ps1')) && /SPI_SETNONCLIENTMETRICS|0x2A|SetNonClientMetrics/.test(readUnpacked('native/fonts.ps1'))],
  ['assets: 四张新 Mac 壁纸随包', ['atrium', 'macdock', 'lume', 'nexus'].every(k => has('assets/schemes/wall-' + k + '.jpg'))],
  ['index: 设置侧栏新增 磁贴美化 / 图标美化 / 字体美化', /data-sec="tilelook"/.test(index) && /data-sec="iconlook"/.test(index) && /data-sec="fontlook"/.test(index)],
  ['index: 磁贴风格 / 图标外形 / 字体控件齐全', /id="tileStyleGrid"/.test(index) && /id="tileStylePrev"/.test(index) && /data-set="iconShape"/.test(index) && /data-set="iconPlate"/.test(index) && /id="fontFamilySel"/.test(index) && /data-set="uiFont"/.test(index)],
  ['index: 预设页「添加为预设」入口', /id="schemeSave">＋ 添加为预设/.test(index) && /id="schemeList"/.test(index)],
  ['css: 磁贴统一风格 / 界面字体 / 字体预览样式', /html\[data-tilestyle="liquid"\] \.tile/.test(css) && /html\[data-uifont\]/.test(css) && /\.font-prev\[data-smooth="grayscale"\]/.test(css)],

  // ⑪ v1.0.21 第二批：播放器全屏 / 本地视频文件夹 / 网络 VPN 磁贴 / 磁贴设计统一 / 内存优化
  ['video: 全屏目标是整窗 #vwin（不是画面区 #vidStage）', /const win = \$\('#vwin'\)/.test(code(video)) && /const target = win \|\| st/.test(code(video))],
  ['video: 全屏浮层类 vfs-top / vfs-bottom + 自动收起', /classList\.toggle\('vfs-top'/.test(code(video)) && /classList\.toggle\('vfs-bottom'/.test(code(video)) && /2600/.test(code(video))],
  ['css: 全屏浮层用原生 :fullscreen 伪类（不依赖 JS 挂 class）', /\.vwin:fullscreen/.test(css) && /\.vfs-top/.test(css) && /\.vfs-bottom/.test(css)],
  ['main: fs:pickdir / fs:scanvideos 原生目录与递归嗅探', /ipcMain\.handle\('fs:pickdir'/.test(main) && /ipcMain\.handle\('fs:scanvideos'/.test(main) && /showOpenDialog/.test(main)],
  ['preload: fs.pickDir / fs.scanVideos 桥接', /pickDir/.test(preload) && /scanVideos/.test(preload)],
  ['video: 视频文件夹增删改查齐备', /pickFolder/.test(code(video)) && /addFolders/.test(code(video)) && /rescanFolders/.test(code(video)) && /removeFolder/.test(code(video))],
  ['vpn: 后端模块随包分发', has('electron/vpn.js') && has('js/features/vpn.js') && has('tiles/vpn/tile.js') && has('tiles/vpn/tile.css')],
  ['vpn: native/vpn.ps1（系统代理）解包随包', hasUnpacked('native/vpn.ps1') && /InternetSetOption|ProxyEnable/.test(vpnPs1)],
  ['vpn: YAML 解析用 vendored js-yaml（不引 npm 依赖）', has('js/vendor/js-yaml.min.js') && /js-yaml/.test(vpnMain)],
  ['main: VPN 模块挂载 + 退出时停核心', /vpnModule/.test(main) && /stopCore\(\)/.test(code(main))],
  ['preload: VPN 桥 18 个方法', /vpn:/.test(preload) && /profileAdd/.test(preload) && /coreStart/.test(preload) && /sysProxySet/.test(preload)],
  ['vpn: 订阅链接 / yml 文件两种添加方式', /'url'/.test(code(vpnMain)) && /'file'/.test(code(vpnMain)) && /vpn:profiles:add/.test(code(vpnMain))],
  ['vpn: 核心探测 mihomo / clash / sing-box', /mihomo/.test(code(vpnMain)) && /clash/.test(code(vpnMain)) && /sing-box/.test(code(vpnMain)) && /clash-verge-service/.test(code(vpnMain))],
  ['vpn: controller API 只允许本机路径', /CONTROLLER_HOST = '127\.0\.0\.1'/.test(code(vpnMain)) && /CONTROLLER_PORT = 9097/.test(code(vpnMain)) && /external-controller/.test(code(vpnMain))],
  ['vpn: 窗口顶部有合规声明', /合法授权/.test(vpnFeat) && /法律法规/.test(vpnFeat)],
  ['vpn: 随包分发内置内核（extraFiles → resources/vpn-core）', fs.existsSync(path.join(path.dirname(p), 'vpn-core', 'mihomo.exe')) && fs.existsSync(path.join(path.dirname(p), 'vpn-core', 'LICENSE'))],
  ['vpn: 内核目录定位（打包态 resources / 开发态仓库根）', /process\.resourcesPath/.test(code(vpnMain)) && /'vpn-core'/.test(code(vpnMain))],
  ['vpn: 内置核心优先级最高并带 bundled 标记', /bundledCore\(\)/.test(code(vpnMain)) && /bundled: true/.test(code(vpnMain))],
  ['vpn: 启动前清残留 + 端口占用检查', /readStalePid/.test(code(vpnMain)) && /portBusy/.test(code(vpnMain)) && /pidAlive/.test(code(vpnMain))],
  ['vpn: 启动后等控制器真应答才算成功', /apiRequest\('GET', '\/version'/.test(code(vpnMain)) && /let ready = false/.test(code(vpnMain))],
  ['vpn: WebSocket 端点直接挡掉（不再永久挂起）', /isWebSocketPath/.test(code(vpnMain)) && /WS_ONLY_PATHS/.test(code(vpnMain))],
  ['vpn: 磁贴已注册并进磁贴库', /TileKit\.define\('vpn'/.test(code(vpnTile)) && /type: 'vpn'/.test(code(read('js/features/library.js')))],
  ['launcher: 两种皮肤的侧栏不再被隐藏', !/\.launcher\[data-skin="classic"\] \.ln-side\{[^}]*display\s*:\s*none/.test(css) && !/\.launcher\[data-skin="min"\] \.ln-side\{[^}]*display\s*:\s*none/.test(css)],
  ['css: 经典右键菜单恢复显示图标', !/\.ctxmenu\.classic \.ctx-item \.ic\{[^}]*display\s*:\s*none/.test(css)],
  ['store: 桌面预设变化时开始菜单皮肤回到跟随', /_presetSeen/.test(code(store)) && /lnSkin/.test(code(store))],
  ['css: 磁贴统一规格表（标题 / 副标题 / 角标 / 预留位）', /--tile-title-size/.test(css) && /--tile-sub-size/.test(css) && /--tile-badge-size/.test(css) && /--tile-dot-reserve/.test(css)],
  ['css: 磁贴统一规格真实作用于各磁贴样式表' + (TILE_PAD_BAD.length ? '（写死内边距: ' + TILE_PAD_BAD.map(k => k + '=' + TILE_PAD_ROOTS[k]).join(', ') + '）' : ''), TILE_PAD_BAD.length === 0 && /var\(--tile-pad\)/.test(code(read('tiles/bigfolder/tile.css')))],
  ['app: 内存优化 —— 看得见的磁贴才轮询', /function visibleTile\(/.test(code(app)) && /needMusic\(\)/.test(code(app))],
  ['widget-feed: 小组件板数据推送有 isActive 闸门', /isActive\(\)/.test(code(read('js/core/widget-feed.js')))],
  // ⑫ v1.0.22：VPN 窗格与磁贴重做 / 此电脑磁贴主题统一 / 启动与内存优化
  ['css: 此电脑磁贴改为主题玻璃面板（不再写死深蓝黑块）', /\.syslink-tile\{[^}]*background:\s*rgba\(255,\s*255,\s*255,\s*\.34\)/.test(css) && !/\.syslink-tile\{[^}]*#1E3A8A/.test(css)],
  ['css: 此电脑磁贴在夜色霓虹下切深色玻璃 + 浅色字', /html\[data-preset="neon"\] \.syslink-tile\{[^}]*rgba\(255,\s*255,\s*255,\s*\.06\)/.test(css) && /html\[data-preset="neon"\] \.syslink-tile b\{[^}]*#F3F0FA/.test(css)],
  ['vpn: 独立窗格两栏结构（侧栏 + 内容区 + 三分页 + 面包屑）', /class="vpn-side"/.test(vpnFeat) && /class="vpn-content"/.test(vpnFeat) && /data-vpn-crumb/.test(vpnFeat) && /data-pane="subs"/.test(vpnFeat) && /data-pane="nodes"/.test(vpnFeat) && /data-pane="core"/.test(vpnFeat)],
  ['vpn: 节点搜索与策略组空态过滤', /vpnNodeSearch/.test(vpnFeat) && /function applyNodeFilter/.test(vpnFeat) && /vpn-hide/.test(vpnFeat) && /data-search-empty/.test(vpnFeat)],
  ['vpn: 订阅卡片列表与当前徽章重绘', /class="vpn-item/.test(vpnFeat) && /vpn-item-ic/.test(vpnFeat) && /vpn-chip on/.test(vpnFeat)],
  ['vpn: 窗格样式（侧栏 / 卡片 / 分页入场动画）与磁贴状态点', /\.vpn-side\{/.test(read('tiles/vpn/tile.css')) && /\.vpn-card\{/.test(read('tiles/vpn/tile.css')) && /@keyframes vpnPaneIn/.test(read('tiles/vpn/tile.css')) && /\.vpn-badge::before/.test(read('tiles/vpn/tile.css')) && /\.tile\.t-vpn \.vpn-mode/.test(read('tiles/vpn/tile.css'))],
  ['app: 控制面板不再挂隐藏磁贴（只在桌面磁贴层挂一次）', /Panels\.applyAll\(\{ skipTiles: true \}\)/.test(code(app)) && /if \(isSurf\) Tiles\.mountAll\(\)/.test(code(app)) && /_realMountAll/.test(code(app))],
  ['registry: 隐藏宿主中的 mountAll 直接跳过（自测 force 显式放行）', /hiddenHost/.test(code(registry)) && /if \(hiddenHost && force !== true\) return;/.test(code(registry))],
  ['app: 首屏画廊延后渲染 + 时钟对齐整分钟', /deferGallery: true/.test(code(app)) && /deferGallery/.test(code(panels)) && /60000 - \(now\.getSeconds\(\)/.test(code(app)) && /function scheduleClock/.test(code(app))],
  ['panels: applyAccent 同步写 --accent-rgb（半透明强调色可用）', /--accent-rgb/.test(code(panels))],
  // ⑬ v1.0.23：文件管理器系统封面 / 内部文件原生右键
  ['native: 随包带上 Shell 缩略图宿主 thumbs.ps1', has('native/thumbs.ps1') && fs.existsSync(path.join(UNPACKED, 'native', 'thumbs.ps1'))],
  ['main: fs:thumb 取图 + 400 条 LRU + 并发去重 + 空闲回收', /ipcMain\.handle\('fs:thumb'/.test(code(main)) && /thumbCache\.size >= 400/.test(code(main)) && /thumbInflight\.has\(key\)/.test(code(main)) && /scheduleThumbIdle\(\)/.test(code(main))],
  ['preload: FS.thumb 桥接暴露给渲染进程', /thumb:\s*\(p, size\)/.test(code(preload))],
  ['filemgr: 每个文件都取系统封面（可见区懒加载 + 6 并发）', /data-thumb/.test(code(filemgr)) && /IntersectionObserver/.test(code(filemgr)) && /FS\.thumb\(p, 128\)/.test(code(filemgr)) && /const MAX = 6/.test(code(filemgr))],
  ['filemgr: 预览面板也显示系统封面', /thumb:\s*t\.data/.test(code(filemgr)) && /res\.thumb\s*\n\s*\?/.test(code(filemgr))],
  ['ctxmenu: 宿主就绪握手 + 打开时预热（消除首次约 1s 编译等待）', /\{"ready":true\}/.test(code(read('native/ctxmenu.ps1'))) && /opts\.warm === true/.test(code(main)) && /ctxMenu\(\{ warm: true \}\)/.test(code(filemgr))],
  ['ctxmenu: Shell 动词执行完再泵消息、最后才销毁宿主窗口', (() => { const s = code(read('native/ctxmenu.ps1')); return /Pump\(220\)/.test(s) && /InvokeCommand\(ref ici\)/.test(s) && s.indexOf('InvokeCommand(ref ici)') < s.indexOf('DestroyWindow(own)'); })()],
  // ⑭ v1.0.24：视频时间戳/缓存 / VPN yml / 系统打开方式 / 文件夹应用 / 磁贴刷新
  ['native: 随包带上文件关联宿主 fileassoc.ps1', has('native/fileassoc.ps1') && fs.existsSync(path.join(UNPACKED, 'native', 'fileassoc.ps1'))],
  ['main: 文件关联 IPC 仅登记打开方式（OpenWithProgids）', /ipcMain\.handle\('system:fileassoc'/.test(code(main)) && /OpenWithProgids/.test(code(read('native/fileassoc.ps1'))) && /SHChangeNotify/.test(code(read('native/fileassoc.ps1')))],
  ['preload + 设置面板: 系统打开方式可登记 / 撤销', /fileAssoc:/.test(code(preload)) && /data-fa=/.test(read('index.html'))],
  ['video: 进度写独立轻量 key（不再每次全量 Store.save）', /TIMESKEY = 'infinitedesk\.video\.times'/.test(code(read('js/features/video.js'))) && /localStorage\.setItem\(TIMESKEY/.test(code(read('js/features/video.js')))],
  ['video: 磁贴原地更新、不再整颗刷新', /notifyTiles\(\)\s*\{\s*this\.paintTile\(true\)/.test(code(read('js/features/video.js')))],
  ['app/surface: 跨窗口同步只在磁贴数据变化时重建', /tileSig/.test(code(app)) && /tileSig/.test(code(read('js/core/surface.js'))) && /sig === last/.test(code(app)) && /sig === last/.test(code(read('js/core/surface.js')))],
  ['apps/vpn: 桌面应用与深链都能打开 VPN 面板', /key === 'vpn' && global\.VPN/.test(code(read('js/features/apps.js'))) && /pop === 'vpn' && global\.VPN/.test(code(app))],
  ['vpn: yml 文件添加内容优先 + 文件对话框带 parent', /payload\.content/.test(code(read('electron/vpn.js'))) && /dialogOpts\.parent = parent/.test(code(read('electron/vpn.js')))],
  ['folder: 小文件夹磁贴有添加应用按钮且双击启动去抖', /data-f-addapp/.test(code(read('tiles/folder/tile.js'))) && /launchApp\._busy/.test(code(read('tiles/folder/tile.js')))],

  // ⑮ v1.0.25：透明磁贴风格 / 桌面磁贴顺滑拖动
  ['index: 材质风格有透明 clear 选项', /data-tilestyle="clear"/.test(index) && /透明/.test(index)],
  ['panels: 磁贴风格名称表含 clear', /clear: '透明'/.test(code(panels))],
  ['css: 透明磁贴 clear 材质（含桌面层专属弱化）', /html\[data-tilestyle="clear"\] \.tile/.test(css) && /html\.surface-mode\[data-tilestyle="clear"\] \.tile/.test(css) && /text-shadow/.test(css)],
  ['css: 拖动磁贴提升到合成层', /\.tile\.dragging\{[^}]*will-change: transform/.test(css)],
  ['desktop: 拖动用 transform 位移 + rAF 合并 + 缓存边界', /translate3d/.test(code(read('js/core/desktop.js'))) && /requestAnimationFrame/.test(code(read('js/core/desktop.js'))) && /const b = this\.bounds\(\)/.test(code(read('js/core/desktop.js')))],
  ['desktop: 参考线复用 hideGuides + guide 节点复用', /hideGuides\(\)/.test(code(read('js/core/desktop.js'))) && /layer\.querySelector\('.guide\.' \+ dir\)/.test(code(read('js/core/desktop.js')))],

  // ⑯ v1.0.26：反复刷新 / 左上角悬浮物 / 嵌入式透明 / 磁贴库一键方案
  ['tiles: 磁贴替换时统一解绑系统订阅', /function disposeTile/.test(code(read('tiles/registry.js'))) && /disposeTile\(old\)/.test(code(read('tiles/registry.js'))) && /__tileOff/.test(code(read('tiles/registry.js')))],
  ['quick: 专注模式订阅挂在磁贴节点上可退订', /el\.__tileOff = br0\.onFocusState/.test(code(read('tiles/quick/tile.js')))],
  ['weather: 天气订阅按磁贴节点解绑', /el\.__tileOff = off/.test(code(read('tiles/weather/tile.js')))],
  ['tiles: 全量挂载与单颗重绘都有防抖节流', /now - this\._lastMount < 80/.test(code(read('tiles/registry.js'))) && /now - \(this\._lastRefresh\[id\]/.test(code(read('tiles/registry.js')))],
  ['tilemenu: 归档探测重入一次性标记', /!this\._archiveProbe/.test(code(read('js/features/tilemenu.js'))) && /this\._archiveProbe = true/.test(code(read('js/features/tilemenu.js')))],
  ['index: 设置页图标不再误用 .tile 类', /look-hero-ic tilemat/.test(index) && !/look-hero-ic tile"/.test(index)],
  ['css: 桌面层嵌入式透明弱化内部小卡片', /html\.surface-mode\[data-tilestyle="clear"\] \.tile \.hub-cell/.test(css) && /box-shadow: inset 0 1px 0 rgba\(255,255,255,\.055\)/.test(css)],
  ['index: 磁贴库有一键预设方案四按钮', /id="tilePresetGrid"/.test(index) && /data-tilepreset="embed"/.test(index) && /data-tilepreset="frost"/.test(index)],
  ['panels: 一键方案方法与事件绑定', /applyTilePreset\(name\)/.test(code(panels)) && /b\.dataset\.tilepreset/.test(code(panels))],
  ['sync: 跨窗口同步签名含材质/阴影/边框/模糊', /tileShadow/.test(code(app)) && /tileBorder/.test(code(read('js/core/surface.js'))) && /tileBlur/.test(code(read('js/core/surface.js')))],

  // ⑰ v1.0.26 商店合规版：移除 unvirtualizedResources（政策 10.6.3）
  ['store: MSIX 清单不申请 unvirtualizedResources / 注册表虚拟化关闭', (() => {
    const mf = fs.readFileSync(path.join(ROOT, 'packaging', 'msix', 'AppxManifest.template.xml'), 'utf8').replace(/<!--[\s\S]*?-->/g, '');
    return !/unvirtualizedResources|RegistryWriteVirtualization/.test(mf) && /runFullTrust/.test(mf);
  })()],
  ['store: 构建脚本写入 store-edition.json 并校验清单', (() => {
    const b = fs.readFileSync(path.join(ROOT, 'tools', 'build-msix.js'), 'utf8');
    return /store-edition\.json/.test(b) && /unvirtualizedResources\|RegistryWriteVirtualization/.test(b);
  })()],
  ['store: 主进程拦截受限脚本并暴露 system:edition', /STORE_RESTRICTED_SCRIPTS/.test(code(read('electron/main.js'))) && /ipcMain\.handle\('system:edition'/.test(code(read('electron/main.js'))) && /edition: \(\) => ipcRenderer\.invoke\('system:edition'\)/.test(code(read('electron/preload.js')))],
  ['store: 设置页有商店版能力说明条', /id="storeEditionNote"/.test(index) && /store-edition/.test(css) && /storeEditionNote/.test(code(app))],
];
let bad = 0;
for (const [name, ok] of checks) {
  console.log((ok ? 'PASS · ' : 'FAIL · ') + name);
  if (!ok) bad++;
}
console.log(`${checks.length - bad}/${checks.length} 通过`);
process.exit(bad ? 1 : 0);
