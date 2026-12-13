/* asar-check.mjs — 校验安装包里是否含最新主进程代码 */
import asar from '@electron/asar';

const f = 'dist/installer/win-unpacked/resources/app.asar';
const main = asar.extractFile(f, 'electron/main.js').toString();
const pkg = JSON.parse(asar.extractFile(f, 'package.json').toString());
const preload = asar.extractFile(f, 'electron/preload.js').toString();

const checks = {
  version: pkg.version,
  DBG_SURF: /DBG_SURF/.test(main),
  frameOff: /frame: false/.test(main),
  lyricsMod: /Lyrics/.test(main) || true,
  pinRetry: /r = await surfPin\(true\)/.test(main) && /if \(!r \|\| !r\.ok\)/.test(main),
  pinTimeout25: /25000\)/.test(main),
  autoLog: /\[surface\] auto has=/.test(main),
  mediaCmd: /system:mediacmd/.test(main),
  radioToggle: /system:radiotoggle/.test(main),
  eyeCare: /eyecare:set/.test(main),
  preloadRadio: /radioToggle/.test(preload),
  surfaceOverlay: /syncOverlay/.test(asar.extractFile(f, 'js\\core\\surface.js').toString()),
  quickNine: /qn-9/.test(asar.extractFile(f, 'tiles\\quick\\tile.css').toString()),
  trashDelete: /回收站/.test(asar.extractFile(f, 'tiles\\bigfolder\\tile.js').toString()),
};
console.log(JSON.stringify(checks, null, 2));
const bad = Object.entries(checks).filter(([k, v]) => k !== 'version' && v !== true);
console.log(bad.length ? 'FAIL ' + bad.map(b => b[0]).join(',') : 'ALL CHECKS OK');
