#!/bin/bash
# Nova Android APK — WebView shell with bundled web assets. aapt + javac8 + d8 + zipalign + apksigner.
set -e
ROOT=/root/nova/android
SDK=/root/drinkmap/sdk/plat/android-34/android.jar
D8=/root/drinkmap/sdk/bt/android-14/lib/d8.jar
J11=/usr/lib/jvm/java-11-openjdk-arm64/bin
KS=/root/drinkmap/drinkmap.keystore
PASS=drinkmap123
ALIAS=drink
OUT=/root/nova/deliver/Nova-v1.3.0.apk
cd "$ROOT/apk"
rm -rf build out gen assets && mkdir -p build/classes out/dex gen assets/www
# the app lives under web/app/ (root is a static SEO landing page); package ONLY the app
cp /root/nova/web/app/* assets/www/
# file:// needs relative asset paths, not the /app/ absolute paths used on Vercel
cp /root/nova/web/app/shell.html assets/www/index.html

echo "== 1/6 resources + assets"
aapt package -f -m -J gen -M AndroidManifest.xml -S res -A assets -I "$SDK" -F build/base.apk

echo "== 2/6 javac"
"$J11/javac" -source 8 -target 8 -Xlint:-options -bootclasspath "$SDK" \
  -d build/classes $(find src -name '*.java')

echo "== 3/6 dex"
mapfile -t CLASSES < <(cd build/classes && find . -name '*.class' | sed 's|^\./|build/classes/|')
"$J11/java" -cp "$D8" com.android.tools.r8.D8 --min-api 24 --lib "$SDK" --output out/dex "${CLASSES[@]}"

echo "== 4/6 inject dex"
cp build/base.apk build/unsigned.apk
(cd out/dex && aapt add "$ROOT/apk/build/unsigned.apk" classes.dex >/dev/null)

echo "== 5/6 align + sign"
zipalign -f 4 build/unsigned.apk build/aligned.apk
apksigner sign --ks "$KS" --ks-key-alias "$ALIAS" --ks-pass pass:$PASS \
  --out "$OUT" build/aligned.apk
apksigner verify "$OUT" && echo SIGN-OK

echo "== 6/6 report"
aapt dump badging "$OUT" 2>/dev/null | grep -E '^package|application-label|sdkVersion' | head -4
unzip -l "$OUT" | grep -E 'assets/www/(index.html|core.js|app.js|style.css)'
ls -lh "$OUT"
echo APK-BUILD-OK
