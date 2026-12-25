/* ============================================================
   Electron 主进程 — 把无限桌面装进独立窗口
   ============================================================ */
'use strict';

const { app, BrowserWindow, ipcMain, shell, screen, nativeTheme, Tray, Menu, nativeImage, dialog } = require('electron');
const path = require('path');
const fs = require('fs');
const fsp = require('fs/promises');
const os = require('os');
const { execFile, execFileSync, spawn } = require('child_process');

const APP_NAME = 'InfiniteDesk';

/* Windows 11 小组件板：主进程侧的数据通道（写共享 JSON + 监听提供程序的管道） */
const widgetBridge = require('./widget-bridge');

/* 视频壁纸要沉到桌面图标层下方：Chromium 的原生窗口遮挡检测会把这种窗口
   判成「完全被遮住」然后停止绘制（表现为桌面上只剩静态壁纸）。壁纸层必须
   一直画，所以关掉遮挡检测与后台节流。 */
app.commandLine.appendSwitch('disable-features', 'CalculateNativeWinOcclusion');
app.commandLine.appendSwitch('disable-backgrounding-occluded-windows');
app.commandLine.appendSwitch('disable-renderer-backgrounding');
/* native 脚本必须能被 PowerShell 直接读取：打包时 asarUnpack 到 app.asar.unpacked */
let NATIVE_DIR = path.join(__dirname, '..', 'native');
if (/app\.asar(?!\.unpacked)/.test(NATIVE_DIR)) {
  const unpacked = NATIVE_DIR.replace('app.asar', 'app.asar.unpacked');
  if (fs.existsSync(unpacked)) NATIVE_DIR = unpacked;
}
const PS = process.platform === 'win32' ? 'powershell.exe' : null;

/* Microsoft Store 版（MSIX）：不申请 unvirtualizedResources 受限能力（政策 10.6.3），
   因此 MSIX 默认会虚拟化 HKCU 写入。以下脚本的核心作用是修改真实 HKCU（任务栏 /
   开始菜单 / 明暗主题 / 强调色 / 桌面图标与右键菜单 / 输入法 / 文件关联 / 系统代理），
   在商店版里统一安全拦截，返回明确提示，避免静默失败或误导审核。
   桌面安装版与 GitHub 绿色版没有 store-edition.json，全部功能不受影响。 */
const STORE_EDITION = (() => {
  try { return fs.existsSync(path.join(__dirname, '..', 'store-edition.json')); }
  catch (e) { return false; }
})();
const STORE_RESTRICTED_SCRIPTS = new Set([
  'shell.ps1', 'taskbar.ps1', 'icons.ps1', 'ime.ps1',
  'fileassoc.ps1', 'vpn.ps1', 'startmenu.ps1'
]);
const STORE_RESTRICTED_MSG = 'Microsoft Store 版受商店策略限制，不支持修改系统外观/注册表设置；请从 GitHub 下载桌面安装版使用完整功能。';

/* 系统级能力只走三个受控的 PowerShell 脚本，参数在主进程里白名单校验 */
const TASKBAR_STYLES = ['opaque', 'translucent', 'full'];
/* v1.0.11 的旧档位名映射到 v1.0.12 重新定义的三档 */
const TASKBAR_STYLE_ALIAS = {
  off: 'opaque', opaque: 'opaque',
  blur: 'translucent', translucent: 'translucent',
  acrylic: 'translucent', accent: 'translucent', clear: 'translucent',
  full: 'full'
};
const SM_STYLES = ['system', 'acrylic', 'blur', 'clear', 'opaque'];
const SM_CORNERS = ['default', 'small', 'large', 'none'];
const SM_THEMES = ['auto', 'light', 'dark'];
const SHELL_KEYS = [
  'TaskbarAl', 'TaskbarSi', 'SearchboxTaskbarMode', 'TaskbarDa', 'TaskbarMn',
  /* 窗口合并：Win11 22H2+ 用 TaskbarGlomLevel，TaskbarMn 是 Win10 旧键。
     以前只认 TaskbarMn，而前端下发的是 TaskbarGlomLevel，配合下面的
     整批校验会让任务栏布局整组被拒（界面上还照常点亮）。两个都放行。 */
  'TaskbarGlomLevel',
  'ShowTaskViewButton', 'Start_IrisRecommendations', 'TaskbarEndTask',
  'Start_TrackProgs', 'Start_TrackDocs',
  /* 桌面图标与文件名显示 */
  'HideFileExt', 'HideProtectedFiles', 'AutoArrangeIcons', 'HideDesktopIcons'
];
const POWER_ACTIONS = ['shutdown', 'restart', 'sleep', 'lock', 'signout'];

/* PowerShell 的 stdout 编码：Windows 上默认走系统 OEM 代码页（中文机 GBK/936），
   主进程若直接按 UTF-8 解，中文/日文（歌名、文件名、错误信息）会整片变成乱码。
   所以先按 UTF-8 解；解出替换字符（U+FFFD）说明它其实是 GBK，再用 GBK 解一遍。
   脚本里已经显式设了 [Console]::OutputEncoding = UTF8，这里是兜底。 */
function decodePSOutput(buf) {
  const b = Buffer.isBuffer(buf) ? buf : Buffer.from(String(buf || ''), 'utf8');
  if (!b.length) return '';
  const s = b.toString('utf8');
  if (s.indexOf('\uFFFD') === -1) return s;
  try { return new TextDecoder('gbk').decode(b); } catch (e) { return s; }
}

function runPS(script, args = [], timeout = 12000) {
  return new Promise(resolve => {
    if (STORE_EDITION && STORE_RESTRICTED_SCRIPTS.has(script)) {
      return resolve({ ok: false, error: 'store-restricted', message: STORE_RESTRICTED_MSG });
    }
    if (!PS) return resolve({ ok: false, error: 'unsupported-platform' });
    const file = path.join(NATIVE_DIR, script);
    if (!fs.existsSync(file)) return resolve({ ok: false, error: 'missing-script' });
    execFile(PS, ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', file, ...args],
      { windowsHide: true, timeout, encoding: 'buffer', maxBuffer: 2 * 1024 * 1024 },
      (err, stdout, stderr) => {
        const lines = decodePSOutput(stdout).trim().split(/\r?\n/).filter(Boolean);
        for (let i = lines.length - 1; i >= 0; i--) {
          try { return resolve(JSON.parse(lines[i])); } catch (e) { /* 继续向上找 */ }
        }
        resolve({ ok: false, error: (err && err.message) || decodePSOutput(stderr).trim() || 'no-output' });
      });
  });
}

let win = null;

/* ============================================================
   桌面磁贴层
   ------------------------------------------------------------
   磁贴真正的位置是 Windows 桌面，不是应用窗口。应用窗口只当
   控制面板（挑磁贴、改设置、看效果），磁贴本身活在桌面上：
   另开一个透明无边框铺满屏幕的窗口，SetParent 进 Progman
   （桌面容器），于是磁贴就画在壁纸上了。
     · 空白处走鼠标穿透，桌面图标照常点、右键菜单照常出
     · 鼠标进到磁贴上才接管点击
     · explorer 重启会重建桌面窗口，watch 进程自动挂回去
   ============================================================ */
const surfFile = () => path.join(app.getPath('userData'), 'surface.json');
const INDEX_HTML = () => path.join(__dirname, '..', 'index.html');
/* --wall=<视频路径>：本次启动强制开启视频壁纸（主窗口 URL 会自动带上，surface 需手动附加） */
const WALL_ARG = (process.argv.find(a => a.startsWith('--wall=')) || '').slice(7);

let surf = null;
let surfCfg = { on: false };
/* 桌面层排查开关：--surfdebug 或环境变量 ID_DEBUG=1 都打诊断日志 */
const DBG_SURF = process.argv.includes('--surfdebug') || process.env.ID_DEBUG === '1';
/* 期望态：桌面上到底该不该有磁贴层。
   拆磁贴层要跑 PowerShell（异步），期间用户可能又加了磁贴；
   只看「窗口现在在不在」会漏掉这种竞态，导致磁贴还在、层却没了。 */
let surfDesired = false;
let surfWatch = null;
let surfHwnd = '0';
let surfPinned = false;
let quitting = false;

function loadSurfCfg() {
  try {
    const raw = JSON.parse(fs.readFileSync(surfFile(), 'utf8'));
    /* 默认开启：桌面上有磁贴就挂磁贴层；没有磁贴时由渲染进程自动收回 */
    return { on: raw.on !== false };
  } catch (e) { return { on: true }; }
}

function saveSurfCfg() {
  try { fs.writeFileSync(surfFile(), JSON.stringify(surfCfg), 'utf8'); } catch (e) { /* 忽略 */ }
}

/* getNativeWindowHandle 给的是 8/4 字节的小端指针，交给 PS 时用字符串避免精度丢失 */
function hwndOf(w) {
  try {
    const buf = w.getNativeWindowHandle();
    return buf.length >= 8 ? buf.readBigUInt64LE(0).toString() : String(buf.readUInt32LE(0));
  } catch (e) { return '0'; }
}

function surfState() {
  return { on: !!surfCfg.on, open: !!(surf && !surf.isDestroyed()), pinned: surfPinned, hwnd: surfHwnd };
}

function pushSurfState() {
  const st = surfState();
  for (const w of [win, surf]) {
    if (w && !w.isDestroyed()) { try { w.webContents.send('surface:state', st); } catch (e) { /* 忽略 */ } }
  }
}

function stopDeskWatch() {
  if (!surfWatch) return;
  const p = surfWatch;
  surfWatch = null;
  try { p.kill(); } catch (e) { /* 已退出 */ }
}

function startDeskWatch() {
  stopDeskWatch();
  if (!PS || !surfHwnd || surfHwnd === '0') return;
  const file = path.join(NATIVE_DIR, 'desktop.ps1');
  if (!fs.existsSync(file)) return;
  /* watch 每 200ms 检查一次：「显示桌面」(Win+D) 不会最小化磁贴层，
     但会把桌面（Progman）提到最前，磁贴层被压到桌面之下 ——
     AtDeskLevel 判定失败就立刻重挂，磁贴几乎无感恢复。 */
  const p = spawn(PS, ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', file,
    '-Action', 'watch', '-Hwnd', surfHwnd, '-Interval', '200'], { windowsHide: true });
  surfWatch = p;
  let buf = '';
  p.stdout.setEncoding('utf8');
  p.stdout.on('data', chunk => {
    buf += chunk;
    const lines = buf.split(/\r?\n/);
    buf = lines.pop() || '';
    for (const line of lines) {
      const t = line.trim();
      if (!t) continue;
      try {
        const msg = JSON.parse(t);
        if (msg.ev === 'repin') { surfPinned = true; pushSurfState(); }
        if (msg.ev === 'restore') { surfPinned = true; pushSurfState(); }
        if (msg.ev === 'closed') { surfPinned = false; stopDeskWatch(); pushSurfState(); }
      } catch (e) { /* 非 JSON 行忽略 */ }
    }
  });
  p.on('exit', () => { if (surfWatch === p) surfWatch = null; });
  p.on('error', () => { if (surfWatch === p) surfWatch = null; });
}

async function surfPin(on) {
  if (!surf || surf.isDestroyed()) return { ok: false, error: 'no-window' };
  const h = hwndOf(surf);
  if (h === '0') return { ok: false, error: 'no-hwnd' };
  surfHwnd = h;
  /* 落盘 HWND，诊断与外部工具可直接读取 */
  try {
    fs.writeFileSync(path.join(app.getPath('userData'), 'surface-hwnd.json'),
      JSON.stringify({ hwnd: h, on: !!on, at: Date.now() }), 'utf8');
  } catch (e) { /* 忽略 */ }
  /* 挂桌面：PowerShell 首次运行要现编 C#（Add-Type），冷机可能要 10s 以上，
     超时给足，别让磁贴层「窗口在、没挂上」。 */
  const r = await runPS('desktop.ps1', ['-Action', on ? 'pin' : 'unpin', '-Hwnd', h], 25000);
  surfPinned = !!(on && r && r.ok);
  if (surfPinned) startDeskWatch(); else stopDeskWatch();
  pushSurfState();
  return r;
}

/* 虚拟桌面范围：多显示器时铺满所有屏（磁贴可以拖到副屏上）。
   返回的 vx/vy 是主屏左上角相对虚拟桌面左上角的偏移，渲染层用它对齐坐标。 */
function virtualBounds() {
  const ds = screen.getAllDisplays();
  if (!ds.length) return { x: 0, y: 0, width: 1920, height: 1080, vx: 0, vy: 0 };
  const x = Math.min(...ds.map(d => d.bounds.x));
  const y = Math.min(...ds.map(d => d.bounds.y));
  const r = Math.max(...ds.map(d => d.bounds.x + d.bounds.width));
  const b = Math.max(...ds.map(d => d.bounds.y + d.bounds.height));
  const p = screen.getPrimaryDisplay().bounds;
  return { x, y, width: r - x, height: b - y, vx: p.x - x, vy: p.y - y };
}

function createSurface() {
  if (surf && !surf.isDestroyed()) return surf;
  const vb = virtualBounds();
  const b = vb;
  surf = new BrowserWindow({
    x: b.x, y: b.y, width: b.width, height: b.height,
    transparent: true,
    frame: false,
    hasShadow: false,
    resizable: false,
    movable: false,
    minimizable: false,
    maximizable: false,
    fullscreenable: false,
    skipTaskbar: true,
    show: false,
    backgroundColor: '#00000000',
    title: 'InfiniteDesk 桌面磁贴',
    icon: path.join(__dirname, '..', 'brand', 'infinitedesk-256.png'),
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      spellcheck: false,
      backgroundThrottling: false
    }
  });

  surf.setMenuBarVisibility(false);
  /* 默认整屏穿透：鼠标不在磁贴上时，点击直接落到桌面图标上 */
  try { surf.setIgnoreMouseEvents(true, { forward: true }); } catch (e) { /* 老系统忽略 */ }
  surf.loadFile(INDEX_HTML(), { search: 'surface=1&vx=' + vb.vx + '&vy=' + vb.vy + (WALL_ARG ? '&wall=' + encodeURIComponent(WALL_ARG) : '') });

  surf.once('ready-to-show', async () => {
    surf.showInactive();
    await new Promise(r => setTimeout(r, 240));
    /* Electron 会按工作区收一遍尺寸，桌面层要盖到任务栏下面去，这里再顶一次 */
    try { surf.setBounds({ x: b.x, y: b.y, width: b.width, height: b.height }); } catch (e) { /* 忽略 */ }
    await new Promise(r => setTimeout(r, 120));
    let r = await surfPin(true);
    /* 冷启动时 PowerShell 首次编译 Add-Type 可能超时，挂桌面失败就再试一次：
       否则磁贴层窗口活着但没挂到桌面，用户看到的就是「磁贴不见了」。 */
    if (!r || !r.ok) {
      await new Promise(res => setTimeout(res, 900));
      if (surf && !surf.isDestroyed()) r = await surfPin(true);
    }
    if (DBG_SURF) {
      console.log('[surface] pin ' + JSON.stringify(r));
      console.log('[surface] state ' + JSON.stringify(surfState())
        + ' visible=' + (surf && !surf.isDestroyed() ? surf.isVisible() : 'n/a'));
    }
  });

  surf.on('closed', () => {
    stopDeskWatch();
    surf = null;
    surfPinned = false;
    pushSurfState();
  });

  /* 磁贴层窗口被意外激活（点击/弹层抢焦点）时会被顶到最前，
     像浮窗盖住其它应用——焦点事件后马上失焦并把 Z 序压回桌面正上方。
     之前只排了 500ms 后的重挂，窗口在那之前仍是激活态：点击磁贴弹出的
     toast 提示就跟着这层透明窗口浮在了别的应用上面。现在先 blur，
     再尽快重挂，提示始终留在桌面层。 */
  let repinTimer = null;
  const scheduleRepin = (delay = 500) => {
    clearTimeout(repinTimer);
    repinTimer = setTimeout(() => {
      if (!surf || surf.isDestroyed() || !surfPinned) return;
      const h = hwndOf(surf);
      if (h === '0') return;
      surfHwnd = h;
      runPS('desktop.ps1', ['-Action', 'pin', '-Hwnd', h], 20000).catch(() => {});
    }, delay);
  };
  const releaseFocus = () => {
    try { if (surf && !surf.isDestroyed() && surf.isFocused()) surf.blur(); } catch (e) { /* 忽略 */ }
    scheduleRepin(60);
  };
  /* Win+D /「显示桌面」按钮会把磁贴层最小化或隐藏：
     minimize 事件立即还原（0.08s），desktop.ps1 watch 300ms 再兜底。 */
  surf.on('minimize', () => {
    setTimeout(() => {
      try {
        if (surf && !surf.isDestroyed() && surf.isMinimized()) surf.restore();
      } catch (e) { /* 忽略 */ }
      scheduleRepin();
    }, 80);
  });
  surf.on('focus', releaseFocus);
  surf.on('show', () => scheduleRepin(500));
  surf.on('restore', () => scheduleRepin(500));

  surf.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:\/\//i.test(url)) shell.openExternal(url);
    return { action: 'deny' };
  });

  /* 截图校验：--surfshot=<png> */
  const shot = process.argv.find(a => a.startsWith('--surfshot='));
  if (shot) {
    const delay = Number((process.argv.find(a => a.startsWith('--shotdelay=')) || '').slice(12)) || 3200;
    surf.webContents.once('did-finish-load', () => {
      setTimeout(async () => {
        try {
          const st = await surf.webContents.executeJavaScript(`(() => {
            const v = document.querySelector('#wpVideo');
            return { video: v ? { src: (v.currentSrc || v.src || '').slice(-60), paused: v.paused, t: Math.round(v.currentTime * 100) / 100, readyState: v.readyState, err: v.error && v.error.code || null } : null,
                     wall: !!document.querySelector('.wallpaper'), wallDisplay: document.querySelector('.wallpaper') ? getComputedStyle(document.querySelector('.wallpaper')).display : null };
          })()`, true);
          console.log('SURF-STATE ' + JSON.stringify(st));
          const img = await surf.webContents.capturePage();
          fs.writeFileSync(shot.slice(11), img.toPNG());
        } catch (e) { console.log('SURF-SHOT-ERR ' + e); }
        quitting = true;
        app.quit();
      }, delay);
    });
  }

  return surf;
}

