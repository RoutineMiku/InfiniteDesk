/* ============================================================
   trash 磁贴 —— 渲染与交互
   新增/修改磁贴请看同目录 README.md
   ============================================================ */
(function () {
  'use strict';

  const global = window;

  const { $, $$, fmtSize, toast } = UI;
  const { head, kindIcon, sortFolder, downloadItem, ymOf, WEEK_ZH, WEEK_EN } = TileKit;

/* ---------------- 垃圾箱 ---------------- */
  const trash = {
    label: '垃圾箱', icon: '#i-trash', w: 2, h: 3,
    render() {
      const s = Store.state.settings;
      const ret = s.retention;
      const n = Store.state.trash.length;
      return `
        ${head('#i-trash', '垃圾箱', `<span class="th-badge">${n}</span>`)}
        <div class="trash-list" data-trash-list>${Trash.listHTML()}</div>
        <div class="tile-foot trash-foot">
          <div class="ret-seg" title="自动清理周期">
            ${[1, 3, 7, 0].map(d => `<button data-ret="${d}" class="${ret === d ? 'on' : ''}">${d ? d + '天' : '永久'}</button>`).join('')}
          </div>
          <button class="mini-btn danger" data-clear>清空</button>
        </div>`;
    },
    bind(el) {
      FileDrop.bindDrop(el, files => Trash.add(files));

      el.addEventListener('click', async e => {
        const r = e.target.closest('[data-ret]');
        if (r) { Trash.setRetention(+r.dataset.ret); return; }

        const rs = e.target.closest('[data-restore]');
        if (rs) { e.stopPropagation(); await Trash.restore(rs.dataset.restore); return; }

        const cl = e.target.closest('[data-clear]');
        if (cl) {
          if (cl.dataset.armed === '1') { await Trash.clear(); return; }
          cl.dataset.armed = '1';
          cl.textContent = '确认清空';
          setTimeout(() => {
            if (!cl.isConnected) return;
            cl.dataset.armed = '0';
            cl.textContent = '清空';
          }, 2600);
        }
      });
    }
  };

  

  TileKit.define('trash', trash);
})();
