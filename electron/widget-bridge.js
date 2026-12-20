/* ============================================================
   widget-bridge.js — 主进程侧的小组件数据通道
   ------------------------------------------------------------
   Windows 小组件板的提供程序是**独立进程**（官方明文：提供程序的生存期
   与小组件无关，随时可能被激活/释放），所以两边必须通过进程外通道交换数据。

   方向一（数据）：Electron 主程序 → 提供程序
     Electron 把磁贴快照写成 widget-data.json，提供程序按需读取。
     MSIX 打包后，提供程序用 ApplicationData.Current.LocalFolder 读
     %LOCALAPPDATA%\Packages\RoutineMiku.InfiniteDesk_<publisherId>\LocalState\widget-data.json；
     这里自动枚举该目录（包族名带发布者哈希，不能写死），同时写一份到
     %LOCALAPPDATA%\InfiniteDesk\、Electron userData 和 %APPDATA% 兜底，
     提供程序按同样的候选顺序找得到最新文件。
     写文件用「临时文件 + rename」保证提供程序读到的一定是完整 JSON。

   方向二（指令）：提供程序 → Electron 主程序
     提供程序通过具名管道 InfiniteDesk.WidgetPipe 发一行 JSON，
     主进程收到后执行（比如把控制面板叫出来）。
   ============================================================ */
'use strict';

const fs = require('fs');
const os = require('os');
const path = require('path');
const net = require('net');

const PIPE_NAME = 'InfiniteDesk.WidgetPipe';
/* 提供程序每隔 15 秒会重推一次；这里 30 秒写一次足够 */
const WRITE_INTERVAL = 30000;
/* 包身份前缀：RoutineMiku.InfiniteDesk_<13位发布者哈希> */
const PACKAGE_PREFIX = 'RoutineMiku.InfiniteDesk_';

let snapshot = null;
/* null = 用户从未设置过（提供程序视为全部启用）；数组 = 明确勾选的 key（[] 表示全部关闭） */
let enabled = null;
let writeTimer = null;
let pipeServer = null;

/* ---------------- 文件位置 ---------------- */

function localAppData() {
  return process.env.LOCALAPPDATA || path.join(os.homedir(), 'AppData', 'Local');
}

function appData() {
  return process.env.APPDATA || path.join(os.homedir(), 'AppData', 'Roaming');
}

/**
 * 所有可能的数据文件位置（写时全写，读时按顺序找）。
 * 第 1 项是 MSIX 包的 LocalState —— 提供程序默认就读这里。
 */
function candidatePaths() {
  const list = [];
  const local = localAppData();

  /* MSIX 包身份下的 LocalState：包族名带发布者哈希，枚举匹配前缀的目录 */
  try {
    const pkgs = path.join(local, 'Packages');
    for (const name of fs.readdirSync(pkgs)) {
      if (!name.startsWith(PACKAGE_PREFIX)) continue;
      list.push(path.join(pkgs, name, 'LocalState', 'widget-data.json'));
    }
  } catch (e) { /* 未打包安装时没有 Packages 目录 */ }

  /* 普通目录 + Electron userData：未打包开发时用，也作为兜底 */
  list.push(path.join(local, 'InfiniteDesk', 'widget-data.json'));
  try {
    const { app } = require('electron');
    if (app && app.getPath) list.push(path.join(app.getPath('userData'), 'widget-data.json'));
  } catch (e) { /* 忽略：非 Electron 环境 */ }
  list.push(path.join(appData(), 'InfiniteDesk', 'widget-data.json'));
  list.push(path.join(appData(), 'infinitedesk', 'widget-data.json'));

  /* 去重，保持顺序 */
  return list.filter((p, i) => p && list.indexOf(p) === i);
}

/** 状态里展示用的主路径：数据文件已存在的那份，否则首选 LocalState */
function primaryPath() {
  const list = candidatePaths();
  for (const p of list) {
    try { if (fs.existsSync(p)) return p; } catch (e) { /* 忽略 */ }
  }
  return list[0] || '';
}

/** 安装目录里的提供程序本体（MSIX 布局：<安装根>\WidgetProvider\WidgetProvider.exe） */
function providerExePath() {
  try {
    const { app } = require('electron');
    if (app && app.getPath) {
      return path.join(path.dirname(app.getPath('exe')), 'WidgetProvider', 'WidgetProvider.exe');
    }
  } catch (e) { /* 忽略 */ }
  return '';
}

/* ---------------- 写文件 ---------------- */