/* ---------- 独立壁纸窗口（Wallpaper Engine 方式） ----------
   视频壁纸不放在磁贴层窗口里：那层为了磁贴必须透明，透明合成慢，
   而且整层压在桌面图标上面，视频会挡住图标，完全没有"桌面背景"的感觉。
   壁纸层是独立的不透明窗口，wallpin 到 Progman 图标层下方的 WorkerW：
   图标照常显示在视频上面，合成走 GPU 快速路径，和 Wallpaper Engine 同构。 */
let wall = null;
let wallRepinT = null;

/* 把壁纸窗口压到桌面最底层：优先 wallparent（成为桌面窗口的子窗口、沉到图标层
   下方，真正的桌面背景）；个别系统拒绝重新父化时退回 wallpin（WorkerW 上方）。 */
async function pinWall(h) {
  try {
    const r = await runPS('desktop.ps1', ['-Action', 'wallparent', '-Hwnd', h], 12000);
    if (r && r.ok) return 'parent';
  } catch (e) { /* 落回 Z 序方案 */ }
  const args = ['-Action', 'wallpin', '-Hwnd', h];
  const above = (surf && !surf.isDestroyed()) ? hwndOf(surf) : '0';
  if (above !== '0') args.push('-AboveHwnd', above);
  try { await runPS('desktop.ps1', args, 12000); } catch (e) { /* 忽略 */ }
  return 'pin';
}

function createWall(wallPath) {
  if (wall && !wall.isDestroyed()) return wall;
  /* 多显示器：视频壁纸也铺满整个虚拟桌面（单屏时与主屏完全一致） */
  const b = virtualBounds();
  wall = new BrowserWindow({
    x: b.x, y: b.y, width: b.width, height: b.height,
    transparent: false,
    frame: false,
    hasShadow: false,
    resizable: false,
    movable: false,
    minimizable: false,
    maximizable: false,
    fullscreenable: false,
    skipTaskbar: true,
    show: false,
    backgroundColor: '#000000',
    title: 'InfiniteDesk 桌面壁纸',
    icon: path.join(__dirname, '..', 'brand', 'infinitedesk-256.png'),
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      spellcheck: false,
      backgroundThrottling: false
    }
  });
  wall.setMenuBarVisibility(false);
  /* 壁纸层永不接鼠标：点击全部落到桌面图标上（真·背景） */
  try { wall.setIgnoreMouseEvents(true); } catch (e) { /* 老系统忽略 */ }
  const q = 'wallplayer=1' + (wallPath ? '&wall=' + encodeURIComponent(wallPath) : '');
  wall.loadFile(INDEX_HTML(), { search: q });
  wall.once('ready-to-show', () => {
    wall.showInactive();
    setTimeout(async () => {
      const h = hwndOf(wall);
      if (h === '0') return;
      await pinWall(h);
    }, 300);
    /* explorer 重启 / 显示桌面会打乱 Z 序，低频兜底重挂 */
    clearInterval(wallRepinT);
    wallRepinT = setInterval(() => {
      if (!wall || wall.isDestroyed()) return;
      const h = hwndOf(wall);
      if (h === '0') return;
      pinWall(h).catch(() => {});
    }, 12000);
  });
  wall.on('closed', () => { clearInterval(wallRepinT); wall = null; });

  /* 截图校验：--wallshot=<png>（抓壁纸层渲染内容） */
  const wshot = process.argv.find(a => a.startsWith('--wallshot='));
  if (wshot) {
    const delay = Number((process.argv.find(a => a.startsWith('--shotdelay=')) || '').slice(12)) || 4200;
    wall.webContents.once('did-finish-load', () => {
      setTimeout(async () => {
        try {
          const st = await wall.webContents.executeJavaScript(`(() => {
            const v = document.querySelector('#wpVideo');
            return { video: v ? { src: (v.currentSrc || v.src || '').slice(-60), paused: v.paused, t: Math.round(v.currentTime * 100) / 100, readyState: v.readyState, err: v.error && v.error.code || null } : null,
                     wallplayer: document.documentElement.className };
          })()`);
          console.log('WALL-STATE ' + JSON.stringify(st));
          const img = await wall.webContents.capturePage();
          fs.writeFileSync(wshot.slice(11), img.toPNG());
        } catch (e) { console.log('WALL-SHOT-ERR ' + e); }
        quitting = true;
        app.quit();
      }, delay);
    });
  }
  return wall;
}

function destroyWall() {
  clearInterval(wallRepinT);
  if (wall && !wall.isDestroyed()) { wall.destroy(); }
  wall = null;
}

/* ---------- 夜间护眼：暖色滤镜浮层 ----------
   Windows 的「夜间模式」状态藏在 CloudStore 二进制 blob 里，本机实测写入不生效；
   显卡伽马表在部分驱动上被忽略（实测 SetDeviceGammaRamp 返回成功但画面不变）。
   能稳定生效、又随时可逆的做法是一层整屏暖色浮层：不接管鼠标、不进任务栏、
   不抢焦点，关掉即恢复。 */
let eyeWin = null;
const EYE_ALPHA = { 1: 0.06, 2: 0.10, 3: 0.15 };

function eyePage(level) {
  const a = EYE_ALPHA[level] || EYE_ALPHA[2];
  return 'data:text/html;charset=utf-8,' + encodeURIComponent(
    '<!doctype html><meta charset="utf-8"><style>html,body{margin:0;height:100%;overflow:hidden;background:transparent}'
    + 'body::after{content:"";position:fixed;inset:0;background:rgba(255,146,42,' + a + ')}</style>');
}

function setEyeCare(on, level) {
  const lv = Math.max(1, Math.min(3, +level || 2));
  if (!on) {
    if (eyeWin && !eyeWin.isDestroyed()) eyeWin.destroy();
    eyeWin = null;
    return { ok: true, on: false, level: lv };
  }
  if (eyeWin && !eyeWin.isDestroyed()) {
    eyeWin.loadURL(eyePage(lv)).catch(() => {});
    return { ok: true, on: true, level: lv };
  }
  const b = virtualBounds();
  eyeWin = new BrowserWindow({
    x: b.x, y: b.y, width: b.width, height: b.height,
    transparent: true, frame: false, hasShadow: false, resizable: false,
    movable: false, minimizable: false, maximizable: false, fullscreenable: false,
    skipTaskbar: true, focusable: false, show: false,
    backgroundColor: '#00000000',
    title: 'InfiniteDesk 护眼滤镜',
    webPreferences: { contextIsolation: true, nodeIntegration: false, sandbox: true }
  });
  eyeWin.setIgnoreMouseEvents(true);
  eyeWin.setAlwaysOnTop(true, 'screen-saver');
  try { eyeWin.setVisibleOnAllWorkspaces(true); } catch (e) { /* 忽略 */ }
  eyeWin.loadURL(eyePage(lv)).catch(() => {});
  eyeWin.once('ready-to-show', () => { if (eyeWin && !eyeWin.isDestroyed()) eyeWin.showInactive(); });
  eyeWin.on('closed', () => { eyeWin = null; });
  return { ok: true, on: true, level: lv };
}

async function setSurface(on) {
  surfCfg.on = !!on;
  if (surfCfg.on) {
    if (win && !win.isDestroyed() && win.isVisible()) win.hide();
    createSurface();
  } else {
    stopDeskWatch();
    if (surf && !surf.isDestroyed()) {
      await surfPin(false);
      surf.destroy();
      surf = null;
    }
    surfPinned = false;
  }
  refreshTray();
  pushSurfState();
  return surfState();
}

function showPanel(panel) {
  /* 独立功能窗格（视频播放 / 文件管理器 / 解压缩 / 工具箱 / 垃圾箱）：
     桌面磁贴、桌面图标、托盘快捷入口都直接开自己的窗格，不再拉起整个控制面板 */
  if (panel && POPUP_TYPES[panel]) {
    createPopup({ type: panel });
    return;
  }
  if (!win || win.isDestroyed()) createWindow();
  if (!win) return;
  if (win.isMinimized()) win.restore();
  win.show();
  win.focus();
  if (panel) {
    const send = () => { try { win.webContents.send('panel:open', panel); } catch (e) { /* 忽略 */ } };
    if (win.webContents.isLoading()) win.webContents.once('did-finish-load', send);
    else send();
  }
}

/* ---------- 托盘：磁贴层随磁贴自动开关，托盘只留恢复与入口 ---------- */
let tray = null;

function refreshTray() {
  if (!tray) return;
  tray.setContextMenu(Menu.buildFromTemplate([
    { label: '打开控制面板', click: () => showPanel() },
    { type: 'separator' },
    {
      label: '重新挂回桌面', enabled: !!(surf && !surf.isDestroyed()),
      click: async () => { await surfPin(true); }
    },
    { type: 'separator' },
    { label: '退出无限桌面', click: () => { quitting = true; app.quit(); } }
  ]));
}

function createTray() {
  if (tray) return;
  try {
    const p = path.join(__dirname, '..', 'brand', 'infinitedesk-256.png');
    const img = fs.existsSync(p) ? nativeImage.createFromPath(p).resize({ width: 16, height: 16 }) : nativeImage.createEmpty();
    tray = new Tray(img);
    tray.setToolTip('无限桌面 · 磁贴在桌面上');
    refreshTray();
    tray.on('click', () => showPanel());
    tray.on('double-click', () => showPanel());
  } catch (e) { tray = null; }
}

/* ---------- 窗口位置记忆 ---------- */
const stateFile = () => path.join(app.getPath('userData'), 'window-state.json');

function loadState() {
  try {
    const raw = JSON.parse(fs.readFileSync(stateFile(), 'utf8'));
    if (typeof raw.width === 'number' && raw.width > 400) return raw;
  } catch (e) { /* 首次运行 */ }
  return null;
}

function saveState() {
  if (!win || win.isDestroyed()) return;
  try {
    fs.writeFileSync(stateFile(), JSON.stringify(win.getNormalBounds()), 'utf8');
  } catch (e) { /* 忽略写入失败 */ }
}

/* ---------- 主窗口 ---------- */
function createWindow() {
  const st = loadState();
  const area = screen.getPrimaryDisplay().workAreaSize;
  const width = Math.min(st ? st.width : 1440, area.width);
  const height = Math.min(st ? st.height : 920, area.height);

  win = new BrowserWindow({
    width,
    height,
    x: st ? st.x : undefined,
    y: st ? st.y : undefined,
    minWidth: 1080,
    minHeight: 680,
    show: false,
    backgroundColor: '#141026',
    autoHideMenuBar: true,
    /* 无边框：原生标题栏和顶部菜单栏合成一行（菜单栏自己画窗口按钮）。
       thickFrame 默认开启，缩放边框 / 投影 / Aero Snap 都还在。 */
    frame: false,
    icon: path.join(__dirname, '..', 'brand', 'infinitedesk-256.png'),
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      spellcheck: false,
      backgroundThrottling: false
    }
  });

  win.setMenuBarVisibility(false);
  /* 打开即铺满：控制面板最大化，不做不伦不类的悬浮小窗
     （getNormalBounds 仍记录还原尺寸，取消最大化后回到原位） */
  win.maximize();
  /* 无边框后窗口按钮由渲染层画，最大化状态要主动推过去换图标 */
  const pushWinState = () => {
    if (!win || win.isDestroyed()) return;
    try {
      win.webContents.send('win:state', {
        maximized: win.isMaximized(), fullscreen: win.isFullScreen()
      });
    } catch (e) { /* 窗口正在销毁 */ }
  };
  ['maximize', 'unmaximize', 'enter-full-screen', 'leave-full-screen', 'restore'].forEach(ev => win.on(ev, pushWinState));
  win.webContents.on('did-finish-load', pushWinState);
  if (process.argv.includes('--logconsole')) {
    win.webContents.on('console-message', (_e, level, message, line, sourceId) => {
      console.log(`[renderer:${level}] ${message} (${sourceId}:${line})`);
    });
  }
  /* 支持 InfiniteDesk.exe --panel=fm&path=D:\  直接打开某个窗口（调试与快捷方式复用） */
  const argvQuery = process.argv
    .filter(a => /^--[a-z]+=/.test(a) && !a.startsWith('--shot='))
    .map(a => a.slice(2))
    .join('&');
  win.loadFile(path.join(__dirname, '..', 'index.html'),
    argvQuery ? { search: argvQuery } : undefined);

  /* 截图校验：--mainshot=<png>（抓主窗口渲染内容，界面验证用） */
  const mshot = process.argv.find(a => a.startsWith('--mainshot='));
  if (mshot) {
    const mdelay = Number((process.argv.find(a => a.startsWith('--shotdelay=')) || '').slice(12)) || 4500;
    win.webContents.once('did-finish-load', () => {
      setTimeout(async () => {
        try {
          const img = await win.webContents.capturePage();
          fs.writeFileSync(mshot.slice(11), img.toPNG());
          console.log('MAIN-SHOT saved');
        } catch (e) { console.log('MAIN-SHOT-ERR ' + e); }
        quitting = true;
        app.quit();
      }, mdelay);
    });
  }

  /* 开机自启（--hidden）时不弹窗口：托盘常驻，磁贴层照常恢复 */
  const startHidden = process.argv.includes('--hidden');
  win.once('ready-to-show', () => { if (!startHidden) win.show(); });

  /* 自动化截图：--shot=<png 路径>，截完自动退出（构建校验用） */
  const shotArg = process.argv.find(a => a.startsWith('--shot='));
  const shotDelay = Number((process.argv.find(a => a.startsWith('--shotdelay=')) || '').slice(12)) || 2200;
  if (shotArg) {
    win.webContents.once('did-finish-load', () => {
      setTimeout(async () => {
        try {
          const img = await win.webContents.capturePage();
          fs.writeFileSync(shotArg.slice(7), img.toPNG());
        } catch (e) { /* 忽略 */ }
        app.quit();
      }, shotDelay);
    });
  }

  win.on('close', e => {
    saveState();
    /* 桌面层开着的时候，关窗口只是收起控制面板，磁贴继续留在桌面上 */
    if (surfCfg.on && !quitting) {
      e.preventDefault();
      win.hide();
    }
  });
  win.on('closed', () => { win = null; });

  /* 外链一律交给系统浏览器，应用内不允许跳走 */
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:\/\//i.test(url)) shell.openExternal(url);
    return { action: 'deny' };
  });
  win.webContents.on('will-navigate', (e, url) => {
    if (!url.startsWith('file://')) {
      e.preventDefault();
      if (/^https?:\/\//i.test(url)) shell.openExternal(url);
    }
  });

  /* F11 全屏、Ctrl+Shift+I 开发者工具（仅开发时） */
  win.webContents.on('before-input-event', (e, input) => {
    if (input.type !== 'keyDown') return;
    if (input.key === 'F11') {
      win.setFullScreen(!win.isFullScreen());
      e.preventDefault();
    }
    if (!app.isPackaged && input.control && input.shift && input.key.toLowerCase() === 'i') {
      win.webContents.toggleDevTools();
      e.preventDefault();
    }
  });
}

/* ---------- 独立功能窗格：磁贴点击打开单独小窗，不拉起整个控制面板 ---------- */
ipcMain.handle('win:close', (e) => {
  try {
    const w = BrowserWindow.fromWebContents(e.sender);
    if (w && !w.isDestroyed()) w.close();
    return true;
  } catch (err) {
    return false;
  }
});

const POPUP_TYPES = {
  fm: [1080, 680, '文件管理器'],
  archive: [720, 600, '解压缩'],
  tools: [780, 620, '实用工具箱'],
  trash: [760, 580, '垃圾箱'],
  video: [1200, 760, '视频播放'],
  /* v1.0.21：网络 VPN 独立窗格 */
  vpn: [1000, 720, '网络 VPN']
};

function popupOptsFromArgv(argv) {
  const get = k => {
    const a = (argv || []).find(x => typeof x === 'string' && x.startsWith('--' + k + '='));
    return a ? a.slice(k.length + 3) : null;
  };
  const type = get('popup');
  return type ? { type, path: get('path'), tool: get('tool') } : null;
}

const POPUP_WINS = new Map();

function createPopup(opts = {}) {
  const type = POPUP_TYPES[opts.type] ? opts.type : 'fm';
  const [w, h, title] = POPUP_TYPES[type];
  /* 同一种功能窗格只留一个：再次点桌面磁贴 / 桌面图标时把已有窗口叫到前面，
     不再叠出第二个视频窗口（两个播放器抢同一份播放状态） */
  const old = POPUP_WINS.get(type);
  if (old && !old.isDestroyed()) {
    try {
      if (old.isMinimized()) old.restore();
      old.show();
      old.focus();
    } catch (e) { /* 忽略 */ }
    return old;
  }
  const pw = new BrowserWindow({
    width: w,
    height: h,
    minWidth: 560,
    minHeight: 380,
    show: false,
    autoHideMenuBar: true,
    backgroundColor: type === 'video' ? '#0B0918' : (type === 'vpn' ? '#F3F4FF' : '#141026'),
    title: title + ' · InfiniteDesk',
    icon: path.join(__dirname, '..', 'brand', 'infinitedesk-256.png'),
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      spellcheck: false,
      backgroundThrottling: false
    }
  });
  pw.setMenuBarVisibility(false);
  if (process.argv.includes('--logconsole')) {
    pw.webContents.on('console-message', (_e, level, message, line, sourceId) => {
      console.log(`[popup:${level}] ${message} (${sourceId}:${line})`);
    });
  }
  const q = new URLSearchParams({ popup: type });
  if (opts.path) q.set('path', String(opts.path));
  if (opts.tool) q.set('tool', String(opts.tool));
  pw.loadFile(INDEX_HTML(), { search: q.toString() });
  pw.once('ready-to-show', () => pw.show());
  POPUP_WINS.set(type, pw);
  pw.on('closed', () => { if (POPUP_WINS.get(type) === pw) POPUP_WINS.delete(type); });

  /* 截图校验：--popupshot=<png>（抓 popup 渲染进程内容） */
  const pshot = process.argv.find(a => a.startsWith('--popupshot='));
  if (pshot) {
    const delay = Number((process.argv.find(a => a.startsWith('--shotdelay=')) || '').slice(12)) || 3200;
    pw.webContents.once('did-finish-load', () => {
      setTimeout(async () => {
        try {
          const img = await pw.webContents.capturePage();
          fs.writeFileSync(pshot.slice(12), img.toPNG());
        } catch (e) { /* 忽略 */ }
        quitting = true;
        app.quit();
      }, delay);
    });
  }
  return pw;
}

