/* ============================================================
   desktop.js — 网格、拖拽缩放、吸附、右键菜单、Dock
   ============================================================ */
(function (global) {
  'use strict';

  const { $, $$, toast } = UI;

  const UNIT = 118, GAP = 16, OX = 46, OY = 42;
  const px = n => n * UNIT + (n - 1) * GAP;
  const gx = c => OX + c * (UNIT + GAP);
  const gy = r => OY + r * (UNIT + GAP);

  /* 现在是不是「Windows 桌面磁贴层」那个窗口。
     桌面层里磁贴用像素坐标（px/py）定位，和控制面板的网格坐标是两套。 */
  const inSurface = () =>
    (document.body && document.body.classList.contains('surface-mode')) ||
    !!(global.Surface && Surface.active);

  /* 多显示器时桌面层窗口铺满整个虚拟桌面，磁贴坐标以主屏为原点，
     所以屏幕上的元素坐标 = 逻辑坐标 + 主屏偏移 */
  const offX = () => (inSurface() && global.Surface && Number.isFinite(Surface.offX)) ? Surface.offX : 0;
  const offY = () => (inSurface() && global.Surface && Number.isFinite(Surface.offY)) ? Surface.offY : 0;

  const clamp = (v, a, b) => Math.max(a, Math.min(v, b));

  /* 一颗磁贴的「逻辑矩形」（主屏坐标系）：优先 px/py，其次 col/row 网格 */
  const rectOf = t => {
    const x = Number.isFinite(t.px) ? t.px : gx(Math.max(0, t.col || 0));
    const y = Number.isFinite(t.py) ? t.py : gy(Math.max(0, t.row || 0));
    const w = px(Math.max(1, t.w || 1)), h = px(Math.max(1, t.h || 1));
    return { x, y, w, h, r: x + w, b: y + h, cx: x + w / 2, cy: y + h / 2 };
  };

  /* 对齐参考线层：独立挂在 body 上（桌面层里 #guides 被隐藏了），固定铺满视口 */
  function guideLayer() {
    let g = document.getElementById('dragGuides');
    if (!g) {
      g = document.createElement('div');
      g.id = 'dragGuides';
      g.className = 'drag-guides';
      document.body.appendChild(g);
    }
    return g;
  }

  /* 缩放时的尺寸气泡（2 × 2 这种） */
  function sizeTip() {
    let tip = document.getElementById('rsTip');
    if (!tip) {
      tip = document.createElement('div');
      tip.id = 'rsTip';
      tip.className = 'rs-tip';
      document.body.appendChild(tip);
    }
    return tip;
  }

  const Desktop = {
    UNIT, GAP, OX, OY,
    rectOf,

    place(el, t) {
      /* 多显示器：桌面层窗口铺的是「整个虚拟桌面」，而磁贴坐标是相对主屏
         记录的，所以要补上主屏在虚拟桌面里的偏移。单屏时偏移是 0。 */
      const ox = (global.Surface && Surface.offX) || 0;
      const oy = (global.Surface && Surface.offY) || 0;
      el.style.left = ((Number.isFinite(t.px) ? t.px : gx(t.col)) + ox) + 'px';
      el.style.top = ((Number.isFinite(t.py) ? t.py : gy(t.row)) + oy) + 'px';
      /* 胶囊：固定小尺寸，展开时回到 t.w × t.h */
      if (t.capsule) {
        el.style.width = '64px';
        el.style.height = '64px';
        return;
      }
      el.style.width = px(t.w) + 'px';
      el.style.height = px(t.h) + 'px';
    },

    bounds() {
      const d = $('#desktop');
      /* 控制面板模式里画布是隐藏的：按整块屏幕估算磁贴层可容纳的行列 */
      if (!d || !d.clientWidth) {
        const w = (global.screen && screen.availWidth) || 1920;
        const h = (global.screen && screen.availHeight) || 1080;
        return {
          cols: Math.max(1, Math.floor((w - OX - 8 + GAP) / (UNIT + GAP))),
          rows: Math.max(1, Math.floor((h - OY - 8 + GAP) / (UNIT + GAP))),
          w, h
        };
      }
      return {
        cols: Math.max(1, Math.floor((d.clientWidth - OX - 8 + GAP) / (UNIT + GAP))),
        rows: Math.max(1, Math.floor((d.clientHeight - OY - 8 + GAP) / (UNIT + GAP))),
        w: d.clientWidth, h: d.clientHeight
      };
    },

    normalize(t) {
      const b = this.bounds();
      t.w = Math.max(1, Math.min(t.w, b.cols));
      t.h = Math.max(1, Math.min(t.h, b.rows));
      t.col = Math.max(0, Math.min(t.col, b.cols - t.w));
      t.row = Math.max(0, Math.min(t.row, b.rows - t.h));
    },

    bindDrag(el, t) {
      el.addEventListener('pointerdown', e => {
        /* v1.0.11 — 磁贴不再「整块都能拖」。
           只有底部中间的移动横条（.tile-move）能拖位置、右下角斜纹（.tile-grip）能改大小；
           正文区域一律放行 —— 磁贴里的按钮/条目该点哪里点哪里，不会被拖拽抢走。 */
        if (e.button !== undefined && e.button !== 0) return;
        const isGrip = !!e.target.closest('.tile-grip');
        const isMove = !!e.target.closest('.tile-move');
        if (!isGrip && !isMove) return;
        if (t.locked && !isGrip) return;
        e.preventDefault();

        const ox = offX(), oy = offY();
        const start = {
          mx: e.clientX, my: e.clientY,
          x: el.offsetLeft, y: el.offsetTop,            /* 屏幕上的像素（含多屏偏移） */
          lx: el.offsetLeft - ox, ly: el.offsetTop - oy, /* 逻辑坐标（主屏坐标系） */
          w: el.offsetWidth, h: el.offsetHeight
        };
        try { el.setPointerCapture(e.pointerId); } catch (err) { /* 忽略 */ }

        let armed = false;
        const THRESHOLD = 3;
        let res = { cols: Math.max(1, t.w || 1), rows: Math.max(1, t.h || 1) };
        let last = { lx: start.lx, ly: start.ly };

        /* v1.0.25 顺滑拖动：
           · 拖动期间只写 transform（合成层，不触发重排/重绘），left/top 保持起点不动；
             松手时清掉 transform 再一次性写回最终 left/top，配合 no-anim 无跳变。
           · pointermove 高频事件用 requestAnimationFrame 合并到每帧一次，不重复算。
           · 画布边界在 pointerdown 时缓存一次（拖动中窗口尺寸不会变），省掉每帧读布局。
           · 参考线复用同一组节点，不再每次 move 都删除整个图层再重建。 */
        const b = this.bounds();
        let raf = 0, pendingEv = null;

        const apply = ev => {
          const dx = ev.clientX - start.mx, dy = ev.clientY - start.my;

          if (isGrip) {
            /* 缩放：直接按网格单元吸附（像素级自由尺寸没法存档，也让人对不齐） */
            let cols = Math.max(1, Math.round((start.w + dx + GAP) / (UNIT + GAP)));
            let rows = Math.max(1, Math.round((start.h + dy + GAP) / (UNIT + GAP)));
            const availW = b.w - start.x - 8, availH = b.h - start.y - 8;
            cols = Math.min(cols, Math.max(1, Math.floor((availW + GAP) / (UNIT + GAP))), Math.max(1, b.cols));
            rows = Math.min(rows, Math.max(1, Math.floor((availH + GAP) / (UNIT + GAP))), Math.max(1, b.rows));
            res = { cols, rows };
            el.style.width = px(cols) + 'px';
            el.style.height = px(rows) + 'px';
            const tip = sizeTip();
            tip.textContent = cols + ' × ' + rows;
            tip.style.left = (ev.clientX + 16) + 'px';
            tip.style.top = (ev.clientY + 18) + 'px';
            tip.classList.add('on');
            return;
          }

          const rawX = clamp(start.lx + dx, 8, Math.max(8, b.w - start.w - 8));
          const rawY = clamp(start.ly + dy, 8, Math.max(8, b.h - start.h - 8));
          const snapOn = !!Store.state.settings.snap;
          let targetX, targetY;

          if (snapOn) {
            /* 网格吸附：按松手后的左上角找最近的网格单元，整格移动 */
            const c = clamp(Math.round((rawX - OX) / (UNIT + GAP)), 0, Math.max(0, b.cols - (t.w || 1)));
            const r = clamp(Math.round((rawY - OY) / (UNIT + GAP)), 0, Math.max(0, b.rows - (t.h || 1)));
            const sx = gx(c), sy = gy(r);
            last = { lx: sx, ly: sy, col: c, row: r };
            targetX = sx; targetY = sy;
            /* 与相邻磁贴边线重合时显示参考线（对齐了就给点反馈） */
            this.hideGuides();
            this.alignGuides(sx, sy, start.w, start.h, t.id);
          } else {
            /* 自由移动：留在鼠标下方，只被邻近磁贴的边线 / 中线磁吸 */
            const m = this.magnetic(el, rawX, rawY, t.id, start.w, start.h);
            last = { lx: m.x, ly: m.y };
            targetX = m.x; targetY = m.y;
          }
          /* 合成层位移 = 目标屏幕坐标 − 起点屏幕坐标（left/top 仍是起点） */
          el.style.transform = 'translate3d(' + ((targetX + ox) - start.x) + 'px,' + ((targetY + oy) - start.y) + 'px,0)';
        };

        const flush = ev => {
          if (raf) { cancelAnimationFrame(raf); raf = 0; }
          if (pendingEv) apply(ev || pendingEv);
        };

        const move = ev => {
          pendingEv = ev;
          if (!armed) {
            const dx = ev.clientX - start.mx, dy = ev.clientY - start.my;
            if (Math.abs(dx) <= THRESHOLD && Math.abs(dy) <= THRESHOLD) return;
            armed = true;
            el.classList.add(isGrip ? 'resizing' : 'dragging');
          }
          if (!raf) raf = requestAnimationFrame(() => { raf = 0; if (pendingEv) apply(pendingEv); });
        };

        const cleanup = () => {
          if (raf) { cancelAnimationFrame(raf); raf = 0; }
          pendingEv = null;
          el.style.transform = '';
          try { el.releasePointerCapture(e.pointerId); } catch (err) { /* 忽略 */ }
          el.classList.remove('dragging', 'resizing');
          this.clearGuides();
          sizeTip().classList.remove('on');
          el.removeEventListener('pointermove', move);
          el.removeEventListener('pointerup', up);
          el.removeEventListener('pointercancel', up);
        };

        const up = ev => {
          /* 用松手那一刻的坐标补算最后一帧，落点和指针完全一致 */
          if (armed) flush(ev);
          const cancelled = ev && ev.type === 'pointercancel';
          const moved = armed || !ev || Math.abs(ev.clientX - start.mx) > 3 || Math.abs(ev.clientY - start.my) > 3;
          if (!moved) { cleanup(); return; }

          /* 拖出应用窗口边界 = 直接放到 Windows 桌面（落点即磁贴位置）。 */
          if (!isGrip && !cancelled && ev && (ev.clientX < -6 || ev.clientY < -6 ||
              ev.clientX > innerWidth + 6 || ev.clientY > innerHeight + 6)) {
            t.desk = true;
            t.px = Math.max(0, Math.round(ev.screenX));
            t.py = Math.max(0, Math.round(ev.screenY));
            Store.save();
            cleanup();
            Tiles.mountAll();
            if (global.Surface && Surface.syncAuto) Surface.syncAuto();
            toast(`已放到 Windows 桌面 · ${(Tiles.DEFS[t.type] || {}).label || ''}`);
            return;
          }

          if (isGrip) {
            t.w = res.cols; t.h = res.rows;
            /* 左上角保持不动（按当前实际位置写回 px/py 与 col/row） */
            if (inSurface() || Number.isFinite(t.px) || Number.isFinite(t.py)) {
              t.px = Math.max(0, start.lx);
              t.py = Math.max(0, start.ly);
            }
            t.col = Math.max(0, Math.round((start.lx - OX) / (UNIT + GAP)));
            t.row = Math.max(0, Math.round((start.ly - OY) / (UNIT + GAP)));
            if (inSurface() || Number.isFinite(t.px)) {
              /* 桌面层也吸附到网格位置，避免缩放后位置半格偏移 */
              t.col = clamp(t.col, 0, Math.max(0, this.bounds().cols - t.w));
              t.row = clamp(t.row, 0, Math.max(0, this.bounds().rows - t.h));
              t.px = gx(t.col); t.py = gy(t.row);
            }
          } else {
            const snapOn = !!Store.state.settings.snap;
            const nx = Math.max(0, Math.round(last.lx));
            const ny = Math.max(0, Math.round(last.ly));
            if (snapOn) {
              t.col = clamp(last.col != null ? last.col : Math.round((last.lx - OX) / (UNIT + GAP)), 0, Math.max(0, this.bounds().cols - t.w));
              t.row = clamp(last.row != null ? last.row : Math.round((last.ly - OY) / (UNIT + GAP)), 0, Math.max(0, this.bounds().rows - t.h));
              /* 桌面磁贴层用像素坐标：吸附后的网格左上角同步写回 px/py。
                 （last.lx/ly 在吸附时已等于 gx(gx(col)) / gy(row)） */
              if (inSurface()) { t.px = nx; t.py = ny; }
            } else {
              if (inSurface()) { t.px = nx; t.py = ny; }
              t.col = Math.round((last.lx - OX) / (UNIT + GAP));
              t.row = Math.round((last.ly - OY) / (UNIT + GAP));
            }
          }
          this.normalize(t);
          /* 同一帧内清掉 transform 并写入最终 left/top：no-anim 抑制过渡，落点不回弹 */
          el.classList.add('no-anim');
          el.style.transform = '';
          this.place(el, t);
          requestAnimationFrame(() => el.classList.remove('no-anim'));
          Store.save();
          cleanup();
        };

        el.addEventListener('pointermove', move);
        el.addEventListener('pointerup', up);
        el.addEventListener('pointercancel', up);
      });
    },

    /* 自由拖动时的磁吸：吸附到其它磁贴的边线 / 中线，返回吸附后的坐标并画参考线。
       之前这里用邻居的 col/row 网格值算，而桌面层磁贴是按 px/py 摆的 ——
       坐标对不上，磁吸要么不生效要么把人往错的地方拉。现在统一用真实矩形。 */
    magnetic(el, x, y, selfId, w, h) {
      if (!Number.isFinite(w)) w = el.offsetWidth;
      if (!Number.isFinite(h)) h = el.offsetHeight;
      const SNAP = 8;
      const others = Store.state.tiles.filter(t => t.id !== selfId && !t.capsule).map(rectOf);
      const vLines = [], hLines = [];
      others.forEach(o => {
        vLines.push({ p: o.x, kind: 'edge' }, { p: o.cx, kind: 'mid' }, { p: o.r, kind: 'edge' });
        hLines.push({ p: o.y, kind: 'edge' }, { p: o.cy, kind: 'mid' }, { p: o.b, kind: 'edge' });
      });
      const pick = (edges, lines, span) => {
        let best = null;
        edges.forEach(e => lines.forEach(l => {
          const d = l.p - e;
          if (Math.abs(d) <= SNAP && (!best || Math.abs(d) < Math.abs(best.d))) {
            best = { d, pos: l.p, kind: l.kind };
          }
        }));
        return best;
      };
      const bx = pick([x, x + w / 2, x + w], vLines);
      const by = pick([y, y + h / 2, y + h], hLines);
      const nx = bx ? x + bx.d : x;
      const ny = by ? y + by.d : y;
      const ox = offX(), oy = offY();
      if (bx) this.guide('v', bx.pos + ox, bx.kind);
      if (by) this.guide('h', by.pos + oy, by.kind);
      return { x: nx, y: ny };
    },

    /* 网格拖动时：跟旁边磁贴的边 / 中线重合就显示参考线 */
    alignGuides(x, y, w, h, selfId) {
      const others = Store.state.tiles.filter(t => t.id !== selfId && !t.capsule).map(rectOf);
      const ox = offX(), oy = offY();
      const EPS = 0.6;
      let vx = null, hy = null;
      for (const o of others) {
        const xs = [o.x, o.cx, o.r], ys = [o.y, o.cy, o.b];
        for (const e of [x, x + w / 2, x + w]) {
          for (const v of xs) if (Math.abs(v - e) < EPS) { vx = v; break; }
          if (vx != null) break;
        }
        for (const e of [y, y + h / 2, y + h]) {
          for (const v of ys) if (Math.abs(v - e) < EPS) { hy = v; break; }
          if (hy != null) break;
        }
        if (vx != null && hy != null) break;
      }
      if (vx != null) this.guide('v', vx + ox);
      if (hy != null) this.guide('h', hy + oy);
    },

    /* v1.0.25：参考线节点复用 —— 拖动时每帧只改位置，不再新建/删除 DOM。
       同方向最多一条线（magnetic/alignGuides 各只画一条 v + 一条 h）。 */
    guide(dir, pos, kind) {
      const layer = guideLayer();
      let g = layer.querySelector('.guide.' + dir);
      if (!g) {
        g = document.createElement('div');
        g.className = 'guide ' + dir;
        layer.appendChild(g);
      }
      g.className = 'guide ' + dir + (kind === 'mid' ? ' mid' : '');
      g.style.display = '';
      if (dir === 'v') { g.style.left = pos + 'px'; g.style.top = '0'; g.style.height = '100%'; }
      else { g.style.top = pos + 'px'; g.style.left = '0'; g.style.width = '100%'; }
    },
    /* 拖动中隐藏现有参考线但保留图层（避免每帧 remove 整个 fixed 图层让桌面层误判浮层） */
    hideGuides() {
      const layer = document.getElementById('dragGuides');
      if (layer) layer.querySelectorAll('.guide').forEach(g => { g.style.display = 'none'; });
      const old = $('#guides');
      if (old) old.innerHTML = '';
    },
    clearGuides() {
      /* 整个参考线层移除（而不是只清空内容）：桌面层用它判断「有没有浮层」，
         留一个空的 fixed 全屏容器在 body 上会让磁贴层一直以为有弹窗、鼠标不再穿透 */
      const layer = document.getElementById('dragGuides');
      if (layer) layer.remove();
      const old = $('#guides');
      if (old) old.innerHTML = '';
    },

    /* ---------- 单颗磁贴对齐 ---------- */
    /** 把磁贴吸到最近的网格位 */
    snapTile(t) {
      const b = this.bounds();
      const cur = rectOf(t);
      const c = clamp(Math.round((cur.x - OX) / (UNIT + GAP)), 0, Math.max(0, b.cols - t.w));
      const r = clamp(Math.round((cur.y - OY) / (UNIT + GAP)), 0, Math.max(0, b.rows - t.h));
      t.col = c; t.row = r;
      if (inSurface() || Number.isFinite(t.px) || Number.isFinite(t.py)) {
        t.px = gx(c); t.py = gy(r);
      }
      Store.save();
      Tiles.mountAll();
      toast('已对齐到网格');
    },

    /** 水平居中（网格列居中） */
    centerTile(t) {
      const b = this.bounds();
      const c = clamp(Math.floor((b.cols - t.w) / 2), 0, Math.max(0, b.cols - t.w));
      t.col = c;
      if (inSurface() || Number.isFinite(t.px) || Number.isFinite(t.py)) t.px = gx(c);
      Store.save();
      Tiles.mountAll();
      toast('已水平居中');
    },

    /* ---------- 布局操作 ---------- */
    occupied(col, row, w, h, skipId) {
      return Store.state.tiles.some(t => {
        if (t.id === skipId) return false;
        return !(col + w <= t.col || t.col + t.w <= col || row + h <= t.row || t.row + t.h <= row);
      });
    },

    freeSpot(w, h) {
      const b = this.bounds();
      for (let r = 0; r < b.rows; r++) {
        for (let c = 0; c + w <= b.cols; c++) {
          if (!this.occupied(c, r, w, h)) return { col: c, row: r };
        }
      }
      return { col: 0, row: 0 };
    },

    addTile(type, opts = {}) {
      const def = Tiles.DEFS[type];
      if (!def) return;
      const id = type + '_' + Math.random().toString(36).slice(2, 6);
      const w = opts.w || def.w, h = opts.h || def.h;
      let spot;
      if (typeof opts.col === 'number' && typeof opts.row === 'number') {
        spot = { col: Math.max(0, opts.col), row: Math.max(0, opts.row) };
      } else {
        spot = this.freeSpot(w, h);
      }
      const t = { id, type, col: spot.col, row: spot.row, w, h, variant: opts.variant || 'default', name: opts.name, desk: opts.desk === true };
      /* 导入磁贴等需要携带实例参数：def / color / title 等 */
      ['def', 'color', 'title', 'icon', 'view', 'openMode', 'sort', 'entry', 'px', 'py'].forEach(k => {
        if (opts[k] !== undefined) t[k] = opts[k];
      });
      Store.state.tiles.push(t);
      if (!Store.state.installed.includes(type)) Store.state.installed.push(type);
      Store.save();
      Tiles.mountAll();
      if (t.desk && global.Surface && Surface.syncAuto) Surface.syncAuto();
      toast(t.desk ? `已放到 Windows 桌面 · ${def.label}` : `已添加磁贴 · ${def.label}`);
    },

    removeTile(id) {
      const i = Store.state.tiles.findIndex(t => t.id === id);
      if (i < 0) return;
      const [t] = Store.state.tiles.splice(i, 1);
      Store.save();
      Tiles.mountAll();
      if (t.desk && global.Surface && Surface.syncAuto) Surface.syncAuto();
      toast(`已移除磁贴 · ${Tiles.DEFS[t.type]?.label || ''}`);
    },

    tidy() {
      const order = { weather: 0, music: 1, trash: 2, archive: 3, folder: 4, sys: 5, note: 6 };
      const b = this.bounds();
      const cols = Math.max(1, b.cols | 0);
      /* 占用矩阵：原来按顺序往右填、换行时 row += rowH，
         只要前面有跨行的大磁贴（便签 3×3），后面换行就会压到它身上。
         改成「找第一个放得下的空位」，就不会再叠。 */
      const used = [];
      const fits = (c, r, w, h) => {
        if (c + w > cols) return false;
        for (let y = r; y < r + h; y++) {
          const rowArr = used[y];
          if (!rowArr) continue;
          for (let x = c; x < c + w; x++) if (rowArr[x]) return false;
        }
        return true;
      };
      const occupy = (c, r, w, h) => {
        for (let y = r; y < r + h; y++) {
          used[y] = used[y] || [];
          for (let x = c; x < c + w; x++) used[y][x] = true;
        }
      };
      [...Store.state.tiles].sort((a, c) => (order[a.type] ?? 9) - (order[c.type] ?? 9)).forEach(t => {
        const w = Math.min(Math.max(t.w || 2, 1), cols);
        const h = Math.max(t.h || 2, 1);
        let done = false;
        for (let r = 0; r < 400 && !done; r++) {
          for (let c = 0; c + w <= cols; c++) {
            if (fits(c, r, w, h)) { t.col = c; t.row = r; occupy(c, r, w, h); done = true; break; }
          }
        }
        if (!done) { t.col = 0; t.row = 0; occupy(0, 0, w, h); }
      });
      Store.state.tiles.forEach(t => {
        this.normalize(t);
        /* 桌面磁贴层用像素定位：整理完要把网格位置换算回像素，
           否则 px/py 还指着老地方，桌面上看起来什么都没动 */
        if (Number.isFinite(t.px) || Number.isFinite(t.py)) {
          t.px = gx(t.col); t.py = gy(t.row);
        }
      });
      Store.save();
      Tiles.mountAll();
      toast('磁贴已自动对齐');
    },

    reset() {
      Store.state.tiles = JSON.parse(JSON.stringify(Store.defaults().tiles));
      Store.save();
      Tiles.mountAll();
      toast('已恢复默认布局');
    }
  };

  /* ---------------- 右键菜单 ---------------- */
  const ctx = () => $('#ctxmenu');

  /* 菜单内容跟着「右键菜单外观」走：选「经典」就用 Win10 那套条目，
     之前内容由一个没人写得进去的 settings.classic 决定，选经典只换皮不换内容。 */
  const isClassic = () => (Store.state.settings.ctxMenu || 'modern') === 'classic';

  const MENU_MODERN = () => [
    { icon: '#i-plus', label: '新建磁贴', hint: '磁贴市场', act: () => Panels.openMarket() },
    { icon: '#i-grid', label: '整理磁贴', hint: '自动对齐', act: () => Desktop.tidy() },
    { icon: '#i-check', label: '自动对齐网格', hint: Store.state.settings.snap ? '已开启' : '已关闭', act: () => Panels.toggleSetting('snap') },
    { sep: true },
    { icon: '#i-palette', label: '桌面风格', arrow: true, act: () => Panels.cyclePreset() },
    { icon: '#i-monitor', label: '壁纸与主题', act: () => Panels.openSettings('look') },
    {
      icon: '#i-bolt', label: 'Windows 任务栏透明',
      hint: taskbarTransparent() ? '已透明' : '不透明',
      act: () => toggleTaskbarTransparent()
    },
    { sep: true },
    { icon: '#i-gear', label: '无限桌面设置…', act: () => Panels.openSettings('look') },
    { icon: '#i-info', label: '关于无限桌面', act: () => Panels.openSettings('about') }
  ];

  const MENU_CLASSIC = () => [
    { label: '查看', act: () => toast('查看 · 中图标') },
    { label: '排序方式', act: () => Desktop.tidy() },
    { label: '刷新', act: () => { Tiles.mountAll(); toast('桌面已刷新'); } },
    { sep: true },
    { label: '粘贴', act: () => toast('剪贴板为空') },
    { label: '粘贴快捷方式', act: () => toast('没有可粘贴的项目') },
    { sep: true },
    { label: '新建', act: () => Panels.openMarket() },
    { sep: true },
    { label: '显示设置', act: () => Panels.openSettings('look') },
    { label: '个性化', act: () => Panels.openSettings('look') }
  ];

  /* Windows 任务栏现在是不是透明的（读真实设置，不是存档里的一个假键） */
  function taskbarTransparent() {
    const sh = (Store.state.settings.shell) || {};
    return sh.taskbar === 'clear';
  }

  /* 右键菜单里直接切 Windows 任务栏透明 / 不透明 —— 真写系统，不是改个存档开关 */
  async function toggleTaskbarTransparent() {
    const N = global.Native;
    if (!N || !N.available) { toast('任务栏透明需要桌面版', 'warn'); return; }
    const sh = N.shell();
    const next = sh.taskbar === 'clear' ? 'acrylic' : 'clear';
    sh.taskbar = next;
    if (sh.tbAlpha == null) sh.tbAlpha = 42;
    Store.save();
    const r = await N.applyTaskbar();
    toast(r && r.ok
      ? 'Windows 任务栏：' + (next === 'clear' ? '全透明' : '亚克力')
      : '写入失败，可能被安全软件拦截', r && r.ok ? '' : 'warn');
  }

  function showMenu(x, y, items, classic) {
    const el = ctx();
    const cs = Store.state.settings;
    if (cs.ctxEnabled === false) return;  /* 关闭自定义右键：不接管 */
    const style = cs.ctxMenu || (classic ? 'classic' : 'modern');
    el.className = 'ctxmenu' + (style === 'classic' ? ' classic' : '') + (style === 'compact' ? ' compact' : '');
    el.innerHTML = items.map((it, i) => {
      if (it.sep) return '<div class="ctx-sep"></div>';
      return `<div class="ctx-item" data-i="${i}">
        ${it.icon ? `<svg class="ic"><use href="${it.icon}"/></svg>` : ''}
        <span>${it.label}</span>
        ${it.hint ? `<span class="ctx-hint">${it.hint}</span>` : ''}
        ${it.arrow ? '<span class="arrow"><svg class="ic" style="width:12px;height:12px"><use href="#i-chevron"/></svg></span>' : ''}
      </div>`;
    }).join('');
    el._items = items;
    el.classList.add('open');
    const w = el.offsetWidth, h = el.offsetHeight;
    el.style.left = Math.min(x, innerWidth - w - 10) + 'px';
    el.style.top = Math.min(y, innerHeight - h - 10) + 'px';
  }

  /* 右键菜单的点击派发 —— 必须**所有窗口**都绑。
     以前它跟桌面/磁贴层的右键绑在一起，只在控制面板模式里生效；
     于是「桌面磁贴层」和「独立功能窗格」里 showMenu 弹出来了，
     点了却没人接（菜单不消失、条目不执行）。
     v1.0.7 拆出来单独绑，桌面层 / 窗格 / 面板都能用。 */
  function bindCtxClick() {
    const el = ctx();
    if (!el || el._ctxBound) return;
    el._ctxBound = true;
    el.addEventListener('click', e => {
      const row = e.target.closest('.ctx-item');
      if (!row) return;
      const item = el._items[+row.dataset.i];
      el.classList.remove('open');
      item && item.act && item.act();
    });
    document.addEventListener('click', e => {
      if (!e.target.closest('#ctxmenu') && !e.target.closest('.tile')) el.classList.remove('open');
    });
    window.addEventListener('blur', () => el.classList.remove('open'));
  }

  function bindMenus() {
    const el = ctx();
    bindCtxClick();

    /* 控制面板模式没有 #desktop / #tiles 容器，磁贴右键走桌面磁贴层 */
    const deskEl = $('#desktop');
    const tilesEl = $('#tiles');
    if (deskEl) deskEl.addEventListener('contextmenu', e => {
      if (e.target.closest('.tile')) return;
      e.preventDefault();
      const classic = isClassic();
      showMenu(e.clientX, e.clientY, classic ? MENU_CLASSIC() : MENU_MODERN(), classic);
    });

    if (tilesEl) tilesEl.addEventListener('contextmenu', e => {
      const el2 = e.target.closest('.tile');
      if (!el2) return;
      /* 磁贴层里可以关掉「接管右键」：关掉后右键交还给 Windows 桌面 */
      if (inSurface() && document.body.classList.contains('no-surface-ctx')) return;
      e.preventDefault();
      const t = Store.state.tiles.find(x => x.id === el2.dataset.id);
      if (!t) return;
      showMenu(e.clientX, e.clientY, [
        { icon: '#i-monitor', label: t.desk ? '从 Windows 桌面移除' : '放到 Windows 桌面', act: () => TileMenu.toggleDesk(t) },
        { icon: '#i-grid', label: '对齐到网格', act: () => Desktop.snapTile(t) },
        { icon: '#i-layout', label: '水平居中', act: () => Desktop.centerTile(t) },
        { icon: '#i-sparkle', label: '磁贴设置与样式', act: () => TileMenu.open(t.id, el2.querySelector('[data-dot]') || el2) },
        { icon: '#i-folder', label: '在文件窗口中打开', act: () => Panels.openTileWindow(t) },
        { sep: true },
        { icon: '#i-trash', label: '移除磁贴', act: () => Desktop.removeTile(t.id) }
      ], false);
    });
  }

  /* ---------------- 全屏沉浸 ---------------- */
  function toggleImmersive() {
    const stage = $('.stage');
    if (!stage) return toast('全屏沉浸需要桌面磁贴层', 'warn');
    if (!document.fullscreenElement) {
      document.documentElement.requestFullscreen?.().catch(() => {});
      stage.classList.add('immersive');
      toast('全屏沉浸已开启 · 鼠标移到屏幕底部或按 Esc 唤出 Dock');
    } else {
      document.exitFullscreen?.();
      stage.classList.remove('immersive');
      toast('已退出全屏沉浸');
    }
  }

  function bindImmersive() {
    const stage = () => $('.stage');
    const show = () => { const s = stage(); if (s) s.classList.remove('dock-hidden'); };
    document.addEventListener('mousemove', e => {
      if (!document.fullscreenElement) return;
      if (e.clientY > innerHeight - 12) show();
      else if (e.clientY < innerHeight - 120) { const s = stage(); if (s) s.classList.add('dock-hidden'); }
    });
    document.addEventListener('keydown', e => {
      if (e.key === 'Escape' && document.fullscreenElement) show();
    });
    document.addEventListener('fullscreenchange', () => {
      if (!document.fullscreenElement) { const s = stage(); if (s) s.classList.remove('immersive', 'dock-hidden'); }
    });
  }

  Object.assign(global, { Desktop, showMenu, bindMenus, bindCtxClick, toggleImmersive, bindImmersive, GRID: { UNIT, GAP, OX, OY } });})(window);
