/* ============================================================
   fx.js — 磁贴特效：粉碎、释放、脉冲
   ============================================================ */
(function (global) {
  'use strict';

  const wait = ms => new Promise(r => setTimeout(r, ms));

  const PALETTE = ['#6C5CE7', '#8B5CF6', '#A78BFA', '#C4B5FD', '#E9E4FF'];

  function layer() {
    const l = document.createElement('div');
    l.className = 'fx-layer';
    document.body.appendChild(l);
    return l;
  }

  const FX = {
    /** 删除特效 */
    async shatter(el) {
      const mode = Store.state.settings.fxDelete || 'shatter';
      if (mode === 'off' || !el) return;
      if (mode === 'fade') {
        el.style.transition = 'opacity .3s ease, transform .3s ease';
        el.style.opacity = '0';
        el.style.transform = 'translateX(12px) scale(.96)';
        await wait(300);
        return;
      }

      const r = el.getBoundingClientRect();
      const l = layer();
      const cols = 6, rows = 3;
      const cw = r.width / cols, ch = r.height / rows;
      for (let y = 0; y < rows; y++) {
        for (let x = 0; x < cols; x++) {
          const s = document.createElement('i');
          s.className = 'fx-shard';
          s.style.cssText = `left:${r.left + x * cw}px;top:${r.top + y * ch}px;width:${cw - 1}px;height:${ch - 1}px;` +
            `background:${PALETTE[(x + y) % PALETTE.length]};opacity:${0.55 + Math.random() * 0.3}`;
          l.appendChild(s);
          const dx = (Math.random() - 0.5) * 190;
          const dy = 70 + Math.random() * 150;
          const rot = (Math.random() - 0.5) * 240;
          requestAnimationFrame(() => {
            s.style.transform = `translate(${dx}px,${dy}px) rotate(${rot}deg) scale(.45)`;
            s.style.opacity = '0';
          });
        }
      }
      el.style.opacity = '0';
      await wait(620);
      l.remove();
    },

    /** 解压释放特效 */
    async release(rect, count = 6) {
      const mode = Store.state.settings.fxUnzip || 'release';
      if (mode === 'off' || !rect) return;
      if (mode === 'fade') {
        await wait(120);
        return;
      }

      const l = layer();
      const cx = rect.left + rect.width / 2;
      const cy = rect.top + rect.height / 2;

      for (let i = 0; i < 3; i++) {
        const ring = document.createElement('i');
        ring.className = 'fx-ring';
        ring.style.cssText = `left:${cx}px;top:${cy}px;animation-delay:${i * 90}ms`;
        l.appendChild(ring);
      }

      const n = Math.min(10, Math.max(4, count));
      for (let i = 0; i < n; i++) {
        const chip = document.createElement('i');
        chip.className = 'fx-chip';
        const angle = (-Math.PI / 2) + (i - (n - 1) / 2) * 0.34;
        const dist = 70 + Math.random() * 70;
        chip.style.cssText = `left:${cx}px;top:${cy}px;` +
          `--dx:${Math.cos(angle) * dist}px;--dy:${Math.sin(angle) * dist}px;animation-delay:${i * 45}ms`;
        l.appendChild(chip);
      }

      await wait(760);
      l.remove();
    },

    /** 压缩 / 通用脉冲 */
    pulse(el) {
      if (!el) return;
      el.animate([
        { boxShadow: '0 0 0 0 rgba(108,92,231,.5)' },
        { boxShadow: '0 0 0 12px rgba(108,92,231,0)' }
      ], { duration: 720, easing: 'ease-out' });
    },

    /** 预览：在设置里试一下 */
    preview(kind) {
      const t = document.querySelector('.tile[data-id="trash"]') || document.querySelector('.tile');
      const r = t ? t.getBoundingClientRect() : { left: innerWidth / 2 - 80, top: innerHeight / 2 - 40, width: 160, height: 80 };
      if (kind === 'delete') {
        const fake = document.createElement('div');
        fake.style.cssText = `position:fixed;left:${r.left + 20}px;top:${r.top + 90}px;width:200px;height:34px;border-radius:10px;background:rgba(140,130,190,.35);z-index:96;pointer-events:none`;
        document.body.appendChild(fake);
        this.shatter(fake).then(() => fake.remove());
      } else {
        this.release(r, 8);
      }
    }
  };

  global.FX = FX;
})(window);
