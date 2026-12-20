/* ============================================================
   tools/run-vpncored-pkg-probe.js -- packaged-build core probe
   ------------------------------------------------------------
   The in-app probe (tools/run-vpncored-probe.js) runs in the dev
   tree, where the bundled core is found via <repo>\vpn-core.
   This one verifies the **packaged** layout: it extracts the real
   app.asar from dist\installer\win-unpacked, points
   process.resourcesPath at the real resources folder, and drives
   the very same electron\vpn.js that ships to users.

   That matters because Electron's asar is a virtual filesystem and
   an exe inside it cannot be executed -- the core must really sit
   next to app.asar, under resources\vpn-core.

   Usage:
     vendor\node20\node-v20.18.1-win-x64\node.exe tools\run-vpncored-pkg-probe.js
   ============================================================ */
'use strict';

const fs = require('fs');
const os = require('os');
const path = require('path');
const asar = require('@electron/asar');

const ROOT = path.resolve(__dirname, '..');
/* default: the electron-builder output. Pass a directory to probe the
   portable build instead (dist\InfiniteDesk-win32-x64). */
const BASE = process.argv[2] ? path.resolve(process.argv[2]) : path.join(ROOT, 'dist', 'installer', 'win-unpacked');
const RESOURCES = path.join(BASE, 'resources');
const ASAR = path.join(RESOURCES, 'app.asar');
const APP_DIR = path.join(RESOURCES, 'app');   /* portable layout: unpacked */
const OUT = process.env.SELFTEST_OUT || '';

let pass = 0, fail = 0;
function emit(text) {
  try { console.log(text); } catch (e) { /* ignore */ }
  if (OUT) {
    try { fs.appendFileSync(OUT, text + '\n', 'utf8'); } catch (e) { /* ignore */ }
  }
}
function ok(name, cond, detail) {
  if (cond) { pass++; emit('PASS  ' + name + (detail ? '  (' + detail + ')' : '')); }
  else { fail++; emit('FAIL  ' + name + (detail ? '  (' + detail + ')' : '')); }
}

const sleep = ms => new Promise(r => setTimeout(r, ms));

