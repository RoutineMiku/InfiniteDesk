/* ============================================================
   tools/run-vpncored-probe.js -- bundled core end-to-end probe
   ------------------------------------------------------------
   The VPN probe (tools/run-vpn-probe.js) verifies the plumbing with a
   stubbed core. This one verifies the REAL thing:

     1. the bundled core (vpn-core/mihomo.exe) is discovered
     2. it actually starts as a child process
     3. its external-controller answers a real HTTP round trip
     4. it stops cleanly

   It must run inside the live main process (all VPN IPC is
   registered there), so electron/main.js loads this module when the
   app is started with --vpncored-probe.

   Electron is a GUI subsystem on Windows and prints nothing to
   stdout, so results are appended to the file in SELFTEST_OUT.
   ============================================================ */
const fs = require('fs');
const path = require('path');
const os = require('os');
const net = require('net');
const { app, BrowserWindow } = require('electron');

const ROOT = path.resolve(__dirname, '..');
const PAGE = 'file:///' + path.join(ROOT, 'index.html').replace(/\\/g, '/');
const OUT = process.env.SELFTEST_OUT || '';

function emit(text) {
  try { console.log(text); } catch (e) { /* GUI subsystem has no stdout */ }
  if (OUT) {
    try { fs.appendFileSync(OUT, text + '\n', 'utf8'); } catch (e) { /* ignore */ }
  }
}

/* A minimal but perfectly valid Clash profile: one DIRECT rule, no
   geo rules, so the core does not need any geoip/geosite data files. */
const CORE_YAML = [
  'mixed-port: 17890',
  'allow-lan: false',
  'mode: rule',
  'log-level: warning',
  'proxies: []',
  'rules:',
  '  - "MATCH,DIRECT"',
  ''
].join('\n');

function waitForApp() {
  return new Promise(resolve => {
    if (app.isReady()) return resolve();
    app.once('ready', resolve);
  });
}

const sleep = ms => new Promise(r => setTimeout(r, ms));

