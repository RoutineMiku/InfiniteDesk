/* ============================================================
   filetiles.js — 垃圾箱 / 解压缩 / 文件夹磁贴的真实文件逻辑
   ============================================================ */
(function (global) {
  'use strict';

  const { fmtSize, fmtLeft, kindOf, toast } = UI;
  const MAX_FILE = 300 * 1024 * 1024;

  const uid = () => Math.random().toString(36).slice(2, 10);

  function refresh(id) {
    if (global.Tiles && Tiles.refreshTile) Tiles.refreshTile(id);
  }

  function readFiles(fileList) {
    const files = [...fileList].filter(f => f && f.name);
    if (!files.length) return [];
    return files;
  }

  function bindDrop(el, handler) {
    let depth = 0;
    el.addEventListener('dragenter', e => {
      if (![...e.dataTransfer.types].includes('Files')) return;
      e.preventDefault();
      depth++;
      el.classList.add('drop-hot');
    });
    el.addEventListener('dragover', e => {
      if (![...e.dataTransfer.types].includes('Files')) return;
      e.preventDefault();
      e.dataTransfer.dropEffect = 'copy';
    });
    el.addEventListener('dragleave', () => {
      depth = Math.max(0, depth - 1);
      if (!depth) el.classList.remove('drop-hot');
    });
    el.addEventListener('drop', async e => {
      if (!e.dataTransfer.files || !e.dataTransfer.files.length) return;
      e.preventDefault();
      e.stopPropagation();
      depth = 0;
      el.classList.remove('drop-hot');
      handler([...e.dataTransfer.files]);
    });
  }

  /* ============================================================
     强制关闭占用进程
     桌面版通过预加载桥 InfiniteDeskBridge 调用系统接口；
     浏览器内为演示流程，不触碰任何真实进程。
     ============================================================ */
  const DEMO_PROCS = [
    { name: 'explorer.exe', pid: 4128, note: '资源管理器预览句柄' },
    { name: 'SearchIndexer.exe', pid: 1892, note: '索引服务正在读取' },
    { name: 'ThumbsHost.exe', pid: 7736, note: '缩略图缓存' }
  ];

  const ForceClose = {
    bridge() { return global.InfiniteDeskBridge || null; },

    /** 扫描占用：桌面端读真实句柄，浏览器内按扩展名模拟 */
    scan(items) {
      const b = this.bridge();
      /* 必须给绝对路径：Restart Manager 只能按完整路径定位占用进程。
         以前传的是裸文件名，解析不到绝对路径，扫出来永远是空。 */
      if (b && typeof b.scanHandles === 'function') {
        return b.scanHandles(items.map(i => i.path || i.name).filter(Boolean));
      }
      let n = 0;
      items.forEach((it, i) => {
        const risky = /\.(exe|dll|log|tmp|db|pst|mdf)$/i.test(it.name) || i === 0;
        if (risky && !it.locked) {
          const p = DEMO_PROCS[i % DEMO_PROCS.length];
          it.locked = true;
          it.proc = p.name;
          n++;
        }
      });
      return n;
    },

    /** 结束占用，返回是否继续 */
    async ensure(items) {
      const locked = items.filter(i => i.locked);
      if (!locked.length || Store.state.settings.forceClose === false) return true;

      const b = this.bridge();
      const procs = b && typeof b.listHandles === 'function'
        ? await b.listHandles(locked.map(i => i.path || i.name).filter(Boolean))
        : DEMO_PROCS.slice(0, Math.min(3, locked.length)).map((p, i) => ({ ...p, files: locked.filter((_, k) => k % 3 === i).length || 1 }));

      return new Promise(resolve => {
        const ov = document.createElement('div');
        ov.className = 'lock-ov';
        ov.innerHTML = `
          <div class="lock-card">
            <div class="lock-head">
              <span class="lock-ic"><svg class="ic"><use href="#i-bolt"/></svg></span>
              <div>
                <b>${locked.length} 个文件正被占用</b>
                <small>结束下列进程后即可删除，未保存的修改可能丢失</small>
              </div>
            </div>
            <div class="lock-list">
              ${procs.map(p => `
                <div class="lock-row">
                  <span class="lock-pi">${p.name.slice(0, 2).toUpperCase()}</span>
                  <div class="lock-meta"><b>${p.name}</b><small>PID ${p.pid} · ${p.note || '占用 ' + (p.files || 1) + ' 个文件'}</small></div>
                  <em data-st>等待</em>
                </div>`).join('')}
            </div>
            <div class="lock-note">浏览器演示环境不会结束真实进程；桌面版通过系统接口释放句柄后再删除。</div>
            <div class="lock-foot">
              <button class="ghost-btn" data-lock="cancel">取消</button>
              <button class="ghost-btn danger" data-lock="kill">结束进程并继续</button>
            </div>
          </div>`;
        document.body.appendChild(ov);
        requestAnimationFrame(() => ov.classList.add('open'));

        const done = ok => {
          ov.classList.remove('open');
          setTimeout(() => ov.remove(), 220);
          resolve(ok);
        };

        ov.addEventListener('click', async e => {
          const b2 = e.target.closest('[data-lock]');
          if (!b2) { if (e.target === ov) done(false); return; }
          if (b2.dataset.lock === 'cancel') return done(false);

          b2.disabled = true;
          const rows = [...ov.querySelectorAll('.lock-row')];
          if (this.bridge() && typeof this.bridge().killHandles === 'function') {
            await this.bridge().killHandles(procs.map(p => p.pid));
          }
          for (const row of rows) {
            const st = row.querySelector('[data-st]');
            st.textContent = '结束中';
            await new Promise(r => setTimeout(r, 180));
            st.textContent = '已结束';
            row.classList.add('done');
          }
          await new Promise(r => setTimeout(r, 260));
          locked.forEach(i => { i.locked = false; i.proc = null; });
          done(true);
        });
      });
    }
  };


  /* ============================================================
     垃圾箱
     ============================================================ */
  const Trash = {
    get items() { return Store.state.trash; },

    async add(files) {
      const days = Store.state.settings.retention;
      const now = Date.now();
      let ok = 0, skip = 0;

      for (const f of files) {
        if (f.size > MAX_FILE) { skip++; continue; }
        const id = 't_' + uid();
        const blob = f.slice(0, f.size, f.type);
        const persisted = await Store.putBlob(id, blob);
        if (!persisted && !this._warned) {
          this._warned = true;
          toast('当前以本地文件方式运行，文件仅保存在本次会话', 'warn');
        }
        this.items.unshift({
          id,
          name: f.name,
          size: f.size,
          type: f.type || '',
          kind: kindOf(f.name),
          deletedAt: now,
          expireAt: days ? now + days * 864e5 : null
        });
        ok++;
      }
      Store.save();
      refresh('trash');
      if (skip) toast(`已移入 ${ok} 个文件，${skip} 个超过 300MB 已跳过`, 'warn');
      else toast(`已移入垃圾箱 · ${ok} 个文件`);
    },

    setRetention(days) {
      Store.state.settings.retention = days;
      const now = Date.now();
      this.items.forEach(it => {
        it.expireAt = days ? it.deletedAt + days * 864e5 : null;
      });
      Store.save();
      refresh('trash');
      toast(days ? `自动清理周期：${days} 天` : '已改为手动清理');
    },

    async restore(id) {
      const it = this.items.find(i => i.id === id);
      if (!it) return;
      const blob = await Store.getBlob(id);
      if (!blob) { toast('文件内容已失效', 'warn'); return; }
      const r = await UI.saveBlob(blob, it.name);
      if (r === 'cancel') return;
      await this.remove(id, true);
      toast(`已还原 · ${it.name}`);
    },

    async remove(id, silent) {
      const i = this.items.findIndex(x => x.id === id);
      if (i < 0) return;
      const it = this.items[i];

      if (!(await ForceClose.ensure([it]))) { toast('已取消，文件仍在垃圾箱'); return; }

      const row = document.querySelector(`.trash-item[data-tid="${id}"]`);
      if (row && global.FX) await FX.shatter(row);

      const [gone] = this.items.splice(i, 1);
      await Store.delBlob(id);
      Store.save();
      refresh('trash');
      if (!silent) toast(`已彻底删除 · ${gone.name}`);
    },

    async clear() {
      const list = this.items.slice();
      if (!list.length) return;

      if (!(await ForceClose.ensure(list))) { toast('已取消清空'); return; }

      const ids = list.map(i => i.id);
      const bytes = list.reduce((s, i) => s + (i.size || 0), 0);
      const n = ids.length;

      if (global.FX) {
        const rows = [...document.querySelectorAll('.trash-item')].slice(0, 8);
        await Promise.all(rows.map((r, k) => new Promise(res => setTimeout(async () => {
          await FX.shatter(r);
          res();
        }, k * 45))));
      }

      this.items.length = 0;
      await Store.clearBlobs(ids);
      Store.save();
      refresh('trash');
      toast(`垃圾箱已清空 · ${n} 个文件 · 释放 ${fmtSize(bytes)}`);
    },

    listHTML() {
      const items = this.items;
      if (!items.length) {
        return `<div class="empty-state">
          <svg class="ic"><use href="#i-trash"/></svg>
          <b>垃圾箱是空的</b>
          <span>把文件拖到这里即可删除<br>到期后自动清理</span>
        </div>`;
      }
      return items.slice(0, 30).map(it => `
        <div class="trash-item" data-tid="${it.id}">
          <span class="ti-ic ${it.kind || kindOf(it.name)}"><svg class="ic"><use href="${
            { zip: '#i-archive', img: '#i-image', video: '#i-video', audio: '#i-music', file: '#i-file' }[it.kind || 'file']
          }"/></svg></span>
          <div class="ti-meta">
            <b title="${it.name}">${it.name}</b>
            <small>${fmtSize(it.size)} · ${it.expireAt ? fmtLeft(it.expireAt - Date.now()) : '手动清理'}${
              it.locked ? ` · <span class="ti-lock"><svg class="ic"><use href="#i-bolt"/></svg>${it.proc || '占用中'}</span>` : ''
            }</small>
          </div>
          <button class="ti-btn" data-restore="${it.id}" title="还原"><svg class="ic"><use href="#i-restore"/></svg></button>
        </div>`).join('');
    }
  };

  /* ============================================================
     解压缩
     ------------------------------------------------------------
     格式清单只有一份：磁贴上的切换、设置里的默认格式、真正打包时
     用的，都是它。能不能用取决于本机真的有什么引擎 ——
     ZIP 走 .NET（永远有），7Z / TAR.GZ 需要本机装了 7-Zip。
     以前这三处各写各的：磁贴写 zip/7z/rar、设置写 zip/7z/gztar、
     实际只产出 zip，点哪个都跟实际行为对不上。
     ============================================================ */
  const ARCHIVE_FORMATS = [
    { v: 'zip', n: 'ZIP' },
    { v: '7z', n: '7Z' },
    { v: 'gztar', n: 'TAR.GZ' }
  ];
  const ARCHIVE_LABEL = ARCHIVE_FORMATS.reduce((m, f) => (m[f.v] = f.n, m), {});
  const ARCHIVE_EXT = { zip: '.zip', '7z': '.7z', gztar: '.tar.gz' };
  const ARCHIVE_FILE_RE = /\.(zip|7z|rar|tar|tgz|gz)$/i;

  const dirOfPath = p => String(p || '').replace(/[\\/][^\\/]*$/, '');
  const baseNameOf = p => String(p || '').split(/[\\/]/).pop() || '';
  const stripExt = n => String(n || '').replace(/\.[^.]+$/, '');

  const Archive = {
    busy: false,
    ops: [],
    _fmt: null,
    _engines: null,

    /** 引擎是否已经探测过（界面据此决定要不要重画） */
    probed() { return !!this._engines; },

    /** 探测本机压缩引擎（探测一次就缓存）。
        在途的 promise 也要缓存：磁贴重绘会重新 bind，
        两次探测各带一个 then → 两次重画 → 再 bind → 无限循环。 */
    probe() {
      if (this._engines) return Promise.resolve(this._engines);
      if (this._probeP) return this._probeP;
      const fallback = { ok: true, formats: ['zip'] };
      const B = global.InfiniteDeskBridge;
      if (!B || !B.archive || typeof B.archive.probe !== 'function') {
        this._engines = fallback;
        return Promise.resolve(fallback);
      }
      this._probeP = B.archive.probe()
        .then(r => (r && r.ok && Array.isArray(r.formats) && r.formats.length) ? r : fallback)
        .catch(() => fallback)
        .then(r => { this._engines = r; this._probeP = null; return r; });
      return this._probeP;
    },

    /** 本机现在真的能产出的格式（界面统一用它画选项） */
    formats() {
      const e = this._engines;
      const have = e && Array.isArray(e.formats) ? e.formats : ['zip'];
      return ARCHIVE_FORMATS.filter(f => have.includes(f.v)).map(f => f.v);
    },

    /** 引擎说明：告诉用户为什么只有 ZIP */
    engineText() {
      const e = this._engines;
      if (!e) return '';
      if (e.sevenzip) return '7-Zip 引擎 · ' + this.formats().join(' / ');
      if (e.winrar) return 'WinRAR 引擎 · ' + this.formats().join(' / ');
      return '本机没装 7-Zip / WinRAR · 只能打包 ZIP';
    },

    /** 当前生效格式：本次选择优先，其次跟随设置里的默认值 */
    format() {
      const f = this._fmt || Store.state.settings.archiveFormat || 'zip';
      const avail = this.formats();
      return avail.includes(f) ? f : (avail[0] || 'zip');
    },

    /** 磁贴上的格式切换只影响本次，不写回默认设置 */
    setFormat(fmt) {
      const avail = this.formats();
      if (!avail.includes(fmt)) {
        toast('本机没有对应引擎，这次仍然打包成 ZIP', 'warn');
        fmt = 'zip';
      }
      this._fmt = fmt;
      refresh('archive');
      toast(fmt === 'zip' ? '本次将打包为 ZIP' : `本次将打包为 ${ARCHIVE_LABEL[fmt]}`);
    },

    syncDefault() {
      const avail = this.formats();
      const cur = Store.state.settings.archiveFormat || 'zip';
      this._fmt = avail.includes(cur) ? cur : (avail[0] || 'zip');
      refresh('archive');
    },

    async handle(files) {
      if (this.busy) { toast('正在处理上一个任务…', 'warn'); return; }
      await this.probe();
      const one = files.length === 1 ? files[0] : null;
      if (one && ARCHIVE_FILE_RE.test(one.name)) return this.extract(one);
      return this.compress(files);
    },

    /** 桌面版 + 引擎支持 → 直接在磁盘上打包出真实产物 */
    async compressNative(files, fmt) {
      const B = global.InfiniteDeskBridge;
      const paths = files.map(realPathOf).filter(Boolean);
      if (!B || !B.archive || !B.archive.compress) return false;
      if (paths.length !== files.length) return false;

      const stamp = new Date();
      const pad = n => String(n).padStart(2, '0');
      const base = files.length === 1
        ? stripExt(files[0].name)
        : `归档_${stamp.getFullYear()}${pad(stamp.getMonth() + 1)}${pad(stamp.getDate())}_${pad(stamp.getHours())}${pad(stamp.getMinutes())}`;
      const out = dirOfPath(paths[0]) + '\\' + base + (ARCHIVE_EXT[fmt] || '.zip');

      this.setStatus(`正在打包 ${ARCHIVE_LABEL[fmt]}…`, 0.2);
      const r = await B.archive.compress({ archive: out, sources: paths, format: fmt });
      this.setStatus('', -1);
      if (!r || !r.ok) {
        this.push({ name: base, meta: '打包失败：' + ((r && r.error) || '未知错误'), ok: false });
        refresh('archive');
        toast('打包失败 · ' + ((r && r.error) || ''), 'warn');
        return true;
      }
      this.push({
        name: baseNameOf(r.archive || out),
        meta: `${files.length} 个文件 · ${fmtSize(r.size || 0)} → ${r.archive || out}`,
        ok: true, path: r.archive || out
      });
      refresh('archive');
      toast('已打包 · ' + (r.archive || out));
      return true;
    },

    async compress(files) {
      this.busy = true;
      const fmt = this.format();
      /* 非 ZIP 且本机有对应引擎 → 走系统引擎，产出真实文件 */
      if (fmt !== 'zip') {
        const done = await this.compressNative(files, fmt);
        if (done) { this.busy = false; return; }
      }
      this.setStatus(`正在压缩 ${files.length} 个文件…`, 0);
      try {
        const entries = [];
        let total = 0;
        for (const f of files) {
          if (f.size > MAX_FILE) { toast(`${f.name} 超过 300MB，已跳过`, 'warn'); continue; }
          entries.push({ name: f.name, data: new Uint8Array(await f.arrayBuffer()), lastModified: f.lastModified });
          total += f.size;
        }
        if (!entries.length) throw new Error('没有可压缩的文件');

        const blob = await Zip.create(entries, p => this.setStatus(`正在压缩… ${Math.round(p * 100)}%`, p));
        const stamp = new Date();
        const base = entries.length === 1
          ? stripExt(entries[0].name)
          : `归档_${stamp.getFullYear()}${String(stamp.getMonth() + 1).padStart(2, '0')}${String(stamp.getDate()).padStart(2, '0')}_${String(stamp.getHours()).padStart(2, '0')}${String(stamp.getMinutes()).padStart(2, '0')}`;
        const name = `${base}.zip`;

        this.push({ name, meta: `${entries.length} 个文件 · ${fmtSize(total)} → ${fmtSize(blob.size)}`, ok: true, blob });
        this.setStatus('', -1);
        this.busy = false;

        const r = await UI.saveBlob(blob, name);
        if (r === 'saved') toast(`已保存 · ${name}`);
        else if (r === 'download') toast(`已下载 · ${name}`);
        else if (r === 'blocked') toast('压缩包已生成，点任务右侧「保存」选择位置', 'warn');
        refresh('archive');
        if (global.FX) FX.pulse(document.querySelector('.tile[data-id="archive"]'));
      } catch (err) {
        this.busy = false;
        this.setStatus('', -1);
        this.push({ name: files[0].name, meta: '压缩失败：' + err.message, ok: false });
        toast('压缩失败：' + err.message, 'warn');
        refresh('archive');
      }
    },

    /** 桌面版 + 有真实路径 + 非 ZIP → 走系统引擎直接解到磁盘 */
    async extractNative(file) {
      const B = global.InfiniteDeskBridge;
      const p = realPathOf(file);
      if (!B || !B.archive || !B.archive.extract) return false;
      if (!p) return false;
      this.setStatus('正在解压…', 0.2);
      const r = await B.archive.extract({ archive: p, dest: dirOfPath(p) });
      this.setStatus('', -1);
      if (!r || !r.ok) {
        this.push({ name: file.name, meta: '解压失败：' + ((r && r.error) || '未知错误'), ok: false });
        refresh('archive');
        toast('解压失败 · ' + ((r && r.error) || ''), 'warn');
        return true;
      }
      this.push({ name: file.name, meta: `解压 ${r.count} 个文件 → ${r.dest}`, ok: true, path: r.dest });
      refresh('archive');
      toast(`已解压 ${r.count} 个文件 → ${r.dest}`);
      return true;
    },

    async extract(file) {
      const isZip = /\.zip$/i.test(file.name);
      if (!isZip) {
        this.busy = true;
        const done = await this.extractNative(file);
        this.busy = false;
        if (done) return;
        toast('这个格式需要桌面版压缩引擎（当前环境解压不了）', 'warn');
        return;
      }
      this.busy = true;
      this.setStatus('正在读取压缩包…', 0.1);
      try {
        const buf = await file.arrayBuffer();
        const entries = await Zip.extract(buf, p => this.setStatus(`正在解压… ${Math.round(p * 100)}%`, p));
        const total = entries.reduce((s, e) => s + e.size, 0);
        this.setStatus('', -1);
        this.busy = false;
        this.push({
          name: file.name,
          meta: `解压 ${entries.length} 个文件 · ${fmtSize(total)}`,
          ok: true,
          files: entries
        });
        refresh('archive');
        const r = await UI.saveMany(entries);
        if (r === 'folder') toast(`已解压到所选文件夹 · ${entries.length} 个文件`);
        else if (r === 'download') toast(`已开始下载 ${entries.length} 个文件`);
        else if (r === 'blocked') toast('解压完成，点任务右侧「保存到…」选择文件夹', 'warn');
        else toast('已取消保存，内容仍保留在任务列表');
        if (global.FX) {
          const tile = document.querySelector('.tile[data-id="archive"]');
          if (tile) FX.release(tile.getBoundingClientRect(), entries.length);
        }
      } catch (err) {
        this.busy = false;
        this.setStatus('', -1);
        this.push({ name: file.name, meta: '解压失败：' + err.message, ok: false });
        toast('解压失败：' + err.message, 'warn');
        refresh('archive');
      }
    },

    push(op) {
      op.at = Date.now();
      this.ops.unshift(op);
      this.ops = this.ops.slice(0, 4);
      refresh('archive');
    },

    setStatus(text, progress) {
      const el = document.querySelector('.tile[data-id="archive"] [data-dz-status]');
      if (!el) return;
      if (!text) { el.hidden = true; el.innerHTML = ''; return; }
      el.hidden = false;
      el.innerHTML = `<span>${text}</span><i style="width:${Math.max(4, Math.round((progress < 0 ? 0 : progress) * 100))}%"></i>`;
    }
  };

  /* ============================================================
     文件夹磁贴
     ============================================================ */
  /* 拖进来的 .lnk 快捷方式：以前只是把字节存下来 → 没图标、点不开。
     现在解析出真实目标与图标，归到「应用」列表里，点一下真能启动。 */
  function realPathOf(f) {
    const B = global.InfiniteDeskBridge;
    if (B && typeof B.getPathForFile === 'function') {
      try { return B.getPathForFile(f) || ''; } catch (e) { return ''; }
    }
    return '';
  }
  async function resolveShortcut(p) {
    const B = global.InfiniteDeskBridge;
    if (!p || !B || !B.system || typeof B.system.resolve !== 'function') return null;
    try { return await B.system.resolve(p); } catch (e) { return null; }
  }
  const isShortcut = name => /\.(lnk|url)$/i.test(name);

  const Folder = {
    items(id = 'folder') { return Store.state.folders[id] || []; },

    /** 这个磁贴里的「应用」条目（拖进来的快捷方式 / 手动添加的程序） */
    apps(id = 'folder') {
      const t = Store.state.tiles.find(x => x.id === id);
      return (t && t.apps) || [];
    },

    async add(id, files) {
      const list = Store.state.folders[id] || (Store.state.folders[id] = []);
      const t = Store.state.tiles.find(x => x.id === id);
      let n = 0, apps = 0;
      for (const f of files) {
        /* 快捷方式 → 变成应用条目（带真实图标、点得开） */
        if (isShortcut(f.name)) {
          const p = realPathOf(f);
          const r = p ? await resolveShortcut(p) : null;
          if (r && r.ok) {
            if (!t) continue;
            t.apps = t.apps || [];
            if (t.apps.some(a => a.target === p)) continue;
            t.apps.unshift({
              name: r.name || f.name.replace(/\.(lnk|url)$/i, ''),
              target: p, real: r.target || '', icon: r.icon || ''
            });
            apps++;
            n++;
            continue;
          }
          /* 解析不了就当普通文件存，至少名字看得见 */
        }
        if (f.size > MAX_FILE) continue;
        const fid = 'f_' + uid();
        await Store.putBlob(fid, f.slice(0, f.size, f.type));
        const rp = realPathOf(f);
        list.unshift({
          id: fid, name: f.name, size: f.size, type: f.type || '',
          kind: kindOf(f.name), addedAt: Date.now(),
          path: rp || ''      /* 桌面版记下真实路径，才能用系统默认程序打开 */
        });
        n++;
      }
      Store.save();
      refresh(id);
      const nm = (t && t.name) || '项目资料';
      toast(apps
        ? `已加入 ${apps} 个应用 · ${nm}`
        : `已放入 ${n} 个文件 · ${nm}`);
    },

    /** 手动添加一个应用（从本机已装列表里挑） */
    async addApp(id, app) {
      const t = Store.state.tiles.find(x => x.id === id);
      if (!t || !app) return false;
      t.apps = t.apps || [];
      if (t.apps.some(a => a.target === app.target)) return false;
      /* 解析出真实目标与图标：解析接口返回的是 {target: 真实路径, icon}，
         以前写成 r.real 永远取不到 → launch 只能退回原 target，
         UWP 带参数 / 快捷方式嵌套时就启动失败。这里两个字段都补上。 */
      let icon = '';
      let real = '';
      const r = await resolveShortcut(app.target);
      if (r && r.ok) { icon = r.icon || ''; real = r.target || ''; }
      t.apps.unshift({ name: app.name, target: app.target, real, icon });
      Store.save();
      refresh(id);
      return true;
    },

    removeApp(id, idx) {
      const t = Store.state.tiles.find(x => x.id === id);
      if (!t || !t.apps || !t.apps[idx]) return;
      t.apps.splice(idx, 1);
      Store.save();
      refresh(id);
    },

    /* ---------- v1.0.7：展板条目的重命名 / 删除 / 移动 ---------- */

    /** 重命名展板里的一个文件条目（只改磁贴里显示的名字，不动磁盘文件） */
    renameFile(id, fileId, name) {
      const list = Store.state.folders[id] || [];
      const it = list.find(x => x.id === fileId);
      if (!it) return false;
      const v = String(name || '').trim();
      if (!v) return false;
      it.name = v;
      Store.save();
      refresh(id);
      return true;
    },

    /** 从展板里移除一个文件条目（只从磁贴里拿掉，不删磁盘上的文件） */
    removeFile(id, fileId) {
      const list = Store.state.folders[id] || [];
      const i = list.findIndex(x => x.id === fileId);
      if (i < 0) return false;
      const [it] = list.splice(i, 1);
      Store.save();
      refresh(id);
      return it;
    },

    /** 真删：把磁盘上的文件移到回收站，再从展板拿掉条目（可还原） */
    async deleteFile(id, fileId) {
      const list = Store.state.folders[id] || [];
      const it = list.find(x => x.id === fileId);
      if (!it) return false;
      const B = global.InfiniteDeskBridge;
      if (!it.path) return false;
      if (!B || !B.fs || typeof B.fs.trash !== 'function') return false;
      const r = await B.fs.trash(it.path);
      if (!r || !r.ok) return false;
      this.removeFile(id, fileId);
      return true;
    },

    /** 展板内移动（dir: -1 上移 / +1 下移） */
    moveFile(id, fileId, dir) {
      const list = Store.state.folders[id] || [];
      const i = list.findIndex(x => x.id === fileId);
      if (i < 0) return false;
      const j = i + dir;
      if (j < 0 || j >= list.length) return false;
      const [it] = list.splice(i, 1);
      list.splice(j, 0, it);
      /* 用户自己排过序，就别再按时间倒序排回去 */
      const t = Store.state.tiles.find(x => x.id === id);
      if (t) t.sort = 'manual';
      Store.save();
      refresh(id);
      return true;
    },

    /** 展板内移动应用条目 */
    moveApp(id, idx, dir) {
      const t = Store.state.tiles.find(x => x.id === id);
      if (!t || !t.apps) return false;
      const j = idx + dir;
      if (idx < 0 || j < 0 || j >= t.apps.length) return false;
      const [a] = t.apps.splice(idx, 1);
      t.apps.splice(j, 0, a);
      t.sort = 'manual';
      Store.save();
      refresh(id);
      return true;
    },

    /** 在资源管理器里定位这个条目 */
    async reveal(item) {
      const B = global.InfiniteDeskBridge;
      const p = item && (item.path || item.target || item.real);
      if (!p || !B || typeof B.revealPath !== 'function') return false;
      const r = await B.revealPath(p);
      return !!(r && r.ok);
    },

    /** 启动一个应用条目 */
    async launch(app) {
      if (!app) return false;
      const B = global.InfiniteDeskBridge;
      const target = app.real || app.target;
      if (!target) return false;
      /* UWP 的 shell:AppsFolder 由系统脚本启动；普通 exe/lnk 走系统默认打开 */
      if (B && B.system && typeof B.system.launchApp === 'function') {
        const r = await B.system.launchApp(target);
        if (r && r.ok) return true;
      }
      if (B && typeof B.openPath === 'function') {
        const r = await B.openPath(target);
        if (r && r.ok) return true;
      }
      return false;
    },

    /** 打开磁贴里的一个文件：桌面版用系统默认程序，浏览器里退回保存 */
    async openItem(item) {
      if (!item) return;
      const B = global.InfiniteDeskBridge;
      if (item.path && B && typeof B.openPath === 'function') {
        const r = await B.openPath(item.path);
        if (r && r.ok) return;
      }
      const blob = await Store.getBlob(item.id);
      if (!blob) {
        return toast(item.demo
          ? '这是演示数据，没有真实文件内容 —— 拖一个真文件进来试试'
          : '这个条目没有实际文件内容', 'warn');
      }
      UI.saveBlob(blob, item.name);
    },

    /** 本机已装应用选择器（替代原生 prompt —— Electron 不支持 prompt） */
    async pickApp() {
      const B = global.InfiniteDeskBridge;
      if (!B || !B.system || typeof B.system.appList !== 'function') {
        toast('选择应用需要桌面版', 'warn');
        return null;
      }
      toast('正在读取本机应用列表…');
      const r = await B.system.appList();
      if (!r || !r.ok || !(r.apps || []).length) { toast('没有读到本机应用', 'warn'); return null; }
      const apps = r.apps;
      return new Promise(resolve => {
        let picked = null;
        const ov = document.createElement('div');
        ov.className = 'apppick-ov';
        ov.innerHTML = `
          <div class="apppick">
            <div class="apppick-head">
              <svg class="ic"><use href="#i-apps"/></svg>
              <b>选择要加入的应用</b>
              <input class="apppick-search" placeholder="输入名称筛选…" spellcheck="false" />
              <button class="icon-btn" data-ap="close"><svg class="ic"><use href="#i-close"/></svg></button>
            </div>
            <div class="apppick-list" data-ap-list></div>
          </div>`;
        document.body.appendChild(ov);
        requestAnimationFrame(() => ov.classList.add('open'));
        const list = ov.querySelector('[data-ap-list]');
        const inp = ov.querySelector('.apppick-search');
        const paint = () => {
          const q = (inp.value || '').trim().toLowerCase();
          const hit = (q ? apps.filter(a => String(a.name).toLowerCase().includes(q)) : apps).slice(0, 300);
          list.innerHTML = hit.length
            ? hit.map(a => `<button class="apppick-row" data-ap-i="${apps.indexOf(a)}">
                <span class="apppick-ic"><svg class="ic"><use href="#i-apps"/></svg></span>
                <span class="apppick-n">${a.name}</span>
                <span class="apppick-p">${a.uwp ? '商店应用' : '桌面程序'}</span>
              </button>`).join('')
            : '<div class="apppick-empty">没有匹配的应用</div>';
        };
        paint();
        const close = ok => {
          ov.classList.remove('open');
          setTimeout(() => ov.remove(), 200);
          resolve(ok ? picked : null);
        };
        inp.addEventListener('input', paint);
        ov.addEventListener('click', e => {
          const row = e.target.closest('[data-ap-i]');
          if (row) { picked = apps[+row.dataset.apI]; close(true); return; }
          if (e.target.closest('[data-ap="close"]') || e.target === ov) close(false);
        });
        inp.addEventListener('keydown', e => {
          if (e.key === 'Escape') close(false);
          if (e.key === 'Enter') {
            const first = list.querySelector('[data-ap-i]');
            if (first) { picked = apps[+first.dataset.apI]; close(true); }
          }
        });
        setTimeout(() => inp.focus(), 60);
      });
    },

    async remove(id, fileId) {
      const list = Store.state.folders[id] || [];
      const i = list.findIndex(x => x.id === fileId);
      if (i < 0) return;
      const [it] = list.splice(i, 1);
      await Store.delBlob(fileId);
      Store.save();
      refresh(id);
      UI.closeWin();
      toast(`已移除 · ${it.name}`);
    }
  };

  global.Trash = Trash;
  global.Archive = Archive;
  global.Folder = Folder;
  global.ForceClose = ForceClose;
  global.ArchiveFormats = ARCHIVE_FORMATS;
  global.ArchiveLabel = ARCHIVE_LABEL;
  global.FileDrop = { bindDrop, readFiles, MAX_FILE, openItem: (it) => Folder.openItem(it) };
})(window);