function writeAll() {
  if (!snapshot) return;
  const payloadObj = Object.assign({}, snapshot);
  /* enabled 三种语义：数组写入；null / undefined 不写（提供程序视为全部启用） */
  if (Array.isArray(enabled)) payloadObj.enabled = enabled.slice();
  else if (Array.isArray(snapshot.enabled)) payloadObj.enabled = snapshot.enabled.slice();
  else delete payloadObj.enabled;
  payloadObj.updatedAt = Date.now();
  const payload = JSON.stringify(payloadObj);

  for (const p of candidatePaths()) {
    try {
      fs.mkdirSync(path.dirname(p), { recursive: true });
      /* 先写临时文件再改名：提供程序不会读到写了一半的 JSON */
      const tmp = p + '.tmp';
      fs.writeFileSync(tmp, payload, 'utf8');
      fs.renameSync(tmp, p);
    } catch (e) { /* 某个位置写不了就换下一个 */ }
  }
}

/* ---------------- 命名管道（提供程序 → 主程序） ---------------- */

function dispatchLine(line) {
  const text = String(line || '').trim();
  if (!text) return;
  let msg = null;
  try { msg = JSON.parse(text); } catch (e) { return; }
  if (!msg || typeof msg !== 'object') return;
  if (msg.action === 'openPanel' && typeof onOpenPanel === 'function') {
    try { onOpenPanel(typeof msg.name === 'string' ? msg.name : 'settings'); }
    catch (e) { /* 忽略 */ }
  }
}

function startPipe() {
  if (pipeServer) return;
  /* Windows 具名管道：\\.\pipe\InfiniteDesk.WidgetPipe */
  const pipePath = '\\\\.\\pipe\\' + PIPE_NAME;
  try {
    pipeServer = net.createServer(sock => {
      let buf = '';
      const flush = () => {
        if (!buf) return;
        const lines = buf.split('\n');
        buf = '';
        for (const l of lines) dispatchLine(l);
      };
      sock.setEncoding('utf8');
      sock.on('data', d => {
        buf += d;
        /* 一行一条消息；逐行消费，剩余留在 buf 等下次 */
        let idx;
        while ((idx = buf.indexOf('\n')) >= 0) {
          const line = buf.slice(0, idx);
          buf = buf.slice(idx + 1);
          dispatchLine(line);
        }
      });
      /* 提供程序写完就关连接：末尾没有换行也要处理，否则「打开控制面板」会丢 */
      sock.on('end', flush);
      sock.on('close', flush);
      sock.on('error', () => { /* 忽略 */ });
    });
    pipeServer.on('error', () => { pipeServer = null; });
    pipeServer.listen(pipePath, () => { /* 就绪 */ });
  } catch (e) {
    pipeServer = null;
  }
}

let onOpenPanel = null;

/* ---------------- 生命周期 ---------------- */

function start() {
  if (writeTimer) return;
  writeTimer = setInterval(writeAll, WRITE_INTERVAL);
  startPipe();
  writeAll();
}

function stop() {
  if (writeTimer) { clearInterval(writeTimer); writeTimer = null; }
  if (pipeServer) {
    try { pipeServer.close(); } catch (e) { /* 忽略 */ }
    pipeServer = null;
  }
}

function setSnapshot(snap) {
  if (!snap || typeof snap !== 'object') return;
  snapshot = snap;
  /* 快照里自带勾选列表时同步到 enabled；没有则保留主进程当前值 */
  if (Array.isArray(snap.enabled)) enabled = snap.enabled.slice();
  writeAll();
}

function setEnabled(list) {
  /* 只有明确传入数组才改；null/undefined 表示「用户没设置过」 */
  if (Array.isArray(list)) enabled = list.filter(x => typeof x === 'string');
  else if (list == null) enabled = null;
  writeAll();
}

function status() {
  const p = primaryPath();
  let exists = false;
  let age = -1;
  try {
    if (p && fs.existsSync(p)) {
      exists = true;
      age = Date.now() - fs.statSync(p).mtimeMs;
    }
  } catch (e) { /* 忽略 */ }
  let providerPresent = false;
  try {
    const exe = providerExePath();
    providerPresent = !!exe && fs.existsSync(exe);
  } catch (e) { /* 忽略 */ }
  return {
    ok: !!writeTimer,
    path: p,
    written: exists,
    ageMs: age,
    /* null 表示全部启用（未设置过）；数组表示明确勾选项 */
    enabled: enabled ? enabled.slice() : null,
    targets: candidatePaths().length,
    packaged: !!process.windowsStore,
    providerPresent,
    pipe: PIPE_NAME
  };
}

module.exports = {
  start, stop, status, setSnapshot, setEnabled,
  writeAll, candidatePaths,
  set onOpenPanel(fn) { onOpenPanel = fn; },
  get onOpenPanel() { return onOpenPanel; },
  PIPE_NAME
};
