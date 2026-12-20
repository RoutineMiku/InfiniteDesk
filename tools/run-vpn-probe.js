/* ============================================================
   tools/run-vpn-probe.js -- network VPN end-to-end probe (v1.0.21)
   ------------------------------------------------------------
   Runs the probe **inside the real application main process** so every
   IPC channel is registered exactly as in production.

   How it works: the app is started with an extra command line switch
   (--vpn-probe) which electron/main.js does not know about; instead the
   probe spawns the app with ELECTRON_RUN_AS_NODE cleared, and the app
   itself is what registers the IPC handlers. The probe then talks to
   the app through a temporary IPC channel (probe:vpn) that the main
   process answers.

   To keep this simple and dependency-free, the probe is executed by
   electron/main.js when the app is launched with --vpn-probe:
   main.js is loaded, the probe module is required, and the probe runs
   inside the live main process.

   Electron is a GUI subsystem on Windows and does not print to
   stdout, so the result is written to the file in SELFTEST_OUT.
   ============================================================ */
const fs = require('fs');
const path = require('path');
const { app, BrowserWindow } = require('electron');

const ROOT = path.resolve(__dirname, '..');
const PAGE = 'file:///' + path.join(ROOT, 'index.html').replace(/\\/g, '/');
const OUT = process.env.SELFTEST_OUT || '';
const TIMEOUT = Number(process.env.SELFTEST_TIMEOUT || 90000);

function emit(text) {
  try { console.log(text); } catch (e) { /* GUI subsystem has no stdout */ }
  if (OUT) {
    try { fs.appendFileSync(OUT, text + '\n', 'utf8'); } catch (e) { /* ignore */ }
  }
}

const CLASH_YAML = [
  'mixed-port: 7890',
  'allow-lan: false',
  'mode: rule',
  'log-level: warning',
  'proxies:',
  '  - name: "HK-01"',
  '    type: ss',
  '    server: hk1.example.com',
  '    port: 8388',
  '    cipher: aes-256-gcm',
  '    password: "pw1"',
  '  - name: "JP-02"',
  '    type: vmess',
  '    server: jp2.example.com',
  '    port: 443',
  '    uuid: 11111111-2222-3333-4444-555555555555',
  '    alterId: 0',
  '    cipher: auto',
  '    tls: true',
  'proxy-groups:',
  '  - name: "PROXY"',
  '    type: select',
  '    proxies:',
  '      - HK-01',
  '      - JP-02',
  '  - name: "AUTO"',
  '    type: url-test',
  '    proxies:',
  '      - HK-01',
  'rules:',
  '  - "DOMAIN-SUFFIX,example.com,PROXY"',
  '  - "MATCH,PROXY"',
  ''
].join('\n');

/* base64 v2ray subscription: one vmess:// and one trojan:// link.
   A vmess:// payload is itself base64-encoded JSON, and the whole
   subscription is base64-encoded again -- that double layer is what real
   subscriptions look like, and it is what the backend has to unwrap. */
function base64Sub() {
  const vmess = {
    v: '2', ps: 'VM-Node', add: 'vm.example.com', port: '443', id: 'aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee',
    aid: '0', net: 'ws', type: 'none', host: 'vm.example.com', path: '/ray', tls: 'tls'
  };
  const vmessUri = 'vmess://' + Buffer.from(JSON.stringify(vmess), 'utf8').toString('base64');
  const trojanUri = 'trojan://pass123@trojan.example.com:443?sni=trojan.example.com&allowInsecure=0';
  return Buffer.from([vmessUri, trojanUri].join('\n'), 'utf8').toString('base64');
}

function waitForApp() {
  return new Promise(resolve => {
    if (app.isReady()) return resolve();
    app.once('ready', resolve);
  });
}

