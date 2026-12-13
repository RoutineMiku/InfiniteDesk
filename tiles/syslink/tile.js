/* 原生系统入口磁贴：此电脑 / 回收站 / 网络 / 控制面板等
   此电脑 / 下载 / 文档 优先打开应用文件管理器（真实磁盘），
   其余保持 Windows 原生入口。
   此电脑磁贴两种展示：
     · info   磁盘信息（各盘容量条，默认）
     · folder 与下载 / 文档统一：文件夹样式 + 常用目录快捷入口
   磁贴菜单里可切换。 */
(function (global) {
  'use strict';

  const ITEMS = {
    pc: ['此电脑', '磁盘与常用目录', '#i-pc'],
    recycle: ['回收站', 'Windows 回收站', '#i-trash'],
    network: ['网络', '网络与共享位置', '#i-network'],
    control: ['控制面板', 'Windows 控制面板', '#i-sliders'],
    settings: ['Windows 设置', '系统设置', '#i-sliders'],
    downloads: ['下载', '应用文件管理器', '#i-download'],
    documents: ['文档', '应用文件管理器', '#i-folder']
  };
  /* 用应用文件管理器打开的系统入口 */
  const IN_APP = ['pc', 'downloads', 'documents'];

  /* 此电脑「文件夹模式」里展示的常用目录 */
  const FOLDERS = [
    { k: 'desktop', n: '桌面', ic: '#i-monitor' },
    { k: 'downloads', n: '下载', ic: '#i-download' },
    { k: 'documents', n: '文档', ic: '#i-note' },
    { k: 'pictures', n: '图片', ic: '#i-image' },
    { k: 'videos', n: '视频', ic: '#i-video' }
  ];

  const fmtGB = n => {
    const gb = n / 1073741824;
    return gb >= 100 ? Math.round(gb) + ' GB' : gb >= 10 ? gb.toFixed(0) + ' GB' : gb.toFixed(1) + ' GB';
  };

  /* 磁盘信息缓存 60s，磁贴多的时候不至于反复枚举 */
  let diskCache = null, diskAt = 0;
  async function disks() {
    if (diskCache && Date.now() - diskAt < 60000) return diskCache;
    const B = global.InfiniteDeskBridge;
    if (!B || !B.system || !B.system.disks) return null;
    try {
      const r = await B.system.disks();
      if (r && r.ok && Array.isArray(r.disks)) { diskCache = r.disks; diskAt = Date.now(); }
      return diskCache;
    } catch (e) { return null; }
  }

  /** 独立功能窗格（桌面层）：磁贴点击开单独小窗，不拉起主窗口 */
  function openPopup(type, path) {
    const B = global.InfiniteDeskBridge;
    if (B && B.popup) { B.popup.open({ type, path: path || '' }); return true; }
    return false;
  }

  async function openInApp(id) {
    let path = '';
    try {
      const B = global.InfiniteDeskBridge;
      if (B && B.fs && B.fs.home && id !== 'pc') {
        const h = await B.fs.home();
        if (h && h.ok) {
          const s = (h.shortcuts || []).find(x => x.name === (id === 'downloads' ? '下载' : '文档'));
          path = (s && s.path) || '';
        }
      }
    } catch (e) { /* 拿不到就退回根目录 */ }
    if (global.FileMgr) global.FileMgr.open(path || 'root');
    else if (global.Panels) global.Panels.openPC();
  }

  TileKit.define('syslink', {
    label: '系统入口', icon: '#i-pc', w: 2, h: 2,
    render(t) {
      const id = t.entry || 'pc';
      const x = ITEMS[id] || ITEMS.pc;
      const mode = t.mode || 'info';
      /* 此电脑 + info 模式：磁盘容量条 */
      if (id === 'pc' && mode === 'info') {
        return `<div class="syslink-tile pc-info" data-entry="pc" title="打开此电脑">
          <span class="pc-info-head"><svg class="ic"><use href="#i-pc"/></svg><b>此电脑</b></span>
          <span class="pc-disks" data-no-i18n><small class="pc-disk-wait">正在读取磁盘…</small></span>
        </div>`;
      }
      /* 此电脑 + folder 模式：与下载 / 文档统一的文件夹样式（含常用目录入口） */
      if (id === 'pc' && mode === 'folder') {
        return `<div class="syslink-tile pc-folders" data-entry="pc" title="打开此电脑">
          <span class="pc-info-head"><svg class="ic"><use href="#i-folder"/></svg><b>此电脑</b></span>
          <span class="pc-fold" data-no-i18n>${FOLDERS.map(f =>
            `<button class="pc-fold-btn" data-pcfold="${f.k}"><svg class="ic"><use href="${f.ic}"/></svg>${f.n}</button>`).join('')}</span>
        </div>`;
      }
      /* v1.0.11 — 第三档：磁盘与常用目录放在一起。
         以前只有「磁盘信息」与「常用文件夹」二选一，用户要的「一起」没有位置放。 */
      if (id === 'pc' && mode === 'both') {
        return `<div class="syslink-tile pc-info pc-both" data-entry="pc" title="打开此电脑">
          <span class="pc-info-head"><svg class="ic"><use href="#i-pc"/></svg><b>此电脑</b></span>
          <span class="pc-disks" data-no-i18n><small class="pc-disk-wait">正在读取磁盘…</small></span>
          <span class="pc-fold pc-fold-inline" data-no-i18n>${FOLDERS.map(f =>
            `<button class="pc-fold-btn" data-pcfold="${f.k}" title="${f.n}"><svg class="ic"><use href="${f.ic}"/></svg>${f.n}</button>`).join('')}</span>
        </div>`;
      }
      return `<div class="syslink-tile" data-entry="${id}" title="打开${x[0]}">
        <svg class="ic"><use href="${x[2]}"/></svg>
        <b>${x[0]}</b><small>${x[1]}</small>
        <span class="syslink-native">${I18N.lang() === 'en-US' ? 'Native Windows' : '原生 Windows'}</span>
      </div>`;
    },
    bind(el, t) {
      /* 异步填磁盘容量条 */
      const box = el.querySelector('.pc-disks');
      if (box) {
        disks().then(list => {
          if (!box.isConnected) return;
          if (!list || !list.length) { box.innerHTML = '<small class="pc-disk-wait">没有检测到磁盘</small>'; return; }
          /* v1.0.11 — 不再截断到 5 个：
             「每个盘符（含光驱）都要能单独点」，截断了就点不到后面的盘。 */
          box.innerHTML = list.map(d => {
            const total = d.total || 0, free = d.free || 0;
            const used = total > 0 ? Math.min(100, Math.max(2, Math.round((total - free) / total * 100))) : 0;
            const isCd = d.type === 5;
            const isRm = d.type === 2;
            const sub = isCd
              ? (I18N.lang() === 'en-US' ? 'optical drive' : '光驱')
              : (isRm ? (I18N.lang() === 'en-US' ? 'removable' : '可移动盘')
                      : (total ? fmtGB(total - free) + ' / ' + fmtGB(total) : '—'));
            const label = d.label ? (' · ' + d.label) : '';
            return `<span class="pc-disk${isCd ? ' pc-disk-cd' : ''}" data-open-disk="${d.name}" title="${d.name}${label}">
              <span class="pc-disk-l"><b>${d.name}</b><small>${sub}${label}</small></span>
              ${isCd ? '' : `<span class="pc-disk-bar"><i style="width:${used}%"></i></span>`}
            </span>`;
          }).join('');
        });
        /* 点击磁盘条 → 文件管理器打开该盘 */
        box.addEventListener('click', e => {
          const d = e.target.closest('[data-open-disk]');
          if (!d) return;
          e.stopPropagation();
          const p = d.dataset.openDisk + '\\';
          if (!openPopup('fm', p)) openInApp('pc');
        });
      }
      /* 常用目录快捷入口 */
      el.querySelectorAll('[data-pcfold]').forEach(btn => {
        btn.addEventListener('click', async e => {
          e.stopPropagation();
          const k = btn.dataset.pcfold;
          let p = '';
          try {
            const B = global.InfiniteDeskBridge;
            if (B && B.fs && B.fs.home) {
              const names = { desktop: '桌面', downloads: '下载', documents: '文档', pictures: '图片', videos: '视频' };
              const h = await B.fs.home();
              const s = h && h.ok ? (h.shortcuts || []).find(x => x.name === names[k]) : null;
              p = (s && s.path) || '';
            }
          } catch (err) { /* 忽略 */ }
          if (!openPopup('fm', p)) openInApp('pc');
        });
      });
      /* 磁贴主体点击 */
      el.addEventListener('click', e => {
        if (e.target.closest('button, .tile-dot, .tile-grip, .tile-move')) return;
        const id = t.entry || 'pc';
        if (IN_APP.includes(id)) return openInApp(id);
        const bridge = global.InfiniteDeskBridge;
        if (bridge && bridge.system) bridge.system.open(id);
        else if (id === 'pc' && global.Panels) global.Panels.openPC();
      });
    }
  });
})(window);
