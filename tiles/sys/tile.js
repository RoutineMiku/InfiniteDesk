/* ============================================================
   sys 磁贴 —— 渲染与交互
   新增/修改磁贴请看同目录 README.md
   ============================================================ */
(function () {
  'use strict';

  const global = window;

  const { $, $$, fmtSize, toast } = UI;
  const { head, kindIcon, sortFolder, downloadItem, ymOf, WEEK_ZH, WEEK_EN } = TileKit;

/* ---------------- 系统监控 ----------------
   以前这里是 Math.random() 造的假环 + 写死的 38% 内存 —— 看着像监控，
   其实跟本机一点关系都没有。现在走真实采样：
     · CPU  : 主进程用 Node 的 os.cpus() 差分算占用率
     · 内存 : os.totalmem() / os.freemem()
   取不到（比如浏览器里）就明确显示「不可用」，不再编数字。 */
  const C = 2 * Math.PI * 22;

  const sys = {
    label: '系统监控', icon: '#i-cpu', w: 1, h: 1,

    render() {
      const st = SysStats.last;
      const cpu = st && typeof st.cpu === 'number' ? st.cpu : null;
      const mem = st && st.memTotal ? Math.round((st.memUsed / st.memTotal) * 100) : null;
      return `
        <div class="ring-wrap">
          <svg width="54" height="54" viewBox="0 0 54 54">
            <circle class="ring-bg" cx="27" cy="27" r="22" fill="none" stroke-width="4.5"/>
            <circle class="ring-fg" data-ring cx="27" cy="27" r="22" fill="none" stroke-width="4.5"
                    stroke-dasharray="${C.toFixed(1)}" stroke-dashoffset="${(C * (1 - (cpu || 0) / 100)).toFixed(1)}"/>
          </svg>
          <span class="ring-txt" data-sys-val>${cpu === null ? '--' : cpu + '%'}</span>
        </div>
        <div class="sys-sub">CPU · 内存 <b data-sys-mem>${mem === null ? '--' : mem + '%'}</b></div>`;
    },

    bind(el) {
      const rate = Math.max(1, +Store.state.settings.sysRate || 3) * 1000;
      const paint = st => {
        if (!st) return;
        const ring = $('[data-ring]', el), txt = $('[data-sys-val]', el), mem = $('[data-sys-mem]', el);
        if (ring && typeof st.cpu === 'number') {
          ring.setAttribute('stroke-dashoffset', (C * (1 - st.cpu / 100)).toFixed(1));
        }
        if (txt && typeof st.cpu === 'number') txt.textContent = st.cpu + '%';
        if (mem && st.memTotal) {
          mem.textContent = Math.round((st.memUsed / st.memTotal) * 100) + '%';
        }
      };

      /* 先把上次采到的值画出来（切回窗口时不用等） */
      paint(SysStats.last);

      const timer = setInterval(async () => {
        if (!el.isConnected) { clearInterval(timer); SysStats.stop(); return; }
        const st = await SysStats.sample();
        paint(st);
      }, rate);
      /* 立刻采一次 */
      SysStats.sample().then(paint);
    }
  };

  /* 全局共享一份采样器：多个系统监控磁贴不会各自开一堆轮询 */
  const SysStats = {
    last: null,
    _timer: null,
    _inflight: false,

    async sample() {
      if (this._inflight) return this.last;
      const B = global.InfiniteDeskBridge;
      if (!B || !B.system || typeof B.system.stats !== 'function') return this.last;
      this._inflight = true;
      try {
        const r = await B.system.stats();
        if (r && r.ok) { this.last = r; return r; }
        return this.last;
      } catch (e) {
        return this.last;
      } finally {
        this._inflight = false;
      }
    },

    stop() { /* 采样由各磁贴自己的定时器驱动，这里只留接口 */ }
  };
  global.SysStats = SysStats;

  TileKit.define('sys', sys);
})();
