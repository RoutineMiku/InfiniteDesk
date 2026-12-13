/* ============================================================
   toolbox.js — 实用工具箱：16 个纯本地小工具
   参考 routinetools 的工具分类（文本 / 转换 / 生成 / 图片 / 网络），
   全部代码自行实现，不引入任何第三方库，也不上传任何数据。
   ============================================================ */
(function (global) {
  'use strict';

  const { $, $$, toast, fmtSize } = UI;
  const en = () => I18N.lang() === 'en-US';
  const T = zh => I18N.t(zh);
  const esc = s => String(s == null ? '' : s).replace(/[&<>"]/g, c =>
    ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

  /* ---------------- 通用 ---------------- */
  function copy(text) {
    const ok = () => toast(en() ? 'Copied to clipboard' : '已复制到剪贴板');
    const fallback = () => {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.style.cssText = 'position:fixed;opacity:0;pointer-events:none';
      document.body.appendChild(ta);
      ta.select();
      let done = false;
      try { done = document.execCommand('copy'); } catch (e) { done = false; }
      ta.remove();
      done ? ok() : toast(en() ? 'Copy failed' : '复制失败，请手动选择', 'warn');
    };
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(ok).catch(fallback);
    } else fallback();
  }

  /* 复制按钮统一走事件委托：data-copy 指向取值元素，data-copyval 直接给值 */
  document.addEventListener('click', e => {
    const b = e.target.closest('[data-copy]');
    if (!b) return;
    const src = $(b.dataset.copy);
    if (src) copy(src.value !== undefined ? src.value : src.textContent);
  });

  const b64enc = str => {
    const bytes = new TextEncoder().encode(str);
    let bin = '';
    for (let i = 0; i < bytes.length; i += 0x8000) {
      bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
    }
    return btoa(bin);
  };
  const b64dec = str => {
    const bin = atob(str.replace(/\s+/g, '').replace(/-/g, '+').replace(/_/g, '/'));
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return new TextDecoder().decode(bytes);
  };

  const pad2 = n => String(n).padStart(2, '0');
  function fmtDate(d, withMs) {
    return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())} ` +
      `${pad2(d.getHours())}:${pad2(d.getMinutes())}:${pad2(d.getSeconds())}` +
      (withMs ? `.${String(d.getMilliseconds()).padStart(3, '0')}` : '');
  }

  const TOOLS = [];
  const reg = o => { TOOLS.push(o); return o; };
  const CATS = [
    { k: 'text', n: '文本处理', icon: '#i-file' },
    { k: 'conv', n: '格式转换', icon: '#i-grid' },
    { k: 'gen', n: '生成器', icon: '#i-bolt' },
    { k: 'image', n: '图片工具', icon: '#i-image' },
    { k: 'net', n: '网络与编码', icon: '#i-wifi' }
  ];

  /* ============================================================
     文本处理
     ============================================================ */

  /* Base64 */
  reg({
    id: 'b64', n: 'Base64 编解码', cat: 'text', icon: '#i-file',
    desc: '文本与 Base64 互转，中文不乱码',
    render(box) {
      box.innerHTML = `
        <div class="tp-h"><b>Base64 编解码</b><small>UTF-8 安全，编码结果可直接复制</small></div>
        <textarea class="tin" id="b64in" rows="6" placeholder="输入文本或 Base64 字符串…"></textarea>
        <div class="trow">
          <button class="tbtn" data-do="enc">编码</button>
          <button class="tbtn" data-do="dec">解码</button>
          <button class="tbtn ghost" data-copy="#b64out">复制结果</button>
        </div>
        <textarea class="tin out" id="b64out" rows="6" readonly placeholder="结果"></textarea>`;
      const inp = $('#b64in', box), out = $('#b64out', box);
      box.addEventListener('click', e => {
        const b = e.target.closest('[data-do]');
        if (!b) return;
        if (!inp.value.trim()) return;
        try {
          out.value = b.dataset.do === 'enc' ? b64enc(inp.value) : b64dec(inp.value);
        } catch (err) {
          out.value = '';
          toast(en() ? 'Not a valid Base64 string' : '不是合法的 Base64 字符串', 'warn');
        }
      });
    }
  });

  /* URL 编解码 */
  reg({
    id: 'url', n: 'URL 编解码', cat: 'text', icon: '#i-link',
    desc: '百分号编码与解码，保留链接结构',
    render(box) {
      box.innerHTML = `
        <div class="tp-h"><b>URL 编解码</b><small>encodeURIComponent / decodeURIComponent</small></div>
        <textarea class="tin" id="urlIn" rows="5" placeholder="https://example.com/搜索?q=无限桌面"></textarea>
        <div class="trow">
          <button class="tbtn" data-u="enc">编码</button>
          <button class="tbtn" data-u="dec">解码</button>
          <button class="tbtn ghost" data-copy="#urlOut">复制结果</button>
        </div>
        <textarea class="tin out" id="urlOut" rows="5" readonly placeholder="结果"></textarea>`;
      const inp = $('#urlIn', box), out = $('#urlOut', box);
      box.addEventListener('click', e => {
        const b = e.target.closest('[data-u]');
        if (!b || !inp.value) return;
        try {
          out.value = b.dataset.u === 'enc' ? encodeURIComponent(inp.value) : decodeURIComponent(inp.value);
        } catch (err) {
          toast(en() ? 'Malformed percent-encoding' : '百分号编码不完整', 'warn');
        }
      });
    }
  });

  /* Hash */
  reg({
    id: 'hash', n: 'Hash 计算', cat: 'text', icon: '#i-hash',
    desc: 'SHA-1 / SHA-256 / SHA-384 / SHA-512',
    render(box) {
      box.innerHTML = `
        <div class="tp-h"><b>Hash 计算</b><small>使用系统 WebCrypto，全程本地计算</small></div>
        <textarea class="tin" id="hsIn" rows="5" placeholder="输入要计算摘要的文本…"></textarea>
        <div class="trow">
          ${['SHA-1', 'SHA-256', 'SHA-384', 'SHA-512'].map(a =>
            `<button class="tbtn" data-h="${a}">${a}</button>`).join('')}
        </div>
        <div class="tlist" id="hsOut"></div>`;
      const inp = $('#hsIn', box), out = $('#hsOut', box);
      box.addEventListener('click', async e => {
        const b = e.target.closest('[data-h]');
        if (!b) return;
        if (!inp.value) return toast(en() ? 'Enter some text first' : '先输入内容', 'warn');
        if (!global.crypto || !crypto.subtle) {
          return toast(en() ? 'WebCrypto unavailable here' : '当前环境不支持 WebCrypto，请用 http:// 打开', 'warn');
        }
        try {
          const buf = await crypto.subtle.digest(b.dataset.h, new TextEncoder().encode(inp.value));
          const hex = [...new Uint8Array(buf)].map(x => x.toString(16).padStart(2, '0')).join('');
          out.innerHTML = `
            <div class="tres"><span>${b.dataset.h}</span><code>${hex}</code></div>
            <div class="trow"><button class="tbtn ghost" data-copyval="${hex}">复制 ${b.dataset.h}</button></div>`;
          out.querySelector('[data-copyval]').addEventListener('click', () => copy(hex));
        } catch (err) {
          toast(String(err.message || err), 'warn');
        }
      });
    }
  });

  /* 正则测试 */
  reg({
    id: 'regex', n: '正则测试器', cat: 'text', icon: '#i-search',
    desc: '实时高亮匹配项与分组',
    render(box) {
      box.innerHTML = `
        <div class="tp-h"><b>正则测试器</b><small>支持 g / i / m / s / u 标记</small></div>
        <div class="tfield"><label>表达式</label><input class="tline" id="rePat" value="(\\w+)@(\\w+)\\.com" spellcheck="false"></div>
        <div class="tflags">
          ${['g', 'i', 'm', 's', 'u'].map(f => `<label class="tchk"><input type="checkbox" data-f="${f}" ${f === 'g' ? 'checked' : ''}><span>${f}</span></label>`).join('')}
        </div>
        <textarea class="tin" id="reTxt" rows="6" placeholder="在此粘贴要匹配的文本…">联系 routine@example.com 或 hello@demo.com</textarea>
        <div class="tlist" id="reOut"></div>`;
      const pat = $('#rePat', box), txt = $('#reTxt', box), out = $('#reOut', box);
      const run = () => {
        const flags = $$('[data-f]', box).filter(c => c.checked).map(c => c.dataset.f).join('');
        let re;
        try { re = new RegExp(pat.value, flags); }
        catch (err) { out.innerHTML = `<div class="terr">${esc(err.message)}</div>`; return; }
        const src = txt.value;
        if (!flags.includes('g')) {
          const m = re.exec(src);
          out.innerHTML = m
            ? `<div class="tres"><span>${en() ? 'Match' : '匹配'}</span><code>${esc(m[0])} @ ${m.index}</code></div>` +
              m.slice(1).map((g, i) => `<div class="tres"><span>$${i + 1}</span><code>${esc(g === undefined ? '—' : g)}</code></div>`).join('')
            : `<div class="tempty">${en() ? 'No match' : '没有匹配'}</div>`;
          return;
        }
        const rows = [];
        let m, n = 0;
        while ((m = re.exec(src)) && n < 200) {
          rows.push(`<div class="tres"><span>#${++n} @ ${m.index}</span><code>${esc(m[0]) || '(空)'}</code></div>`);
          if (m[0] === '') re.lastIndex++;
        }
        out.innerHTML = rows.length
          ? `<div class="tcount">${en() ? `${rows.length} matches` : `共 ${rows.length} 处匹配`}</div>${rows.join('')}`
          : `<div class="tempty">${en() ? 'No match' : '没有匹配'}</div>`;
      };
      pat.addEventListener('input', run);
      txt.addEventListener('input', run);
      box.addEventListener('change', e => { if (e.target.closest('[data-f]')) run(); });
      run();
    }
  });

  /* 文本对比 */
  reg({
    id: 'diff', n: '文本差异对比', cat: 'text', icon: '#i-code',
    desc: '逐行比较，标记新增与删除',
    render(box) {
      box.innerHTML = `
        <div class="tp-h"><b>文本差异对比</b><small>按行比较，绿色为新增、红色为删除</small></div>
        <div class="tcols">
          <textarea class="tin" id="dfA" rows="8" placeholder="原文本"></textarea>
          <textarea class="tin" id="dfB" rows="8" placeholder="新文本"></textarea>
        </div>
        <div class="trow"><button class="tbtn" data-diff>开始对比</button>
          <span class="thint">${en() ? 'Line based LCS' : '基于最长公共子序列'}</span></div>
        <div class="tlist diffbox" id="dfOut"></div>`;
      const A = $('#dfA', box), B = $('#dfB', box), out = $('#dfOut', box);
      box.addEventListener('click', e => {
        if (!e.target.closest('[data-diff]')) return;
        const rows = diffLines(A.value, B.value);
        let add = 0, del = 0;
        out.innerHTML = rows.map(r => {
          if (r.t === '+') add++;
          if (r.t === '-') del++;
          const mark = r.t === '+' ? '+' : r.t === '-' ? '−' : ' ';
          return `<div class="dl ${r.t === '+' ? 'add' : r.t === '-' ? 'del' : ''}"><i>${mark}</i><span>${esc(r.s) || '&nbsp;'}</span></div>`;
        }).join('');
        out.insertAdjacentHTML('afterbegin',
          `<div class="tcount">+${add} / −${del}</div>`);
      });
    }
  });

  /* JSON */
  reg({
    id: 'json', n: 'JSON 格式化', cat: 'text', icon: '#i-code',
    desc: '格式化、压缩与语法检查',
    render(box) {
      box.innerHTML = `
        <div class="tp-h"><b>JSON 格式化</b><small>缩进 2 空格，出错时给出位置提示</small></div>
        <textarea class="tin" id="jsIn" rows="9" placeholder='{"name":"无限桌面","version":3}'></textarea>
        <div class="trow">
          <button class="tbtn" data-j="fmt">格式化</button>
          <button class="tbtn" data-j="min">压缩</button>
          <button class="tbtn ghost" data-copy="#jsOut">复制结果</button>
        </div>
        <textarea class="tin out" id="jsOut" rows="9" readonly placeholder="结果"></textarea>`;
      const inp = $('#jsIn', box), out = $('#jsOut', box);
      box.addEventListener('click', e => {
        const b = e.target.closest('[data-j]');
        if (!b) return;
        try {
          const obj = JSON.parse(inp.value);
          out.value = b.dataset.j === 'fmt' ? JSON.stringify(obj, null, 2) : JSON.stringify(obj);
        } catch (err) {
          out.value = '';
          toast((en() ? 'Invalid JSON: ' : 'JSON 语法错误：') + err.message, 'warn');
        }
      });
    }
  });

  /* ============================================================
     格式转换
     ============================================================ */

  /* 时间戳 */
  reg({
    id: 'ts', n: '时间戳转换', cat: 'conv', icon: '#i-clock',
    desc: '秒 / 毫秒与本地时间互转',
    render(box) {
      const now = Date.now();
      box.innerHTML = `
        <div class="tp-h"><b>时间戳转换</b><small>自动识别秒与毫秒，支持 10 位 / 13 位</small></div>
        <div class="tfield"><label>时间戳</label><input class="tline" id="tsIn" value="${now}">
          <button class="tbtn sm" data-ts="now">现在</button></div>
        <div class="trow"><button class="tbtn" data-ts="go">转换</button>
          <button class="tbtn ghost" data-ts="fromnow">用当前时间反向填</button></div>
        <div class="tlist" id="tsOut"></div>
        <div class="tfield" style="margin-top:10px"><label>日期时间</label><input class="tline" id="tsDate" value="${fmtDate(new Date())}">
          <button class="tbtn sm" data-ts="back">转时间戳</button></div>`;
      const inp = $('#tsIn', box), out = $('#tsOut', box), dateIn = $('#tsDate', box);
      const render = () => {
        const raw = inp.value.trim();
        if (!/^-?\d+$/.test(raw)) { out.innerHTML = `<div class="terr">${en() ? 'Digits only' : '请输入纯数字时间戳'}</div>`; return; }
        let n = Number(raw);
        if (raw.replace('-', '').length <= 10) n *= 1000;
        const d = new Date(n);
        if (isNaN(d.getTime())) { out.innerHTML = `<div class="terr">${en() ? 'Out of range' : '时间超出范围'}</div>`; return; }
        const diff = Math.round((n - Date.now()) / 1000);
        const rel = Math.abs(diff) < 60 ? (en() ? 'just now' : '刚刚')
          : (diff > 0 ? `${en() ? 'in' : ''} ${Math.abs(diff) < 3600 ? Math.round(diff / 60) + (en() ? ' min' : ' 分钟') : Math.round(diff / 3600) + (en() ? ' h' : ' 小时')}${en() ? '' : '后'}` : `${Math.round(-diff / 60)}${en() ? ' min ago' : ' 分钟前'}`);
        out.innerHTML = [
          ['本地时间', fmtDate(d, true)],
          ['UTC', d.toUTCString()],
          ['ISO 8601', d.toISOString()],
          ['秒', String(Math.floor(n / 1000))],
          ['毫秒', String(n)],
          [en() ? 'Weekday' : '星期', (en() ? ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'] : ['周日', '周一', '周二', '周三', '周四', '周五', '周六'])[d.getDay()]],
          [en() ? 'Relative' : '相对现在', rel]
        ].map(([k, v]) => `<div class="tres"><span>${k}</span><code>${esc(v)}</code></div>`).join('');
      };
      box.addEventListener('click', e => {
        const b = e.target.closest('[data-ts]');
        if (!b) return;
        const k = b.dataset.ts;
        if (k === 'now') { inp.value = Date.now(); render(); }
        if (k === 'go') render();
        if (k === 'fromnow') { dateIn.value = fmtDate(new Date()); inp.value = Date.now(); render(); }
        if (k === 'back') {
          const d = new Date(dateIn.value.replace(/-/g, '/'));
          if (isNaN(d.getTime())) return toast(en() ? 'Cannot parse that date' : '这个日期解析不了', 'warn');
          inp.value = d.getTime();
          render();
        }
      });
      render();
    }
  });

  /* 进制转换 */
  reg({
    id: 'radix', n: '进制转换', cat: 'conv', icon: '#i-grid',
    desc: '2 / 8 / 10 / 16 进制互转，支持大整数',
    render(box) {
      box.innerHTML = `
        <div class="tp-h"><b>进制转换</b><small>使用 BigInt，超过 2^53 也不会丢精度</small></div>
        <div class="tfield"><label>数值</label><input class="tline" id="rxIn" value="255">
          <select class="tsel" id="rxBase">${[2, 8, 10, 16].map(b => `<option value="${b}" ${b === 10 ? 'selected' : ''}>${b} 进制</option>`).join('')}</select></div>
        <div class="tlist" id="rxOut"></div>`;
      const inp = $('#rxIn', box), base = $('#rxBase', box), out = $('#rxOut', box);
      const run = () => {
        const raw = inp.value.trim().replace(/^0[xbo]/i, '');
        if (!raw) { out.innerHTML = ''; return; }
        let v = null;
        try {
          const baseN = +base.value;
          const b = BigInt(baseN);
          let acc = 0n;
          for (const ch of raw.toLowerCase()) {
            const d = parseInt(ch, 36);
            if (isNaN(d) || d >= baseN) throw new Error('bad');
            acc = acc * b + BigInt(d);
          }
          v = acc;
        } catch (e) { v = null; }
        if (v === null) {
          out.innerHTML = `<div class="terr">${en() ? 'Not a valid number for this base' : '该进制下不是合法数字'}</div>`;
          return;
        }
        out.innerHTML = [
          ['BIN', v.toString(2)],
          ['OCT', v.toString(8)],
          ['DEC', v.toString(10)],
          ['HEX', v.toString(16).toUpperCase()]
        ].map(([k, val]) => `<div class="tres"><span>${k}</span><code>${esc(val)}</code></div>`).join('');
      };
      inp.addEventListener('input', run);
      base.addEventListener('change', run);
      run();
    }
  });

  /* 单位换算 */
  reg({
    id: 'unit', n: '单位换算', cat: 'conv', icon: '#i-ruler',
    desc: '长度 / 重量 / 面积 / 体积 / 速度 / 数据 / 温度',
    render(box) {
      const UNITS = {
        '长度': { m: ['米', 1], km: ['千米', 1000], cm: ['厘米', .01], mm: ['毫米', .001], mi: ['英里', 1609.344], yd: ['码', .9144], ft: ['英尺', .3048], in: ['英寸', .0254], li: ['里', 500], chi: ['尺', 1 / 3] },
        '重量': { kg: ['千克', 1], g: ['克', .001], t: ['吨', 1000], lb: ['磅', .45359237], oz: ['盎司', .028349523], jin: ['斤', .5], liang: ['两', .05] },
        '面积': { m2: ['平方米', 1], km2: ['平方千米', 1e6], cm2: ['平方厘米', 1e-4], ha: ['公顷', 1e4], mu: ['亩', 666.6667], ft2: ['平方英尺', .09290304] },
        '体积': { l: ['升', 1], ml: ['毫升', .001], m3: ['立方米', 1000], gal: ['加仑（美）', 3.785411784] },
        '速度': { ms: ['米/秒', 1], kmh: ['千米/时', 1 / 3.6], mph: ['英里/时', .44704], kn: ['节', .514444] },
        '数据': { b: ['字节 B', 1], kb: ['KB', 1024], mb: ['MB', 1048576], gb: ['GB', 1073741824], tb: ['TB', 1099511627776] }
      };
      const keys = Object.keys(UNITS);
      box.innerHTML = `
        <div class="tp-h"><b>单位换算</b><small>常用公制与英制单位，温度单独处理</small></div>
        <div class="tfield"><label>类别</label>
          <select class="tsel" id="unCat">${keys.concat(['温度']).map(k => `<option>${k}</option>`).join('')}</select></div>
        <div class="tfield"><label>数值</label><input class="tline" id="unVal" value="1" inputmode="decimal"></div>
        <div class="tcols two">
          <div class="tfield"><label>从</label><select class="tsel" id="unFrom"></select></div>
          <div class="tfield"><label>到</label><select class="tsel" id="unTo"></select></div>
        </div>
        <div class="tresult" id="unOut">—</div>
        <div class="tlist" id="unAll"></div>`;
      const cat = $('#unCat', box), from = $('#unFrom', box), to = $('#unTo', box);
      const val = $('#unVal', box), out = $('#unOut', box), all = $('#unAll', box);

      const temp = { c: ['摄氏度 °C', 1], f: ['华氏度 °F', 1], k: ['开尔文 K', 1] };
      const fill = () => {
        const map = cat.value === '温度' ? temp : UNITS[cat.value];
        const html = Object.entries(map).map(([k, v]) => `<option value="${k}">${v[0]}</option>`).join('');
        from.innerHTML = html;
        to.innerHTML = html;
        to.selectedIndex = 1;
        run();
      };
      const conv = (v, a, b, isTemp) => {
        if (isTemp) {
          const c = a === 'c' ? v : a === 'f' ? (v - 32) * 5 / 9 : v - 273.15;
          return b === 'c' ? c : b === 'f' ? c * 9 / 5 + 32 : c + 273.15;
        }
        const map = UNITS[cat.value];
        return v * map[a][1] / map[b][1];
      };
      const run = () => {
        const v = parseFloat(val.value);
        if (isNaN(v)) { out.textContent = '—'; all.innerHTML = ''; return; }
        const isTemp = cat.value === '温度';
        const map = isTemp ? temp : UNITS[cat.value];
        const r = conv(v, from.value, to.value, isTemp);
        out.textContent = `${(+r.toFixed(6))} ${map[to.value][0]}`;
        all.innerHTML = Object.keys(map).map(k => {
          if (k === to.value) return '';
          const x = conv(v, from.value, k, isTemp);
          return `<div class="tres"><span>${map[k][0]}</span><code>${+x.toFixed(6)}</code></div>`;
        }).join('');
      };
      cat.addEventListener('change', fill);
      [from, to].forEach(s => s.addEventListener('change', run));
      val.addEventListener('input', run);
      fill();
    }
  });

  /* 颜色工具 */
  reg({
    id: 'color', n: '颜色工具', cat: 'conv', icon: '#i-palette',
    desc: 'HEX / RGB / HSL 互转与色阶',
    render(box) {
      box.innerHTML = `
        <div class="tp-h"><b>颜色工具</b><small>取色、格式互转、深浅色阶与对比度</small></div>
        <div class="tfield"><label>颜色</label>
          <input type="color" class="tcolor" id="clPick" value="#6C5CE7">
          <input class="tline" id="clHex" value="#6C5CE7" spellcheck="false"></div>
        <div class="tlist" id="clOut"></div>
        <div class="tscale" id="clScale"></div>
        <div class="tlist" id="clContrast"></div>`;
      const pick = $('#clPick', box), hex = $('#clHex', box), out = $('#clOut', box);
      const scale = $('#clScale', box), ct = $('#clContrast', box);

      const hex2rgb = h => {
        h = h.replace('#', '').trim();
        if (h.length === 3) h = h.split('').map(c => c + c).join('');
        if (!/^[0-9a-f]{6}$/i.test(h)) return null;
        return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
      };
      const rgb2hsl = (r, g, b) => {
        r /= 255; g /= 255; b /= 255;
        const mx = Math.max(r, g, b), mn = Math.min(r, g, b);
        let h = 0, s = 0; const l = (mx + mn) / 2;
        if (mx !== mn) {
          const d = mx - mn;
          s = l > .5 ? d / (2 - mx - mn) : d / (mx + mn);
          h = mx === r ? (g - b) / d + (g < b ? 6 : 0) : mx === g ? (b - r) / d + 2 : (r - g) / d + 4;
          h *= 60;
        }
        return [Math.round(h), Math.round(s * 100), Math.round(l * 100)];
      };
      const lum = (r, g, b) => {
        const f = c => { c /= 255; return c <= .03928 ? c / 12.92 : Math.pow((c + .055) / 1.055, 2.4); };
        return .2126 * f(r) + .7152 * f(g) + .0722 * f(b);
      };

      const run = () => {
        const rgb = hex2rgb(hex.value);
        if (!rgb) { out.innerHTML = `<div class="terr">${en() ? 'Use #RGB or #RRGGBB' : '请输入 #RGB 或 #RRGGBB'}</div>`; return; }
        const [r, g, b] = rgb;
        const h = '#' + rgb.map(x => x.toString(16).padStart(2, '0')).join('').toUpperCase();
        pick.value = h;
        const hsl = rgb2hsl(r, g, b);
        out.innerHTML = [
          ['HEX', h],
          ['RGB', `rgb(${r}, ${g}, ${b})`],
          ['HSL', `hsl(${hsl[0]}, ${hsl[1]}%, ${hsl[2]}%)`],
          ['RGBA', `rgba(${r}, ${g}, ${b}, 1)`]
        ].map(([k, v]) => `<div class="tres"><span>${k}</span><code>${v}</code></div>`).join('');

        const L = lum(r, g, b);
        const cw = (1.05) / (L + .05), cb = (L + .05) / .05;
        ct.innerHTML = `<div class="tres"><span>${en() ? 'On white' : '白底对比'}</span><code>${cw.toFixed(2)}:1 ${cw >= 4.5 ? '✓ AA' : '✗'}</code></div>` +
          `<div class="tres"><span>${en() ? 'On black' : '黑底对比'}</span><code>${cb.toFixed(2)}:1 ${cb >= 4.5 ? '✓ AA' : '✗'}</code></div>`;

        scale.innerHTML = [95, 85, 72, 58, 44, 30, 18].map(l => {
          const k = (100 - Math.abs(l - hsl[2])) / 100;
          const mix = l > hsl[2] ? 255 : 0;
          const f = v => Math.round(v + (mix - v) * Math.abs(l - hsl[2]) / 100 * 1.1);
          const c = `#${[f(r), f(g), f(b)].map(x => Math.min(255, Math.max(0, x)).toString(16).padStart(2, '0')).join('')}`;
          return `<button class="sw" style="background:${c}" data-hex="${c}" title="${c.toUpperCase()}">${l}</button>`;
        }).join('');
      };
      hex.addEventListener('input', run);
      pick.addEventListener('input', () => { hex.value = pick.value.toUpperCase(); run(); });
      scale.addEventListener('click', e => {
        const b = e.target.closest('[data-hex]');
        if (!b) return;
        hex.value = b.dataset.hex.toUpperCase();
        run();
      });
      run();
    }
  });

  /* ============================================================
     生成器
     ============================================================ */

  /* 密码 */
  reg({
    id: 'pwd', n: '密码生成器', cat: 'gen', icon: '#i-key',
    desc: '本地随机，可选字符集与长度',
    render(box) {
      box.innerHTML = `
        <div class="tp-h"><b>密码生成器</b><small>使用 crypto.getRandomValues，不联网、不记录</small></div>
        <div class="tpwd" id="pwOut">点击生成</div>
        <div class="trow"><button class="tbtn" data-pw>生成</button>
          <button class="tbtn ghost" data-copy="#pwOut">复制</button></div>
        <div class="tfield"><label>长度</label>
          <input type="range" min="6" max="48" value="18" id="pwLen" class="trange"><b class="tval" id="pwLenV">18</b></div>
        <div class="tflags">
          ${[['lower', '小写 a-z', 1], ['upper', '大写 A-Z', 1], ['digit', '数字 0-9', 1], ['sym', '符号 !@#', 1], ['noamb', '排除易混 0O1lI', 0]]
            .map(([k, n, on]) => `<label class="tchk"><input type="checkbox" data-p="${k}" ${on ? 'checked' : ''}><span>${n}</span></label>`).join('')}
        </div>
        <div class="tmeter"><i id="pwBar"></i></div>
        <div class="thint" id="pwHint"></div>`;
      const out = $('#pwOut', box), len = $('#pwLen', box), lenV = $('#pwLenV', box);
      const bar = $('#pwBar', box), hint = $('#pwHint', box);
      const gen = () => {
        const sets = {
          lower: 'abcdefghijkmnopqrstuvwxyz', upper: 'ABCDEFGHJKLMNPQRSTUVWXYZ',
          digit: '23456789', sym: '!@#$%^&*()-_=+[]{};:,.?'
        };
        if ($('[data-p="noamb"]', box).checked === false) {
          sets.lower += 'l'; sets.upper += 'IO'; sets.digit += '01';
        }
        let pool = '', need = [];
        ['lower', 'upper', 'digit', 'sym'].forEach(k => {
          if ($(`[data-p="${k}"]`, box).checked) { pool += sets[k]; need.push(sets[k]); }
        });
        if (!pool) { out.textContent = '至少选一种字符'; return; }
        const n = +len.value;
        const rnd = max => {
          const a = new Uint32Array(1);
          crypto.getRandomValues(a);
          return a[0] % max;
        };
        const chars = need.map(s => s[rnd(s.length)]);
        while (chars.length < n) chars.push(pool[rnd(pool.length)]);
        for (let i = chars.length - 1; i > 0; i--) {
          const j = rnd(i + 1);
          [chars[i], chars[j]] = [chars[j], chars[i]];
        }
        const pw = chars.slice(0, n).join('');
        out.textContent = pw;
        out.dataset.pw = pw;
        const bits = Math.round(n * Math.log2(pool.length));
        bar.style.width = Math.min(100, bits / 1.4) + '%';
        bar.className = bits < 50 ? 'weak' : bits < 80 ? 'mid' : 'strong';
        hint.textContent = `${en() ? 'Entropy' : '熵'} ≈ ${bits} bit · ${bits < 50 ? (en() ? 'weak' : '偏弱') : bits < 80 ? (en() ? 'ok' : '中等') : (en() ? 'strong' : '很强')}`;
      };
      box.addEventListener('click', e => {
        if (e.target.closest('[data-pw]')) gen();
      });
      len.addEventListener('input', () => { lenV.textContent = len.value; gen(); });
      box.addEventListener('change', e => { if (e.target.closest('[data-p]')) gen(); });
      gen();
    }
  });

  /* UUID */
  reg({
    id: 'uuid', n: 'UUID 生成器', cat: 'gen', icon: '#i-key',
    desc: '批量生成 v4 随机 UUID',
    render(box) {
      box.innerHTML = `
        <div class="tp-h"><b>UUID 生成器</b><small>RFC 4122 版本 4，随机数来自系统熵源</small></div>
        <div class="tfield"><label>数量</label><input class="tline" id="uuN" value="5" style="max-width:90px">
          <button class="tbtn sm" data-uu>生成</button>
          <button class="tbtn ghost sm" data-copyall>复制全部</button></div>
        <div class="tlist mono" id="uuOut"></div>`;
      const n = $('#uuN', box), out = $('#uuOut', box);
      const uuid = () => {
        if (crypto.randomUUID) return crypto.randomUUID();
        const b = new Uint8Array(16);
        crypto.getRandomValues(b);
        b[6] = (b[6] & 0x0f) | 0x40;
        b[8] = (b[8] & 0x3f) | 0x80;
        const h = [...b].map(x => x.toString(16).padStart(2, '0')).join('');
        return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
      };
      const gen = () => {
        const k = Math.max(1, Math.min(50, +n.value || 1));
        out.innerHTML = [...Array(k)].map(() => `<div class="tres"><code>${uuid()}</code></div>`).join('');
      };
      box.addEventListener('click', e => {
        if (e.target.closest('[data-uu]')) gen();
        if (e.target.closest('[data-copyall]')) copy($$('code', out).map(c => c.textContent).join('\n'));
      });
      gen();
    }
  });

  /* ============================================================
     图片工具
     ============================================================ */

  /* 图片压缩 / 转格式 */
  reg({
    id: 'imgc', n: '图片压缩 / 转格式', cat: 'image', icon: '#i-image',
    desc: '本地压缩、缩放并导出 JPG / WebP / PNG',
    render(box) {
      box.innerHTML = `
        <div class="tp-h"><b>图片压缩 / 转格式</b><small>在浏览器内用 Canvas 处理，图片不会离开本机</small></div>
        <label class="tdrop" id="icDrop">
          <input type="file" accept="image/*" id="icFile" hidden>
          <svg class="ic"><use href="#i-image"/></svg>
          <b>选择图片或拖到这里</b><small>支持 PNG / JPG / WebP / GIF 首帧</small>
        </label>
        <div class="tfield"><label>最长边</label><input class="tline" id="icMax" value="1920" style="max-width:100px">
          <label style="margin-left:12px">质量</label><input type="range" min="30" max="100" value="82" id="icQ" class="trange"><b class="tval" id="icQV">82</b>
          <select class="tsel" id="icFmt" style="margin-left:8px">
            <option value="image/jpeg">JPG</option><option value="image/webp">WebP</option><option value="image/png">PNG</option>
          </select></div>
        <div class="trow"><button class="tbtn" data-ic-run>开始处理</button>
          <button class="tbtn ghost" data-ic-dl disabled>保存图片</button></div>
        <div class="tprev" id="icPrev"></div>
        <div class="tlist" id="icOut"></div>`;
      const file = $('#icFile', box), drop = $('#icDrop', box), prev = $('#icPrev', box), out = $('#icOut', box);
      const q = $('#icQ', box), qv = $('#icQV', box);
      let img = null, result = null, srcSize = 0;
      q.addEventListener('input', () => qv.textContent = q.value);

      const load = f => {
        if (!f || !f.type.startsWith('image/')) return;
        srcSize = f.size;
        const url = URL.createObjectURL(f);
        img = new Image();
        img.onload = () => {
          prev.innerHTML = `<img src="${url}" alt="">`;
          out.innerHTML = `<div class="tres"><span>${en() ? 'Source' : '原图'}</span><code>${img.naturalWidth}×${img.naturalHeight} · ${fmtSize(f.size)}</code></div>`;
          result = null;
          $('[data-ic-dl]', box).disabled = true;
        };
        img.src = url;
      };
      file.addEventListener('change', () => load(file.files[0]));
      drop.addEventListener('dragover', e => { e.preventDefault(); drop.classList.add('hot'); });
      drop.addEventListener('dragleave', () => drop.classList.remove('hot'));
      drop.addEventListener('drop', e => {
        e.preventDefault(); drop.classList.remove('hot');
        load(e.dataTransfer.files[0]);
      });

      box.addEventListener('click', async e => {
        if (e.target.closest('[data-ic-run]')) {
          if (!img) return toast(en() ? 'Pick an image first' : '先选择一张图片', 'warn');
          const max = Math.max(16, +$('#icMax', box).value || 1920);
          const scale = Math.min(1, max / Math.max(img.naturalWidth, img.naturalHeight));
          const cv = document.createElement('canvas');
          cv.width = Math.round(img.naturalWidth * scale);
          cv.height = Math.round(img.naturalHeight * scale);
          const ctx = cv.getContext('2d');
          if ($('#icFmt', box).value === 'image/jpeg') { ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, cv.width, cv.height); }
          ctx.drawImage(img, 0, 0, cv.width, cv.height);
          const mime = $('#icFmt', box).value;
          const blob = await new Promise(r => cv.toBlob(r, mime, +q.value / 100));
          if (!blob) return toast(en() ? 'Export failed' : '导出失败，换个格式试试', 'warn');
          result = { blob, mime };
          prev.innerHTML = `<img src="${URL.createObjectURL(blob)}" alt="">`;
          const saved = srcSize ? Math.round((1 - blob.size / srcSize) * 100) : 0;
          out.innerHTML = `<div class="tres"><span>${en() ? 'Result' : '处理后'}</span><code>${cv.width}×${cv.height} · ${fmtSize(blob.size)}</code></div>
            <div class="tres"><span>${en() ? 'Size change' : '体积变化'}</span><code>${saved >= 0 ? '−' : '+'}${Math.abs(saved)}%</code></div>`;
          $('[data-ic-dl]', box).disabled = false;
        }
        if (e.target.closest('[data-ic-dl]') && result) {
          const ext = result.mime === 'image/jpeg' ? 'jpg' : result.mime === 'image/webp' ? 'webp' : 'png';
          UI.download(result.blob, `infinitedesk-${Date.now()}.${ext}`);
        }
      });
    }
  });

  /* 图片取色 */
  reg({
    id: 'pick', n: '图片取色器', cat: 'image', icon: '#i-palette',
    desc: '点图取色，自动提取主色板',
    render(box) {
      box.innerHTML = `
        <div class="tp-h"><b>图片取色器</b><small>点击图片任意位置取色，下方给出主色板</small></div>
        <label class="tdrop small">
          <input type="file" accept="image/*" id="pkFile" hidden>
          <svg class="ic"><use href="#i-image"/></svg><b>选择图片</b>
        </label>
        <div class="tpickwrap"><canvas id="pkCanvas"></canvas></div>
        <div class="tpickbar">
          <span class="tpickdot" id="pkDot"></span>
          <code id="pkHex">#000000</code>
          <button class="tbtn sm ghost" data-copy="#pkHex">复制</button>
          <span class="thint" id="pkPos">—</span>
        </div>
        <div class="tscale" id="pkPalette"></div>`;
      const file = $('#pkFile', box), cv = $('#pkCanvas', box), dot = $('#pkDot', box);
      const hexEl = $('#pkHex', box), pos = $('#pkPos', box), pal = $('#pkPalette', box);

      file.addEventListener('change', () => {
        const f = file.files[0];
        if (!f) return;
        const url = URL.createObjectURL(f);
        const im = new Image();
        im.onload = () => {
          const max = 620;
          const s = Math.min(1, max / Math.max(im.naturalWidth, im.naturalHeight));
          cv.width = Math.round(im.naturalWidth * s);
          cv.height = Math.round(im.naturalHeight * s);
          cv.style.display = 'block';
          const ctx = cv.getContext('2d');
          ctx.drawImage(im, 0, 0, cv.width, cv.height);
          palette(ctx, cv.width, cv.height);
        };
        im.src = url;
      });

      const palette = (ctx, w, h) => {
        const d = ctx.getImageData(0, 0, w, h).data;
        const bucket = new Map();
        for (let i = 0; i < d.length; i += 4 * 7) {
          if (d[i + 3] < 128) continue;
          const key = `${d[i] >> 4},${d[i + 1] >> 4},${d[i + 2] >> 4}`;
          const e = bucket.get(key) || { n: 0, r: 0, g: 0, b: 0 };
          e.n++; e.r += d[i]; e.g += d[i + 1]; e.b += d[i + 2];
          bucket.set(key, e);
        }
        const top = [...bucket.values()].sort((a, b) => b.n - a.n).slice(0, 10);
        pal.innerHTML = top.map(e => {
          const c = `#${[e.r / e.n, e.g / e.n, e.b / e.n].map(x => Math.round(x).toString(16).padStart(2, '0')).join('')}`;
          return `<button class="sw" style="background:${c}" data-hex="${c}" title="${c.toUpperCase()}"></button>`;
        }).join('');
      };

      cv.addEventListener('click', e => {
        const r = cv.getBoundingClientRect();
        const x = Math.round((e.clientX - r.left) * cv.width / r.width);
        const y = Math.round((e.clientY - r.top) * cv.height / r.height);
        const d = cv.getContext('2d').getImageData(x, y, 1, 1).data;
        const c = `#${[d[0], d[1], d[2]].map(v => v.toString(16).padStart(2, '0')).join('')}`;
        hexEl.textContent = c.toUpperCase();
        dot.style.background = c;
        pos.textContent = `${x}, ${y}`;
      });
      pal.addEventListener('click', e => {
        const b = e.target.closest('[data-hex]');
        if (!b) return;
        hexEl.textContent = b.dataset.hex.toUpperCase();
        dot.style.background = b.dataset.hex;
        copy(b.dataset.hex.toUpperCase());
      });
    }
  });

  /* ============================================================
     网络与编码
     ============================================================ */

  /* 子网计算 */
  reg({
    id: 'subnet', n: 'IP 子网计算', cat: 'net', icon: '#i-wifi',
    desc: 'IPv4 掩码、网段、广播与可用主机数',
    render(box) {
      box.innerHTML = `
        <div class="tp-h"><b>IP 子网计算</b><small>输入 IPv4 与掩码位数，得到完整网段信息</small></div>
        <div class="tfield"><label>IP</label><input class="tline" id="snIp" value="192.168.1.10" spellcheck="false">
          <span style="margin-left:8px;color:var(--ink-3)">/</span>
          <input class="tline" id="snPfx" value="24" style="max-width:64px"></div>
        <div class="trow"><button class="tbtn" data-sn>计算</button>
          <button class="tbtn ghost" data-sn-copy>复制结果</button></div>
        <div class="tlist" id="snOut"></div>`;
      const ip = $('#snIp', box), pfx = $('#snPfx', box), out = $('#snOut', box);
      const calc = () => {
        const parts = ip.value.trim().split('.');
        if (parts.length !== 4 || parts.some(p => !/^\d{1,3}$/.test(p) || +p > 255)) {
          out.innerHTML = `<div class="terr">${en() ? 'Invalid IPv4 address' : 'IPv4 地址不合法'}</div>`;
          return;
        }
        const n = Math.max(0, Math.min(32, +pfx.value || 0));
        const v = parts.reduce((a, p) => (a << 8) + +p, 0) >>> 0;
        const mask = n === 0 ? 0 : (0xffffffff << (32 - n)) >>> 0;
        const net = (v & mask) >>> 0;
        const bcast = (net | (~mask >>> 0)) >>> 0;
        const toIp = x => [x >>> 24, (x >>> 16) & 255, (x >>> 8) & 255, x & 255].join('.');
        const hosts = n >= 31 ? (n === 32 ? 1 : 2) : Math.max(0, Math.pow(2, 32 - n) - 2);
        const first = n >= 31 ? net : (net + 1) >>> 0;
        const last = n >= 31 ? bcast : (bcast - 1) >>> 0;
        const cls = (v >>> 24) < 128 ? 'A' : (v >>> 24) < 192 ? 'B' : (v >>> 24) < 224 ? 'C' : (v >>> 24) < 240 ? 'D' : 'E';
        const priv = (v >>> 24) === 10 || ((v >>> 24) === 172 && ((v >>> 16) & 255) >= 16 && ((v >>> 16) & 255) <= 31) || ((v >>> 24) === 192 && ((v >>> 16) & 255) === 168);
        const rows = [
          [en() ? 'Network' : '网段', `${toIp(net)}/${n}`],
          [en() ? 'Mask' : '子网掩码', toIp(mask)],
          [en() ? 'Wildcard' : '反掩码', toIp((~mask) >>> 0)],
          [en() ? 'Broadcast' : '广播地址', toIp(bcast)],
          [en() ? 'Host range' : '可用范围', `${toIp(first)} – ${toIp(last)}`],
          [en() ? 'Hosts' : '可用主机', hosts.toLocaleString()],
          [en() ? 'Class' : '地址类别', `${cls} ${en() ? 'class' : '类'}${priv ? ' · ' + (en() ? 'private' : '内网') : ''}`]
        ];
        out.innerHTML = rows.map(([k, val]) => `<div class="tres"><span>${k}</span><code>${esc(val)}</code></div>`).join('');
      };
      box.addEventListener('click', e => {
        if (e.target.closest('[data-sn]')) calc();
        if (e.target.closest('[data-sn-copy]')) {
          copy($$('.tres code', out).map(c => c.textContent).join('\n'));
        }
      });
      calc();
    }
  });

  /* JWT 解析 */
  reg({
    id: 'jwt', n: 'JWT 解析', cat: 'net', icon: '#i-shield',
    desc: '查看 Header 与 Payload，检查过期时间',
    render(box) {
      box.innerHTML = `
        <div class="tp-h"><b>JWT 解析</b><small>只做 Base64URL 解码，不校验签名，不发送到任何服务器</small></div>
        <textarea class="tin" id="jwIn" rows="4" placeholder="粘贴 eyJhbGciOi... 形式的 token"></textarea>
        <div class="trow"><button class="tbtn" data-jw>解析</button></div>
        <div class="tlist" id="jwOut"></div>`;
      const inp = $('#jwIn', box), out = $('#jwOut', box);
      box.addEventListener('click', e => {
        if (!e.target.closest('[data-jw]')) return;
        const raw = inp.value.trim();
        const parts = raw.split('.');
        if (parts.length < 2) {
          out.innerHTML = `<div class="terr">${en() ? 'Not a JWT' : '不是有效的 JWT'}</div>`;
          return;
        }
        try {
          const head = JSON.parse(b64dec(parts[0]));
          const body = JSON.parse(b64dec(parts[1]));
          const rows = [
            ['Header', JSON.stringify(head, null, 2)],
            ['Payload', JSON.stringify(body, null, 2)]
          ];
          if (body.exp) {
            const exp = new Date(body.exp * 1000);
            rows.push([en() ? 'Expires' : '过期时间', `${fmtDate(exp)} ${exp.getTime() < Date.now() ? (en() ? '(expired)' : '（已过期）') : ''}`]);
          }
          if (body.iat) rows.push([en() ? 'Issued' : '签发时间', fmtDate(new Date(body.iat * 1000))]);
          if (body.nbf) rows.push(['Not before', fmtDate(new Date(body.nbf * 1000))]);
          out.innerHTML = rows.map(([k, v]) =>
            `<div class="tblock"><span>${k}</span><pre>${esc(v)}</pre></div>`).join('');
        } catch (err) {
          out.innerHTML = `<div class="terr">${en() ? 'Decode failed: ' : '解析失败：'}${esc(err.message)}</div>`;
        }
      });
    }
  });

  /* ---------------- 行级 diff ---------------- */
  function diffLines(a, b) {
    const A = a.split('\n'), B = b.split('\n');
    const n = A.length, m = B.length;
    if (n * m > 1.6e6) return [{ t: '~', s: '文本过长，已跳过逐行对比' }];
    const dp = Array.from({ length: n + 1 }, () => new Uint32Array(m + 1));
    for (let i = n - 1; i >= 0; i--) {
      for (let j = m - 1; j >= 0; j--) {
        dp[i][j] = A[i] === B[j] ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1]);
      }
    }
    const out = [];
    let i = 0, j = 0;
    while (i < n && j < m) {
      if (A[i] === B[j]) { out.push({ t: ' ', s: A[i] }); i++; j++; }
      else if (dp[i + 1][j] >= dp[i][j + 1]) { out.push({ t: '-', s: A[i] }); i++; }
      else { out.push({ t: '+', s: B[j] }); j++; }
    }
    while (i < n) out.push({ t: '-', s: A[i++] });
    while (j < m) out.push({ t: '+', s: B[j++] });
    return out;
  }

  /* ============================================================
     窗口
     ============================================================ */
  const Toolbox = {
    cur: null,
    filter: '',

    open(id) {
      const ov = $('#toolwin');
      if (!ov) return;
      ov.classList.add('open');
      this.renderSide();
      const t = TOOLS.find(x => x.id === id) || TOOLS[0];
      this.show(t.id);
      setTimeout(() => { const s = $('#toolSearch'); if (s) s.focus(); }, 80);
    },

    close() { $('#toolwin') && $('#toolwin').classList.remove('open'); },

    renderSide() {
      const side = $('#toolSide');
      const q = this.filter.toLowerCase();
      const list = TOOLS.filter(t => !q || t.n.toLowerCase().includes(q) || t.id.includes(q) || t.desc.includes(q));
      if (!list.length) {
        side.innerHTML = `<div class="tside-empty">${en() ? 'No tool found' : '没有匹配的工具'}</div>`;
        return;
      }
      side.innerHTML = CATS.map(c => {
        const items = list.filter(t => t.cat === c.k);
        if (!items.length) return '';
        return `<div class="tside-group">
          <div class="tside-cat"><svg class="ic"><use href="${c.icon}"/></svg>${T(c.n)}</div>
          ${items.map(t => `<button class="titem ${t.id === this.cur ? 'on' : ''}" data-tool="${t.id}">
            <svg class="ic"><use href="${t.icon}"/></svg><span>${T(t.n)}</span>
          </button>`).join('')}
        </div>`;
      }).join('');
    },

    show(id) {
      const t = TOOLS.find(x => x.id === id);
      if (!t) return;
      this.cur = id;
      this.renderSide();
      const body = $('#toolBody');
      body.scrollTop = 0;
      body.innerHTML = '';
      t.render(body);
      if (global.I18N) I18N.refresh();
    },

    bind() {
      const ov = $('#toolwin');
      if (!ov) return;
      ov.addEventListener('click', e => {
        if (e.target === ov || e.target.closest('[data-tool-close]')) this.close();
        const item = e.target.closest('[data-tool]');
        if (item) this.show(item.dataset.tool);
      });
      const s = $('#toolSearch');
      s.addEventListener('input', () => {
        this.filter = s.value.trim();
        this.renderSide();
      });
      document.addEventListener('keydown', e => {
        if (e.key === 'Escape' && ov.classList.contains('open')) this.close();
      });
    }
  };

  global.Toolbox = Toolbox;
  global.Toolbox.TOOLS = TOOLS;
  global.Toolbox.CATS = CATS;
})(window);
