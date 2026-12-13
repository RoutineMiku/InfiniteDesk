/* diag-audit.js — 全量交互审计
   目的：找出「画得出来但点不到」的元素、横向溢出、重叠、以及同一功能在多个分类重复出现。
   输出 .workbuddy/diag-audit.json */
const fs = require('fs');
const path = require('path');

const AUDIT_FN = `
window.__audit = function (root, scopeName) {
  const out = { scope: scopeName, total: 0, bad: [], overflow: [], dupes: [] };
  if (!root) return out;
  const els = [...root.querySelectorAll('button,input,select,textarea,[role="button"],a[href],[data-toggle],[data-act],[data-open]')];
  const box = root.getBoundingClientRect();
  const seen = new Map();

  const label = el => {
    const t = (el.textContent || '').trim().replace(/\\s+/g, ' ').slice(0, 24);
    const cls = (el.className && el.className.baseVal === undefined ? el.className : '').toString().split(' ').filter(Boolean).slice(0, 3).join('.');
    const key = el.dataset ? Object.keys(el.dataset).map(k => k + '=' + el.dataset[k]).join(' ') : '';
    return (el.tagName.toLowerCase() + (cls ? '.' + cls : '') + (t ? ' "' + t + '"' : '') + (key ? ' {' + key.slice(0, 60) + '}' : '')).slice(0, 120);
  };

  /* 元素被滚动容器裁掉了（还在 DOM 里、rect 也在，但不在可视区）——这是正常滚动，不算坏 */
  const clipped = (el, root) => {
    let p = el.parentElement;
    while (p && p !== document.body) {
      const cs = getComputedStyle(p);
      if (/(auto|scroll|hidden)/.test(cs.overflowY) || /(auto|scroll|hidden)/.test(cs.overflowX)) {
        const pr = p.getBoundingClientRect();
        const er = el.getBoundingClientRect();
        const cx = er.left + er.width / 2, cy = er.top + er.height / 2;
        if (cx < pr.left - 1 || cx > pr.right + 1 || cy < pr.top - 1 || cy > pr.bottom + 1) return true;
      }
      if (p === root) break;
      p = p.parentElement;
    }
    return false;
  };

  for (const el of els) {
    if (el.closest('[hidden]')) continue;
    /* 画廊里的真实磁贴缩略图：外层 .tg-real-in 故意 pointer-events:none，
       点击落在外层 .tg-card 上，这里的按钮本来就不该单独可点 */
    if (el.closest('.tg-real-in')) continue;
    const cs = getComputedStyle(el);
    if (cs.display === 'none' || cs.visibility === 'hidden') continue;
    const r = el.getBoundingClientRect();
    if (r.width < 2 || r.height < 2) continue;
    out.total++;

    /* 1. 横向溢出：右边界超出滚动容器可视宽度 */
    if (r.right > box.right + 2 || r.left < box.left - 2) {
      out.overflow.push({ el: label(el), left: Math.round(r.left), right: Math.round(r.right), boxL: Math.round(box.left), boxR: Math.round(box.right) });
    }

    /* 2. 命中测试：中心点被别的元素盖住 */
    if (cs.pointerEvents === 'none') {
      out.bad.push({ el: label(el), why: 'pointer-events:none' });
      continue;
    }
    const cx = Math.min(Math.max(r.left + r.width / 2, 0), innerWidth - 1);
    const cy = Math.min(Math.max(r.top + r.height / 2, 0), innerHeight - 1);
    if (cy < 44 || cy > innerHeight - 4) continue; /* 顶栏下方 / 视口外，跳过 */
    if (clipped(el, root)) continue;               /* 滚出可视区，不是 bug */
    const hit = document.elementFromPoint(cx, cy);
    if (!hit) { out.bad.push({ el: label(el), why: 'elementFromPoint=null' }); continue; }
    if (hit !== el && !el.contains(hit) && !hit.contains(el)) {
      const hr = hit.getBoundingClientRect();
      const by = hit.tagName.toLowerCase() + '.' + (hit.className || '').toString().split(' ').filter(Boolean).slice(0, 2).join('.');
      out.bad.push({
        el: label(el), why: 'blocked by ' + by,
        r: [Math.round(r.left), Math.round(r.top), Math.round(r.width), Math.round(r.height)],
        hit: [Math.round(hr.left), Math.round(hr.top), Math.round(hr.width), Math.round(hr.height)],
        hitParent: hit.parentElement ? hit.parentElement.tagName.toLowerCase() + '.' + (hit.parentElement.className || '').toString().split(' ').slice(0, 2).join('.') : '',
        inAdv: !!el.closest('details.adv'),
        advOpen: el.closest('details.adv') ? el.closest('details.adv').open : null
      });
    }

    /* 3. 同一个绑定键出现多次（功能重复） */
    const bindKeys = ['shell-toggle', 'shell', 'toggle', 'look-toggle', 'look', 'sm', 'sm-toggle', 'sm-range', 'shell-range'];
    for (const k of bindKeys) {
      const v = el.dataset && el.dataset[k];
      if (!v) continue;
      const id = k + ':' + v;
      if (seen.has(id)) out.dupes.push({ key: id, first: seen.get(id), again: label(el) });
      else seen.set(id, label(el));
    }
    if (el.id) {
      const id = '#' + el.id;
      if (seen.has(id)) out.dupes.push({ key: id, first: seen.get(id), again: label(el) });
      else seen.set(id, label(el));
    }
  }
  return out;
};
true;
`;

