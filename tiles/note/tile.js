/* ============================================================
   note 磁贴 —— 渲染与交互
   ------------------------------------------------------------
   v1.0.7：便签以前只有一整块文本（state.note），加不了第二条，
   看着像「有内容」，其实不是「条目」。现在改成**多条便签**：
   每条可点开编辑、可删除，底部一个 + 新建。
   老存档里的单块文本会自动搬成第一条（见 store.js 的迁移）。
   ============================================================ */
(function () {
  'use strict';

  const global = window;

  const { $, $$, fmtSize, toast } = UI;
  const { head, kindIcon, sortFolder, downloadItem, ymOf, WEEK_ZH, WEEK_EN } = TileKit;

  const esc = s => String(s == null ? '' : s)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;');

/* ---------------- 便签 ---------------- */
  const note = {
    label: '便签', icon: '#i-note', w: 1, h: 1,
    render() {
      const size = Store.state.settings.noteSize || 'md';
      const en = I18N.lang() === 'en-US';
      const list = Store.notes ? Store.notes() : [];
      const body = list.length
        ? list.map(n => `
          <div class="note-row" data-nid="${esc(n.id)}">
            <span class="note-dot"></span>
            <div class="note-text" data-nedit contenteditable="true" spellcheck="false" title="${esc(n.text)}">${esc(n.text)}</div>
            <button class="note-del" data-ndel="${esc(n.id)}" title="${en ? 'Delete' : '删除'}"><svg class="ic"><use href="#i-close"/></svg></button>
          </div>`).join('')
        : `<div class="note-empty">${en ? 'No notes yet — press + to write one' : '还没有便签 · 点下面 + 写一条'}</div>`;
      return `
        <div class="tile-label">便签</div>
        <div class="note-body ns-${size}">${body}</div>
        <div class="note-foot">
          <button class="note-add" data-nadd title="${en ? 'New note' : '新建便签'}"><svg class="ic"><use href="#i-plus"/></svg></button>
          <span class="note-check"><svg class="ic"><use href="#i-check"/></svg>${en ? 'Auto-saved' : '自动保存'}</span>
        </div>`;
    },
    bind(el, t) {
      const en = I18N.lang() === 'en-US';

      /* 新建一条 */
      const addBtn = $('[data-nadd]', el);
      if (addBtn) {
        addBtn.addEventListener('click', e => {
          e.stopPropagation(); e.preventDefault();
          const n = Store.addNote('');
          Store.save();
          Tiles.refreshTile(t.id);
          /* 建完直接把光标放进新条目 */
          setTimeout(() => {
            const box = document.querySelector(`.tile[data-id="${t.id}"] [data-nid="${n.id}"] .note-text`);
            if (box) { box.focus(); /* 光标移到末尾 */ const sel = window.getSelection(); const r = document.createRange(); r.selectNodeContents(box); r.collapse(false); sel.removeAllRanges(); sel.addRange(r); }
          }, 60);
        });
      }

      /* 删除一条 */
      el.addEventListener('click', e => {
        const del = e.target.closest('[data-ndel]');
        if (!del) return;
        e.stopPropagation(); e.preventDefault();
        if (Store.removeNote(del.dataset.ndel)) {
          Tiles.refreshTile(t.id);
          toast(en ? 'Note deleted' : '便签已删除');
        }
      });

      /* 点条目正文 → 行内编辑，失焦自动保存 */
      el.querySelectorAll('[data-nedit]').forEach(box => {
        box.addEventListener('pointerdown', e => e.stopPropagation());
        box.addEventListener('keydown', e => {
          e.stopPropagation();
          if (e.key === 'Escape') { e.preventDefault(); box.blur(); }
        });
        box.addEventListener('blur', () => {
          const row = box.closest('[data-nid]');
          if (!row) return;
          const txt = box.innerText.replace(/\n+/g, ' ').trim();
          if (Store.updateNote(row.dataset.nid, txt)) {
            toast(en ? 'Note saved' : '便签已保存');
          }
          Tiles.refreshTile(t.id);
        });
      });
    }
  };

  

  TileKit.define('note', note);
})();
