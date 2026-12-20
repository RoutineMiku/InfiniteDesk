/* ============================================================
   VPN 功能 — 主进程后端模块
   ------------------------------------------------------------
   本模块负责「客户端侧」的全部能力：
     · 订阅（URL）/ 配置文件（YAML / v2ray 链接列表）的拉取、解析与本地管理
     · 探测并驱动代理核心（随包内置的 mihomo，或用户本机已安装的 mihomo / clash）
     · 通过核心的 external-controller HTTP API 做节点、策略组、延迟、流量管理
     · Windows 系统代理开关（由 native/vpn.ps1 落地）
   v1.0.21 起随包分发一个 mihomo 内核（vpn-core/），开箱即用；
   用户本机已装的核心仍会被探测到，可在界面里自行选择。
   ============================================================ */
'use strict';

const path = require('path');
const fs = require('fs');
const fsp = require('fs/promises');
const http = require('http');
const https = require('https');
const net = require('net');
const crypto = require('crypto');
const { execFile, spawn } = require('child_process');

/* js-yaml 由项目自己 vendor 进 js/vendor（UMD），主进程与渲染进程共用同一份，
   不额外引入 npm 依赖，打包体积也不增加。 */
const yaml = require(path.join(__dirname, '..', 'js', 'vendor', 'js-yaml.min.js'));

/* ---- 常量 ---------------------------------------------------------------- */

const MAX_PROFILE_BYTES = 2 * 1024 * 1024;   /* 单个配置上限 2MB，超了直接拒 */
const MAX_SUB_BYTES = 8 * 1024 * 1024;       /* 订阅响应上限 8MB */
const SUB_TIMEOUT = 20000;                   /* 订阅超时 20s */
const SUB_MAX_REDIRECT = 5;                  /* 最多跟 5 次重定向 */
const API_TIMEOUT = 8000;                    /* controller API 超时 8s */
const LOG_MAX_LINES = 500;                   /* 核心日志环形缓冲行数 */
const DELAY_TEST_URL = 'http://www.gstatic.com/generate_204';

const CONTROLLER_HOST = '127.0.0.1';
const CONTROLLER_PORT = 9097;

const DEFAULT_DNS = {
  enable: true,
  ipv6: false,
  'enhanced-mode': 'fake-ip',
  nameserver: ['223.5.5.5', '119.29.29.29']
};

/* 核心可执行文件名 → 类型。clash-verge-service.exe 是提权服务，
   不是可启动的核心，必须跳过。 */
const CORE_FILES = [
  { file: 'mihomo.exe', type: 'mihomo', rank: 0 },
  { file: 'clash-meta.exe', type: 'clash', rank: 1 },
  { file: 'clash.exe', type: 'clash', rank: 2 },
  { file: 'v2ray.exe', type: 'v2ray', rank: 4 },
  { file: 'sing-box.exe', type: 'singbox', rank: 3 }
];

/* ============================================================
   通用小工具
   ============================================================ */

function ok(obj) { return Object.assign({ ok: true }, obj || {}); }
function fail(error) { return { ok: false, error: String(error || '未知错误') }; }

