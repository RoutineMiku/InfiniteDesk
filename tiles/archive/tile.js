/* ============================================================
   archive 磁贴 —— 渲染与交互
   新增/修改磁贴请看同目录 README.md
   ============================================================ */
(function () {
  'use strict';

  const global = window;

  const { $, $$, fmtSize, toast } = UI;
  const { head, kindIcon, sortFolder, downloadItem, ymOf, WEEK_ZH, WEEK_EN } = TileKit;

/* ---------------- 解压缩 ---------------- */
  const archive = {
    label: '解压缩', icon: '#i-archive', w: 2, h: 3,
    render() {
      const fmt = Archive.format();
      const ops = Archive.ops;
      /* 格式选项来自 Archive.formats()：本机真有什么引擎才给什么选项。
         以前这里写死 zip/7z/rar，和设置里的 zip/7z/gztar 对不上，
         而且 7z 就算选了也只会默默产出 zip。 */
      const avail = Archive.formats();
      const label = (global.ArchiveLabel) || { zip: 'ZIP', '7z': '7Z', gztar: 'TAR.GZ' };
      return `
        ${head('#i-archive', '解压缩', `<span class="th-badge zip" data-fmt-badge>${label[fmt] || fmt.toUpperCase()}</span>`)}
        <div class="dz" data-dz>
          <svg class="dz-ic"><use href="#i-archive"/></svg>
          <b>拖入即处理</b>
          <span>多个文件 → 压缩<br>单个压缩包 → 解压</span>
          <button class="mini-btn" data-pick>选择文件…</button>
          <div class="dz-status" data-dz-status hidden></div>
        </div>
        <div class="seg" data-fmt-seg>
          ${avail.map(f => `<button data-fmt="${f}" class="${fmt === f ? 'on' : ''}">${label[f] || f.toUpperCase()}</button>`).join('')}
        </div>
        ${avail.length > 1 ? '' : `<p class="tp-hint">${Archive.engineText()}</p>`}
        <div class="op-list" data-ops>
          ${ops.length ? ops.map(o => `
            <div class="op-row ${o.ok ? '' : 'err'}">
              <svg class="ic"><use href="#${o.ok ? 'i-check' : 'i-close'}"/></svg>
              <div class="op-meta"><b>${o.name}</b><small>${o.meta}</small></div>
              ${o.blob ? `<button class="op-btn" data-saveop="${Archive.ops.indexOf(o)}">保存</button>` : ''}
              ${o.files ? `<button class="op-btn" data-saveex="${Archive.ops.indexOf(o)}">保存到…</button>` : ''}
              ${o.path ? `<button class="op-btn" data-revealop="${Archive.ops.indexOf(o)}">打开位置</button>` : ''}
            </div>`).join('') : `<div class="op-empty">还没有任务记录</div>`}
        </div>`;
    },
    bind(el) {
      FileDrop.bindDrop(el, files => Archive.handle(files));

      /* 探测本机压缩引擎：只在「本次绑定触发的首次探测」完成后重画。
         无条件「探完就重画」会形成死循环：重画 → 重新 bind → 再探 →
         再重画 …… 渲染进程直接卡死，页面永远加载不出来。 */
      if (!Archive.probed()) {
        Archive.probe().then(() => {
          if (el.isConnected) Tiles.refreshTile('archive');
        });
      }

      el.addEventListener('click', async e => {
        const f = e.target.closest('[data-fmt]');
        if (f) { await Archive.probe(); Archive.setFormat(f.dataset.fmt); return; }

        const so = e.target.closest('[data-saveop]');
        if (so) {
          const op = Archive.ops[+so.dataset.saveop];
          if (op && op.blob) {
            const r = await UI.saveBlob(op.blob, op.name);
            if (r === 'saved') toast('已保存 · ' + op.name);
          }
          return;
        }
        const se = e.target.closest('[data-saveex]');
        if (se) {
          const op = Archive.ops[+se.dataset.saveex];
          if (op && op.files) {
            const r = await UI.saveMany(op.files);
            if (r === 'folder') toast('已解压到所选文件夹');
          }
          return;
        }
        const rv = e.target.closest('[data-revealop]');
        if (rv) {
          const op = Archive.ops[+rv.dataset.revealop];
          const B = global.InfiniteDeskBridge;
          if (op && op.path && B && B.fs && B.fs.reveal) {
            const r = await B.fs.reveal(op.path);
            if (!r || !r.ok) toast('打不开这个位置', 'warn');
          }
          return;
        }
        const pick = e.target.closest('[data-pick]');
        if (pick) {
          const inp = document.createElement('input');
          inp.type = 'file';
          inp.multiple = true;
          inp.onchange = () => { if (inp.files.length) Archive.handle([...inp.files]); };
          inp.click();
        }
      });
    }
  };

  

  TileKit.define('archive', archive);
})();
