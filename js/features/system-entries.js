/* 原生 Windows 系统入口：真实桌面图标 / 原生桌面磁贴 */
(function (global) {
  'use strict';
  const B = global.InfiniteDeskBridge;
  const T = s => I18N.t(s);
  const SystemEntries = {
    async shortcut(id) {
      if (!B || !B.system) return false;
      const r = await B.system.desktop({ action: 'shortcut', id });
      UI.toast(r && r.ok ? T(r.exists ? '桌面快捷方式已存在' : '已在 Windows 桌面创建图标') : T('需在桌面版使用'), r && r.ok ? '' : 'warn');
      return !!(r && r.ok);
    },
    async tile(id, point) {
      if (!B || !B.surface) return false;
      const opts = { entry: id, w: 2, h: 2, desk: true };
      if (point) {
        const left = (screen.availLeft || 0), top = (screen.availTop || 0);
        opts.px = Math.max(8, point.x - left - 118);
        opts.py = Math.max(8, point.y - top - 42);
      }
      global.Desktop.addTile('syslink', opts);
      const st = await B.surface.state();
      if (!st || !st.on) await B.surface.set(true);
      UI.toast(T('已添加到 Windows 桌面') + ' · ' + T('磁贴'));
      return true;
    },
    async drop(id, mode, e) {
      if (!B || !B.system) return false;
      const point = { x: screen.screenX + e.clientX, y: screen.screenY + e.clientY };
      const target = await B.system.desktop({ action: 'target', id });
      if (!target || !target.ok || !target.desktop) return false;
      return mode === 'icon' ? this.shortcut(id) : this.tile(id, point);
    }
  };
  global.SystemEntries = SystemEntries;
})(window);