ipcMain.handle('wall:set', (_e, on, wallPath) => {
  if (on) {
    const p = typeof wallPath === 'string' ? wallPath.slice(0, 2048) : '';
    createWall(p);
    return { ok: true, on: true };
  }
  destroyWall();
  return { ok: true, on: false };
});

ipcMain.handle('popup:open', (_e, opts = {}) => {
  if (!opts || typeof opts.type !== 'string' || !POPUP_TYPES[opts.type]) return false;
  if (opts.path && (typeof opts.path !== 'string' || opts.path.length > 4096)) return false;
  createPopup({ type: opts.type, path: opts.path || null, tool: opts.tool || null });
  return true;
});

/* ---------- 单实例 ---------- */
if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  /* 桌面快捷方式 / 磁贴点击带的 --panel=fm --path=… 参数：
     单实例下第二个进程退出，参数转发给控制面板直接打开。 */
  const argvToQuery = argv => argv
    .filter(a => /^--[a-z]+=/.test(a) && !a.startsWith('--shot='))
    .map(a => a.slice(2))
    .join('&');

  app.on('second-instance', (_e, argv) => {
    /* 桌面快捷方式 / 磁贴带的 --popup=fm --path=…：开独立窗格，不拉起主窗口 */
    const popts = popupOptsFromArgv(argv || []);
    if (popts) { createPopup(popts); return; }
    if (win) {
      if (win.isMinimized()) win.restore();
      win.show();
      win.focus();
      const qs = argvToQuery(argv || []);
      if (qs) {
        const send = () => { try { win.webContents.send('deeplink', qs); } catch (e) { /* 忽略 */ } };
        if (win.webContents.isLoading()) win.webContents.once('did-finish-load', send);
        else send();
      }
    }
  });

  app.whenReady().then(() => {
    app.setAppUserModelId('com.routinemiku.infinitedesk');
    nativeTheme.themeSource = 'light';
    surfCfg = loadSurfCfg();
    /* Windows 小组件板的数据通道：写共享 JSON + 监听提供程序的管道。
       提供程序进程由小组件板自己启动，这里只负责喂数据。 */
    widgetBridge.start();
    widgetBridge.onOpenPanel = (name) => { showPanel(name); };
    /* --surface=1 / --surface=0 只影响本次启动，方便调试 */
    const force = process.argv.find(a => /^--surface=[01]$/.test(a));
    if (force) surfCfg.on = force.endsWith('=1');

    /* --popup=fm --path=D:\ ：直接开独立功能窗格（桌面快捷方式 / 磁贴深链） */
    const popts = popupOptsFromArgv(process.argv);
    if (popts && !process.argv.includes('--nativetest') && !process.argv.includes('--uitest')) {
      createPopup(popts);
      createTray();
    } else {
      createWindow();
      createTray();
      /* 调试 / 截图通道直接开磁贴层；正常运行时由渲染进程 surface:auto 打开（有磁贴才开） */
      if (WALL_ARG && !process.argv.includes('--nativetest') && !process.argv.includes('--uitest')) {
        setTimeout(() => createWall(WALL_ARG), 400);
      }
      const wantsSurfNow = force === '--surface=1'
        || process.argv.some(a => a.startsWith('--surfshot=') || a === '--surfdebug');
      if (wantsSurfNow) setTimeout(() => createSurface(), 400);
      /* --full-transparent：调试通道，启动即开任务栏全透明（配合 --full-transparent-quit 定时自动退出；退出不还原） */
      if (process.argv.includes('--full-transparent')) {
        setTimeout(() => startClearWatcher(), 600);
        const fq = process.argv.find(a => a.startsWith('--full-transparent-quit='));
        if (fq) {
          setTimeout(() => { quitting = true; app.quit(); }, Math.max(2000, Number(fq.slice(24)) || 9000));
        }
      }

    }

    /* --nativetest：无界面跑一遍系统桥接（CI / 打包后验证用） */
    if (process.argv.includes('--nativetest')) {
      (async () => {
        const out = {};
        out.shellGet = await runPS('shell.ps1', ['-Action', 'get'], 8000);
        out.taskbarApply = await runPS('taskbar.ps1', ['-Action', 'apply', '-Style', 'opaque', '-Alpha', '0', '-Tint', '#000000'], 8000);
        out.archiveProbe = await runPS('archive.ps1', ['-Action', 'probe'], 8000);
        try {
          const zip = path.join(require('os').tmpdir(), 'id-arc-test', 'out.zip');
          if (fs.existsSync(zip)) out.archiveList = await runPS('archive.ps1', ['-Action', 'list', '-Archive', zip], 15000);
        } catch (e) { /* 没有样例 zip 就跳过 */ }
        out.index = await doIndex({ max: 8000, budget: 20000 });
        out.query = out.index.ok ? await doQuery({ q: 'package.json', limit: 10 }) : out.index;
        console.log('NATIVETEST ' + JSON.stringify(out));
        quitting = true;
        app.quit();
      })();
    }

    /* --archtest：在渲染进程里走一遍 archive:list，验证 IPC 链路 */
    if (process.argv.includes('--archtest')) {
      const sample = path.join(require('os').tmpdir(), 'id-arc-test', 'out.zip');
      setTimeout(() => {
        win.webContents.executeJavaScript(
          `window.InfiniteDeskBridge.archive.list(${JSON.stringify(sample.split('\\').join('/'))})
            .then(r => 'OK ' + JSON.stringify(r).slice(0, 300))
            .catch(e => 'REJECT ' + e)`, true
        ).then(v => { console.log('ARCHTEST ' + v); quitting = true; app.quit(); })
          .catch(e => { console.log('ARCHTEST-FAIL ' + e); quitting = true; app.quit(); });
      }, 2500);
    }

    /* --diag=tests/diag-xxx.js：无界面执行一段诊断脚本（排查用） */
    const diagArg = process.argv.find(a => a.startsWith('--diag='));
    if (diagArg) {
      setTimeout(() => {
        try {
          const fn = require(path.join(__dirname, '..', diagArg.slice(7)));
          Promise.resolve(fn(win, app, () => { quitting = true; app.quit(); }))
            .catch(e => console.log('DIAG-FAIL ' + e));
        } catch (e) { console.log('DIAG-LOAD-FAIL ' + e); quitting = true; app.quit(); }
      }, 2400);
    }

    /* --vpn-probe：在真实主进程里跑 VPN 端到端探针（tools/run-vpn-probe.js）。
       必须跑在主进程里 —— 所有 VPN IPC 都是这里注册的，
       单独开一个 BrowserWindow 加载 index.html 拿不到任何 handler。 */
    if (process.argv.includes('--vpn-probe')) {
      setTimeout(() => {
        try {
          require('../tools/run-vpn-probe.js');
        } catch (e) {
          console.log('VPNPROBE-FAIL ' + (e && e.stack || e));
          quitting = true;
          app.quit();
        }
      }, 2600);
    }

    /* --vpncored-probe：真实启动随包内置的 mihomo 内核并与它的
       external-controller 做真实 HTTP 往返（tools/run-vpncored-probe.js）。
       同样必须跑在主进程里 —— VPN 的 IPC 都注册在这儿。 */
    if (process.argv.includes('--vpncored-probe')) {
      setTimeout(() => {
        try {
          require('../tools/run-vpncored-probe.js');
        } catch (e) {
          console.log('COREPROBE-FAIL ' + (e && e.stack || e));
          quitting = true;
          app.quit();
        }
      }, 2600);
    }

    /* --uitest：无界面把设置开关 / 搜索 / 深链真实点一遍（回归用） */
    if (process.argv.includes('--uitest')) {
      const uiErrors = [];
      win.webContents.on('console-message', (_e, level, message, line, sourceId) => {
        if (level >= 3) uiErrors.push(String(message).slice(0, 200) + ' @ ' + String(sourceId || '').split(/[\\/]/).pop() + ':' + line);
      });
      setTimeout(() => {
        win.webContents.executeJavaScript(`(async () => {
          const out = {};
          const sleep = ms => new Promise(r => setTimeout(r, ms));
          window.confirm = () => false;
          window.alert = () => {};
          try {
            /* 1. 设置开关：视觉翻转 + 真实写入 shell.ctxMode
               （经典右键的唯一入口在「系统集成」分区，不再有 look 分区那个重复开关） */
            Panels.openSettings('system');
            await sleep(250);
            const sw = document.querySelector('[data-sys="ctxMode"] [data-v="win10"]');
            const ctx0 = Store.state.settings.shell.ctxMode;
            sw.click();
            await sleep(800);
            const ctx1 = Store.state.settings.shell.ctxMode;
            out.classicToggle = { before: ctx0, after: ctx1, flipped: ctx0 !== ctx1 };
            document.querySelector('[data-sys="ctxMode"] [data-v="win11"]').click();
            await sleep(600);
            out.classicRestored = Store.state.settings.shell.ctxMode === ctx0;
            /* 2. 任务栏材质切换（设置式主界面：seg 按钮） */
            const tb0 = Store.state.settings.shell.taskbar || 'off';
            const tbBtn = document.querySelector('[data-shell="taskbar"] [data-v="acrylic"]');
            if (tbBtn) tbBtn.click(); else throw new Error('taskbar seg missing');
            await sleep(900);
            out.taskbarCycle = { before: tb0, after: Store.state.settings.shell.taskbar, changed: tb0 !== Store.state.settings.shell.taskbar };
            Store.state.settings.shell.taskbar = 'off'; Store.save(); Native.applyTaskbar();
            /* 2b. 工具箱：打开 → 关闭按钮真实生效 */
            Toolbox.open('b64');
            await sleep(200);
            const toolOpen0 = document.querySelector('#toolwin').classList.contains('open');
            document.querySelector('[data-tool-close]').click();
            await sleep(150);
            out.toolbox = { open0: toolOpen0, closed: !document.querySelector('#toolwin').classList.contains('open') };
            /* 2c. 设置式主界面：切到「桌面磁贴」分类 */
            const tabTiles = document.querySelector('.set-tab[data-sec="tiles"]');
            if (tabTiles) tabTiles.click();
            await sleep(150);
            out.setMain = {
              active: (document.querySelector('.set-tab.active') || {}).dataset ? document.querySelector('.set-tab.active').dataset.sec : null,
              title: document.querySelector('#setTitle').textContent
            };
            /* 3. 全局搜索能否搜到磁盘文件 */
            Panels.openSearch();
            await sleep(150);
            const inp = document.querySelector('#searchInput');
            inp.value = 'package';
            inp.dispatchEvent(new Event('input', { bubbles: true }));
            await sleep(1600);
            const rows = [...document.querySelectorAll('#searchList .sr[data-i]')];
            out.search = {
              rows: rows.length,
              stat: document.querySelector('#searchStat').textContent,
              sample: rows.slice(0, 4).map(r => (r.querySelector('.sr-path') || {}).textContent)
            };
            /* 4. 开机自启状态可读可写 */
            if (window.InfiniteDeskBridge && InfiniteDeskBridge.autostart) {
              out.autostart = await InfiniteDeskBridge.autostart.get();
            }
            /* 5. 视频壁纸：真实 file:// 视频能否播放（测完还原） */
            out.video = await (async () => {
              const keepV = Store.state.settings.video, keepP = Store.state.settings.wallPath;
              try {
                const probe = async src => {
                  const v = document.createElement('video');
                  v.muted = true; v.src = src;
                  const r = await new Promise(res => {
                    const t = setTimeout(() => res({ to: 1 }), 2500);
                    v.onerror = () => { clearTimeout(t); res({ err: v.error && (v.error.code + '/' + v.error.message) }); };
                    v.onplaying = () => { clearTimeout(t); res({ playing: 1, t: v.currentTime }); };
                    v.play().catch(e => { /* 等 error/to 事件 */ });
                  });
                  v.removeAttribute('src'); v.load();
                  return r;
                };
                const W = '${(process.env.ID_WALL_TEST || '').replace(/\\/g, '/')}';
                const direct = await probe('file:///' + encodeURI(W));
                /* 走真实 applyWall 链路再验一遍 */
                Store.state.settings.video = true;
                Store.state.settings.wallPath = W;
                Panels.applyAll(); Panels.applyWall();
                await sleep(1800);
                const v = document.querySelector('#wpVideo');
                const viaApply = { paused: v.paused, t: Math.round(v.currentTime * 100) / 100, readyState: v.readyState, err: v.error && v.error.code || null, src: v.currentSrc.slice(0, 80) };
                return { direct, viaApply, canH264: document.createElement('video').canPlayType('video/mp4; codecs="avc1.42E01E"') };
              } finally {
                /* ID_WALL_KEEP=1：保留视频壁纸设置（端到端截图验证用） */
                if (!${JSON.stringify(!!process.env.ID_WALL_KEEP)}) {
                  Store.state.settings.video = keepV; Store.state.settings.wallPath = keepP;
                  Panels.applyAll(); Panels.applyWall();
                } else {
                  Store.save();
                }
              }
            })();
          } catch (e) { out.error = String(e && e.stack || e); }
          return out;
        })()`, true).then(v => {
          console.log('UITEST ' + JSON.stringify(Object.assign(v, { consoleErrors: uiErrors.slice(0, 6) })));
          quitting = true;
          app.quit();
        }).catch(e => { console.log('UITEST-FAIL ' + e); quitting = true; app.quit(); });
      }, 2600);
    }

    /* 换分辨率 / 插拔副屏：窗口跟着桌面走，并重新挂一次 */
    screen.on('display-metrics-changed', () => {
      if (!surf || surf.isDestroyed()) return;
      const b = virtualBounds();
      surf.setBounds({ x: b.x, y: b.y, width: b.width, height: b.height });
      setTimeout(() => surfPin(true), 300);
    });
    /* 插拔显示器：副屏增减会改变虚拟桌面尺寸，整层跟着重算 */
    screen.on('display-added', () => { if (surf && !surf.isDestroyed()) { const b = virtualBounds(); surf.setBounds({ x: b.x, y: b.y, width: b.width, height: b.height }); setTimeout(() => surfPin(true), 300); } });
    screen.on('display-removed', () => { if (surf && !surf.isDestroyed()) { const b = virtualBounds(); surf.setBounds({ x: b.x, y: b.y, width: b.width, height: b.height }); setTimeout(() => surfPin(true), 300); } });

    /* 兜底保险：万一 pin 失败导致 watch 没挂上，Win+D 最小化了磁贴层也没人还原。
       每 500ms 检查一次，被最小化就立刻还原（正常情况下 watch 300ms 已处理）。 */
    setInterval(() => {
      if (!surf || surf.isDestroyed()) return;
      try { if (surf.isMinimized()) surf.restore(); } catch (e) { /* 忽略 */ }
      /* 看门狗：watch 进程自己退出后不会回来（Chromium 重建窗口 → HWND 失效 →
         desktop.ps1 直接 break），少了它磁贴层就再也扛不住 Win+D。
         发现 watch 不在了就按当前句柄重新拉起。 */
      if (!surfWatch && surfPinned) {
        const h = hwndOf(surf);
        if (h && h !== '0') { surfHwnd = h; startDeskWatch(); }
      }
    }, 500);

    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) createWindow();
    });
  });

  app.on('window-all-closed', () => {
    /* 桌面层 / 小组件窗口还在就不退出，控制面板关掉只是收起来 */
    if (surfCfg.on && surf && !surf.isDestroyed()) return;

    app.quit();
  });

  app.on('before-quit', () => { quitting = true; });
app.on('will-quit', () => {
  stopDeskWatch();
  stopTaskbarWatcher();
  stopEdgeWatcher(true);
  /* v1.0.14：退出软件【不还原】任务栏全透明。
     控制端早已被强杀、tap.dll 驻留 explorer、画刷保持置空 —— 不触发还原，
     任务栏就一直透明到 explorer 下次重启（开机 / 手动重启）。 */
  stopClearWatcher(false);
    widgetBridge.stop();
    if (focusHidden) setTaskbarHidden(false);
    if (tray) { try { tray.destroy(); } catch (e) { /* 忽略 */ } tray = null; }
  });
}

/* ---------- 桌面磁贴层：开关 / 穿透 / 诊断 / 打开控制面板 ---------- */
ipcMain.handle('surface:state', () => surfState());

ipcMain.handle('surface:set', async (_e, on) => {
  surfDesired = on === true;
  const r = await setSurface(surfDesired);
  /* 兜底：期望要开着但窗口没起来（拆除竞态），补一次 */
  if (surfDesired && !(surf && !surf.isDestroyed())) {
    surfCfg.on = true;
    saveSurfCfg();
    createSurface();
  }
  return r;
});

/* 磁贴层自动开关：桌面上有磁贴（desk:true）才开磁贴层，一个没有就不开。
   渲染进程在磁贴增删 / 存档同步后调用，用户不需要再手动开关。
   --surface=1 / --surface=0 强制模式与截图调试模式下 auto 不介入。 */
ipcMain.handle('surface:auto', (_e, hasTiles) => {
  const forced = process.argv.find(a => /^--surface=[01]$/.test(a));
  if (forced) return surfState();
  const want = hasTiles === true;
  if (DBG_SURF) console.log('[surface] auto has=' + hasTiles + ' want=' + want + ' open=' + !!(surf && !surf.isDestroyed()));
  surfDesired = want;
  const open = !!(surf && !surf.isDestroyed());
  if (want && !open) {
    surfCfg.on = true;
    saveSurfCfg();
    createSurface();
  } else if (!want) {
    /* 没有桌面磁贴 ⇒ 不保留磁贴层模式。
       以前只在「窗口还开着」时才把 surfCfg.on 置 false，于是磁贴层从没
       开过时这个标记一直是 true，点关闭按钮只会把窗口藏起来、进程
       永远常驻托盘。 */
    surfCfg.on = false;
    saveSurfCfg();
    if (open) {
      (async () => {
        stopDeskWatch();
        await surfPin(false);
        try { surf.destroy(); } catch (e) { /* 已销毁 */ }
        surf = null;
        surfPinned = false;
        pushSurfState();
        refreshTray();
        /* 拆除是异步的：期间用户可能又加了磁贴。拆完必须回头看期望态，
           否则会出现「磁贴还在桌面上，磁贴层却再也不会出现」。 */
        if (surfDesired && !(surf && !surf.isDestroyed())) {
          surfCfg.on = true;
          saveSurfCfg();
          createSurface();
        }
      })();
    }
  }
  return surfState();
});

