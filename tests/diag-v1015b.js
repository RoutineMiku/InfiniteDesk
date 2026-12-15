/* diag-v1015b.js — 音乐律动特效 + 小组件顶栏运行时验收 */
const fs = require('fs');
const path = require('path');
const W = path.join(__dirname, '..', '.workbuddy');
module.exports = async function (win, app, quit) {
  const result = await win.webContents.executeJavaScript(`(async () => {
    const out = {};
    /* 音乐：切到 ripple，确认 render 带 fx-ripple + 涟漪节点 */
    let t = { id: 'diagm', type: 'music', w: 2, h: 2, musicFx: 'ripple', src: 'local' };
    const html = Tiles.tileHTML(t);
    out.music = {
      headFx: /tm-head fx-ripple/.test(html),
      coverFx: /tm-cover fx-ripple/.test(html),
      ripple: (html.match(/tm-ripple/g) || []).length,
      halo: /fx-halo/.test(Tiles.tileHTML({ ...t, musicFx: 'halo' })),
      spin: /tm-cover fx-spin/.test(Tiles.tileHTML({ ...t, musicFx: 'spin' })),
      bars: /tm-cover fx-bars/.test(Tiles.tileHTML({ ...t, musicFx: 'bars' }))
    };
    /* 小组件：buildHeader 生成顶栏 + 高度测量 */
    out.widget = {
      hasBuildHeader: typeof Widget.buildHeader === 'function',
      syncAuto: typeof Widget.syncAuto === 'function'
    };
    return out;
  })()`).catch(e => ({ error: String(e && e.stack || e) }));
  fs.writeFileSync(path.join(W, 'diag-v1015b.json'), JSON.stringify(result, null, 2), 'utf8');
  console.log('DIAG-V1015B ' + JSON.stringify(result));
  quit();
};
