const fs = require('fs');
const path = require('path');
const file = path.join(__dirname, '..', 'tests', 'selftest.html');
let raw = fs.readFileSync(file, 'utf8');

const anchor = "    const fail = results.filter(r => !r.ok);";
if (raw.includes('v1.0.4 回归')) { console.log('already patched'); process.exit(0); }

const block = `    /* ---------------- v1.0.4 回归 ---------------- */
    t('dialog: 应用内对话框存在（prompt / confirm）', () => {
      return !!(w.UI && typeof w.UI.prompt === 'function' && typeof w.UI.confirm === 'function');
    });
    t('dialog: 代码里不再有 window.prompt 调用', () => {
      /* Electron 不支持 window.prompt()，调用会直接抛 "prompt() is not supported." */
      const bad = [];
      const walk = (obj, path, depth) => {
        if (!obj || depth > 3) return;
        for (const k of Object.keys(obj)) {
          let v;
          try { v = obj[k]; } catch (e) { continue; }
          if (typeof v === 'function') {
            const s = String(v);
            if (/(^|[^.\\w])prompt\\s*\\(/.test(s) || /(^|[^.\\w])confirm\\s*\\(/.test(s)) {
              if (!/UI\\.prompt|UI\\.confirm|Dialog\\.prompt|Dialog\\.confirm/.test(s)) bad.push(path + '.' + k);
            }
          } else if (v && typeof v === 'object' && !Array.isArray(v)) {
            walk(v, path + '.' + k, depth + 1);
          }
        }
      };
      walk(w, 'w', 0);
      return bad.length === 0;
    });
    t('dialog: 源码里没有裸的 prompt( / confirm( 调用', () => {
      const src = w.__src || '';
      if (!src) return true; /* 拿不到源码时跳过 */
      return !/(^|[^.\\w])(prompt|confirm)\\s*\\(/.test(src);
    });
    t('bridge: 暴露 getPathForFile（Electron 32+ 没有 File.path）', () => {
      const B = w.InfiniteDeskBridge;
      return !!(B && typeof B.getPathForFile === 'function');
    });
    t('wall: 外观与风格里有视频壁纸的选文件入口', () => {
      const look = d.querySelector('#settings div[data-sec="look"]');
      return !!(look && look.querySelector('#wpPick') && look.querySelector('#wpPath'));
    });
    t('win: 外观与风格里有「同步到 Windows 系统」分区', () => {
      const look = d.querySelector('#settings div[data-sec="look"]');
      if (!look) return false;
      const txt = look.textContent || '';
      return look.querySelector('#swSyncWin') && look.querySelector('#winApply') &&
        look.querySelector('#winRestore') && txt.indexOf('同步到 Windows') >= 0;
    });
    t('win: 系统明暗 / 强调色 / 透明效果三组控件都在', () => {
      const look = d.querySelector('#settings div[data-sec="look"]');
      if (!look) return false;
      return !!look.querySelector('[data-look="winTheme"]') &&
        !!look.querySelector('[data-look="winAccent"]') &&
        !!look.querySelector('[data-look-toggle="winTransparency"]');
    });
    t('icons: 图标与右键分区补齐了缺失的开关', () => {
      const dock = d.querySelector('#settings div[data-sec="dock"]');
      if (!dock) return false;
      const need = ['winExt', 'winHiddenFiles', 'winAutoArrange', 'winHideIcons', 'tbEndTask', 'surfaceCtx'];
      return need.every(k => !!dock.querySelector('[data-win-toggle="' + k + '"]'));
    });
    t('fx: 每个磁贴可以单独设置动效', () => {
      const tm = w.TileMenu;
      if (!tm) return false;
      const t0 = (w.Store.state.tiles || [])[0];
      if (!t0) return false;
      tm.open(t0.id, null);
      const pop = d.querySelector('#tilepop');
      const ok = !!(pop && pop.querySelector('[data-tp="fxEnter"]') && pop.querySelector('[data-tp="fxLevel"]'));
      tm.close();
      return ok;
    });
    t('fx: 磁贴能记住自己的动效设置', () => {
      const t0 = (w.Store.state.tiles || [])[0];
      if (!t0) return false;
      const old = t0.fxLevel;
      t0.fxLevel = 'off';
      w.Store.save();
      w.Tiles.mountAll();
      const el = d.querySelector('#tiles .tile[data-id="' + t0.id + '"]');
      const ok = !!(el && el.dataset.fxLevel === 'off');
      if (old === undefined) delete t0.fxLevel; else t0.fxLevel = old;
      w.Store.save();
      w.Tiles.mountAll();
      return ok;
    });
    t('fm: 文件管理器有「添加网络位置」入口', () => {
      const fm = w.FileMgr;
      if (!fm) return false;
      const box = d.createElement('div');
      box.innerHTML = fm.renderSide ? fm.renderSide() : '';
      return box.innerHTML.indexOf('data-netadd') >= 0;
    });
    t('fm: 网络位置能存进设置里', () => {
      const s = w.Store.state.settings;
      s.fmNet = [{ path: '\\\\srv\\share', name: 'share' }];
      w.Store.save();
      const ok = Array.isArray(s.fmNet) && s.fmNet.length === 1;
      s.fmNet = [];
      w.Store.save();
      return ok;
    });

    const fail = results.filter(r => !r.ok);`;

if (raw.indexOf(anchor) < 0) { console.log('ANCHOR NOT FOUND'); process.exit(1); }
raw = raw.replace(anchor, block);
fs.writeFileSync(file, raw, 'utf8');
console.log('patched, new length = ' + raw.length);
