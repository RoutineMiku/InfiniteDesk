/* tools/asar-verify.js — 校验打包产物 app.asar 里确实是修复后的代码
   必须用真 node 跑：Electron 的 asar 透明 fs 会让 @electron/asar 读不到原始字节。
   用法：vendor\node20\node-v20.18.1-win-x64\node.exe tools\asar-verify.js */
const asar = require('@electron/asar');
const path = require('path');
const fs = require('fs');
const ROOT = path.resolve(__dirname, '..');
const p = path.join(ROOT, 'dist', 'installer', 'win-unpacked', 'resources', 'app.asar');
const UNPACKED = path.join(ROOT, 'dist', 'installer', 'win-unpacked', 'resources', 'app.asar.unpacked');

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
  const A = stripComments('// Math.random()\nconst x = 1;');
  const B = stripComments('/* prompt( */\nconst y = 2;');
  const C = stripComments('const z = Math.random(); // prompt(');
  const D = stripComments("const u = 'https://a.b'; const v = 1;");
  const E = stripComments('const s = `a // b`; Math.random();');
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
  ['registry: 桌面层与小组件层恒用 #tiles（flow 只对控制面板）', /const layer = \(!isWidget && flow\) \? \$\('#wsTiles'\) : \$\('#tiles'\)/.test(registry) && /t\.widget === true/.test(registry)],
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
  ['index: 版本号 1.0.16', /InfiniteDesk 1\.0\.16/.test(index)],
  ['package: 版本号 1.0.16', pkg.version === '1.0.16'],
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
  ['pkg: 版本 1.0.16', pkg.version === '1.0.16'],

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
  ['folder/tile: 应用单击启动带去重', /lastLaunch/.test(code(folderTile)) && /now - lastLaunch < 350/.test(code(folderTile))],
  ['filetiles: addApp 真实目标读 r.target（非 r.real）', /real = r\.target \|\| ''/.test(code(filetiles))],
  ['music/tile: 律动特效四档', /\['bars', 'ripple', 'halo', 'spin'\]/.test(code(musicTile)) && /fx-\$\{fx\}/.test(code(musicTile))],
  ['tilemenu: 音乐磁贴律动特效选项', /musicFx/.test(code(tilemenu)) && /\{ v: 'ripple', n: '涟漪' \}/.test(code(tilemenu))],
  ['music/tile.css: 涟漪与光晕动画存在', /@keyframes tmRipple/.test(read('tiles/music/tile.css')) && /@keyframes tmHalo/.test(read('tiles/music/tile.css'))],
  ['css: 预设不再隐藏顶部菜单栏（按钮不再消失）', !/\[data-preset="win"\]\s*\.menubar\{[^}]*display:none/.test(code(css))],
  ['store: 内置方案含 system 系统级快照', /sch-macos/.test(code(store)) && /system: \{ winTheme:/.test(code(store)) && /lnSkin: 'glass'/.test(code(store))],
  ['store: applyScheme 恢复 system 字段', /sys\.winTheme/.test(code(store)) && /sys\.shell/.test(code(store))],
  ['panels: applySystemScheme 下发明暗/强调色/任务栏/开始菜单/右键/图标', /applySystemScheme/.test(code(panels)) && /applyWinTheme/.test(code(panels)) && /applyWinAccent/.test(code(panels)) && /applyContextMenu/.test(code(panels)) && /applyDesktopIcons/.test(code(panels)) && /applyStartMenuAll/.test(code(panels))],
  ['panels: 方案应用调用 applySystemScheme', /await this\.applySystemScheme\(sc\)/.test(code(panels))],
  ['index: 美化方案区说明切整个 Windows 桌面', /整个 Windows 桌面/.test(index)],
  ['index: 桌面磁贴使用模式已删除经典模式按钮', !/data-mode="inapp"/.test(index)],
  ['tilemenu: 加入小组件入口仍在', /data-tp="widget"/.test(code(tilemenu)) && /toggleWidget/.test(code(tilemenu))],
  ['widget: 面板有系统风格顶栏（标题 + 管理入口）', /buildHeader/.test(read('js/core/widget.js')) && /widget-topbar/.test(read('js/core/widget.js')) && /api\.openPanel/.test(read('js/core/widget.js'))],
  ['widget.css: 顶栏与流式网格样式存在', /\.widget-topbar/.test(css) && /html\.widget-mode #tiles/.test(css)],
  ['widget: 面板高度测量含顶栏', /bar\.offsetHeight/.test(read('js/core/widget.js'))]
];
let bad = 0;
for (const [name, ok] of checks) {
  console.log((ok ? 'PASS · ' : 'FAIL · ') + name);
  if (!ok) bad++;
}
console.log(`${checks.length - bad}/${checks.length} 通过`);
process.exit(bad ? 1 : 0);