waitForApp().then(async () => {
  const wins = BrowserWindow.getAllWindows();
  const win = wins.find(w => !w.isDestroyed() && w.webContents && w.webContents.getURL().indexOf('index.html') >= 0) || wins[0];
  if (!win) {
    emit('COREPROBE-NO-WINDOW');
    app.exit(2);
    return;
  }
  if (!/index\.html/.test(win.webContents.getURL())) {
    try { await win.loadURL(PAGE); } catch (err) {
      emit('LOAD-FAIL ' + err.message);
      app.exit(2);
      return;
    }
  }
  await sleep(2500);

  const out = [];
  const ok = (name, cond, detail) => out.push({ name, pass: !!cond, detail: detail || '' });
  const ev = code => win.webContents.executeJavaScript(code);
  const step = name => emit('STEP ' + name);

  const tmpYaml = path.join(os.tmpdir(), 'vpncored-' + Date.now() + '.yml');
  try { fs.writeFileSync(tmpYaml, CORE_YAML, 'utf8'); } catch (e) {
    emit('TMP-FAIL ' + e.message);
    app.exit(2);
    return;
  }

  /* ---- 1. the bundled core must be discovered and marked as bundled ---- */
  step('detect');
  const det = await ev(`(async () => {
    const b = window.InfiniteDeskBridge.vpn;
    return await b.coreDetect();
  })()`);
  const list = (det && det.list) || [];
  const bundled = list.find(c => c.bundled === true);
  ok('core-detect-finds-bundled', !!(det && det.ok) && !!bundled,
    bundled ? (bundled.type + ' ' + bundled.version + ' @ ' + bundled.path)
      : ('found=' + list.length + ' (no bundled entry)'));

  /* ---- 2. add + activate the minimal profile ---- */
  step('profile-add');
  const added = await ev(`(async () => {
    const b = window.InfiniteDeskBridge.vpn;
    const r = await b.profileAdd({ type: 'file', name: 'probe', path: ${JSON.stringify(tmpYaml)} });
    if (!r || !r.ok) return { ok: false, error: r && r.error };
    const a = await b.profileActivate(r.id);
    return { ok: true, id: r.id, activated: !!(a && a.ok) };
  })()`);
  ok('core-profile-added', !!(added && added.ok), added && added.error ? String(added.error) : ('id=' + (added && added.id)));
  ok('core-profile-activated', !!(added && added.activated), 'activated=' + (added && added.activated));

  step('core-start');
  /* ---- 3. start the core WITHOUT naming a binary: the backend must pick
     the bundled one on its own ---- */
  const started = await ev(`(async () => {
    const b = window.InfiniteDeskBridge.vpn;
    const r = await b.coreStart({});
    const st = await b.state();
    return {
      ok: !!(r && r.ok),
      error: r && r.error ? String(r.error) : '',
      exePath: r && r.exePath ? r.exePath : '',
      running: !!(st && st.state && st.state.coreRunning),
      bundled: !!(st && st.state && st.state.coreBundled),
      version: st && st.state ? (st.state.coreVersion || '') : ''
    };
  })()`);
  ok('core-start-ok', !!(started && started.ok), started && started.error ? started.error : ('exe=' + (started && started.exePath)));
  ok('core-started-running', !!(started && started.running), 'running=' + (started && started.running));
  ok('core-picked-bundled', !!(started && started.bundled), 'bundled=' + (started && started.bundled));

  /* ---- 4. real HTTP round trip against the core's controller ---- */
  step('controller');
  let version = null;
  let lastErr = '';
  for (let i = 0; i < 12; i++) {
    const r = await ev(`(async () => {
      const b = window.InfiniteDeskBridge.vpn;
      return await b.api({ method: 'GET', path: '/version' });
    })()`);
    emit('  try#' + i + ' -> ' + JSON.stringify(r).slice(0, 160));
    if (r && r.ok && r.data) { version = r.data; break; }
    lastErr = r && r.error ? String(r.error) : 'no data';
    await sleep(600);
  }
  ok('controller-version-roundtrip', !!version,
    version ? JSON.stringify(version) : ('timeout: ' + lastErr));

  /* the proxies endpoint must answer too */
  const proxies = await ev(`(async () => {
    const b = window.InfiniteDeskBridge.vpn;
    return await b.api({ method: 'GET', path: '/proxies' });
  })()`);
  const proxyMap = (proxies && proxies.data && proxies.data.proxies) || {};
  const proxyNames = Object.keys(proxyMap);
  ok('controller-proxies-roundtrip', !!(proxies && proxies.ok) && proxyNames.length > 0,
    proxyNames.length ? ('groups=' + proxyNames.slice(0, 4).join(',')) : (proxies && proxies.error ? String(proxies.error) : 'empty'));

  /* ---- 5. traffic + mode + stop ---- */
  step('traffic-stop');
  /* the websocket endpoint must NOT hang the whole app:
     mihomo answers /traffic with 101 Switching Protocols, and a plain
     HTTP request to it never ends -- that used to freeze the IPC call. */
  const wsTry = await ev(`(async () => {
    const b = window.InfiniteDeskBridge.vpn;
    const t0 = Date.now();
    const r = await b.api({ method: 'GET', path: '/traffic' });
    return { ms: Date.now() - t0, ok: !!(r && r.ok), error: r && r.error ? String(r.error) : '' };
  })()`);
  ok('websocket-endpoint-does-not-hang', !!wsTry && wsTry.ms < 9000,
    wsTry ? ('ms=' + wsTry.ms + ' ' + (wsTry.error || 'ok')) : 'no answer');

  const traffic = await ev(`(async () => {
    const b = window.InfiniteDeskBridge.vpn;
    return await b.traffic();
  })()`);
  ok('controller-traffic-reads', !!(traffic && traffic.ok), traffic && traffic.error ? String(traffic.error) : 'ok');

  /* a start while the controller port is held by somebody else must fail
     loudly instead of spawning a core that will die seconds later.
     (Starting twice in a row is fine -- startCore stops the old one first,
     that is a restart, not a conflict.) */
  await ev(`(async () => {
    const b = window.InfiniteDeskBridge.vpn;
    return await b.coreStop();
  })()`);
  await sleep(800);
  const blocker = net.createServer(() => { /* hold the port */ });
  await new Promise(resolve => blocker.listen(9097, '127.0.0.1', resolve));
  const dup = await ev(`(async () => {
    const b = window.InfiniteDeskBridge.vpn;
    const t0 = Date.now();
    const r = await b.coreStart({});
    return { ms: Date.now() - t0, ok: !!(r && r.ok), error: r && r.error ? String(r.error) : '' };
  })()`);
  await new Promise(resolve => blocker.close(resolve));
  ok('busy-port-reports-clear-error', !!dup && dup.ok === false && /占用/.test(dup.error || ''),
    dup ? ('ms=' + dup.ms + ' ' + (dup.error || 'no error')) : 'no answer');

  const stopped = await ev(`(async () => {
    const b = window.InfiniteDeskBridge.vpn;
    const r = await b.coreStop();
    const st = await b.state();
    return { ok: !!(r && r.ok), running: !!(st && st.state && st.state.coreRunning) };
  })()`);
  ok('core-stop-ok', !!(stopped && stopped.ok) && stopped.running === false,
    'running=' + (stopped && stopped.running));

  /* ---- 6. clean up the probe profile ---- */
  step('cleanup');
  if (added && added.id) {
    await ev(`(async () => {
      const b = window.InfiniteDeskBridge.vpn;
      return await b.profileRemove(${JSON.stringify(added.id)});
    })()`);
  }
  try { fs.unlinkSync(tmpYaml); } catch (e) { /* ignore */ }

  let pass = 0, fail = 0;
  out.forEach(r => {
    if (r.pass) { pass++; emit('PASS  ' + r.name + (r.detail ? '  (' + r.detail + ')' : '')); }
    else { fail++; emit('FAIL  ' + r.name + (r.detail ? '  (' + r.detail + ')' : '')); }
  });
  emit('COREPROBE-SUMMARY ' + pass + '/' + (pass + fail) + ' pass');
  app.exit(fail ? 1 : 0);
}).catch(err => {
  emit('RUNNER-FAIL ' + (err && err.stack || err));
  app.exit(2);
});
