/* ============================================================
   hub 磁贴 —— 渲染与交互
   新增/修改磁贴请看同目录 README.md
   ------------------------------------------------------------
   v1.0.6 改动：
     · 「项目资料」原来调 FileMgr.open('pc-docs') —— pc-docs 只是虚拟索引里
       的一个 id，桌面模式下会被忽略，结果打开的是「上次用的目录」，
       跟卡片说的完全不是一回事。现在真的打开系统的「文档」目录，
       数字也换成该目录里真实存在的项目数。
   ============================================================ */
(function () {
  'use strict';

  const global = window;

  const { $, $$, fmtSize, toast } = UI;
  const { head, kindIcon, sortFolder, downloadItem, ymOf, WEEK_ZH, WEEK_EN } = TileKit;

  /* 「文档」目录的真实统计（异步探测一次，之后跟随刷新） */
  const docsInfo = { path: '', n: -1, ok: false };
  let docsProbing = false;
  let docsProbed = false;

  async function probeDocs() {
    if (docsProbing) return;
    const B = global.InfiniteDeskBridge;
    if (!B || !B.fs || !B.fs.home) { docsInfo.n = -1; return; }
    docsProbing = true;
    try {
      const h = await B.fs.home();
      const list = (h && h.shortcuts) || [];
      const doc = list.find(s => s.name === '文档' || s.name === 'Documents');
      if (!doc || !doc.path) { docsInfo.n = -1; docsInfo.ok = false; return; }
      docsInfo.path = doc.path;
      const r = await B.fs.list(doc.path);
      docsInfo.ok = !!(r && r.ok);
      docsInfo.n = (r && r.ok && Array.isArray(r.items)) ? r.items.length : -1;
    } catch (e) {
      docsInfo.ok = false;
      docsInfo.n = -1;
    } finally {
      docsProbing = false;
    }
  }

/* ---------------- 聚合 ---------------- */
  const hub = {
    label: '聚合', icon: '#i-grid', w: 2, h: 2,
    render() {
      const trashN = Store.state.trash.length;
      const filesN = docsInfo.n;
      const filesTxt = filesN < 0 ? '—' : String(filesN);
      const noteLine = (Store.state.note || '').split('\n').filter(Boolean)[0] || '—';
      const opsN = Archive.ops.length;
      return `
        ${head('#i-grid', I18N.t('聚合面板'), `<span class="th-badge">${trashN + (filesN < 0 ? 0 : filesN)}</span>`)}
        <div class="hub-grid">
          <button class="hub-cell" data-hub="trash">
            <span class="hub-ic hc-trash"><svg class="ic"><use href="#i-trash"/></svg></span>
            <b>${trashN}</b><small>${I18N.t('回收站')}</small>
          </button>
          <button class="hub-cell" data-hub="files">
            <span class="hub-ic hc-file"><svg class="ic"><use href="#i-folder"/></svg></span>
            <b>${filesTxt}</b><small>${I18N.t('文档')}</small>
          </button>
          <button class="hub-cell" data-hub="note">
            <span class="hub-ic hc-note"><svg class="ic"><use href="#i-note"/></svg></span>
            <b class="hub-text">${noteLine}</b><small>${I18N.t('待办')}</small>
          </button>
          <button class="hub-cell" data-hub="zip">
            <span class="hub-ic hc-zip"><svg class="ic"><use href="#i-archive"/></svg></span>
            <b>${opsN}</b><small>${I18N.t('压缩任务')}</small>
          </button>
        </div>`;
    },
    bind(el) {
      /* 真实统计「文档」目录，探完重画一次。
         只能探一次：无条件「探完就重画」是死循环（重画 → 重新 bind →
         再探 → 再重画），渲染进程会被卡死。 */
      if (!docsProbed) {
        docsProbed = true;
        probeDocs().then(() => {
          if (el.isConnected) Tiles.refreshTile('hub');
        });
      }

      el.addEventListener('click', async e => {
        const b = e.target.closest('[data-hub]');
        if (!b) return;
        const k = b.dataset.hub;
        if (k === 'trash') Panels.openTrashWindow();
        else if (k === 'files') await openDocs();
        else if (k === 'note') Panels.focusTile('note');
        else if (k === 'zip') Panels.focusTile('archive');
      });
    }
  };

  /* 真的打开系统的「文档」目录 */
  async function openDocs() {
    if (docsInfo.path) return FileMgr.open(docsInfo.path);
    const B = global.InfiniteDeskBridge;
    if (!B || !B.fs || !B.fs.home) return FileMgr.open('root');
    try {
      const h = await B.fs.home();
      const list = (h && h.shortcuts) || [];
      const doc = list.find(s => s.name === '文档' || s.name === 'Documents');
      if (doc && doc.path) return FileMgr.open(doc.path);
      return FileMgr.open('root');
    } catch (e) {
      return FileMgr.open('root');
    }
  }

  TileKit.define('hub', hub);
})();
