/* ============================================================
   bigfolder 磁贴 —— 桌面大文件夹展板
   一屏陈列一个文件夹里的所有文件 + 归类的应用，点击即开，
   支持折叠/展开、重命名。文件来源与 folder 磁贴共用 Folder.items(t.id)，
   应用归到 t.apps = [{ name, target, icon }]。
   ------------------------------------------------------------
   v1.0.6 改动：
     · 「添加应用」原来用原生 prompt() —— Electron 根本不支持，会直接抛错，
       整个按钮等于坏的；改成应用选择器（可搜索的本机应用列表）。
     · 原来拖进来的 .lnk 只是被存成字节 → 没图标也点不开；
       现在解析成带图标的「应用条目」，点了真能启动。
     · 原来「+ 添加应用」是个跟条目一样大的虚线框，插在条目流里非常难看；
       改成标题栏里一个小图标按钮。
   ------------------------------------------------------------
   v1.0.7 改动（本轮反馈：加号加不进去 / 内容不能移动删除 / 打不开 / 没有右键）：
     · 条目可**拖动排序**（应用条目和文件条目各自成序）。
     · 条目**右键菜单**：打开 / 在文件夹中显示 / 重命名 / 上移 / 下移 / 从展板移除。
     · 条目可**重命名**、可**从展板移除**（只从磁贴里拿掉，不删磁盘文件）。
     · 空白处右键也能用（添加应用 / 提示拖文件）。
     · 点击条目真的用系统默认程序打开（原来只对有 path 的条目有效，
       演示条目会提示「没有真实文件内容」）。
   ============================================================ */