module.exports = async function (win, app, quit) {
  const out = {};
  try {
    await win.webContents.executeJavaScript(AUDIT_FN, true);
    /* 关掉可能开着的弹层，保证命中测试准确 */
    await win.webContents.executeJavaScript(`(() => {
      document.querySelectorAll('.ov.open,.modal.open,.dlg-ov.open').forEach(o => o.classList.remove('open'));
      return true;
    })()`, true).catch(() => {});

    const secs = await win.webContents.executeJavaScript(
      `[...document.querySelectorAll('.set-nav .set-tab')].map(t => t.dataset.sec)`, true);

    out.settings = [];
    for (const sec of secs) {
      for (const openAdv of [false, true]) {
        const r = await win.webContents.executeJavaScript(`(async () => {
          Panels.switchSec(${JSON.stringify(sec)});
          await new Promise(r => setTimeout(r, 220));
          const body = document.querySelector('.set-body');
          const advs = [...body.querySelectorAll('details.adv')];
          advs.forEach(d => { d.open = ${openAdv}; });
          await new Promise(r => setTimeout(r, 220));
          const a = window.__audit(body, ${JSON.stringify(sec)});
          a.advState = ${openAdv} ? 'open' : 'closed';
          a.advCount = advs.length;
          a.scrollH = body.querySelector('.set-scroll').scrollHeight;
          a.clientH = body.querySelector('.set-scroll').clientHeight;
          a.secsShown = [...document.querySelectorAll('.set-body .sec')].filter(s => !s.hidden).map(s => s.dataset.sec);
          /* 同级行重叠检测（排版错乱） */
          const rows = [...body.querySelectorAll('.sec:not([hidden]) .row')].filter(x => x.getBoundingClientRect().height > 0);
          a.overlap = [];
          for (let i = 0; i < rows.length; i++) {
            const a1 = rows[i].getBoundingClientRect();
            for (let j = i + 1; j < rows.length; j++) {
              const b1 = rows[j].getBoundingClientRect();
              const ov = Math.min(a1.bottom, b1.bottom) - Math.max(a1.top, b1.top);
              if (ov > 2) a.overlap.push([i, j, Math.round(ov)]);
            }
          }
          return a;
        })()`, true);
        out.settings.push(r);
      }
    }

    /* 主界面各面板 */
    out.panels = [];
    const PANELS = [
      ['library', 'Library.open()', '#tilelib'],
      ['market', 'Panels.openMarket()', '#market'],
      ['tools', 'Toolbox.open("b64")', '#toolwin'],
      ['workspace', 'Workspace.open()', '#workspace'],
      ['search', 'Panels.openSearch()', '#searchOverlay'],
      ['files', 'FileMgr.open("root")', '#filewin']
    ];
    for (const [name, call, sel] of PANELS) {
      const r = await win.webContents.executeJavaScript(`(async () => {
        try { ${call}; } catch (e) { return { scope: ${JSON.stringify(name)}, err: String(e) }; }
        await new Promise(r => setTimeout(r, 520));
        let host = document.querySelector(${JSON.stringify(sel)});
        if (!host || !host.classList.contains('open')) {
          host = [...document.querySelectorAll('.modal.open, .overlay.open, .drawer.open')]
            .find(n => { const r = n.getBoundingClientRect(); return r.width > 200 && r.height > 120; }) || null;
        }
        const a = window.__audit(host || document.body, ${JSON.stringify(name)});
        a.host = host ? (host.id || host.className.toString().slice(0, 40)) : '(body)';
        /* 再滚到底测一遍：被底部固定栏永久盖住的按钮只有滚到底才暴露 */
        if (host) {
          host.querySelectorAll('*').forEach(n => { if (n.scrollHeight > n.clientHeight + 20) n.scrollTop = n.scrollHeight; });
          await new Promise(r => setTimeout(r, 320));
          const b = window.__audit(host, ${JSON.stringify(name)} + ':bottom');
          a.bad = a.bad.concat(b.bad.map(x => Object.assign({}, x, { why: '[bottom] ' + x.why })));
          a.overflow = a.overflow.concat(b.overflow);
          a.total += b.total;
        }
        try { Panels.closeAll(); } catch (e) {}
        document.querySelectorAll('.modal.open,.overlay.open,.drawer.open').forEach(n => n.classList.remove('open'));
        await new Promise(r => setTimeout(r, 220));
        return a;
      })()`, true);
      out.panels.push(r);
    }
  } catch (e) {
    out.fatal = String(e && e.stack || e);
  }
  fs.writeFileSync(path.join(__dirname, '..', '.workbuddy', 'diag-audit.json'), JSON.stringify(out, null, 2));
  console.log('DIAG-AUDIT done');
  quit();
};
