/* ============================================================
   tilemenu.js — 磁贴右上角小点 → 展开该磁贴的全部设置
   ============================================================ */
(function (global) {
  'use strict';

  const { $, toast } = UI;

  const TITLE = {
    weather: '时钟天气', music: '音乐', video: '视频播放', trash: '垃圾箱', archive: '解压缩',
    folder: '文件夹', bigfolder: '大文件夹展板', sys: '系统监控', note: '便签',
    calendar: '日历', quick: '快捷开关', hub: '聚合', toolbox: '实用工具箱',
    custom: '导入磁贴', syslink: '系统入口', ime: '输入法切换', vpn: '网络 VPN'
  };
  const ICON = {
    weather: '#i-sun', music: '#i-music', video: '#i-video', trash: '#i-trash', archive: '#i-archive',
    folder: '#i-folder', sys: '#i-cpu', note: '#i-note',
    calendar: '#i-cal', quick: '#i-bolt', hub: '#i-grid', toolbox: '#i-tool',
    custom: '#i-sparkle', syslink: '#i-drive', bigfolder: '#i-folder', ime: '#i-keyboard',
    vpn: '#i-shield'
  };

  /* 磁贴名会进 innerHTML，文件名里可能有 < & 等字符 —— 先转义再拼 */
  const tpEsc = s => String(s == null ? '' : s)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;');

  const seg = (name, value, opts) => `<div class="tp-seg">${opts.map(o =>
    `<button class="${String(o.v) === String(value) ? 'on' : ''}" data-tp="${name}" data-v="${o.v}">${o.n}</button>`
  ).join('')}</div>`;

  const row = (label, control, desc) => `<div class="tp-row">
    <div class="tp-label"><b>${label}</b>${desc ? `<small>${desc}</small>` : ''}</div>${control}</div>`;

  const sw = (name, on) => `<button class="switch ${on ? 'on' : ''}" data-tp="${name}"><i></i></button>`;

  const acts = list => `<div class="tp-actions">${list.map(a =>
    `<button class="tp-act ${a.danger ? 'danger' : ''}" data-tp="${a.k}">${a.n}</button>`).join('')}</div>`;

  const VARIANT_NAME = {
    glass: '玻璃', min: '极简', neon: '霓虹', cover: '封面',
    vinyl: '黑胶', ring: '双环', paper: '纸感', default: '标准'
  };

  /* 图标绘制辅助：圆角矩形路径 + 颜色明暗调节 */
  function roundRect(ctx, x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }
  function shade(hex, amt) {
    const m = /^#?([0-9a-fA-F]{6})$/.exec(String(hex || ''));
    if (!m) return '#31227A';
    const n = parseInt(m[1], 16);
    const ch = i => Math.max(0, Math.min(255, Math.round(((n >> (i * 8)) & 255) * (1 + amt))));
    return '#' + [2, 1, 0].map(i => ch(i).toString(16).padStart(2, '0')).join('');
  }

  const TileMenu = {
    cur: null,
    anchor: null,
    quick: false,

    /** 右上角小点：展开该磁贴的快速设置（只放本磁贴相关的快捷项） */
    openQuick(id, anchor) {
      this.quick = true;
      this.open(id, anchor);
    },

    open(id, anchor) {
      const t = Store.state.tiles.find(x => x.id === id);
      if (!t) return;
      this.cur = t;
      this.anchor = anchor;
      const el = $('#tilepop');
      el.classList.add('open');
      el.classList.toggle('quick', this.quick === true);
      this.render();
      this.position();
    },

    render() {
      const t = this.cur;
      const s = Store.state.settings;
      const el = $('#tilepop');
      const cur = t.variant || 'glass';
      const custom = t.type === 'custom' ? (Store.state.customTiles || []).find(c => c.id === t.def) : null;
      const title = custom ? custom.name : TITLE[t.type];
      const variants = t.type === 'custom' ? ['default', 'min'] : ['glass', 'min', 'neon'];
      if (!variants.includes(cur)) variants.unshift(cur);

      /* 压缩格式要按本机真实引擎给选项：探测完重画一次。
         v1.0.26：加一次性标记。探测如果没把 probed() 置真（桥接缺失 /
         引擎返回异常），旧代码每次 render 都会再探一次、再 render 一次，
         就会陷入「快捷设置面板自己刷自己」的循环。 */
      if (t && t.type === 'archive' && !Archive.probed() && !this._archiveProbe) {
        this._archiveProbe = true;
        Archive.probe().then(() => {
          this._archiveProbe = false;
          if (this.cur === t && $('#tilepop').classList.contains('open')) {
            this.render(); this.position();
          }
        });
      }

      if (this.quick) {
        /* 快速设置：只展示与本磁贴直接相关的快捷项 + 两个出口 */
        el.innerHTML = `
          <div class="tp-head">
            <span class="tp-title"><svg class="ic"><use href="${ICON[t.type] || '#i-sparkle'}"/></svg>${title || t.type}<small class="tp-quick-tag">快速设置</small></span>
            <button class="icon-btn" data-tp="close"><svg class="ic"><use href="#i-close"/></svg></button>
          </div>
          <div class="tp-body">
            ${this.specific(t, s) || `<p class="tp-hint">这个磁贴没有专属设置</p>`}
            ${row('样式', seg('variant', cur, variants.map(v => ({ v, n: VARIANT_NAME[v] || v }))))}
          </div>
          <div class="tp-foot tp-foot-quick">
            <button class="tp-act" data-tp="full">全部设置</button>
            <button class="tp-remove slim" data-tp="remove">移除</button>
          </div>`;
        return;
      }

      const curSize = `${t.w}x${t.h}`;
      const sizeOpts = [
        { v: '1x1', n: '1×1' }, { v: '2x1', n: '2×1' }, { v: '2x2', n: '2×2' },
        { v: '2x3', n: '2×3' }, { v: '3x2', n: '3×2' }, { v: '3x3', n: '3×3' }, { v: '4x3', n: '4×3' }
      ];
      if (!sizeOpts.some(o => o.v === curSize)) sizeOpts.unshift({ v: curSize, n: curSize.replace('x', '×') });
      el.innerHTML = `
        <div class="tp-head">
          <span class="tp-title"><svg class="ic"><use href="${ICON[t.type] || '#i-sparkle'}"/></svg>${title || t.type}</span>
          <button class="icon-btn" data-tp="close"><svg class="ic"><use href="#i-close"/></svg></button>
        </div>
        <div class="tp-body">
          ${this.specific(t, s)}
          <div class="tp-divider"></div>
          ${row('磁贴样式', seg('variant', cur, variants.map(v => ({ v, n: VARIANT_NAME[v] || v }))))}
          ${row('尺寸', seg('size', curSize, sizeOpts), '也可以在右下角直接拖拽缩放')}
          ${row('对齐', acts([
            { k: 'alignGrid', n: '对齐到网格' },
            { k: 'centerTile', n: '水平居中' }
          ]), '拖拽时会自动吸附到网格和其他磁贴边缘')}
          ${row('入场动画', seg('fxEnter', t.fxEnter || 'global', [
            { v: 'global', n: '跟随全局' }, { v: 'rise', n: '上浮' },
            { v: 'pop', n: '弹出' }, { v: 'fade', n: '淡入' }, { v: 'flip', n: '翻转' }
          ]), '只影响这个磁贴')}
          ${row('动效强度', seg('fxLevel', t.fxLevel || 'global', [
            { v: 'global', n: '跟随全局' }, { v: 'off', n: '关闭' },
            { v: 'subtle', n: '克制' }, { v: 'normal', n: '标准' }, { v: 'vivid', n: '绚烂' }
          ]), '只影响这个磁贴')}
          ${row('锁定位置', sw('lock', !!t.locked), '锁定后拖动不会移动')}
        </div>
        <div class="tp-foot">
          <button class="tp-act" data-tp="desk">${t.desk ? '从 Windows 桌面移除' : '放到 Windows 桌面'}</button>
          <button class="tp-act" data-tp="deskicon">创建桌面图标</button>
          <button class="tp-act" data-tp="capsule">${t.capsule ? '展开成磁贴' : '收成胶囊'}</button>
          <button class="tp-remove" data-tp="remove">移除磁贴</button>
        </div>`;
    },

    /** 磁贴 → 系统桌面图标：画一张磁贴风格 PNG，桌面生成 .lnk + ICO。
        图标与磁贴风格统一（圆角渐变底 + 同款图标符号），由系统管理，常驻不叠加。 */
    async makeDeskIcon(t) {
      const B = global.InfiniteDeskBridge;
      if (!B || !B.system || !B.system.deskIcon) return toast(I18N.t('创建桌面图标需要桌面版'), 'warn');
      const def = Tiles.DEFS[t.type] || {};
      const custom = t.type === 'custom' ? (Store.state.customTiles || []).find(c => c.id === t.def) : null;
      const name = custom ? custom.name : (t.name || def.label || t.type);
      const iconRef = custom ? (custom.icon || '#i-sparkle') : (ICON[t.type] || '#i-sparkle');
      const accent = custom && custom.color ? custom.color : (Store.state.settings.accent || '#6C5CE7');

      const png = await new Promise(resolve => {
        const S = 256, R = 56;
        const cv = document.createElement('canvas');
        cv.width = S; cv.height = S;
        const ctx = cv.getContext('2d');
        /* 磁贴同款：圆角 + 对角渐变底 */
        const g = ctx.createLinearGradient(0, 0, S, S);
        g.addColorStop(0, accent);
        g.addColorStop(1, shade(accent, -0.42));
        roundRect(ctx, 8, 8, S - 16, S - 16, R);
        ctx.fillStyle = g;
        ctx.fill();
        ctx.strokeStyle = 'rgba(255,255,255,.35)';
        ctx.lineWidth = 3;
        roundRect(ctx, 8, 8, S - 16, S - 16, R);
        ctx.stroke();
        /* 中央图标：SVG symbol 栅格化 */
        const img = new Image();
        img.onload = () => {
          ctx.drawImage(img, S * 0.24, S * 0.24, S * 0.52, S * 0.52);
          resolve(cv.toDataURL('image/png'));
        };
        img.onerror = () => resolve(cv.toDataURL('image/png'));
        const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" width="${S}" height="${S}">
          <use href="${iconRef}" fill="none" stroke="#fff" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/>
        </svg>`;
        img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
      });

      /* 目标：文件夹/此电脑类磁贴指向真实位置；软件功能入口指向 InfiniteDesk
         的对应窗格（--popup=video 等）；其余落到应用主界面 */
      let target = '';
      let app = '';
      if (t.type === 'folder' && t.path) target = t.path;
      if (t.type === 'syslink') {
        const map = { pc: '', downloads: 'shell:Downloads', documents: 'shell:Personal' };
        target = map[t.entry || 'pc'] || '';
      }
      if (!target) {
        app = ({
          video: '--popup=video', archive: '--popup=archive',
          toolbox: '--popup=tools', trash: '--popup=trash'
        })[t.type] || '--panel=settings&sec=tiles';
      }
      const r = await B.system.deskIcon({ name, target, app, png });
      toast(r && r.ok
        ? I18N.t('桌面图标已创建') + ' · ' + name + '（桌面 · InfiniteDesk 图标）'
        : I18N.t('创建失败') + ' · ' + ((r && r.error) || ''), r && r.ok ? '' : 'warn');
      if (this.cur === t) this.render();
    },

    /** 磁贴逐个放到 / 移出 Windows 桌面磁贴层 */
    async toggleDesk(t) {
      const on = t.desk !== true;
      t.desk = on;
      Store.save();
      Tiles.mountAll();
      if (global.Surface && Surface.syncAuto) Surface.syncAuto();
      if (on) {
        UI.toast(I18N.t('已放到 Windows 桌面') + ' · ' + (Tiles.DEFS[t.type] ? Tiles.DEFS[t.type].label : t.type));
      } else {
        UI.toast(I18N.t('已从 Windows 桌面移除'));
      }
      if (this.cur === t) { this.render(); this.position(); }
    },

    specific(t, s) {
      switch (t.type) {
        case 'trash':
          return `
            ${row('自动清理', seg('ret', s.retention, [
              { v: 1, n: '1 天' }, { v: 3, n: '3 天' }, { v: 7, n: '7 天' }, { v: 0, n: '永久' }
            ]), '到期后彻底删除')}
            ${row('强制关闭占用进程', sw('forceClose', s.forceClose !== false), '删除前结束锁定文件的进程')}
            ${row('删除特效', seg('fxDelete', s.fxDelete || 'shatter', [
              { v: 'shatter', n: '粉碎' }, { v: 'fade', n: '淡出' }, { v: 'off', n: '关闭' }
            ]))}
            ${acts([
              { k: 'scanLocks', n: '扫描占用' },
              { k: 'purge', n: '清理已过期' },
              { k: 'clearTrash', n: '清空', danger: true }
            ])}`;

        case 'archive': {
          /* 格式选项跟磁贴共用 Archive.formats()：本机真有什么引擎才给什么。
             以前这里写死 zip/7z/gztar，磁贴里却是 zip/7z/rar，两边对不上。 */
          const label = (global.ArchiveLabel) || { zip: 'ZIP', '7z': '7Z', gztar: 'TAR.GZ' };
          const avail = Archive.formats();
          const cur = avail.includes(s.archiveFormat) ? s.archiveFormat : (avail[0] || 'zip');
          return `
            ${row('默认压缩格式', seg('afmt', cur, avail.map(v => ({ v, n: label[v] || v.toUpperCase() }))),
              Archive.engineText() || 'ZIP 用系统内核，7Z / TAR.GZ 需要本机 7-Zip')}
            ${row('解压特效', seg('fxUnzip', s.fxUnzip || 'release', [
              { v: 'release', n: '释放' }, { v: 'fade', n: '淡出' }, { v: 'off', n: '关闭' }
            ]))}
            ${acts([{ k: 'clearOps', n: '清空任务记录' }])}`;
        }

        case 'folder':
          return `
            ${row('展示方式', seg('view', t.view || 'auto', [
              { v: 'auto', n: '自适应' }, { v: 'list', n: '列表' }, { v: 'grid', n: '网格' }
            ]), '磁贴内与窗口内的呈现')}
            ${row('打开方式', seg('openMode', t.openMode || 'double', [
              { v: 'double', n: '双击' }, { v: 'single', n: '单击' }
            ]))}
            ${row('排序', seg('sort', t.sort || 'time', [
              { v: 'time', n: '时间' }, { v: 'name', n: '名称' }, { v: 'size', n: '大小' }
            ]))}
            ${acts([{ k: 'openFolder', n: '在窗口中打开' }])}`;

        case 'weather': {
          const cityNow = (s.wCity) || (global.Weather && Weather.state && Weather.state.city) || '自动定位';
          const offline = global.Weather && Weather.state && Weather.state.source === 'offline';
          return `
            ${row('城市', `<span class="tp-hint">${cityNow}${offline ? ' · 定位失败' : ''}</span>`,
              '默认按当前位置定位；也可以手动填城市')}
            ${acts([
              { k: 'weatherCity', n: '设置城市' },
              { k: 'weatherAuto', n: '恢复自动定位' }
            ])}
            ${row('温度单位', seg('unit', s.wUnit || 'C', [
              { v: 'C', n: '°C' }, { v: 'F', n: '°F' }
            ]))}`;
        }

        case 'video': {
          const vs = (Store.state && Store.state.video) || {};
          const folders = Array.isArray(vs.folders) ? vs.folders : [];
          return `
            ${row('循环播放', seg('vloop', vs.loop || 'all', [
              { v: 'all', n: '列表' }, { v: 'one', n: '单个' }, { v: 'off', n: '关闭' }
            ]), '播完一个视频之后')}
            ${row('画面比例', seg('vfit', vs.fit || 'contain', [
              { v: 'contain', n: '适应' }, { v: 'cover', n: '填充' }, { v: 'fill', n: '铺满' }
            ]), '等比适应 / 裁切填满 / 拉伸铺满')}
            ${row('外挂字幕', sw('vsubs', vs.subs !== 'off'), '支持 .srt / .vtt，可在播放器中载入')}
            ${folders.length ? `<div class="tp-note">已添加 ${folders.length} 个视频文件夹：${folders.map(f => tpEsc(f.name)).join('、')}</div>` : ''}
            ${acts([{ k: 'openVideo', n: '打开播放器' }, { k: 'pickFolder', n: '添加视频文件夹' }])}`;
        }

        case 'vpn': {
          const vv = (Store.state && Store.state.vpn) || {};
          return `
            ${row('代理模式', seg('vpnMode', vv.mode || 'rule', [
              { v: 'rule', n: '规则' }, { v: 'global', n: '全局' }, { v: 'direct', n: '直连' }
            ]), '交给 mihomo / clash 内核决定流量走向')}
            ${row('系统代理', sw('vpnSysProxy', vv.sysProxy !== false), '开启后系统流量走本地代理端口')}
            ${acts([{ k: 'openVPN', n: '打开 VPN 窗口' }])}`;
        }

        case 'music':
          return `
            ${row('音源', seg('src', t.src || 'local',
              Store.state.sources.map(x => ({ v: x.k, n: x.n }))
            ), '名称可在设置里改成你常用的平台')}
            ${row('律动特效', seg('musicFx', t.musicFx || 'bars', [
              { v: 'bars', n: '频谱' }, { v: 'ripple', n: '涟漪' },
              { v: 'halo', n: '光晕' }, { v: 'spin', n: '旋转' }
            ]), '播放时封面按所选方式律动')}
            ${acts([{ k: 'play', n: '播放 / 暂停' }])}`;

        case 'sys':
          return `
            ${row('刷新频率', seg('sysRate', s.sysRate || '3', [
              { v: '1', n: '1s' }, { v: '3', n: '3s' }, { v: '10', n: '10s' }
            ]), '越低越实时，也越耗电')}`;

        case 'note':
          return `
            ${row('字号', seg('noteSize', s.noteSize || 'md', [
              { v: 'sm', n: '小' }, { v: 'md', n: '中' }, { v: 'lg', n: '大' }
            ]))}
            ${acts([{ k: 'clearNote', n: '清空便签', danger: true }])}`;

        case 'calendar':
          return `
            ${row('显示内容', seg('calMode', t.calMode || 'month', [
              { v: 'month', n: '月视图' }, { v: 'week', n: '本周' }
            ]), '月视图含前后月日期')}
            ${row('显示月相', sw('moon', t.moon !== false), '底部显示所选日期的月相')}
            ${acts([
              { k: 'moonChart', n: '打开本月月相图' },
              { k: 'today', n: '回到今天' }
            ])}`;

        case 'quick':
          return `
            ${row('开关数量', seg('qn', String(t.qn || (t.h > 1 ? 6 : 4)), [
              { v: '4', n: '4 个' }, { v: '6', n: '6 个' }, { v: '9', n: '9 个' }
            ]), '9 个需要更大的磁贴')}
            ${acts([
              { k: 'toggleWifi', n: 'Wi-Fi 开 / 关' },
              { k: 'toggleBt', n: '蓝牙 开 / 关' },
              { k: 'togglePlane', n: '飞行模式（关全部无线电）' },
              { k: 'openNight', n: '打开系统夜间模式设置' }
            ])}
            <p class="tp-hint">Wi-Fi / 蓝牙走系统无线电接口，真的会切换；飞行模式＝把这两项一起关掉</p>`;

        case 'ime': {
          /* seg(name, value, opts) —— 以前这里只传了两个参数，
             opts 是 undefined → seg 内部 opts.map 直接抛错，
             点开输入法磁贴的设置就是一片空白。 */
          const cur = t.imeMode || 'full';
          return `
            ${row('切换到', seg('imeMode', cur, [
              { v: 'full', n: '全拼' }, { v: 'sp-ms', n: '双拼·微软' }, { v: 'sp-xiaohe', n: '双拼·小鹤' },
              { v: 'sp-zrm', n: '双拼·自然码' }, { v: 'wubi', n: '五笔' }
            ]), '点击即切换，写入后重启输入法服务立即生效')}`;
        }

        case 'toolbox':
          return `
            ${row('快捷入口', seg('tbn', String(t.tbn || (t.h > 1 ? 6 : 4)), [
              { v: '4', n: '4 个' }, { v: '6', n: '6 个' }
            ]), '6 个需要 2×2 尺寸')}
            ${acts([{ k: 'openTools', n: '打开工具箱' }])}`;

        case 'hub':
          return `
            ${row('聚合来源', `<span class="tp-hint">回收站 · 文档 · 待办 · 任务</span>`, '点击卡片跳转到对应窗口')}
            ${acts([{ k: 'openFM', n: '打开文件管理器' }])}`;

        case 'syslink':
          /* 此电脑磁贴：磁盘信息 或 与下载 / 文档统一的文件夹样式 */
          if ((t.entry || 'pc') === 'pc') {
            return `
              ${row('展示内容', seg('mode', t.mode || 'info', [
                { v: 'info', n: '磁盘信息' }, { v: 'folder', n: '常用文件夹' },
                { v: 'both', n: '磁盘 + 常用目录' }
              ]), '磁盘信息显示各盘容量条；文件夹样式与下载 / 文档统一；合并档把两者放在一起')}
              ${acts([{ k: 'openEntry', n: '打开此电脑' }])}`;
          }
          return `
            ${row('入口', `<span class="tp-hint">${({ recycle: '回收站', network: '网络', control: '控制面板', settings: 'Windows 设置', downloads: '下载', documents: '文档' })[t.entry || 'pc'] || '此电脑'}</span>`,
              (t.entry || 'pc') === 'downloads' || (t.entry || 'pc') === 'documents' ? '点击打开应用文件管理器' : '点击走 Windows 原生入口')}
            ${acts([{ k: 'openEntry', n: '打开' }])}`;

        case 'custom': {
          const c = (Store.state.customTiles || []).find(x => x.id === t.def);
          return `
            ${row('来源', `<span class="tp-hint">${c ? c.author : '定义已移除'} · v${c ? c.version : '-'}</span>`,
              c ? `${(c.items || []).length} 个入口 · 导入后由内置渲染器绘制` : '重新导入磁贴包即可恢复')}
            ${acts([
              { k: 'customExport', n: '导出磁贴包' },
              { k: 'customStore', n: '在商店中查看' }
            ])}`;
        }

        /* 大文件夹展板：以前没有专属设置，点右上角小点只会显示
           「这个磁贴没有专属设置」—— 现在把能配的都摆出来。 */
        case 'bigfolder':
          return `
            ${row('排序', seg('sort', t.sort || 'time', [
              { v: 'time', n: '时间' }, { v: 'name', n: '名称' }, { v: 'size', n: '大小' }
            ]), '展板里文件的排列顺序')}
            ${row('展开', sw('collapsed', !!t.collapsed), '收起时只留标题栏')}
            ${acts([
              { k: 'bfAddApp', n: '添加应用' },
              { k: 'bfClear', n: '清空展板', danger: true }
            ])}`;

        default:
          return '';
      }
    },

    /** 这个磁贴类型有没有专属设置。
        没有专属设置时右上角那个小点就不该出现 ——
        点开只有一句「这个磁贴没有专属设置」，等于摆设。 */
    hasSpecific(type) {
      return !!this.specific({ type, id: '__probe__', w: 1, h: 1 }, Store.state.settings);
    },

    position() {
      const el = $('#tilepop');
      if (!el) return;
      const vw = innerWidth || document.documentElement.clientWidth || 1280;
      const vh = innerHeight || document.documentElement.clientHeight || 800;
      const w = el.offsetWidth || 320;
      const h = el.offsetHeight || 320;
      const pad = 12;

      /* 锚点可能已经被磁贴重绘替换掉了（比如刚点了「尺寸 / 样式」，
         refreshTile 把旧磁贴整块换新，旧的小点不在文档里 → rect 全是 0，
         菜单就跑到屏幕左上角）。锚点失效时按磁贴 id 找回当前元素；
         实在找不回来就居中显示，绝不停在左上角。 */
      let a = this.anchor;
      if (a && typeof a.getBoundingClientRect !== 'function' && Number.isFinite(a.left)) {
        /* 也接受 {left, top, right, bottom} 这种矩形对象 */
      } else if ((!a || !a.isConnected) && this.cur) {
        const tile = document.querySelector(`.tile[data-id="${this.cur.id}"]`);
        a = tile ? (tile.querySelector('[data-dot]') || tile) : null;
        this.anchor = a;
      }
      let r = null;
      try {
        if (a && typeof a.getBoundingClientRect === 'function') r = a.getBoundingClientRect();
        else if (a && Number.isFinite(a.left)) r = a;
      } catch (e) { r = null; }
      const valid = r && (Math.abs(r.right - r.left) > 0 || Math.abs(r.bottom - r.top) > 0);

      let x, y;
      if (valid) {
        const tile = a && a.closest ? a.closest('.tile') : null;
        let tr = r;
        if (tile) {
          const tRect = tile.getBoundingClientRect();
          if (tRect.width > 0 || tRect.height > 0) tr = tRect;
        }
        x = tr.right + 10;
        if (x + w > vw - pad) x = tr.left - w - 10;
        if (x < pad) x = Math.max(pad, Math.min(vw - w - pad, tr.left));
        y = tr.top;
        if (y + h > vh - pad) y = vh - h - pad;
      } else {
        x = Math.round((vw - w) / 2);
        y = Math.round((vh - h) / 2);
      }
      x = Math.max(pad, Math.min(x, Math.max(pad, vw - w - pad)));
      y = Math.max(pad, Math.min(y, Math.max(pad, vh - h - pad)));
      el.style.left = Math.round(x) + 'px';
      el.style.top = Math.round(y) + 'px';
    },

    close() {
      $('#tilepop').classList.remove('open');
      this.cur = null;
      this.quick = false;
    },

    async act(name, v) {
      const t = this.cur;
      if (!t) return;
      const s = Store.state.settings;
      const refreshTile = () => Tiles.refreshTile(t.id);

      switch (name) {
        case 'close': return this.close();
        case 'full': this.quick = false; $('#tilepop').classList.remove('quick'); this.render(); this.position(); return;
        case 'remove': this.close(); return Desktop.removeTile(t.id);
        case 'desk': return this.toggleDesk(t);
        case 'deskicon': return this.makeDeskIcon(t);
        case 'capsule': {
          t.capsule = t.capsule !== true;
          Store.save();
          Tiles.mountAll();
          if (global.Surface && Surface.syncAuto) Surface.syncAuto();
          this.close();
          toast(t.capsule ? '已收成胶囊 · 点击展开' : '已展开成磁贴');
          return;
        }

        case 'variant': t.variant = v; Store.save(); refreshTile(); break;
        case 'size': {
          const [w, h] = v.split('x').map(Number);
          t.w = w; t.h = h;
          Desktop.normalize(t); Store.save();
          Tiles.mountAll();
          this.close();
          return;
        }
        /* 对齐操作：单颗磁贴落到最近的网格位 / 水平居中 */
        case 'alignGrid':
          if (Desktop.snapTile) Desktop.snapTile(t);
          break;
        case 'centerTile':
          if (Desktop.centerTile) Desktop.centerTile(t);
          break;

        /* 视频磁贴专属设置：直接写进共享的 video 偏好，播放器窗口同步生效 */
        case 'vloop':
        case 'vfit':
        case 'vsubs': {
          const vs = Store.state.video || (Store.state.video = {});
          if (name === 'vloop') vs.loop = v;
          else if (name === 'vfit') vs.fit = v;
          else vs.subs = (vs.subs === 'off') ? 'on' : 'off';
          Store.save();
          const VP = global.VideoPlayer;
          if (VP) {
            if (name === 'vloop' && VP.paintLoop) VP.paintLoop();
            if (name === 'vfit' && VP.applyFit) VP.applyFit();
            if (name === 'vsubs') {
              VP.subOn = vs.subs !== 'off';
              if (VP.paintSub) VP.paintSub();
              if (VP._syncSubUI) VP._syncSubUI();
            }
          }
          break;
        }
        /* v1.0.21 VPN 磁贴专属设置：模式与系统代理开关。
           模式同时要告诉正在跑的核心（controller API），内核没起时只记偏好。 */
        case 'vpnMode':
        case 'vpnSysProxy': {
          const vv = Store.state.vpn || (Store.state.vpn = {});
          if (name === 'vpnMode') vv.mode = v;
          else vv.sysProxy = (vv.sysProxy === false);
          Store.save();
          const V = global.VPN;
          if (V) {
            if (name === 'vpnMode' && V.setMode) V.setMode(vv.mode);
            if (V.refresh) V.refresh();
          }
          break;
        }
        case 'openVideo':
          this.close();
          if (global.VideoPlayer) VideoPlayer.open('');
          return;
        case 'pickFolder':
          this.close();
          if (global.VideoPlayer && VideoPlayer.pickFolder) VideoPlayer.pickFolder();
          return;
        case 'openVPN':
          this.close();
          if (global.VPN && VPN.open) VPN.open();
          return;
        case 'lock': t.locked = !t.locked; Store.save(); break;

        /* 每个磁贴自己的动效：global = 跟随全局设置 */
        case 'fxEnter':
        case 'fxLevel': {
          if (v === 'global') delete t[name];
          else t[name] = v;
          Store.save();
          refreshTile();
          this.render();
          return;
        }

        case 'ret': Trash.setRetention(+v); break;
        case 'forceClose': s.forceClose = !(s.forceClose !== false); Store.save(); break;
        case 'fxDelete': s.fxDelete = v; Store.save(); break;
        case 'fxUnzip': s.fxUnzip = v; Store.save(); break;
        case 'scanLocks': {
          const n = ForceClose.scan(Store.state.trash);
          Store.save();
          Tiles.refreshTile('trash');
          toast(n ? `发现 ${n} 个文件被占用，删除前会先结束进程` : '没有检测到占用该批文件的进程');
          break;
        }
        case 'purge': {
          const n = Store.cleanExpired();
          Tiles.refreshTile('trash');
          toast(n ? `已清理 ${n} 个过期文件` : '没有过期的文件');
          break;
        }
        case 'clearTrash': Trash.clear(); break;
        case 'clearOps': Archive.ops = []; Tiles.refreshTile('archive'); break;

        case 'afmt':
          await Archive.probe();
          s.archiveFormat = v; Store.save();
          Archive.syncDefault();
          break;

        case 'view': case 'openMode': case 'sort': case 'musicFx':
          t[name] = v; Store.save(); refreshTile(); break;
        case 'openFolder': this.close(); return Panels.openFolderWindow(t.id);

        /* ---- 大文件夹展板 ---- */
        case 'collapsed': t.collapsed = !t.collapsed; Store.save(); refreshTile(); break;
        case 'bfAddApp': {
          this.close();
          const app = await Folder.pickApp();
          if (!app) return;
          const ok = await Folder.addApp(t.id, app);
          toast(ok ? '已加入「' + app.name + '」' : '这个应用已经在展板里了', ok ? '' : 'warn');
          refreshTile();
          return;
        }
        case 'bfClear': {
          const ok = await UI.confirm({
            title: '清空展板',
            message: '清掉展板里的应用与文件？',
            danger: true
          });
          if (!ok) return;
          t.apps = [];
          Store.save();
          refreshTile();
          toast('展板已清空');
          return;
        }

        /* ---- 天气：城市 ---- */
        case 'weatherCity': {
          this.close();
          const v2 = await UI.prompt({
            title: '设置城市',
            value: s.wCity || '',
            placeholder: '例如：杭州 / Tokyo / New York'
          });
          if (v2 === null || !v2.trim()) return;
          if (!global.Weather) return toast('天气模块未加载', 'warn');
          await Weather.setCity(v2.trim());
          toast('城市已设为 ' + v2.trim());
          refreshTile();
          return;
        }
        case 'weatherAuto': {
          if (!global.Weather) return toast('天气模块未加载', 'warn');
          await Weather.setCity('');
          toast('已恢复自动定位');
          refreshTile();
          return;
        }

        /* ---- 快捷开关：Wi-Fi / 蓝牙真的切，飞行模式=全关，夜间模式直达设置页 ---- */
        case 'toggleWifi': case 'toggleBt': case 'togglePlane': {
          const B = global.InfiniteDeskBridge;
          if (!B || !B.system || typeof B.system.radioToggle !== 'function') return toast('需要桌面版', 'warn');
          const cur = await B.system.radios().catch(() => null);
          const isOn = k => !!(cur && (cur.radios || []).find(x => String(x.kind).toLowerCase().startsWith(k) && x.on));
          let app = 'all';
          let next = true;
          if (name === 'toggleWifi') { app = 'wifi'; next = !isOn('wifi'); }
          else if (name === 'toggleBt') { app = 'bluetooth'; next = !isOn('bluetooth'); }
          else { app = 'all'; next = !(isOn('wifi') && isOn('bluetooth')); }
          const r = await B.system.radioToggle({ app, on: next });
          if (!r || !r.ok) return toast('系统拒绝切换（驱动不支持）', 'warn');
          const nm = name === 'toggleWifi' ? 'Wi-Fi' : (name === 'toggleBt' ? '蓝牙' : '飞行模式');
          toast(nm + (next ? ' 已开启' : ' 已关闭'));
          if (global.Tiles) Tiles.refreshTile(t.id);
          return;
        }
        case 'openNight': {
          this.close();
          const B = global.InfiniteDeskBridge;
          if (!B || !B.system || !B.system.openSettings) return toast('需要桌面版', 'warn');
          const r = await B.system.openSettings('ms-settings:nightlight');
          if (!r || !r.ok) toast('打开系统设置失败', 'warn');
          return;
        }

        case 'city': case 'src':
          t[name] = v; Store.save(); refreshTile(); break;
        /* 温度单位写在 settings.wUnit —— Weather 读的就是它。
           以前写的是磁贴自己的 t.unit，点 °F 什么都不会变。 */
        case 'unit':
          s.wUnit = v; Store.save();
          if (global.Weather) Tiles.refreshTile(t.id);
          break;
        case 'mode': t.mode = v; Store.save(); refreshTile(); break;
        case 'openEntry': {
          const id = t.entry || 'pc';
          this.close();
          if (global.FileMgr && ['pc', 'downloads', 'documents'].includes(id)) return FileMgr.open('root');
          if (global.InfiniteDeskBridge && InfiniteDeskBridge.system) InfiniteDeskBridge.system.open(id);
          return;
        }

        case 'sysRate': s.sysRate = v; Store.save(); Tiles.refreshTile('sys'); break;
        case 'noteSize': s.noteSize = v; Store.save(); refreshTile(); break;
        case 'calMode': t.calMode = v; Store.save(); refreshTile(); break;
        case 'moon': t.moon = t.moon === false; Store.save(); refreshTile(); break;
        case 'moonChart': {
          const d = new Date();
          this.close();
          return Moon.openChart(d.getFullYear(), d.getMonth() + 1);
        }
        case 'tbn': t.tbn = +v; Store.save(); refreshTile(); break;
        case 'openTools': this.close(); return Toolbox.open('b64');
        case 'today': {
          const d = new Date();
          t.ym = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
          t.day = d.getDate();
          Store.save(); refreshTile();
          toast('已回到今天');
          break;
        }
        case 'qn': t.qn = +v; Store.save(); refreshTile(); break;
        case 'imeMode': {
          const S = (global.InfiniteDeskBridge || {}).system;
          /* 记住当前选择，分段控件才知道哪一项是「当前」 */
          t.imeMode = v; Store.save();
          if (!S || !S.imeSet) { toast(I18N.t('切换输入法需要桌面版'), 'warn'); break; }
          toast(I18N.t('正在切换') + ' · ' + v);
          S.imeSet(v).then(r => {
            toast(r && r.ok ? I18N.t('已切换到') + ' · ' + v : I18N.t('切换失败'), r && r.ok ? '' : 'warn');
            Tiles.refreshTile(t.id);
          }).catch(() => toast(I18N.t('切换失败'), 'warn'));
          break;
        }
        case 'openFM': this.close(); return FileMgr.open('root');
        case 'clearNote':
          Store.state.note = '';
          Store.save();
          Tiles.refreshTile('note');
          toast('便签已清空');
          break;

        case 'play': Player.toggle(); Tiles.refreshTile('music'); break;

        case 'customExport': this.close(); return CustomTiles.exportDef(t.def);
        case 'customStore': this.close(); Panels.openMarket(); Panels.marketCat = 'mine'; Panels.renderMarket(); return;
      }

      if (name !== 'close' && name !== 'remove') {
        this.render();
        this.position();
      }
    },

    bind() {
      const el = $('#tilepop');
      el.addEventListener('click', e => {
        const b = e.target.closest('[data-tp]');
        if (!b) return;
        e.stopPropagation();
        this.act(b.dataset.tp, b.dataset.v);
      });

      document.addEventListener('click', e => {
        if (!e.target.closest('#tilepop') && !e.target.closest('[data-dot]')) this.close();
      });
      /* Esc 关闭磁贴设置面板 */
      document.addEventListener('keydown', e => {
        if (e.key !== 'Escape' || !this.cur) return;
        this.close();
      });
      window.addEventListener('resize', () => {
        if (!this.cur) return;
        this.position();   /* 锚点被重绘掉了 position() 会自己找回磁贴 */
      });
    }
  };

  global.TileMenu = TileMenu;
})(window);