async function main() {
  /* ---- 0. the packaged layout must contain the core ---- */
  const coreExe = path.join(RESOURCES, 'vpn-core', 'mihomo.exe');
  const coreLic = path.join(RESOURCES, 'vpn-core', 'LICENSE');
  ok('packaged-core-exists', fs.existsSync(coreExe),
    fs.existsSync(coreExe) ? (Math.round(fs.statSync(coreExe).size / 1048576) + ' MB') : 'missing: ' + coreExe);
  ok('packaged-core-license-exists', fs.existsSync(coreLic), fs.existsSync(coreLic) ? 'LICENSE' : 'missing');

  /* ---- 1. load the very module that ships to users ----
     asar build: extract app.asar; portable build: use resources/app as is */
  let moduleRoot = '';
  if (fs.existsSync(ASAR)) {
    ok('asar-exists', true, ASAR);
    const tmp = path.join(os.tmpdir(), 'vpncored-pkg-' + Date.now());
    fs.mkdirSync(tmp, { recursive: true });
    asar.extractAll(ASAR, tmp);
    moduleRoot = tmp;
  } else if (fs.existsSync(path.join(APP_DIR, 'electron', 'vpn.js'))) {
    ok('asar-exists', true, 'portable layout (resources/app)');
    moduleRoot = APP_DIR;
  } else {
    ok('asar-exists', false, 'neither app.asar nor resources/app/electron/vpn.js found under ' + BASE);
    return;
  }

  /* the shipped module looks for the core next to app.asar */
  process.resourcesPath = RESOURCES;

  const handlers = {};
  const ipcMain = {
    handle(channel, fn) { handlers[channel] = fn; },
    removeHandler(channel) { delete handlers[channel]; }
  };

  const appStub = {
    getPath: (name) => {
      if (name === 'userData') return path.join(moduleRoot, 'userdata');
      if (name === 'temp') return os.tmpdir();
      if (name === 'downloads') return path.join(os.tmpdir(), 'Downloads');
      return path.join(moduleRoot, 'userdata');
    },
    getName: () => 'InfiniteDesk',
    getVersion: () => '1.0.21'
  };

  const registerVpnIpc = require(path.join(moduleRoot, 'electron', 'vpn.js'));
  registerVpnIpc(ipcMain, {
    app: appStub,
    dialog: { showOpenDialog: async () => ({ canceled: true, filePaths: [] }) },
    runPS: async () => ({ ok: false, stdout: '', stderr: 'probe' }),
    absPath: p => path.resolve(String(p || '')),
    isWin: true
  });

  const call = (channel, payload) => {
    if (!handlers[channel]) return Promise.resolve({ ok: false, error: 'no handler: ' + channel });
    return Promise.resolve(handlers[channel]({}, payload));
  };

  /* ---- 2. detection must find the packaged core and mark it bundled ---- */
  const det = await call('vpn:core:detect');
  const list = (det && det.list) || [];
  const bundled = list.find(c => c.bundled === true);
  ok('packaged-core-detected', !!(det && det.ok) && !!bundled,
    bundled ? (bundled.type + ' ' + bundled.version + ' @ ' + bundled.path)
      : ('found=' + list.length + ' (no bundled entry)'));
  ok('packaged-core-path-correct', !!bundled && path.resolve(bundled.path).toLowerCase() === path.resolve(coreExe).toLowerCase(),
    bundled ? bundled.path : 'none');
  ok('packaged-core-version-read', !!bundled && /\d+\.\d+/.test(bundled.version || ''), bundled ? bundled.version : '');

  /* ---- 3. add a profile and start the packaged core for real ---- */
  const yml = path.join(os.tmpdir(), 'vpncored-pkg-' + Date.now() + '.yml');
  fs.writeFileSync(yml, [
    'mixed-port: 17891',
    'allow-lan: false',
    'mode: rule',
    'log-level: warning',
    'proxies: []',
    'rules:',
    '  - "MATCH,DIRECT"',
    ''
  ].join('\n'), 'utf8');

  const added = await call('vpn:profiles:add', { type: 'file', name: 'pkgprobe', path: yml });
  ok('packaged-profile-added', !!(added && added.ok), added && added.error ? String(added.error) : ('id=' + (added && added.id)));
  if (added && added.id) {
    await call('vpn:profiles:activate', added.id);
  }

  const started = await call('vpn:core:start', {});
  ok('packaged-core-started', !!(started && started.ok),
    started && started.error ? String(started.error) : ('pid=' + (started && started.pid)));

  let version = null;
  let lastErr = '';
  for (let i = 0; i < 12; i++) {
    const r = await call('vpn:api', { method: 'GET', path: '/version' });
    if (r && r.ok && r.data) { version = r.data; break; }
    lastErr = r && r.error ? String(r.error) : 'no data';
    await sleep(400);
  }
  ok('packaged-controller-roundtrip', !!version,
    version ? JSON.stringify(version) : ('timeout: ' + lastErr));

  const stopped = await call('vpn:core:stop');
  ok('packaged-core-stopped', !!(stopped && stopped.ok), 'ok');

  if (added && added.id) await call('vpn:profiles:remove', added.id);
  try { fs.unlinkSync(yml); } catch (e) { /* ignore */ }
  try { if (moduleRoot !== APP_DIR) fs.rmSync(moduleRoot, { recursive: true, force: true }); } catch (e) { /* ignore */ }
}

main().then(() => {
  emit('PKGCORE-SUMMARY ' + pass + '/' + (pass + fail) + ' pass');
  process.exit(fail ? 1 : 0);
}).catch(err => {
  emit('RUNNER-FAIL ' + (err && err.stack || err));
  process.exit(2);
});
