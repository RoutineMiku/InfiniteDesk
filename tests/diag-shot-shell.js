/* 截设置 → 任务栏分区，验证 SlimTB 内置文案 */
const fs = require('fs');
const path = require('path');

module.exports = async function (win, app, quit) {
  const OUT = path.join(__dirname, '..', '.workbuddy', 'final-settings.png');
  await win.webContents.executeJavaScript(`(async () => {
    Panels.openSettings('shell');
    await new Promise(r => setTimeout(r, 400));
  })()`).catch(() => {});
  await new Promise(r => setTimeout(r, 600));
  try {
    const img = await win.webContents.capturePage();
    fs.writeFileSync(OUT, img.toPNG());
  } catch (e) { console.log('SHOT-ERR ' + e.message); }
  console.log('SHOT-DONE ' + OUT);
  quit();
};
