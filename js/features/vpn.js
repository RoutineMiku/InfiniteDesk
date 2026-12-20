/* ============================================================
   网络 VPN —— 渲染层（独立窗格 ?popup=vpn）
   ------------------------------------------------------------
   主进程负责：订阅下载 / 配置解析 / 核心进程 / controller API / 系统代理。
   这里只画界面，所有能力都走 window.InfiniteDeskBridge.vpn.*。

   本文件会被**所有**窗口加载（主控制面板 / 桌面磁贴层 / 独立窗格），所以：
     · 窗口 UI 只在 ?popup=vpn 时才建 —— 其它窗口不绑任何 DOM 事件、
       不起任何定时器（这个项目对多窗口内存很敏感）；
     · 磁贴要用的那几个 API（info / toggle / cycleMode / open）与窗口 UI
       完全解耦，在任何窗口都能用。

   合规声明只是一行提示文字：VPN 的使用责任在用户自己，
   应用不做地区限制，也不做「不勾选就不让用」这种拦截。
   ============================================================ */
(function (global) {
  'use strict';

  /* 磁贴点「节点」时想直接落到哪个标签页 —— 跨窗口只能靠本地存储传 */
  const TAB_KEY = 'infinitedesk.vpn.tab';

  const MODES = ['rule', 'global', 'direct'];
  const MODE_LABEL = { rule: '规则', global: '全局', direct: '直连' };

  const esc = s => String(s == null ? '' : s)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;');

  /* 语言判断要防一手：这个文件比 core/app.js 先加载，
     窗口 UI 挂载时 Store.state 可能还没建好（I18N.lang() 会读它），
     读不到就当中文，别让整个窗口起不来。 */
  const en = () => {
    try { return !!(global.I18N && I18N.lang() === 'en-US'); }
    catch (e) { return false; }
  };
  const T = (zh, e) => (en() ? e : zh);
  const toast = (msg, kind) => {
    try { if (global.UI && UI.toast) UI.toast(msg, kind); } catch (e) { /* 忽略 */ }
  };

  /** 主进程桥；没接好时所有调用都优雅失败，不抛异常 */
  const bridge = () => (global.InfiniteDeskBridge && global.InfiniteDeskBridge.vpn) || null;

  /* ---------------- 状态快照（磁贴与窗口共用） ---------------- */
  const Snap = {
    ready: false,        // 主进程桥是否可用
    error: '',
    mode: 'rule',        // rule | global | direct
    node: '',            // 当前节点名
    coreRunning: false,
    corePath: '',
    coreVersion: '',
    activeProfileId: '',
    profiles: [],
    groups: [],
    nodes: [],
    sysProxy: { enabled: false, server: '', bypass: '' },
    up: 0,               // 字节/秒
    down: 0
  };

  /** 磁贴徽章：未就绪 / 未配置 / 已停止 / 运行中 / 已连接 */
  function statusOf(s) {
    if (!s.ready) return { key: 'none', label: T('未就绪', 'Not ready') };
    if (!s.profiles.length) return { key: 'none', label: T('未配置', 'No profile') };
    if (!s.coreRunning) return { key: 'stopped', label: T('已停止', 'Stopped') };
    if (s.activeProfileId) return { key: 'connected', label: T('已连接', 'Connected') };
    return { key: 'running', label: T('运行中', 'Running') };
  }

  const modeLabel = m => MODE_LABEL[m] || MODE_LABEL.rule;

  /* 主进程给的模式大小写不统一（rule / Rule / GLOBAL），统一归一 */
  function normMode(m) {
    const v = String(m == null ? '' : m).toLowerCase();
    if (v === 'global') return 'global';
    if (v === 'direct') return 'direct';
    return 'rule';
  }

  /* ---------------- 桥调用 ---------------- */
  async function call(name, arg) {
    const b = bridge();
    if (!b) return { ok: false, error: T('VPN 功能尚未接入主进程', 'VPN bridge is not wired yet') };
    const fn = b[name];
    if (typeof fn !== 'function') {
      return { ok: false, error: T('主进程未提供 vpn.' + name, 'vpn.' + name + ' is missing') };
    }
    try {
      const r = await fn(arg);
      if (!r) return { ok: false, error: T('主进程无响应', 'No response from main process') };
      if (r.ok === false) {
        return { ok: false, error: r.error || (T('操作失败', 'Operation failed') + ': vpn.' + name) };
      }
      return r;
    } catch (e) {
      return { ok: false, error: String((e && e.message) || e) };
    }
  }

  /* controller 的 /proxies 里挑出当前选中的节点 */
  function pickNow(map) {
    if (!map || typeof map !== 'object') return '';
    /* 优先按界面上的策略组顺序找，组里的 now 就是当前节点 */
    for (const g of Snap.groups || []) {
      const e = map[g && g.name];
      if (e && e.now) return String(e.now);
    }
    const keys = Object.keys(map);
    for (const k of keys) {
      if (k === 'GLOBAL' || k === 'DIRECT' || k === 'REJECT') continue;
      const e = map[k];
      if (e && e.now && e.all) return String(e.now);
    }
    return '';
  }

  /** 拉一次完整状态：state + 流量 + （核心在跑时）当前节点 */
  async function refresh() {
    const st = await call('state');
    if (st && st.ok && st.state) {
      const s = st.state || {};
      Snap.ready = true;
      Snap.error = s.error || '';
      Snap.coreRunning = !!s.coreRunning;
      Snap.corePath = s.corePath || '';
      Snap.coreVersion = s.coreVersion || '';
      Snap.mode = normMode(s.mode);
      Snap.activeProfileId = s.activeProfileId || '';
      Snap.profiles = Array.isArray(s.profiles) ? s.profiles : [];
      Snap.groups = Array.isArray(s.groups) ? s.groups : [];
      Snap.nodes = Array.isArray(s.nodes) ? s.nodes : [];
      if (s.systemProxy) {
        Snap.sysProxy = {
          enabled: !!s.systemProxy.enabled,
          server: s.systemProxy.server || '',
          bypass: s.systemProxy.bypass || ''
        };
      }
    } else if (st && st.error) {
      Snap.error = st.error;
    }

    const tr = await call('traffic');
    if (tr && tr.ok) {
      Snap.up = Number(tr.up) || 0;
      Snap.down = Number(tr.down) || 0;
    }

    /* state 里没有「当前节点」这一项，只能问 controller；
       核心没跑的时候问也白问，就不问了。 */
    if (Snap.coreRunning) {
      const pr = await call('api', { method: 'GET', path: '/proxies' });
      if (pr && pr.ok && pr.data) {
        const map = (pr.data && pr.data.proxies) || pr.data;
        const now = pickNow(map);
        if (now) Snap.node = now;
      }
    }
    return Snap;
  }

  /** 同步取当前快照（磁贴渲染用，不发请求） */
  function info() {
    return {
      ready: Snap.ready,
      error: Snap.error,
      status: statusOf(Snap),
      mode: Snap.mode,
      modeLabel: modeLabel(Snap.mode),
      node: Snap.node,
      coreRunning: Snap.coreRunning,
      corePath: Snap.corePath,
      coreVersion: Snap.coreVersion,
      activeProfileId: Snap.activeProfileId,
      profiles: Snap.profiles,
      groups: Snap.groups,
      nodes: Snap.nodes,
      sysProxy: Snap.sysProxy,
      up: Snap.up,
      down: Snap.down
    };
  }

  /* ---------------- 动作 ---------------- */

  /** 启动 / 停止核心 */
  async function toggle() {
    await refresh();
    if (Snap.coreRunning) {
      const r = await call('coreStop');
      await refresh();
      return r.ok ? { ok: true, running: false } : { ok: false, error: r.error };
    }
    /* 启动前先找一个能用的核心：探测不到就明确告诉用户，别假装启动了 */
    const det = await call('coreDetect');
    const list = (det && det.ok && det.list) || [];
    const exe = list.length ? (list[0].path || '') : '';
    if (!exe) {
      return { ok: false, error: T('没有找到可用的核心（mihomo / clash / v2ray）', 'No core binary found') };
    }
    /* 主进程读哪个字段不确定，两个都带上，值一样 */
    const r = await call('coreStart', { exePath: exe, path: exe });
    await refresh();
    return r.ok ? { ok: true, running: true } : { ok: false, error: r.error };
  }

  /** 规则 → 全局 → 直连 → 规则 */
  async function cycleMode() {
    const next = MODES[(MODES.indexOf(Snap.mode) + 1) % MODES.length];
    return setMode(next);
  }

  async function setMode(mode) {
    const m = normMode(mode);
    const r = await call('setMode', m);
    if (r.ok) Snap.mode = m;
    return r.ok ? { ok: true, mode: m } : { ok: false, error: r.error };
  }

  /** 打开 VPN 独立窗格；tab 可选 'subs' | 'nodes' | 'core' */
  function open(tab) {
    const B = global.InfiniteDeskBridge;
    if (tab) {
      try { localStorage.setItem(TAB_KEY, tab); } catch (e) { /* 忽略 */ }
    }
    if (!B || !B.popup || typeof B.popup.open !== 'function') {
      toast(T('独立窗格需要桌面版主进程', 'Standalone window needs the desktop build'), 'warn');
      return;
    }
    try {
      const p = B.popup.open({ type: 'vpn' });
      if (p && typeof p.then === 'function') {
        p.then(ok => { if (ok === false) toast(T('无法打开 VPN 窗口', 'Cannot open the VPN window'), 'warn'); })
          .catch(() => {});
      }
    } catch (e) {
      toast(T('无法打开 VPN 窗口', 'Cannot open the VPN window'), 'warn');
    }
  }

  async function selectProxy(group, name) {
    const r = await call('selectProxy', { group: group, name: name });
    if (r.ok) Snap.node = name;
    return r;
  }

  async function delay(name, url) {
    return call('delay', url ? { name: name, url: url } : { name: name });
  }

  /* ============================================================
     对外 API（磁贴在任何窗口都能用）
     ============================================================ */
  global.VPN = {
    info,
    refresh,
    toggle,
    cycleMode,
    setMode,
    open,
    selectProxy,
    delay,
    modeLabel,
    statusOf,
    /** 窗口内部用：直接拿快照对象 */
    snapshot: () => Snap
  };

  /* ============================================================
     独立窗格（只有 ?popup=vpn 才走到这里）
     ============================================================ */
  const isVpnWindow = () => {
    try { return new URLSearchParams(location.search).get('popup') === 'vpn'; }
    catch (e) { return false; }
  };
  if (!isVpnWindow()) return;   // 其它窗口到此为止：不建 DOM、不起定时器

  const W = {
    root: null,
    timer: null,      // 状态轮询
    logTimer: null,   // 日志轮询
    tab: 'subs',
    corePath: '',
    delays: {}        // '组|节点' → 延迟文本
  };

  const $w = (s) => W.root.querySelector(s);
  const $$w = (s) => [...W.root.querySelectorAll(s)];

  function fmtTime(ts) {
    if (!ts) return '—';
    const d = new Date(Number(ts));
    if (isNaN(d.getTime())) return '—';
    const p = n => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
  }

  function fmtRate(b) {
    const n = Number(b) || 0;
    if (n < 1024) return n.toFixed(0) + ' B/s';
    if (n < 1048576) return (n / 1024).toFixed(1) + ' KB/s';
    return (n / 1048576).toFixed(2) + ' MB/s';
  }

  function typeLabel(t) {
    const v = String(t || '').toLowerCase();
    if (v === 'url' || v === 'link' || v === 'subscription') return T('订阅', 'Link');
    if (v === 'file' || v === 'local') return T('文件', 'File');
    return t ? String(t) : '—';
  }

  /* ---------------- 渲染 ---------------- */
  function renderProfiles() {
    const box = $w('[data-list="profiles"]');
    if (!box) return;
    const list = Snap.profiles || [];
    if (!list.length) {
      box.innerHTML = `<div class="vpn-empty">
        <svg class="ic"><use href="#i-sub"/></svg>
        <b>${T('还没有配置', 'No profile yet')}</b>
        <small>${T('点上面的「添加订阅链接」或「添加 yml 文件」开始。', 'Add a subscription link or a yml file above to get started.')}</small>
      </div>`;
      return;
    }
    box.innerHTML = list.map(p => {
      const active = p.id === Snap.activeProfileId;
      const isFile = p.type === 'file' || p.type === 'local';
      return `
      <div class="vpn-item${active ? ' is-active' : ''}" data-id="${esc(p.id)}">
        <span class="vpn-item-ic"><svg class="ic"><use href="#i-${isFile ? 'file' : 'sub'}"/></svg></span>
        <div class="vpn-item-main">
          <div class="vpn-item-t">
            <b title="${esc(p.name)}">${esc(p.name)}</b>
            <span class="vpn-chip">${esc(typeLabel(p.type))}</span>
            ${active ? `<span class="vpn-chip on">${T('当前', 'Active')}</span>` : ''}
          </div>
          <div class="vpn-item-s">
            ${T('节点', 'Nodes')} ${p.nodeCount || 0} · ${T('策略组', 'Groups')} ${p.groupCount || 0} ·
            ${T('规则', 'Rules')} ${p.ruleCount || 0} · ${T('更新', 'Updated')} ${esc(fmtTime(p.updatedAt))}
          </div>
          ${p.url ? `<div class="vpn-item-u" title="${esc(p.url)}">${esc(p.url)}</div>` : ''}
        </div>
        <div class="vpn-item-b">
          <button class="vpn-btn sm" data-p="update" data-id="${esc(p.id)}" title="${T('重新拉取这份配置', 'Refresh this profile')}" aria-label="${T('更新', 'Update')}">${T('更新', 'Update')}</button>
          <button class="vpn-btn sm${active ? '' : ' primary'}" data-p="activate" data-id="${esc(p.id)}" title="${T('设为当前使用的配置', 'Use this profile')}" aria-label="${T('设为当前', 'Activate')}">${T('设为当前', 'Activate')}</button>
          <button class="vpn-btn sm danger" data-p="remove" data-id="${esc(p.id)}" title="${T('删除这份配置', 'Delete this profile')}" aria-label="${T('删除', 'Remove')}">${T('删除', 'Remove')}</button>
        </div>
      </div>`;
    }).join('');
  }
  function applyNodeFilter() {
    const inp = $w('#vpnNodeSearch');
    const q = String((inp && inp.value) || '').trim().toLowerCase();
    let shown = 0;
    $$w('.vpn-group').forEach(g => {
      let any = false;
      [...g.querySelectorAll('.vpn-node')].forEach(row => {
        const hit = !q || String(row.dataset.name || '').toLowerCase().includes(q);
        row.hidden = !hit;
        if (hit) { any = true; shown++; }
      });
      g.classList.toggle('vpn-hide', !any);
    });
    const empty = $w('[data-search-empty]');
    if (empty) empty.hidden = !(q && shown === 0);
  }

  function renderGroups() {
    const box = $w('[data-groups]');
    if (!box) return;
    const groups = Snap.groups || [];
    if (!groups.length) {
      box.innerHTML = `<div class="vpn-empty">
        <svg class="ic"><use href="#i-network"/></svg>
        <b>${T('还没有策略组', 'No groups yet')}</b>
        <small>${T('添加订阅并启动核心后，这里会列出可用的策略组与节点。', 'Add a profile and start the core; proxy groups and nodes will appear here.')}</small>
      </div>`;
      applyNodeFilter();
      return;
    }
    const nodeMap = {};
    for (const n of Snap.nodes || []) nodeMap[n && n.name] = n;
    box.innerHTML = groups.map(g => {
      const names = Array.isArray(g.proxies) ? g.proxies : [];
      return `
      <div class="vpn-group">
        <div class="vpn-group-h">
          <span class="vpn-group-ic"><svg class="ic"><use href="#i-network"/></svg></span>
          <b>${esc(g.name)}</b>
          <span class="vpn-chip">${esc(g.type || '')}</span>
          <span class="vpn-group-n">${names.length} ${T('个节点', 'nodes')}</span>
        </div>
        <div class="vpn-nodes">
          ${names.length ? names.map(n => {
            const key = g.name + '|' + n;
            const info2 = nodeMap[n] || {};
            const host = info2.server ? `${esc(info2.server)}:${esc(info2.port)}` : '';
            return `
            <div class="vpn-node${Snap.node === n ? ' on' : ''}" data-group="${esc(g.name)}" data-name="${esc(n)}">
              <i class="vpn-node-dot"></i>
              <span class="vpn-node-n" title="${esc(n)}" role="button" tabindex="0"
                    aria-label="${T('切换到节点', 'Switch to node')} ${esc(n)}">${esc(n)}</span>
              ${host ? `<span class="vpn-node-h">${host}</span>` : ''}
              <span class="vpn-node-d" data-delay="${esc(key)}">${esc(W.delays[key] || '—')}</span>
              <button class="vpn-btn xs" data-delaybtn="${esc(key)}" data-group="${esc(g.name)}" data-name="${esc(n)}"
                      title="${T('测试这个节点的延迟', 'Test latency of this node')}"
                      aria-label="${T('测延迟', 'Test latency')}">${T('测延迟', 'Ping')}</button>
            </div>`;
          }).join('') : `<div class="vpn-empty sm">${T('这个组里没有节点', 'No node in this group')}</div>`}
        </div>
      </div>`;
    }).join('');
    applyNodeFilter();
  }
  function renderCores(list) {
    const box = $w('[data-cores]');
    if (!box) return;
    const cores = list || [];
    if (!cores.length) {
      box.innerHTML = `<div class="vpn-empty sm">${T('没有探测到核心。可以在下面手动填 mihomo / clash 的 exe 路径。', 'No core found. Type the path to a mihomo / clash exe below.')}</div>`;
      return;
    }
    box.innerHTML = cores.map(c => `
      <label class="vpn-core">
        <input type="radio" name="vpncore" value="${esc(c.path)}" ${c.path === W.corePath ? 'checked' : ''}>
        <span class="vpn-core-n">${esc(c.path)}</span>
        <span class="vpn-chip">${esc(c.type || '')}</span>
        ${c.bundled ? `<span class="vpn-chip on">${T('内置', 'Bundled')}</span>` : ''}
        <span class="vpn-chip">${esc(c.version || '')}</span>
      </label>`).join('');
  }

  function renderLogs(lines) {
    const box = $w('[data-logs]');
    if (!box) return;
    const arr = Array.isArray(lines) ? lines : [];
    box.textContent = arr.length ? arr.join('\n') : T('（暂无日志）', '(no logs yet)');
    box.scrollTop = box.scrollHeight;
  }

  function paint() {
    const st = statusOf(Snap);
    const badge = $w('[data-vpn-badge]');
    if (badge) {
      badge.textContent = st.label;
      badge.className = 'vpn-badge ' + st.key;
    }
    const core = $w('[data-vpn-core]');
    if (core) {
      core.textContent = Snap.coreRunning
        ? T('核心运行中', 'Core running')
        : T('核心未运行', 'Core stopped');
      const wrap = core.closest('.vpn-st-core');
      if (wrap) wrap.classList.toggle('on', !!Snap.coreRunning);
    }
    const node = $w('[data-vpn-node]');
    if (node) {
      node.textContent = Snap.node || T('未选择节点', 'No node selected');
      node.title = Snap.node || '';
    }
    const mode = $w('[data-vpn-mode]');
    if (mode) mode.textContent = modeLabel(Snap.mode);
    const sp = $w('[data-sysproxy]');
    if (sp) sp.checked = !!(Snap.sysProxy && Snap.sysProxy.enabled);
    const srv = $w('[data-in="sysserver"]');
    if (srv && !srv.value && Snap.sysProxy && Snap.sysProxy.server) srv.value = Snap.sysProxy.server;
    $$w('[data-mode]').forEach(b => b.classList.toggle('on', b.dataset.mode === Snap.mode));
    const cnt = (k, v) => { const el = $w('[data-vpn-count="' + k + '"]'); if (el) el.textContent = v; };
    cnt('subs', (Snap.profiles || []).length);
    cnt('nodes', (Snap.groups || []).length);
    $$w('.vpn-node').forEach(row => row.classList.toggle('on', row.dataset.name === Snap.node));
  }
  function paintAll() {
    paint();
    renderProfiles();
    renderGroups();
  }

  /* ---------------- 交互 ---------------- */
  async function addProfileUrl() {
    const name = ($w('[data-in="name"]') || {}).value || '';
    const url = (($w('[data-in="url"]') || {}).value || '').trim();
    if (!url) { toast(T('请填写订阅链接', 'Please enter the subscription URL'), 'warn'); return; }
    const r = await call('profileAdd', { name: name.trim() || url, type: 'url', url: url });
    if (!r.ok) { toast(r.error || T('添加失败', 'Failed to add'), 'warn'); return; }
    toast(T('已添加，正在拉取订阅…', 'Added, fetching the subscription…'));
    /* 先更新一次，再让主进程去拉 —— 拉取结果由下一次刷新带回来 */
    const up = await call('profileUpdate', r.id);
    if (!up.ok) toast(up.error || T('订阅拉取失败', 'Failed to fetch the subscription'), 'warn');
    await refresh();
    paintAll();
  }

  async function addProfileFile() {
    const r = await call('pickFile');
    if (!r || !r.ok) { toast(T('没有选择文件', 'No file picked'), 'warn'); return; }
    /* 先解析看看这份配置里有什么，解析不了就直接告诉用户，别把垃圾存进去 */
    const p = await call('parse', r.content);
    if (p && p.ok) {
      toast(T('已识别：', 'Parsed: ') + (p.proxies || []).length + ' ' + T('个节点', 'nodes'));
    }
    const a = await call('profileAdd', {
      name: r.name || 'config.yml',
      type: 'file',
      path: r.path || '',
      content: r.content || ''
    });
    if (!a.ok) { toast(a.error || T('添加失败', 'Failed to add'), 'warn'); return; }
    toast(T('已添加配置', 'Profile added'));
    await refresh();
    paintAll();
  }

  async function doProfileAction(act, id) {
    const p = (Snap.profiles || []).find(x => x.id === id);
    if (act === 'update') {
      const r = await call('profileUpdate', id);
      if (!r.ok) { toast(r.error || T('更新失败', 'Update failed'), 'warn'); return; }
      toast(T('已更新', 'Updated'));
    } else if (act === 'activate') {
      const r = await call('profileActivate', id);
      if (!r.ok) { toast(r.error || T('切换失败', 'Activate failed'), 'warn'); return; }
      toast(T('已设为当前配置', 'Profile activated'));
    } else if (act === 'remove') {
      const ok = await confirmBox(T('删除这份配置？', 'Remove this profile?'), p ? p.name : '');
      if (!ok) return;
      const r = await call('profileRemove', id);
      if (!r.ok) { toast(r.error || T('删除失败', 'Remove failed'), 'warn'); return; }
      toast(T('已删除', 'Removed'));
    }
    await refresh();
    paintAll();
  }

  /* 项目自带的模态确认框（js/core/dialog.js）；没有就退回到直接执行 */
  async function confirmBox(message, title) {
    try {
      if (global.UI && typeof UI.confirm === 'function') {
        return await UI.confirm({ title: title || T('确认', 'Confirm'), message: message });
      }
    } catch (e) { /* 落回默认 */ }
    return true;
  }

  async function startCore() {
    const exe = (($w('[data-in="exe"]') || {}).value || '').trim() || W.corePath;
    if (!exe) { toast(T('请先选择或填写核心路径', 'Pick or type the core path first'), 'warn'); return; }
    const r = await call('coreStart', { exePath: exe, path: exe });
    if (!r.ok) { toast(r.error || T('核心启动失败', 'Failed to start the core'), 'warn'); return; }
    toast(T('核心已启动', 'Core started'));
    await refresh();
    paintAll();
  }

  async function stopCore() {
    const r = await call('coreStop');
    if (!r.ok) { toast(r.error || T('停止失败', 'Failed to stop'), 'warn'); return; }
    toast(T('核心已停止', 'Core stopped'));
    await refresh();
    paintAll();
  }

  async function setSysProxy(on) {
    const server = (($w('[data-in="sysserver"]') || {}).value || '').trim() || '127.0.0.1:7890';
    const r = await call('sysProxySet', { on: !!on, server: server });
    if (!r.ok) {
      toast(r.error || T('系统代理设置失败', 'Failed to set the system proxy'), 'warn');
      paint();
      return;
    }
    if (r.enabled !== undefined) {
      Snap.sysProxy.enabled = !!r.enabled;
      if (r.server) Snap.sysProxy.server = r.server;
    }
    toast(on ? T('系统代理已开启', 'System proxy on') : T('系统代理已关闭', 'System proxy off'));
    paint();
  }

  async function testDelay(group, name, key, btn) {
    if (btn) btn.disabled = true;
    const el = W.root.querySelector(`[data-delay="${cssEsc(key)}"]`);
    if (el) el.textContent = T('测试中…', 'testing…');
    const r = await call('delay', { name: name });
    let txt;
    if (!r.ok) txt = T('失败', 'failed');
    else {
      const d = Number(r.delay);
      txt = (!isFinite(d) || d <= 0 || d > 9999) ? T('超时', 'timeout') : (Math.round(d) + ' ms');
    }
    W.delays[key] = txt;
    if (el) el.textContent = txt;
    if (btn) btn.disabled = false;
  }

  /* CSS.escape 不一定都有，退一步用属性选择器转义 */
  function cssEsc(s) {
    try { if (global.CSS && CSS.escape) return CSS.escape(s); } catch (e) { /* 忽略 */ }
    return String(s).replace(/["\\]/g, '\\$&');
  }

  const TAB_TITLE = () => ({
    subs: T('订阅与配置', 'Profiles'),
    nodes: T('节点与策略组', 'Nodes & groups'),
    core: T('核心与代理', 'Core & proxy')
  });

  function setTab(tab) {
    W.tab = tab;
    $$w('[data-tab]').forEach(b => b.classList.toggle('on', b.dataset.tab === tab));
    $$w('[data-pane]').forEach(p => { p.hidden = p.dataset.pane !== tab; });
    const crumb = $w('[data-vpn-crumb]');
    if (crumb) crumb.textContent = TAB_TITLE()[tab] || '';
    const main = $w('.vpn-main');
    if (main) main.scrollTop = 0;
  }


  /* ---------------- 轮询 ---------------- */
  function startPoll() {
    stopPoll();
    W.timer = setInterval(async () => {
      if (document.hidden) return;
      await refresh();
      paintAll();
    }, 3000);
  }
  function stopPoll() {
    if (W.timer) { clearInterval(W.timer); W.timer = null; }
    if (W.logTimer) { clearInterval(W.logTimer); W.logTimer = null; }
  }

  async function pullLogs() {
    const r = await call('coreLogs');
    if (r && r.ok) renderLogs(r.lines || []);
  }

  /* ---------------- 挂载 ---------------- */
  function mount() {
    const root = document.createElement('div');
    root.className = 'vpn-win';
    root.id = 'vpnwin';
    root.innerHTML = `
      <aside class="vpn-side">
        <div class="vpn-brand">
          <span class="vpn-brand-ic"><svg class="ic"><use href="#i-shield"/></svg></span>
          <div class="vpn-brand-t"><b>${T('网络 VPN', 'Network VPN')}</b><small>Network VPN</small></div>
        </div>

        <div class="vpn-st">
          <div class="vpn-st-top">
            <span class="vpn-badge none" data-vpn-badge>${T('未就绪', 'Not ready')}</span>
            <span class="vpn-st-core"><i></i><span data-vpn-core>${T('核心未运行', 'Core stopped')}</span></span>
          </div>
          <div class="vpn-st-grid">
            <div><small>${T('模式', 'Mode')}</small><b data-vpn-mode>${T('规则', 'Rule')}</b></div>
            <div><small>${T('节点', 'Node')}</small><b data-vpn-node>${T('未选择节点', 'No node selected')}</b></div>
          </div>
        </div>

        <nav class="vpn-tabs" role="tablist">
          <button class="vpn-tab on" data-tab="subs" role="tab" title="${T('订阅与配置', 'Subscriptions and profiles')}" aria-label="${T('订阅与配置', 'Profiles')}">
            <svg class="ic"><use href="#i-sub"/></svg><span>${T('订阅与配置', 'Profiles')}</span><em data-vpn-count="subs">0</em>
          </button>
          <button class="vpn-tab" data-tab="nodes" role="tab" title="${T('节点与策略组', 'Nodes and proxy groups')}" aria-label="${T('节点与策略组', 'Nodes')}">
            <svg class="ic"><use href="#i-network"/></svg><span>${T('节点与策略组', 'Nodes & groups')}</span><em data-vpn-count="nodes">0</em>
          </button>
          <button class="vpn-tab" data-tab="core" role="tab" title="${T('核心与系统代理', 'Core and system proxy')}" aria-label="${T('核心与代理', 'Core & proxy')}">
            <svg class="ic"><use href="#i-sliders"/></svg><span>${T('核心与代理', 'Core & proxy')}</span>
          </button>
        </nav>

        <div class="vpn-side-note">${T('配置只保存在这台电脑 · 支持内置内核与本机 mihomo / clash', 'Profiles stay on this PC · Built-in and local mihomo / clash supported')}</div>
      </aside>

      <section class="vpn-content">
        <header class="vpn-head">
          <div class="vpn-crumb">
            <i></i><span>${T('网络 VPN', 'Network VPN')}</span><span class="vpn-crumb-sep">/</span><b data-vpn-crumb>${T('订阅与配置', 'Profiles')}</b>
          </div>
          <p class="vpn-note">${T('本功能仅用于在合法授权的网络环境中访问资源，使用者须自行确保使用方式符合当地法律法规与网络服务条款。',
            'This feature is for accessing resources in legally authorized network environments only; users are responsible for compliance with local laws and service terms.')}</p>
        </header>

        <div class="vpn-main">
          <section class="vpn-pane" data-pane="subs">
            <div class="vpn-pane-head">
              <div>
                <h1>${T('订阅与配置', 'Profiles')}</h1>
                <p>${T('管理订阅链接与本地 yml 配置，一键切换当前使用的那一份。', 'Manage subscription links and local yml profiles; switch the active one in one click.')}</p>
              </div>
              <div class="vpn-btns">
                <button class="vpn-btn primary" data-add="url" title="${T('用订阅链接添加一份配置', 'Add a profile from a subscription URL')}" aria-label="${T('添加订阅链接', 'Add subscription link')}">
                  <svg class="ic"><use href="#i-plus"/></svg>${T('添加订阅链接', 'Add subscription link')}
                </button>
                <button class="vpn-btn" data-add="file" title="${T('从本地 yml 文件添加配置', 'Add a profile from a local yml file')}" aria-label="${T('添加 yml 文件', 'Add yml file')}">
                  <svg class="ic"><use href="#i-file"/></svg>${T('添加 yml 文件', 'Add yml file')}
                </button>
              </div>
            </div>

            <div class="vpn-form" data-form="url" hidden>
              <div class="vpn-form-row">
                <input class="vpn-in" data-in="name" type="text" spellcheck="false" autocomplete="off"
                       placeholder="${T('名称（可留空）', 'Name (optional)')}" title="${T('这条订阅的名称', 'Name of this subscription')}" aria-label="${T('名称', 'Name')}">
                <input class="vpn-in grow" data-in="url" type="text" spellcheck="false" autocomplete="off"
                       placeholder="https://…" title="${T('订阅链接', 'Subscription URL')}" aria-label="${T('订阅链接', 'Subscription URL')}">
              </div>
              <div class="vpn-form-actions">
                <button class="vpn-btn primary" data-form-ok="url" title="${T('添加这条订阅', 'Add this subscription')}" aria-label="${T('添加', 'Add')}">
                  <svg class="ic"><use href="#i-check"/></svg>${T('添加', 'Add')}
                </button>
                <button class="vpn-btn ghost" data-form-cancel="url" title="${T('取消', 'Cancel')}" aria-label="${T('取消', 'Cancel')}">${T('取消', 'Cancel')}</button>
              </div>
            </div>

            <div class="vpn-list" data-list="profiles"></div>
          </section>

          <section class="vpn-pane" data-pane="nodes" hidden>
            <div class="vpn-pane-head">
              <div>
                <h1>${T('节点与策略组', 'Nodes & proxy groups')}</h1>
                <p>${T('点节点名即可切换；点「测延迟」查看当前网络下的响应。', 'Click a node to switch; use Ping to measure its latency.')}</p>
              </div>
              <label class="vpn-search">
                <svg class="ic"><use href="#i-search"/></svg>
                <input class="vpn-in" id="vpnNodeSearch" type="text" spellcheck="false" autocomplete="off"
                       placeholder="${T('搜索节点…', 'Search nodes…')}" aria-label="${T('搜索节点', 'Search nodes')}">
              </label>
            </div>
            <div class="vpn-groups" data-groups></div>
            <div class="vpn-empty vpn-search-empty" data-search-empty hidden>
              <b>${T('没有匹配的节点', 'No matching node')}</b>
              <small>${T('换个关键词试试。', 'Try another keyword.')}</small>
            </div>
          </section>

          <section class="vpn-pane" data-pane="core" hidden>
            <div class="vpn-pane-head">
              <div>
                <h1>${T('核心与代理', 'Core & system proxy')}</h1>
                <p>${T('选择或填写代理内核路径，并决定是否接管 Windows 系统代理。', 'Choose the proxy core and decide whether to route the Windows system proxy through it.')}</p>
              </div>
            </div>

            <div class="vpn-core-grid">
              <div class="vpn-card">
                <div class="vpn-card-h">
                  <span class="vpn-card-ic"><svg class="ic"><use href="#i-bolt"/></svg></span>
                  <div><b>${T('代理核心', 'Proxy core')}</b><small>${T('内置 mihomo 自动识别，也可使用本机已装内核', 'Bundled mihomo is detected automatically; local cores work too')}</small></div>
                </div>
                <div class="vpn-cores" data-cores></div>
                <div class="vpn-core-path">
                  <input class="vpn-in grow" data-in="exe" type="text" spellcheck="false" autocomplete="off"
                         placeholder="${T('手动填写核心 exe 路径', 'Path to the core executable')}"
                         title="${T('核心 exe 的完整路径', 'Full path of the core executable')}" aria-label="${T('核心路径', 'Core path')}">
                  <button class="vpn-btn primary" data-core="start" title="${T('启动核心', 'Start the core')}" aria-label="${T('启动核心', 'Start core')}">
                    <svg class="ic"><use href="#i-play"/></svg>${T('启动核心', 'Start core')}
                  </button>
                  <button class="vpn-btn" data-core="stop" title="${T('停止核心', 'Stop the core')}" aria-label="${T('停止核心', 'Stop core')}">
                    <svg class="ic"><use href="#i-stop"/></svg>${T('停止核心', 'Stop core')}
                  </button>
                </div>
              </div>

              <div class="vpn-card">
                <div class="vpn-card-h">
                  <span class="vpn-card-ic"><svg class="ic"><use href="#i-network"/></svg></span>
                  <div><b>${T('系统代理', 'System proxy')}</b><small>${T('开启后系统流量经本地代理端口转发', 'Route system traffic through the local proxy port')}</small></div>
                </div>
                <label class="vpn-switch-row" title="${T('让系统流量走本地代理端口', 'Route system traffic through the local proxy port')}">
                  <span><b>${T('启用系统代理', 'Enable system proxy')}</b><small>${T('写入 Windows 代理设置，可随时关闭', 'Writes the Windows proxy setting; turn off anytime')}</small></span>
                  <span class="vpn-switch"><input type="checkbox" data-sysproxy aria-label="${T('系统代理开关', 'System proxy switch')}"><i></i></span>
                </label>
                <div class="vpn-field">
                  <label for="vpnSysServer">${T('代理服务器地址', 'Proxy server address')}</label>
                  <input class="vpn-in" id="vpnSysServer" data-in="sysserver" type="text" spellcheck="false" autocomplete="off"
                         value="127.0.0.1:7890" placeholder="127.0.0.1:7890"
                         title="${T('代理服务器地址', 'Proxy server address')}" aria-label="${T('代理服务器', 'Proxy server')}">
                </div>
              </div>
            </div>

            <div class="vpn-card vpn-card-log">
              <div class="vpn-card-h">
                <span class="vpn-card-ic"><svg class="ic"><use href="#i-code"/></svg></span>
                <div><b>${T('核心日志', 'Core log')}</b><small>${T('核心运行时实时刷新最近输出', 'Live tail while the core is running')}</small></div>
              </div>
              <pre class="vpn-logs" data-logs aria-label="${T('核心日志', 'Core log')}"></pre>
            </div>
          </section>
        </div>

        <footer class="vpn-foot">
          <div class="vpn-modes" role="group">
            <span class="vpn-lbl">${T('代理模式', 'Proxy mode')}</span>
            <div class="vpn-seg">
              <button class="vpn-btn sm" data-mode="rule" title="${T('按规则分流', 'Route by rules')}" aria-label="${T('规则模式', 'Rule mode')}">${T('规则', 'Rule')}</button>
              <button class="vpn-btn sm" data-mode="global" title="${T('全部走代理', 'Route everything through the proxy')}" aria-label="${T('全局模式', 'Global mode')}">${T('全局', 'Global')}</button>
              <button class="vpn-btn sm" data-mode="direct" title="${T('全部直连', 'Route everything directly')}" aria-label="${T('直连模式', 'Direct mode')}">${T('直连', 'Direct')}</button>
            </div>
          </div>
          <div class="vpn-meta">
            <span>${T('内核控制器', 'Controller')} <b>127.0.0.1:9097</b></span>
            <span class="vpn-meta-sep"></span>
            <span>${T('修改即时生效', 'Changes apply instantly')}</span>
          </div>
        </footer>
      </section>
    `;

    document.body.appendChild(root);
    W.root = root;

    /* 事件全部绑在这一棵树上 */
    root.addEventListener('click', async e => {
      const tabBtn = e.target.closest('[data-tab]');
      if (tabBtn) { setTab(tabBtn.dataset.tab); return; }

      const addBtn = e.target.closest('[data-add]');
      if (addBtn) {
        if (addBtn.dataset.add === 'url') {
          const form = $w('[data-form="url"]');
          if (form) form.hidden = !form.hidden;
          const inp = $w('[data-in="url"]');
          if (inp && !form.hidden) inp.focus();
        } else {
          await addProfileFile();
        }
        return;
      }

      if (e.target.closest('[data-form-ok="url"]')) { await addProfileUrl(); return; }
      if (e.target.closest('[data-form-cancel="url"]')) {
        const form = $w('[data-form="url"]');
        if (form) form.hidden = true;
        return;
      }

      const pb = e.target.closest('[data-p]');
      if (pb) { await doProfileAction(pb.dataset.p, pb.dataset.id); return; }

      const delayBtn = e.target.closest('[data-delaybtn]');
      if (delayBtn) {
        await testDelay(delayBtn.dataset.group, delayBtn.dataset.name, delayBtn.dataset.delaybtn, delayBtn);
        return;
      }

      /* 点节点名 → 切到该节点 */
      const nodeEl = e.target.closest('.vpn-node-n');
      if (nodeEl) {
        const row = nodeEl.closest('.vpn-node');
        const r = await call('selectProxy', { group: row.dataset.group, name: row.dataset.name });
        if (!r.ok) { toast(r.error || T('切换节点失败', 'Failed to switch node'), 'warn'); return; }
        Snap.node = row.dataset.name;
        toast(T('已切换到', 'Switched to') + ' ' + row.dataset.name);
        paint();
        return;
      }

      const coreBtn = e.target.closest('[data-core]');
      if (coreBtn) {
        if (coreBtn.dataset.core === 'start') await startCore();
        else await stopCore();
        return;
      }

      const modeBtn = e.target.closest('[data-mode]');
      if (modeBtn) {
        const r = await setMode(modeBtn.dataset.mode);
        if (!r.ok) { toast(r.error || T('切换模式失败', 'Failed to switch mode'), 'warn'); return; }
        paint();
        return;
      }
    });

    /* 核心路径输入框 */
    root.addEventListener('change', e => {
      const radio = e.target.closest('input[name="vpncore"]');
      if (radio) {
        W.corePath = radio.value;
        const inp = $w('[data-in="exe"]');
        if (inp) inp.value = radio.value;
      }
    });

    /* 系统代理开关 */
    root.addEventListener('change', e => {
      if (e.target.matches('[data-sysproxy]')) fire(setSysProxy(e.target.checked));
    });

    /* 节点搜索：本地即时过滤策略组列表 */
    const search = $w('#vpnNodeSearch');
    if (search) search.addEventListener('input', applyNodeFilter);

    /* 离开窗口时把定时器收掉，别让渲染进程一直挂着 */
    window.addEventListener('beforeunload', stopPoll);
  }

  /* change 事件里的异步调用不能直接 await（事件处理器不是 async），
     包一层避免未处理的 rejection */
  function fire(p) {
    try { const r = p && p.then ? p : Promise.resolve(p); if (r && r.catch) r.catch(() => {}); }
    catch (e) { /* 忽略 */ }
  }

  /* ---------------- 启动 ---------------- */
  function boot() {
    mount();

    /* 磁贴点「节点」按钮时传过来的目标标签页 */
    let want = '';
    try {
      want = localStorage.getItem(TAB_KEY) || '';
      if (want) localStorage.removeItem(TAB_KEY);
    } catch (e) { /* 忽略 */ }
    setTab(['subs', 'nodes', 'core'].includes(want) ? want : 'subs');

    refresh().then(() => {
      paintAll();
      /* 核心列表 */
      return call('coreDetect').then(r => {
        if (r && r.ok) {
          const list = r.list || [];
          renderCores(list);
          if (list.length) {
            W.corePath = list[0].path || '';
            const inp = $w('[data-in="exe"]');
            if (inp) inp.value = W.corePath;
          }
        }
      });
    }).catch(() => {});

    /* 系统代理开关的初值 */
    call('sysProxyGet').then(r => {
      if (r && r.ok) {
        Snap.sysProxy = { enabled: !!r.enabled, server: r.server || '', bypass: r.bypass || '' };
        paint();
      }
    }).catch(() => {});

    startPoll();

    /* 日志只在核心运行时才拉 —— 核心没跑的时候轮询日志纯属浪费 */
    const logTick = async () => {
      if (document.hidden) return;
      if (Snap.coreRunning) await pullLogs();
      else renderLogs([]);
    };
    W.logTimer = setInterval(logTick, 2000);
  }

  if (document.readyState === 'loading') {
    /* 推迟一拍再挂载：core/app.js 的 boot 在 DOMContentLoaded 里跑
       Store.load()，本文件的 boot 注册得更早，直接跑会读到还没初始化的
       Store.state。等它跑完再动窗口。 */
    document.addEventListener('DOMContentLoaded', () => {
      setTimeout(() => { try { boot(); } catch (e) { /* 忽略 */ } }, 0);
    });
  } else {
    setTimeout(() => { try { boot(); } catch (e) { /* 忽略 */ } }, 0);
  }
})(window);
