#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")/.."
app="src-tauri/target/release/bundle/macos/PageWing PDF Lite.app"
out="${1:-src-tauri/target/release/bundle/lite}"
if [[ "${2:-}" != "--package-only" ]]; then
  ../node_modules/.bin/tauri build --bundles app --config src-tauri/tauri.lite.conf.json
fi
codesign --verify --deep --strict "$app"
plist="$app/Contents/Info.plist"
[[ "$(plutil -extract CFBundleIdentifier raw "$plist")" == stirling.pdf.lite ]]
resources="$app/Contents/Resources"
[[ -x "$resources/runtime/jre/bin/java" && -x "$resources/runtime/tools/bin/tesseract" ]]
[[ -x "$resources/runtime/tools/LibreOffice.app/Contents/MacOS/soffice" ]]
(cd ../.. && LIGHTPAGE_TEST_PAGE_TOOLS=1 bash scripts/smoke-bundled-backend-macos.sh "frontend/editor/$resources")
version=$(plutil -extract CFBundleShortVersionString raw "$plist")
arch=$(lipo -archs "$app/Contents/MacOS/PageWing-PDF")
name="PageWing-PDF-Lite-$version-macOS-$arch"
mkdir -p "$out"
stage=$(mktemp -d)
trap 'rm -rf "$stage"' EXIT
ditto "$app" "$stage/PageWing PDF Lite.app"
ln -s /Applications "$stage/Applications"
ditto -c -k --sequesterRsrc --keepParent "$app" "$out/$name.zip"
hdiutil create -quiet -format UDZO -fs HFS+ -volname "PageWing PDF Lite" -srcfolder "$stage" "$out/$name.dmg"
cd "$out"
hdiutil verify "$name.dmg"
shasum -a 256 "$name.zip" "$name.dmg" > "$name.sha256"
shasum -a 256 -c "$name.sha256"
stat -f '%z %N' "$name.zip" "$name.dmg"
