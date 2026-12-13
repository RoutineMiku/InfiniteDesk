#!/usr/bin/env bash
# 下载 Electron 运行时（只需执行一次）
set -euo pipefail
cd "$(dirname "$0")/.."

VER="${ELECTRON_VER:-33.4.11}"
MIRROR="${ELECTRON_MIRROR:-https://npmmirror.com/mirrors/electron}"
# zip 必须保留规范名：electron-builder 的 electronDist 指向本目录时，
# 会找 electron-v<版本>-win32-x64.zip 并直接解压它（不走逐文件拷贝，
# 否则 Electron 的 asar 透明 fs 会把 default_app.asar 当目录遍历而炸掉）
ZIP="vendor/electron-v${VER}-win32-x64.zip"

mkdir -p vendor
if [ -f "vendor/electron/electron.exe" ] && [ -f "$ZIP" ]; then
  echo "Electron 运行时已存在，跳过下载"
  exit 0
fi

if [ ! -f "$ZIP" ]; then
  echo "下载 Electron $VER ..."
  curl -L --retry 2 --progress-bar -o "$ZIP" "$MIRROR/$VER/electron-v${VER}-win32-x64.zip"
fi

echo "解压 ..."
python - "$ZIP" <<'PY'
import sys, zipfile, pathlib, shutil
zip_path = sys.argv[1]
out = pathlib.Path('vendor/electron')
tmp = pathlib.Path('vendor/_electron_tmp')
if tmp.exists():
    shutil.rmtree(tmp)
tmp.mkdir(parents=True, exist_ok=True)
with zipfile.ZipFile(zip_path) as z:
    z.extractall(tmp)
# 官方 zip 里带一层 electron-v<版本>-win32-x64/ 目录，剥掉
inner = tmp / pathlib.Path(zip_path).stem
src = inner if inner.is_dir() else tmp
if out.exists():
    shutil.rmtree(out)
shutil.move(str(src), str(out))
shutil.rmtree(tmp, ignore_errors=True)
print('解压完成 ->', out)
PY

echo "完成：vendor/electron/electron.exe（zip 已保留：$ZIP）"
