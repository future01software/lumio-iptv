#!/bin/bash
# Builds the Samsung TV package: release/tizen/LumioIPTV.wgt
# Needs the Tizen CLI and a security profile (TIZEN_PROFILE, default "LumioSamsung").
set -euo pipefail
cd "$(dirname "$0")/.."
OUT=../release/tizen; APP="$OUT/app"
TIZEN="${TIZEN_CLI:-$HOME/tizen-studio/tools/ide/bin/tizen}"
VERSION=$(node -p "require('./package.json').version")

# Own Metro cache: the EXPO_PUBLIC_TIZEN flag must not leak into the desktop build.
rm -rf "$APP"; mkdir -p "$APP"
export_app() { EXPO_PUBLIC_TIZEN=1 CI=1 METRO_CACHE_ROOT="$PWD/.metro-cache/tizen" npx expo export -p web --output-dir "$APP" ${NO_MINIFY:+--no-minify} "$@"; }
has_version() { grep -qF "\\\"version\\\":\\\"$VERSION\\\"" "$APP"/_expo/static/js/web/*.js || grep -qF "\"version\":\"$VERSION\"" "$APP"/_expo/static/js/web/*.js; }
export_app
# Metro keeps the app config, and the version in it, in its cache.
has_version || { rm -rf "$APP"; mkdir -p "$APP"; export_app --clear; }
has_version || { echo "The bundle does not contain version $VERSION"; exit 1; }

cp tizen/boot.js "$APP/boot.js"
cp tizen/phone-service.js tizen/phone-page.js "$APP/"
cp electron/icon.png "$APP/icon.png"
sed "s/__VERSION__/$VERSION/" tizen/config.xml > "$APP/config.xml"
node - "$APP/index.html" <<'JS'
const fs = require("fs"), f = process.argv[2];
let h = fs.readFileSync(f, "utf8");
// 1600 px wide canvas, like the Android TV build; boot.js must run before the bundle.
h = h.replace(/<meta name="viewport"[^>]*>/, '<meta name="viewport" content="width=1600">');
h = h.replace("</title>", '</title>\n    <script src="/boot.js"></script>');
const intro = fs.readFileSync("tizen/intro.html", "utf8");
h = h.replace("<body>", () => "<body>\n" + intro);
if (!h.includes('id="lumio-intro"') || !h.includes("/boot.js") || !h.includes("width=1600")) throw new Error("index.html layout changed");
fs.writeFileSync(f, h);
JS
# react-native-web cuts long text with "overflow: clip", which these TVs (Chromium 85) don't
# know: the hidden lines were drawn over whatever came below.
perl -pi -e 's/overflow:(["\x27`])clip\1/overflow:$1hidden$1/g' "$APP"/_expo/static/js/web/*.js
if grep -qE "overflow:.clip" "$APP"/_expo/static/js/web/*.js; then echo "overflow: clip is still in the bundle"; exit 1; fi
if ! grep -q "WebkitLineClamp" "$APP"/_expo/static/js/web/*.js; then echo "react-native-web text styles changed: check line clamping"; exit 1; fi
[ "${SKIP_PACKAGE:-}" = 1 ] && exit 0
rm -f "$OUT/LumioIPTV.wgt" "$OUT/Lumio IPTV.wgt"
"$TIZEN" package -t wgt -s "${TIZEN_PROFILE:-LumioSamsung}" -o "$(cd "$OUT" && pwd)" -- "$(cd "$APP" && pwd)" | grep -iE "warning|error|location" || true
mv "$OUT/Lumio IPTV.wgt" "$OUT/LumioIPTV.wgt"
unzip -l "$OUT/LumioIPTV.wgt" | grep signature1.xml >/dev/null || { echo "Package is not signed"; exit 1; }
ls -lh "$OUT/LumioIPTV.wgt"
