/* diag-click.js — 逐个点真实控件，验证绑定还在、状态真的变 */
const fs = require('fs');
const path = require('path');

module.exports = async function (win, app, quit) {
  const out = {};
  try {
    out.results = await win.webContents.executeJavaScript(`(async () => {
      const sleep = ms => new Promise(r => setTimeout(r, ms));
      const R = [];
      const S = () => Store.state.settings || {};
      const push = (name, ok, detail) => R.push({ name, ok, detail });
      const sh = () => (Store.state.settings.shell || {});

      /* 1 语言 */
      try {
        const before = (Store.state.settings||{}).lang;
        const b = document.querySelector('#langSeg [data-lang="en-US"]');
        Panels.switchSec('general'); await sleep(150);
        b.click(); await sleep(400);
        push('语言 → English', (Store.state.settings||{}).lang === 'en-US' && (Store.state.settings||{}).lang !== before, (Store.state.settings||{}).lang);
        document.querySelector('#langSeg [data-lang="zh-CN"]').click(); await sleep(300);
        push('语言 → 简体中文', (Store.state.settings||{}).lang === 'zh-CN', (Store.state.settings||{}).lang);
      } catch (e) { push('语言', false, String(e)); }

      /* 2 磁贴画廊：点第一张卡片应新增磁贴 */
      try {
        Panels.switchSec('tiles'); await sleep(500);
        const n0 = Store.state.tiles.length;
        const card = document.querySelector('#tileGallery .tg-card');
        card.click(); await sleep(700);
        const n1 = Store.state.tiles.length;
        push('画廊点卡片加磁贴', n1 === n0 + 1, n0 + '→' + n1 + ' card=' + (card && card.dataset.tgAdd));
      } catch (e) { push('画廊点卡片', false, String(e)); }

      /* 3 任务栏自动隐藏开关 */
      try {
        Panels.switchSec('taskbar'); await sleep(300);
        const sw = document.querySelector('[data-shell-toggle="tbAutoHide"]');
        const before = !!sh().tbAutoHide;
        sw.click(); await sleep(600);
        const after = !!sh().tbAutoHide;
        push('任务栏自动隐藏开关', after !== before, before + '→' + after);
        sw.click(); await sleep(400);
      } catch (e) { push('任务栏自动隐藏', false, String(e)); }

      /* 4 任务栏布局：图标对齐 */
      try {
        const btn = document.querySelector('[data-shell="align"] [data-v="left"]');
        btn.click(); await sleep(350);
        push('任务栏图标靠左', sh().align === 'left', JSON.stringify(sh()));
      } catch (e) { push('任务栏对齐', false, String(e)); }

      /* 5 桌面图标大小 */
      try {
        Panels.switchSec('icons'); await sleep(250);
        const btn = document.querySelector('[data-set="iconSize"] [data-v="small"]');
        btn.click(); await sleep(350);
        push('桌面图标大小=小', S().iconSize === 'small', S().iconSize);
      } catch (e) { push('桌面图标大小', false, String(e)); }

      /* 6 右键菜单风格 */
      try {
        Panels.switchSec('ctxmenu'); await sleep(250);
        const btn = document.querySelector('[data-sys="ctxMode"] [data-v="win10"]');
        btn.click(); await sleep(350);
        push('右键菜单=Win10', sh().ctxMode === 'win10', JSON.stringify({ ctxMode: sh().ctxMode }));
      } catch (e) { push('右键菜单', false, String(e)); }

      /* 7 垃圾箱保留周期 */
      try {
        Panels.switchSec('layout'); await sleep(250);
        const btn = document.querySelector('[data-ret="7"]');
        btn.click(); await sleep(300);
        push('垃圾箱保留=7天', +S().retention === 7, JSON.stringify({ retention: S().retention }));
      } catch (e) { push('垃圾箱保留', false, String(e)); }

      /* 8 压缩格式 */
      try {
        Panels.switchSec('files'); await sleep(250);
        const btn = document.querySelector('[data-afmt="7z"]');
        btn.click(); await sleep(300);
        push('压缩格式=7z', S().archiveFormat === '7z', JSON.stringify({ archiveFormat: S().archiveFormat }));
      } catch (e) { push('压缩格式', false, String(e)); }

      /* 9 动效强度 */
      try {
        Panels.switchSec('fx'); await sleep(250);
        const btn = document.querySelector('[data-fx="fxLevel"] [data-v="subtle"]');
        btn.click(); await sleep(350);
        push('动效强度=克制', S().fxLevel === 'subtle', S().fxLevel);
      } catch (e) { push('动效强度', false, String(e)); }

      /* 10 同步到 Windows：系统明暗段选（只改设置不点应用） */
      try {
        Panels.switchSec('win'); await sleep(250);
        const btn = document.querySelector('[data-look="winTheme"] [data-v="dark"]');
        btn.click(); await sleep(300);
        push('系统明暗=深色', S().winTheme === 'dark', S().winTheme);
      } catch (e) { push('系统明暗', false, String(e)); }

      /* 11 强调色 */
      try {
        Panels.switchSec('look'); await sleep(250);
        const sw = document.querySelector('#swatches .sw[data-c="#10B981"]');
        sw.click(); await sleep(350);
        push('强调色=#10B981', (S().accent || '').toUpperCase() === '#10B981', S().accent);
      } catch (e) { push('强调色', false, String(e)); }

      /* 12 音乐磁贴音源名 */
      try {
        Panels.switchSec('music'); await sleep(250);
        const inp = document.querySelector('[data-srcname="netease"]');
        inp.value = '网易云音乐';
        inp.dispatchEvent(new Event('input', { bubbles: true }));
        inp.dispatchEvent(new Event('change', { bubbles: true }));
        await sleep(400);
        const got = ((Store.state.sources || []).find(x => x.k === 'netease') || {}).n || '';
        push('音源名保存', got === '网易云音乐', got);
      } catch (e) { push('音源名', false, String(e)); }

      /* 13 开始菜单：明暗段选 */
      try {
        Panels.switchSec('startmenu'); await sleep(250);
        const btn = document.querySelector('[data-sm="smTheme"] [data-v="dark"]');
        btn.click(); await sleep(300);
        push('开始菜单明暗=深色', sh().smTheme === 'dark', sh().smTheme);
      } catch (e) { push('开始菜单明暗', false, String(e)); }

      /* 14 导航：18 个分类逐个切换，标题与内容必须一一对应 */
      try {
        const tabs = [...document.querySelectorAll('.set-nav .set-tab')];
        const bad = [];
        for (const t of tabs) {
          t.click(); await sleep(90);
          const shown = [...document.querySelectorAll('.sec')].filter(s => !s.hidden).map(s => s.dataset.sec);
          if (shown.length !== 1 || shown[0] !== t.dataset.sec) bad.push(t.dataset.sec + '→' + shown.join(','));
        }
        push('18 分类一一对应', bad.length === 0, bad.join(' | ') || ('ok ' + tabs.length));
      } catch (e) { push('分类切换', false, String(e)); }

      return R;
    })()`, true);
  } catch (e) {
    out.fatal = String(e && e.stack || e);
  }
  fs.writeFileSync(path.join(__dirname, '..', '.workbuddy', 'diag-click.json'), JSON.stringify(out, null, 2));
  console.log('DIAG-CLICK ' + JSON.stringify(out.results ? out.results.map(r => (r.ok ? 'OK ' : 'FAIL ') + r.name) : out.fatal));
  quit();
};
