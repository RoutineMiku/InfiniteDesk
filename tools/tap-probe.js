/* 探针：Electron 主进程里能否找到 SlimTB.TapWnd 消息窗口 */
const { app } = require('electron');
const { execFileSync } = require('child_process');
const path = require('path');

app.whenReady().then(() => {
  const ps = 'C:\\Windows\\System32\\WindowsPowerShell\\v1.0\\powershell.exe';
  const script = path.join(__dirname, '..', 'native', 'slimtb-notify.ps1');
  try {
    const out = execFileSync(ps, ['-NoProfile','-NonInteractive','-ExecutionPolicy','Bypass','-File',script,'-Action','ping'], { encoding: 'utf8', timeout: 8000 });
    console.log('PROBE ' + out.trim());
  } catch (e) {
    console.log('PROBE-ERR ' + (e.stdout || e.message));
  }
  app.quit();
});