/* 鼠标进入/离开磁贴：只有命中磁贴时才关掉穿透 */
ipcMain.handle('surface:hit', (_e, over) => {
  if (!surf || surf.isDestroyed()) return false;
  try { surf.setIgnoreMouseEvents(over !== true, { forward: true }); } catch (err) { /* 忽略 */ }
  return true;
});

ipcMain.handle('surface:pin', async (_e, on) => surfPin(on !== false));

ipcMain.handle('surface:diag', async () => {
  if (!surf || surf.isDestroyed()) return { ok: false, error: 'no-window' };
  const h = hwndOf(surf);
  const hosts = await runPS('desktop.ps1', ['-Action', 'hosts'], 8000);
  const info = await runPS('desktop.ps1', ['-Action', 'info', '-Hwnd', h], 8000);
  return { ok: true, hwnd: h, state: surfState(), hosts, info };
});

/* 桌面层里的磁贴要打开设置/市场/文件管理器时，把控制面板叫出来 */
ipcMain.handle('surface:openPanel', (_e, name) => {
  const allowed = ['settings', 'market', 'library', 'workspace', 'files', 'fm', 'search', 'tools', 'import', 'about', 'trash', 'archive', 'video'];
  if (typeof name !== 'string') return false;
  const panel = allowed.includes(name) ? name : 'settings';
  showPanel(panel);
  return true;
});

/* ---------- Windows 11 小组件板 ----------
   提供程序是独立进程（native/widget-provider），主进程只负责：
     · 把磁贴快照写成共享 JSON，提供程序读
     · 接收提供程序通过具名管道发来的指令（比如「打开控制面板」）
   提供程序本身的安装与注册由 MSIX 清单完成，不在运行时做。 */

ipcMain.handle('widgetBoard:status', () => widgetBridge.status());

/* 开启数据通道并声明要发布哪些小组件 */
ipcMain.handle('widgetBoard:start', (_e, list) => {
  widgetBridge.setEnabled(list);
  widgetBridge.start();
  return widgetBridge.status();
});

ipcMain.handle('widgetBoard:stop', () => {
  widgetBridge.stop();
  return widgetBridge.status();
});

/* 渲染进程推来磁贴快照 → 主进程写进共享 JSON */
ipcMain.handle('widgetBoard:data', (_e, snap) => {
  widgetBridge.setSnapshot(snap);
  return true;
});

/* 打开 Windows 小组件板（shell 协议） */
ipcMain.handle('widgetBoard:openBoard', () => {
  try {
    execFile('explorer.exe', ['shell:::{05d7b0f4-2121-4eff-bf6b-ed3f69b894d9}'],
      { windowsHide: true }, () => { });
    return { ok: true };
  } catch (e) {
    return { ok: false, error: String(e && e.message || e) };
  }
});

/* ---------- 开机自启：登录后自动启动（最小化到托盘，磁贴层自动恢复） ---------- */
ipcMain.handle('app:autostart', (_e, opts = {}) => {
  try {
    if (opts.set === true || opts.set === false) {
      app.setLoginItemSettings({ openAtLogin: opts.set === true, args: ['--hidden'] });
    }
    const st = app.getLoginItemSettings({ args: ['--hidden'] });
    return { ok: true, openAtLogin: !!st.openAtLogin };
  } catch (e) {
    return { ok: false, error: String(e && e.message || e) };
  }
});

ipcMain.handle('panel:show', () => { showPanel(); return true; });
ipcMain.handle('panel:hide', () => { if (win && !win.isDestroyed()) win.hide(); return true; });
ipcMain.handle('app:quit', () => { quitting = true; app.quit(); return true; });

/* ---------- 窗口控制：独立功能窗格右上角的 缩小 / 放大 / 全屏 ---------- */
function wOf(e) {
  try { return BrowserWindow.fromWebContents(e.sender); } catch (err) { return null; }
}
ipcMain.handle('win:minimize', e => {
  const w = wOf(e);
  if (!w) return false;
  w.minimize();
  return true;
});
ipcMain.handle('win:maximize', e => {
  const w = wOf(e);
  if (!w) return false;
  if (w.isMaximized()) w.unmaximize(); else w.maximize();
  return w.isMaximized();
});
ipcMain.handle('win:isMaximized', e => {
  const w = wOf(e);
  return !!(w && w.isMaximized());
});
ipcMain.handle('win:fullscreen', (e, on) => {
  const w = wOf(e);
  if (!w) return false;
  w.setFullScreen(on === true);
  return w.isFullScreen();
});
ipcMain.handle('win:isFullscreen', e => {
  const w = wOf(e);
  return !!(w && w.isFullScreen());
});
/* 独立功能窗格的标题：HTML 的 <title> 会覆盖 BrowserWindow 的 title，
   所以窗格要显示「文件管理器 · InfiniteDesk」而不是首页那个标题。 */
ipcMain.handle('win:settitle', (e, title) => {
  const w = wOf(e);
  if (!w) return false;
  if (typeof title !== 'string' || !title.trim() || title.length > 120) return false;
  w.setTitle(title);
  return true;
});

/* ---------- 渲染进程可用的少量能力 ---------- */
ipcMain.handle('shell:open', async (_e, url) => {
  if (typeof url !== 'string' || !/^https?:\/\//i.test(url)) return false;
  await shell.openExternal(url);
  return true;
});

ipcMain.handle('app:info', () => ({
  version: app.getVersion(),
  name: APP_NAME,
  electron: process.versions.electron,
  chrome: process.versions.chrome
}));

/* ---------- 任务栏材质：写入 DWM 合成参数 ----------
   TranslucentTB 风格：材质会被 explorer 重启/主题切换冲掉，
   所以除了「应用一次」还支持常驻 watch 进程自动补写。 */
let tbProc = null;

function stopTaskbarWatcher() {
  if (!tbProc) return;
  const p = tbProc;
  tbProc = null;
  try { p.kill(); } catch (e) { /* 已退出 */ }
}

function startTaskbarWatcher(args) {
  stopTaskbarWatcher();
  if (!PS) return false;
  const file = path.join(NATIVE_DIR, 'taskbar.ps1');
  if (!fs.existsSync(file)) return false;
  const p = spawn(PS, ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', file,
    '-Action', 'watch', ...args, '-Interval', '4000'], { windowsHide: true });
  tbProc = p;
  let buf = '';
  p.stdout.setEncoding('utf8');
  p.stdout.on('data', chunk => {
    buf += chunk;
    const lines = buf.split(/\r?\n/);
    buf = lines.pop() || '';
    for (const line of lines) {
      const t = line.trim();
      if (!t) continue;
      try {
        const msg = JSON.parse(t);
        if (win && !win.isDestroyed()) win.webContents.send('taskbar:event', msg);
      } catch (e) { /* 非 JSON 行忽略 */ }
    }
  });
  p.on('exit', () => { if (tbProc === p) tbProc = null; });
  p.on('error', () => { if (tbProc === p) tbProc = null; });
  return true;
}

/* ---------- 触边自动隐藏（我们自己实现的自动隐藏） ----------
   Win11 24H2 的系统自动隐藏开关改不动（SHAppBarMessage 与 StuckRects3 都实测无效），
   但 ShowWindow(SW_HIDE/SW_SHOW) 作用在 Shell_TrayWnd 上有效：藏起来以后壁纸 100% 露出。
   所以这里起一个常驻的鼠标钩子进程：鼠标离开任务栏区域就藏起任务栏，碰到屏幕底边再浮现。
   行为跟 Windows 的「自动隐藏任务栏」一致，但由我们控制。 */
let edgeProc = null;
let edgeOn = false;

function stopEdgeWatcher(restore = true) {
  const had = edgeProc;
  if (had) {
    edgeProc = null;
    try { had.kill(); } catch (e) { /* 已退出 */ }
  }
  /* 任务栏是被我们藏起来的，退出时一定要还回去，不然用户看不到任务栏 */
  if (restore && (had || edgeOn)) runPS('taskbar.ps1', ['-Action', 'show'], 8000);
  edgeOn = false;
}

function startEdgeWatcher() {
  stopEdgeWatcher(false);
  edgeOn = true;
  if (!PS) return false;
  const file = path.join(NATIVE_DIR, 'taskbar.ps1');
  if (!fs.existsSync(file)) return false;
  const p = spawn(PS, ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', file,
    '-Action', 'edgewatch'], { windowsHide: true });
  edgeProc = p;
  let buf = '';
  p.stdout.setEncoding('utf8');
  p.stdout.on('data', chunk => {
    buf += chunk;
    const lines = buf.split(/\r?\n/);
    buf = lines.pop() || '';
    for (const line of lines) {
      const t = line.trim();
      if (!t) continue;
      try {
        const msg = JSON.parse(t);
        if (msg.ev === 'ready' && win && !win.isDestroyed()) win.webContents.send('taskbar:event', msg);
      } catch (e) { /* 非 JSON 行忽略 */ }
    }
  });
  p.on('exit', () => { if (edgeProc === p) edgeProc = null; });
  p.on('error', () => { if (edgeProc === p) edgeProc = null; });
  return true;
}

/* ---------- 真·全透明：SlimTB（MIT）改 XAML 画刷 ----------
   Win11 的任务栏背景是 XAML 岛自己画的，窗口层的招全废：
     · SetWindowCompositionAttribute 透明 accent —— 完全无效
     · WS_EX_LAYERED + LWA_ALPHA —— 能透，但图标跟着一起淡
     · SetWindowRgn 挖空白段 —— 只能透一部分（按钮那段是同一个 HWND，挖不掉）
   唯一能「背景 100% 透、图标 100% 实心」的是改 XAML 里那两个背景
   Rectangle（BackgroundFill / BackgroundStroke）的画刷 —— 这正是
   TranslucentTB / SlimTB 的做法。

   集成方式（实测于 build 26300）：
     · 启动 SlimTB.exe → 它把 SlimTBTap.dll 注入 explorer，改画刷置空
     · 等注入完成后【强杀控制端】：tap.dll 已驻留、画刷保持透明，
       而控制端「有最大化窗口就还原」的逻辑没人跑了 → 始终全透明
     · 退出软件【不还原】：tap.dll 一直驻留 explorer、画刷保持透明，任务栏
       会一直透明到 explorer 下次重启（开机 / 手动重启）
     · 只有用户主动切到别的档位（clearstop / reset）才还原：跑一次
       SlimTB.exe /reset（发 SLIMTB_MSG_RESET），找不到 tap 窗口就兜底重启 explorer
   SlimTB.exe / SlimTBTap.dll 放在 native/slimtb/，打包时随应用分发（MIT）。 */
let slimActive = false;
let slimCtrl = null;       // 启动阶段的控制端进程（注入完成后就杀掉）
let slimRestartTimer = null;

function slimPaths() {
  // 商店版不做 explorer DLL 注入（政策 10.2.8 / 10.6.3）
  if (STORE_EDITION) return null;
  let dir = path.join(__dirname, '..', 'native', 'slimtb');
  if (/app\.asar(?!\.unpacked)/.test(dir)) {
    const unpacked = dir.replace('app.asar', 'app.asar.unpacked');
    if (fs.existsSync(unpacked)) dir = unpacked;
  }
  // 绿色版 / NSIS：组件随应用放在 resources/app/native/slimtb 或安装根目录
  const candidates = [
    dir,
    path.join(__dirname, '..', 'resources', 'app', 'native', 'slimtb'),
    path.join(process.resourcesPath || '', 'app', 'native', 'slimtb'),
    path.join(path.dirname(process.execPath), 'native', 'slimtb'),
    path.join(path.dirname(process.execPath), 'slimtb')
  ];
  for (const d of candidates) {
    const exe = path.join(d, 'SlimTB.exe');
    const dll = path.join(d, 'SlimTBTap.dll');
    if (fs.existsSync(exe) && fs.existsSync(dll)) return { dir: d, exe, dll };
  }
  return null;
}

function restartExplorer() {
  if (!PS) return false;
  /* DLL 随 explorer 进程一起销毁 —— 最彻底的还原兜底。用 WMI Terminate，
     Windows 会自动把 explorer 拉起来（约 2-3 秒任务栏闪一下）。
     同步执行：确保退出软件前还原真的完成，不能让异步子进程被退出流程带走。 */
  const script = "Get-Process explorer -ErrorAction SilentlyContinue | ForEach-Object { $p=Get-WmiObject -Query ('SELECT * FROM Win32_Process WHERE Handle='+$_.Id); if($p){[void]$p.Terminate()} }";
  try {
    execFileSync(PS, ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', script],
      { windowsHide: true, timeout: 10000, stdio: 'ignore' });
    return true;
  } catch (e) { return false; }
}

/** 同步还原任务栏（退出 / 切档都要保证完成） */
function restoreSlimTB(quiet = false) {
  const slim = slimPaths();
  if (!slim || !PS) { if (!quiet) restartExplorer(); return; }
  const note = path.join(NATIVE_DIR, 'slimtb-notify.ps1');
  let ok = false;
  if (fs.existsSync(note)) {
    try {
      const out = execFileSync(PS,
        ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', note, '-Action', 'reset'],
        { windowsHide: true, timeout: 6000, encoding: 'utf8' });
      ok = JSON.parse(decodePSOutput(out)).ok === true;
    } catch (e) { /* 走兜底 */ }
  }
  if (!ok) restartExplorer();
}

function startClearWatcher(force = false) {
  /* v1.0.14 修复：explorer 重启 / 系统刷新后 tap.dll 丢失、透明失效，
     但本进程 slimActive 还挂着 old=true —— 此时用户再点「全透明」必须
     重新注入，不能再被这个缓存短路。force=true 由界面显式点击传入。 */
  if (slimActive && !force) return true;
  if (force) slimActive = false;   // 允许重新走一遍注入
  const slim = slimPaths();
  if (!slim) return false;
  /* 干净启动一次：注入 → 置空画刷 → 强杀控制端，让透明状态永久保持。 */
  let p;
  try {
    p = spawn(slim.exe, [], { cwd: slim.dir, windowsHide: true, detached: true, stdio: 'ignore' });
  } catch (e) { return false; }
  slimCtrl = p;
  slimActive = true;
  /* 等注入完成（tap.dll 进 explorer、PutFill(nullptr) 生效），再强杀控制端。
     Windows 上 child.kill() = TerminateProcess，不会走控制端的 WM_CLOSE→reset，
     所以透明状态不会被还原。 */
  setTimeout(() => {
    if (slimCtrl === p) {
      try { p.kill(); } catch (e) { /* 已退出 */ }
      slimCtrl = null;
    }
  }, 4000);
  return true;
}

function stopClearWatcher(restore = true) {
  if (!slimActive && !slimCtrl) return;
  slimActive = false;
  if (slimCtrl) {
    try { slimCtrl.kill(); } catch (e) { /* 已退出 */ }
    slimCtrl = null;
  }
  if (!restore) return;
  /* 还原：notify 脚本找到 tap 窗口直接发 SLIMTB_MSG_RESET（最快、不闪屏）；
     找不到 tap（explorer 重启过 / 会话隔离）就同步重启 explorer 兜底 ——
     tap.dll 随 explorer 进程一起销毁，XAML 画刷回到系统默认，100% 还原。
     同步执行，退出软件时不会被退出流程带走。 */
  restoreSlimTB();
}

function taskbarArgs(opts) {
  const raw = TASKBAR_STYLE_ALIAS[opts.style] || opts.style;
  const style = TASKBAR_STYLES.includes(raw) ? raw : 'translucent';
  const alpha = Math.max(0, Math.min(255, Number(opts.alpha) || 0));
  const tint = /^#[0-9a-fA-F]{6}$/.test(opts.tint || '') ? opts.tint : '#000000';
  const args = ['-Style', style, '-Alpha', String(alpha), '-Tint', tint];
  if (opts.secondary === false) args.push('-PrimaryOnly');
  /* 自动隐藏不再走注册表 / SHAppBarMessage（Win11 24H2 实测无效），
     由主进程自己管「触边隐藏」钩子进程，见 startEdgeWatcher。 */
  return args;
}

/* ---------- 专注模式：隐藏任务栏（给游戏/应用腾出整屏），按 Esc 浮现 ----------
   实现：ShowWindow(SW_HIDE/SW_SHOW) 直接作用在 Shell_TrayWnd / Shell_SecondaryTrayWnd，
   不改注册表。Esc 用 WH_KEYBOARD_LL 钩子「旁听」——只观察，不拦截，
   Esc 照常传给前台程序（以前用 globalShortcut 会把系统 Esc 整个抢走）。 */
let focusHidden = false;
let escHook = null;

function startEscHook() {
  if (escHook) return;
  const file = path.join(NATIVE_DIR, 'taskbar.ps1');
  escHook = spawn(PS, ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', file,
    '-Action', 'eschook'], { windowsHide: true });
  let buf = '';
  escHook.stdout.setEncoding('utf8');
  escHook.stdout.on('data', chunk => {
    buf += chunk;
    const lines = buf.split(/\r?\n/);
    buf = lines.pop() || '';
    for (const line of lines) {
      if (!line.trim()) continue;
      try {
        const msg = JSON.parse(line);
        if (msg.ev === 'esc' && focusHidden) setTaskbarHidden(false);
      } catch (e) { /* 忽略 */ }
    }
  });
  const clear = () => { if (escHook) { escHook = null; } };
  escHook.on('exit', clear);
  escHook.on('error', clear);
}

function stopEscHook() {
  if (!escHook) return;
  try { escHook.kill(); } catch (e) { /* 忽略 */ }
  escHook = null;
}

async function setTaskbarHidden(hidden) {
  /* 专注模式与「触边隐藏」会互相打架：专注模式藏起任务栏时，
     鼠标一动，触边钩子又把任务栏放出来。专注模式优先。 */
  if (hidden) stopEdgeWatcher(false);
  const r = await runPS('taskbar.ps1', ['-Action', hidden ? 'hide' : 'show'], 8000);
  if (r && r.ok) {
    focusHidden = hidden;
    if (hidden) startEscHook(); else stopEscHook();
    if (!hidden) {
      const sh = Store.state.settings.shell || {};
      if (sh.tbAutoHide === true) startEdgeWatcher();
    }
    if (win && !win.isDestroyed()) {
      try { win.webContents.send('focus:state', { hidden }); } catch (e) { /* 忽略 */ }
    }
    if (surf && !surf.isDestroyed()) {
      try { surf.webContents.send('focus:state', { hidden }); } catch (e) { /* 忽略 */ }
    }
  }
  return r;
}

