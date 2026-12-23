#!/bin/zsh
# Builds dist/Draft Deputy.app (and a .zip of it to share) from the code in this folder.
#
#   ./build_app.sh
#
# Needs Xcode or its command line tools, and a self-contained Python 3 to copy
# into the app (Miniconda's works; python.org's and Apple's don't, because they
# rely on files elsewhere on the Mac). To pick a specific one:
#
#   APP_PYTHON=/path/to/python3 ./build_app.sh
#
# The app runs on the same kind of Mac (Apple Silicon or Intel) as that Python.
set -euo pipefail
cd "$(dirname "$0")"

NAME="Draft Deputy"
VERSION="$(<VERSION)"
WORK="$(mktemp -d)"
trap 'rm -rf "$WORK"' EXIT
APP="$WORK/$NAME.app"
RES="$APP/Contents/Resources"
mkdir -p "$APP/Contents/MacOS" "$RES/app" "$RES/python/bin"

# ── Python ──────────────────────────────────────────────────────────────
PY="${APP_PYTHON:-$(command -v python3)}"
read -r PY_BIN PY_PREFIX PY_VER ARCH <<< "$("$PY" -c '
import os, platform, sys
print(os.path.realpath(sys.executable), sys.base_prefix, "%d.%d" % sys.version_info[:2], platform.machine())')"
if otool -L "$PY_BIN" | tail -n +2 | grep -qv '/usr/lib/'; then
  echo "error: $PY_BIN isn't self-contained. Set APP_PYTHON to one that is (see the top of this script)."
  exit 1
fi
echo "Bundling Python $PY_VER ($ARCH) from $PY_PREFIX"
cp "$PY_BIN" "$RES/python/bin/python3"
LIB="$RES/python/lib/python$PY_VER"
mkdir -p "$LIB"
# Standard library only, minus big parts the server never uses and files that
# record this Mac's folder names.
rsync -a --exclude='__pycache__' --exclude='/site-packages' --exclude='/test' --exclude='/idlelib' \
  --exclude='/tkinter' --exclude='/turtledemo' --exclude='/ensurepip' --exclude='/lib2to3' \
  --exclude='/pydoc_data' --exclude='/_pyrepl' --exclude='/config-*' --exclude='/_sysconfigdata*' \
  --exclude='/sitecustomize.py' --exclude='*.a' "$PY_PREFIX/lib/python$PY_VER/" "$LIB/"
# Compiled modules: keep those that only need macOS itself, or zlib.
for so in "$LIB"/lib-dynload/*.so; do
  extra="$(otool -L "$so" | tail -n +2 | awk '{print $1}' | grep -vE '^(/usr/lib/|/System/)' || true)"
  if [[ -z "$extra" ]]; then continue
  elif [[ "$extra" == "@rpath/libz.1.dylib" ]]; then cp -L "$PY_PREFIX/lib/libz.1.dylib" "$RES/python/lib/"
  else rm "$so"; fi
done
# The Python program itself remembers where it was installed (including your user
# name). The app never uses that, so blank it out at the same length.
"$PY" - "$RES/python/bin/python3" "$PY_PREFIX" <<'PY'
import sys
path, prefix = sys.argv[1], sys.argv[2].encode()
data = open(path, "rb").read()
open(path, "wb").write(data.replace(prefix, b"/" + b"_" * (len(prefix) - 1)))
PY

# ── Our code ────────────────────────────────────────────────────────────
# Only files git knows about, so nothing personal lying around in this folder can get in.
git ls-files -z server.py lib frontend | rsync -a --from0 --files-from=- ./ "$RES/app/"

# Precompile, so launching is quick without ever writing inside the app.
"$PY" -m compileall -q -j 0 --invalidation-mode unchecked-hash -s "$RES" "$LIB" "$RES/app"

# ── The window, icon and Info.plist ─────────────────────────────────────
swiftc -O -swift-version 5 -target "$ARCH-apple-macos12.0" -file-prefix-map "$PWD=." \
  mac/main.swift -o "$APP/Contents/MacOS/$NAME"
strip -S "$APP/Contents/MacOS/$NAME"
swift mac/make_icon.swift "$WORK/AppIcon.iconset"
iconutil -c icns "$WORK/AppIcon.iconset" -o "$RES/AppIcon.icns"
cat > "$APP/Contents/Info.plist" <<PLIST
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
  <key>CFBundleName</key><string>$NAME</string>
  <key>CFBundleDisplayName</key><string>$NAME</string>
  <key>CFBundleIdentifier</key><string>local.draftdeputy.app</string>
  <key>CFBundleShortVersionString</key><string>$VERSION</string>
  <key>CFBundleVersion</key><string>$VERSION</string>
  <key>CFBundlePackageType</key><string>APPL</string>
  <key>CFBundleExecutable</key><string>$NAME</string>
  <key>CFBundleIconFile</key><string>AppIcon</string>
  <key>LSMinimumSystemVersion</key><string>12.0</string>
  <key>LSApplicationCategoryType</key><string>public.app-category.sports</string>
  <key>NSHighResolutionCapable</key><true/>
  <key>NSAppTransportSecurity</key><dict><key>NSAllowsLocalNetworking</key><true/></dict>
</dict></plist>
PLIST

# ── Sign (for this Mac; not an Apple Developer signature) and check ─────
xattr -cr "$APP"
find "$RES/python" -type f \( -name '*.so' -o -name '*.dylib' -o -path '*/bin/python3' \) \
  -exec codesign --force --sign - {} + 2>/dev/null
codesign --force --sign - "$APP" 2>/dev/null
codesign --verify --deep --strict "$APP"
if grep -rlaF "$HOME" "$APP"; then
  echo "error: the files above contain your home folder path; not packaging them."
  exit 1
fi

mkdir -p dist
rm -rf "dist/$NAME.app"
ditto "$APP" "dist/$NAME.app"
[[ "$ARCH" == arm64 ]] && KIND=AppleSilicon || KIND=Intel
ZIP="dist/Draft-Deputy-$VERSION-$KIND.zip"
rm -f "$ZIP"
ditto -c -k --norsrc --noextattr --keepParent "$APP" "$ZIP"  # no ._ clutter files
echo "Built dist/$NAME.app ($(du -sh "$APP" | cut -f1 | tr -d ' ')) and $ZIP ($(du -h "$ZIP" | cut -f1 | tr -d ' '))"
