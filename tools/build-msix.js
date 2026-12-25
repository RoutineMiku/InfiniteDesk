#!/usr/bin/env node
/*
 * build-msix.js — 把 electron-builder 的 win-unpacked 打成可上传 Microsoft Store 的 MSIX。
 *
 * 用法：
 *   node tools/build-msix.js
 *   MakeAppx / SignTool 默认在 .workbuddy/sdkbt/bin/10.0.26100.0/x64 下查找；
 *   也可以用环境变量 MAKEAPPX 指定 makeappx.exe 的绝对路径。
 *
 * 前置：
 *   1. 已跑过 `electron-builder --win --x64`，dist/installer/win-unpacked 存在且是当前版本；
 *   2. 已跑过 `tools/build-widget-provider.ps1`，native/widget-provider/bin/.../publish 存在；
 *   3. packaging/msix/identity.json 已填入 Partner Center 的 Identity Name / Publisher。
 */
const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');

const ROOT = path.resolve(__dirname, '..');
const UNPACKED = process.env.ID_UNPACKED || path.join(ROOT, 'dist', 'installer', 'win-unpacked');
const MSIX_DIR = path.join(ROOT, 'packaging', 'msix');
const OUT_DIR = path.join(ROOT, 'dist', 'msix');
/* 小组件提供程序（编译产物）：固定 TFM 目录，找不到时再扫 bin/Release */
const PROVIDER_PUBLISH = path.join(ROOT, 'native', 'widget-provider', 'bin', 'Release',
  'net8.0-windows10.0.19041.0', 'win-x64', 'publish');
const WIDGET_GUID = '6B3F8A21-9C4D-4E7A-B5F2-1D8E3C7A4B90';
/* 每次构建用全新的临时目录：既避免复用旧文件，也绕开部分环境对“覆盖/删除大目录”的拦截 */
const STAGE = path.join(ROOT, '.workbuddy', 'msix', 'stage-' + Date.now());

function fail(msg) {
  console.error('[build-msix] 错误：' + msg);
  process.exit(1);
}

