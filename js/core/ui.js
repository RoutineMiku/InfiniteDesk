/* ============================================================
   ui.js — 通用工具：格式化、提示、保存、文件窗口
   ============================================================ */
(function (global) {
  'use strict';

  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];

  const ICONS = {
    file: '#i-file',
    zip: '#i-archive',
    img: '#i-image',
    video: '#i-video',
    audio: '#i-music',
    doc: '#i-file',
    folder: '#i-folder',
    trash: '#i-trash'
  };

  function fmtSize(n) {
    if (!n && n !== 0) return '—';
    if (n < 1024) return n + ' B';
    if (n < 1048576) return (n / 1024).toFixed(1) + ' KB';
    if (n < 1073741824) return (n / 1048576).toFixed(1) + ' MB';
    return (n / 1073741824).toFixed(2) + ' GB';
  }

  function fmtLeft(ms) {
    const en = global.I18N && I18N.lang() === 'en-US';
    if (ms <= 0) return en ? 'Expiring' : '即将清理';
    const d = Math.floor(ms / 864e5);
    const h = Math.floor((ms % 864e5) / 36e5);
    const m = Math.floor((ms % 36e5) / 6e4);
    if (en) {
      if (d >= 1) return `${d}d ${h}h left`;
      if (h >= 1) return `${h}h ${m}m left`;
      return `${Math.max(1, m)}m left`;
    }
    if (d >= 1) return `剩 ${d} 天 ${h} 小时`;
    if (h >= 1) return `剩 ${h} 小时 ${m} 分`;
    return `剩 ${Math.max(1, m)} 分`;
  }

  function kindOf(name) {
    const ext = (name.split('.').pop() || '').toLowerCase();
    if (['zip', 'rar', '7z', 'tar', 'gz', 'xz'].includes(ext)) return 'zip';
    if (['png', 'jpg', 'jpeg', 'gif', 'webp', 'bmp', 'svg'].includes(ext)) return 'img';
    if (['mp4', 'mkv', 'mov', 'webm', 'avi'].includes(ext)) return 'video';
    if (['mp3', 'flac', 'wav', 'm4a', 'ogg'].includes(ext)) return 'audio';
    return 'file';
  }

  let toastTimer = null;
  function toast(msg, kind) {
    if (global.UI && global.UI.muted) return;
    const el = $('#toast');
    if (!el) return;
    el.innerHTML = msg;
    el.className = 'toast show' + (kind ? ' ' + kind : '');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.remove('show'), 2400);
  }

  function download(blob, name) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = name;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
  }

  /** 优先使用系统「另存为」，不支持则下载 */
  async function saveBlob(blob, name) {
    if (window.showSaveFilePicker) {
      try {
        const handle = await window.showSaveFilePicker({ suggestedName: name });
        const w = await handle.createWritable();
        await w.write(blob);
        await w.close();
        return 'saved';
      } catch (e) {
        if (e && e.name === 'AbortError') return 'cancel';
        if (e && (e.name === 'NotAllowedError' || e.name === 'SecurityError')) return 'blocked';
      }
    }
    download(blob, name);
    return 'download';
  }

  /** 批量写入目录（解压到文件夹） */
  async function saveMany(files) {
    if (window.showDirectoryPicker && files.length) {
      try {
        const dir = await window.showDirectoryPicker({ mode: 'readwrite' });
        for (const f of files) {
          const parts = f.name.split('/').filter(Boolean);
          const fileName = parts.pop();
          let cur = dir;
          for (const p of parts) cur = await cur.getDirectoryHandle(p, { create: true });
          const fh = await cur.getFileHandle(fileName, { create: true });
          const w = await fh.createWritable();
          await w.write(new Blob([f.data]));
          await w.close();
        }
        return 'folder';
      } catch (e) {
        if (e && e.name === 'AbortError') return 'cancel';
        if (e && (e.name === 'NotAllowedError' || e.name === 'SecurityError')) return 'blocked';
      }
    }
    files.forEach((f, i) => setTimeout(() => download(new Blob([f.data]), f.name.split('/').pop()), i * 320));
    return 'download';
  }

  /* ---------------- 文件窗口 ---------------- */
  let winItems = [];
  let winActions = null;
  let winFilter = '';

  function openWin(opts) {
    const el = $('#filewin');
    winItems = opts.items || [];
    winActions = opts.actions || null;
    winFilter = '';
    $('#fwTitle').textContent = opts.title || '文件';
    $('#fwSearch').value = '';
    const total = winItems.reduce((s, i) => s + (i.size || 0), 0);
    $('#fwSub').textContent = `${winItems.length} 项 · ${fmtSize(total)}`;
    $('#fwHint').textContent = opts.hint || '';
    renderWin();
    el.classList.add('open');
  }

  function closeWin() { $('#filewin').classList.remove('open'); }

  function renderWin() {
    const list = $('#fwList');
    const kw = winFilter.toLowerCase();
    const items = winItems.filter(i => !kw || i.name.toLowerCase().includes(kw));
    if (!items.length) {
      list.innerHTML = `<div class="fw-empty">${winItems.length ? '没有匹配的文件' : '这里是空的，把文件拖到磁贴上试试'}</div>`;
      return;
    }
    list.innerHTML = items.map(it => `
      <div class="fw-row" data-id="${it.id}">
        <span class="fw-ic ${it.kind || kindOf(it.name)}">
          <svg class="ic"><use href="${ICONS[it.kind || kindOf(it.name)] || '#i-file'}"/></svg>
        </span>
        <div class="fw-meta">
          <b>${it.name}</b>
          <small>${fmtSize(it.size)}${it.addedAt ? ' · ' + new Date(it.addedAt).toLocaleDateString('zh-CN') : ''}${it.expireAt ? ' · ' + fmtLeft(it.expireAt - Date.now()) : ''}</small>
        </div>
        <div class="fw-acts">
          ${(winActions || ['download']).map(a => `<button class="fw-btn" data-act="${a}" data-id="${it.id}">${labelOf(a)}</button>`).join('')}
        </div>
      </div>`).join('');
  }

  function labelOf(a) {
    return { download: '下载', restore: '还原', del: '删除', open: '打开' }[a] || a;
  }

  function bindWin() {
    const el = $('#filewin');
    el.addEventListener('click', e => {
      if (e.target === el) return closeWin();
      if (e.target.closest('[data-close="filewin"]')) return closeWin();
    });
    $('#fwSearch').addEventListener('input', e => { winFilter = e.target.value; renderWin(); });
    $('#fwList').addEventListener('click', async e => {
      const btn = e.target.closest('.fw-btn');
      if (!btn) return;
      const item = winItems.find(i => i.id === btn.dataset.id);
      if (!item) return;
      const act = btn.dataset.act;
      if (winActions && window.onFileAction) window.onFileAction(act, item);
      else {
        const blob = await Store.getBlob(item.id);
        if (blob) download(blob, item.name);
        else toast('这个文件没有可下载的内容（演示数据）');
      }
    });
  }

  global.UI = { $, $$, fmtSize, fmtLeft, kindOf, toast, download, saveBlob, saveMany, openWin, closeWin, bindWin, ICONS, muted: false };
})(window);
