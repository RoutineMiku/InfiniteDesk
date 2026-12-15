/* ============================================================
   preload — 只暴露必要能力，渲染进程保持沙箱
   ------------------------------------------------------------
   渲染进程通过 window.InfiniteDeskBridge 访问：
     openExternal(url)          系统浏览器打开 http/https
     openPath(path)             系统默认程序打开文件 / 文件夹 / 应用
     taskbar({style,alpha,tint,secondary})
     shell({action,name,value,power})
     info()                     应用版本
   ============================================================ */
'use strict';

const { contextBridge, ipcRenderer, webUtils } = require('electron');

contextBridge.exposeInMainWorld('InfiniteDeskBridge', {
  isDesktop: true,
  platform: process.platform,
  versions: {
    electron: process.versions.electron,
    chrome: process.versions.chrome,
    node: process.versions.node
  },
  /** 取本地文件的真实绝对路径：Electron 32 起 File.path 已被移除，只能走 webUtils */
  getPathForFile: file => {
    try { return webUtils.getPathForFile(file) || ''; }
    catch (e) { return ''; }
  },
  /** 用系统浏览器打开 http/https 链接 */
  openExternal: url => ipcRenderer.invoke('shell:open', url),
  /** 用系统默认程序打开本地路径 */
  openPath: target => ipcRenderer.invoke('native:openPath', target),
  /** 在资源管理器里定位到某个文件（右键菜单「在文件夹中显示」） */
  revealPath: target => ipcRenderer.invoke('native:reveal', target),
  /** 任务栏材质：opaque | blur | acrylic | clear；action=hide/show 为专注模式 */
  taskbar: opts => ipcRenderer.invoke('native:taskbar', opts || {}),
  /** 专注模式状态推送（任务栏被隐藏 / 已恢复） */
  onFocusState: cb => {
    const handler = (_e, msg) => { try { cb(msg); } catch (err) { /* 忽略回调异常 */ } };
    ipcRenderer.on('focus:state', handler);
    return () => ipcRenderer.removeListener('focus:state', handler);
  },
  /** 任务栏布局 / 开始菜单 / 电源 */
  shell: opts => ipcRenderer.invoke('native:shell', opts || {}),
  /** 系统开始菜单外观：apply | watch | stop | list | reset | winkey */
  startmenu: opts => ipcRenderer.invoke('native:startmenu', opts || {}),
  /** 订阅开始菜单开关事件（watcher 推送） */
  onStartMenu: cb => {
    const handler = (_e, msg) => { try { cb(msg); } catch (err) { /* 忽略回调异常 */ } };
    ipcRenderer.on('startmenu:event', handler);
    return () => ipcRenderer.removeListener('startmenu:event', handler);
  },
  /** 真实文件系统（文件管理器用，只做资源管理器能做的事） */
  fs: {
    drives: () => ipcRenderer.invoke('fs:drives'),
    home: () => ipcRenderer.invoke('fs:home'),
    list: p => ipcRenderer.invoke('fs:list', p),
    search: opts => ipcRenderer.invoke('fs:search', opts || {}),
    preview: p => ipcRenderer.invoke('fs:preview', p),
    open: p => ipcRenderer.invoke('fs:open', p),
    reveal: p => ipcRenderer.invoke('fs:reveal', p),
    mkdir: (dir, name) => ipcRenderer.invoke('fs:mkdir', dir, name),
    rename: (p, name) => ipcRenderer.invoke('fs:rename', p, name),
    trash: p => ipcRenderer.invoke('fs:trash', p),
    props: p => ipcRenderer.invoke('fs:props', p),
    /** Everything 式索引：先 index 建库，再 query 瞬时查询 */
    indexStatus: () => ipcRenderer.invoke('fs:indexStatus'),
    index: opts => ipcRenderer.invoke('fs:index', opts || {}),
    query: opts => ipcRenderer.invoke('fs:query', opts || {}),
    /** FTP 轻客户端：{op:'list'|'download', url:'ftp://host/path'} */
    ftp: opts => ipcRenderer.invoke('net:ftp', opts || {})
  },
  /** 文件占用句柄：真实检测谁占着这个文件（垃圾箱磁贴「结束占用进程」）
      scanHandles(names) → {ok,items:[{path,procs:[{pid,name}]}]}
      listHandles(names) → {ok,procs:[{pid,name,files}]}
      killHandles(pids)  → {ok,killed:[],failed:[]} */
  scanHandles: names => ipcRenderer.invoke('fs:scanhandles', names),
  listHandles: names => ipcRenderer.invoke('fs:listhandles', names),
  killHandles: pids => ipcRenderer.invoke('fs:killhandles', pids),

  /** 压缩包：读取 / 解压到磁盘 / 创建压缩包 */
  archive: {
    probe: () => ipcRenderer.invoke('archive:probe'),
    list: p => ipcRenderer.invoke('archive:list', p),
    extract: opts => ipcRenderer.invoke('archive:extract', opts || {}),
    compress: opts => ipcRenderer.invoke('archive:compress', opts || {})
  },
  /** Windows 原生桌面系统入口：生成真实桌面快捷方式 / 打开系统位置 */
  system: {
    desktop: opts => ipcRenderer.invoke('system:desktop', opts || {}),
    open: id => ipcRenderer.invoke('system:open', id),
    /** 本机安装的音乐软件（Win32 + UWP），供音乐磁贴一键启动 */
    musicApps: () => ipcRenderer.invoke('system:musicapps'),
    /** 系统当前正在播放的曲目（曲名 / 艺人 / 专辑 / 播放器） */
    nowPlaying: () => ipcRenderer.invoke('system:nowplaying'),
    /** 给系统媒体会话下发命令：playpause / next / prev / stop */
    mediaCmd: cmd => ipcRenderer.invoke('system:mediacmd', cmd),
    /** Wi-Fi / 蓝牙真实状态 */
    radios: () => ipcRenderer.invoke('system:radios'),
    /** 开关无线电：{app:'wifi'|'bluetooth'|'all', on:true|false} */
    radioToggle: opts => ipcRenderer.invoke('system:radiotoggle', opts || {}),
    /** 夜间护眼滤镜：{on, level:1-3} */
    eyeCare: opts => ipcRenderer.invoke('eyecare:set', opts || {}),
    launchApp: target => ipcRenderer.invoke('system:launchapp', target),
    /** 全量已安装应用（UWP + Win32），供大文件夹磁贴归类 */
    appList: () => ipcRenderer.invoke('system:applist'),
    /** 本机磁盘容量（此电脑磁贴「磁盘信息」模式用）。
        主进程一直有 system:disks 这个 IPC，但之前漏了桥 —— 磁贴永远拿不到磁盘。 */
    disks: () => ipcRenderer.invoke('system:disks'),
    /** 解析一个 .lnk / .exe 快捷方式：{name,target,args,icon(dataURL png)}。
        拖进来的快捷方式靠它变成「有图标、点得开」的条目。 */
    resolve: p => ipcRenderer.invoke('system:resolve', p),
    /** 真实系统性能数据（CPU / 内存），供系统监控磁贴用 */
    stats: () => ipcRenderer.invoke('system:stats'),
    /** 直达 Windows 设置页（ms-settings: 深链，白名单内） */
    openSettings: uri => ipcRenderer.invoke('system:opensettings', uri),
    /** 输入法磁贴：微软拼音 全拼/双拼(含小鹤) / 微软五笔 */
    imeGet: () => ipcRenderer.invoke('ime:get'),
    imeSet: mode => ipcRenderer.invoke('ime:set', mode),
    /** 磁贴 → 系统桌面图标：{name, target, png(dataURL)} */
    deskIcon: opts => ipcRenderer.invoke('native:deskicon', opts || {})
  },
  /** 控制面板已打开时，桌面快捷方式带来的深链参数（--panel=fm --path=…） */
  onDeeplink: cb => {
    const handler = (_e, qs) => { try { cb(qs); } catch (err) { /* 忽略回调异常 */ } };
    ipcRenderer.on('deeplink', handler);
    return () => ipcRenderer.removeListener('deeplink', handler);
  },
  /** 独立功能窗格：磁贴点击开单独小窗（fm / archive / tools / trash），不拉起主窗口 */
  popup: {
    open: opts => ipcRenderer.invoke('popup:open', opts || {})
  },
  /** 应用信息（版本号等） */
  info: () => ipcRenderer.invoke('app:info'),
  /** 开机自启：get 读状态，set:true/false 开关（登录后 --hidden 启动到托盘） */
  autostart: {
    get: () => ipcRenderer.invoke('app:autostart', {}),
    set: v => ipcRenderer.invoke('app:autostart', { set: v === true })
  },

  /** 桌面磁贴层：磁贴画在 Windows 桌面上，应用窗口只做控制面板 */
  surface: {
    state: () => ipcRenderer.invoke('surface:state'),
    set: on => ipcRenderer.invoke('surface:set', on === true),
    /** 自动开关：桌面上有磁贴（desk:true）才开磁贴层 */
    auto: hasTiles => ipcRenderer.invoke('surface:auto', hasTiles === true),
    /** 鼠标是否在磁贴上：true 才接管点击，false 让点击穿透到桌面图标 */
    hit: over => ipcRenderer.invoke('surface:hit', over === true),
    pin: on => ipcRenderer.invoke('surface:pin', on !== false),
    diag: () => ipcRenderer.invoke('surface:diag'),
    /** 桌面层里点了「设置 / 磁贴市场」：叫出控制面板 */
    openPanel: name => ipcRenderer.invoke('surface:openPanel', name),
    onState: cb => {
      const handler = (_e, msg) => { try { cb(msg); } catch (err) { /* 忽略回调异常 */ } };
      ipcRenderer.on('surface:state', handler);
      return () => ipcRenderer.removeListener('surface:state', handler);
    }
  },

  /** 小组件宿主：磁贴的第二种归属（任务栏最左侧小组件按钮上方） */
  widget: {
    state: () => ipcRenderer.invoke('widget:state'),
    /** 有没有「加入小组件」的磁贴：有就开宿主窗口，没有就拆 */
    auto: hasTiles => ipcRenderer.invoke('widget:auto', hasTiles === true),
    /** 面板内鼠标是否压在磁贴 / 浮层上：true 时主进程不收起面板 */
    over: over => ipcRenderer.invoke('widget:over', over === true),
    /** 面板内容高度（px）：主进程据此把面板收缩到刚好包住磁贴 */
    size: h => ipcRenderer.invoke('widget:size', Number(h) || 0),
    /** 面板里的磁贴要打开设置 / 市场：叫出控制面板 */
    openPanel: name => ipcRenderer.invoke('widget:openPanel', name),
    onState: cb => {
      const handler = (_e, msg) => { try { cb(msg); } catch (err) { /* 忽略回调异常 */ } };
      ipcRenderer.on('widget:state', handler);
      return () => ipcRenderer.removeListener('widget:state', handler);
    }
  },

  /** 独立视频壁纸窗口（Wallpaper Engine 方式，渲染在桌面图标下方） */
  wall: {
    set: (on, wallPath) => ipcRenderer.invoke('wall:set', on === true,
      typeof wallPath === 'string' ? wallPath.slice(0, 2048) : null)
  },

  /** 控制面板：从桌面层或托盘唤起时，直接落到某个分区 */
  panel: {
    show: () => ipcRenderer.invoke('panel:show'),
    hide: () => ipcRenderer.invoke('panel:hide'),
    on: cb => {
      const handler = (_e, name) => { try { cb(name); } catch (err) { /* 忽略回调异常 */ } };
      ipcRenderer.on('panel:open', handler);
      return () => ipcRenderer.removeListener('panel:open', handler);
    }
  },

  /** 窗口控制：最小化 / 最大化 / 全屏（独立功能窗格右上角那组按钮） */
  winCtl: {
    minimize: () => ipcRenderer.invoke('win:minimize'),
    maximize: () => ipcRenderer.invoke('win:maximize'),
    isMaximized: () => ipcRenderer.invoke('win:isMaximized'),
    fullscreen: on => ipcRenderer.invoke('win:fullscreen', on === true),
    isFullscreen: () => ipcRenderer.invoke('win:isFullscreen'),
    setTitle: title => ipcRenderer.invoke('win:settitle', title),
    /** 独立功能窗格：关掉整个窗口（而不是只把应用内弹层藏起来） */
    close: () => ipcRenderer.invoke('win:close'),
    /** 最大化 / 全屏状态变化（顶部菜单栏的窗口按钮据此换图标） */
    onState: cb => {
      const handler = (_e, s) => { try { cb(s || {}); } catch (err) { /* 忽略回调异常 */ } };
      ipcRenderer.on('win:state', handler);
      return () => ipcRenderer.removeListener('win:state', handler);
    }
  },

  quit: () => ipcRenderer.invoke('app:quit')
});

window.addEventListener('DOMContentLoaded', () => {
  document.documentElement.classList.add('is-desktop');
});
