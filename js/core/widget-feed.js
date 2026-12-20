/* ============================================================
   widget-feed.js — 小组件数据采集（渲染进程）
   ------------------------------------------------------------
   Windows 小组件板的提供程序是**独立进程**，拿不到本进程的状态。
   所以这里把磁贴的真实数据采集成一份快照，经 IPC 交给主进程，
   主进程再写成共享 JSON 文件（widget-data.json），
   提供程序按需读取。

   快照结构（与 native/widget-provider/DataChannel.cs 严格对应）：
     {
       now:      { clock, dateText, ts }
       lang:     'zh-CN' | 'en-US'
       weather:  { city, temp, feels, text, code, unit, source, hourly[] }
       sys:      { cpu, memTotal, memUsed, cpuCores }
       notes:    [ { id, text } ]
       music:    { title, artist, album, playing }
       quick:    { items: [ { id, name, on } ] }
       calendar: { month, days: [ { day, today, out } ] }
     }

   温度在采集时就换算好（W.conv）—— 单位只有一处真源：settings.wUnit。
   ============================================================ */
(function (global) {
  'use strict';

  const B = global.InfiniteDeskBridge;
  const api = B && B.widgetBoard ? B.widgetBoard : null;

  /* ---------------- WMO 码 → 描述 ----------------
     磁贴里的 Weather.text() 只有中文一列，英文界面下小组件也得有自己的
     英文描述，否则会出现「中文磁贴 + 英文小组件」的割裂。 */
  const WMO_EN = {
    0: 'Clear', 1: 'Mostly clear', 2: 'Partly cloudy', 3: 'Overcast',
    45: 'Fog', 48: 'Rime fog',
    51: 'Light drizzle', 53: 'Drizzle', 55: 'Heavy drizzle',
    56: 'Freezing drizzle', 57: 'Freezing drizzle',
    61: 'Light rain', 63: 'Rain', 65: 'Heavy rain',
    66: 'Freezing rain', 67: 'Freezing rain',
    71: 'Light snow', 73: 'Snow', 75: 'Heavy snow', 77: 'Snow grains',
    80: 'Light showers', 81: 'Showers', 82: 'Heavy showers',
    85: 'Snow showers', 86: 'Heavy snow showers',
    95: 'Thunderstorm', 96: 'Thunderstorm with hail', 99: 'Severe thunderstorm'
  };

  function isEn() {
    return global.I18N && typeof I18N.lang === 'function' && I18N.lang() === 'en-US';
  }

  /* ---------------- 天气 ---------------- */
  function collectWeather() {
    const W = global.Weather;
    const st = W ? W.state : null;
    if (!st) return null;
    const F = W && typeof W.unit === 'function' && W.unit() === 'F';
    const conv = (W && typeof W.conv === 'function')
      ? (v => W.conv(v))
      : (v => (v == null ? null : Math.round(v)));

    let text = '';
    if (W && typeof W.text === 'function') text = W.text();
    if (isEn()) {
      /* 英文界面用本地 WMO 码表；拿不到就退回中文原文 */
      text = (st.code != null && WMO_EN[st.code]) ? WMO_EN[st.code] : text;
    }

    return {
      city: st.city || '',
      temp: conv(st.temp),
      feels: conv(st.feels),
      text: text || '',
      code: st.code,
      unit: F ? 'F' : 'C',
      source: st.source || 'none',
      hourly: (Array.isArray(st.hourly) ? st.hourly : []).slice(0, 4).map(h => ({
        hour: h.hour,
        temp: conv(h.temp),
        code: h.code
      }))
    };
  }

  /* ---------------- 系统 ---------------- */
  function collectSys() {
    const S = global.SysStats;
    const st = S ? S.last : null;
    if (!st) return null;
    return {
      cpu: typeof st.cpu === 'number' ? st.cpu : null,
      cpuCores: st.cpuCores || 0,
      memTotal: st.memTotal || 0,
      memUsed: st.memUsed || 0
    };
  }

  /* ---------------- 便签 ---------------- */
  function collectNotes() {
    try {
      const ns = global.Store && typeof Store.notes === 'function' ? Store.notes() : [];
      return (Array.isArray(ns) ? ns : [])
        .filter(n => n && n.text && String(n.text).trim())
        .map(n => ({ id: n.id, text: String(n.text) }));
    } catch (e) {
      return [];
    }
  }

  /* ---------------- 音乐 ---------------- */
  function collectMusic() {
    const P = global.Player;
    if (!P || typeof P.currentTrack !== 'function') return null;
    let tr = null;
    try { tr = P.currentTrack(); } catch (e) { tr = null; }
    if (!tr) return { title: '', artist: '', album: '', playing: false };
    return {
      title: tr.song || '',
      artist: tr.artist || (tr.sys ? (tr.app || '') : ''),
      album: tr.album || '',
      /* Player.playing 只反映本地音频；系统会话在播时用 sys 标志 */
      playing: !!(tr.sys || P.playing)
    };
  }

  /* ---------------- 快捷开关 ----------------
     名字与顺序跟 tiles/quick/tile.js 的 QUICK 表一致，
     状态从 quick 磁贴定义的 states() 拿（那是唯一的真源）。 */
  const QUICK_KEYS = [
    { k: 'dark', n: '深色模式' },
    { k: 'tb', n: '透明任务栏' },
    { k: 'focus', n: '专注模式' },
    { k: 'wifi', n: 'Wi-Fi' },
    { k: 'bt', n: '蓝牙' },
    { k: 'night', n: '夜间护眼' },
    { k: 'hideicons', n: '隐藏桌面图标' },
    { k: 'ext', n: '显示扩展名' },
    { k: 'ctx', n: '磁贴层右键' }
  ];

  function collectQuick() {
    const defs = global.TileKit && global.TileKit.defs ? global.TileKit.defs : null;
    const q = defs ? defs.quick : null;
    let st = null;
    try { if (q && typeof q.states === 'function') st = q.states(); } catch (e) { st = null; }
    if (!st) return { items: [] };
    const en = isEn();
    const items = QUICK_KEYS.map(x => ({
      id: x.k,
      /* 英文词典里没有这几个词条，英文界面下直接显示原文 */
      name: en ? x.n : (global.I18N && I18N.t ? I18N.t(x.n) : x.n),
      on: !!st[x.k]
    }));
    return { items };
  }

  /* ---------------- 日历 ----------------
     月历是纯本地日期计算，自己算一份 42 格（含上下月补位）。
     跨天时网格会过期，所以采集时按当天重算。 */
  function collectCalendar() {
    const now = new Date();
    const y = now.getFullYear();
    const m = now.getMonth() + 1;
    const first = new Date(y, m - 1, 1);
    const startDow = first.getDay();
    const days = new Date(y, m, 0).getDate();
    const prevDays = new Date(y, m - 1, 0).getDate();

    const cells = [];
    for (let i = startDow - 1; i >= 0; i--) {
      cells.push({ day: prevDays - i, out: true, today: false });
    }
    for (let d = 1; d <= days; d++) {
      cells.push({ day: d, out: false, today: d === now.getDate() });
    }
    const tail = (7 - ((startDow + days) % 7)) % 7;
    for (let i = 1; i <= tail; i++) {
      cells.push({ day: i, out: true, today: false });
    }
    /* 补齐到整 6 行，卡片网格才不会参差 */
    while (cells.length < 42) cells.push({ day: 0, out: true, today: false });

    return {
      month: y + '-' + String(m).padStart(2, '0'),
      days: cells
    };
  }

  /* ---------------- 时钟 ---------------- */
  function collectNow() {
    const now = new Date();
    const pad = n => String(n).padStart(2, '0');
    const en = isEn();
    const dateText = en
      ? now.toLocaleDateString('en-US', { month: 'short', day: 'numeric', weekday: 'short' })
      : (now.getMonth() + 1) + '月' + now.getDate() + '日 周' + ['日', '一', '二', '三', '四', '五', '六'][now.getDay()];
    return {
      clock: pad(now.getHours()) + ':' + pad(now.getMinutes()),
      dateText,
      ts: now.getTime()
    };
  }

  /* ---------------- 勾选状态 ----------------
     用户在设置页勾选的小组件 key 存在 Store.settings.wboard；
     null = 从未设置过（提供程序视为全部启用）。 */
  function savedSelection() {
    try {
      const v = global.Store && Store.state && Store.state.settings
        ? Store.state.settings.wboard : null;
      return Array.isArray(v) ? v.slice() : null;
    } catch (e) {
      return null;
    }
  }

  /* ---------------- 快照 ---------------- */
  function snapshot() {
    return {
      now: collectNow(),
      lang: isEn() ? 'en-US' : 'zh-CN',
      enabled: savedSelection(),
      weather: collectWeather(),
      sys: collectSys(),
      notes: collectNotes(),
      music: collectMusic(),
      quick: collectQuick(),
      calendar: collectCalendar()
    };
  }

  /* ---------------- 推送 ---------------- */
  const Feed = {
    snapshot,

    /** 定时推送是不是在跑（别的模块靠它判断「要不要为了小组件板多干点活」） */
    isActive() { return !!this._t; },

    /** 把当前快照推给主进程（主进程写进共享 JSON，提供程序读） */
    push(enabled) {
      if (!api || typeof api.data !== 'function') return Promise.resolve(false);
      try {
        const snap = snapshot();
        if (Array.isArray(enabled)) snap.enabled = enabled.slice();
        return Promise.resolve(api.data(snap)).then(() => {
          /* 推成功就说明小组件板真的在用 → 把定时推送也开起来。
             （以前这张表是无条件开的，现在按需开：没启用小组件板时
              主进程那边根本没有数据文件可写，采快照只是白费。） */
          if (!this._started) this.start(this._interval || 30000);
          return true;
        }).catch(() => false);
      } catch (e) {
        return Promise.resolve(false);
      }
    },

    /** 启动定时推送；另有 8 秒变化检测，天气/便签/音乐一变就立刻推。
        天气变化 / 便签改动 / 音乐换歌都应触发一次立即推送。 */
    start(intervalMs) {
      if (!api) return;
      this.stop();
      this._interval = intervalMs || 30000;
      this._started = true;
      const push = () => this.push();
      this._t = setInterval(push, this._interval);
      /* 启动后先推一次，别等第一个周期 */
      setTimeout(push, 1500);
      /* 变化检测：只看内容签名（不含 updatedAt），有变化才推，省 IPC */
      let lastSig = '';
      this._w = setInterval(() => {
        try {
          const s = snapshot();
          const sig = JSON.stringify(s);
          if (sig !== lastSig) { lastSig = sig; push(); }
        } catch (e) { /* 忽略 */ }
      }, 8000);
      /* 页面切回来时补一次（挂起期间磁贴数据可能已变） */
      document.addEventListener('visibilitychange', () => {
        if (!document.hidden) push();
      });
      /* 小组件板要的是「现在在放什么」→ 音乐磁贴那边要开始轮询了 */
      if (global.Player && typeof global.Player.recheck === 'function') {
        try { global.Player.recheck(); } catch (e) { /* 忽略 */ }
      }
    },

    /** 只有小组件板真的在用时才开定时推送：
        主进程侧 enabled 非空（用户点过「同步小组件数据」）或数据文件已存在。
        没启用时一个定时器都不起。 */
    startIfEnabled(intervalMs) {
      if (!api || typeof api.status !== 'function') return Promise.resolve(false);
      if (this._t) return Promise.resolve(true);
      return Promise.resolve(api.status()).then(st => {
        const on = !!(st && (st.enabled || st.written));
        if (on) this.start(intervalMs);
        return on;
      }).catch(() => false);
    },

    stop() {
      if (this._t) { clearInterval(this._t); this._t = null; }
      if (this._w) { clearInterval(this._w); this._w = null; }
      this._started = false;
    }
  };

  global.WidgetFeed = Feed;
})(window);
