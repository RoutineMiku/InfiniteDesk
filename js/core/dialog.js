/* ============================================================
   dialog.js — 应用内对话框
   ------------------------------------------------------------
   为什么不用 window.prompt / window.confirm：
   Electron 明确不支持 window.prompt()，调用会直接抛
   "prompt() is not supported."（实测：tools/probe-dialog2.js）。
   以前文件管理器的新建文件夹、网络共享、重命名、FTP 地址，
   以及方案重命名、删除确认等入口全部走 prompt()，
   所以在桌面版里一点反应都没有。

   window.confirm() 虽然能弹，但那是系统原生阻塞框，
   样式和本应用不搭，而且在部分嵌入窗口里会卡住整个渲染进程，
   所以这里统一换成应用内的模态框。

   用法：
     const name = await UI.prompt({ title: '新建文件夹', value: '新建文件夹' });
     if (name === null) return;            // 用户取消
     const yes = await UI.confirm({ title: '删除', message: '确定删除吗？' });
   ============================================================ */
(function (global) {
  'use strict';

  const T = (zh, en) => (global.I18N && I18N.lang() === 'en-US' ? en : zh);

  let mask = null;
  let queue = Promise.resolve();
  let busy = false;

  function build() {
    if (mask) return mask;
    mask = document.createElement('div');
    mask.className = 'dlg-mask';
    mask.innerHTML = `
      <div class="dlg" role="dialog" aria-modal="true">
        <div class="dlg-head">
          <b id="dlgTitle"></b>
          <button class="icon-btn" id="dlgX" aria-label="close"><svg class="ic"><use href="#i-close"/></svg></button>
        </div>
        <div class="dlg-body">
          <p id="dlgMsg" class="dlg-msg"></p>
          <input class="txt dlg-input" id="dlgInput" type="text" spellcheck="false" autocomplete="off">
        </div>
        <div class="dlg-foot">
          <button class="ghost-btn" id="dlgCancel"></button>
          <button class="btn-primary" id="dlgOk"></button>
        </div>
      </div>`;
    document.body.appendChild(mask);
    return mask;
  }

  function close() {
    if (!mask) return;
    mask.classList.remove('open');
  }

  function open(opts) {
    const isPrompt = !!opts.input;
    return new Promise(resolve => {
      build();
      const $ = s => mask.querySelector(s);
      $('#dlgTitle').textContent = opts.title || (isPrompt ? T('输入', 'Input') : T('确认', 'Confirm'));
      const msg = $('#dlgMsg');
      msg.textContent = opts.message || '';
      msg.style.display = opts.message ? '' : 'none';

      const input = $('#dlgInput');
      input.style.display = isPrompt ? '' : 'none';
      input.value = opts.value == null ? '' : String(opts.value);
      input.placeholder = opts.placeholder || '';

      $('#dlgOk').textContent = opts.okText || (isPrompt ? T('确定', 'OK') : T('确定', 'OK'));
      $('#dlgCancel').textContent = opts.cancelText || T('取消', 'Cancel');
      $('#dlgOk').className = 'btn-primary' + (opts.danger ? ' danger' : '');

      const done = value => {
        document.removeEventListener('keydown', onKey, true);
        mask.removeEventListener('mousedown', onMask);
        close(value);
        resolve(value);
      };

      const submit = () => {
        if (!isPrompt) return done(true);
        const v = input.value.trim();
        if (!v) { input.focus(); input.select(); return; }
        done(v);
      };

      const onKey = e => {
        if (e.key === 'Escape') { e.stopPropagation(); e.preventDefault(); done(null); }
        else if (e.key === 'Enter' && isPrompt) { e.stopPropagation(); e.preventDefault(); submit(); }
      };
      const onMask = e => { if (e.target === mask) done(null); };

      $('#dlgOk').onclick = submit;
      $('#dlgCancel').onclick = () => done(null);
      $('#dlgX').onclick = () => done(null);
      document.addEventListener('keydown', onKey, true);
      mask.addEventListener('mousedown', onMask);

      mask.classList.add('open');
      if (isPrompt) {
        setTimeout(() => { input.focus(); input.select(); }, 30);
      } else {
        setTimeout(() => $('#dlgOk').focus(), 30);
      }
    });
  }

  /** 串行排队：同一时刻只弹一个，后面的依次接上 */
  function schedule(opts) {
    return new Promise(resolve => {
      const run = () => {
        busy = true;
        open(opts).then(v => { busy = false; resolve(v); });
      };
      queue = queue.then(run, run);
    });
  }

  const Dialog = {
    /** 输入框：返回字符串，取消返回 null */
    prompt(opts = {}) {
      return schedule(Object.assign({ input: true }, opts));
    },
    /** 确认框：返回 true / false */
    confirm(opts = {}) {
      return schedule(Object.assign({ input: false }, opts)).then(v => v === true);
    },
    /** 关闭当前弹出的对话框（外部强制） */
    dismiss() {
      if (!mask) return;
      const btns = mask.querySelectorAll('#dlgCancel,#dlgX');
      if (btns[0]) btns[0].click();
    }
  };

  global.Dialog = Dialog;
  if (global.UI) {
    global.UI.prompt = Dialog.prompt;
    global.UI.confirm = Dialog.confirm;
  }
})(window);