(function () {
  'use strict';
  /* v1.0.7 — 这里以前漏了 `const global = window`。
     浏览器/Electron 渲染进程里没有全局的 `global`，
     于是磁贴里每一处 `global.X` 一执行就抛 ReferenceError：
     「+ 添加应用」点了没反应、右键菜单弹不出来、条目点不开 —— 全是这一行害的。 */
  const global = window;
  const { $, $$, fmtSize, toast } = UI;
  const { head, kindIcon, sortFolder, downloadItem } = TileKit;

  /* 展板最多展示的条目数，避免磁贴里塞太满 */
  const CAP = 12;

  const esc = s => String(s == null ? '' : s)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;');

  const bigfolder = {
    label: '大文件夹展板', icon: '#i-folder', w: 4, h: 3,

    render(t) {
      const all = sortFolder(Folder.items(t.id), t.sort || 'time');
      const apps = (t.apps || []).slice(0, CAP);
      const files = all.slice(0, Math.max(0, CAP - apps.length));
      const total = all.reduce((s, i) => s + (i.size || 0), 0);
      const collapsed = !!t.collapsed;
      const en = I18N.lang() === 'en-US';

      const top = `<div class="bf-head">
        <div class="bf-ico"><svg class="ic"><use href="#i-folder"/></svg></div>
        <div class="bf-title">
          <div class="bf-name" data-bf-rename title="${en ? 'Click to rename' : '点击重命名'}">${esc(t.name || (en ? 'Folder board' : '文件夹展板'))}</div>
          <div class="bf-sub">${all.length + apps.length} ${en ? 'items' : '个 item'} · ${fmtSize(total)}</div>
        </div>
        <button class="bf-addapp" data-bf-addapp title="${en ? 'Add an app' : '添加应用'}" aria-label="${en ? 'Add an app' : '添加应用'}">
          <svg class="ic"><use href="#i-plus"/></svg>
        </button>
        <button class="bf-fold" title="${en ? (collapsed ? 'Expand' : 'Collapse') : (collapsed ? '展开' : '收起')}">
          <svg class="ic"><use href="#i-chevron"/></svg>
        </button>
      </div>`;

      const appHtml = apps.map((a, i) => `<button class="bf-item" data-app="${i}" draggable="true" title="${esc(a.name)}">
          <span class="bf-thumb bf-app-ic k-app">
            ${a.icon ? `<img src="${a.icon}" alt="">` : `<svg class="ic"><use href="#i-apps"/></svg>`}
          </span>
          <span class="bf-label">${esc(a.name)}</span>
          <span class="bf-size">${en ? 'app' : '应用'}</span>
        </button>`);

      const fileHtml = files.map(it => `<button class="bf-item" data-id="${esc(it.id)}" draggable="true" title="${esc(it.name)}">
          <span class="bf-thumb ${'k-' + (it.kind || 'file')}">
            <svg class="ic"><use href="${kindIcon(it.kind)}"/></svg>
          </span>
          <span class="bf-label">${esc(it.name)}</span>
          <span class="bf-size">${it.demo ? (en ? 'demo' : '演示') : fmtSize(it.size)}</span>
        </button>`);

      const board = collapsed ? '' : `<div class="bf-board">${
        (apps.length + files.length)
          ? appHtml.join('') + fileHtml.join('')
          : `<div class="bf-empty">${en ? 'Empty folder' : '空文件夹'}<small>${en ? 'Drop files or shortcuts onto the board' : '把文件或快捷方式拖到展板即可加入'}</small></div>`
      }</div>`;

      return top + `<div class="bf-body${collapsed ? ' folded' : ''}">${board}</div>
        <div class="bf-foot"><span>${en ? 'Click to open · drag to reorder · right-click for more' : '点击打开 · 拖动排序 · 右键更多'}</span>
        ${all.length + apps.length > CAP ? `<small>${en ? 'showing' : '显示'} ${CAP}/${all.length + apps.length}</small>` : ''}</div>`;
    },

    bind(el, t) {
      const en = I18N.lang() === 'en-US';

      /* ---------------- 折叠 / 展开 ---------------- */
      const fold = $('[data-fold]', el) || $('.bf-fold', el);
      if (fold) {
        fold.addEventListener('pointerdown', e => e.stopPropagation());
        fold.addEventListener('click', e => {
          e.stopPropagation(); e.preventDefault();
          const body = $('.bf-body', el);
          if (!body) return;
          const willFold = !t.collapsed;
          /* 先播高度动画，再重绘 */
          if (willFold) {
            body.style.maxHeight = body.scrollHeight + 'px';
            requestAnimationFrame(() => { body.style.maxHeight = '0px'; body.style.opacity = '0'; });
          }
          setTimeout(() => {
            t.collapsed = willFold; Store.save();
            Tiles.refreshTile(t.id);
            if (global.FX) FX.pulse(document.querySelector(`.tile[data-id="${t.id}"]`));
          }, willFold ? 260 : 0);
        });
      }

      /* ---------------- 标题点击 → 行内重命名 ---------------- */
      const nameEl = $('.bf-name', el);
      if (nameEl) {
        nameEl.addEventListener('click', e => {
          e.stopPropagation();
          if (nameEl.querySelector('input')) return;
          const cur = t.name || (en ? 'Folder board' : '文件夹展板');
          nameEl.innerHTML = `<input class="bf-name-input" value="${esc(cur)}" maxlength="24" spellcheck="false">`;
          const inp = nameEl.querySelector('input');
          inp.focus(); inp.select();
          const commit = () => {
            const v = inp.value.trim();
            if (v && v !== cur) { t.name = v; Store.save(); }
            Tiles.refreshTile(t.id);
          };
          inp.addEventListener('click', ev => ev.stopPropagation());
          inp.addEventListener('keydown', ev => {
            ev.stopPropagation();
            if (ev.key === 'Enter') commit();
            if (ev.key === 'Escape') Tiles.refreshTile(t.id);
          });
          inp.addEventListener('blur', commit);
        });
      }

      /* ---------------- 条目行内重命名 ---------------- */
      const renameItem = (itemId, cur) => {
        const row = el.querySelector(`.bf-item[data-id="${itemId}"]`);
        if (!row || row.querySelector('input')) return;
        const lab = row.querySelector('.bf-label');
        if (!lab) return;
        lab.innerHTML = `<input class="bf-name-input" value="${esc(cur)}" maxlength="60" spellcheck="false">`;
        const inp = lab.querySelector('input');
        inp.focus(); inp.select();
        const commit = () => {
          const v = inp.value.trim();
          if (v && v !== cur) Folder.renameFile(t.id, itemId, v);
          else Tiles.refreshTile(t.id);
        };
        inp.addEventListener('click', ev => ev.stopPropagation());
        inp.addEventListener('keydown', ev => {
          ev.stopPropagation();
          if (ev.key === 'Enter') commit();
          if (ev.key === 'Escape') Tiles.refreshTile(t.id);
        });
        inp.addEventListener('blur', commit);
      };

      /* ---------------- 点击 ---------------- */
      el.addEventListener('click', async e => {
        const B = global.InfiniteDeskBridge;
        /* 添加应用：走应用选择器（原生 prompt 在 Electron 里会直接抛错） */
        if (e.target.closest('[data-bf-addapp]')) {
          e.stopPropagation();
          const app = await Folder.pickApp();
          if (!app) return;
          const ok = await Folder.addApp(t.id, app);
          toast(ok ? (en ? 'Added ' + app.name : '已加入「' + app.name + '」')
            : (en ? 'Already in this board' : '这个应用已经在展板里了'), ok ? '' : 'warn');
          return;
        }
        /* 点击应用：真的启动它 */
        const appBtn = e.target.closest('[data-app]');
        if (appBtn) {
          e.stopPropagation();
          const a = (t.apps || [])[+appBtn.dataset.app];
          if (!a) return;
          const ok = await Folder.launch(a);
          if (!ok) toast(en ? 'Could not launch ' + a.name : '没能启动「' + a.name + '」', 'warn');
          return;
        }
        /* 点击文件：桌面版用系统默认程序打开 */
        const item = e.target.closest('.bf-item[data-id]');
        if (!item) return;
        e.stopPropagation();
        const it = Folder.items(t.id).find(x => x.id === item.dataset.id);
        if (!it) return;
        if (global.FileDrop && FileDrop.openItem) await FileDrop.openItem(it);
        else if (global.UI && UI.openWin) UI.openWin({
          title: it.name, items: [it], actions: ['download'], hint: ''
        });
      });

      /* ---------------- 右键菜单 ---------------- */
      el.addEventListener('contextmenu', e => {
        const appBtn = e.target.closest('.bf-item[data-app]');
        const fileBtn = e.target.closest('.bf-item[data-id]');
        if (!appBtn && !fileBtn) {
          /* 空白处：给个「添加应用」，别让右键完全没反应 */
          e.preventDefault(); e.stopPropagation();
          const show = global.showMenu;
          if (!show) return;
          show(e.clientX, e.clientY, [
            { icon: '#i-apps', label: en ? 'Add an app' : '添加应用', act: () => { const b = el.querySelector('[data-bf-addapp]'); if (b) b.click(); } },
            { icon: '#i-folder', label: en ? 'Drop files here' : '把文件拖到这里', hint: en ? 'drag & drop' : '拖放即可加入' }
          ], false);
          return;
        }
        e.preventDefault(); e.stopPropagation();
        const show = global.showMenu;
        if (!show) return;
        if (appBtn) {
          const idx = +appBtn.dataset.app;
          const a = (t.apps || [])[idx];
          if (!a) return;
          show(e.clientX, e.clientY, [
            { icon: '#i-export', label: en ? 'Open' : '打开', act: async () => { const ok = await Folder.launch(a); if (!ok) toast(en ? 'Could not launch' : '没能启动', 'warn'); } },
            { sep: true },
            { icon: '#i-chevron', label: en ? 'Move up' : '上移', act: () => Folder.moveApp(t.id, idx, -1) },
            { icon: '#i-chevron', label: en ? 'Move down' : '下移', act: () => Folder.moveApp(t.id, idx, 1) },
            { icon: '#i-trash', label: en ? 'Remove from board' : '从展板移除', act: () => { Folder.removeApp(t.id, idx); toast(en ? 'Removed' : '已从展板移除'); } }
          ], false);
          return;
        }
        const fid = fileBtn.dataset.id;
        const it = Folder.items(t.id).find(x => x.id === fid);
        if (!it) return;
        const idx = Folder.items(t.id).findIndex(x => x.id === fid);
        const items = [];
        items.push({ icon: '#i-export', label: en ? 'Open' : '打开', act: async () => { if (global.FileDrop && FileDrop.openItem) await FileDrop.openItem(it); } });
        if (it.path) items.push({ icon: '#i-folder', label: en ? 'Show in folder' : '在文件夹中显示', act: async () => { const ok = await Folder.reveal(it); if (!ok) toast(en ? 'Could not locate it' : '没能定位到文件', 'warn'); } });
        items.push({ icon: '#i-note', label: en ? 'Rename' : '重命名', act: () => renameItem(fid, it.name) });
        items.push({ sep: true });
        items.push({ icon: '#i-chevron', label: en ? 'Move up' : '上移', act: () => Folder.moveFile(t.id, fid, -1) });
        items.push({ icon: '#i-chevron', label: en ? 'Move down' : '下移', act: () => Folder.moveFile(t.id, fid, 1) });
        items.push({ sep: true });
        items.push({ icon: '#i-trash', label: en ? 'Remove from board' : '从展板移除', hint: en ? 'file stays' : '文件保留', act: () => { Folder.removeFile(t.id, fid); toast(en ? 'Removed from board (file kept)' : '已从展板移除（磁盘文件保留）'); } });
        /* 真删磁盘文件：以前只能「从展板移除」，用户以为删了其实文件还在。
           这里走系统回收站（可还原），删完再把条目从展板拿掉。 */
        if (it.path) {
          items.push({
            icon: '#i-trash', label: en ? 'Delete file (Recycle Bin)' : '删除文件（回收站）', danger: true,
            act: async () => {
              const ok = await UI.confirm({
                title: en ? 'Delete file?' : '删除这个文件？',
                message: (en ? 'Moves to Recycle Bin: ' : '会移到回收站，可以还原：') + it.name,
                danger: true
              });
              if (!ok) return;
              const r = await Folder.deleteFile(t.id, fid);
              toast(r ? (en ? 'Moved to Recycle Bin' : '已移到回收站') : (en ? 'Could not delete' : '删除失败'), r ? '' : 'warn');
            }
          });
        }
        show(e.clientX, e.clientY, items, false);
      });

      /* ---------------- 拖动排序 ---------------- */
      let dragKind = '';   /* 'app' | 'file' */
      let dragIdx = -1;
      el.querySelectorAll('.bf-item[draggable="true"]').forEach(node => {
        node.addEventListener('dragstart', e => {
          const appBtn = node.closest('[data-app]');
          const fileBtn = node.closest('[data-id]');
          if (appBtn) { dragKind = 'app'; dragIdx = +appBtn.dataset.app; }
          else if (fileBtn) { dragKind = 'file'; dragIdx = fileBtn.dataset.id; }
          else return;
          e.dataTransfer.effectAllowed = 'move';
          try { e.dataTransfer.setData('text/plain', 'bf:' + dragKind); } catch (err) { /* 忽略 */ }
          node.classList.add('dragging');
        });
        node.addEventListener('dragend', () => {
          node.classList.remove('dragging');
          el.querySelectorAll('.bf-item').forEach(n => n.classList.remove('drop-target'));
          dragKind = ''; dragIdx = -1;
        });
        node.addEventListener('dragover', e => {
          if (!dragKind) return;
          e.preventDefault();
          e.stopPropagation();
          e.dataTransfer.dropEffect = 'move';
          node.classList.add('drop-target');
        });
        node.addEventListener('dragleave', () => node.classList.remove('drop-target'));
        node.addEventListener('drop', e => {
          node.classList.remove('drop-target');
          if (!dragKind) return;
          e.preventDefault(); e.stopPropagation();
          const overApp = node.closest('[data-app]');
          const overFile = node.closest('[data-id]');
          if (dragKind === 'app') {
            const to = overApp ? +overApp.dataset.app : -1;
            const from = dragIdx;
            if (to >= 0 && to !== from) {
              /* 往上拖：插到目标前面 */
              const dir = to > from ? 1 : -1;
              let steps = Math.abs(to - from);
              const mv = dir > 0 ? 1 : -1;
              while (steps-- > 0) Folder.moveApp(t.id, from, mv);
            }
          } else {
            const to = overFile ? overFile.dataset.id : '';
            if (to && to !== dragIdx) {
              const list = Folder.items(t.id);
              const from = list.findIndex(x => x.id === dragIdx);
              const target = list.findIndex(x => x.id === to);
              if (from >= 0 && target >= 0) {
                const dir = target > from ? 1 : -1;
                let steps = Math.abs(target - from);
                const mv = dir > 0 ? 1 : -1;
                while (steps-- > 0) Folder.moveFile(t.id, dragIdx, mv);
              }
            }
          }
          dragKind = ''; dragIdx = -1;
        });
      });

      /* 拖文件 / 快捷方式进展板 */
      FileDrop.bindDrop(el, files => Folder.add(t.id, files));
    }
  };

  TileKit.define('bigfolder', bigfolder);
})();
