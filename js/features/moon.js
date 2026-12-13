/* ============================================================
   moon.js — 月相计算与绘制（纯本地天文近似算法，无第三方数据）
   以 2000-01-06 18:14 UTC 的新月为基准，朔望月 29.530588853 天
   ============================================================ */
(function (global) {
  'use strict';

  const SYN = 29.530588853;
  const REF = Date.UTC(2000, 0, 6, 18, 14, 0);

  /* 八个相位：中文名 / 英文名 */
  const NAMES = [
    ['新月', 'New Moon'],
    ['娥眉月', 'Waxing Crescent'],
    ['上弦月', 'First Quarter'],
    ['盈凸月', 'Waxing Gibbous'],
    ['满月', 'Full Moon'],
    ['亏凸月', 'Waning Gibbous'],
    ['下弦月', 'Last Quarter'],
    ['残月', 'Waning Crescent']
  ];

  const DAY = 864e5;

  function phase(date) {
    const d = date instanceof Date ? date : new Date(date);
    const days = (d.getTime() - REF) / DAY;
    const age = ((days % SYN) + SYN) % SYN;
    const p = age / SYN;                       // 0 = 新月, .5 = 满月
    const illum = (1 - Math.cos(2 * Math.PI * p)) / 2;
    const idx = Math.round(p * 8) % 8;
    return {
      age, p, illum, idx,
      zh: NAMES[idx][0], en: NAMES[idx][1],
      waxing: p < 0.5,
      /* 距下次满月 / 新月（天） */
      toFull: ((0.5 - p + 1) % 1) * SYN,
      toNew: ((1 - p) % 1) * SYN
    };
  }

  /**
   * 生成月相 SVG
   * @param {Date} date  日期
   * @param {number} size 像素尺寸
   */
  function svg(date, size) {
    const ph = phase(date);
    const R = 10;
    /* 用与朔望周期同步的余弦决定明暗界线椭圆的短半轴 */
    const p = ph.waxing ? ph.p : 1 - ph.p;
    const c = Math.cos(2 * Math.PI * p);
    const rx = Math.max(0.001, R * Math.abs(c));
    const sweep = c < 0 ? 1 : 0;
    const d = `M0,${-R} A${R},${R} 0 0 1 0,${R} A${rx.toFixed(2)},${R} 0 0 ${sweep} 0,${-R}`;
    const mirror = ph.waxing ? '' : ' transform="scale(-1,1)"';
    const s = size || 22;
    return `<svg class="moon" width="${s}" height="${s}" viewBox="-11 -11 22 22" aria-hidden="true">
      <circle class="m-dark" r="${R}"/>
      <path class="m-lit"${mirror} d="${d}"/>
      <circle class="m-edge" r="${R}"/>
    </svg>`;
  }

  /* 某月的月相序列：用于「月相图」 */
  function month(year, month) {
    const days = new Date(year, month, 0).getDate();
    const out = [];
    for (let d = 1; d <= days; d++) {
      const date = new Date(year, month - 1, d);
      const ph = phase(date);
      out.push({ day: d, date, ...ph });
    }
    return out;
  }

  /* ---------------- 月相图窗口 ---------------- */
  function openChart(year, month) {
    let ov = document.getElementById('moonwin');
    if (!ov) {
      ov = document.createElement('div');
      ov.id = 'moonwin';
      ov.className = 'moon-ov';
      document.body.appendChild(ov);
      ov.addEventListener('click', e => {
        if (e.target === ov || e.target.closest('[data-moon-close]')) ov.classList.remove('open');
      });
    }
    const en = global.I18N && I18N.lang() === 'en-US';
    const list = month2(year, month);
    const first = new Date(year, month - 1, 1).getDay();
    const pad = [...Array(first)].map(() => '<i class="mp-pad"></i>').join('');
    const title = en
      ? new Date(year, month - 1, 1).toLocaleDateString('en-US', { month: 'long', year: 'numeric' })
      : `${year}年${month}月`;

    ov.innerHTML = `
      <div class="moon-card">
        <header class="moon-head">
          <div><b>${title} · ${en ? 'Moon phases' : '月相图'}</b>
            <small>${en ? 'Computed locally · approximate' : '本地计算 · 近似值，误差约数小时'}</small></div>
          <button class="icon-btn" data-moon-close><svg class="ic"><use href="#i-close"/></svg></button>
        </header>
        <div class="moon-week">${(en ? ['S', 'M', 'T', 'W', 'T', 'F', 'S'] : ['日', '一', '二', '三', '四', '五', '六'])
          .map(w => `<i>${w}</i>`).join('')}</div>
        <div class="moon-grid">
          ${pad}
          ${list.map(d => {
            const isNew = Math.min(d.p, 1 - d.p) < 0.018;
            const isFull = Math.abs(d.p - 0.5) < 0.018;
            const key = isNew ? 'new' : isFull ? 'full' : d.idx % 2 === 0 ? 'quarter' : '';
            const label = (isNew || isFull) ? `<em>${en ? (isNew ? 'New' : 'Full') : (isNew ? '新月' : '满月')}</em>` : '';
            return `<div class="mp ${key}">
              <span class="mp-d">${d.day}</span>
              ${svg(d.date, 30)}
              ${label}
            </div>`;
          }).join('')}
        </div>
        <footer class="moon-foot">
          <span>${en ? 'Next full moon' : '下次满月'} · ${Math.round(phase(new Date()).toFull)} ${en ? 'days' : '天后'}</span>
          <span>${en ? 'Next new moon' : '下次新月'} · ${Math.round(phase(new Date()).toNew)} ${en ? 'days' : '天后'}</span>
        </footer>
      </div>`;
    ov.classList.add('open');
  }

  /* 内部用：与 month 同名但避免与外层 month 变量冲突 */
  function month2(year, month) {
    const days = new Date(year, month, 0).getDate();
    const out = [];
    for (let d = 1; d <= days; d++) {
      const date = new Date(year, month - 1, d);
      const ph = phase(date);
      out.push({ day: d, date, ...ph });
    }
    return out;
  }

  global.Moon = { phase, svg, month, openChart, NAMES, SYN };
})(window);
