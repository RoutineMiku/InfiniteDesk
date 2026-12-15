/* ============================================================
   i18n.js — 多语言：以中文原文为键，运行时替换文本/占位符/标题
   ============================================================ */
(function (global) {
  'use strict';

  const EN = {
    /* v3.12 磁贴层自动开关 / 独立功能窗格 / 此电脑双模式 */
    '还没有磁贴在桌面上': 'No tiles on the desktop yet', '磁贴层正在打开…': 'Opening tile layer…',
    /* v3.11 全局搜索 / 开机自启 */
    '应用与设置': 'Apps & settings', '计算机文件': 'Computer files', '个命中': 'hits',
    '建立全盘索引，让搜索覆盖计算机文件': 'Build full-disk index to search computer files',
    '约 5–45 秒，之后搜索瞬时返回': 'Takes 5-45s, then searches return instantly', '点此开始': 'Click to start',
    '没有找到': 'No results for', '试试文件名的一部分，或切换分类': 'Try part of a file name or another filter',
    '文件夹': 'Folder', '没有打开成功': 'Could not open',
    '开机自启需要桌面版': 'Auto-start needs the desktop app',
    '已开启开机自启 · 登录后自动恢复磁贴层': 'Auto-start on — tiles & taskbar restore at login',
    '已关闭开机自启': 'Auto-start off', '设置失败': 'Failed to set',
    /* v3.10 磁贴桌面层 / 文件管理器 / 音乐软件 */
    '已放到 Windows 桌面': 'Added to Windows desktop', '已从 Windows 桌面移除': 'Removed from Windows desktop',
    '放到 Windows 桌面': 'Put on Windows desktop', '从 Windows 桌面移除': 'Remove from Windows desktop',
    '检测本机音乐软件…': 'Detecting local music apps…', '没有检测到已安装的音乐软件': 'No installed music apps found',
    '启动本机应用需要桌面版': 'Launching local apps needs the desktop app',
    /* v1.0.11 — 歌词（在线查 + 本地 .lrc）与播放控制 */
    '正在找歌词…': 'Looking for lyrics…', '正在查歌词…': 'Searching lyrics…',
    '在线查歌词': 'Online lyrics', '再试一次': 'Try again',
    '载入歌词': 'Load lyrics', '歌词已载入': 'Lyrics loaded',
    '只有桌面版能读取本地歌词': 'Local lyrics need the desktop app',
    '这个文件里没有可用的 LRC 时间轴': 'No usable LRC timeline in this file',
    '播放器没有响应': 'The player did not respond',
    /* v1.0.11 — 文件管理器侧边栏合并显示 */
    '位置': 'Places', '合并': 'Merge', '分组': 'Group',
    '把常用文件夹和磁盘合并成一张列表': 'Merge common folders and drives into one list',
    '按类型分组显示': 'Group by type',
    '光驱': 'Optical drive', '可移动盘': 'Removable', '可用': 'free',
    '正在打开': 'Opening', '没有启动成功': 'Could not launch',
    '打开': 'Open', '应用内文件管理器': 'In-app file manager',
    '已写入注册表。重启资源管理器后生效，现在重启吗？': 'Registry updated. Restart Explorer to apply — restart now?',
    '资源管理器已重启，右键菜单已切换': 'Explorer restarted. Context menu switched',
    '已写入注册表，重启资源管理器后生效': 'Registry updated — applies after Explorer restart',
    '颜色与明暗已写入系统。这个 Windows 版本的开始菜单不支持材质/圆角美化': 'Colors & theme written. This Windows build does not allow Start menu material/corner styling',
    /* 顶栏 / Dock / 桌面 */
    '桌面': 'Desktop', '磁贴': 'Tiles', '搜索': 'Search', '工具': 'Tools', '帮助': 'Help',
    '无限桌面': 'InfiniteDesk', '开始': 'Start', '磁贴市场': 'Tile Market',
    '极速搜索': 'Quick Search', '文件管理器': 'Files', '音乐': 'Music', '设置': 'Settings',
    '全屏沉浸': 'Immersive', '解压缩': 'Archive',
    '此电脑': 'This PC', '项目资料': 'Projects', '回收站': 'Recycle Bin',
    '拖动磁贴移动 · 右下角缩放 · 文件可直接拖到磁贴上':
      'Drag to move · resize from the corner · drop files onto tiles',
    '知道了': 'Got it',

    /* 设置导航 */
    '外观与风格': 'Appearance', '磁贴与桌面': 'Tiles & Desktop', '动效': 'Motion',
    '性能': 'Performance', '插件': 'Plugins', '关于': 'About',
    '本地运行 · 仅天气磁贴联网': 'Runs locally · only the weather tile goes online',
    '语言': 'Language', '界面语言': 'Display language',
    '跟随系统': 'System default', '简体中文': '简体中文', 'English': 'English',
    '切换后立即生效，磁贴与面板同步更新': 'Applies instantly to tiles and panels',

    /* 外观 */
    '桌面风格预设': 'Desktop presets',
    '一键切换整套外观，也可以在任何预设上继续微调。':
      'Switch the whole look in one click, then fine-tune anything.',
    '浮岛玻璃': 'Floating Glass', '原生圆角': 'Native Rounded',
    '极简纸感': 'Paper Minimal', '夜色霓虹': 'Neon Night',
    '玻璃磁贴 · 顶部栏 · 放大 Dock': 'Glass tiles · top bar · magnifying dock',
    '圆角磁贴 · 居中任务栏 · 亚克力': 'Rounded tiles · centered dock · acrylic',
    '无边框 · 低饱和 · 零动效': 'Borderless · muted · no motion',
    '深色玻璃 · 霓虹描边 · 光晕': 'Dark glass · neon edges · glow',
    '强调色': 'Accent color', '材质': 'Material',
    '磁贴透明度': 'Tile opacity', '越低越通透，越高越清晰': 'Lower is clearer, higher is more solid',
    '圆角大小': 'Corner radius', '磁贴与面板的统一圆角': 'Shared radius for tiles and panels',
    '系统集成': 'System integration',
    '恢复经典右键菜单': 'Classic context menu',
    '桌面右键切换为旧版 Windows 样式，可随时切回': 'Switch the desktop menu to the classic style, anytime',
    'Dock 透明底': 'Translucent dock', '让应用内 Dock 融入壁纸，自动取色（系统任务栏见上一个分区）':
      'Blend the in-app dock into your wallpaper (system taskbar lives in the previous section)',
    '动态视频壁纸': 'Video wallpaper', '本地视频循环播放，静音、硬件解码': 'Loop a local video, muted, hardware decoded',
    '选择视频壁纸…': 'Choose video…', '恢复渐变壁纸': 'Reset wallpaper',

    /* 磁贴设置 */
    '自动清理周期': 'Auto-clean interval', '到期后彻底删除，无法恢复': 'Deleted for good when it expires',
    '显示桌面图标': 'Desktop icons', '此电脑、项目资料与回收站': 'This PC, Projects and Recycle Bin',
    '默认压缩格式': 'Default archive format',
    'ZIP 可在本机直接打包；7Z / RAR 需桌面端引擎': 'ZIP works locally; 7Z / RAR need a desktop engine',
    '布局': 'Layout', '自动对齐网格': 'Snap to grid',
    '拖动与缩放后吸附到 118px 网格': 'Snaps to a 118px grid after drag or resize',
    '整理磁贴': 'Tidy tiles', '恢复默认布局': 'Reset layout', '去市场加磁贴': 'Browse tiles',
    '音乐磁贴音源': 'Music sources',
    '这里只是显示名称。本软件不内置、不抓取任何第三方音乐服务，点按仅切换标签，播放由你自己的客户端完成。':
      'Labels only. No third-party service is bundled or scraped; tapping just switches the label.',
    '本地': 'Local',

    /* 动效 */
    '删除特效': 'Delete effect', '从垃圾箱彻底删除文件时播放。粉碎会按碎片飞散，淡出更克制。':
      'Plays when a file is permanently deleted. Shatter scatters shards; fade is calmer.',
    '文件删除': 'File deletion', '作用范围：垃圾箱、文件夹': 'Applies to: Recycle Bin, folders',
    '粉碎': 'Shatter', '淡出': 'Fade', '关闭': 'Off', '试一下': 'Try it',
    '解压特效': 'Extract effect', '解压完成时，文件从磁贴里「释放」散出，压缩则是一圈脉冲。':
      'On success files burst out of the tile; compression plays a pulse.',
    '解压释放': 'Release', '作用范围：解压缩磁贴': 'Applies to: Archive tile',
    '启动器': 'Launcher', '毛玻璃与动效': 'Blur & motion',
    '关闭后开始菜单变为不透明纯色，适合低配设备': 'Turns the start menu solid for low-end devices',

    /* 性能 */
    '当前负载': 'Current load', '设计目标（桌面端）': 'Design targets (desktop build)',
    '常驻内存': 'Resident memory', 'CPU（空闲）': 'CPU (idle)', '冷启动': 'Cold start',
    '同类产品平均 210 MB': 'Category average 210 MB',
    '磁贴不可见时暂停渲染': 'Rendering pauses when hidden',
    '增量加载 · 预编译着色器': 'Incremental load · precompiled shaders',
    '优化策略': 'Optimizations',
    '空闲时降低刷新率': 'Lower refresh when idle', '无交互 5s 后降到 5fps，鼠标移动立即恢复':
      'Drops to 5fps after 5s idle, restores on mouse move',
    '磁贴按需加载': 'Lazy tiles', '只加载可视区域内的磁贴': 'Only visible tiles are loaded',
    '硬件加速': 'Hardware acceleration', 'DirectComposition + GPU 合成': 'DirectComposition + GPU compositing',

    /* 插件 */
    '已启用能力': 'Enabled modules', 'ZIP 压缩内核': 'ZIP engine',
    'CompressionStream · 本地打包与解包': 'CompressionStream · local pack and unpack',
    '垃圾箱调度器': 'Recycle scheduler', '1 / 3 / 7 天到期自动清理': 'Auto-clean after 1 / 3 / 7 days',
    '文件索引': 'File index', '内存索引 · 搜索即时命中': 'In-memory index · instant search',
    '视频壁纸引擎': 'Video wallpaper', '本地视频循环 · 静音播放': 'Local loop · muted',
    '运行中': 'Running', '需选择文件': 'Needs a file',
    '插件市场': 'Plugin market',
    '桌面端插件以独立进程运行，崩溃不影响桌面本体；上架需签名与权限审查。':
      'Desktop plugins run in separate processes and need signing plus a permission review.',
    '浏览磁贴': 'Browse tiles', '开发者文档': 'Developer docs',
    '插件文档随安装包提供': 'Plugin docs ship with the installer',

    /* 关于 */
    '关于与声明': 'About & notices', '法律信息': 'Legal', '找到我': 'Find me',
    '让 Windows 11 变成你想要的样子。': 'Make Windows 11 look the way you want.',
    '最终用户许可协议（摘要）': 'EULA (summary)',
    '隐私政策（摘要）': 'Privacy policy (summary)',
    '第三方与开源声明': 'Third-party & open source',
    '版本 3.0.0': 'Version 3.0.0', '本地优先': 'Local-first',

    /* 搜索 */
    '搜索文件、磁贴、设置…': 'Search files, tiles, settings…',
    '全部': 'All', '文件': 'Files', '桌面磁贴': 'Desktop tiles',
    '索引中…': 'Indexing…', '↑↓ 选择 · ↵ 打开': '↑↓ select · ↵ open',
    '命中': 'hits', '索引': 'indexed',
    '没有找到': 'Nothing found', '试试文件名的一部分，或切换分类': 'Try part of a name, or switch category',

    /* 市场 */
    '同一功能，不同风格。添加即上桌面。': 'Same function, different styles. Add it to your desktop.',
    '天气': 'Weather', '系统': 'System', '官方': 'Official', '已添加': 'Added',
    '添加到桌面': 'Add to desktop', '磁贴按需渲染，未激活时内存占用 < 0.4 MB':
      'Tiles render on demand; idle memory < 0.4 MB',

    /* 启动器 */
    '搜索应用、文件、设置…': 'Search apps, files, settings…',
    '已固定': 'Pinned', '最近使用': 'Recent', '电源': 'Power',
    '演示环境不会真的关机': 'This demo will not really power off',

    /* 磁贴内容 */
    '时钟天气': 'Clock & weather', '系统监控': 'System', '便签': 'Notes',
    '夜航（示例曲目）': 'Night Flight (demo)',
    '把桌面调成喜欢的样子': 'Tune the desktop to your taste',
    '灯光和磁贴一起慢慢呼吸': 'Lights and tiles breathe together',
    '拖入即处理': 'Drop to process',
    '多个文件 → 压缩': 'Multiple files → compress',
    '单个 .zip → 解压': 'One .zip → extract',
    '选择文件…': 'Choose files…', '还没有任务记录': 'No tasks yet',
    '垃圾箱': 'Recycle Bin', '手动清理': 'Manual', '即将清理': 'Expiring',
    '杭州': 'Hangzhou', '北京': 'Beijing', '上海': 'Shanghai', '深圳': 'Shenzhen',
    '垃圾箱是空的': 'Recycle Bin is empty',
    '把文件拖到这里即可删除': 'Drop files here to delete them',
    '到期后自动清理': 'Auto-cleaned on expiry',
    '自动保存': 'Auto-saved', '清空': 'Clear', '确认清空': 'Confirm',
    '保存': 'Save', '保存到…': 'Save to…',
    '1 天': '1 day', '3 天': '3 days', '7 天': '7 days', '永久': 'Never',
    '1天': '1d', '3天': '3d', '7天': '7d',

    /* 磁贴设置弹层 */
    '磁贴设置': 'Tile settings', '磁贴样式': 'Style', '尺寸': 'Size', '锁定位置': 'Lock position',
    '锁定后拖动不会移动': 'Locked tiles stay put',
    '玻璃': 'Glass', '极简': 'Minimal', '霓虹': 'Neon', '封面': 'Cover', '黑胶': 'Vinyl',
    '双环': 'Double ring', '纸感': 'Paper', '标准': 'Standard',
    '强制关闭占用进程': 'Close locking processes', '删除前结束锁定文件的进程': 'End processes holding the file first',
    '扫描占用': 'Scan locks', '清理已过期': 'Purge expired',
    '名称可在设置里改成你常用的平台': 'Rename these in Settings',
    '播放 / 暂停': 'Play / pause', '刷新频率': 'Refresh rate',
    '越低越实时，也越耗电': 'Lower is more live, and uses more power',
    '字号': 'Font size', '小': 'S', '中': 'M', '大': 'L', '清空便签': 'Clear note',
    '移除磁贴': 'Remove tile', '展示方式': 'Layout', '自适应': 'Auto', '列表': 'List', '网格': 'Grid',
    '磁贴内与窗口内的呈现': 'How contents appear in tile and window',
    '打开方式': 'Open with', '双击': 'Double-click', '单击': 'Single-click',
    '排序': 'Sort by', '时间': 'Date', '名称': 'Name', '大小': 'Size',
    '在窗口中打开': 'Open in window', '城市': 'City', '温度单位': 'Unit',

    /* 占用对话框 */
    '个文件正被占用': 'file(s) in use',
    '结束下列进程后即可删除，未保存的修改可能丢失':
      'End these processes to continue. Unsaved changes may be lost.',
    '等待': 'Waiting', '结束中': 'Ending', '已结束': 'Ended',
    '取消': 'Cancel', '结束进程并继续': 'End processes & continue',
    '浏览器演示环境不会结束真实进程；桌面版通过系统接口释放句柄后再删除。':
      'The browser demo does not touch real processes; the desktop build releases handles first.',

    /* 新增磁贴 */
    '日历': 'Calendar', '快捷开关': 'Quick settings', '聚合': 'Hub',
    '今天': 'Today', '快捷功能': 'Quick toggles',
    '无线网络': 'Wi-Fi', '蓝牙': 'Bluetooth', '夜间模式': 'Night light',
    '勿扰模式': 'Do not disturb', '飞行模式': 'Airplane', '投屏': 'Cast',
    '聚合面板': 'Hub', '待办': 'Tasks', '压缩任务': 'Archive tasks', '空闲': 'Idle',

    /* 文件管理器 */
    '返回': 'Back', '前进': 'Forward', '上一级': 'Up',
    '显示隐藏文件': 'Show hidden files', '隐藏文件': 'Hidden files',
    '新建文件夹': 'New folder', '名称': 'Name', '修改时间': 'Modified', '类型': 'Type',
    '空文件夹': 'This folder is empty', '拖文件到磁贴即可加入': 'Drop files onto a tile to add them',
    '在全盘搜索': 'Search everywhere', '仅当前文件夹': 'This folder only',
    '个文件夹': 'folders', '个项目': 'items', '已选择': 'selected',
    '打开': 'Open', '删除': 'Delete', '重命名': 'Rename', '演示条目没有实际文件内容': 'Demo entry has no file data',
    '最近修改': 'Recently modified', '大文件优先': 'Largest first',
    '搜索…': 'Search…', '文件夹': 'Folder',
    '下载': 'Downloads', '文档': 'Documents', '图片': 'Pictures', '视频': 'Videos',
    '已显示隐藏文件': 'Hidden files shown', '已隐藏系统文件': 'System files hidden',

    /* 磁贴库 / 工作台 / 引导 */
    '添加磁贴': 'Add tile', '工作台': 'Workspace', '添加': 'Add',
    '点「添加」放进当前布局，也可以直接把卡片拖到桌面':
      'Click Add to place it in the current layout, or drag a card onto the desktop',
    '搜索磁贴…': 'Search tiles…', '没有匹配的磁贴': 'No tile matches that search',
    '所有磁贴集中展示，桌面只留壁纸': 'All tiles in one place, desktop stays clean',
    '整理': 'Tidy', '当前是磁贴模式': 'Tile mode is on',
    '磁贴现在铺在桌面上。切换到经典模式后，它们会集中显示在这里。':
      'Tiles currently live on the desktop. Switch to classic mode to collect them here.',
    '切换到经典模式': 'Switch to classic mode', '磁贴模式': 'Tile mode', '经典模式': 'Classic mode',
    '磁贴直接铺在桌面上，随手拖动、缩放、自动对齐': 'Tiles sit on the desktop — drag, resize, snap',
    '磁贴收进「工作台」窗口，桌面只留壁纸和图标': 'Tiles move into the Workspace window',
    '自由布局 · 拖拽缩放 · 右键菜单': 'Free layout · drag & resize · context menu',
    '集中展示 · 一键展开 · 桌面清爽': 'Collected · one click · clean desktop',
    '点任意一种即可开始': 'Pick either one to start',
    '先选一种使用方式，之后随时可以在「设置 › 磁贴与桌面」里切换':
      'Pick how you want to use it — you can switch anytime in Settings › Tiles & Desktop',
    '使用模式': 'Usage mode', '磁贴放在哪里': 'Where tiles live',
    '磁贴模式铺在桌面上；经典模式收进「工作台」，桌面只留壁纸':
      'Tile mode puts tiles on the desktop; classic mode collects them in Workspace',
    '打开工作台': 'Open Workspace', '重新查看引导': 'Show intro again',

    /* 日历 / 月相 */
    '月相图': 'Moon chart', '查看本月月相图': 'Open this month’s moon chart',
    '显示月相': 'Show moon phase', '底部显示所选日期的月相': 'Moon phase for the selected day',
    '打开本月月相图': 'Open moon chart', '回到今天': 'Back to today',
    '新月': 'New Moon', '娥眉月': 'Waxing Crescent', '上弦月': 'First Quarter',
    '盈凸月': 'Waxing Gibbous', '满月': 'Full Moon', '亏凸月': 'Waning Gibbous',
    '下弦月': 'Last Quarter', '残月': 'Waning Crescent',
    '本地计算 · 近似值，误差约数小时': 'Computed locally · approximate, off by a few hours',
    '下次满月': 'Next full moon', '下次新月': 'Next new moon',

    /* 工具箱 */
    '实用工具箱': 'Toolbox', '工具箱 · 霓虹': 'Toolbox · Neon',
    '文本处理': 'Text', '格式转换': 'Convert', '生成器': 'Generate',
    '图片工具': 'Images', '网络与编码': 'Web & encoding',
    '搜索工具…': 'Search tools…', '没有匹配的工具': 'No tool found',
    'Base64 编解码': 'Base64 encode / decode', '文本与 Base64 互转，中文不乱码':
      'Convert text to and from Base64, UTF-8 safe',
    'URL 编解码': 'URL encode / decode', '百分号编码与解码，保留链接结构':
      'Percent-encoding both ways',
    'Hash 计算': 'Hash', 'SHA-1 / SHA-256 / SHA-384 / SHA-512': 'SHA-1 / SHA-256 / SHA-384 / SHA-512',
    '正则测试器': 'Regex tester', '实时高亮匹配项与分组': 'Live matches and groups',
    '文本差异对比': 'Text diff', '逐行比较，标记新增与删除': 'Line by line, additions and deletions',
    'JSON 格式化': 'JSON formatter', '格式化、压缩与语法检查': 'Format, minify, validate',
    '时间戳转换': 'Timestamp', '秒 / 毫秒与本地时间互转': 'Seconds / milliseconds ↔ local time',
    '进制转换': 'Number base', '2 / 8 / 10 / 16 进制互转，支持大整数': 'Binary, octal, decimal, hex — BigInt safe',
    '单位换算': 'Unit converter', '长度 / 重量 / 面积 / 体积 / 速度 / 数据 / 温度':
      'Length, weight, area, volume, speed, data, temperature',
    '颜色工具': 'Color tools', 'HEX / RGB / HSL 互转与色阶': 'HEX / RGB / HSL with shades',
    '密码生成器': 'Password generator', '本地随机，可选字符集与长度': 'Local randomness, custom charset and length',
    'UUID 生成器': 'UUID generator', '批量生成 v4 随机 UUID': 'Batch v4 random UUIDs',
    '图片压缩 / 转格式': 'Image compress / convert', '本地压缩、缩放并导出 JPG / WebP / PNG':
      'Compress, resize and export JPG / WebP / PNG locally',
    '图片取色器': 'Color picker', '点图取色，自动提取主色板': 'Click to sample, auto palette',
    'IP 子网计算': 'IP subnet', 'IPv4 掩码、网段、广播与可用主机数': 'Mask, network, broadcast, host count',
    'JWT 解析': 'JWT decoder', '查看 Header 与 Payload，检查过期时间': 'Inspect header and payload, check expiry',
    '便签': 'Notes', '系统监控': 'System', '聚合面板': 'Hub', '快捷开关': 'Quick toggles',
    '文件夹磁贴': 'Folder tile', '回收站': 'Recycle Bin', '解压缩': 'Archive',
    '时间、日期与一周天气': 'Time, date and weekly weather',
    '月视图 · 当天月相 · 月相图': 'Month grid · moon phase · chart',
    '播放控制与歌词占位': 'Playback controls and lyrics placeholder',
    '随手记，自动保存': 'Quick notes, auto saved',
    'CPU / 内存双环': 'CPU and memory rings',
    '回收站、文件、待办、任务一屏看': 'Bin, files, to-dos and jobs at a glance',
    '无线、蓝牙、夜间、勿扰': 'Wi-Fi, Bluetooth, night, do not disturb',
    '16 个纯本地小工具': '16 tools, all local',
    '任意大小，拖文件进来': 'Any size, drop files in',
    '定时清理，可还原': 'Auto-clean with restore',
    '拖进来就压 / 解压': 'Drop to zip or unzip',

    /* 工具内文案 */
    '编码': 'Encode', '解码': 'Decode', '复制结果': 'Copy result', '结果': 'Result',
    '生成': 'Generate', '复制': 'Copy', '开始对比': 'Compare',
    '格式化': 'Format', '压缩': 'Minify', '转换': 'Convert', '现在': 'Now',
    '用当前时间反向填': 'Fill with now', '转时间戳': 'To timestamp',
    '数值': 'Value', '类别': 'Category', '从': 'From', '到': 'To', '长度': 'Length',
    '表达式': 'Pattern', '开始处理': 'Process', '保存图片': 'Save image',
    '最长边': 'Max edge', '质量': 'Quality', '选择图片': 'Choose image',
    '选择图片或拖到这里': 'Choose an image or drop it here',
    '支持 PNG / JPG / WebP / GIF 首帧': 'PNG / JPG / WebP / first frame of GIF',
    '在浏览器内用 Canvas 处理，图片不会离开本机': 'Processed with Canvas — the image never leaves your device',
    '点击图片任意位置取色，下方给出主色板': 'Click the image to sample, palette below',
    '数量': 'Count', '复制全部': 'Copy all', '粘贴 eyJhbGciOi... 形式的 token': 'Paste a token starting with eyJhbGciOi…',
    '解析': 'Decode', '计算': 'Calculate', '复制结果 ': 'Copy results',
    '至少选一种字符': 'Pick at least one character set',
    '排除易混 0O1lI': 'Skip look-alikes 0O1lI',
    '小写 a-z': 'Lowercase a-z', '大写 A-Z': 'Uppercase A-Z', '数字 0-9': 'Digits 0-9', '符号 !@#': 'Symbols !@#',

    /* 开始菜单与任务栏 */
    '开始菜单与任务栏': 'Start & Taskbar',
    '接管任务栏与开始菜单': 'Take over the taskbar and Start',
    '材质档位只写当前用户的注册表与 DWM 参数；「全透明」由随软件分发的 SlimTB 组件实现，选其它档即可还原。':
      'Material presets only write HKCU values and DWM params; "Full clear" is powered by the bundled SlimTB component and can be reverted by picking another preset.',
    '仅预览': 'Preview only', '检测中…': 'Checking…', '已连接': 'Connected', '未连接': 'Not connected',
    '仿 macOS': 'macOS-like', '原生增强': 'Native plus', '极简': 'Minimal', '还原系统默认': 'Restore defaults',
    '任务栏材质': 'Taskbar material',
    '全透明直接透出壁纸；亚克力带模糊与噪点，更接近系统原生观感。需要系统「透明效果」保持开启。':
      'Clear shows the wallpaper; acrylic adds blur and grain. Windows transparency effects must stay on.',
    '不透明': 'Opaque', '模糊': 'Blur', '亚克力': 'Acrylic', '全透明': 'Full clear',
    '半透明': 'Translucent',
    '这四档直接改当前用户的系统设置，改完立刻广播给 shell 重绘，任务栏马上跟着变，不用重启资源管理器。':
      'These four write your own Windows settings and broadcast to the shell right away — the taskbar repaints instantly, no Explorer restart.',
    '「半透明」是系统自带的 Mica：壁纸会真的透出来，但 Mica 自身带约两成压暗。「全透明」把任务栏上没有按钮的空白段整段裁掉——那里不再绘制任何材质，壁纸 100% 原样透出；按钮照常显示、照常可点，任务栏也一直都在。':
      '"Translucent" is the built-in Mica: the wallpaper really shows through, dimmed by about 20%. "Full clear" removes the taskbar background in empty areas — the wallpaper shows through 100% while buttons stay visible and clickable, and the taskbar itself never goes away.',
    '触边隐藏任务栏': 'Edge-hide the taskbar',
    '鼠标离开时任务栏整条收走（壁纸 100% 露出），碰到屏幕底边再浮现':
      'The taskbar slides away while the pointer is elsewhere (wallpaper 100% visible) and reappears at the bottom edge',
    '完全无压暗的透明 · 已内置': 'Fully clear transparency · Built in',
    'SlimTB 组件已随软件一起分发，无需另外下载。上面选「全透明」即自动注入 explorer，壁纸 100% 原样透出；退出软件后仍保持透明，直到下次重启资源管理器。想恢复系统默认，选「不透明」或「半透明」即可。':
      'The SlimTB component ships with the app — no extra download needed. Pick "Full clear" above to inject into explorer and let the wallpaper show through 100%. Transparency stays after you quit, until Explorer restarts. To restore the default, pick "Opaque" or "Translucent".',
    'Win10 与早期 Win11 生效；Win11 24H2+ 的任务栏不吃这一套': 'Effective on Win10 and early Win11; the Win11 24H2+ taskbar ignores it',
    'explorer 重启或系统刷新后自动把材质补写回去（TranslucentTB 行为）': 'Re-apply the material automatically after Explorer restarts or the system refreshes',
    'explorer 重启或系统刷新后自动把材质补写回去': 'Re-apply the material automatically after Explorer restarts or the system refreshes',
    '材质强度': 'Material strength', '越高越实；全透明建议 0–15%': 'Higher is more solid; 0–15% for clear',
    '色调': 'Tint', '自动': 'Auto', '浅色': 'Light', '深色': 'Dark', '自定义色调': 'Custom tint',
    '自动跟随当前桌面预设': 'Follows the current desktop preset',
    '同步副屏任务栏': 'Sync secondary taskbars', '多显示器时每块屏应用同样材质': 'Apply the same material on every display',
    '任务栏布局': 'Taskbar layout', '图标对齐': 'Icon alignment',
    '等同系统「任务栏行为 › 对齐方式」': 'Same as Taskbar behaviors › alignment',
    '居中': 'Center', '靠左': 'Left', '图标大小': 'Icon size', '小': 'Small', '默认': 'Default', '大': 'Large',
    '小图标可以多放几个': 'Small icons fit more buttons',
    '搜索框': 'Search box', '隐藏': 'Hidden', '图标': 'Icon',
    '隐藏后可用 Win+S，或本应用的极速搜索': 'Hide it and use Win+S or the built-in quick search',
    '小组件按钮': 'Widgets button', '任务栏上的天气 / 资讯入口': 'The weather / news entry on the taskbar',
    '任务视图按钮': 'Task view button', '不用多桌面时可以隐藏': 'Hide it if you do not use virtual desktops',
    '应用外观': 'Apply appearance', '重启资源管理器': 'Restart Explorer', '开启系统透明': 'Enable transparency',
    '使用无限桌面开始菜单': 'Use the InfiniteDesk Start menu',
    '覆盖式菜单，按 Ctrl+Space 或点 Dock 左端图标呼出，不替换系统组件':
      'Overlay menu on Ctrl+Space or the dock button. System components stay untouched.',
    '菜单皮肤': 'Menu skin', '跟随': 'Follow', '浮岛': 'Floating', '经典': 'Classic',
    '显示原生推荐内容': 'Show native recommendations',
    '关闭后系统开始菜单更干净，需重启资源管理器': 'Turn off for a cleaner Start; restart Explorer to apply',
    '预览开始菜单': 'Preview Start', '锁屏': 'Lock', '睡眠': 'Sleep', '注销': 'Sign out', '重启': 'Restart', '关机': 'Shut down',
    '兼容性：': 'Compatibility: ',
    '任务栏材质与 TranslucentTB、RoundedTB 写的是同一组 DWM 参数，同时开启会互相覆盖，保留一个即可。Windows 大版本更新后如失效，重新点一次「应用外观」。':
      'The material uses the same DWM params as TranslucentTB / RoundedTB — keep only one running. Re-apply after a Windows feature update.',
    '设置已保存，系统效果需在桌面版生效': 'Saved. System effects apply in the desktop app.',
    '已套用方案 · 仿 macOS': 'Preset applied · macOS-like',
    '已套用方案 · 原生增强': 'Preset applied · Native plus',
    '已套用方案 · 极简': 'Preset applied · Minimal',
    '已还原系统任务栏外观': 'Taskbar restored to the system look',
    '已还原默认设置': 'Defaults restored',
    '正在应用外观…': 'Applying appearance…',
    '任务栏外观已应用': 'Taskbar appearance applied',
    '重启资源管理器会短暂关闭任务栏与桌面图标，确定继续？': 'Explorer will restart and the taskbar will blink. Continue?',
    '资源管理器已重启': 'Explorer restarted',
    '已开启系统透明效果': 'System transparency enabled',
    '写入失败，请在系统设置里手动开启': 'Write failed — enable it in Windows Settings',
    '电源操作需要桌面版': 'Power actions need the desktop app',
    '系统没有执行该操作': 'The system refused the request',
    '需在桌面版使用': 'Only available in the desktop app',
    '系统效果需在桌面版生效': 'System effects need the desktop app',

    /* 开始菜单 */
    '所有应用': 'All apps', '已固定': 'Pinned', 'Ctrl+Space 呼出': 'Ctrl+Space',
    '快捷入口': 'Shortcuts', '最近使用': 'Recent', '应用': 'App',
    '还没有最近文件，拖一个到磁贴上试试': 'No recent files yet — drop one onto a tile',
    '经典模式': 'Classic mode', '电源': 'Power',
    '磁贴商店': 'Tile store',
    '还没有导入的磁贴': 'No imported tiles yet',
    '把 .json 清单或 .zip 磁贴包拖进这个面板，或点右上角「导入」':
      'Drop a .json or .zip tile package here, or hit Import.',

    /* 导入磁贴 */
    '导入磁贴': 'Import tile', '导入': 'Import',
    '支持 .json 清单，或内含 tile.json 的 .zip 磁贴包': 'A .json manifest, or a .zip containing tile.json',
    '把磁贴包拖到这里': 'Drop a tile package here',
    '也可以 ': 'or ',
    '声明式清单，不含脚本；导入后可随时移除': 'Declarative manifest, no scripts, removable anytime',
    '下载模板': 'Download template', '取消': 'Cancel', '安装到磁贴库': 'Install',
    '已导入': 'Imported', '本地导入': 'Imported', '导入磁贴包': 'Import package',
    '已导入的磁贴': 'Imported tiles', '个导入': ' imported',
    '磁贴包是声明式清单（标题、图标、颜色、入口），不含脚本，导入后由内置渲染器统一绘制，可随时导出或移除。':
      'A package is a declarative manifest (title, icon, color, entries). No scripts — rendered by the built-in renderer.',
    '导出': 'Export', '移除': 'Remove', '查看规范': 'Spec',
    '还没有导入的磁贴包，导入后会出现在这里和磁贴商店':
      'No packages imported yet. They show up here and in the store.',
    '移除这个导入磁贴？桌面上的同款磁贴也会一起移除。':
      'Remove this imported tile? Matching tiles on the desktop go too.',
    '名称': 'Name', '作者': 'Author', '版本': 'Version', '尺寸': 'Size',
    '个入口': ' entries', '入口数': 'Entries', '来源': 'Source',
    '导入后可以像内置磁贴一样拖动、缩放、换样式；条目点击即用系统默认程序打开。清单里不能包含脚本或网页代码。':
      'After import it drags, resizes and re-skins like a built-in tile. Entries open with the default app.',
    '导出磁贴包': 'Export package', '在商店中查看': 'Show in store',
    '磁贴定义已移除': 'Tile definition removed', '重新导入磁贴包即可恢复': 'Import the package again to restore it',
    '这个磁贴包还没有条目': 'This package has no entries',
    '打开本地路径需要桌面版': 'Opening local paths needs the desktop app',
    '把 .json / .zip 磁贴包拖进这里即可导入': 'Drop a .json / .zip tile package here to import',
    '插件与商店': 'Plugins & Store',

    /* ---- 开始菜单美化 ---- */
    '开始菜单美化': 'Start menu styling',
    '美化的是系统开始菜单本身：Win 键照旧呼出，不改呼出方式、不替换系统组件。只写当前用户设置，随时可还原。':
      'We restyle the real Start menu. The Win key still opens it — no replacement, no patching. Only your own settings are written, and it is fully reversible.',
    '搜索应用、设置和文档': 'Search apps, settings and documents',
    '推荐': 'Recommended',
    '季度汇报.pptx': 'Q3 report.pptx',
    '昨天 21:04': 'Yesterday 21:04',
    '3 天前': '3 days ago',
    '系统默认': 'System',
    '浅色': 'Light',
    '深色': 'Dark',
    '预览会跟着下面的选择实时变化，实际效果在系统开始菜单里。':
      'The preview follows your choices below; the real menu picks them up too.',
    '打开开始菜单': 'Open Start menu',
    '诊断': 'Diagnose',
    '外观': 'Appearance',
    '明暗': 'Light / dark',
    '开始菜单整体跟着浅色或深色走': 'Flip the whole menu between light and dark',
    '高亮、开关、选中态的颜色；跟随应用强调色会一并改系统强调色':
      'Highlight, toggles and selection. Following the app accent also updates the system accent.',
    '跟随应用': 'Follow app',
    '自定义强调色': 'Custom accent color',
    '背景材质': 'Background material',
    '系统默认最稳；亚克力 / 模糊需要系统「透明效果」开启':
      'System is the safest. Acrylic and blur need transparency effects turned on.',
    '亚克力': 'Acrylic',
    '模糊': 'Blur',
    '全透明': 'Clear',
    '纯色': 'Solid',
    '越高越实；全透明建议 0–15%': 'Higher is more solid. Keep 0–15% for clear.',
    '背景倾向哪一边；自动跟随桌面预设': 'Which way the background leans; auto follows the preset',
    '浅': 'Light',
    '深': 'Dark',
    '自定义色调': 'Custom tint',
    '圆角': 'Corners',
    '系统默认是 8px，大圆角更柔和': 'Windows uses 8px; large is softer',
    '默认': 'Default',
    '小': 'Small',
    '大': 'Large',
    '直角': 'Square',
    '边框': 'Border',
    '细描边能让菜单从壁纸里「浮」出来': 'A hairline border lifts the menu off the wallpaper',
    '无': 'None',
    '自定义边框色': 'Custom border color',
    '应用到系统': 'Apply to system',
    '恢复系统默认': 'Restore system default',
    '内容': 'Content',
    '推荐内容': 'Recommendations',
    '关闭后开始菜单下半部分只剩已固定和全部应用':
      'Turn off to keep only pinned apps and All apps',
    '最近添加的应用': 'Recently added apps',
    '新装软件自动出现在开始菜单': 'Newly installed apps show up automatically',
    '最近打开的项目': 'Recent items',
    '同时影响跳转列表和文件资源管理器的「最近」':
      'Also affects jump lists and File Explorer recents',
    '常驻监听': 'Keep watching',
    '开始菜单每次打开时自动套用材质，关闭后只在点「应用」时生效一次':
      'Reapply every time the menu opens; otherwise only when you press Apply',
    '自绘菜单': 'Custom menu',
    '喜欢更彻底一点的话，可以打开无限桌面自己的开始菜单。它是独立浮层，不替换系统组件，关掉即回到系统菜单。':
      'Want something bolder? Turn on the InfiniteDesk Start menu. It is a separate overlay — system components stay untouched, and turning it off brings the system menu back.',
    '使用自绘开始菜单': 'Use the InfiniteDesk Start menu',
    '点 Dock 左端图标打开；系统开始菜单不受影响':
      'Opens from the leftmost dock icon; the system menu is unaffected',
    '预览自绘菜单': 'Preview custom menu',
    '正在应用到系统开始菜单…': 'Applying to the Start menu…',
    '设置已生效，下次打开开始菜单时套用': 'Saved — it applies next time the menu opens',
    '打开系统开始菜单需要桌面版': 'Opening the Start menu needs the desktop app',
    '未能唤起开始菜单，请直接按 Win 键': 'Could not summon the menu — press the Win key instead',
    '诊断需要桌面版': 'Diagnosis needs the desktop app',
    '当前没有识别到开始菜单窗口 —— 先按 Win 键打开菜单，再点一次「诊断」':
      'No Start menu window found. Open the menu with the Win key, then diagnose again.',
    '已恢复系统默认外观': 'System default restored',
    '已恢复默认设置（系统效果需在桌面版生效）': 'Settings reset — system effects need the desktop app',
    '已应用 · 命中 ': 'Applied to ',
    '个开始菜单窗口': ' Start menu window(s)',
    '识别到 ': 'Found ',
    '，材质可以正常套用': ' window(s); the material applies fine',

    /* ---- 文件管理器 ---- */
    '没有可打开的目录': 'Nothing to open here',
    '这个位置需要管理员权限': 'This location needs administrator rights',
    '打不开这个位置': 'Cannot open this location',
    '正在搜索…': 'Searching…',
    '正在读取…': 'Reading…',
    '试试文件名的一部分，或切换搜索范围': 'Try part of a name, or widen the search scope',
    '这个位置没有可见的项目': 'Nothing visible in this location',
    '个结果': 'results',
    '已截断': 'truncated',
    '项': 'items',
    '选中一个文件就能在这里预览': 'Select a file to preview it here',
    '文件太大，不在这里预览': 'File is too large to preview here',
    '读不了这个文件': 'Cannot read this file',
    '在资源管理器中显示': 'Show in Explorer',
    '定位': 'Locate',
    '重命名': 'Rename',
    '删除': 'Delete',
    '打不开这个文件': 'Cannot open this file',
    '把「': 'Move “',
    '」移到回收站？': '” to the Recycle Bin?',
    '删除失败': 'Delete failed',
    '已移到回收站': 'Moved to the Recycle Bin',
    '重命名失败': 'Rename failed',
    '创建失败': 'Create failed',
    '新建文件夹需要桌面版': 'Creating folders needs the desktop app',
    '这里不能新建文件夹': 'Cannot create a folder here',
    '定位需要桌面版': 'Reveal in Explorer needs the desktop app',
    '快速访问': 'Quick access',
    '没有检测到磁盘': 'No drives detected',
    '提示': 'Note',
    '桌面版可以浏览真实磁盘': 'The desktop app can browse your real drives',
    '已隐藏系统文件': 'System files hidden',
    '把磁贴放到 Windows 桌面上': 'Put tiles on the Windows desktop',
    '磁贴直接贴在壁纸上，桌面图标照常点；这个窗口只当控制面板，关掉后磁贴仍留在桌面，托盘里能随时叫回来': 'Tiles sit on your wallpaper and desktop icons keep working. This window is just the control panel — close it and the tiles stay, reachable from the tray.',
    '还没放到桌面': 'Not on the desktop yet',
    '打开后会出现一层透明磁贴层，壁纸用你自己的；鼠标移到磁贴上才接管点击，其余位置直接穿透到桌面图标。': 'Turn on to add a transparent tile layer on your own wallpaper. Clicks pass through everywhere except the tiles themselves.',
    '挂回桌面': 'Re-attach',
    '收起控制面板': 'Hide panel',
    '浏览器里只能看效果': 'Preview only in the browser',
    '磁贴已在桌面上': 'Tiles are on the desktop',
    '磁贴层开着，但没挂进桌面': 'Layer is running but not attached',
    '桌面版会把磁贴挂到 Windows 桌面；网页里只保存设置': 'The desktop app attaches tiles to Windows; the web build only saves the setting',
    '壁纸是你自己的，桌面图标照常点。关掉这个窗口磁贴还在，托盘里能叫回来。': 'Your own wallpaper, icons still clickable. Close this window and the tiles stay — call them back from the tray.',
    '点「挂回桌面」重试；explorer 重启后通常需要重新挂一次。': 'Try “Re-attach”. After an explorer restart the layer usually needs attaching again.',
    '打开后会出现一层透明磁贴层，壁纸用你自己的；鼠标移到磁贴上才接管点击，其余位置穿透到桌面图标。': 'Turn on to add a transparent tile layer over your own wallpaper. Clicks pass through unless the pointer is on a tile.',
    '把磁贴放到桌面需要桌面版': 'Putting tiles on the desktop needs the desktop app',
    '磁贴已贴到桌面': 'Tiles are now on the desktop',
    '已取消桌面磁贴': 'Desktop tiles turned off',
    '挂回桌面需要桌面版': 'Re-attaching needs the desktop app',
    '先把磁贴放到桌面': 'Put the tiles on the desktop first',
    '磁贴已挂回桌面': 'Tiles re-attached to the desktop',
    '没能挂到桌面': 'Could not attach to the desktop',
    '磁贴已经挂在桌面上': 'Tiles are attached to the desktop',
    '窗口在，但还没挂进桌面层': 'Window is alive but not attached',
    '没找到桌面磁贴窗口': 'No desktop tile window found',
    '大文件夹展板': 'Big folder board',
    '展板式文件夹': 'Folder board',
    '一屏看清所有文件，点击即开，支持折叠展开动画': 'See all files at a glance, click to open, with fold/unfold animation',
    '展开': 'Expand',
    '收起': 'Collapse',
    '拖文件到展板即可加入': 'Drop files onto the board to add',
    '拖到 Windows 桌面': 'Drag to Windows desktop',
    '已添加到 Windows 桌面': 'Added to Windows desktop',
    '磁贴已拖到桌面': 'Tile dropped on desktop',
    '桌面版才能把磁贴拖到真实桌面': 'Desktop app required to drop tiles on the real desktop',
    '滑动翻页': 'Swipe pages',
    '磁贴区可以左右滑动翻页，像手机桌面一样': 'Tile area supports left/right swipe paging, like a phone home screen',
    '动效强度': 'Motion intensity',
    '克制': 'Subtle',
    '绚烂': 'Vivid',
    '入场动画': 'Entry animation',
    '上浮': 'Rise',
    '弹出': 'Pop',
    '淡入': 'Fade',
    '翻转': 'Flip',
    '磁贴悬停与重排也会跟着动': 'Tile hover and reflow animations follow this setting',
    'Dock 栏': 'Dock',
    '透明 Dock 栏': 'Transparent Dock',
    'Dock 风格': 'Dock style',
    '毛玻璃': 'Frosted glass',
    '实色': 'Solid',
    '跟随主题': 'Follow theme',
    'Dock 透明度': 'Dock transparency',
    'Dock 位置': 'Dock position',
    '底部': 'Bottom',
    '左侧': 'Left',
    '右侧': 'Right',
    'Dock 尺寸': 'Dock size',
    '图标放大': 'Icon magnification',
    '鼠标靠近时放大 Dock 图标': 'Magnify Dock icons on hover',
    '自动隐藏 Dock': 'Auto-hide Dock',
    '鼠标移到底部才显示': 'Show only when pointer reaches the edge',
    '主屏幕图标': 'Home icons',
    '图标风格': 'Icon style',
    '圆形': 'Circle',
    '方形': 'Square',
    '描边': 'Outline',
    '显示图标名称': 'Show icon labels',
    '图标阴影': 'Icon shadows',
    '桌面上的快捷方式图标样式': 'Style of shortcut icons on the desktop',
    '鼠标右键': 'Right-click',
    '右键菜单': 'Context menu',
    '右键菜单风格': 'Context menu style',
    '现代': 'Modern',
    '紧凑': 'Compact',
    '启用自定义右键菜单': 'Use custom context menu',
    '接管桌面空白处右键，换成可自定义的菜单': 'Take over right-click on empty desktop with a customizable menu',
    '美化方案': 'Look schemes',
    '桌面风格方案': 'Desktop style schemes',
    '小组件': 'Widgets', '管理': 'Manage', '管理小组件': 'Manage widgets',
    '任务栏': 'Taskbar', '开始菜单': 'Start menu', '玻璃Dock': 'Glass Dock', '经典Dock': 'Classic Dock',
    '当前为网页预览': ' (web preview)',
    '方案记忆': 'Saved looks',
    '把当前外观保存成一套方案，随时一键切换': 'Save the current look as a scheme and switch anytime',
    '保存当前方案': 'Save current look',
    '方案名称': 'Scheme name',
    '新建方案': 'New scheme',
    '切换到此方案': 'Switch to this scheme',
    '已保存方案': 'Saved schemes',
    '内置方案': 'Built-in',
    '自定义': 'Custom',
    '方案已保存': 'Scheme saved',
    '方案已应用': 'Scheme applied',
    '方案已删除': 'Scheme deleted',
    '请输入方案名称': 'Enter a scheme name',
    '不能删除内置方案': 'Cannot delete a built-in scheme',
    '导入方案': 'Import scheme',
    '导出方案': 'Export scheme',
    '方案已导入': 'Scheme imported',
    '当前方案': 'Current scheme',
    '未使用方案': 'No scheme in use',
    '设置外观': 'Appearance settings',
    '让应用更好看': 'Make it look better',
    '一键美化': 'One-click beautify',
    '方案': 'Scheme',

    /* 系统集成：文件管理器 / 解压缩 / 右键还原 / 透明任务栏 */
        '极速索引': 'Fast index',
    '打开文件管理器': 'Open file manager',
    '打开解压缩': 'Open archiver',
    '打开任务栏设置': 'Taskbar settings',
    '极速索引（Everything 式）· Shift 点击重建全盘索引': 'Fast index (Everything style) · Shift-click to rebuild',
    '解压缩（BandZip 式）': 'Archiver (BandZip style)',
    '搜索… 支持 ext:png size:>10m path:关键词': 'Search… try ext:png size:>10m path:keyword',
    '系统右键菜单': 'System context menu',
        '切换后需要重启资源管理器生效': 'Restart Explorer to apply',
    'Win11 新式': 'Win11 modern',
    'Win10 经典': 'Win10 classic',
    '重启资源管理器生效': 'Restart Explorer to apply',
    '系统右键菜单需要桌面版': 'Context menu needs the desktop app',
    '已切换，点「重启资源管理器生效」应用': 'Switched. Hit "Restart Explorer" to apply',
    '写入失败，可能被安全软件拦截': 'Write failed. It may be blocked by security software',
        '重启资源管理器会短暂关闭任务栏与桌面图标，桌面磁贴会自动挂回。确定继续？':
      'Restarting Explorer briefly hides the taskbar and desktop icons; desktop tiles re-attach automatically. Continue?',
        '索引需要桌面版': 'Indexing needs the desktop app',
    '正在建立文件索引，期间可以继续用其他功能…': 'Building the file index; you can keep working meanwhile…',
    '索引建立失败': 'Index build failed',
    '索引完成': 'Index ready',
        '索引极速搜索': 'Indexed instant search',
    '还没有索引，点工具栏「索引」建一个': 'No index yet. Hit the ⚡ toolbar button to build one',
    '已关闭索引搜索（索引数据保留，可随时开启）': 'Index search off (index kept; turn it back on anytime)',
    '在建索引前先搜索全盘会很慢': 'Full-disk search without an index can be slow',
    '压缩包': 'Archive',
    '压缩包组件未加载': 'Archiver module not loaded',
    '打开压缩包': 'Open archive',
    '解压到当前文件夹': 'Extract here',
    '压缩为 ZIP': 'Compress to ZIP',
    '先选中一个压缩包': 'Select an archive first',
    '先选中一个文件或文件夹': 'Select a file or folder first',
    '先打开一个压缩包': 'Open an archive first',
    '先选好来源和输出路径': 'Pick sources and an output path first',
    '选好来源和输出路径': 'Pick sources and an output path first',
    '已解压': 'Extracted',
    '个文件': 'files',
        '个文件已选': 'files selected',
    '解压失败': 'Extract failed',
    '压缩失败': 'Compress failed',
    '已创建压缩包': 'Archive created',
    '已创建压缩包（浏览器内打包，下载保存）': 'Archive created (packed in-browser, saved as download)',
    '本机没装 7-Zip / WinRAR，先用 ZIP 吧': 'No 7-Zip / WinRAR found; using ZIP',
    '解压到磁盘需要桌面版': 'Extracting to disk needs the desktop app',
    '压缩到磁盘需要桌面版': 'Compressing to disk needs the desktop app',
    '浏览器模式 · 仅支持 ZIP': 'Browser mode · ZIP only',
    '压缩引擎检测中…': 'Detecting archive engines…',
    'ZIP 内核': 'ZIP engine',
    '浏览器里只支持 zip；桌面版支持全部格式': 'Browser supports ZIP only; the desktop app handles all formats',
    '读不了这个压缩包': 'Cannot read this archive',
    '还没有打开压缩包': 'No archive open',
    '点上方「打开压缩包」，或在文件管理器里右键压缩包': 'Hit "Open archive" above, or right-click an archive in the file manager',
    '空压缩包': 'Empty archive',
    '来源文件 / 文件夹（用 | 分隔）': 'Sources (separate with |)',
    '输出压缩包路径': 'Output archive path',
    '输出文件夹': 'Output folder',
    '选文件': 'Pick files',
    '选文件夹': 'Pick a folder',
    '压缩': 'Compress',
    '解压': 'Extract',
    '格式': 'Format',
    '解压前会检查压缩包内的路径，阻止': 'Archive paths are checked before extraction to block',
    '逃逸与绝对路径写入；全程本地完成，不上传任何文件。': 'traversal and absolute writes; everything runs locally, nothing is uploaded.',
    'Windows 系统': 'Windows system', '网络': 'Network', '控制面板': 'Control Panel',
    'Windows 设置': 'Windows Settings', '桌面图标': 'Desktop icon', '桌面磁贴': 'Desktop tile',
    '原生 Windows': 'Native Windows', '直接投放': 'Direct drop', '磁贴预览': 'Tile preview',
    '已在 Windows 桌面创建图标': 'Icon created on Windows desktop', '桌面快捷方式已存在': 'Shortcut already on desktop',
    '磁贴': 'Tile',
    '专注模式（强制全屏）': 'Focus mode (fullscreen)', '给游戏、演示或任何应用腾出整屏：直接隐藏 Windows 任务栏（不改注册表，即时生效），按 Esc 立即浮现。开启前先切到要全屏的应用。': 'Free the whole screen for games, presentations or any app: hides the Windows taskbar instantly (no registry changes). Press Esc to bring it back. Switch to the target app first.',
    '隐藏任务栏': 'Hide taskbar', '开启后按 Esc 恢复；关闭应用也会自动恢复': 'Press Esc to restore; quitting the app restores too',
    '任务栏已隐藏 · 按 Esc 浮现': 'Taskbar hidden · press Esc to show', '任务栏已恢复': 'Taskbar restored',
    '打开音源网页版': 'Open music service', '含 Windows 桌面层': 'incl. Windows desktop layer',
    '视频壁纸已应用 · ': 'Video wallpaper applied · ', '已恢复渐变壁纸': 'Gradient wallpaper restored',
    'Windows 桌面控制台': 'Windows desktop console',
    '这里的每一项都直接作用于你的 Windows 系统 —— 桌面磁贴、任务栏透明、开始菜单美化、右键菜单、桌面图标。': 'Every item here acts on your Windows system directly — desktop tiles, taskbar transparency, Start menu, context menu, desktop icons.',
    '桌面磁贴层': 'Desktop tile layer', '任务栏透明': 'Taskbar transparency', '右键菜单': 'Context menu', '开始菜单美化': 'Start menu styling',
    '把磁贴挂到真实 Windows 桌面上，壁纸与桌面图标照常。': 'Pins tiles onto your real Windows desktop; wallpaper and icons stay as they are.',
    '磁贴浮在你的 Windows 桌面上，壁纸与桌面图标照常使用。': 'Tiles float on your Windows desktop; wallpaper and icons keep working.',
    '开启磁贴层': 'Enable tile layer', '关闭磁贴层': 'Disable tile layer',
    '未应用': 'Not applied', 'Win11 新式': 'Windows 11', 'Win10 经典': 'Windows 10 classic',
    '写入用户级注册表键切换，可随时切回，重启资源管理器生效。': 'Writes a per-user registry key; reversible anytime, takes effect after Explorer restarts.',
    '直接美化系统开始菜单本体：材质、圆角、边框、明暗、强调色。': 'Styles the system Start menu itself: material, corner radius, border, theme, accent color.',
    '一键应用': 'Apply now', '快速打开': 'Quick open', '磁贴库': 'Tile library', '磁贴市场': 'Tile market',
    '保存与一键换装': 'Save and one-click switch', '文件管理器': 'File manager',
    '真实磁盘 · 极速搜索': 'Real disks · instant search', '极速搜索': 'Instant search', 'Everything 式索引': 'Everything-style index',
    '解压缩': 'Archives', 'BandZip 式体验': 'BandZip-style experience', '系统集成': 'System integration',
    '视频壁纸 · 专注模式': 'Video wallpaper · focus mode', '工具箱': 'Toolbox', '16 个本地小工具': '16 local tools',
    '已加入 Windows 桌面磁贴层 · ': 'Added to Windows desktop tile layer · ',
    '磁贴管理': 'Manage tiles', '任务栏（Dock 栏）': 'Taskbar (dock)', '主屏幕图标（真实桌面）': 'Desktop icons (real desktop)',
    '鼠标右键（磁贴层）': 'Context menu (tile layer)',
    '已写入注册表，点「重启资源管理器」生效（设置 › 系统集成）': 'Registry written; use "Restart Explorer" in Settings › System integration',
    '开始菜单美化已应用（按 Win 键查看）': 'Start menu applied (press Win to see it)',
    '任务栏材质：': 'Taskbar material: ', 'Windows 任务栏材质：': 'Windows taskbar material: ',
    'Windows 桌面图标：': 'Windows desktop icons: ', ' · 按 F5 刷新桌面生效': ' · press F5 on the desktop to apply',
    '桌面图标大小': 'Desktop icon size', 'Windows 桌面图标大小需要桌面版': 'Desktop icon size needs the desktop app'
  };

  const SKIP_SEL = '[data-no-i18n],[contenteditable="true"]';

  const I18N = {
    dict: EN,

    lang() {
      const v = (Store.state.settings && Store.state.settings.lang) || 'auto';
      if (v !== 'auto') return v;
      const nav = (navigator.language || 'zh-CN').toLowerCase();
      return nav.startsWith('zh') ? 'zh-CN' : 'en-US';
    },

    t(zh) {
      return this.lang() === 'en-US' ? (EN[zh] || zh) : zh;
    },

    /** 把字符串里已有的中文片段逐个替换（用于动态拼接的文案） */
    mix(str) {
      if (this.lang() !== 'en-US') return str;
      let out = str;
      Object.keys(EN).sort((a, b) => b.length - a.length).forEach(k => {
        if (out.includes(k)) out = out.split(k).join(EN[k]);
      });
      return out;
    },

    apply(root) {
      const scope = root || document.body;
      if (!scope) return;
      document.documentElement.lang = this.lang();
      if (this._busy) return;
      this._busy = true;

      /* 文本节点 */
      const walker = document.createTreeWalker(scope, NodeFilter.SHOW_TEXT, {
        acceptNode: n => {
          const p = n.parentElement;
          if (!p) return NodeFilter.FILTER_REJECT;
          if (p.closest(SKIP_SEL)) return NodeFilter.FILTER_REJECT;
          if (/^(SCRIPT|STYLE|TEXTAREA|CODE|PRE)$/.test(p.tagName)) return NodeFilter.FILTER_REJECT;
          return n.nodeValue && n.nodeValue.trim() ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_REJECT;
        }
      });
      const nodes = [];
      while (walker.nextNode()) nodes.push(walker.currentNode);

      nodes.forEach(n => {
        const raw = n.nodeValue;
        const key = raw.trim();
        const hit = EN[key];
        if (!hit) return;
        const lead = raw.match(/^\s*/)[0];
        const tail = raw.match(/\s*$/)[0];
        n.nodeValue = lead + (this.lang() === 'en-US' ? hit : key) + tail;
      });

      /* 属性 */
      scope.querySelectorAll('[placeholder],[title],[aria-label]').forEach(el => {
        if (el.closest(SKIP_SEL)) return;
        ['placeholder', 'title', 'aria-label'].forEach(a => {
          const v = el.getAttribute(a);
          if (!v) return;
          const hit = EN[v.trim()];
          if (hit) el.setAttribute(a, this.lang() === 'en-US' ? hit : v.trim());
        });
      });

      this._busy = false;
    },

    /** 动态内容渲染后调用，合并到下一帧 */
    refresh() {
      if (this._raf) return;
      this._raf = requestAnimationFrame(() => {
        this._raf = null;
        this.apply(document.body);
      });
    },

    startObserver() {
      if (this._obs || !global.MutationObserver) return;
      this._obs = new MutationObserver(muts => {
        if (this._busy) return;
        if (muts.some(m => m.type === 'childList' || m.type === 'characterData')) this.refresh();
      });
      this._obs.observe(document.body, { childList: true, subtree: true, characterData: true });
    }
  };

  global.I18N = I18N;
  global.t = zh => I18N.t(zh);
})(window);