ipcMain.handle('native:taskbar', async (_e, opts = {}) => {
  const action = ['apply', 'watch', 'stop', 'hide', 'show', 'reset', 'autohide', 'edgewatch', 'edgewatchstop', 'clear', 'clearrun', 'clearstop']
    .includes(opts.action) ? opts.action : 'apply';
  if (action === 'stop') { stopTaskbarWatcher(); return { ok: true, stopped: true }; }
  if (action === 'clear') return runPS('taskbar.ps1', ['-Action', 'clear'], 20000);
  if (action === 'clearrun') return { ok: startClearWatcher(opts.force === true), mode: 'clear' };
  if (action === 'clearstop') { stopClearWatcher(true); return { ok: true, mode: 'clear', stopped: true }; }
  if (action === 'hide' || action === 'show') return setTaskbarHidden(action === 'hide');
  if (action === 'edgewatch') return { ok: startEdgeWatcher(), mode: 'edge' };
  if (action === 'edgewatchstop') { stopEdgeWatcher(true); return { ok: true, mode: 'edge', stopped: true }; }
  if (action === 'autohide') {
    /* 系统自己的自动隐藏开关在 Win11 24H2 上改不动，这里走我们自己实现的
       触边隐藏：藏起任务栏，鼠标碰底边再浮现 */
    if (opts.on) return { ok: startEdgeWatcher(), mode: 'edge' };
    stopEdgeWatcher(true);
    return { ok: true, mode: 'edge', autohide: false };
  }
  if (action === 'reset') {
    stopTaskbarWatcher();
    stopEdgeWatcher(true);
    stopClearWatcher(true);
    return runPS('taskbar.ps1', ['-Action', 'reset']);
  }
  const args = taskbarArgs(opts);
  if (action === 'watch') {
    const ok = startTaskbarWatcher(args);
    if (ok) return runPS('taskbar.ps1', ['-Action', 'apply', ...args]);
    return { ok: false, error: 'watch-failed' };
  }
  const r = await runPS('taskbar.ps1', ['-Action', 'apply', ...args]);
  /* 材质写完顺手把「触边隐藏」对齐到设置里 */
  if (opts.autoHide === true) startEdgeWatcher();
  else if (opts.autoHide === false) stopEdgeWatcher(true);
  return r;
});

/* ---------- 任务栏布局 / 开始菜单：HKCU 注册表 ---------- */
ipcMain.handle('native:shell', async (_e, opts = {}) => {
  const action = opts.action || 'get';
  if (action === 'set') {
    if (!SHELL_KEYS.includes(opts.name)) return { ok: false, error: 'bad-key' };
    const value = Math.max(0, Math.min(3, Number(opts.value) || 0));
    return runPS('shell.ps1', ['-Action', 'set', '-Name', opts.name, '-Value', String(value)]);
  }
  if (action === 'batch') {
    const pairs = String(opts.values || '');
    if (!/^[A-Za-z0-9_=;]{1,400}$/.test(pairs)) return { ok: false, error: 'bad-values' };
    /* 逐项过滤而不是整批一票否决：以前一个不认识的键会让整组任务栏布局
       全部写不进去，而界面照样点亮，用户完全看不出没生效。 */
    const kept = [];
    const skipped = [];
    pairs.split(';').filter(Boolean).forEach(p => {
      const [k, v] = p.split('=');
      if (SHELL_KEYS.includes(k) && /^[0-3]$/.test(v || '')) kept.push(p);
      else skipped.push(k);
    });
    if (!kept.length) return { ok: false, error: 'bad-values', skipped };
    const r = await runPS('shell.ps1', ['-Action', 'batch', '-Values', kept.join(';')]);
    if (r && typeof r === 'object' && !Array.isArray(r)) r.skipped = skipped;
    return r;
  }
  if (action === 'power') {
    if (!POWER_ACTIONS.includes(opts.power)) return { ok: false, error: 'bad-power' };
    return runPS('shell.ps1', ['-Action', 'power', '-Power', opts.power], 8000);
  }
  if (action === 'accent') {
    if (!/^#[0-9a-fA-F]{6}$/.test(opts.color || '')) return { ok: false, error: 'bad-color' };
    return runPS('shell.ps1', ['-Action', 'accent', '-Color', opts.color]);
  }
  if (action === 'accentrestore') {
    return runPS('shell.ps1', ['-Action', 'accentrestore']);
  }
  if (action === 'appstheme') {
    if (!['light', 'dark'].includes(opts.mode)) return { ok: false, error: 'bad-mode' };
    return runPS('shell.ps1', ['-Action', 'appstheme', '-Mode', opts.mode]);
  }
  if (action === 'ctxmenu') {
    if (!['win10', 'win11'].includes(opts.ctxMode)) return { ok: false, error: 'bad-ctxmode' };
    return runPS('shell.ps1', ['-Action', 'ctxmenu', '-CtxMode', opts.ctxMode], 10000);
  }
  if (action === 'deskicons') {
    if (!['large', 'medium', 'small'].includes(opts.iconSize)) return { ok: false, error: 'bad-iconsize' };
    return runPS('shell.ps1', ['-Action', 'deskicons', '-IconSize', opts.iconSize], 10000);
  }
  if (action === 'deskstyle') {
    /* v1.0.20：桌面图标整套样式（size=medium;spacing=wide;arrange=0;ext=1;icons=0） */
    const vals = String(opts.values || '');
    if (!/^[a-z=;0-9]{1,200}$/.test(vals)) return { ok: false, error: 'bad-values' };
    return runPS('shell.ps1', ['-Action', 'deskstyle', '-Values', vals], 12000);
  }
  if (['get', 'reset', 'transparency', 'transparencyoff', 'restart', 'wallrestore', 'deskstylerestore'].includes(action)) {
    return runPS('shell.ps1', ['-Action', action], action === 'restart' ? 20000 : 12000);
  }
  if (action === 'colorprev') {
    return runPS('shell.ps1', ['-Action', 'colorprev', '-Value', opts.on ? '1' : '0'], 12000);
  }
  if (action === 'dwm') {
    const args = ['-Action', 'dwm'];
    if (opts.mode === 'light' || opts.mode === 'dark') args.push('-Mode', opts.mode);
    if (/^#[0-9a-fA-F]{6}$/.test(String(opts.caption || ''))) args.push('-Caption', String(opts.caption));
    return runPS('shell.ps1', args, 20000);
  }
  if (action === 'wallpaper') {
    const p = String(opts.path || '');
    if (!p || p.length > 1024 || p.indexOf('\0') >= 0 || !fs.existsSync(p)) return { ok: false, error: 'wallpaper-missing' };
    return runPS('shell.ps1', ['-Action', 'wallpaper', '-Path', p], 15000);
  }
  return { ok: false, error: 'bad-action' };
});

/* ---------- 美化方案壁纸：把随包壁纸设为 Windows 桌面背景（原壁纸自动备份，可还原） ---------- */
const SCHEME_WALLS = {
  mac: 'wall-mac.jpg',
  win: 'wall-win.jpg',
  neon: 'wall-neon.jpg',
  macos: 'wall-macos.jpg',
  /* v1.0.21：仿 macOS 四套 Dock 形态（Atrium / MacDock / Lume / Nexus）的配套壁纸 */
  atrium: 'wall-atrium.jpg',
  macdock: 'wall-macdock.jpg',
  lume: 'wall-lume.jpg',
  nexus: 'wall-nexus.jpg'
};
ipcMain.handle('system:setWallpaper', async (_e, opts = {}) => {
  try {
    if (opts && opts.restore) {
      return await runPS('shell.ps1', ['-Action', 'wallrestore'], 15000);
    }
    const key = String((opts && opts.key) || '');
    const file = SCHEME_WALLS[key];
    if (!file) return { ok: false, error: 'bad-wallpaper' };
    const src = path.join(__dirname, '..', 'assets', 'schemes', file);
    if (!fs.existsSync(src)) return { ok: false, error: 'wallpaper-file-missing' };
    /* 复制到用户数据目录再设置：安装目录（尤其 MSIX 的 WindowsApps）可能只读 */
    const dir = path.join(app.getPath('userData'), 'wallpapers');
    try { fs.mkdirSync(dir, { recursive: true }); } catch (e) { /* 已存在 */ }
    const dest = path.join(dir, file);
    try { fs.copyFileSync(src, dest); } catch (e) { return { ok: false, error: 'copy-failed' }; }
    const r = await runPS('shell.ps1', ['-Action', 'wallpaper', '-Path', dest], 15000);
    return r;
  } catch (e) {
    return { ok: false, error: String((e && e.message) || e) };
  }
});

/* ---------- v1.0.21 图标美化 / 字体美化（HKCU + 桌面快捷方式） ---------- */
const ICON_SHAPES = ['rounded', 'squircle', 'circle', 'square'];
const ICON_PLATES = ['auto', 'light', 'dark', 'accent', 'glass', 'none'];
const ICON_FITS = ['small', 'standard', 'large'];
const FONT_SIZES = ['small', 'standard', 'large', 'xlarge'];
const FONT_SMOOTHS = ['cleartype', 'grayscale', 'off'];
ipcMain.handle('native:icons', async (_e, opts = {}) => {
  try {
    const action = String((opts && opts.action) || 'state');
    if (action === 'state') return await runPS('icons.ps1', ['-Action', 'state'], 12000);
    if (action === 'arrow') {
      return await runPS('icons.ps1', ['-Action', 'arrow', '-Arrow', opts.remove ? 'off' : 'on'], 10000);
    }
    if (action === 'redraw') {
      const shape = ICON_SHAPES.includes(opts.shape) ? opts.shape : 'rounded';
      const plate = ICON_PLATES.includes(opts.plate) ? opts.plate : 'auto';
      const fit = ICON_FITS.includes(opts.fit) ? opts.fit : 'standard';
      const accent = /^#[0-9a-fA-F]{6}$/.test(String(opts.accent || '')) ? String(opts.accent) : '#0A84FF';
      return await runPS('icons.ps1', ['-Action', 'redraw', '-Shape', shape, '-Plate', plate, '-Fit', fit, '-Accent', accent], 60000);
    }
    if (action === 'restore') return await runPS('icons.ps1', ['-Action', 'restore'], 30000);
    return { ok: false, error: 'bad-action' };
  } catch (e) {
    return { ok: false, error: String((e && e.message) || e) };
  }
});
ipcMain.handle('native:fonts', async (_e, opts = {}) => {
  try {
    const action = String((opts && opts.action) || 'state');
    if (action === 'state') return await runPS('fonts.ps1', ['-Action', 'state'], 10000);
    if (action === 'list') return await runPS('fonts.ps1', ['-Action', 'list'], 12000);
    if (action === 'apply') {
      const fam = String(opts.family || 'system').slice(0, 64);
      if (fam !== 'system' && !/^[\w\u4e00-\u9fff .\-()+]+$/.test(fam)) return { ok: false, error: 'bad-family' };
      const size = FONT_SIZES.includes(opts.size) ? opts.size : 'standard';
      const smooth = FONT_SMOOTHS.includes(opts.smooth) ? opts.smooth : 'cleartype';
      return await runPS('fonts.ps1', ['-Action', 'apply', '-Family', fam, '-Size', size, '-Smooth', smooth], 20000);
    }
    if (action === 'restore') return await runPS('fonts.ps1', ['-Action', 'restore'], 20000);
    return { ok: false, error: 'bad-action' };
  } catch (e) {
    return { ok: false, error: String((e && e.message) || e) };
  }
});

/* ---------- 系统右键菜单（真实 Windows Shell 菜单） ----------
   常驻一个 PowerShell 宿主进程（native/ctxmenu.ps1 -Serve），首次加载时
   Add-Type 编译一次 C# 的 IContextMenu 宿主，之后每次右键只发一行 JSON，
   菜单关闭后回一行结果。这样右键没有「等一秒才弹出来」的编译延迟。 */
let ctxProc = null;
let ctxSeq = 0;
let ctxBuf = '';
let ctxReady = false;
let ctxWaiters = [];
const ctxPending = new Map();

function ctxFlushWaiters(err) {
  const ws = ctxWaiters;
  ctxWaiters = [];
  for (const fn of ws) { try { fn(err || null); } catch (e) { /* 忽略 */ } }
}

function stopCtxHelper() {
  const p = ctxProc;
  ctxProc = null;
  ctxReady = false;
  ctxFlushWaiters({ ok: false, error: 'helper-stopped' });
  if (p) { try { p.kill(); } catch (e) { /* 已退出 */ } }
  for (const [, pend] of ctxPending) {
    clearTimeout(pend.timer);
    try { pend.resolve({ ok: false, error: 'helper-stopped' }); } catch (e) { /* 忽略 */ }
  }
  ctxPending.clear();
}

function ensureCtxHelper() {
  if (ctxProc && !ctxProc.killed && ctxProc.exitCode === null) return ctxProc;
  if (!PS) return null;
  const file = path.join(NATIVE_DIR, 'ctxmenu.ps1');
  if (!fs.existsSync(file)) return null;
  let p;
  try {
    p = spawn(PS, ['-NoProfile', '-NonInteractive', '-Sta', '-ExecutionPolicy', 'Bypass', '-File', file, '-Serve'],
      { windowsHide: true });
  } catch (e) { return null; }
  ctxProc = p;
  ctxBuf = '';
  ctxReady = false;
  p.stdout.setEncoding('utf8');
  p.stdout.on('data', chunk => {
    ctxBuf += chunk;
    const lines = ctxBuf.split(/\r?\n/);
    ctxBuf = lines.pop() || '';
    for (const line of lines) {
      const t = line.trim();
      if (!t) continue;
      let msg = null;
      try { msg = JSON.parse(t); } catch (e) { continue; }
      /* Add-Type 编译完成信号：预热的宿主就绪后，排队的右键立刻发出 */
      if (msg.ready === true) {
        if (ctxProc === p) { ctxReady = true; ctxFlushWaiters(null); }
        continue;
      }
      const pend = ctxPending.get(msg.id);
      if (!pend) continue;
      ctxPending.delete(msg.id);
      clearTimeout(pend.timer);
      pend.resolve(msg);
    }
  });
  p.stderr.on('data', () => { /* 忽略脚本诊断输出 */ });
  p.on('error', () => {
    if (ctxProc === p) { ctxProc = null; ctxReady = false; ctxFlushWaiters({ ok: false, error: 'spawn-failed' }); }
  });
  p.on('exit', () => {
    if (ctxProc === p) { ctxProc = null; ctxReady = false; ctxFlushWaiters({ ok: false, error: 'helper-exit' }); }
    for (const [id, pend] of ctxPending) {
      ctxPending.delete(id);
      clearTimeout(pend.timer);
      try { pend.resolve({ ok: false, error: 'helper-exit' }); } catch (e) { /* 忽略 */ }
    }
  });
  return p;
}

ipcMain.handle('shell:ctxmenu', async (e, opts = {}) => {
  /* warm：文件管理器打开时先预热宿主（首次 Add-Type 编译约 1s），
     这样用户真正右键时菜单是立刻弹出来的，而不是点了没反应。 */
  if (opts && opts.warm === true) {
    ensureCtxHelper();
    return { ok: true, warm: true };
  }
  const target = String(opts.path || '');
  if (!target || target.length > 4096 || target.includes('\0')) return { ok: false, error: 'bad-path' };
  try { if (!fs.existsSync(target)) return { ok: false, error: 'not-found' }; }
  catch (err) { return { ok: false, error: 'bad-path' }; }
  const helper = ensureCtxHelper();
  if (!helper || !helper.stdin || !helper.stdin.writable) return { ok: false, error: 'no-helper' };
  /* 同一时间只弹一个系统菜单：菜单开着时再右键直接忽略，避免关掉第一个后第二个又冒出来 */
  if (ctxPending.size > 0) return { ok: true, cmd: 0, busy: true };
  const sender = BrowserWindow.fromWebContents(e.sender);
  let hwnd = '0';
  try {
    const buf = sender && !sender.isDestroyed() ? sender.getNativeWindowHandle() : null;
    if (buf && buf.length >= 8) hwnd = buf.readBigUInt64LE(0).toString();
    else if (buf && buf.length >= 4) hwnd = String(buf.readUInt32LE(0));
  } catch (err) { /* 用前景窗口 */ }
  const id = ++ctxSeq;
  const payload = JSON.stringify({ id, path: target, background: opts.background === true, hwnd });
  return new Promise(resolve => {
    const send = () => {
      if (!ctxProc || !ctxProc.stdin || !ctxProc.stdin.writable) { resolve({ ok: false, error: 'no-helper' }); return; }
      const timer = setTimeout(() => {
        ctxPending.delete(id);
        /* 菜单长时间没返回：某个 Shell 扩展可能卡死，重启宿主，下次右键重新来 */
        if (ctxProc === helper) stopCtxHelper();
        resolve({ ok: false, error: 'timeout' });
      }, 10 * 60 * 1000);
      if (timer.unref) timer.unref();
      ctxPending.set(id, { resolve, timer });
      try { ctxProc.stdin.write(payload + '\n'); }
      catch (err) {
        ctxPending.delete(id);
        clearTimeout(timer);
        resolve({ ok: false, error: 'write-failed' });
      }
    };
    if (ctxReady) { send(); return; }
    /* 首次右键时宿主可能还在编译 C#：等它就绪（正常 <1.5s），超时就回退应用内菜单 */
    let settled = false;
    const timer = setTimeout(() => {
      if (settled) return;
      settled = true;
      resolve({ ok: false, error: 'helper-timeout' });
    }, 3000);
    ctxWaiters.push(err => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      if (err) resolve(err); else send();
    });
  });
});

/* ---------- 用系统默认程序打开路径 / 应用（导入磁贴的条目） ---------- */
ipcMain.handle('native:openPath', async (_e, target) => {
  if (typeof target !== 'string' || !target.trim() || target.length > 4096 || target.includes('\0')) {
    return { ok: false, error: 'bad-path' };
  }
  try {
    const msg = await shell.openPath(target);
    return msg ? { ok: false, error: msg } : { ok: true };
  } catch (e) {
    return { ok: false, error: String(e && e.message || e) };
  }
});

/* ---------- 在资源管理器中定位（右键菜单用） ---------- */
ipcMain.handle('native:reveal', async (_e, target) => {
  if (typeof target !== 'string' || !target.trim() || target.length > 4096 || target.includes('\0')) {
    return { ok: false, error: 'bad-path' };
  }
  try {
    shell.showItemInFolder(target);
    return { ok: true };
  } catch (e) {
    return { ok: false, error: String(e && e.message || e) };
  }
});

/* ---------- 开始菜单外观：材质 / 圆角 / 边框，作用在系统菜单窗口上 ----------
   开始菜单只在被打开时才存在，所以除了「应用一次」，还可以挂一个常驻
   监听进程，在它每次出现时立刻套用同样的参数。 */
let smProc = null;

function stopStartMenuWatcher() {
  if (!smProc) return;
  const p = smProc;
  smProc = null;
  try { p.kill(); } catch (e) { /* 已经退出 */ }
}

function startStartMenuWatcher(args) {
  stopStartMenuWatcher();
  if (!PS) return false;
  const file = path.join(NATIVE_DIR, 'startmenu.ps1');
  if (!fs.existsSync(file)) return false;

  const p = spawn(PS, ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', file,
    '-Action', 'watch', ...args], { windowsHide: true });
  smProc = p;

  let buf = '';
  p.stdout.setEncoding('utf8');
  p.stdout.on('data', chunk => {
    buf += chunk;
    const lines = buf.split(/\r?\n/);
    buf = lines.pop() || '';
    for (const line of lines) {
      const t = line.trim();
      if (!t) continue;
      try {
        const msg = JSON.parse(t);
        if (win && !win.isDestroyed()) win.webContents.send('startmenu:event', msg);
      } catch (e) { /* 非 JSON 行忽略 */ }
    }
  });
  p.on('exit', () => { if (smProc === p) smProc = null; });
  p.on('error', () => { if (smProc === p) smProc = null; });
  return true;
}

