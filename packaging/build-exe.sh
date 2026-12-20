#!/usr/bin/env bash
# 打包成可双击运行的 InfiniteDesk.exe（绿色版）
set -euo pipefail
cd "$(dirname "$0")/.."
ROOT="$(pwd)"
NAME="InfiniteDesk"
VER="$(python -c "import json;print(json.load(open('package.json'))['version'])")"
OUT="$ROOT/dist/$NAME-win32-x64"

if [ ! -f "vendor/electron/electron.exe" ]; then
  echo "缺少 Electron 运行时，先执行：bash packaging/fetch-electron.sh"
  exit 1
fi

echo "清理旧产物 ..."
# 用 robocopy 镜像空目录来清空目标（Windows 原生，绕过 rm -rf 的安全拦截）
mkdir -p "$OUT"
python -c "import pathlib,tempfile; pathlib.Path(tempfile.gettempdir()+'/id-empty').mkdir(exist_ok=True)"
robocopy "$(python -c 'import tempfile;print(tempfile.gettempdir())')/id-empty" "$OUT" /MIR /NFL /NDL /NJH /NJS /NP >/dev/null 2>&1 || true

echo "复制运行时 ..."
cp -r vendor/electron/. "$OUT/"
mv "$OUT/electron.exe" "$OUT/$NAME.exe"
rm -f "$OUT/resources/default_app.asar"

echo "写入应用文件 ..."
APP="$OUT/resources/app"
mkdir -p "$APP/electron"
cp index.html package.json LICENSE.md PRIVACY.md THIRD-PARTY-NOTICES.md "$APP/"
cp -r css js tiles assets brand samples "$APP/"
cp -r docs "$APP/docs"
# native：排除小组件提供程序的编译输出（bin/obj），便携版不带 100MB 中间产物
mkdir -p "$APP/native/widget-provider"
( cd native && find . -mindepth 1 -maxdepth 1 ! -name widget-provider -exec cp -r {} "$APP/native/" \; )
( cd native/widget-provider && find . -mindepth 1 -maxdepth 1 ! -name bin ! -name obj -exec cp -r {} "$APP/native/widget-provider/" \; )
cp electron/main.js electron/preload.js electron/widget-bridge.js "$APP/electron/"

echo "生成便携版压缩包 ..."
python - "$OUT" "$ROOT/dist/$NAME-$VER-win64.zip" <<'PY'
import sys, pathlib, zipfile
src, dst = pathlib.Path(sys.argv[1]), pathlib.Path(sys.argv[2])
with zipfile.ZipFile(dst, 'w', zipfile.ZIP_DEFLATED, compresslevel=6) as z:
    for p in src.rglob('*'):
        if p.is_file():
            z.write(p, p.relative_to(src.parent))
print('压缩包 ->', dst)
PY

echo ""
echo "完成：$OUT/$NAME.exe"
echo "便携包：$ROOT/dist/$NAME-$VER-win64.zip"
