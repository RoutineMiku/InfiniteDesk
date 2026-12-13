/* ============================================================
   toolbox 磁贴 —— 渲染与交互
   新增/修改磁贴请看同目录 README.md
   ============================================================ */
(function () {
  'use strict';

  const global = window;

  const { $, $$, fmtSize, toast } = UI;
  const { head, kindIcon, sortFolder, downloadItem, ymOf, WEEK_ZH, WEEK_EN } = TileKit;

/* ---------------- 实用工具箱 ---------------- */
  const TB_QUICK = [
    { id: 'b64', n: 'Base64', icon: '#i-file' },
    { id: 'json', n: 'JSON', icon: '#i-code' },
    { id: 'ts', n: '时间戳', icon: '#i-clock' },
    { id: 'pwd', n: '密码', icon: '#i-key' },
    { id: 'color', n: '颜色', icon: '#i-palette' },
    { id: 'imgc', n: '图片', icon: '#i-image' }
  ];

  const toolbox = {
    label: '实用工具箱', icon: '#i-tool', w: 2, h: 2,
    render(t) {
      const n = +t.tbn || (t.h > 1 ? 6 : 4);
      const list = TB_QUICK.slice(0, n);
      return `
        ${head('#i-tool', I18N.t('实用工具箱'), `<span class="th-badge">${Toolbox.TOOLS.length}</span>`)}
        <div class="tbgrid tn-${list.length}">
          ${list.map(x => `
            <button class="tbt" data-tool-open="${x.id}" title="${I18N.t('打开')} ${I18N.t(x.n)}">
              <span class="tbt-ic"><svg class="ic"><use href="${x.icon}"/></svg></span>
              <span class="tbt-n">${I18N.t(x.n)}</span>
            </button>`).join('')}
        </div>`;
    },
    bind(el) {
      el.addEventListener('click', e => {
        const b = e.target.closest('[data-tool-open]');
        if (b) { Toolbox.open(b.dataset.toolOpen); return; }
        /* v1.0.7 — 点磁贴本体要能开一个**独立窗口**的工具箱。
           以前只有 6 个小按钮有点击行为，磁贴其余部分点了什么也不会发生。 */
        const B = global.InfiniteDeskBridge;
        if (B && B.popup && B.popup.open) B.popup.open({ type: 'tools', tool: 'b64' });
        else Toolbox.open('b64');
      });
    }
  };

  

  TileKit.define('toolbox', toolbox);
})();
