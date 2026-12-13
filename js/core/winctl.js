/* ============================================================
   winctl.js — 功能窗口右上角：缩小 / 放大 / 全屏
   ------------------------------------------------------------
   以前文件管理器、解压缩、工具箱、磁贴库这些窗口右上角只有一个
   「关闭」，想铺开看内容只能自己拖窗口边角。现在统一给它们加一组
   窗口控制：
     · 独立功能窗格（桌面版磁贴点开的单独小窗）→ 走原生窗口控制
     · 控制面板里的弹窗 → 应用内实现（收起 / 铺满 / 整窗全屏）
   ============================================================ */
(function (global) {
  'use strict';

  const { $, $$ } = UI;

  /* 需要加窗口控制的弹窗：id + 标题栏里关闭按钮的选择器 */
  const TARGETS = [
    { id: 'fmwin', close: '[data-close="fmwin"]' },
    { id: 'zipwin', close: '[data-close="zipwin"]' },
    { id: 'toolwin', close: '[data-tool-close]' },
    { id: 'tilelib', close: '[data-lib-close]' },
    { id: 'tileimport', close: '[data-tip-close]' },
    { id: 'wswin', close: '[data-ws-close]' },
    { id: 'filewin', close: '[data-close="filewin"]' }
  ];

  const WinCtl = {
    targets: TARGETS,
    /* 独立功能窗格？那里应该用原生窗口控制 */
    isPopup() {
      return !!(document.body && document.body.classList.contains('popup-mode'));
    },

    nativeCtl() {
      const B = global.InfiniteDeskBridge;
      return !!(B && B.winCtl && this.isPopup());
    },

    /** 把窗口控制按钮插到关闭按钮前面 */
    inject() {
      TARGETS.forEach(t => {
        const modal = document.getElementById(t.id);
        if (!modal || modal.querySelector('.win-ctrl')) return;
        const close = modal.querySelector(t.close);
        if (!close) return;
        const bar = close.parentElement;
        if (!bar) return;
        const ctl = document.createElement('div');
        ctl.className = 'win-ctrl';
        ctl.innerHTML = `
          <button class="icon-btn win-c" data-win-act="min" title="缩小" aria-label="缩小"><svg class="ic"><use href="#i-min"/></svg></button>
          <button class="icon-btn win-c" data-win-act="max" title="放大" aria-label="放大"><svg class="ic"><use href="#i-max"/></svg></button>
          <button class="icon-btn win-c" data-win-act="full" title="全屏" aria-label="全屏"><svg class="ic"><use href="#i-full"/></svg></button>`;
        bar.insertBefore(ctl, close);
      });
    },

    /* ---------------- 应用内（控制面板里的弹窗） ---------------- */
    toggleMin(modal) {
      const on = modal.classList.toggle('win-min');
      /* 收起时把「放大 / 全屏」也撤掉，免得状态打架 */
      if (on) modal.classList.remove('win-max');
      this.paint(modal);
      return on;
    },

    toggleMax(modal) {
      if (modal.classList.contains('win-min')) modal.classList.remove('win-min');
      const on = modal.classList.toggle('win-max');
      this.paint(modal);
      return on;
    },

    async toggleFull(modal) {
      try {
        if (document.fullscreenElement) {
          await document.exitFullscreen();
          modal.classList.remove('win-full');
        } else {
          await document.documentElement.requestFullscreen();
          modal.classList.add('win-full');
        }
      } catch (e) { /* 浏览器策略不允许全屏时静默失败 */ }
      this.paint(modal);
    },

    /** 刷新按钮图标：放大↔还原、全屏↔退出全屏 */
    paint(modal) {
      const maxBtn = modal.querySelector('[data-win-act="max"] use');
      const fullBtn = modal.querySelector('[data-win-act="full"] use');
      if (maxBtn) maxBtn.setAttribute('href', modal.classList.contains('win-max') ? '#i-unmax' : '#i-max');
      if (fullBtn) fullBtn.setAttribute('href', modal.classList.contains('win-full') ? '#i-unfull' : '#i-full');
    },

    async act(act, modal) {
      /* 独立功能窗格：原生最小化 / 最大化 / 全屏 */
      if (this.nativeCtl()) {
        const B = global.InfiniteDeskBridge;
        if (act === 'min') { await B.winCtl.minimize(); return; }
        if (act === 'max') { const on = await B.winCtl.maximize(); return; }
        if (act === 'full') { await B.winCtl.fullscreen(!B.winCtl._fs); B.winCtl._fs = !B.winCtl._fs; return; }
        return;
      }
      if (act === 'min') return this.toggleMin(modal);
      if (act === 'max') return this.toggleMax(modal);
      if (act === 'full') return this.toggleFull(modal);
    },

    bind() {
      document.addEventListener('click', e => {
        const b = e.target.closest('[data-win-act]');
        if (!b) return;
        e.preventDefault();
        e.stopPropagation();
        const modal = b.closest('.modal');
        if (!modal) return;
        this.act(b.dataset.winAct, modal);
      });
      /* 全屏退出时同步状态 */
      document.addEventListener('fullscreenchange', () => {
        const on = !!document.fullscreenElement;
        $$('.modal').forEach(m => {
          m.classList.toggle('win-full', on);
          this.paint(m);
        });
      });
    },

    /** 独立功能窗格：应用内的「关闭」要关掉整个窗口，
        只把弹层藏起来会留下一个空壳窗口。 */
    bindPopupClose() {
      if (!this.isPopup()) return;
      const sels = TARGETS.map(t => t.close).join(',');
      document.addEventListener('click', e => {
        const btn = e.target.closest(sels);
        if (!btn) return;
        e.preventDefault();
        e.stopPropagation();
        const B = global.InfiniteDeskBridge;
        if (B && B.winCtl && B.winCtl.close) B.winCtl.close();
      }, true);
    },

    /* ---------------- 顶部菜单栏自绘的窗口按钮 ----------------
       主窗口是无边框的，原生标题栏没有了，最小化 / 最大化 / 关闭
       这三颗按钮画在菜单栏右端。图标跟着窗口状态换。 */
    bindBar() {
      const B = global.InfiniteDeskBridge;
      const box = document.getElementById('winBtns');
      if (!box) return;
      if (!B || !B.winCtl) { box.hidden = true; return; }
      const paint = on => {
        const btn = box.querySelector('[data-wb="max"]');
        if (!btn) return;
        const use = btn.querySelector('use');
        if (use) use.setAttribute('href', on ? '#i-unmax' : '#i-max');
        btn.title = on ? '还原' : '最大化';
        btn.setAttribute('aria-label', btn.title);
      };
      B.winCtl.isMaximized().then(v => paint(!!v)).catch(() => {});
      if (B.winCtl.onState) B.winCtl.onState(s => paint(!!s.maximized));
      box.addEventListener('click', async e => {
        const b = e.target.closest('[data-wb]');
        if (!b) return;
        e.preventDefault();
        e.stopPropagation();
        const act = b.dataset.wb;
        try {
          if (act === 'min') await B.winCtl.minimize();
          else if (act === 'max') paint(!!(await B.winCtl.maximize()));
          else if (act === 'close') await B.winCtl.close();
        } catch (err) { /* 窗口正在关闭 */ }
      });
      /* 双击菜单栏空白处 = 最大化/还原（无边框窗口没有系统标题栏兜这个行为） */
      const bar = box.closest('.menubar');
      if (bar) {
        bar.addEventListener('dblclick', e => {
          if (e.target.closest('button, a, input, .wb-group')) return;
          B.winCtl.maximize().then(on => paint(!!on)).catch(() => {});
        });
      }
    },

    boot() {
      this.inject();
      this.bind();
      this.bindPopupClose();
      this.bindBar();
    }
  };

  global.WinCtl = WinCtl;
})(window);
