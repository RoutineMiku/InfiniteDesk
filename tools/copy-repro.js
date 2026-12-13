/* tools/copy-repro.js — 复现 electron-builder 拷贝 Electron 运行时时的 ENOTDIR */
const fs = require('fs');
const path = require('path');
const fsp = require('fs/promises');
const ROOT = path.resolve(__dirname, '..');

const src = path.join(ROOT, 'vendor', 'electron');
const dest = path.join(ROOT, '.workbuddy', 'copy-test', 'win-unpacked');

(async () => {
  fs.rmSync(path.dirname(dest), { recursive: true, force: true });
  await fsp.mkdir(dest, { recursive: true });

  const realMkdir = fsp.mkdir;
  const fspMod = require('fs/promises');
  const orig = fspMod.mkdir;
  fspMod.mkdir = async (p, opts) => {
    try {
      return await orig(p, opts);
    } catch (e) {
      console.log('MKDIR FAILED: ' + p);
      console.log('  error: ' + e.code + ' ' + e.message);
      // 逐级检查哪个组件是文件
      let cur = dest;
      const rel = path.relative(dest, p);
      for (const part of rel.split(path.sep)) {
        cur = path.join(cur, part);
        try {
          const st = fs.lstatSync(cur);
          console.log('  ' + (st.isDirectory() ? 'DIR ' : 'FILE') + '  ' + cur);
        } catch (e2) { console.log('  MISS ' + cur); }
      }
      throw e;
    }
  };

  const { copyDir } = require('builder-util/out/fs');
  try {
    await copyDir(src, dest, { isUseHardLink: false });
    console.log('copyDir OK');
  } catch (e) {
    console.log('COPY FAILED: ' + e.code + ' ' + e.message);
  }
  fspMod.mkdir = orig;
})();
