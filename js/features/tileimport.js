/* ============================================================
   tileimport.js — 磁贴商店的导入 / 导出
   ------------------------------------------------------------
   支持两种文件：
     *.json           单文件清单
     *.zip / *.idf    压缩包，根目录（或唯一子目录）里有 tile.json
   清单只描述「标题、图标、颜色、若干入口」，不含任何脚本或 HTML，
   导入后由 tiles/custom/tile.js 统一渲染，因此可以安全分发。
   规范见 docs/TILE-IMPORT.md。
   ============================================================ */
(function (global) {
  'use strict';

  const { $, $$, toast } = UI;
  const en = () => I18N.lang() === 'en-US';

  /* 只允许 sprite 里真实存在的图标，避免出现空白方块 */
  const ALLOWED_ICONS = new Set([
    'link', 'folder', 'file', 'image', 'video', 'music', 'note', 'cal', 'clock',
    'search', 'gear', 'grid', 'sparkle', 'bolt', 'tool', 'trash', 'archive', 'cpu',
    'monitor', 'power', 'apps', 'wifi', 'moon', 'sun', 'pin', 'shield', 'key',
    'code', 'hash', 'ruler', 'layout', 'plus', 'check', 'info', 'import', 'export'
  ]);

  const ICON_ALIAS = { globe: 'link', star: 'sparkle', download: 'import', upload: 'export', settings: 'gear' };

  const esc = s => String(s == null ? '' : s)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;');

  const clampStr = (v, n) => String(v == null ? '' : v).replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, n);

  function normIcon(v) {
    let name = String(v || '').replace(/^#/, '').replace(/^i-/, '');
    if (ICON_ALIAS[name]) name = ICON_ALIAS[name];
    return ALLOWED_ICONS.has(name) ? '#i-' + name : '#i-link';
  }

  function normColor(v) {
    const s = String(v || '').trim();
    return /^#[0-9a-fA-F]{6}$/.test(s) ? s.toUpperCase() : '#6C5CE7';
  }

  function slug(v) {
    const s = String(v || '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 32);
    return s || 'tile-' + Math.random().toString(36).slice(2, 7);
  }

  function dataURL(bytes, mime) {
    let bin = '';
    const CH = 0x8000;
    for (let i = 0; i < bytes.length; i += CH) {
      bin += String.fromCharCode.apply(null, bytes.subarray(i, i + CH));
    }
    return `data:${mime};base64,${btoa(bin)}`;
  }

  /* ---------------- 清单校验 ---------------- */
  function sanitize(raw) {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw new Error('not-object');
    const name = clampStr(raw.name || raw.title, 40);
    if (!name) throw new Error('no-name');

    const warnings = [];
    const items = [];
    const src = Array.isArray(raw.items) ? raw.items : Array.isArray(raw.links) ? raw.links : [];
    src.slice(0, 12).forEach((it, i) => {
      if (!it || typeof it !== 'object') return;
      const label = clampStr(it.label || it.name, 24);
      if (!label) { warnings.push(`第 ${i + 1} 项缺少名称，已跳过`); return; }
      const icon = normIcon(it.icon);
      const url = typeof it.url === 'string' ? it.url.trim() : '';
      const path = clampStr(it.path, 260);
      const app = clampStr(it.app, 260);
      if (url && /^https?:\/\//i.test(url)) items.push({ label, icon, url });
      else if (path) items.push({ label, icon, path });
      else if (app) items.push({ label, icon, app });
      else warnings.push(`「${label}」没有可用的 url / path / app，已跳过`);
    });

    if (!items.length) throw new Error('no-items');

    let w = Math.max(1, Math.min(4, parseInt(raw.w, 10) || 2));
    let h = Math.max(1, Math.min(4, parseInt(raw.h, 10) || 2));
    if (w === 1 && h > 1) h = 1;

    let iconImage = '';
    if (typeof raw.iconImage === 'string' && /^data:image\/(png|jpe?g|webp);base64,/i.test(raw.iconImage) && raw.iconImage.length < 280000) {
      iconImage = raw.iconImage;
    } else if (raw.iconImage) {
      warnings.push('图标只接受 png / jpg / webp 的 data URL，已改用内置图标');
    }

    return {
      id: slug(raw.id || name),
      name,
      title: clampStr(raw.title || name, 40),
      desc: clampStr(raw.desc || raw.description, 80),
      author: clampStr(raw.author, 32) || (en() ? 'Imported' : '本地导入'),
      version: clampStr(raw.version, 16) || '1.0.0',
      icon: normIcon(raw.icon),
      iconImage,
      color: normColor(raw.color),
      w, h,
      items,
      warnings
    };
  }

  /* ---------------- 读文件 ---------------- */
  async function readJSON(file) {
    const text = await file.text();
    if (text.length > 400000) throw new Error('too-large');
    return sanitize(JSON.parse(text));
  }

  async function readZip(file) {
    if (!global.Zip || !Zip.supported) throw new Error('zip-unsupported');
    if (file.size > 8 * 1024 * 1024) throw new Error('too-large');
    const entries = await Zip.extract(await file.arrayBuffer());
    const find = n => entries.find(e => e.name.toLowerCase().endsWith(n));
    const entry = entries
      .filter(e => /(^|\/)(tile|manifest)\.json$/i.test(e.name))
      .sort((a, b) => a.name.length - b.name.length)[0];
    if (!entry) throw new Error('no-manifest');
    const text = new TextDecoder('utf-8').decode(entry.data);
    if (text.length > 400000) throw new Error('too-large');
    const raw = JSON.parse(text);

    const dir = entry.name.includes('/') ? entry.name.slice(0, entry.name.lastIndexOf('/') + 1) : '';
    const img = entries.find(e => e.name === dir + 'icon.png') ||
      entries.find(e => e.name === dir + 'icon.jpg') ||
      entries.find(e => e.name === dir + 'icon.webp');
    if (img && img.data.length <= 200 * 1024) {
      const mime = /\.png$/i.test(img.name) ? 'image/png' : /\.webp$/i.test(img.name) ? 'image/webp' : 'image/jpeg';
      raw.iconImage = dataURL(img.data, mime);
    }
    return sanitize(raw);
  }

  async function readFile(file) {
    if (!file) throw new Error('no-file');
    if (/\.zip$/i.test(file.name) || /\.idf$/i.test(file.name)) return readZip(file);
    if (/\.json$/i.test(file.name) || file.type === 'application/json') return readJSON(file);
    // 没有扩展名时按内容猜：ZIP 头 50 4B
    const head = new Uint8Array(await file.slice(0, 2).arrayBuffer());
    if (head[0] === 0x50 && head[1] === 0x4b) return readZip(file);
    return readJSON(file);
  }

  /* ---------------- 安装 / 移除 / 导出 ---------------- */
  function install(m) {
    const list = Store.state.customTiles || (Store.state.customTiles = []);
    const old = list.find(c => c.id === m.id);
    const rec = {
      id: m.id, name: m.name, title: m.title, desc: m.desc, author: m.author,
      version: m.version, icon: m.icon, iconImage: m.iconImage || '', color: m.color,
      w: m.w, h: m.h, items: m.items, addedAt: old ? old.addedAt : Date.now()
    };
    /* 重新导入同一个包时，保留用户的开关选择（停用状态 / 关掉的条目），
       否则用户辛苦关掉的入口又被打开。 */
    if (old) {
      rec.disabled = old.disabled === true;
      const prevOff = new Map((old.items || []).map(it => [it.label, it.off === true]));
      rec.items = (m.items || []).map(it => ({
        ...it,
        off: prevOff.has(it.label) ? prevOff.get(it.label) : (it.off === true)
      }));
      Object.assign(old, rec);
    } else {
      list.push(rec);
    }
    Store.save();

    const has = Store.state.tiles.some(t => t.type === 'custom' && t.def === m.id);
    if (!has) {
      Desktop.addTile('custom', { def: m.id, w: m.w, h: m.h, name: m.name, variant: 'default', desk: true });
    } else {
      /* 尺寸变了要同步实例，否则「定义 2×2、桌面上还是 1×1」 */
      Store.state.tiles.forEach(t => {
        if (t.type !== 'custom' || t.def !== m.id) return;
        t.w = m.w; t.h = m.h;
        if (global.Desktop) Desktop.normalize(t);
      });
      Tiles.mountAll();
    }
    if (global.Library) Library.render();
    if (global.Panels) Panels.renderMarket();
    toast(en() ? `Imported · ${m.name}` : `已导入磁贴 · ${m.name}`);
    return rec;
  }

  function removeDef(id) {
    const def = (Store.state.customTiles || []).find(c => c.id === id);
    Store.state.customTiles = (Store.state.customTiles || []).filter(c => c.id !== id);
    Store.state.tiles = Store.state.tiles.filter(t => !(t.type === 'custom' && t.def === id));
    Store.save();
    Tiles.mountAll();
    if (global.Library) Library.render();
    if (global.Panels) Panels.renderMarket();
    toast(en() ? 'Removed from library' : `已移除「${def ? def.name : id}」`);
  }

  function exportDef(id) {
    const d = (Store.state.customTiles || []).find(c => c.id === id);
    if (!d) return toast(en() ? 'Nothing to export' : '没有可导出的磁贴', 'warn');
    const raw = {
      id: d.id, name: d.name, title: d.title, desc: d.desc, author: d.author,
      version: d.version, icon: (d.icon || '#i-link').replace('#i-', ''),
      color: d.color, w: d.w, h: d.h, items: d.items
    };
    const blob = new Blob([JSON.stringify(raw, null, 2)], { type: 'application/json' });
    UI.download(blob, `${d.id}.tile.json`);
    toast(en() ? 'Exported as .tile.json' : '已导出为 .tile.json');
  }

  function template() {
    const sample = {
      id: 'my-links',
      name: '我的常用链接',
      title: '常用链接',
      desc: '四个随手可点的入口',
      author: 'RoutineMiku',
      version: '1.0.0',
      icon: 'link',
      color: '#6C5CE7',
      w: 2,
      h: 2,
      items: [
        { label: '项目主页', icon: 'folder', path: 'D:\\Projects' },
        { label: 'RoutineMiku', icon: 'globe', url: 'https://github.com/RoutineMiku' },
        { label: '记事本', icon: 'note', app: 'notepad.exe' },
        { label: '下载目录', icon: 'download', path: 'C:\\Users\\Public\\Downloads' }
      ]
    };
    UI.download(new Blob([JSON.stringify(sample, null, 2)], { type: 'application/json' }), 'tile-template.tile.json');
  }

  /* ---------------- 运行条目 ---------------- */
  function run(item) {
    if (!item) return;
    if (item.url) {
      if (global.InfiniteDeskBridge && InfiniteDeskBridge.openExternal) InfiniteDeskBridge.openExternal(item.url);
      else global.open(item.url, '_blank', 'noopener');
      return;
    }
    const target = item.path || item.app;
    if (!target) return;
    if (global.InfiniteDeskBridge && InfiniteDeskBridge.openPath) {
      InfiniteDeskBridge.openPath(target).then(r => {
        if (r && !r.ok) toast(en() ? 'Cannot open: ' + r.error : '打不开：' + r.error, 'warn');
      });
    } else {
      toast(en() ? 'Opening local paths needs the desktop app' : '打开本地路径需要桌面版', 'warn');
    }
  }

  /* ---------------- 弹窗 ---------------- */
  let pending = null;

  const TileImport = {
    open() {
      const ov = $('#tileimport');
      if (!ov) return;
      ov.classList.add('open');
      pending = null;
      $('#tipResult').hidden = true;
      $('#tipDrop').hidden = false;
      const btn = $('#tipInstall');
      if (btn) { btn.disabled = true; btn.textContent = en() ? 'Install' : '安装到磁贴库'; }
    },

    close() { $('#tileimport')?.classList.remove('open'); },

    async handle(file) {
      if (!file) return;
      const drop = $('#tipDrop');
      const result = $('#tipResult');
      try {
        const m = await readFile(file);
        pending = m;
        this.preview(m);
        drop.hidden = true;
        result.hidden = false;
        const btn = $('#tipInstall');
        btn.disabled = false;
        btn.textContent = (en() ? 'Install · ' : '安装 · ') + m.name;
      } catch (e) {
        const msg = {
          'no-manifest': en() ? 'No tile.json inside the zip' : '压缩包里没有 tile.json',
          'no-items': en() ? 'The package has no usable entries' : '清单里没有可用的入口',
          'no-name': en() ? 'Missing "name"' : '清单缺少 name 字段',
          'too-large': en() ? 'File is too large (max 8 MB)' : '文件太大（上限 8 MB）',
          'zip-unsupported': en() ? 'This build cannot unzip' : '当前环境不支持解压',
          'not-object': en() ? 'Manifest must be a JSON object' : '清单必须是 JSON 对象'
        }[e.message] || (en() ? 'Cannot read this package: ' : '无法读取这个磁贴包：') + e.message;
        toast(msg, 'warn');
      }
    },

    preview(m) {
      const box = $('#tipResult');
      const icon = m.iconImage
        ? `<img src="${esc(m.iconImage)}" alt="">`
        : `<svg class="ic"><use href="${esc(m.icon)}"/></svg>`;
      box.innerHTML = `
        <div class="tip-prev">
          <div class="tip-card" style="--c:${esc(m.color)}">
            <span class="tc-ic">${icon}</span>
            <b>${esc(m.title || m.name)}</b>
            <small>${esc(m.desc || '')}</small>
            <div class="tc-items">${m.items.slice(0, 4).map(i => `<i>${esc(i.label)}</i>`).join('')}</div>
          </div>
          <div class="tip-meta">
            <div class="tip-row"><span>名称</span><b>${esc(m.name)}</b></div>
            <div class="tip-row"><span>作者</span><b>${esc(m.author)}</b></div>
            <div class="tip-row"><span>版本</span><b>v${esc(m.version)}</b></div>
            <div class="tip-row"><span>尺寸</span><b>${m.w}×${m.h} · ${m.items.length} 个入口</b></div>
            <div class="tip-items">${m.items.map(i => `<span>${esc(i.label)}${i.url ? ' ↗' : ''}</span>`).join('')}</div>
            ${m.warnings.length ? `<div class="tip-warn">${m.warnings.map(esc).join('<br>')}</div>` : ''}
          </div>
        </div>
        <p class="tip-note">导入后可以像内置磁贴一样拖动、缩放、换样式；条目点击即用系统默认程序打开。清单里不能包含脚本或网页代码。</p>`;
    },

    installPending() {
      if (!pending) return;
      install(pending);
      pending = null;
      this.close();
      if ((Store.state.settings.mode || 'desktop') === 'inapp') Workspace.open();
    },

    pick() {
      const inp = document.createElement('input');
      inp.type = 'file';
      inp.accept = '.json,.zip,.idf,application/json,application/zip';
      inp.onchange = () => { this.handle(inp.files[0]); inp.value = ''; };
      inp.click();
    },

    bind() {
      const ov = $('#tileimport');
      if (!ov) return;
      ov.addEventListener('click', e => {
        if (e.target === ov || e.target.closest('[data-tip-close]')) return this.close();
        if (e.target.closest('#tipPick')) return this.pick();
        if (e.target.closest('#tipInstall')) return this.installPending();
        if (e.target.closest('#tipTemplate')) return template();
      });

      const drop = $('#tipDrop');
      ['dragenter', 'dragover'].forEach(t => drop.addEventListener(t, e => {
        e.preventDefault();
        drop.classList.add('hot');
      }));
      ['dragleave', 'drop'].forEach(t => drop.addEventListener(t, e => {
        e.preventDefault();
        drop.classList.remove('hot');
      }));
      drop.addEventListener('drop', e => {
        const f = e.dataTransfer.files[0];
        if (f) this.handle(f);
      });

      /* 直接拖到磁贴商店也能导入 */
      const market = $('#market');
      market?.addEventListener('dragover', e => {
        if (![...e.dataTransfer.types].includes('Files')) return;
        e.preventDefault();
        market.classList.add('drop-hot');
      });
      market?.addEventListener('dragleave', () => market.classList.remove('drop-hot'));
      market?.addEventListener('drop', e => {
        if (!e.dataTransfer.files.length) return;
        e.preventDefault();
        market.classList.remove('drop-hot');
        this.open();
        this.handle(e.dataTransfer.files[0]);
      });
    }
  };

  /* ---------------- 单个磁贴包的开关与选择 ----------------
     以前导入的包只能「导出 / 移除」，想停用某个包就得删掉，
     删了桌面上的磁贴也没了 —— 用户想要的是「留着但先不用」。 */
  function defOf(id) {
    return (Store.state.customTiles || []).find(c => c.id === id) || null;
  }

  function afterChange() {
    Store.save();
    Tiles.mountAll();
    if (global.Library) Library.render();
    if (global.Panels) Panels.renderMarket();
  }

  /** 停用 / 启用：磁贴实例留着，只是不再可用 */
  function setDisabled(id) {
    const d = defOf(id);
    if (!d) return;
    d.disabled = d.disabled !== true;
    afterChange();
    toast(d.disabled ? `已停用「${d.name}」` : `已启用「${d.name}」`);
  }

  /** 改尺寸：定义和桌面上的实例一起改（以前改了定义，实例还是旧尺寸） */
  function setSize(id, w, h) {
    const d = defOf(id);
    if (!d) return;
    d.w = w; d.h = h;
    Store.state.tiles.forEach(t => {
      if (t.type !== 'custom' || t.def !== id) return;
      t.w = w; t.h = h;
      if (global.Desktop) Desktop.normalize(t);
    });
    afterChange();
    toast(`「${d.name}」尺寸改为 ${w}×${h}`);
  }

  /** 要不要放到 Windows 桌面 */
  function setDesk(id) {
    const d = defOf(id);
    if (!d) return;
    const inst = Store.state.tiles.find(t => t.type === 'custom' && t.def === id);
    if (!inst) {
      Desktop.addTile('custom', { def: id, w: d.w, h: d.h, name: d.name, variant: 'default', desk: true });
      toast(`「${d.name}」已放到 Windows 桌面`);
      return;
    }
    inst.desk = inst.desk !== true;
    Store.save();
    Tiles.mountAll();
    if (global.Surface && Surface.syncAuto) Surface.syncAuto();
    toast(inst.desk ? `「${d.name}」已放到 Windows 桌面` : `「${d.name}」已从 Windows 桌面移除`);
  }

  /** 逐条启停入口：关掉的条目不会出现在磁贴上 */
  function toggleItem(id, idx, on) {
    const d = defOf(id);
    if (!d || !d.items || !d.items[idx]) return;
    d.items[idx].off = !on;
    afterChange();
  }

  global.TileImport = TileImport;
  global.CustomTiles = {
    install, removeDef, exportDef, template, run, sanitize, readFile,
    setDisabled, setSize, setDesk, toggleItem, defOf
  };
})(window);
