/* ============================================================
   weather 磁贴 —— 渲染与交互
   新增/修改磁贴请看同目录 README.md
   ------------------------------------------------------------
   温度 / 天气 / 逐时 / 三日以前全是写死的字面量（永远是 24°、晴、周五六日），
   现在改成真实数据：定位 + Open-Meteo 实时天气。取不到就明说「离线」。
   ============================================================ */
(function () {
  'use strict';

  const global = window;

  const { $, $$, fmtSize, toast } = UI;
  const { head, kindIcon, sortFolder, downloadItem, ymOf, WEEK_ZH, WEEK_EN } = TileKit;

/* ---------------- 天气 / 时钟 ---------------- */
  const WEEK_CN = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];

  const weather = {
    label: '时钟天气', icon: '#i-sun', w: 2, h: 2,

    render(t) {
      const en = I18N.lang() === 'en-US';
      const W = global.Weather;
      const st = W ? W.state : null;
      /* 单位只有一个源：settings.wUnit（磁贴菜单里的 °C/°F 写的就是它）。
         以前读的是磁贴自己的 t.unit，而 Weather 读 settings.wUnit —— 两边不通，
         点 °F 什么都不会变。 */
      const F = W ? (W.unit() === 'F') : false;
      const unit = F ? '°F' : '°';
      const conv = W ? (v => W.conv(v)) : (v => (v == null ? null : Math.round(v)));

      const city = (st && st.city) ? st.city
        : ((Store.state.settings || {}).wCity || (en ? 'Locating' : '定位中'));
      const offline = !st || st.source === 'offline' || st.temp == null;
      const temp = offline ? '--' : conv(st.temp);
      const feels = offline ? '--' : conv(st.feels);
      const wtext = offline ? (en ? 'Offline' : '离线') : W.text();
      const wicon = offline ? '#i-cloud' : W.wmoIcon(st.code);

      const nowLabel = en ? 'Now' : '现在';
      const hourLabel = h => en ? `${h}h` : `${h}时`;

      /* 逐时：真实数据；没有就留空骨架而不是编数字 */
      const hours = (st && st.hourly && st.hourly.length)
        ? st.hourly.slice(0, 5).map((h, i) => `
          <div><em>${i === 0 ? nowLabel : hourLabel(h.hour)}</em>
            <svg class="ic"><use href="${W.wmoIcon(h.code)}"/></svg>
            <b>${conv(h.temp)}${unit}</b></div>`).join('')
        : `<div><em>${nowLabel}</em><svg class="ic"><use href="#i-cloud"/></svg><b>--</b></div>`;

      /* 三日：真实数据 */
      const days = (st && st.daily && st.daily.length)
        ? st.daily.map((d, i) => {
          const dt = new Date(d.date + 'T00:00:00');
          const label = i === 0 ? (en ? 'Today' : '今天')
            : (en ? ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][dt.getDay()]
              : WEEK_CN[dt.getDay()]);
          return `<div class="tw-day"><em>${label}</em><b>${conv(d.max)}°/${conv(d.min)}°</b></div>`;
        }).join('')
        : `<div class="tw-day"><em>${en ? 'Today' : '今天'}</em><b>--/--</b></div>`;

      const badge = offline
        ? `<span class="tw-off">${en ? 'offline' : '离线'}</span>` : '';

      return `
        <div class="tw-top">
          <div>
            <div class="tw-city"><svg class="ic"><use href="#i-pin"/></svg>${city}${badge}</div>
            <div class="tw-time" data-clock>--:--</div>
            <div class="tw-date" data-date></div>
          </div>
          <div class="tw-temp">
            <b>${temp}${unit}</b>
            <span><svg class="ic" style="width:11px;height:11px;vertical-align:-1px"><use href="${wicon}"/></svg> ${wtext}${feels !== '--' ? ' · ' + (en ? 'feels' : '体感') + ' ' + feels + unit : ''}</span>
          </div>
        </div>
        <div class="tw-hours">${hours}</div>
        <div class="tw-foot">${days}</div>`;
    },

    bind(el, t) {
      const W = global.Weather;
      if (!W) return;
      /* 第一次绑定时启动轮询；数据回来后重画磁贴 */
      if (!W._started) {
        W._started = true;
        W.start(10 * 60 * 1000);
      }
      const off = W.onChange(() => {
        if (el.isConnected) Tiles.refreshTile(t.id);
      });
      /* 磁贴重绘会重新 bind：旧订阅必须先解绑，否则一次数据变化触发 N 次重绘。
         v1.0.26 起解绑函数挂在磁贴节点上，由 Tiles 统一回收；
         不再用全局 _tileOff（多颗天气磁贴时它会互相顶掉）。 */
      if (el.__tileOff) { try { el.__tileOff(); } catch (e) { /* 忽略 */ } }
      el.__tileOff = off;

      /* 点磁贴 = 立刻刷新一次（用户最常做的是「这天气怎么没变」） */
      el.addEventListener('click', e => {
        if (e.target.closest('button, .tile-dot, .tile-grip, .tile-move')) return;
        W.refresh().then(() => {
          const st = W.state;
          if (st && st.source === 'offline') {
            toast(I18N.lang() === 'en-US' ? 'Cannot locate — check network' : '定位失败，请检查网络或手动选择城市', 'warn');
          }
        });
      });
    }
  };

  TileKit.define('weather', weather);
})();
