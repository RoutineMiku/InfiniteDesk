/* ============================================================
   ime 磁贴 —— 微软输入法快速切换
   全拼 / 双拼（微软、小鹤等方案）/ 五笔，一键切换即时生效。
   桌面版通过 native/ime.ps1 读写注册表并重启 ctfmon。
   ============================================================ */
(function () {
  'use strict';

  const global = window;
  const { $, toast } = UI;
  const { head } = TileKit;

  /* 模式清单：k 与 native/ime.ps1 的 -Mode 对齐 */
  const MODES = [
    { k: 'full',      n: '全拼',       d: '微软拼音 · 标准全拼' },
    { k: 'sp-ms',     n: '双拼·微软',  d: '微软自带双拼方案' },
    { k: 'sp-xiaohe', n: '双拼·小鹤',  d: '微软没有的小鹤方案，自动注册' },
    { k: 'sp-zrm',    n: '双拼·自然码', d: '经典自然码方案' },
    { k: 'wubi',      n: '五笔',       d: '切换到微软五笔输入法' }
  ];

  /* 结果缓存：短 TTL，切换后由 set 结果直接更新 */
  const cache = { data: null, at: 0 };

  const ime = {
    label: '输入法切换', icon: '#i-keyboard', w: 2, h: 2,

    render(t) {
      const m = cache.data;
      if (!m) {
        return `${head('#i-keyboard', I18N.t('输入法'))}
          <div class="ime-loading">${I18N.t('读取输入法状态…')}</div>`;
      }
      const cur = m.mode || 'full';
      return `
        ${head('#i-keyboard', I18N.t('输入法'), `<span class="th-badge">${(MODES.find(x => x.k === cur) || {}).n || cur}</span>`)}
        <div class="ime-grid">
          ${MODES.map(x => `
            <button class="ime-opt ${cur === x.k ? 'on' : ''}" data-ime="${x.k}" title="${x.d}">
              <span class="ime-n">${x.n}</span>
              <span class="ime-d">${cur === x.k ? I18N.t('当前') : x.d}</span>
            </button>`).join('')}
        </div>
        ${m.engine === 'wubi' ? '' : `<div class="ime-foot">${I18N.t('引擎')} · ${m.engine === 'wubi' ? 'Microsoft Wubi' : 'Microsoft Pinyin'}</div>`}`;
    },

    bind(el, t) {
      /* 拉当前模式（5 秒缓存） */
      const S = (global.InfiniteDeskBridge || {}).system;
      if (S && S.imeGet) {
        if (!cache.data || Date.now() - cache.at > 5000) {
          S.imeGet().then(r => {
            if (r && r.ok) { cache.data = r; cache.at = Date.now(); }
            Tiles.refreshTile(t.id);
          }).catch(() => { });
        }
      }

      el.addEventListener('click', async e => {
        const b = e.target.closest('[data-ime]');
        if (!b) return;
        e.stopPropagation();
        const S2 = (global.InfiniteDeskBridge || {}).system;
        if (!S2 || !S2.imeSet) return toast(I18N.t('切换输入法需要桌面版'), 'warn');
        const k = b.dataset.ime;
        toast(I18N.t('正在切换') + ' · ' + ((MODES.find(x => x.k === k) || {}).n || k));
        const r = await S2.imeSet(k).catch(() => null);
        if (r && r.ok) {
          cache.data = r; cache.at = Date.now();
          toast(I18N.t('已切换到') + ' · ' + ((MODES.find(x => x.k === k) || {}).n || k));
        } else {
          toast(I18N.t('切换失败') + ' · ' + ((r && r.error) || ''), 'warn');
        }
        Tiles.refreshTile(t.id);
        if (global.Surface) Surface.syncAuto();
      });
    }
  };

  TileKit.define('ime', ime);
})();
