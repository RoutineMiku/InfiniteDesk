/* ============================================================
   folder 磁贴 —— 渲染与交互
   新增/修改磁贴请看同目录 README.md
   ============================================================ */
(function () {
  'use strict';

  const global = window;

  const { $, $$, fmtSize, toast } = UI;
  const { head, kindIcon, sortFolder, downloadItem, ymOf, WEEK_ZH, WEEK_EN } = TileKit;

/* ---------------- 文件夹 ---------------- */
  const folder = {
    label: '文件夹', icon: '#i-folder', w: 2, h: 1,
    render(t) {
      const items = sortFolder(Folder.items(t.id), t.sort || 'time');
      /* 应用条目：拖进来的快捷方式 / 手动添加的程序，带真实图标 */
      const apps = Folder.apps(t.id);
      const total = items.reduce((s, i) => s + i.size, 0);
      const view = t.view === 'list' || t.view === 'grid' ? t.view : (t.h > 1 ? 'list' : 'cover');
      const top = `
        <div class="tf-top">
          <div class="tf-icon"><svg class="ic"><use href="#i-folder"/></svg></div>
          <div class="tf-meta">
            <div class="tf-name">${t.name || '项目资料'}</div>
            <div class="tf-sub">${I18N.lang() === 'en-US' ? `${items.length + apps.length} items` : `${items.length + apps.length} 个项目`} · ${fmtSize(total)}</div>
          </div>
          <div class="tf-pile"><span></span><span></span><span></span></div>
        </div>`;

      const appIcon = a => a.icon
        ? `<span class="fl-app-ic"><img src="${a.icon}" alt=""></span>`
        : `<span class="fl-app-ic"><svg class="ic"><use href="#i-apps"/></svg></span>`;
      /* 初始那几条是演示数据（只有名字没有内容），标出来免得以为能下载 */
      const demoTag = it => it.demo ? `<em class="demo-tag">演示</em>` : '';

      if (view === 'list') {
        const rows = apps.map((a, i) => `<div class="fl-row fl-app" data-app="${i}" title="${a.name}">
              ${appIcon(a)}<span>${a.name}</span><small>${I18N.lang() === 'en-US' ? 'app' : '应用'}</small>
            </div>`).join('') + items.slice(0, 6).map(it => `<div class="fl-row">
              <svg class="ic"><use href="${kindIcon(it.kind)}"/></svg>
              <span>${it.name}</span>${demoTag(it)}<small>${fmtSize(it.size)}</small>
            </div>`).join('');
        return top + `<div class="folder-list">${rows || `<div class="fl-row"><span>拖文件进来试试</span></div>`}</div>`;
      }
      if (view === 'grid') {
        const cells = apps.map((a, i) => `<div class="fg-item fg-app" data-app="${i}" title="${a.name}">
              ${appIcon(a)}<span>${a.name}</span>
            </div>`).join('') + items.slice(0, 6).map(it => `<div class="fg-item">
              <svg class="ic"><use href="${kindIcon(it.kind)}"/></svg>
              <span>${it.name}</span>${demoTag(it)}
            </div>`).join('');
        return top + `<div class="folder-grid">${cells || `<div class="fg-item"><span>空</span></div>`}</div>`;
      }
      /* v1.0.11 — 封面视图（默认 2×1）以前只画标题，一个应用条目都不显示：
         拖进来的 .lnk 明明存进了 t.apps，界面上却什么都看不见，
         看着就像「添加的应用打不开」。这里把应用也画出来。 */
      const coverApps = apps.slice(0, 4).map((a, i) => `<div class="fl-row fl-app" data-app="${i}" title="${a.name}">
            ${appIcon(a)}<span>${a.name}</span><small>${I18N.lang() === 'en-US' ? 'app' : '应用'}</small>
          </div>`).join('');
      return top + `<div class="folder-list">${coverApps || items.slice(0, 3).map(it => `<div class="fl-row">
            <svg class="ic"><use href="${kindIcon(it.kind)}"/></svg>
            <span>${it.name}</span>${demoTag(it)}<small>${fmtSize(it.size)}</small>
          </div>`).join('') || `<div class="fl-row"><span>拖文件进来试试</span></div>`}</div>`;
    },
    bind(el, t) {
      FileDrop.bindDrop(el, files => Folder.add(t.id, files));
      /* 点应用条目 → 真的启动它 */
      el.addEventListener('click', async e => {
        const a = e.target.closest('[data-app]');
        if (!a) return;
        e.stopPropagation();
        const app = (Folder.apps(t.id))[+a.dataset.app];
        if (!app) return;
        const ok = await Folder.launch(app);
        if (!ok) toast('没能启动「' + app.name + '」', 'warn');
      });
      const open = () => {
        UI.openWin({
          title: t.name || '项目资料',
          items: sortFolder(Folder.items(t.id), t.sort || 'time'),
          actions: ['download', 'del'],
          hint: '拖文件到磁贴即可加入'
        });
        window.onFileAction = (act, item) => {
          if (act === 'del') Folder.remove(t.id, item.id);
          if (act === 'download') downloadItem(item);
        };
      };

      /* 记录按下位置：拖动过就不算点击 */
      let down = null;
      el.addEventListener('pointerdown', e => {
        down = e.target.closest('button, [contenteditable="true"]') ? null : { x: e.clientX, y: e.clientY };
      });

      el.addEventListener(t.openMode === 'single' ? 'click' : 'dblclick', e => {
        if (e.target.closest('[data-dot]')) return;
        if (down && (Math.abs(e.clientX - down.x) > 4 || Math.abs(e.clientY - down.y) > 4)) return;
        open();
      });
    }
  };

  

  TileKit.define('folder', folder);
})();
