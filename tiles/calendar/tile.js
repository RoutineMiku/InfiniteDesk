/* ============================================================
   calendar 磁贴 —— 渲染与交互
   新增/修改磁贴请看同目录 README.md
   ============================================================ */
(function () {
  'use strict';

  const global = window;

  const { $, $$, fmtSize, toast } = UI;
  const { head, kindIcon, sortFolder, downloadItem, ymOf, WEEK_ZH, WEEK_EN } = TileKit;

/* ---------------- 日历 ---------------- */
  const calendar = {
    label: '日历', icon: '#i-cal', w: 2, h: 2,
    render(t) {
      const en = I18N.lang() === 'en-US';
      const now = new Date();

      if (t.calMode === 'week') {
        const base = new Date(now);
        base.setDate(now.getDate() - now.getDay());
        const daysArr = [...Array(7)].map((_, i) => {
          const d = new Date(base);
          d.setDate(base.getDate() + i);
          return d;
        });
        const title = en
          ? new Date().toLocaleDateString('en-US', { month: 'long', year: 'numeric' })
          : `${now.getFullYear()}年${now.getMonth() + 1}月`;
        return `
          <div class="cal-head">
            <div class="cal-title"><b>${title}</b><small>${I18N.t('今天')}</small></div>
          </div>
          <div class="cal-weekview">
            ${daysArr.map(d => {
              const on = d.toDateString() === now.toDateString();
              const w = (en ? WEEK_EN : WEEK_ZH)[d.getDay()];
              return `<div class="cw ${on ? 'today' : ''}"><em>${w}</em><b>${d.getDate()}</b>${t.moon === false ? '' : Moon.svg(d, 12)}</div>`;
            }).join('')}
          </div>`;
      }

      const { y, m } = ymOf(t);
      const first = new Date(y, m - 1, 1);
      const startDow = first.getDay();
      const days = new Date(y, m, 0).getDate();
      const prevDays = new Date(y, m - 1, 0).getDate();
      const isThis = now.getFullYear() === y && now.getMonth() === m - 1;
      const selDay = isThis ? (t.day || now.getDate()) : (t.day || 0);

      let cells = '';
      for (let i = startDow - 1; i >= 0; i--) cells += `<i class="out">${prevDays - i}</i>`;
      for (let d = 1; d <= days; d++) {
        const cls = (isThis && now.getDate() === d ? 'today' : '') + (selDay === d ? ' sel' : '');
        cells += `<i class="${cls}" data-day="${d}">${d}</i>`;
      }
      const tail = (7 - ((startDow + days) % 7)) % 7;
      for (let i = 1; i <= tail; i++) cells += `<i class="out">${i}</i>`;

      const title = en
        ? new Date(y, m - 1, 1).toLocaleDateString('en-US', { month: 'long' }) + ' ' + y
        : `${y}年${m}月`;
      const week = (en ? WEEK_EN : WEEK_ZH).map(w => `<i>${w}</i>`).join('');

      const mDate = new Date(y, m - 1, selDay || 1);
      const mph = Moon.phase(mDate);

      return `
        <div class="cal-head">
          <button class="cal-nav" data-cal="-1" aria-label="prev">‹</button>
          <div class="cal-title"><b>${title}</b><small>${isThis ? I18N.t('今天') : ''}</small></div>
          <button class="cal-nav" data-cal="1" aria-label="next">›</button>
        </div>
        <div class="cal-week">${week}</div>
        <div class="cal-grid">${cells}</div>
        ${t.moon === false ? '' : `
        <div class="cal-moon" data-moonchart title="${I18N.t('查看本月月相图')}">
          ${Moon.svg(mDate, 19)}
          <div class="cm-meta"><b>${I18N.t(mph.zh)}</b><small>${Math.round(mph.illum * 100)}%</small></div>
          <span class="cm-arrow">${I18N.t('月相图')} ›</span>
        </div>`}`;
    },
    bind(el, t) {
      el.addEventListener('click', e => {
        if (e.target.closest('[data-moonchart]')) {
          const { y, m } = ymOf(t);
          Moon.openChart(y, m);
          return;
        }
        const nav = e.target.closest('[data-cal]');
        if (nav) {
          const { y, m } = ymOf(t);
          const d = new Date(y, m - 1 + (+nav.dataset.cal), 1);
          t.ym = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
          Store.save();
          Tiles.refreshTile(t.id);
          return;
        }
        const day = e.target.closest('[data-day]');
        if (day) {
          t.day = +day.dataset.day;
          Store.save();
          Tiles.refreshTile(t.id);
        }
      });
    }
  };

  

  TileKit.define('calendar', calendar);
})();