function smArgs(opts) {
  const style = SM_STYLES.includes(opts.style) ? opts.style : 'system';
  const alpha = Math.max(0, Math.min(255, Number(opts.alpha) || 0));
  const tint = /^#[0-9a-fA-F]{6}$/.test(opts.tint || '') ? opts.tint : '#1B1636';
  const corner = SM_CORNERS.includes(opts.corner) ? opts.corner : 'default';
  const border = opts.border === 'none'
    ? 'none'
    : (/^#[0-9a-fA-F]{6}$/.test(opts.border || '') ? opts.border : 'auto');
  const theme = SM_THEMES.includes(opts.theme) ? opts.theme : 'auto';
  return ['-Style', style, '-Alpha', String(alpha), '-Tint', tint,
    '-Corner', corner, '-Border', border, '-Theme', theme];
}

ipcMain.handle('native:startmenu', async (_e, opts = {}) => {
  const action = ['apply', 'watch', 'stop', 'list', 'reset', 'winkey'].includes(opts.action)
    ? opts.action : 'apply';
  if (!PS) return { ok: false, error: 'unsupported-platform' };
  if (action === 'stop') { stopStartMenuWatcher(); return { ok: true, stopped: true }; }
  if (action === 'winkey') return runPS('startmenu.ps1', ['-Action', 'winkey'], 6000);

  const args = smArgs(opts);
  if (action === 'watch') {
    const ok = startStartMenuWatcher(args);
    return { ok, watching: ok };
  }
  return runPS('startmenu.ps1', ['-Action', action, ...args], action === 'apply' ? 12000 : 10000);
});

app.on('will-quit', stopStartMenuWatcher);
app.on('will-quit', stopCtxHelper);
app.on('will-quit', stopThumbHelper);

/* ---------- v1.0.21 网络 VPN：订阅 / 配置 / 内核 / 系统代理 ----------
   VPN 后端是一个独立模块（electron/vpn.js），这里只做挂载与退出清理。
   模块自己持有核心进程、订阅索引与日志缓冲。 */
const vpnModule = require('./vpn.js');
const vpnService = vpnModule(ipcMain, {
  app, dialog, NATIVE_DIR, PS, runPS, absPath,
  isWin: process.platform === 'win32'
});
app.on('will-quit', () => {
  try { vpnService.stopCore(); } catch (e) { /* 忽略 */ }
});

/* ---------- 压缩包：读取目录、解压到磁盘、创建压缩包 ---------- */
const ARCHIVE_FORMATS = ['zip', '7z', 'rar', 'tar', 'gztar'];
const ARCHIVE_EXTS = /\.(zip|7z|rar|tar|tgz|gz)$/i;

function archivePath(p, mustExist = true) {
  const file = absPath(p);
  if (!file || (mustExist && !fs.existsSync(file))) return null;
  return file;
}

/* Windows 原生桌面系统入口：真实 .lnk / 原生 shell 目标
   此电脑 / 下载 / 文档 的桌面图标与磁贴点击 → 应用内文件管理器（打包版） */
const SYSTEM_ENTRY_IDS = ['pc', 'recycle', 'network', 'control', 'settings', 'downloads', 'documents'];
const appExeForLinks = () => (app.isPackaged ? app.getPath('exe') : null);

ipcMain.handle('system:desktop', (_e, opts = {}) => {
  const id = String(opts.id || '');
  if (!SYSTEM_ENTRY_IDS.includes(id)) return { ok: false, error: 'bad-system-entry' };
  const action = ['shortcut', 'remove', 'open', 'target'].includes(opts.action) ? opts.action : 'shortcut';
  const args = ['-Action', action, '-Id', id];
  const exe = appExeForLinks();
  if (exe && (action === 'shortcut' || action === 'open')) args.push('-App', exe);
  return runPS('system.ps1', args, 10000);
});
ipcMain.handle('system:open', (_e, id) => {
  if (!SYSTEM_ENTRY_IDS.includes(id)) return { ok: false, error: 'bad-system-entry' };
  const args = ['-Action', 'open', '-Id', id];
  const exe = appExeForLinks();
  if (exe) args.push('-App', exe);
  return runPS('system.ps1', args, 10000);
});
/* 发行版能力：渲染层据此标注商店版不可用的系统级设置 */
ipcMain.handle('system:edition', () => ({
  store: STORE_EDITION,
  registryWrite: !STORE_EDITION,
  restrictedMessage: STORE_RESTRICTED_MSG
}));

/* ---------- 文件关联：把视频 / 解压缩登记为系统「打开方式」 ----------
   Windows 8+ 的 UserChoice 有哈希保护，程序不能静默改默认关联；
   这里只是把 InfiniteDesk 的 ProgID 写进 HKCU\Software\Classes 与各扩展名的
   OpenWithProgids，让用户在系统「打开方式」里能选到我们。 */
ipcMain.handle('system:fileassoc', (_e, opts = {}) => {
  const action = ['status', 'set', 'remove', 'removeall'].includes(opts.action) ? opts.action : 'status';
  const kind = opts.kind === 'archive' ? 'archive' : 'video';
  if (action === 'set' && !app.isPackaged) {
    return { ok: false, error: '需要在打包后的 InfiniteDesk 里注册（开发模式的可执行文件是 Electron）' };
  }
  const args = ['-Action', action];
  if (action === 'set' || action === 'remove') args.push('-Kind', kind);
  if (action === 'set') {
    const exe = app.getPath('exe');
    if (!exe) return { ok: false, error: 'no-exe' };
    args.push('-App', exe);
  }
  return runPS('fileassoc.ps1', args, 15000);
});

/* 本机音乐软件：检测（Win32 + UWP）与一键启动 */
ipcMain.handle('system:musicapps', () => runPS('system.ps1', ['-Action', 'musicapps'], 15000));
/* 当前正在播放的曲目：优先 WinRT 的 GSMTC 会话（system.ps1 里实现），
   拿不到再退回枚举播放器窗口标题。handler 见下方 system:applist 附近。 */
/* 磁盘信息：此电脑磁贴「磁盘信息」模式用 */
ipcMain.handle('system:disks', () => runPS('system.ps1', ['-Action', 'disks'], 8000));

/* ---------- 文件占用句柄：真实检测谁占着这个文件 ----------
   垃圾箱磁贴「删除前结束占用进程」靠它：native/handles.ps1 用系统自带的
   Restart Manager（rstrtmgr.dll）列出占用文件的真实进程，不需要管理员权限。
   白名单：路径最多 50 个（每个非空、≤1024 字符、不含 \0），pid 最多 200 个正整数；
   超限一律回 {ok:false,error:'bad-args'}，不抛异常。 */
const HANDLE_MAX_PATHS = 50;
const HANDLE_MAX_PATH_LEN = 1024;
const HANDLE_MAX_PIDS = 200;
const HANDLE_MAX_PID = 4194304;   /* Windows PID 上限 2^22 */
/* 最近一次扫描过的路径：kill 时拿它二次复核，避免误杀无关进程 */
let handlePaths = [];
/* 文件管理器最近浏览的目录：渲染层只给文件名时用它补成绝对路径 */
let handleBaseDir = '';

function resolveHandlePath(t) {
  if (path.isAbsolute(t)) return path.normalize(t);
  const direct = path.resolve(t);
  if (fs.existsSync(direct)) return direct;
  if (handleBaseDir) {
    const joined = path.resolve(handleBaseDir, t);
    if (fs.existsSync(joined)) return joined;
  }
  return direct;
}

function handlePathList(names) {
  if (!Array.isArray(names) || names.length > HANDLE_MAX_PATHS) return null;
  const out = [];
  for (const n of names) {
    if (typeof n !== 'string') return null;
    const t = n.trim();
    if (!t || t.length > HANDLE_MAX_PATH_LEN || t.includes('\0')) return null;
    out.push(resolveHandlePath(t));
  }
  return out;
}

function handlePidList(pids) {
  if (!Array.isArray(pids) || pids.length > HANDLE_MAX_PIDS) return null;
  const out = [];
  for (const p of pids) {
    if (typeof p !== 'number' || !Number.isInteger(p) || p <= 0 || p > HANDLE_MAX_PID) return null;
    out.push(p);
  }
  return out;
}

/* 逐个文件扫描：{ok,items:[{path,procs:[{pid,name}]}]} */
ipcMain.handle('fs:scanhandles', async (_e, names) => {
  const paths = handlePathList(names);
  if (!paths) return { ok: false, error: 'bad-args' };
  if (!paths.length) return { ok: true, items: [] };
  const r = await runPS('handles.ps1', ['-Action', 'scan', '-Paths', paths.join('|')], 25000);
  if (r && r.ok) handlePaths = paths;
  return r;
});
/* 汇总成一份进程表：{ok,procs:[{pid,name,files}]} */
ipcMain.handle('fs:listhandles', async (_e, names) => {
  const paths = handlePathList(names);
  if (!paths) return { ok: false, error: 'bad-args' };
  if (!paths.length) return { ok: true, procs: [] };
  const r = await runPS('handles.ps1', ['-Action', 'scan', '-Paths', paths.join('|')], 25000);
  if (!r || !r.ok) return r;
  handlePaths = paths;
  const map = new Map();
  for (const it of (r.items || [])) {
    for (const p of (it.procs || [])) {
      const cur = map.get(p.pid);
      if (cur) cur.files++;
      else map.set(p.pid, { pid: p.pid, name: p.name || '', files: 1 });
    }
  }
  return { ok: true, procs: [...map.values()] };
});
/* 结束占用进程：脚本会先复核这些 pid 确实占着上面的文件才动手 */
ipcMain.handle('fs:killhandles', async (_e, pids, paths) => {
  const list = handlePidList(pids);
  if (!list) return { ok: false, error: 'bad-args' };
  if (!list.length) return { ok: true, killed: [], failed: [] };
  let use;
  if (paths !== undefined && paths !== null) {
    use = handlePathList(paths);
    if (!use) return { ok: false, error: 'bad-args' };
  } else {
    use = handlePaths.slice();
  }
  if (!use.length) return { ok: false, error: 'no-paths' };
  return runPS('handles.ps1', ['-Action', 'kill', '-Paths', use.join('|'), '-PidList', list.join('|')], 30000);
});
/* 解析快捷方式 / 可执行文件：拖进磁贴的 .lnk 靠它拿到真实目标与图标 */
ipcMain.handle('system:resolve', (_e, p) => {
  if (typeof p !== 'string' || !p || p.length > 1024 || p.includes('\0')) {
    return { ok: false, error: 'bad-path' };
  }
  return runPS('system.ps1', ['-Action', 'resolve', '-Target', p], 12000);
});
/* 真实系统性能数据：CPU / 内存 / 磁盘。
   直接用 Node 的 os 模块采样，不用 PowerShell —— 频率高、延迟低。
   第一次调用会建立一个采样基线，第二次调用起才有百分比。 */
let cpuSample = null;
function cpuUsage() {
  const c = os.cpus();
  let idle = 0, total = 0;
  for (const cpu of c) {
    for (const k of Object.keys(cpu.times)) total += cpu.times[k];
    idle += cpu.times.idle;
  }
  const now = { idle, total };
  let usage = 0;
  if (cpuSample) {
    const dIdle = now.idle - cpuSample.idle;
    const dTotal = now.total - cpuSample.total;
    if (dTotal > 0) usage = Math.max(0, Math.min(100, Math.round((1 - dIdle / dTotal) * 100)));
  }
  cpuSample = now;
  return usage;
}
ipcMain.handle('system:stats', () => {
  try {
    const mem = { total: os.totalmem(), free: os.freemem() };
    const load = os.loadavg();
    return {
      ok: true,
      cpu: cpuUsage(),
      cpuCores: os.cpus().length,
      memTotal: mem.total,
      memFree: mem.free,
      memUsed: mem.total - mem.free,
      load1: load[0] || 0,
      uptime: Math.floor(os.uptime())
    };
  } catch (e) {
    return { ok: false, error: String(e && e.message || e) };
  }
});
/* 打开系统设置页（ms-settings: 深链）—— 快捷开关磁贴里那些
   需要管理员权限才能真切换的项（无线网 / 蓝牙 / 飞行模式 / 夜间模式），
   改为直达系统自己的设置页，不假装自己能改。 */
ipcMain.handle('system:opensettings', (_e, uri) => {
  const ALLOWED = [
    'ms-settings:network-wifi', 'ms-settings:bluetooth', 'ms-settings:airplaneplane',
    'ms-settings:nightlight', 'ms-settings:project', 'ms-settings:power',
    'ms-settings:display', 'ms-settings:personalization'
  ];
  if (typeof uri !== 'string' || !ALLOWED.includes(uri)) return { ok: false, error: 'bad-uri' };
  try {
    shell.openExternal(uri);
    return { ok: true };
  } catch (e) {
    return { ok: false, error: String(e && e.message || e) };
  }
});
ipcMain.handle('system:launchapp', (_e, target) => {
  if (typeof target !== 'string' || target.length > 1024 || target.includes('\0')) {
    return { ok: false, error: 'bad-target' };
  }
  const uwp = /^shell:AppsFolder\\[\w.-]+!.+$/i.test(target);
  if (!uwp && !/\.exe$/i.test(target) && !/\.lnk$/i.test(target)) return { ok: false, error: 'bad-target' };
  return runPS('system.ps1', ['-Action', 'launchapp', '-Target', target], 8000);
});

/* ---------- 输入法磁贴：微软拼音 全拼/双拼(含小鹤) / 微软五笔 ---------- */
const IME_MODES = ['full', 'sp-ms', 'sp-zrm', 'sp-abc', 'sp-jj', 'sp-zg', 'sp-xiaohe', 'wubi', 'pinyin'];
ipcMain.handle('ime:get', () => runPS('ime.ps1', ['-Action', 'get'], 8000));
ipcMain.handle('ime:set', (_e, mode) => {
  if (!IME_MODES.includes(mode)) return { ok: false, error: 'bad-mode' };
  return runPS('ime.ps1', ['-Action', 'set', '-Mode', mode], 15000);
});
/* 全量已安装应用（UWP + Win32）：大文件夹磁贴归类用 */
ipcMain.handle('system:applist', () => runPS('system.ps1', ['-Action', 'applist'], 20000));
/* 系统媒体会话：读曲目 / 下发播放暂停 */
ipcMain.handle('system:nowplaying', () => runPS('system.ps1', ['-Action', 'nowplaying'], 12000));
ipcMain.handle('system:mediacmd', (_e, cmd) => {
  const ok = ['playpause', 'next', 'prev', 'stop', 'play', 'pause'].includes(cmd) ? cmd : 'playpause';
  return runPS('system.ps1', ['-Action', 'mediacmd', '-Cmd', ok], 12000);
});
/* 无线电：Wi-Fi / 蓝牙真实状态与开关 */
ipcMain.handle('system:radios', () => runPS('system.ps1', ['-Action', 'radios'], 12000));
ipcMain.handle('system:radiotoggle', (_e, opts = {}) => {
  const app = ['wifi', 'bluetooth', 'all'].includes(opts.app) ? opts.app : 'all';
  return runPS('system.ps1', ['-Action', 'radiotoggle', '-App', app, '-Id', opts.on ? 'on' : 'off'], 15000);
});
/* 夜间护眼滤镜浮层 */
ipcMain.handle('eyecare:set', (_e, opts = {}) => setEyeCare(opts.on === true, opts.level));
ipcMain.handle('archive:probe', () => runPS('archive.ps1', ['-Action', 'probe'], 8000));

ipcMain.handle('archive:list', async (_e, p) => {
  const file = archivePath(p);
  if (!file || !ARCHIVE_EXTS.test(file)) return { ok: false, error: 'bad-archive' };
  return runPS('archive.ps1', ['-Action', 'list', '-Archive', file], 20000);
});

ipcMain.handle('archive:extract', async (_e, opts = {}) => {
  const file = archivePath(opts.archive);
  const dest = opts.dest ? absPath(opts.dest) : null;
  if (!file || !ARCHIVE_EXTS.test(file) || (opts.dest && !dest)) return { ok: false, error: 'bad-args' };
  const args = ['-Action', 'extract', '-Archive', file];
  if (dest) args.push('-Dest', dest);
  return runPS('archive.ps1', args, 60000);
});

ipcMain.handle('archive:compress', async (_e, opts = {}) => {
  const file = archivePath(opts.archive, false);
  const format = ARCHIVE_FORMATS.includes(opts.format) ? opts.format : 'zip';
  const sources = Array.isArray(opts.sources) ? opts.sources.slice(0, 200).map(p => absPath(p)).filter(Boolean) : [];
  if (!file || !sources.length) return { ok: false, error: 'bad-args' };
  return runPS('archive.ps1',
    ['-Action', 'compress', '-Archive', file, '-Source', ...sources, '-Format', format], 90000);
});

/* ---------- 文件系统：给文件管理器读取真实磁盘 ----------
   只做用户自己就能在资源管理器里做的事：列目录、搜索、预览、新建、改名、进回收站。
   所有路径都在主进程里 resolve 成绝对路径，不接受空串与超长路径。 */
const HIDDEN_RE = /^(desktop\.ini|thumbs\.db|\$recycle\.bin|system volume information|pagefile\.sys|hiberfil\.sys|swapfile\.sys)$/i;
const IMG_RE = /\.(png|jpe?g|gif|webp|bmp|svg|ico)$/i;
const TEXT_RE = /\.(txt|md|markdown|json|jsonc|js|mjs|cjs|ts|tsx|jsx|css|scss|html|htm|xml|yml|yaml|ini|conf|log|csv|tsv|py|java|c|cpp|h|hpp|cs|go|rs|sh|bat|cmd|ps1|toml|env|lrc|srt|ass|vtt)$/i;
const INDEX_SKIP = new Set(['node_modules', '.git', '.svn', '__pycache__', 'AppData', 'Windows',
  '$Recycle.Bin', 'System Volume Information', 'ProgramData', 'Recovery', 'node_modules/.cache']);
const INDEX_FILE = () => path.join(app.getPath('userData'), 'file-index.json');
let indexCache = null;

function absPath(p) {
  if (typeof p !== 'string' || !p.trim() || p.length > 4096 || p.includes('\0')) return null;
  try { return path.resolve(p.trim()); } catch (e) { return null; }
}

/* Everything 风格查询语法：多关键词 AND，支持 ext: / size:>10m / path: / file: / dir: */
function parseQuery(raw) {
  const text = String(raw || '').trim();
  const q = { terms: [], ext: null, min: null, max: null, path: null, filesOnly: false, dirsOnly: false, raw: text };
  const sizeNum = v => {
    const m = /^(>=|<=|>|<)?\s*([\d.]+)\s*(b|k|kb|m|mb|g|gb|t|tb)?$/i.exec(v || '');
    if (!m) return null;
    const unit = (m[3] || 'b').toLowerCase();
    const mult = unit.startsWith('t') ? 1e12 : unit.startsWith('g') ? 1e9 : unit.startsWith('m') ? 1e6 : unit.startsWith('k') ? 1e3 : 1;
    return { op: m[1] || '>=', value: parseFloat(m[2]) * mult };
  };
  text.split(/\s+/).forEach(tok => {
    if (!tok) return;
    const m = /^([\w-]+):(.*)$/.exec(tok);
    if (!m) { q.terms.push(tok.toLowerCase()); return; }
    const key = m[1].toLowerCase(), val = m[2];
    if (key === 'ext' && val) q.ext = val.replace(/^\./, '').toLowerCase();
    else if (key === 'path' && val) q.path = val.toLowerCase();
    else if (key === 'file') q.filesOnly = true;
    else if (key === 'dir') q.dirsOnly = true;
    else if (key === 'size') {
      const s = sizeNum(val);
      if (s) { if (s.op === '<' || s.op === '<=') q.max = s.value; else q.min = s.value; }
    } else q.terms.push(tok.toLowerCase());
  });
  return q;
}

function queryMatch(e, q) {
  if (!q.terms.length && !q.ext && !q.path && !q.min && !q.max) return false;
  const name = String(e.name || '').toLowerCase();
  const p = String(e.path || '').toLowerCase();
  if (q.ext) {
    const ext = path.extname(name).slice(1).toLowerCase();
    if (ext !== q.ext && !name.endsWith('.' + q.ext)) return false;
  }
  if (q.path && !p.includes(q.path)) return false;
  if (q.filesOnly && e.isDir) return false;
  if (q.dirsOnly && !e.isDir) return false;
  const size = e.size || 0;
  if (q.min != null && size < q.min) return false;
  if (q.max != null && size > q.max) return false;
  return q.terms.every(t => name.includes(t) || p.includes(t));
}

function queryScore(e, q) {
  const name = String(e.name || '').toLowerCase();
  const first = q.terms[0] || '';
  let s = 0;
  if (first && name.startsWith(first)) s += 100;
  if (first && name.indexOf(first) === 1) s += 40;
  if (name.length < 24) s += 10;
  return s + Math.min(20, (e.mtime || 0) / 1e12);
}

function loadIndex() {
  if (indexCache) return indexCache;
  try {
    const raw = JSON.parse(fs.readFileSync(INDEX_FILE(), 'utf8'));
    if (Array.isArray(raw.entries)) { indexCache = raw; return raw; }
  } catch (e) { /* 首次没有索引 */ }
  return null;
}

ipcMain.handle('fs:drives', async () => {
  /* v1.0.11 — 原来只做 A–Z 逐字母 fsp.access 探测：
       ① 拿不到卷标 / 容量 / 盘类型，光驱没介质时干脆不出现；
       ② 与「此电脑」磁贴用的 system:disks（Win32_LogicalDisk）口径不一致，
          两处列出来的盘不一样。
       现在统一走 system.ps1 的 disks 动作（DriveType 2/3/4/5 全取，含光驱），
       探不到就退回原来的字母探测，保证至少还能列盘。 */
  try {
    const r = await runPS('system.ps1', ['-Action', 'disks'], 9000);
    if (r && r.ok && Array.isArray(r.disks) && r.disks.length) {
      return {
        ok: true,
        drives: r.disks.map(d => ({
          name: d.name, path: d.name + '\\',
          label: d.label || '', total: Number(d.total) || 0, free: Number(d.free) || 0,
          type: Number(d.type) || 3
        }))
      };
    }
  } catch (e) { /* 退回字母探测 */ }
  const out = [];
  const letters = [];
  for (let c = 65; c <= 90; c++) letters.push(String.fromCharCode(c));
  await Promise.all(letters.map(async L => {
    const root = L + ':\\';
    try {
      await fsp.access(root);
      out.push({ name: L + ':', path: root, label: '', total: 0, free: 0, type: 3 });
    } catch (e) { /* 没有这个盘 */ }
  }));
  out.sort((a, b) => a.name.localeCompare(b.name));
  return { ok: true, drives: out };
});

ipcMain.handle('fs:home', async () => {
  const home = app.getPath('home');
  const pick = (name, sub) => {
    const p = sub ? path.join(home, sub) : path.join(home, name);
    return { name, path: p, exists: fs.existsSync(p) };
  };
  return {
    ok: true,
    home,
    shortcuts: [
      { name: '桌面', path: app.getPath('desktop') },
      { name: '下载', path: app.getPath('downloads') },
      { name: '文档', path: app.getPath('documents') },
      { name: '图片', path: app.getPath('pictures') },
      { name: '音乐', path: app.getPath('music') },
      { name: '视频', path: app.getPath('videos') },
      { name: '用户目录', path: home }
    ].filter(x => x.path)
  };
});

ipcMain.handle('fs:list', async (_e, p) => {
  const dir = absPath(p);
  if (!dir) return { ok: false, error: 'bad-path' };
  /* 记下最近浏览的目录：句柄扫描只拿到文件名时用它补成绝对路径 */
  handleBaseDir = dir;
  try {
    const ents = await fsp.readdir(dir, { withFileTypes: true });
    const items = [];
    for (const e of ents) {
      const full = path.join(dir, e.name);
      let st = null;
      try { st = await fsp.stat(full); } catch (err) { continue; }
      const isDir = st.isDirectory();
      items.push({
        name: e.name,
        path: full,
        isDir,
        size: isDir ? 0 : st.size,
        mtime: st.mtimeMs,
        hidden: e.name.startsWith('.') || HIDDEN_RE.test(e.name)
      });
    }
    const parent = path.dirname(dir);
    return { ok: true, dir, items, parent: parent === dir ? null : parent };
  } catch (err) {
    return { ok: false, error: err.code || 'read-failed', message: String(err.message || err) };
  }
});

/* ---------- v1.0.21 视频文件夹：原生选目录 + 递归嗅探本地视频 ----------
   之前播放器只能「多选单文件」，加不进整个文件夹；
   这里给一条完整的路：原生目录对话框选文件夹 → 递归扫描视频文件 → 交给播放器。 */
const VIDEO_EXT_RE = /\.(mp4|m3u8|mkv|webm|mov|m4v|avi|wmv|flv|ts|ogv|mpg|mpeg|3gp|rmvb|rm|m2ts|vob|divx|f4v|mts|asf|rmp)$/i;
const SUB_EXT_RE = /\.(srt|vtt|ass|ssa|sub)$/i;

/* 原生「选择文件夹」对话框：Electron 的 dialog 只在主进程可用，
   渲染进程拿不到 —— 这里开一条 IPC 让播放器能选目录。 */
ipcMain.handle('fs:pickdir', async (e, opts = {}) => {
  const win = BrowserWindow.fromWebContents(e.sender);
  const multi = opts.multi !== false;
  const r = await dialog.showOpenDialog(win || undefined, {
    title: '选择视频文件夹',
    properties: multi ? ['openDirectory', 'multiSelections'] : ['openDirectory'],
    buttonLabel: '选择文件夹'
  });
  if (r.canceled || !r.filePaths || !r.filePaths.length) return { ok: false, canceled: true, paths: [] };
  return { ok: true, paths: r.filePaths };
});

/* 递归嗅探一个目录里的视频文件（顺便把同名外挂字幕一起带上）。
   limit / depth 有上限，防止误选「C:\」把整盘扫一遍。 */
ipcMain.handle('fs:scanvideos', async (_e, opts = {}) => {
  const dir = absPath(opts.dir);
  if (!dir) return { ok: false, error: 'bad-path' };
  const limit = Math.min(2000, Math.max(1, Number(opts.limit) || 800));
  const maxDepth = Math.min(6, Math.max(1, Number(opts.depth) || 3));
  const wantSub = opts.subs !== false;
  const out = [];
  let truncated = false;
  const walk = async (d, depth) => {
    if (depth > maxDepth || out.length >= limit) { if (out.length >= limit) truncated = true; return; }
    let ents;
    try { ents = await fsp.readdir(d, { withFileTypes: true }); }
    catch (e) { return; }
    for (const en of ents) {
      if (out.length >= limit) { truncated = true; return; }
      const name = en.name;
      if (name.startsWith('.') || HIDDEN_RE.test(name)) continue;
      const full = path.join(d, name);
      if (en.isDirectory()) {
        if (INDEX_SKIP.has(name)) continue;
        await walk(full, depth + 1);
        continue;
      }
      let isDir = false, size = 0, mtime = 0;
      try { const st = await fsp.stat(full); isDir = st.isDirectory(); size = st.size; mtime = st.mtimeMs; }
      catch (e) { continue; }
      if (isDir) continue;
      if (VIDEO_EXT_RE.test(name)) {
        out.push({ path: full, name, size, mtime, kind: 'video' });
      } else if (wantSub && SUB_EXT_RE.test(name)) {
        out.push({ path: full, name, size, mtime, kind: 'sub' });
      }
    }
  };
  try { await walk(dir, 0); }
  catch (e) { return { ok: false, error: e.code || 'scan-failed', message: String(e.message || e) }; }
  out.sort((a, b) => a.path.localeCompare(b.path));
  return { ok: true, dir, items: out, truncated };
});

ipcMain.handle('fs:search', async (_e, opts = {}) => {
  const root = absPath(opts.path);
  const raw = String(opts.q || '').trim();
  if (!root || !raw) return { ok: false, error: 'bad-args' };
  const query = parseQuery(raw);
  const limit = Math.min(800, Math.max(20, Number(opts.limit) || 400));
  const maxDepth = Math.min(12, Math.max(1, Number(opts.depth) || 6));
  const budget = Math.min(15000, Math.max(1000, Number(opts.budget) || 7000));
  const started = Date.now();
  const out = [];

  async function walk(dir, depth) {
    if (out.length >= limit || depth > maxDepth || Date.now() - started > budget) return;
    let ents;
    try { ents = await fsp.readdir(dir, { withFileTypes: true }); } catch (e) { return; }
    for (const e of ents) {
      if (out.length >= limit || Date.now() - started > budget) return;
      if (e.name.startsWith('$') || INDEX_SKIP.has(e.name)) continue;
      const full = path.join(dir, e.name);
      const isDir = e.isDirectory();
      const item = {
        name: e.name, path: full, isDir,
        size: 0, mtime: 0, hidden: e.name.startsWith('.') || HIDDEN_RE.test(e.name)
      };
      if (queryMatch(item, query)) {
        try {
          const st = await fsp.stat(full);
          item.size = st.isDirectory() ? 0 : st.size;
          item.mtime = st.mtimeMs;
        } catch (err) { /* 文件可能在扫描期间被移走 */ }
        out.push(item);
      }
      if (isDir) await walk(full, depth + 1);
    }
  }

  await walk(root, 0);
  return {
    ok: true, items: out, root,
    truncated: out.length >= limit || Date.now() - started > budget,
    ms: Date.now() - started
  };
});

/* ---------- 文件封面：Windows Shell 缩略图（IShellItemImageFactory） ----------
   文件管理器里每个文件都显示资源管理器那样的封面（图片 / 视频 / PDF / Office
   文档是真实缩略图，其余文件退回系统文件类型图标）。宿主是 native/thumbs.ps1
   -Serve：首次请求时启动并编译一次 C#，之后每行 "id\t尺寸\t路径" 并发取图，
   回一行 JSON（dataURL PNG）。主进程做 400 条 LRU 缓存 + 并发去重，
   宿主空闲 45 秒自动退出把 PowerShell 的内存还给系统。 */
let thumbProc = null;
let thumbSeq = 0;
let thumbBuf = '';
let thumbIdleT = null;
let thumbCache = new Map();          // key -> dataURL
const thumbPending = new Map();      // id -> { resolve, timer }
const thumbInflight = new Map();     // key -> Promise

function stopThumbHelper() {
  const p = thumbProc;
  thumbProc = null;
  thumbBuf = '';
  if (thumbIdleT) { clearTimeout(thumbIdleT); thumbIdleT = null; }
  if (p) { try { p.kill(); } catch (e) { /* 已退出 */ } }
  for (const [, pend] of thumbPending) {
    clearTimeout(pend.timer);
    try { pend.resolve({ ok: false, error: 'helper-stopped' }); } catch (e) { /* 忽略 */ }
  }
  thumbPending.clear();
}

function scheduleThumbIdle() {
  if (thumbIdleT) clearTimeout(thumbIdleT);
  thumbIdleT = setTimeout(() => {
    thumbIdleT = null;
    if (thumbPending.size === 0) stopThumbHelper();
  }, 45 * 1000);
  if (thumbIdleT.unref) thumbIdleT.unref();
}

function ensureThumbHelper() {
  if (thumbIdleT) { clearTimeout(thumbIdleT); thumbIdleT = null; }
  if (thumbProc && !thumbProc.killed && thumbProc.exitCode === null) return thumbProc;
  if (!PS) return null;
  const file = path.join(NATIVE_DIR, 'thumbs.ps1');
  if (!fs.existsSync(file)) return null;
  let p;
  try {
    p = spawn(PS, ['-NoProfile', '-NonInteractive', '-Sta', '-ExecutionPolicy', 'Bypass', '-File', file, '-Serve', '-Size', '128'],
      { windowsHide: true });
  } catch (e) { return null; }
  thumbProc = p;
  thumbBuf = '';
  p.stdout.setEncoding('utf8');
  p.stdout.on('data', chunk => {
    thumbBuf += chunk;
    const lines = thumbBuf.split(/\r?\n/);
    thumbBuf = lines.pop() || '';
    for (const line of lines) {
      const t = line.trim();
      if (!t) continue;
      let msg = null;
      try { msg = JSON.parse(t); } catch (e) { continue; }
      const pend = thumbPending.get(msg.id);
      if (!pend) continue;
      thumbPending.delete(msg.id);
      clearTimeout(pend.timer);
      if (msg.ok && typeof msg.data === 'string' && msg.data.indexOf('data:image/') === 0) {
        pend.resolve({ ok: true, data: msg.data });
      } else {
        pend.resolve({ ok: false, error: msg.error || 'no-image' });
      }
    }
  });
  p.stderr.on('data', () => { /* 忽略脚本诊断输出 */ });
  p.on('error', () => { if (thumbProc === p) thumbProc = null; });
  p.on('exit', () => {
    if (thumbProc === p) { thumbProc = null; thumbBuf = ''; }
    for (const [id, pend] of thumbPending) {
      thumbPending.delete(id);
      clearTimeout(pend.timer);
      try { pend.resolve({ ok: false, error: 'helper-exit' }); } catch (e) { /* 忽略 */ }
    }
  });
  return p;
}

function shellThumb(file, px) {
  const proc = ensureThumbHelper();
  if (!proc || !proc.stdin || !proc.stdin.writable) return Promise.resolve({ ok: false, error: 'no-helper' });
  const id = ++thumbSeq;
  return new Promise(resolve => {
    const timer = setTimeout(() => {
      thumbPending.delete(id);
      /* 某个 Shell 缩略图扩展卡住：重启宿主，别让后面所有封面都被堵住 */
      if (thumbProc === proc) stopThumbHelper();
      resolve({ ok: false, error: 'timeout' });
    }, 15000);
    if (timer.unref) timer.unref();
    thumbPending.set(id, { resolve, timer });
    try {
      proc.stdin.write(id + '\t' + px + '\t' + file + '\n');
    } catch (e) {
      thumbPending.delete(id);
      clearTimeout(timer);
      resolve({ ok: false, error: 'write-failed' });
    }
  });
}

ipcMain.handle('fs:thumb', async (_e, p, size) => {
  const file = absPath(p);
  if (!file) return { ok: false, error: 'bad-path' };
  const px = size === 256 ? 256 : (size === 192 ? 192 : 128);
  let st = null;
  try { st = await fsp.stat(file); } catch (e) { return { ok: false, error: 'missing' }; }
  if (st.isDirectory()) return { ok: false, error: 'dir' };
  const key = px + '|' + file.toLowerCase() + '|' + Math.round(st.mtimeMs) + '|' + st.size;
  const hit = thumbCache.get(key);
  if (hit) {
    /* LRU：命中后挪到队尾 */
    thumbCache.delete(key);
    thumbCache.set(key, hit);
    return { ok: true, data: hit, cached: true };
  }
  if (thumbInflight.has(key)) return thumbInflight.get(key);
  const job = (async () => {
    const r = await shellThumb(file, px);
    if (r.ok && typeof r.data === 'string') {
      if (thumbCache.size >= 400) {
        const first = thumbCache.keys().next().value;
        if (first !== undefined) thumbCache.delete(first);
      }
      thumbCache.set(key, r.data);
      return { ok: true, data: r.data };
    }
    return { ok: false, error: r.error || 'no-image' };
  })();
  thumbInflight.set(key, job);
  try {
    return await job;
  } finally {
    thumbInflight.delete(key);
    scheduleThumbIdle();
  }
});

ipcMain.handle('fs:preview', async (_e, p) => {
  const file = absPath(p);
  if (!file) return { ok: false, error: 'bad-path' };
  let st = null;
  try { st = await fsp.stat(file); } catch (err) { return { ok: false, error: 'missing' }; }
  if (st.isDirectory()) return { ok: true, kind: 'folder', size: 0 };
  if (st.size > 12 * 1024 * 1024) return { ok: true, kind: 'toolarge', size: st.size };

  if (IMG_RE.test(file)) {
    try {
      const buf = await fsp.readFile(file);
      const ext = path.extname(file).slice(1).toLowerCase();
      const mime = ext === 'svg' ? 'image/svg+xml'
        : 'image/' + (ext === 'jpg' ? 'jpeg' : ext === 'ico' ? 'x-icon' : ext);
      return { ok: true, kind: 'image', data: `data:${mime};base64,${buf.toString('base64')}`, size: st.size };
    } catch (err) { return { ok: false, error: 'read-failed' }; }
  }

  if (TEXT_RE.test(file)) {
    try {
      const buf = await fsp.readFile(file);
      const text = buf.subarray(0, 120 * 1024).toString('utf8');
      return { ok: true, kind: 'text', text, size: st.size, truncated: st.size > 120 * 1024 };
    } catch (err) { return { ok: false, error: 'read-failed' }; }
  }

  return { ok: true, kind: 'other', size: st.size, ext: path.extname(file).slice(1).toLowerCase() };
});

ipcMain.handle('fs:open', async (_e, p) => {
  const file = absPath(p);
  if (!file) return { ok: false, error: 'bad-path' };
  const msg = await shell.openPath(file);
  return msg ? { ok: false, error: msg } : { ok: true };
});

ipcMain.handle('fs:reveal', async (_e, p) => {
  const file = absPath(p);
  if (!file) return { ok: false, error: 'bad-path' };
  shell.showItemInFolder(file);
  return { ok: true };
});

ipcMain.handle('fs:mkdir', async (_e, dir, name) => {
  const base = absPath(dir);
  const clean = String(name || '').replace(/[\\/:*?"<>|]/g, '').trim().slice(0, 80);
  if (!base || !clean) return { ok: false, error: 'bad-name' };
  const target = path.join(base, clean);
  try {
    await fsp.mkdir(target);
    return { ok: true, path: target };
  } catch (err) { return { ok: false, error: err.code || 'mkdir-failed' }; }
});

ipcMain.handle('fs:rename', async (_e, p, name) => {
  const from = absPath(p);
  const clean = String(name || '').replace(/[\\/:*?"<>|]/g, '').trim().slice(0, 120);
  if (!from || !clean) return { ok: false, error: 'bad-name' };
  const to = path.join(path.dirname(from), clean);
  try {
    await fsp.rename(from, to);
    return { ok: true, path: to };
  } catch (err) { return { ok: false, error: err.code || 'rename-failed' }; }
});

ipcMain.handle('fs:trash', async (_e, p) => {
  const file = absPath(p);
  if (!file) return { ok: false, error: 'bad-path' };
  try {
    await shell.trashItem(file);
    return { ok: true };
  } catch (err) { return { ok: false, error: String(err.message || err) }; }
});

ipcMain.handle('fs:props', async (_e, p) => {
  const file = absPath(p);
  if (!file) return { ok: false, error: 'bad-path' };
  try {
    const st = await fsp.stat(file);
    let count = null;
    if (st.isDirectory()) {
      try { count = (await fsp.readdir(file)).length; } catch (e) { count = null; }
    }
    return {
      ok: true, path: file, name: path.basename(file),
      isDir: st.isDirectory(), size: st.size,
      created: st.birthtimeMs, modified: st.mtimeMs, accessed: st.atimeMs,
      count, ext: path.extname(file).slice(1).toLowerCase()
    };
  } catch (err) { return { ok: false, error: err.code || 'stat-failed' }; }
});

/* ---------- Everything 式文件索引：建一次索引，之后搜索只读内存 ---------- */
async function doIndexStatus() {
  const idx = loadIndex();
  return {
    ok: true,
    exists: !!idx,
    count: idx ? idx.entries.length : 0,
    updated: idx ? idx.updated : 0,
    roots: idx ? idx.roots : []
  };
}

async function doIndex(opts = {}) {
  const wanted = Array.isArray(opts.roots) && opts.roots.length
    ? opts.roots.slice(0, 8).map(absPath).filter(Boolean)
    : [app.getPath('home')];
  if (!wanted.length) return { ok: false, error: 'bad-roots' };
  const max = Math.min(80000, Math.max(1000, Number(opts.max) || 40000));
  const budget = Math.min(120000, Math.max(2000, Number(opts.budget) || 45000));
  const started = Date.now();
  const entries = [];
  const seen = new Set();

  for (const root of wanted) {
    const stack = [root];
    while (stack.length && entries.length < max && Date.now() - started < budget) {
      const dir = stack.pop();
      if (seen.has(dir)) continue;
      seen.add(dir);
      let ents;
      try { ents = await fsp.readdir(dir, { withFileTypes: true }); } catch (e) { continue; }
      for (const e of ents) {
        if (entries.length >= max || Date.now() - started > budget) break;
        if (e.name.startsWith('$') || INDEX_SKIP.has(e.name) || e.name.startsWith('.')) continue;
        const full = path.join(dir, e.name);
        const isDir = e.isDirectory();
        if (isDir) stack.push(full);
        let size = 0, mtime = 0;
        try {
          const st = await fsp.stat(full);
          size = st.isDirectory() ? 0 : st.size;
          mtime = st.mtimeMs;
        } catch (err) { continue; }
        entries.push({ name: e.name, path: full, isDir, size, mtime });
      }
    }
  }

  indexCache = { updated: Date.now(), roots: wanted, count: entries.length, entries };
  try {
    fs.writeFileSync(INDEX_FILE(), JSON.stringify(indexCache), 'utf8');
  } catch (e) { /* 索引写盘失败也能在本会话内使用 */ }
  return { ok: true, count: entries.length, ms: Date.now() - started, roots: wanted, truncated: entries.length >= max };
}

async function doQuery(opts = {}) {
  const idx = loadIndex();
  if (!idx) return { ok: false, error: 'no-index', hint: '先建立索引' };
  const q = parseQuery(opts.q);
  if (!q.terms.length && !q.ext && !q.path && !q.min && !q.max) return { ok: true, items: [], total: 0 };
  const sort = String(opts.sort || 'relevance');
  const limit = Math.min(1000, Math.max(20, Number(opts.limit) || 500));
  const started = Date.now();
  const matched = [];
  for (const e of idx.entries) {
    if (!queryMatch(e, q)) continue;
    matched.push(e);
  }
  if (sort === 'name') matched.sort((a, b) => a.name.localeCompare(b.name, 'zh-CN'));
  else if (sort === 'size') matched.sort((a, b) => (b.size || 0) - (a.size || 0));
  else if (sort === 'time') matched.sort((a, b) => (b.mtime || 0) - (a.mtime || 0));
  else matched.sort((a, b) => queryScore(b, q) - queryScore(a, q));
  return {
    ok: true, items: matched.slice(0, limit), total: matched.length,
    truncated: matched.length > limit, indexed: idx.count, updated: idx.updated,
    ms: Date.now() - started
  };
}

ipcMain.handle('fs:indexStatus', () => doIndexStatus());
ipcMain.handle('fs:index', (_e, opts) => doIndex(opts || {}));
ipcMain.handle('fs:query', (_e, opts) => doQuery(opts || {}));

/* ---------- FTP 轻客户端（PASV，仅 LIST / 下载），不引第三方库 ---------- */
const net = require('net');

function ftpParseListLine(line) {
  /* UNIX 风格: -rw-r--r-- 1 owner group 1234 Nov 30 10:00 name */
  const m = /^([\-dlbcps][rwxsStT\-]{9})\s+\d+\s+(\S+)\s+(\S+)\s+(\d+)\s+(\w{3}\s+\d{1,2}\s+(?:\d{2}:\d{2}|\d{4}))\s+(.*)$/.exec(line);
  if (m) {
    const isDir = m[1][0] === 'd';
    return { name: m[6], isDir, size: isDir ? 0 : (parseInt(m[4], 10) || 0), mtime: Date.parse(m[5]) || 0 };
  }
  /* DOS 风格: 11-30-26 10:00AM <DIR> name */
  const d = /^(\d{2}-\d{2}-\d{2,4})\s+(\d{2}:\d{2}[AP]M)\s+(<DIR>)?\s*(\d+)?\s+(.*)$/.exec(line);
  if (d) {
    const isDir = !!d[3];
    return { name: d[5], isDir, size: isDir ? 0 : (parseInt(d[4], 10) || 0), mtime: 0 };
  }
  return null;
}

function ftpConnect(opts) {
  const timeout = Math.min(30000, Math.max(4000, Number(opts.timeout) || 12000));
  const m = /^ftp:\/\/(?:([^:@\/]+)(?::([^@\/]*))?@)?([^\/:]+)(?::(\d+))?(\/.*)?$/i.exec(String(opts.url || ''));
  if (!m) return Promise.reject(new Error('bad-url'));
  const user = m[1] || 'anonymous';
  const pass = m[2] || 'infinitedesk';
  const host = m[3];
  const port = Number(m[4]) || 21;
  const startPath = m[5] || '/';
  const op = opts.op === 'download' ? 'download' : 'list';
  const url = opts.url;

  return new Promise((resolve, reject) => {
    const sock = net.connect({ host, port });
    sock.setTimeout(timeout);
    let buf = '';
    let code = 0;
    const pasvData = { sock: null, chunks: [], opened: false };
    let downloadBytes = 0;
    const tmpFile = op === 'download'
      ? path.join(app.getPath('temp'), 'id-ftp-' + Date.now() + '-' + Math.random().toString(36).slice(2, 8) + path.extname(startPath || ''))
      : null;

    const done = r => {
      try { sock.destroy(); } catch (e) {}
      try { if (pasvData.sock) pasvData.sock.destroy(); } catch (e) {}
      resolve(r);
    };
    const fail = e => {
      try { sock.destroy(); } catch (err) {}
      try { if (pasvData.sock) pasvData.sock.destroy(); } catch (err2) {}
      reject(new Error(String((e && e.message) || e)));
    };
    const send = cmd => new Promise(res => { sock.write(cmd + '\r\n', () => res()); });

    const waitCode = expected => new Promise((res, rej) => {
      const started = Date.now();
      const t = setInterval(() => {
        const lines = buf.split(/\r?\n/);
        for (let i = 0; i < lines.length; i++) {
          const mm = /^(\d{3})\b/.exec(lines[i].trim());
          if (mm) {
            clearInterval(t);
            code = Number(mm[1]);
            buf = lines.slice(i + 1).join('\r\n');
            if (expected && !expected.includes(code)) return rej(new Error('ftp-' + code));
            return res(code);
          }
        }
        if (Date.now() - started > timeout) { clearInterval(t); rej(new Error('ftp-timeout')); }
      }, 30);
    });

    sock.on('error', fail);
    sock.on('timeout', () => fail(new Error('ftp-timeout')));
    sock.on('data', chunk => { buf += chunk.toString('utf8'); });

    const pasvConnect = () => new Promise((res, rej) => {
      send('PASV').then(() => waitCode([227])).then(() => {
        const pm = /(\d+),(\d+),(\d+),(\d+),(\d+),(\d+)/.exec(buf);
        if (!pm) return rej(new Error('bad-pasv'));
        const ph = pm.slice(1, 5).map(Number).join('.');
        const pp = (Number(pm[5]) << 8) + Number(pm[6]);
        buf = '';
        const ds = net.connect({ host: host, port: pp });
        ds.setTimeout(timeout);
        ds.on('error', rej);
        ds.on('timeout', () => rej(new Error('data-timeout')));
        ds.on('data', c => {
          if (op === 'download') { downloadBytes += c.length; fs.appendFileSync(tmpFile, c); }
          else pasvData.chunks.push(c);
        });
        ds.on('close', () => res(ds));
        ds.on('connect', () => { pasvData.opened = true; });
        pasvData.sock = ds;
      }).catch(rej);
    });

    sock.on('connect', async () => {
      try {
        await waitCode([220]); buf = '';
        await send('USER ' + user);
        await waitCode([230, 331]); buf = '';
        if (code === 331) { await send('PASS ' + pass); await waitCode([230]); buf = ''; }
        await send('TYPE I'); await waitCode([200]); buf = '';
        if (op === 'list') {
          await send('CWD ' + startPath);
          await waitCode([250, 550]);
          if (code === 550) return done({ ok: false, error: 'ftp-cwd-failed' });
          buf = '';
          await pasvConnect();
          await send('LIST');
          await waitCode([150, 125, 226]);
          const deadline = Date.now() + timeout;
          while (Date.now() < deadline) {
            await new Promise(r => setTimeout(r, 80));
            try { if (fs.existsSync(tmpFile)) break; } catch (e) {}
            if (pasvData.sock && pasvData.sock.destroyed) break;
            if (!pasvData.sock || pasvData.sock.readyState === 'closed') break;
          }
          const text = Buffer.concat(pasvData.chunks).toString('utf8');
          const items = [];
          for (const line of text.split(/\r?\n/)) {
            if (!line.trim()) continue;
            const it = ftpParseListLine(line);
            if (it && it.name !== '.' && it.name !== '..') {
              const base = url.replace(/\/+$/, '');
              it.path = base + '/' + it.name;
              items.push(it);
            }
          }
          return done({ ok: true, items, url: url.replace(/\/+$/, '') || 'ftp://' });
        }
        /* 下载 */
        await pasvConnect();
        await send('RETR ' + startPath);
        await waitCode([150, 125, 226, 550]);
        if (code === 550) return done({ ok: false, error: 'ftp-retr-failed' });
        const deadline = Date.now() + timeout;
        while (Date.now() < deadline) {
          await new Promise(r => setTimeout(r, 80));
          let sz = 0;
          try { sz = fs.statSync(tmpFile).size; } catch (e) { sz = 0; }
          if (code === 226 && sz === downloadBytes && downloadBytes > 0) break;
        }
        return done({ ok: true, local: tmpFile, bytes: downloadBytes });
      } catch (e) { fail(e); }
    });
  });
}

ipcMain.handle('net:ftp', async (_e, opts = {}) => {
  const url = String(opts.url || '');
  if (!/^ftp:\/\//i.test(url)) return { ok: false, error: 'bad-url' };
  try {
    return await ftpConnect({ ...opts, url });
  } catch (e) {
    return { ok: false, error: String((e && e.message) || e) };
  }
});

/* ---------- 磁贴 → 系统桌面图标（.lnk + 磁贴风格 ICO） ----------
   前端把磁贴画成 PNG dataURL 传上来；这里写临时 PNG，
   PowerShell 包成 ICO 并在桌面创建快捷方式。 */
ipcMain.handle('native:deskicon', async (_e, opts = {}) => {
  const name = String(opts.name || '').replace(/[\\/:*?"<>|]/g, '').trim().slice(0, 40);
  let target = String(opts.target || '').trim();
  let appArg = String(opts.app || '').trim().slice(0, 200);
  const png = String(opts.png || '');
  if (!name || !png.startsWith('data:image/png;base64,')) return { ok: false, error: 'bad-args' };
  /* 软件功能入口（视频播放 / 文件管理器 / 工具箱…）：快捷方式指向 InfiniteDesk 本体，
     参数带 --popup=video 之类，双击直接拉起对应窗格；未打包时补上应用目录参数 */
  if (appArg && !appArg.startsWith('-')) appArg = '--' + appArg;
  if (appArg) {
    target = app.isPackaged ? app.getPath('exe') : process.execPath;
    if (!app.isPackaged) appArg = '"' + path.join(__dirname, '..') + '" ' + appArg;
  }
  const tmp = path.join(app.getPath('temp'), 'id-tile-icon-' + Date.now() + '.png');
  try {
    fs.writeFileSync(tmp, Buffer.from(png.slice(22), 'base64'));
    const args = ['-Action', 'deskicon', '-Name', name, '-Target', target, '-Png', tmp];
    if (appArg) args.push('-App', appArg);
    const r = await runPS('system.ps1', args, 15000);
    try { fs.unlinkSync(tmp); } catch (e) { /* 清理失败无碍 */ }
    return r;
  } catch (e) {
    return { ok: false, error: String((e && e.message) || e) };
  }
});

/* ---------- 视频截图保存：Pictures\InfiniteDesk 截图\ ---------- */
ipcMain.handle('system:snapshot', async (_e, opts = {}) => {
  try {
    const png = String(opts.png || '');
    if (!png.startsWith('data:image/png;base64,')) return { ok: false, error: 'bad-image' };
    let name = String(opts.name || ('snapshot_' + Date.now() + '.png'))
      .replace(/[\\/:*?"<>|]/g, '_').replace(/^\.+/, '').trim().slice(0, 120);
    if (!/\.png$/i.test(name)) name += '.png';
    if (!name || name === '.png') name = 'snapshot_' + Date.now() + '.png';
    const dir = path.join(app.getPath('pictures'), 'InfiniteDesk 截图');
    fs.mkdirSync(dir, { recursive: true });
    const out = path.join(dir, name);
    fs.writeFileSync(out, Buffer.from(png.slice(22), 'base64'));
    return { ok: true, path: out, dir };
  } catch (e) {
    return { ok: false, error: String((e && e.message) || e) };
  }
});
