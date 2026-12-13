/* ============================================================
   archive.js — 压缩包管理（BandZip 风格）
   ------------------------------------------------------------
   桌面版：通过 native/archive.ps1 走 .NET / 7-Zip / WinRAR，
   直接解压到磁盘、从磁盘打包，zip/7z/rar/tar/gz 都支持。
   浏览器里退回纯前端 ZIP 引擎（解压结果以下载方式给出）。
   ============================================================ */
(function (global) {
  'use strict';

  const { $, $$, toast } = UI;
  const B = global.InfiniteDeskBridge;
  const BR = (B && B.archive) || null;
  const FSB = (B && B.fs) || null;

  const esc = s => String(s == null ? '' : s)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;');

  const SUPPORTED = /\.(zip|7z|rar|tar|tgz|gz)$/i;
  const FMT = p => {
    const ext = (String(p || '').split('.').pop() || '').toLowerCase();
    if (ext === 'zip') return 'zip';
    if (ext === '7z') return '7z';
    if (ext === 'rar') return 'rar';
    if (ext === 'tar') return 'tar';
    if (ext === 'tgz' || ext === 'gz') return 'gztar';
    return 'zip';
  };

  const dirOf = p => String(p || '').replace(/[\\/][^\\/]*$/, '');
  const baseOf = p => String(p || '').split(/[\\/]/).pop();

  const Archiver = {
    archive: '',
    entries: [],
    engines: null,
    busy: false,

    get real() { return !!BR; },

    async open(path) {
      $('#zipwin').classList.add('open');
      if (!this.engines && BR) {
        BR.probe().then(r => { this.engines = r && r.ok ? r : null; this.paintInfo(); });
      }
      if (path) this.setArchive(path);
      else this.paint();
    },

    close() { $('#zipwin').classList.remove('open'); },

    async probe() {
      if (!BR) return null;
      const r = await BR.probe();
      this.engines = r && r.ok ? r : null;
      return this.engines;
    },

    /* ---------- 打开压缩包 ---------- */
    async setArchive(p) {
      const path = String(p || '').trim();
      if (!path) return;
      if (!SUPPORTED.test(path)) return toast(I18N.t('先选一个压缩包（zip / 7z / rar / tar / gz）'), 'warn');
      this.archive = path;
      this.entries = [];
      this.busy = true;
      this.paint();

      if (this.real) {
        const r = await BR.list(path);
        this.busy = false;
        if (!r.ok) {
          toast(I18N.t('读不了这个压缩包') + ' · ' + (r.error || ''), 'warn');
          this.entries = [];
          this.paint();
          return;
        }
        this.entries = r.entries || [];
        this.paint();
        return;
      }

      /* 浏览器模式：读整个文件进内存（仅 zip） */
      if (global.Zip && FMT(path) === 'zip' && this._fileBlob) {
        try {
          const buf = await this._fileBlob.arrayBuffer();
          const list = Zip.list(buf);
          this.entries = list.map(e => ({ name: e.name, size: e.usize, isDir: e.isDir }));
        } catch (e) {
          toast(I18N.t('读不了这个压缩包') + ' · ' + e.message, 'warn');
        }
      } else {
        toast(I18N.t('浏览器里只支持 zip；桌面版支持全部格式'), 'warn');
      }
      this.busy = false;
      this.paint();
    },

    async pick() {
      const inp = document.createElement('input');
      inp.type = 'file';
      inp.accept = '.zip,.7z,.rar,.tar,.tgz,.gz';
      inp.onchange = () => {
        const f = inp.files[0];
        if (!f) return;
        this._fileBlob = f;
        this.setArchive((f.path || f.name));
      };
      inp.click();
    },

    /* ---------- 解压 ---------- */
    async extract(dest) {
      if (!this.archive) return toast(I18N.t('先打开一个压缩包'), 'warn');
      const target = String(dest || '').trim() || dirOf(this.archive);
      if (this.real) {
        this.busy = true;
        this.paint();
        const r = await BR.extract({ archive: this.archive, dest: target });
        this.busy = false;
        this.paint();
        if (!r.ok) return toast(I18N.t('解压失败') + ' · ' + (r.error || ''), 'warn');
        toast(`${I18N.t('已解压')} ${r.count} ${I18N.t('个文件')} → ${r.dest}`);
        return;
      }
      if (!global.Zip || !this._fileBlob) return toast(I18N.t('解压到磁盘需要桌面版'), 'warn');
      try {
        const buf = await this._fileBlob.arrayBuffer();
        const files = await Zip.extract(buf);
        files.forEach(f => {
          const a = document.createElement('a');
          a.href = URL.createObjectURL(new Blob([f.data]));
          a.download = f.name.split('/').pop();
          a.click();
        });
        toast(`${I18N.t('已解压')} ${files.length} ${I18N.t('个文件')}`);
      } catch (e) {
        toast(I18N.t('解压失败') + ' · ' + e.message, 'warn');
      }
    },

    /* ---------- 压缩 ---------- */
    async compress(sources, out, fmt) {
      const target = String(out || '').trim();
      const items = (sources || []).filter(Boolean);
      if (!target || !items.length) return toast(I18N.t('选好来源和输出路径'), 'warn');
      const format = FMT(target) === 'zip' && fmt ? fmt : FMT(target);
      if (this.real) {
        const engines = await this.probe();
        if (engines && !engines.formats.includes(format) && format !== 'zip') {
          toast(I18N.t('本机没装 7-Zip / WinRAR，先用 ZIP 吧'), 'warn');
        }
        this.busy = true;
        this.paint();
        const r = await BR.compress({ archive: target, sources: items, format: engines && engines.formats.includes(format) ? format : 'zip' });
        this.busy = false;
        this.paint();
        if (!r.ok) return toast(I18N.t('压缩失败') + ' · ' + (r.error || ''), 'warn');
        toast(`${I18N.t('已创建压缩包')} · ${r.archive} (${(r.size / 1024).toFixed(1)} KB)`);
        return;
      }
      if (!global.Zip) return;
      this.busy = true;
      this.paint();
      const files = [];
      for (const f of this._srcFiles || []) {
        files.push({ name: f.webkitRelativePath || f.name, data: new Uint8Array(await f.arrayBuffer()), lastModified: f.lastModified });
      }
      const blob = await Zip.create(files, p => { this.prog = p; });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = baseOf(target) || 'archive.zip';
      a.click();
      this.busy = false;
      this.prog = 0;
      this.paint();
      toast(I18N.t('已创建压缩包（浏览器内打包，下载保存）'));
    },

    pickSources(dir) {
      const inp = document.createElement('input');
      inp.type = 'file';
      if (dir) { inp.webkitdirectory = true; }
      else inp.multiple = true;
      inp.onchange = () => {
        const list = [...inp.files];
        if (!list.length) return;
        this._srcFiles = list;
        const paths = list.map(f => f.path).filter(Boolean);
        $('#zipSrc').value = paths.length ? paths.join('|') : list[0].name;
        $('#zipSrcHint').textContent = `${list.length} ${I18N.t('个文件已选')}`;
        if (!$('#zipOut').value && paths.length) {
          $('#zipOut').value = (dirOf(paths[0]) || '') + '\\' + 'archive_' + Date.now().toString(36) + '.zip';
        }
      };
      inp.click();
    },

    /* ---------- 渲染 ---------- */
    paint() {
      this.paintInfo();
      const list = $('#zipList');
      if (!list) return;
      if (this.busy) {
        list.innerHTML = `<div class="fm-loading"><i class="fm-spin"></i>${I18N.t('正在处理…')}</div>`;
        return;
      }
      if (!this.archive) {
        list.innerHTML = `<div class="fm-empty"><svg class="ic"><use href="#i-archive"/></svg>
          <b>${I18N.t('还没有打开压缩包')}</b>
          <span>${I18N.t('点上方「打开压缩包」，或在文件管理器里右键压缩包')}</span></div>`;
        return;
      }
      if (!this.entries.length) {
        list.innerHTML = `<div class="fm-empty"><b>${I18N.t('空压缩包')}</b></div>`;
        return;
      }
      const dirs = this.entries.filter(e => e.isDir).length;
      const files = this.entries.filter(e => !e.isDir).length;
      list.innerHTML = `<div class="fm-head-row">
          <span></span><span class="c-name">${I18N.t('名称')}</span><span class="c-size">${I18N.t('大小')}</span>
        </div>
        ${this.entries.map(e => `
        <div class="fm-row ${e.isDir ? 'dim' : ''}">
          <span class="fm-ic ${e.isDir ? 'folder' : 'zip'}"><svg class="ic"><use href="${e.isDir ? '#i-folder' : '#i-archive'}"/></svg></span>
          <span class="fm-name"><span>${esc(e.name)}</span></span>
          <span class="fm-size">${e.isDir ? '—' : UI.fmtSize(e.size)}</span>
        </div>`).join('')}
        <div class="zip-sum">${files} ${I18N.t('个文件')} · ${dirs} ${I18N.t('个文件夹')}</div>`;
      const inp = $('#zipDest');
      if (inp && !inp.value) inp.value = dirOf(this.archive);
    },

    paintInfo() {
      const tag = $('#zipEngines');
      if (!tag) return;
      if (!this.real) {
        tag.textContent = I18N.t('浏览器模式 · 仅支持 ZIP');
        return;
      }
      const e = this.engines;
      if (!e) { tag.textContent = I18N.t('检测压缩引擎…'); return; }
      const bits = [I18N.t('ZIP 内核')];
      if (e.sevenzip) bits.push('7-Zip');
      if (e.winrar) bits.push('WinRAR');
      tag.textContent = bits.join(' · ') + ' · ' + (e.formats || []).join(' / ').toUpperCase();
    }
  };

  /* ---------------- 绑定 ---------------- */
  function bind() {
    const win = $('#zipwin');
    if (!win || win.dataset.bound) return;
    win.dataset.bound = '1';
    win.addEventListener('click', e => {
      const act = e.target.closest('[data-zip]');
      if (!act) return;
      const k = act.dataset.zip;
      if (k === 'pick') Archiver.pick();
      else if (k === 'extract') Archiver.extract($('#zipDest').value);
      else if (k === 'pickSrc') Archiver.pickSources(false);
      else if (k === 'pickDir') Archiver.pickSources(true);
      else if (k === 'compress') Archiver.compress(
        $('#zipSrc').value.split('|').map(s => s.trim()).filter(Boolean),
        $('#zipOut').value,
        $('#zipFmt').value
      );
    });
  }

  global.Archiver = Archiver;
  global.bindArchiver = bind;
})(window);
