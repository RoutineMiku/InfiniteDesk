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
          <button class="tf-addapp" data-f-addapp title="${I18N.lang() === 'en-US' ? 'Add an app' : '添加应用'}" aria-label="${I18N.lang() === 'en-US' ? 'Add an app' : '添加应用'}" data-dot-skip>
            <svg class="ic"><use href="#i-apps"/></svg>
          </button>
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
      /* v1.0.24：小文件夹磁贴以前只能靠拖 .lnk 才能放应用，没有可见入口；
         用户反馈「添加应用双击打不开」。这里补一个显式按钮，
         走和大文件夹展板同一个应用选择器。 */
      const addBtn = el.querySelector('[data-f-addapp]');
      if (addBtn) {
        addBtn.addEventListener('pointerdown', e => e.stopPropagation());
        addBtn.addEventListener('click', async e => {
          e.stopPropagation();
          e.preventDefault();
          const app = await Folder.pickApp();
          if (!app) return;
          const ok = await Folder.addApp(t.id, app);
          toast(ok ? '已加入「' + app.name + '」' : '这个应用已经在文件夹里了', ok ? '' : 'warn');
        });
      }
      /* 点应用条目 → 真的启动它。
         v1.0.14：以前这里虽然 stopPropagation 了 click，但 open() 绑在
         dblclick 上，双击应用条目时两个事件都触发 —— 表现为「双击打不开
         / 反而弹出文件夹窗口」。现在：
           · 单击应用就启动（不用双击，符合展板语义）；
           · 双击应用时 dblclick 里也拦掉，绝不弹文件夹窗口；
           · 加一个时间戳去重，避免双击把应用启动两次。 */
      let lastLaunch = 0;
      const launchApp = async e => {
        const a = e.target.closest('[data-app]');
        if (!a) return false;
        e.stopPropagation();
        e.preventDefault();
        /* v1.0.24：不再用 350ms 时间窗吞掉双击的第二下 ——
           有些机器上两次 click 间隔超过 350ms，结果一次都没启动成功，
           看起来就是「双击打不开」。同一颗条目正在启动时才去重。 */
        if (launchApp._busy) return true;
        launchApp._busy = true;
        const app = (Folder.apps(t.id))[+a.dataset.app];
        if (!app) { launchApp._busy = false; return true; }
        try {
          const ok = await Folder.launch(app);
          if (!ok) toast('没能启动「' + app.name + '」', 'warn');
        } finally { launchApp._busy = false; }
        return true;
      };
      el.addEventListener('click', launchApp);
      /* 捕获阶段拦住应用条目的 dblclick，不让 open() 收到 */
      el.addEventListener('dblclick', e => {
        if (e.target.closest('[data-app]')) { e.stopPropagation(); e.preventDefault(); }
      }, true);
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
        if (e.target.closest('[data-f-addapp]')) return;
        if (e.target.closest('[data-app]')) return;  /* 应用条目只启动应用，不开文件夹窗口 */
        if (down && (Math.abs(e.clientX - down.x) > 4 || Math.abs(e.clientY - down.y) > 4)) return;
        open();
      });
    }
  };

  

  TileKit.define('folder', folder);
})();
