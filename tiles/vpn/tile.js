/* ============================================================
   vpn 磁贴 —— 网络 VPN
   ------------------------------------------------------------
   显示当前模式、当前节点、上下行速率，并提供四个动作：
   开关（起停核心）/ 模式（规则→全局→直连）/ 节点 / 设置。
   点磁贴主体打开 VPN 独立窗格（?popup=vpn）。

   磁贴会被反复重绘（Tiles.refreshTile 会重新 bind），
   所以定时器用模块级单例：每次 bind 先清掉上一次的，
   否则每重绘一次就多一个 3 秒轮询，窗口越开越卡。
   ============================================================ */
(function (global) {
  'use strict';

  const esc = s => String(s == null ? '' : s)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;');

  /* 语言判断防一手：Store.state 还没初始化时读它会抛，
     磁宁可当中文也不能整块画不出来。 */
  const en = () => {
    try { return !!(global.I18N && I18N.lang() === 'en-US'); }
    catch (e) { return false; }
  };
  const T = (zh, e) => (en() ? e : zh);

  const toast = (msg, kind) => {
    try { if (global.UI && UI.toast) UI.toast(msg, kind); } catch (e) { /* 忽略 */ }
  };

  /** 模块级单例定时器：所有磁贴实例共用一个 */
  let timer = null;

  function stopPoll() {
    if (timer) { clearInterval(timer); timer = null; }
  }

  function fmtRate(b) {
    const n = Number(b) || 0;
    if (n < 1024) return n.toFixed(0) + ' B/s';
    if (n < 1048576) return (n / 1024).toFixed(1) + ' KB/s';
    return (n / 1048576).toFixed(2) + ' MB/s';
  }

  /** 取当前快照；features/vpn.js 没加载到就当成「未就绪」 */
  function snap() {
    const V = global.VPN;
    if (!V || typeof V.info !== 'function') {
      return {
        ready: false,
        status: { key: 'none', label: T('未就绪', 'Not ready') },
        mode: 'rule',
        modeLabel: T('规则', 'Rule'),
        node: '',
        coreRunning: false,
        up: 0,
        down: 0
      };
    }
    try { return V.info(); } catch (e) { return null; }
  }

  /** 把快照刷到磁贴上（只改文字，不重画整个磁贴） */
  function paint(el, s) {
    if (!el || !s) return;
    /* 正常情况下 el 就是整块 .tile；万一传进来的是磁贴里的某个节点，
       往上找一层磁贴根，否则只更新到徽章、其它数字不动。 */
    const root = (el.closest && el.closest('.tile')) || el;
    const badge = root.querySelector('[data-vpn-badge]');
    if (badge) {
      badge.textContent = s.status.label;
      badge.className = 'vpn-badge ' + s.status.key;
    }
    const mode = root.querySelector('[data-vpn-mode]');
    if (mode) mode.textContent = s.modeLabel;
    const node = root.querySelector('[data-vpn-node]');
    if (node) node.textContent = s.node || T('未选择节点', 'No node selected');
    const up = root.querySelector('[data-vpn-up]');
    if (up) up.textContent = fmtRate(s.up);
    const down = root.querySelector('[data-vpn-down]');
    if (down) down.textContent = fmtRate(s.down);
    const pw = root.querySelector('[data-vact="power"]');
    if (pw) pw.classList.toggle('on', !!s.coreRunning);
  }

  const vpnTile = {
    label: '网络 VPN', icon: '#i-shield', w: 2, h: 2,

    render(t) {
      const s = snap() || {};
      const status = s.status || { key: 'none', label: T('未就绪', 'Not ready') };
      return `
        ${TileKit.head('#i-shield', T('网络 VPN', 'Network VPN'), `<span class="vpn-badge ${status.key}" data-vpn-badge>${esc(status.label)}</span>`)}
        <div class="vpn-tile-body" data-vact="open" title="${esc(T('打开 VPN 窗口', 'Open the VPN window'))}" aria-label="${esc(T('打开 VPN 窗口', 'Open the VPN window'))}">
          <div class="vpn-mode" data-vpn-mode>${esc(s.modeLabel || T('规则', 'Rule'))}</div>
          <div class="vpn-node" data-vpn-node title="${esc(s.node || '')}">${esc(s.node || T('未选择节点', 'No node selected'))}</div>
          <div class="vpn-tr">
            <span class="vpn-tr-i" title="${esc(T('上传速率', 'Upload'))}">
              <svg class="ic"><use href="#i-up"/></svg><b data-vpn-up>${esc(fmtRate(s.up))}</b>
            </span>
            <span class="vpn-tr-i" title="${esc(T('下载速率', 'Download'))}">
              <svg class="ic"><use href="#i-down"/></svg><b data-vpn-down>${esc(fmtRate(s.down))}</b>
            </span>
          </div>
        </div>
        <div class="vpn-acts">
          <button class="vpn-tbtn${s.coreRunning ? ' on' : ''}" data-vact="power"
                  title="${esc(T('启动 / 停止核心', 'Start / stop the core'))}" aria-label="${esc(T('启动 / 停止核心', 'Start / stop the core'))}">
            <svg class="ic"><use href="#i-power"/></svg>
          </button>
          <button class="vpn-tbtn" data-vact="mode"
                  title="${esc(T('切换模式：规则 / 全局 / 直连', 'Switch mode: rule / global / direct'))}" aria-label="${esc(T('切换模式', 'Switch mode'))}">
            <svg class="ic"><use href="#i-sliders"/></svg>
          </button>
          <button class="vpn-tbtn" data-vact="node"
                  title="${esc(T('选择节点', 'Pick a node'))}" aria-label="${esc(T('选择节点', 'Pick a node'))}">
            <svg class="ic"><use href="#i-network"/></svg>
          </button>
          <button class="vpn-tbtn" data-vact="settings"
                  title="${esc(T('VPN 设置', 'VPN settings'))}" aria-label="${esc(T('VPN 设置', 'VPN settings'))}">
            <svg class="ic"><use href="#i-gear"/></svg>
          </button>
        </div>`;
    },

    bind(el, t) {
      /* 磁贴每次重绘都会重新 bind：先把上一次的轮询收掉 */
      stopPoll();

      const V = global.VPN;
      const ok = !!(V && typeof V.info === 'function');

      el.addEventListener('click', async e => {
        const b = e.target.closest('[data-vact]');
        if (!b) return;
        e.preventDefault();
        e.stopPropagation();
        const act = b.dataset.vact;

        if (!ok) {
          toast(T('VPN 功能尚未就绪', 'VPN is not ready yet'), 'warn');
          return;
        }

        if (act === 'open' || act === 'settings') {
          V.open();
          return;
        }
        if (act === 'node') {
          V.open('nodes');
          return;
        }
        if (act === 'mode') {
          const r = await V.cycleMode();
          if (!r.ok) toast(r.error || T('切换模式失败', 'Failed to switch mode'), 'warn');
          else toast(T('模式：', 'Mode: ') + (V.modeLabel ? V.modeLabel(r.mode) : r.mode));
          paint(el, snap());
          return;
        }
        if (act === 'power') {
          b.classList.add('busy');
          const r = await V.toggle();
          b.classList.remove('busy');
          if (!r.ok) toast(r.error || T('操作失败', 'Operation failed'), 'warn');
          else toast(r.running ? T('核心已启动', 'Core started') : T('核心已停止', 'Core stopped'));
          paint(el, snap());
        }
      });

      /* 首屏数据是异步的：拉一次再画，别拿空快照糊弄 */
      const kick = async () => {
        try { await V.refresh(); } catch (e) { /* 忽略 */ }
        paint(el, snap());
        const s = snap();
        /* 只有核心在跑才轮询：核心停了之后数据不会自己变，
           一直轮询只是白费 CPU。 */
        if (s && s.coreRunning && !document.body.classList.contains('popup-mode')) {
          stopPoll();
          timer = setInterval(async () => {
            if (document.hidden) return;
            try { await V.refresh(); } catch (e) { /* 忽略 */ }
            const cur = snap();
            paint(el, cur);
            if (cur && !cur.coreRunning) stopPoll();
          }, 3000);
        }
      };
      kick();
    }
  };

  TileKit.define('vpn', vpnTile);
})(window);