function toNum(v) {
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

function randomId(prefix) {
  /* 时间戳 + 随机串：同一毫秒内连续添加也不会撞 */
  const ts = Date.now().toString(36);
  const rnd = Math.random().toString(36).slice(2, 6) + Math.random().toString(36).slice(2, 6);
  return `${prefix}_${ts}_${rnd}`;
}

function randomSecret() {
  return crypto.randomBytes(16).toString('hex');
}

function sleep(ms) { return new Promise(r => setTimeout(r, ms)); }

/* 原子写：先写临时文件再 rename，避免应用被杀时留下半截配置 */
async function writeFileAtomic(file, content) {
  const dir = path.dirname(file);
  await fsp.mkdir(dir, { recursive: true });
  const tmp = `${file}.tmp-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  await fsp.writeFile(tmp, content, 'utf8');
  await fsp.rename(tmp, file);
}

/* ============================================================
   base64 / 链接解析
   ============================================================ */

function decodeBase64Text(text) {
  if (typeof text !== 'string') return null;
  const t = text.replace(/\s+/g, '').replace(/-/g, '+').replace(/_/g, '/');
  if (!t) return null;
  if (!/^[A-Za-z0-9+/=]+$/.test(t)) return null;
  try {
    const buf = Buffer.from(t, 'base64');
    if (!buf.length) return null;
    const s = buf.toString('utf8');
    /* 解出来有大量控制字符说明不是 base64 文本 */
    if (/[\x00-\x08\x0E-\x1F]/.test(s)) return null;
    return s;
  } catch (e) {
    return null;
  }
}

/* 整段文本看起来像 base64（v2ray 订阅常见形态） */
function looksBase64(text) {
  const t = String(text || '').replace(/\s+/g, '');
  if (t.length < 16) return false;
  if (/[:{}\[\]#"'|>&*]/.test(t)) return false;
  return /^[A-Za-z0-9+/=_-]+$/.test(t);
}

/* 文本里含有 vmess:// / vless:// / trojan:// / ss:// 链接 */
function looksLikeLinkList(text) {
  return /(^|\s)(vmess|vless|trojan|ss):\/\//i.test(String(text || ''));
}

function splitHostPort(text) {
  const s = String(text || '');
  /* IPv6 字面量：[::1]:7890 */
  if (s.startsWith('[')) {
    const end = s.indexOf(']');
    if (end > 0) {
      const host = s.slice(1, end);
      const rest = s.slice(end + 1);
      const port = rest.startsWith(':') ? Number(rest.slice(1)) : 0;
      return { host, port };
    }
  }
  const idx = s.lastIndexOf(':');
  if (idx < 0) return { host: s, port: 0 };
  return { host: s.slice(0, idx), port: Number(s.slice(idx + 1)) || 0 };
}

function parseQueryString(qs) {
  const out = {};
  const s = String(qs || '').replace(/^\?/, '');
  if (!s) return out;
  for (const part of s.split('&')) {
    if (!part) continue;
    const idx = part.indexOf('=');
    const k = idx < 0 ? part : part.slice(0, idx);
    const v = idx < 0 ? '' : part.slice(idx + 1);
    try { out[decodeURIComponent(k)] = decodeURIComponent(v.replace(/\+/g, ' ')); }
    catch (e) { out[k] = v; }
  }
  return out;
}

function pickName(raw, fallback) {
  const s = String(raw || '').trim();
  return s || fallback;
}

function parseVmessLink(url) {
  const body = url.slice('vmess://'.length);
  const json = decodeBase64Text(body);
  if (!json) return null;
  let j;
  try { j = JSON.parse(json); } catch (e) { return null; }
  if (!j || typeof j !== 'object') return null;
  const server = String(j.add || j.address || '').trim();
  const port = toNum(j.port) || 0;
  if (!server || !port) return null;
  const uuid = String(j.id || '').trim();
  const net = String(j.net || 'tcp').trim() || 'tcp';
  const host = String(j.host || '').trim();
  const path = String(j.path || '').trim();
  const tls = j.tls === 'tls' || j.tls === true;
  const name = pickName(j.ps || j.remarks || j.remark, `${server}:${port}`);
  const proxy = {
    name,
    type: 'vmess',
    server,
    port,
    uuid,
    alterId: toNum(j.aid != null ? j.aid : j.alterId) || 0,
    cipher: String(j.scy || 'auto').trim() || 'auto',
    tls,
    tls13: false,
    network: net,
    udp: true
  };
  if (net === 'ws') {
    proxy['ws-opts'] = { path: path || '/', headers: host ? { Host: host } : {} };
  } else if (net === 'h2' || net === 'http') {
    proxy['h2-opts'] = { host: host ? [host] : [], path: path || '/' };
  }
  if (tls && host) proxy.servername = host;
  return proxy;
}

function parseSsLink(url) {
  let rest = url.slice('ss://'.length);
  let name = '';
  const hash = rest.indexOf('#');
  if (hash >= 0) {
    name = decodeURIComponent(rest.slice(hash + 1));
    rest = rest.slice(0, hash);
  }
  rest = rest.split('?')[0];
  let userinfo = '';
  let hostport = '';
  const at = rest.lastIndexOf('@');
  if (at >= 0) {
    userinfo = rest.slice(0, at);
    hostport = rest.slice(at + 1);
  } else {
    /* 整体 base64：method:password@host:port */
    const dec = decodeBase64Text(rest);
    if (!dec) return null;
    const idx = dec.lastIndexOf('@');
    if (idx < 0) return null;
    userinfo = dec.slice(0, idx);
    hostport = dec.slice(idx + 1);
  }
  const hp = splitHostPort(hostport);
  let method = '';
  let password = '';
  if (userinfo.indexOf(':') >= 0) {
    const parts = userinfo.split(':');
    method = parts.shift();
    password = parts.join(':');
  } else {
    const dec = decodeBase64Text(userinfo);
    if (dec && dec.indexOf(':') >= 0) {
      const parts = dec.split(':');
      method = parts.shift();
      password = parts.join(':');
    } else {
      method = userinfo;
      password = '';
    }
  }
  if (!hp.host || !hp.port) return null;
  return {
    name: pickName(name, `${hp.host}:${hp.port}`),
    type: 'ss',
    server: hp.host,
    port: hp.port,
    cipher: method || 'aes-256-gcm',
    password,
    udp: true
  };
}

function parseTrojanLink(url) {
  let rest = url.slice('trojan://'.length);
  let name = '';
  const hash = rest.indexOf('#');
  if (hash >= 0) {
    name = decodeURIComponent(rest.slice(hash + 1));
    rest = rest.slice(0, hash);
  }
  const qi = rest.indexOf('?');
  const q = parseQueryString(qi >= 0 ? rest.slice(qi + 1) : '');
  rest = qi >= 0 ? rest.slice(0, qi) : rest;
  const at = rest.lastIndexOf('@');
  if (at < 0) return null;
  const password = rest.slice(0, at);
  const hp = splitHostPort(rest.slice(at + 1));
  if (!hp.host || !hp.port) return null;
  const sni = String(q.sni || q.peer || '').trim();
  const insecure = q.allowInsecure === '1' || q.allowInsecure === 'true';
  const proxy = {
    name: pickName(name, `${hp.host}:${hp.port}`),
    type: 'trojan',
    server: hp.host,
    port: hp.port,
    password,
    udp: true
  };
  if (sni) proxy.sni = sni;
  if (insecure) proxy['skip-cert-verify'] = true;
  return proxy;
}

function parseVlessLink(url) {
  let rest = url.slice('vless://'.length);
  let name = '';
  const hash = rest.indexOf('#');
  if (hash >= 0) {
    name = decodeURIComponent(rest.slice(hash + 1));
    rest = rest.slice(0, hash);
  }
  const qi = rest.indexOf('?');
  const q = parseQueryString(qi >= 0 ? rest.slice(qi + 1) : '');
  rest = qi >= 0 ? rest.slice(0, qi) : rest;
  const at = rest.lastIndexOf('@');
  if (at < 0) return null;
  const uuid = rest.slice(0, at);
  const hp = splitHostPort(rest.slice(at + 1));
  if (!hp.host || !hp.port) return null;
  const security = String(q.security || 'none').toLowerCase();
  const tls = security === 'tls' || security === 'reality';
  const network = String(q.type || 'tcp').toLowerCase();
  const sni = String(q.sni || q.host || '').trim();
  const host = String(q.host || '').trim();
  const path = String(q.path || '').trim();
  const insecure = q.allowInsecure === '1' || q.allowInsecure === 'true';
  const proxy = {
    name: pickName(name, `${hp.host}:${hp.port}`),
    type: 'vless',
    server: hp.host,
    port: hp.port,
    uuid,
    udp: true
  };
  if (q.flow) proxy.flow = String(q.flow);
  if (tls) proxy.tls = true;
  if (sni) proxy.servername = sni;
  if (insecure) proxy['skip-cert-verify'] = true;
  if (network === 'ws') {
    proxy.network = 'ws';
    proxy['ws-opts'] = { path: path || '/', headers: host ? { Host: host } : {} };
  } else if (network === 'grpc') {
    proxy.network = 'grpc';
    if (q.serviceName) proxy['grpc-opts'] = { 'grpc-service-name': String(q.serviceName) };
  }
  return proxy;
}

function parseLink(line) {
  const s = String(line || '').trim();
  if (/^vmess:\/\//i.test(s)) return parseVmessLink(s);
  if (/^vless:\/\//i.test(s)) return parseVlessLink(s);
  if (/^trojan:\/\//i.test(s)) return parseTrojanLink(s);
  if (/^ss:\/\//i.test(s)) return parseSsLink(s);
  return null;
}

/* 从纯链接列表里抽出 Clash 格式的 proxies */
function parseLinkList(text) {
  const proxies = [];
  const seen = new Set();
  for (const line of String(text || '').split(/\r?\n/)) {
    const s = line.trim();
    if (!s || !/^(vmess|vless|trojan|ss):\/\//i.test(s)) continue;
    const p = parseLink(s);
    if (!p) continue;
    /* 名字重复会让 mihomo 启动失败，这里加后缀去重 */
    let name = p.name;
    let i = 2;
    while (seen.has(name)) { name = `${p.name}-${i++}`; }
    seen.add(name);
    p.name = name;
    proxies.push(p);
  }
  return proxies;
}

/* 链接列表无法直接喂给 mihomo，这里组装一份等价的 Clash 配置 */
function buildClashFromProxies(proxies) {
  const names = proxies.map(p => p.name);
  const group = 'PROXY';
  const cfg = {
    proxies,
    'proxy-groups': [
      { name: group, type: 'select', proxies: names.length ? names : ['DIRECT'] }
    ],
    rules: names.length ? [`MATCH,${group}`] : ['MATCH,DIRECT'],
    'mixed-port': 7890,
    'allow-lan': false,
    mode: 'rule',
    'log-level': 'warning'
  };
  return cfg;
}

/* ============================================================
   YAML 解析
   ============================================================ */

function normalizeClash(obj) {
  const src = (obj && typeof obj === 'object') ? obj : {};
  /* 只把「展示要用」的字段挑出来透传给渲染层。
     协议细节（uuid / password / cipher / ws-opts …）留在 raw 里给内核用，
     这里刻意不透出敏感字段 —— 界面只需要知道节点是谁、连到哪、什么协议。 */
  const proxies = Array.isArray(src.proxies)
    ? src.proxies
      .filter(p => p && typeof p === 'object')
      .map(p => ({
        name: String(p.name || '').trim(),
        type: String(p.type || '').trim(),
        server: String(p.server || '').trim(),
        port: toNum(p.port) || 0,
        udp: p.udp === undefined ? null : !!p.udp,
        /* 协议标识用：vmess / vless 需要 uuid 才能真正连上，
           ss 需要 cipher + password，trojan 需要 password。
           只带出「是否存在」与关键标识，不带明文密钥之外的内容。 */
        uuid: p.uuid ? String(p.uuid) : '',
        cipher: p.cipher ? String(p.cipher) : '',
        tls: p.tls === true,
        network: p.network ? String(p.network) : '',
        sni: (p.servername || p.sni) ? String(p.servername || p.sni) : ''
      }))
      .filter(p => p.name)
    : [];
  const groups = Array.isArray(src['proxy-groups'])
    ? src['proxy-groups']
      .filter(g => g && typeof g === 'object')
      .map(g => ({
        name: String(g.name || '').trim(),
        type: String(g.type || '').trim(),
        proxies: Array.isArray(g.proxies) ? g.proxies.map(x => String(x)) : []
      }))
      .filter(g => g.name)
    : [];
  const rules = Array.isArray(src.rules) ? src.rules.map(r => String(r)) : [];
  return {
    proxies,
    groups,
    rules,
    mixedPort: toNum(src['mixed-port']),
    port: toNum(src.port),
    socksPort: toNum(src['socks-port']),
    mode: typeof src.mode === 'string' && src.mode ? src.mode : 'rule'
  };
}

/**
 * 解析一份配置文本（Clash YAML / v2ray 链接 / base64 订阅）。
 * 返回 { ok:true, raw, view } 或 { ok:false, error }
 */
function parseConfigText(text) {
  const content = String(text || '');
  if (!content.trim()) return fail('配置内容为空');
  if (Buffer.byteLength(content, 'utf8') > MAX_PROFILE_BYTES) return fail('配置内容过大（超过 2MB）');

  /* 1) base64 订阅 */
  if (looksBase64(content)) {
    const decoded = decodeBase64Text(content);
    if (decoded && looksLikeLinkList(decoded)) {
      const proxies = parseLinkList(decoded);
      if (!proxies.length) return fail('订阅内容里没有识别出可用节点');
      const raw = buildClashFromProxies(proxies);
      return ok({ raw, view: normalizeClash(raw) });
    }
    if (decoded && /^\s*(proxies|proxy-groups|rules|mixed-port)\s*:/m.test(decoded)) {
      return parseYamlObject(decoded);
    }
  }

  /* 2) 纯链接列表 */
  if (looksLikeLinkList(content)) {
    const proxies = parseLinkList(content);
    if (!proxies.length) return fail('没有识别出可用节点（支持 vmess / vless / trojan / ss）');
    const raw = buildClashFromProxies(proxies);
    return ok({ raw, view: normalizeClash(raw) });
  }

  /* 3) 常规 Clash / mihomo YAML */
  return parseYamlObject(content);
}

function parseYamlObject(content) {
  let obj;
  try {
    obj = yaml.load(content);
  } catch (e) {
    const msg = e && e.message ? String(e.message).split('\n')[0] : 'YAML 语法错误';
    return fail(`YAML 解析失败：${msg}`);
  }
  if (obj === null || obj === undefined) return fail('配置内容为空');
  if (typeof obj === 'string') {
    /* 单个标量：可能是 yaml 包了一层链接列表 */
    if (looksLikeLinkList(obj)) {
      const proxies = parseLinkList(obj);
      if (!proxies.length) return fail('没有识别出可用节点');
      const raw = buildClashFromProxies(proxies);
      return ok({ raw, view: normalizeClash(raw) });
    }
    return fail('这不是有效的 Clash / mihomo 配置');
  }
  if (typeof obj !== 'object') return fail('这不是有效的 Clash / mihomo 配置');

  const view = normalizeClash(obj);
  const hasAny = view.proxies.length || view.groups.length || view.rules.length;
  if (!hasAny) {
    /* 只有端口/模式这类键的极简配置也算合法，不能误杀 */
    const knownKeys = ['proxies', 'proxy-groups', 'rules', 'port', 'mixed-port', 'socks-port', 'mode', 'dns'];
    const hasKnownKey = knownKeys.some(k => Object.prototype.hasOwnProperty.call(obj, k));
    if (!hasKnownKey) {
      /* 兜底：yaml 里塞的是链接列表（多行纯文本） */
      if (looksLikeLinkList(content)) {
        const proxies = parseLinkList(content);
        if (proxies.length) {
          const raw = buildClashFromProxies(proxies);
          return ok({ raw, view: normalizeClash(raw) });
        }
      }
      return fail('配置里没有找到 proxies / proxy-groups / rules');
    }
  }
  return ok({ raw: obj, view });
}

function dumpYaml(obj) {
  try {
    return yaml.dump(obj, { lineWidth: -1, noRefs: true });
  } catch (e) {
    return JSON.stringify(obj);
  }
}

/* ============================================================
   订阅拉取
   ============================================================ */

function httpGetText(url, opts) {
  const options = opts || {};
  const timeout = options.timeout || SUB_TIMEOUT;
  const maxBytes = options.maxBytes || MAX_SUB_BYTES;
  const redirects = options.redirects || 0;
  return new Promise(resolve => {
    let u;
    try { u = new URL(url); } catch (e) { return resolve(fail('订阅地址非法')); }
    if (u.protocol !== 'http:' && u.protocol !== 'https:') {
      return resolve(fail('订阅拉取失败：只支持 http / https 协议'));
    }
    const mod = u.protocol === 'https:' ? https : http;
    const req = mod.request(u, {
      method: 'GET',
      timeout,
      headers: {
        'User-Agent': 'clash-verge/v1.6.0',
        Accept: '*/*',
        'Accept-Encoding': 'identity'
      }
    }, res => {
      const status = res.statusCode || 0;
      const loc = res.headers && res.headers.location;
      if (status >= 300 && status < 400 && loc) {
        res.resume();
        if (redirects >= SUB_MAX_REDIRECT) {
          return resolve(fail('订阅拉取失败：重定向次数过多'));
        }
        let next;
        try { next = new URL(loc, u).toString(); } catch (e) { return resolve(fail('订阅拉取失败：重定向地址非法')); }
        return resolve(httpGetText(next, { timeout, maxBytes, redirects: redirects + 1 }));
      }
      if (status !== 200) {
        res.resume();
        return resolve(fail(`订阅拉取失败：服务器返回 HTTP ${status}`));
      }
      let size = 0;
      let done = false;
      const chunks = [];
      res.on('data', c => {
        if (done) return;
        size += c.length;
        if (size > maxBytes) {
          done = true;
          res.destroy();
          return resolve(fail('订阅内容过大（超过 8MB）'));
        }
        chunks.push(c);
      });
      res.on('end', () => {
        if (done) return;
        done = true;
        resolve(ok({
          body: Buffer.concat(chunks).toString('utf8'),
          headers: res.headers || {},
          status
        }));
      });
      res.on('error', err => {
        if (done) return;
        done = true;
        resolve(fail(`订阅拉取失败：${err.message}`));
      });
    });
    req.on('timeout', () => {
      req.destroy();
      resolve(fail('订阅拉取失败：网络超时'));
    });
    req.on('error', err => {
      let msg = err.message;
      if (err.code === 'ENOTFOUND') msg = '域名无法解析';
      else if (err.code === 'ECONNREFUSED') msg = '连接被拒绝';
      else if (err.code === 'ECONNRESET') msg = '连接被重置';
      resolve(fail(`订阅拉取失败：${msg}`));
    });
    req.end();
  });
}

function nameFromContentDisposition(headers) {
  const cd = headers && headers['content-disposition'];
  if (!cd) return '';
  const m = /filename\*\s*=\s*(?:UTF-8'')?"?([^";]+)"?/i.exec(String(cd));
  if (!m) return '';
  let name = m[1];
  try { name = decodeURIComponent(name); } catch (e) { /* 原样使用 */ }
  return name.replace(/\.(ya?ml|txt|conf)$/i, '').trim();
}

/* ============================================================
   存储层
   ============================================================ */

module.exports = function registerVpnIpc(ipcMain, opts) {
  const options = opts || {};
  const app = options.app;
  const dialog = options.dialog;
  const runPS = options.runPS;
  const isWin = options.isWin === undefined ? process.platform === 'win32' : !!options.isWin;

  const baseDir = path.join(app.getPath('userData'), 'vpn');
  const profilesDir = path.join(baseDir, 'profiles');
  const runDir = path.join(baseDir, 'run');
  const indexFile = path.join(baseDir, 'index.json');
  const runtimeConfig = path.join(runDir, 'config.yaml');

  const state = {
    corePath: null,
    coreVersion: null,
    coreRunning: false,
    corePid: null,
    coreBundled: false,
    mode: 'rule',
    systemProxy: { enabled: false, server: '', bypass: '' },
    activeProfileId: null,
    profiles: [],
    groups: [],
    nodes: [],
    error: null
  };

  let index = { profiles: [], activeProfileId: null, secret: '', mode: 'rule' };
  let coreProc = null;
  let coreExitCode = null;
  const logLines = [];
  let trafficPrev = null;

  /* ---- 索引读写 ---------------------------------------------------------- */

  function loadIndex() {
    try {
      const raw = JSON.parse(fs.readFileSync(indexFile, 'utf8'));
      index = {
        profiles: Array.isArray(raw.profiles) ? raw.profiles : [],
        activeProfileId: raw.activeProfileId || null,
        secret: raw.secret || randomSecret(),
        mode: raw.mode || 'rule'
      };
    } catch (e) {
      index = { profiles: [], activeProfileId: null, secret: randomSecret(), mode: 'rule' };
    }
    state.activeProfileId = index.activeProfileId;
    state.mode = index.mode;
    state.profiles = index.profiles;
    ensureDirs();
    return index;
  }

  function ensureDirs() {
    try {
      fs.mkdirSync(profilesDir, { recursive: true });
      fs.mkdirSync(runDir, { recursive: true });
    } catch (e) { /* 忽略 */ }
  }

  async function saveIndex() {
    index.mode = state.mode;
    await writeFileAtomic(indexFile, JSON.stringify(index, null, 2));
    state.profiles = index.profiles;
  }

  function profileFile(id) {
    return path.join(profilesDir, `${id}.yml`);
  }

  function findProfile(id) {
    return index.profiles.find(p => p.id === id) || null;
  }

  /* 把激活配置的 proxies / groups / rules 同步到内存状态 */
  async function loadActiveIntoState() {
    state.groups = [];
    state.nodes = [];
    const p = findProfile(state.activeProfileId);
    if (!p) return;
    try {
      const text = await fsp.readFile(profileFile(p.id), 'utf8');
      const parsed = parseConfigText(text);
      if (!parsed.ok) { state.error = parsed.error; return; }
      state.nodes = parsed.view.proxies;
      state.groups = parsed.view.groups;
      if (parsed.view.mode) state.mode = parsed.view.mode;
    } catch (e) {
      state.error = `读取配置失败：${e.message}`;
    }
  }

  /* ---- 订阅 / 配置文件 --------------------------------------------------- */

  async function fetchProfileSource(p) {
    if (p.type === 'url') {
      const r = await httpGetText(p.url);
      if (!r.ok) return r;
      const name = nameFromContentDisposition(r.headers);
      return ok({ text: r.body, suggestedName: name });
    }
    if (p.type === 'file') {
      const file = options.absPath ? options.absPath(p.path) : p.path;
      if (!file) return fail('配置文件路径非法');
      try {
        const st = await fsp.stat(file);
        if (!st.isFile()) return fail('配置文件不是一个文件');
        if (st.size > MAX_PROFILE_BYTES) return fail('配置文件过大（超过 2MB）');
        const text = await fsp.readFile(file, 'utf8');
        return ok({ text, suggestedName: path.basename(file).replace(/\.(ya?ml|txt)$/i, '') });
      } catch (e) {
        return fail(`读取配置文件失败：${e.message}`);
      }
    }
    return fail('未知的配置类型');
  }

  async function addProfile(payload) {
    const name = String((payload && payload.name) || '').trim();
    const type = (payload && payload.type) === 'file' ? 'file' : 'url';
    if (!name) return fail('请填写配置名称');
    if (type === 'url') {
      const url = String((payload && payload.url) || '').trim();
      if (!url) return fail('请填写订阅链接');
      if (!/^https?:\/\//i.test(url)) return fail('订阅链接只支持 http / https 协议');
    } else {
      /* v1.0.24：文件对话框已经把内容读出来了，而且前端会先解析一遍。
         以前这里无视 content、强制按 path 再读一次，某些路径（临时目录 /
         特殊字符 / 文件已被移动）fs.existsSync 失败，界面就变成「添加 yml 没反应」。
         现在内容优先：有 content 直接用，没 content 才回退按路径读。 */
      const hasContent = typeof payload.content === 'string' && payload.content.length > 0;
      const p = String((payload && payload.path) || '').trim();
      if (!hasContent && !p) return fail('请先选择配置文件');
      if (!hasContent && !fs.existsSync(p)) return fail('配置文件不存在');
    }

    const src = (type === 'file' && typeof payload.content === 'string' && payload.content.length)
      ? ok({ text: payload.content, suggestedName: path.basename(String(payload.path || name || 'config.yml')).replace(/\.(ya?ml|txt|conf)$/i, '') })
      : await fetchProfileSource({ type, url: payload && payload.url, path: payload && payload.path });
    if (!src.ok) return src;

    const parsed = parseConfigText(src.text);
    if (!parsed.ok) return parsed;

    const id = randomId('p');
    try {
      await writeFileAtomic(profileFile(id), dumpYaml(parsed.raw));
    } catch (e) {
      return fail(`保存配置失败：${e.message}`);
    }
    const entry = {
      id,
      name,
      type,
      url: type === 'url' ? String(payload.url || '').trim() : '',
      path: type === 'file' ? String(payload.path || '') : '',
      updatedAt: Date.now(),
      nodeCount: parsed.view.proxies.length,
      groupCount: parsed.view.groups.length,
      ruleCount: parsed.view.rules.length
    };
    index.profiles.push(entry);
    await saveIndex();
    return ok({ id });
  }

  async function updateProfile(id) {
    const p = findProfile(id);
    if (!p) return fail('配置不存在');
    const src = await fetchProfileSource(p);
    if (!src.ok) return src;
    const parsed = parseConfigText(src.text);
    if (!parsed.ok) return parsed;
    try {
      await writeFileAtomic(profileFile(id), dumpYaml(parsed.raw));
    } catch (e) {
      return fail(`保存配置失败：${e.message}`);
    }
    p.updatedAt = Date.now();
    p.nodeCount = parsed.view.proxies.length;
    p.groupCount = parsed.view.groups.length;
    p.ruleCount = parsed.view.rules.length;
    await saveIndex();
    if (state.activeProfileId === id) await loadActiveIntoState();
    return ok({ id });
  }

  async function removeProfile(id) {
    const i = index.profiles.findIndex(p => p.id === id);
    if (i < 0) return fail('配置不存在');
    index.profiles.splice(i, 1);
    try { await fsp.unlink(profileFile(id)); } catch (e) { /* 文件可能已不存在 */ }
    if (state.activeProfileId === id) {
      index.activeProfileId = null;
      state.activeProfileId = null;
      state.groups = [];
      state.nodes = [];
    }
    await saveIndex();
    return ok({ id });
  }

  async function activateProfile(id) {
    const p = findProfile(id);
    if (!p) return fail('配置不存在');
    index.activeProfileId = id;
    state.activeProfileId = id;
    await saveIndex();
    await loadActiveIntoState();
    return ok({ id, state: snapshot() });
  }

  /* ---- 核心探测 ---------------------------------------------------------- */

  /* 随包分发的内置核心目录。
     打包后放在 resources/vpn-core/（electron-builder 的 extraFiles，
     在 asar 之外 —— asar 里的 exe 不能直接执行）；
     开发态就是仓库根的 vpn-core/。 */
  function bundledCoreDir() {
    const candidates = [];
    try {
      /* 打包态：process.resourcesPath = <安装目录>\resources */
      const res = process.resourcesPath;
      if (res) {
        candidates.push(path.join(res, 'vpn-core'));
        /* 兜底：有的打包配置把 extraFiles 放在应用根目录（resources 的同级） */
        candidates.push(path.join(res, '..', 'vpn-core'));
      }
    } catch (e) { /* 忽略 */ }
    /* 开发态：electron/ 的上一级 */
    candidates.push(path.join(__dirname, '..', 'vpn-core'));
    for (const dir of candidates) {
      try { if (fs.existsSync(dir) && fs.statSync(dir).isDirectory()) return dir; }
      catch (e) { /* 忽略 */ }
    }
    return '';
  }

  function bundledCore() {
    const dir = bundledCoreDir();
    if (!dir) return null;
    for (const def of CORE_FILES) {
      const full = path.join(dir, def.file);
      try {
        if (fs.existsSync(full) && fs.statSync(full).isFile()) {
          return { path: full, type: def.type, rank: -1, bundled: true };
        }
      } catch (e) { /* 忽略 */ }
    }
    return null;
  }

  function candidateDirs() {
    const env = process.env;
    const home = env.USERPROFILE || '';
    const local = env.LOCALAPPDATA || path.join(home, 'AppData', 'Local');
    const roaming = env.APPDATA || path.join(home, 'AppData', 'Roaming');
    const prog = env.PROGRAMFILES || 'C:\\Program Files';
    const prog86 = env['PROGRAMFILES(X86)'] || 'C:\\Program Files (x86)';
    const list = [];
    const push = d => { if (d && !list.includes(d)) list.push(d); };
    push(path.join(local, 'Programs'));
    push(path.join(local, 'Programs', 'Clash Verge'));
    push(path.join(local, 'Programs', 'clash-verge'));
    push(path.join(local, 'Programs', 'mihomo'));
    push(path.join(roaming, 'clash-verge'));
    push(path.join(roaming, 'mihomo'));
    push(prog);
    push(path.join(prog, 'Clash Verge'));
    push(path.join(prog, 'mihomo'));
    push(prog86);
    push(path.join(prog86, 'Clash Verge'));
    push(path.join(home, '.config', 'mihomo'));
    push(path.join(home, '.config', 'clash'));
    return list;
  }

  /* 深度限 2：目录本身 + 一级 + 二级子目录，权限拒绝的目录直接跳过 */
  function scanDir(dir, depth, found) {
    if (depth > 2) return;
    let entries;
    try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch (e) { return; }
    for (const ent of entries) {
      const full = path.join(dir, ent.name);
      let isDir = ent.isDirectory();
      let isFile = ent.isFile();
      if (ent.isSymbolicLink()) {
        try {
          const st = fs.statSync(full);
          isDir = st.isDirectory();
          isFile = st.isFile();
        } catch (e) { continue; }
      }
      if (isFile) {
        const lower = ent.name.toLowerCase();
        /* clash-verge-service.exe 是提权服务，不是可启动核心 */
        if (lower === 'clash-verge-service.exe') continue;
        const def = CORE_FILES.find(c => c.file === lower);
        if (def) found.push({ path: full, type: def.type, rank: def.rank });
      } else if (isDir && depth < 2) {
        scanDir(full, depth + 1, found);
      }
    }
  }

  function detectCores() {
    const found = [];
    const seen = new Set();
    const add = item => {
      const key = item.path.toLowerCase();
      if (seen.has(key)) return;
      seen.add(key);
      found.push(item);
    };

    /* 0) 随包内置的核心 —— 版本可控、开箱即用，排最前 */
    const bundled = bundledCore();
    if (bundled) add(bundled);

    /* 1) PATH */
    const pathDirs = String(process.env.PATH || '').split(path.delimiter).filter(Boolean);
    for (const dir of pathDirs) {
      for (const def of CORE_FILES) {
        const full = path.join(dir, def.file);
        try { if (fs.existsSync(full) && fs.statSync(full).isFile()) add({ path: full, type: def.type, rank: def.rank }); }
        catch (e) { /* 忽略 */ }
      }
    }

    /* 2) 常见安装目录 */
    for (const dir of candidateDirs()) {
      const local = [];
      scanDir(dir, 0, local);
      local.forEach(add);
    }

    /* 同名文件保留最先找到的一个，再按优先级排序 */
    found.sort((a, b) => a.rank - b.rank);
    return found;
  }

  function readCoreVersion(exe) {
    return new Promise(resolve => {
      try {
        execFile(exe, ['-v'], { timeout: 5000, windowsHide: true, maxBuffer: 1024 * 1024 },
          (err, stdout, stderr) => {
            const text = `${stdout || ''}\n${stderr || ''}`;
            const m = /\d+\.\d+(\.\d+)?/.exec(text);
            resolve(m ? m[0] : (text.split(/\r?\n/).find(Boolean) || '').trim());
          });
      } catch (e) {
        resolve('');
      }
    });
  }

  /* ---- 核心启动 ---------------------------------------------------------- */

  function buildRuntimeConfig(raw, mode) {
    const cfg = Object.assign({}, (raw && typeof raw === 'object') ? raw : {});
    /* 端口：原配置有 mixed-port 就保留，否则给 7890；
       但不能和已有的 port / socks-port 撞端口，否则核心直接退出。 */
    let mixed = toNum(cfg['mixed-port']);
    if (mixed === null) {
      mixed = 7890;
      const p = toNum(cfg.port);
      const s = toNum(cfg['socks-port']);
      if (p === mixed || s === mixed) mixed = 7900;
    }
    cfg['mixed-port'] = mixed;
    cfg['allow-lan'] = false;
    cfg.mode = mode || cfg.mode || 'rule';
    cfg['log-level'] = 'warning';
    cfg['external-controller'] = `${CONTROLLER_HOST}:${CONTROLLER_PORT}`;
    cfg.secret = index.secret;
    if (!cfg.dns) cfg.dns = Object.assign({}, DEFAULT_DNS);
    return cfg;
  }

  function pushLog(line) {
    const s = String(line || '').trim();
    if (!s) return;
    logLines.push(s);
    while (logLines.length > LOG_MAX_LINES) logLines.shift();
  }

  /* ---- 残留内核清理 ------------------------------------------------------
     上次异常退出（任务管理器结束进程 / 断电）会留下一个 mihomo 占着
     controller 端口，新核心启动时会直接 bind 失败、秒退，
     而界面却还显示「核心运行中」。这里把上次启动的 pid 记在运行目录里，
     启动前先确认它是不是还活着 —— 是就清掉。 */

  function corePidFile() {
    return path.join(runDir, 'core.pid');
  }

  async function readStalePid() {
    try {
      const raw = JSON.parse(await fsp.readFile(corePidFile(), 'utf8'));
      return (raw && raw.pid) ? raw : null;
    } catch (e) { return null; }
  }

  async function writePidFile(pid, exe) {
    try {
      await fsp.writeFile(corePidFile(), JSON.stringify({ pid, exe, at: Date.now() }), 'utf8');
    } catch (e) { /* 忽略 */ }
  }

  async function clearPidFile() {
    try { await fsp.unlink(corePidFile()); } catch (e) { /* 忽略 */ }
  }

  function pidAlive(pid) {
    if (!pid) return false;
    try {
      process.kill(Number(pid), 0);
      return true;
    } catch (e) {
      /* EPERM 说明进程存在但当前用户无权发信号 —— 也算活着 */
      return e && e.code === 'EPERM';
    }
  }

  async function killPid(pid) {
    await new Promise(resolve => {
      const killer = spawn('taskkill', ['/PID', String(pid), '/T', '/F'], { windowsHide: true });
      killer.on('exit', () => resolve());
      killer.on('error', () => resolve());
    });
  }

  /** 端口有没有被占着（controller 端口） */
  function portBusy(port) {
    return new Promise(resolve => {
      const sock = net.connect({ host: CONTROLLER_HOST, port });
      const done = busy => {
        try { sock.destroy(); } catch (e) { /* 忽略 */ }
        resolve(busy);
      };
      sock.setTimeout(1200);
      sock.once('connect', () => done(true));
      sock.once('timeout', () => done(false));
      sock.once('error', () => done(false));
    });
  }

  async function stopCore() {
    const proc = coreProc;
    coreProc = null;
    state.coreRunning = false;
    state.corePid = null;
    await clearPidFile();
    if (!proc) return ok({});
    try {
      /* taskkill /T 才能连带干掉 mihomo 自己拉起的服务进程 */
      await killPid(proc.pid);
    } catch (e) {
      try { proc.kill(); } catch (e2) { /* 忽略 */ }
    }
    return ok({});
  }

  async function startCore(payload) {
    const p = payload || {};
    const profileId = p.profileId || state.activeProfileId;
    const profile = findProfile(profileId);
    if (!profile) return fail('没有可用的配置，请先添加并激活一个配置');

    /* 1) 选核心 */
    let exe = null;
    let coreType = '';
    let bundledUsed = false;
    /* 前端可能叫 exePath，也可能叫 path，两个都认 */
    const givenExe = String(p.exePath || p.path || '').trim();
    if (givenExe) {
      const resolved = options.absPath ? options.absPath(givenExe) : givenExe;
      if (!resolved || !fs.existsSync(resolved)) return fail('指定的内核文件不存在');
      exe = resolved;
      coreType = detectTypeOf(resolved);
    } else {
      const list = detectCores();
      const usable = list.find(c => c.type === 'mihomo' || c.type === 'clash');
      if (!usable) {
        if (list.length) return fail('未找到 mihomo / clash 内核，请先安装 Clash Verge 或 mihomo');
        return fail('未找到本机可用的代理内核（mihomo / clash），请先安装后再试');
      }
      exe = usable.path;
      coreType = usable.type;
      bundledUsed = !!usable.bundled;
    }
    if (coreType === 'singbox') {
      return fail('sing-box 需要手工配置文件，本应用只负责管理 Clash / mihomo 配置');
    }
    if (coreType === 'v2ray') {
      return fail('v2ray 使用 JSON 配置，本应用只负责管理 Clash / mihomo 配置');
    }

    /* 2) 生成运行时配置 */
    let raw;
    try {
      const text = await fsp.readFile(profileFile(profile.id), 'utf8');
      const parsed = parseConfigText(text);
      if (!parsed.ok) return parsed;
      raw = parsed.raw;
    } catch (e) {
      return fail(`读取配置失败：${e.message}`);
    }
    const cfg = buildRuntimeConfig(raw, state.mode);
    try {
      await writeFileAtomic(runtimeConfig, dumpYaml(cfg));
    } catch (e) {
      return fail(`写入运行配置失败：${e.message}`);
    }

    /* 3) 启动前先收拾干净
       上次异常退出留下的内核还占着 controller 端口，新核心会 bind 失败秒退，
       而界面还显示「运行中」—— 所以先杀自己的残留、再看端口。 */
    const stale = await readStalePid();
    await stopCore();
    if (stale && stale.pid && pidAlive(stale.pid)) {
      await killPid(stale.pid);
      await sleep(500);
    }
    await clearPidFile();
    if (await portBusy(CONTROLLER_PORT)) {
      return fail(`核心控制器端口 ${CONTROLLER_PORT} 已被占用（可能是上次未退出的内核，或其它代理软件），请先关闭占用它的程序再启动`);
    }

    /* 4) 启动 */
    coreExitCode = null;
    logLines.length = 0;
    const args = ['-f', runtimeConfig, '-d', runDir];
    let proc;
    try {
      proc = spawn(exe, args, { windowsHide: true, cwd: runDir });
    } catch (e) {
      return fail(`启动内核失败：${e.message}`);
    }
    coreProc = proc;
    state.corePath = exe;
    state.corePid = proc.pid;
    state.coreRunning = true;
    state.coreBundled = bundledUsed;
    state.error = null;
    await writePidFile(proc.pid, exe);

    const record = buf => {
      String(buf).split(/\r?\n/).forEach(pushLog);
    };
    if (proc.stdout) proc.stdout.on('data', record);
    if (proc.stderr) proc.stderr.on('data', record);
    proc.on('error', err => {
      pushLog(`[core] ${err.message}`);
      state.error = `内核启动失败：${err.message}`;
    });
    proc.on('exit', (code, signal) => {
      coreExitCode = code === null ? signal : code;
      pushLog(`[core] 进程退出，退出码 ${coreExitCode}`);
      if (coreProc === proc) {
        coreProc = null;
        state.coreRunning = false;
        state.corePid = null;
        clearPidFile();
      }
    });

    /* 5) 等它真的起来
       spawn 成功 ≠ 内核可用：端口被占用、配置写错都会让它秒退。
       这里以「controller 真的应答」为准，超时前一直等。 */
    const deadline = Date.now() + 10000;
    let ready = false;
    let lastErr = '';
    while (Date.now() < deadline) {
      if (coreProc !== proc) break;               /* 已经退出了 */
      const probe = await apiRequest('GET', '/version', null, 1500);
      if (probe.ok) { ready = true; break; }
      lastErr = probe.error || '';
      await sleep(300);
    }
    if (!ready) {
      const hint = logLines.join('\n');
      if (/address already in use|EADDRINUSE|bind:|listen tcp/i.test(hint)) {
        return fail('核心启动失败：端口被占用（7890 / 9097），请先关闭占用这些端口的程序');
      }
      if (coreProc !== proc) {
        return fail(`核心启动失败（退出码 ${coreExitCode}），详情见核心日志`);
      }
      return fail(`核心启动后没有响应：${lastErr || '无应答'}，详情见核心日志`);
    }
    state.coreVersion = await readCoreVersion(exe);
    /* 生效中的配置就是启动用的这份 */
    index.activeProfileId = profile.id;
    state.activeProfileId = profile.id;
    await saveIndex();
    await loadActiveIntoState();
    return ok({ pid: proc.pid, exePath: exe, bundled: bundledUsed });
  }

  function detectTypeOf(exePath) {
    const lower = path.basename(exePath).toLowerCase();
    const def = CORE_FILES.find(c => c.file === lower);
    if (def) return def.type;
    return 'unknown';
  }

  /* ---- controller API ---------------------------------------------------- */

  function apiRequest(method, apiPath, body, timeout) {
    /* mihomo 的这几个端点是 WebSocket：普通 HTTP 请求过去，
       它会一直等着升级握手、socket 不结束（'end' 永远不来），
       不提前挡掉的话整条 IPC 链路会被拖死。
       流量统计改走 /connections（普通 HTTP），拿差分算速率。 */
    if (isWebSocketPath(apiPath)) {
      return Promise.resolve(fail('该端点是 WebSocket 接口，请改用 /connections'));
    }
    return new Promise(resolve => {
      const ms = timeout || API_TIMEOUT;
      const headers = { Accept: 'application/json' };
      if (index.secret) headers.Authorization = `Bearer ${index.secret}`;
      let payload = null;
      if (body !== undefined && body !== null) {
        payload = Buffer.from(typeof body === 'string' ? body : JSON.stringify(body), 'utf8');
        headers['Content-Type'] = 'application/json';
        headers['Content-Length'] = payload.length;
      }
      const opts = {
        host: CONTROLLER_HOST,
        port: CONTROLLER_PORT,
        path: apiPath,
        method: method || 'GET',
        headers,
        timeout: ms
      };
      let settled = false;
      const done = value => {
        if (settled) return;
        settled = true;
        clearTimeout(hard);
        resolve(value);
      };
      const req = http.request(opts, res => {
        /* 101 Switching Protocols —— 这是 WebSocket 端点（mihomo 的 /traffic 就是）。
           普通 HTTP 请求升级后没有 body，res 永远不会触发 'end'，
           不主动收手的话这个 Promise 会一直挂着，调用方（前端轮询、IPC）全被拖死。 */
        if (res.statusCode === 101) {
          try { res.destroy(); } catch (e) { /* 忽略 */ }
          try { req.destroy(); } catch (e) { /* 忽略 */ }
          return done(fail('该端点是 WebSocket 接口，请改用 /connections'));
        }
        const chunks = [];
        res.on('data', c => chunks.push(c));
        res.on('end', () => {
          const text = Buffer.concat(chunks).toString('utf8');
          const status = res.statusCode || 0;
          let data = null;
          try { data = text ? JSON.parse(text) : null; } catch (e) { data = text; }
          if (status < 200 || status >= 300) {
            return done(fail(`HTTP ${status}`));
          }
          done(ok({ status, data }));
        });
        res.on('error', () => done(fail('读取核心控制器响应失败')));
      });
      /* socket 空闲超时只管「连不上」，管不住「连上了但对方一直不说话」。
         再加一个硬性总超时，任何情况下都必须在 ms + 1s 内返回。 */
      const hard = setTimeout(() => {
        try { req.destroy(); } catch (e) { /* 忽略 */ }
        done(fail('核心控制器无响应，请确认内核已启动'));
      }, ms + 1000);
      req.on('timeout', () => {
        try { req.destroy(); } catch (e) { /* 忽略 */ }
        done(fail('核心控制器无响应，请确认内核已启动'));
      });
      req.on('error', err => {
        done(fail(`无法连接核心控制器：${err.message}`));
      });
      if (payload) req.write(payload);
      req.end();
    });
  }

  function safeApiPath(p) {
    const s = String(p || '');
    if (!s.startsWith('/')) return null;
    if (s.includes('://')) return null;
    if (s.includes('..')) return null;
    if (s.includes('\0')) return null;
    return s;
  }

  /* 只有 WebSocket 协议才能用的端点 */
  const WS_ONLY_PATHS = ['/traffic', '/connections/stream', '/memory'];
  function isWebSocketPath(p) {
    const s = String(p || '');
    return WS_ONLY_PATHS.some(x => s === x || s.indexOf(x + '?') === 0);
  }

  /* ---- 系统代理 ---------------------------------------------------------- */

  async function sysProxyGet() {
    if (!isWin) return fail('系统代理功能仅支持 Windows');
    if (typeof runPS !== 'function') return fail('PowerShell 执行封装不可用');
    const r = await runPS('vpn.ps1', ['-Action', 'get'], 8000);
    if (!r || !r.ok) return fail('读取系统代理失败');
    return ok({
      enabled: !!r.enabled,
      server: String(r.server || ''),
      bypass: String(r.bypass || '')
    });
  }

  async function sysProxySet(on, server, bypass) {
    if (!isWin) return fail('系统代理功能仅支持 Windows');
    if (typeof runPS !== 'function') return fail('PowerShell 执行封装不可用');
    const previous = await sysProxyGet();
    if (on) {
      const addr = String(server || '').trim();
      if (!addr) return fail('请填写代理服务器地址，例如 127.0.0.1:7890');
      const bp = String(bypass || '<local>').trim() || '<local>';
      const r = await runPS('vpn.ps1', ['-Action', 'set', '-Server', addr, '-Bypass', bp], 8000);
      if (!r || !r.ok) return fail('设置系统代理失败');
      state.systemProxy = { enabled: true, server: addr, bypass: bp };
      return ok({
        enabled: true,
        server: addr,
        bypass: bp,
        previous: previous.ok
          ? { enabled: previous.enabled, server: previous.server, bypass: previous.bypass }
          : { enabled: false, server: '', bypass: '' }
      });
    }
    const r = await runPS('vpn.ps1', ['-Action', 'off'], 8000);
    if (!r || !r.ok) return fail('关闭系统代理失败');
    state.systemProxy = {
      enabled: false,
      server: String(r.server || (previous.ok ? previous.server : '')),
      bypass: String(r.bypass || (previous.ok ? previous.bypass : ''))
    };
    return ok({
      enabled: false,
      server: state.systemProxy.server,
      bypass: state.systemProxy.bypass,
      previous: previous.ok
        ? { enabled: previous.enabled, server: previous.server, bypass: previous.bypass }
        : { enabled: false, server: '', bypass: '' }
    });
  }

  /* ---- 状态快照 ---------------------------------------------------------- */

  function snapshot() {
    return {
      corePath: state.corePath,
      coreVersion: state.coreVersion,
      coreRunning: state.coreRunning,
      corePid: state.corePid,
      coreBundled: !!state.coreBundled,
      coreList: detectCores().map(c => ({ path: c.path, type: c.type, bundled: !!c.bundled })),
      mode: state.mode,
      systemProxy: {
        enabled: !!state.systemProxy.enabled,
        server: state.systemProxy.server || '',
        bypass: state.systemProxy.bypass || ''
      },
      activeProfileId: state.activeProfileId,
      profiles: index.profiles.map(p => ({
        id: p.id,
        name: p.name,
        type: p.type,
        url: p.url || '',
        path: p.path || '',
        updatedAt: p.updatedAt || 0,
        nodeCount: p.nodeCount || 0,
        groupCount: p.groupCount || 0,
        ruleCount: p.ruleCount || 0
      })),
      groups: state.groups,
      nodes: state.nodes,
      error: state.error
    };
  }

  /* 前端可能传 {id} 也可能直接传 id 字符串，两种都收 */
  function pickId(payload) {
    if (typeof payload === 'string') return payload;
    if (payload && typeof payload.id === 'string') return payload.id;
    return '';
  }

  /* ---- IPC 注册 ---------------------------------------------------------- */

  loadIndex();
  loadActiveIntoState();

  ipcMain.handle('vpn:state', async () => ok({ state: snapshot() }));

  ipcMain.handle('vpn:profiles:list', async () => ok({ items: snapshot().profiles }));

  ipcMain.handle('vpn:profiles:add', async (_e, payload) => {
    try {
      const r = await addProfile(payload || {});
      if (!r.ok) state.error = r.error;
      return r;
    } catch (e) {
      return fail(e && e.message ? e.message : '添加配置失败');
    }
  });

  ipcMain.handle('vpn:profiles:update', async (_e, payload) => {
    try {
      const r = await updateProfile(pickId(payload));
      if (!r.ok) state.error = r.error;
      return r;
    } catch (e) {
      return fail(e && e.message ? e.message : '更新配置失败');
    }
  });

  ipcMain.handle('vpn:profiles:remove', async (_e, payload) => {
    try {
      return await removeProfile(pickId(payload));
    } catch (e) {
      return fail(e && e.message ? e.message : '删除配置失败');
    }
  });

  ipcMain.handle('vpn:profiles:activate', async (_e, payload) => {
    try {
      const r = await activateProfile(pickId(payload));
      if (!r.ok) state.error = r.error;
      return r;
    } catch (e) {
      return fail(e && e.message ? e.message : '激活配置失败');
    }
  });

  ipcMain.handle('vpn:file:pick', async (e) => {
    try {
      if (!dialog || typeof dialog.showOpenDialog !== 'function') return fail('文件对话框不可用');
      /* 不传 parent 时，从独立 VPN 窗格（?popup=vpn）点「添加 yml 文件」
         对话框可能被主窗口盖住甚至不弹，用户看到的就是「点了没反应」。
         这里从发请求的窗口拿父窗，并临时把它提到前台。 */
      const BW = require('electron').BrowserWindow;
      const sender = e && e.sender ? BW.fromWebContents(e.sender) : null;
      const parent = sender && !sender.isDestroyed() ? sender : null;
      if (parent) { try { parent.focus(); } catch (err) { /* 忽略 */ } }
      const dialogOpts = {
        title: '选择配置文件',
        properties: ['openFile'],
        filters: [{ name: '配置文件', extensions: ['yml', 'yaml', 'txt', 'conf'] }]
      };
      if (parent) dialogOpts.parent = parent;
      const res = await dialog.showOpenDialog(dialogOpts);
      if (!res || res.canceled || !res.filePaths || !res.filePaths.length) {
        return fail('已取消选择');
      }
      const file = res.filePaths[0];
      const content = await fsp.readFile(file, 'utf8');
      return ok({ path: file, name: path.basename(file), content });
    } catch (e) {
      return fail(e && e.message ? e.message : '读取文件失败');
    }
  });

  ipcMain.handle('vpn:parse', async (_e, payload) => {
    try {
      /* 前端可能传 {text} 也可能直接传文本本身 */
      const text = typeof payload === 'string' ? payload
        : (payload && typeof payload.text === 'string' ? payload.text : '');
      const parsed = parseConfigText(text);
      if (!parsed.ok) return parsed;
      return ok({
        proxies: parsed.view.proxies,
        groups: parsed.view.groups,
        rules: parsed.view.rules,
        mixedPort: parsed.view.mixedPort,
        port: parsed.view.port,
        socksPort: parsed.view.socksPort,
        mode: parsed.view.mode
      });
    } catch (e) {
      return fail(e && e.message ? e.message : '解析失败');
    }
  });

  ipcMain.handle('vpn:core:detect', async () => {
    try {
      const list = detectCores();
      const items = [];
      for (const c of list) {
        items.push({ path: c.path, type: c.type, version: await readCoreVersion(c.path), bundled: !!c.bundled });
      }
      return ok({ list: items });
    } catch (e) {
      return fail(e && e.message ? e.message : '探测内核失败');
    }
  });

  ipcMain.handle('vpn:core:start', async (_e, payload) => {
    try {
      const r = await startCore(payload || {});
      if (!r.ok) state.error = r.error;
      return r;
    } catch (e) {
      return fail(e && e.message ? e.message : '启动内核失败');
    }
  });

  ipcMain.handle('vpn:core:stop', async () => {
    try {
      await stopCore();
      return ok({});
    } catch (e) {
      return fail(e && e.message ? e.message : '停止内核失败');
    }
  });

  ipcMain.handle('vpn:core:logs', async () => ok({ lines: logLines.slice() }));

  ipcMain.handle('vpn:api', async (_e, payload) => {
    try {
      const p = payload || {};
      const apiPath = safeApiPath(p.path);
      if (!apiPath) return fail('请求路径非法');
      const method = String(p.method || 'GET').toUpperCase();
      if (!['GET', 'PUT', 'POST', 'DELETE', 'PATCH'].includes(method)) return fail('不支持的请求方法');
      return await apiRequest(method, apiPath, p.body, p.timeout);
    } catch (e) {
      return fail(e && e.message ? e.message : '请求失败');
    }
  });

  ipcMain.handle('vpn:mode:set', async (_e, payload) => {
    /* 接受 {mode} 或直接一个模式字符串 */
    const mode = String((typeof payload === 'string' ? payload : (payload && payload.mode)) || '').trim();
    if (!['rule', 'global', 'direct'].includes(mode)) return fail('不支持的代理模式');
    const r = await apiRequest('PUT', '/configs', { mode });
    if (!r.ok) return r;
    state.mode = mode;
    index.mode = mode;
    await saveIndex();
    return ok({ mode });
  });

  ipcMain.handle('vpn:proxy:select', async (_e, payload) => {
    const group = String((payload && payload.group) || '').trim();
    const name = String((payload && payload.name) || '').trim();
    if (!group || !name) return fail('请选择策略组和节点');
    const r = await apiRequest('PUT', `/proxies/${encodeURIComponent(group)}`, { name });
    if (!r.ok) return r;
    return ok({ group, name });
  });

  ipcMain.handle('vpn:delay', async (_e, payload) => {
    const name = String((payload && payload.name) || '').trim();
    if (!name) return fail('请指定要测试的节点');
    const url = String((payload && payload.url) || DELAY_TEST_URL);
    const apiPath = `/proxies/${encodeURIComponent(name)}/delay?url=${encodeURIComponent(url)}&timeout=5000`;
    const r = await apiRequest('GET', apiPath);
    if (!r.ok) return r;
    const delay = r.data && typeof r.data.delay === 'number' ? r.data.delay : 0;
    return ok({ delay });
  });

  ipcMain.handle('vpn:traffic', async () => {
    /* /traffic 是 WebSocket 端点，普通 HTTP 拿不到；
       这里直接用 /connections 的累计流量做差分算速率。 */
    const c = await apiRequest('GET', '/connections');
    if (!c.ok) return fail(c.error || '读取流量失败');
    const list = (c.data && Array.isArray(c.data.connections)) ? c.data.connections : [];
    let upTotal = 0;
    let downTotal = 0;
    for (const item of list) {
      upTotal += Number(item.uploadTotal) || 0;
      downTotal += Number(item.downloadTotal) || 0;
    }
    const now = Date.now();
    let up = 0;
    let down = 0;
    if (trafficPrev && trafficPrev.at) {
      const dt = Math.max(1, now - trafficPrev.at) / 1000;
      up = Math.max(0, (upTotal - trafficPrev.up) / dt);
      down = Math.max(0, (downTotal - trafficPrev.down) / dt);
    }
    trafficPrev = { up: upTotal, down: downTotal, at: now };
    return ok({ up, down });
  });

  ipcMain.handle('vpn:sysproxy:get', async () => {
    try {
      return await sysProxyGet();
    } catch (e) {
      return fail(e && e.message ? e.message : '读取系统代理失败');
    }
  });

  ipcMain.handle('vpn:sysproxy:set', async (_e, payload) => {
    try {
      const on = !!(payload && payload.on);
      return await sysProxySet(on, payload && payload.server, payload && payload.bypass);
    } catch (e) {
      return fail(e && e.message ? e.message : '设置系统代理失败');
    }
  });

  /* 应用退出时调用，回收内核进程 */
  return {
    stopCore,
    getState: snapshot
  };
};