function esc(s) {
  return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

function findMakeAppx() {
  if (process.env.MAKEAPPX && fs.existsSync(process.env.MAKEAPPX)) return process.env.MAKEAPPX;
  const base = path.join(ROOT, '.workbuddy', 'sdkbt', 'bin');
  if (fs.existsSync(base)) {
    for (const v of fs.readdirSync(base)) {
      const p = path.join(base, v, 'x64', 'makeappx.exe');
      if (fs.existsSync(p)) return p;
    }
  }
  for (const p of [
    'C:\\Program Files (x86)\\Windows Kits\\10\\bin\\x64\\makeappx.exe',
    'C:\\Program Files (x86)\\Windows Kits\\10\\bin\\10.0.26100.0\\x64\\makeappx.exe'
  ]) {
    if (fs.existsSync(p)) return p;
  }
  fail('找不到 makeappx.exe。请把 Windows SDK BuildTools 解压到 .workbuddy/sdkbt，或设置环境变量 MAKEAPPX。');
}

function findProviderPublish() {
  const candidates = [PROVIDER_PUBLISH];
  const relRoot = path.join(ROOT, 'native', 'widget-provider', 'bin', 'Release');
  if (fs.existsSync(relRoot)) {
    for (const tfm of fs.readdirSync(relRoot)) {
      candidates.push(path.join(relRoot, tfm, 'win-x64', 'publish'));
    }
  }
  for (const p of candidates) {
    if (fs.existsSync(path.join(p, 'WidgetProvider.exe'))) return p;
  }
  fail('找不到编译好的小组件提供程序（native/widget-provider/bin/Release/.../win-x64/publish/WidgetProvider.exe）。\n' +
       '请先运行：powershell -NoProfile -ExecutionPolicy Bypass -File tools/build-widget-provider.ps1');
}

function normalizeVersion(pkgVersion, explicit) {
  let v = String(explicit || '').trim();
  if (!v) v = String(pkgVersion || '').replace(/^v/, '') + '.0';
  if (/^\d+\.\d+\.\d+$/.test(v)) v += '.0';
  if (!/^\d+\.\d+\.\d+\.0$/.test(v)) fail('版本号必须是 a.b.c.0 四段数字：' + v);
  return v;
}

function main() {
  const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
  const id = JSON.parse(fs.readFileSync(path.join(MSIX_DIR, 'identity.json'), 'utf8'));

  if (!fs.existsSync(path.join(UNPACKED, 'infinitedesk.exe'))) fail('缺少 dist/installer/win-unpacked/infinitedesk.exe，请先运行 electron-builder --win --x64');
  if (!fs.existsSync(path.join(UNPACKED, 'resources', 'app.asar'))) fail('win-unpacked 里缺少 resources/app.asar');
  if (!fs.existsSync(path.join(UNPACKED, 'resources', 'app.asar.unpacked', 'native', 'slimtb', 'SlimTB.exe'))) fail('win-unpacked 缺少内置 SlimTB 组件');

  // 构建产物版本必须和 package.json 一致，避免把上一版打进新版本号的包
  const unpackedPkgPath = path.join(UNPACKED, 'resources', 'app-update.yml');
  if (fs.existsSync(unpackedPkgPath)) {
    const y = fs.readFileSync(unpackedPkgPath, 'utf8');
    const m = y.match(/^version:\s*(\S+)/m);
    if (m && m[1] !== pkg.version) fail(`win-unpacked 是 ${m[1]}，但 package.json 是 ${pkg.version}，请先重新打包 win-unpacked`);
  }

  const version = normalizeVersion(pkg.version, id.version);
  const tokens = {
    IDENTITY_NAME: id.identityName,
    PUBLISHER: id.publisher,
    VERSION: version,
    DISPLAY_NAME: id.displayName,
    APP_DISPLAY_NAME: id.appDisplayName || id.displayName,
    SHORT_NAME: id.shortName || id.displayName,
    PUBLISHER_DISPLAY_NAME: id.publisherDisplayName,
    DESCRIPTION: id.description,
    BACKGROUND_COLOR: id.backgroundColor || '#6A4CE8'
  };
  for (const k of ['IDENTITY_NAME', 'PUBLISHER', 'DISPLAY_NAME', 'PUBLISHER_DISPLAY_NAME', 'DESCRIPTION']) {
    if (!tokens[k] || !String(tokens[k]).trim()) fail('identity.json 缺少字段：' + k);
  }
  let manifest = fs.readFileSync(path.join(MSIX_DIR, 'AppxManifest.template.xml'), 'utf8');
  manifest = manifest.replace(/\{\{([A-Z_]+)\}\}/g, (m, k) => (k in tokens ? esc(tokens[k]) : fail('模板里有未知占位符 ' + m)));

  console.log('[build-msix] 准备 staging ...');
  fs.mkdirSync(STAGE, { recursive: true });

  console.log('[build-msix] 复制 win-unpacked -> staging ...');
  fs.cpSync(UNPACKED, STAGE, {
    recursive: true,
    force: false,
    filter: (src) => {
      const rel = path.relative(UNPACKED, src).replace(/\\/g, '/');
      // MSIX 不需要 electron-builder 的 NSIS 提权辅助程序和自动更新配置
      if (rel === 'resources/app-update.yml') return false;
      if (rel === 'elevate.exe') return false;
      // 只带了提供程序源码（供开发参考），真正的可执行文件在包根的 WidgetProvider\ 下
      return true;
    }
  });

  // 磁贴 / 商店图标资源
  const assetsSrc = path.join(MSIX_DIR, 'Assets');
  if (!fs.existsSync(path.join(assetsSrc, 'StoreLogo.png'))) fail('缺少 packaging/msix/Assets，请先运行 packaging/msix/gen-assets.ps1');
  fs.cpSync(assetsSrc, path.join(STAGE, 'Assets'), { recursive: true });

  // 小组件提供程序：编译产物放进包根 WidgetProvider\（清单里 com:ExeServer 指向它）
  const providerSrc = findProviderPublish();
  const providerDst = path.join(STAGE, 'WidgetProvider');
  console.log('[build-msix] 复制小组件提供程序 -> staging/WidgetProvider ...');
  fs.cpSync(providerSrc, providerDst, {
    recursive: true,
    filter: (src) => !/\.pdb$/i.test(src)
  });
  if (!fs.existsSync(path.join(providerDst, 'WidgetProvider.exe'))) fail('复制提供程序后缺少 WidgetProvider.exe');
  if (!fs.existsSync(path.join(providerDst, 'Assets', 'StoreLogo.png'))) fail('提供程序缺少 Assets 图标/截图（小组件选择器要用）');
  // 清单里 PublicFolder="Public"：建一个空的 Public 目录（AppExtension 公共文件夹约定）
  fs.mkdirSync(path.join(STAGE, 'Public'), { recursive: true });
  fs.writeFileSync(path.join(STAGE, 'Public', '.keep'), '', 'utf8');

  // 清单必须注册小组件提供程序（COM 服务器 + appExtension）
  if (!manifest.includes('windows.comServer') || !manifest.includes('com.microsoft.windows.widgets')) {
    fail('MSIX 清单缺少小组件提供程序注册（windows.comServer / com.microsoft.windows.widgets）');
  }
  if (!manifest.includes(WIDGET_GUID)) {
    fail('MSIX 清单缺少小组件提供程序 CLSID：' + WIDGET_GUID);
  }

  // 商店版不申请 unvirtualizedResources / RegistryWriteVirtualization（政策 10.6.3）
  const manifestNoComments = manifest.replace(/<!--[\s\S]*?-->/g, '');
  if (/unvirtualizedResources|RegistryWriteVirtualization/i.test(manifestNoComments)) {
    fail('MSIX 清单仍含受限能力或注册表虚拟化关闭声明，无法提交 Microsoft Store');
  }
  fs.writeFileSync(path.join(STAGE, 'AppxManifest.xml'), manifest, 'utf8');
  // 版本标记，便于排查打进包里的是哪一版
  fs.writeFileSync(path.join(STAGE, 'VERSION.txt'), `InfiniteDesk ${pkg.version} (MSIX ${version})\n`, 'utf8');
  // 商店版标记：主进程据此安全关闭需要写真实 HKCU 的系统级设置
  fs.writeFileSync(path.join(STAGE, 'store-edition.json'),
    JSON.stringify({ store: true, registryWrite: false, version }, null, 2) + '\n', 'utf8');

  fs.mkdirSync(OUT_DIR, { recursive: true });
  const outName = `InfiniteDesk_${version}_x64.msix`;
  const outPath = path.join(OUT_DIR, outName);
  if (fs.existsSync(outPath)) fs.rmSync(outPath, { force: true });

  const makeappx = findMakeAppx();
  console.log('[build-msix] 打包 ' + outName + ' ...');
  const r = spawnSync(makeappx, ['pack', '/d', STAGE, '/p', outPath, '/o'], { encoding: 'utf8' });
  const log = (r.stdout || '') + (r.stderr || '');
  if (r.status !== 0 || !fs.existsSync(outPath)) {
    console.error(log);
    fail('makeappx 打包失败（exit ' + r.status + '）');
  }
  if (/MakeAppx : error/i.test(log)) {
    console.error(log);
    fail('makeappx 校验失败');
  }

  const size = fs.statSync(outPath).size;
  const sha = require('crypto').createHash('sha256').update(fs.readFileSync(outPath)).digest('hex');
  fs.writeFileSync(outPath + '.sha256', `${sha}  ${outName}\n`, 'utf8');
  const info = {
    file: outName,
    sizeBytes: size,
    sha256: sha,
    version,
    appVersion: pkg.version,
    identityName: id.identityName,
    publisher: id.publisher,
    displayName: id.displayName,
    widgetProvider: {
      exe: 'WidgetProvider/WidgetProvider.exe',
      guid: WIDGET_GUID,
      from: path.relative(ROOT, providerSrc).replace(/\\/g, '/')
    },
    builtAt: new Date().toISOString()
  };
  fs.writeFileSync(path.join(OUT_DIR, 'package-info.json'), JSON.stringify(info, null, 2) + '\n', 'utf8');

  console.log('[build-msix] 完成：' + outPath);
  console.log(`[build-msix] 大小：${(size / 1048576).toFixed(1)} MB  SHA256：${sha}`);
  console.log(`[build-msix] Identity：${id.identityName}  Publisher：${id.publisher}  Version：${version}`);
  if (/^CN=RoutineMiku$/i.test(id.publisher)) {
    console.log('[build-msix] 提示：Publisher 仍是占位值 CN=RoutineMiku；上传到 Partner Center 前必须替换成「产品标识」里的 Publisher。');
  }
}

main();