waitForApp().then(async () => {
  /* The probe runs inside the live main process, so it reuses the window the
     app already created -- that window has the real preload attached and the
     real IPC handlers registered. */
  const wins = BrowserWindow.getAllWindows();
  const win = wins.find(w => !w.isDestroyed() && w.webContents && w.webContents.getURL().indexOf('index.html') >= 0) || wins[0];
  if (!win) {
    emit('VPNPROBE-NO-WINDOW');
    app.exit(2);
    return;
  }
  const errors = [];
  win.webContents.on('console-message', (_e, level, message) => {
    if (level >= 2) errors.push(message);
  });

  /* the app window may still be loading */
  if (!/index\.html/.test(win.webContents.getURL())) {
    try { await win.loadURL(PAGE); } catch (err) {
      emit('LOAD-FAIL ' + err.message);
      app.exit(2);
      return;
    }
  }
  await new Promise(r => setTimeout(r, 2500));

  const out = [];
  const ok = (name, cond, detail) => out.push({ name, pass: !!cond, detail: detail || '' });

  const ev = (code) => win.webContents.executeJavaScript(code);

  /* ---- 1. the renderer bridge must expose the whole vpn.* surface ---- */
  const bridgeKeys = await ev(`(() => {
    const b = window.InfiniteDeskBridge && window.InfiniteDeskBridge.vpn;
    return b ? Object.keys(b).sort() : [];
  })()`);
  const wantBridge = ['api', 'coreDetect', 'coreLogs', 'coreStart', 'coreStop', 'delay',
    'parse', 'pickFile', 'profileActivate', 'profileAdd', 'profileRemove', 'profileUpdate',
    'selectProxy', 'setMode', 'state', 'sysProxyGet', 'sysProxySet', 'traffic'];
  const missingBridge = wantBridge.filter(k => !bridgeKeys.includes(k));
  ok('bridge-surface-complete', missingBridge.length === 0,
    missingBridge.length ? 'missing=' + missingBridge.join(',') : bridgeKeys.length + ' methods');

  /* ---- 2. the renderer API and the tile must be registered ---- */
  const reg = await ev(`(() => ({
    hasVPN: typeof window.VPN === 'object' && !!window.VPN,
    vpnFns: window.VPN ? ['info','toggle','cycleMode','open','setMode','refresh'].filter(k => typeof window.VPN[k] === 'function') : [],
    tileRegistered: !!(window.TileKit && window.TileKit.defs && window.TileKit.defs.vpn),
    tileLabel: (window.TileKit && window.TileKit.defs && window.TileKit.defs.vpn) ? window.TileKit.defs.vpn.label : ''
  }))()`);
  ok('renderer-vpn-api', reg.hasVPN && reg.vpnFns.length === 6, 'fns=' + reg.vpnFns.join(','));
  ok('vpn-tile-registered', reg.tileRegistered, 'label=' + reg.tileLabel);

  /* ---- 3. the tile must actually render ---- */
  const tileHTML = await ev(`(() => {
    const def = window.TileKit.defs.vpn;
    if (!def) return { err: 'no def' };
    const t = { id: 'vpn_test', type: 'vpn', col: 0, row: 0, w: 2, h: 2, variant: 'default' };
    let html = '';
    try { html = def.render(t) || ''; } catch (e) { return { err: String(e.message || e) }; }
    return { len: html.length, hasUndefined: html.indexOf('undefined') >= 0 };
  })()`);
  ok('vpn-tile-renders', !tileHTML.err && tileHTML.len > 50, tileHTML.err || ('len=' + tileHTML.len));
  ok('vpn-tile-no-undefined', tileHTML.hasUndefined === false, tileHTML.hasUndefined ? 'renders "undefined"' : '');

  /* ---- 4. YAML parsing through the real IPC ---- */
  const parsed = await ev(`(async () => {
    const b = window.InfiniteDeskBridge.vpn;
    return await b.parse(${JSON.stringify(CLASH_YAML)});
  })()`);
  ok('parse-clash-yaml', parsed && parsed.ok === true, parsed && parsed.error ? String(parsed.error) : '');
  const proxies = (parsed && parsed.proxies) || [];
  const groups = (parsed && parsed.groups) || [];
  const rules = (parsed && parsed.rules) || [];
  ok('parse-yaml-proxies', proxies.length === 2, 'count=' + proxies.length);
  ok('parse-yaml-proxy-fields',
    proxies[0] && proxies[0].name === 'HK-01' && proxies[0].server === 'hk1.example.com' && proxies[0].port === 8388,
    JSON.stringify(proxies[0] || {}));
  ok('parse-yaml-groups', groups.length === 2 && groups[0].name === 'PROXY', JSON.stringify(groups.map(g => g.name)));
  ok('parse-yaml-rules', rules.length === 2, 'count=' + rules.length);

  /* ---- 5. base64 v2ray subscription must become Clash proxies ---- */
  const b64 = await ev(`(async () => {
    const b = window.InfiniteDeskBridge.vpn;
    return await b.parse(${JSON.stringify(base64Sub())});
  })()`);
  const b64Proxies = (b64 && b64.proxies) || [];
  ok('parse-base64-subscription', b64 && b64.ok === true && b64Proxies.length === 2,
    b64 && b64.error ? String(b64.error) : 'count=' + b64Proxies.length);
  ok('base64-vmess-fields',
    b64Proxies.some(p => p.type === 'vmess' && p.server === 'vm.example.com' && p.uuid),
    JSON.stringify(b64Proxies.map(p => p.type + '@' + p.server)));

  /* ---- 6. malformed YAML must fail cleanly, not crash ---- */
  const bad = await ev(`(async () => {
    const b = window.InfiniteDeskBridge.vpn;
    return await b.parse('proxies:\\n  - name: "unterminated\\n   bad: [');
  })()`);
  ok('parse-bad-yaml-rejected', bad && bad.ok === false && !!bad.error,
    bad && bad.error ? String(bad.error).slice(0, 60) : 'unexpectedly ok');

  /* ---- 7. profile lifecycle: add -> list -> activate -> remove ----
     The "file" profile type reads a real file from disk, so the probe
     writes a temporary Clash config first and points the profile at it. */
  const tmpYaml = path.join(app.getPath('temp'), 'id-vpn-probe-clash.yaml');
  fs.writeFileSync(tmpYaml, CLASH_YAML, 'utf8');
  const life = await ev(`(async () => {
    const b = window.InfiniteDeskBridge.vpn;
    const added = await b.profileAdd({ name: 'probe-clash', type: 'file', path: ${JSON.stringify(tmpYaml)} });
    if (!added || !added.ok) return { step: 'add', r: added };
    const list = await b.state();
    const items = (list && list.state && list.state.profiles) || [];
    const hit = items.find(p => p.id === added.id);
    const act = await b.profileActivate(added.id);
    const st = await b.state();
    const rm = await b.profileRemove(added.id);
    const list2 = await b.state();
    const items2 = (list2 && list2.state && list2.state.profiles) || [];
    return {
      step: 'done', id: added.id,
      listed: !!hit, nodeCount: hit ? hit.nodeCount : -1,
      activated: act && act.ok === true,
      activeId: st && st.state ? st.state.activeProfileId : '',
      removed: rm && rm.ok === true,
      gone: !items2.some(p => p.id === added.id)
    };
  })()`);
  try { fs.unlinkSync(tmpYaml); } catch (e) { /* ignore */ }
  ok('profile-add', life.step === 'done' && !!life.id, life.step === 'done' ? 'id=' + life.id : JSON.stringify(life.r || {}));
  ok('profile-listed', life.listed === true, 'nodeCount=' + life.nodeCount);
  ok('profile-node-count', life.nodeCount === 2, 'nodeCount=' + life.nodeCount);
  ok('profile-activate', life.activated === true && life.activeId === life.id, 'activeId=' + life.activeId);
  ok('profile-remove', life.removed === true && life.gone === true, 'gone=' + life.gone);

  /* ---- 8. the system proxy must be readable and switchable, then restored ---- */
  const proxy = await ev(`(async () => {
    const b = window.InfiniteDeskBridge.vpn;
    const before = await b.sysProxyGet();
    const on = await b.sysProxySet({ on: true, server: '127.0.0.1:7890' });
    const during = await b.sysProxyGet();
    const off = await b.sysProxySet({ on: false });
    const after = await b.sysProxyGet();
    return { before, on, during, off, after };
  })()`);
  ok('sysproxy-get', proxy.before && proxy.before.ok === true,
    proxy.before && proxy.before.error ? String(proxy.before.error) : 'enabled=' + (proxy.before && proxy.before.enabled));
  ok('sysproxy-set-on', proxy.on && proxy.on.ok === true && proxy.during && proxy.during.enabled === true,
    proxy.on && proxy.on.error ? String(proxy.on.error) : 'enabled=' + (proxy.during && proxy.during.enabled));
  ok('sysproxy-set-off', proxy.off && proxy.off.ok === true && proxy.after && proxy.after.enabled === false,
    proxy.off && proxy.off.error ? String(proxy.off.error) : 'enabled=' + (proxy.after && proxy.after.enabled));

  /* ---- 9. the API channel must reject unsafe paths ---- */
  const badPath = await ev(`(async () => {
    const b = window.InfiniteDeskBridge.vpn;
    return await b.api({ method: 'GET', path: 'http://example.com/' });
  })()`);
  ok('api-rejects-absolute-url', badPath && badPath.ok === false,
    badPath && badPath.error ? String(badPath.error) : 'accepted!');

  /* ---- 10. core detection must answer even with no core installed ---- */
  const core = await ev(`(async () => {
    const b = window.InfiniteDeskBridge.vpn;
    return await b.coreDetect();
  })()`);
  ok('core-detect-answers', core && core.ok === true,
    core && core.error ? String(core.error) : 'found=' + ((core.list || []).length));

  /* ---- 11. the tile API must not throw when nothing is configured ---- */
  const tileApi = await ev(`(() => {
    try {
      const i = window.VPN.info();
      return { ok: true, keys: Object.keys(i || {}) };
    } catch (e) { return { ok: false, err: String(e.message || e) }; }
  })()`);
  ok('vpn-info-no-throw', tileApi.ok === true, tileApi.err || 'keys=' + (tileApi.keys || []).join(','));

  /* ---- report ---- */
  let pass = 0, fail = 0;
  out.forEach(r => {
    if (r.pass) { pass++; emit('PASS  ' + r.name + (r.detail ? '  (' + r.detail + ')' : '')); }
    else { fail++; emit('FAIL  ' + r.name + (r.detail ? '  (' + r.detail + ')' : '')); }
  });
  emit('VPN-SUMMARY ' + pass + '/' + (pass + fail) + ' pass');
  const realErrors = errors.filter(e => e && e.indexOf('Electron Security Warning') < 0);
  if (realErrors.length) {
    emit('--- renderer console errors (' + realErrors.length + ') ---');
    realErrors.slice(0, 12).forEach(e => emit('  ' + e));
  }
  app.exit(fail ? 1 : 0);
}).catch(err => {
  emit('RUNNER-FAIL ' + (err && err.stack || err));
  app.exit(2);
});
