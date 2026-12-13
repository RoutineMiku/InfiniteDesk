/* 截图辅助：依次切到指定设置分区，配合 --shotdelay 抓对应界面 */
module.exports = async function (win, app, quit) {
  const fs = require('fs');
  const path = require('path');
  const say = (...a) => console.log('DIAG ' + a.join(' '));
  try {
    const go = async sec => {
      await win.webContents.executeJavaScript(`(() => {
        const S = window.Store;
        S.state.settings.lastSec = ${JSON.stringify(sec)};
        S.save();
        if (window.Panels) Panels.openSettings(${JSON.stringify(sec)});
        return true;
      })()`);
      say('section -> ' + sec);
    };
    await go('look');
    await new Promise(r => setTimeout(r, 3200));
    await go('dock');
    await new Promise(r => setTimeout(r, 3200));
    await go('fx');
    await new Promise(r => setTimeout(r, 3200));
    await go('tiles');
    fs.writeFileSync(path.join(__dirname, '..', '.workbuddy', 'diag-sec.done'), 'ok', 'utf8');
  } catch (e) {
    say('FAIL ' + String(e && e.stack));
  }
};
