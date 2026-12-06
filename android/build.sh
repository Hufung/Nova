#!/bin/bash
# Nova Android APK — WebView shell with bundled web assets + on-device Vosk dictation.
# aapt + javac8 + d8 + zipalign + apksigner, no Gradle. Native recipe from MathKey.
set -e
ROOT=/root/nova/android
SDK=/root/drinkmap/sdk/plat/android-34/android.jar
D8=/root/drinkmap/sdk/bt/android-14/lib/d8.jar
J11=/usr/lib/jvm/java-11-openjdk-arm64/bin
KS=/root/drinkmap/drinkmap.keystore
PASS=drinkmap123
ALIAS=drink
OUT=/root/nova/deliver/Nova-v2.0.0.apk
cd "$ROOT/apk"
rm -rf build out gen assets/www && mkdir -p build/classes out/dex gen assets/www
# the app lives under web/app/ (root is a static SEO landing page); package ONLY the app
cp /root/nova/web/app/* assets/www/
# file:// needs relative asset paths, not the /app/ absolute paths used on Vercel
cp /root/nova/web/app/shell.html assets/www/index.html

# Vosk/JNA classes and native libs live outside src/: stage them in a foreign tree
FOREIGN=$(mktemp -d)
mkdir -p "$FOREIGN/classes" "$FOREIGN/lib/arm64-v8a" "$FOREIGN/lib/armeabi-v7a"
# AAR classes.jar contents are pre-extracted under MathKey work/: vosk + jna
(cd /root/mathkeyboard/work/vosk/aar/classes && find . -name '*.class') | while read f; do
  mkdir -p "$FOREIGN/classes/$(dirname "$f")"; cp "/root/mathkeyboard/work/vosk/aar/classes/$f" "$FOREIGN/classes/$f"
done
(cd /root/mathkeyboard/work/jna/aar/classes && find . -name '*.class') | while read f; do
  mkdir -p "$FOREIGN/classes/$(dirname "$f")"; cp "/root/mathkeyboard/work/jna/aar/classes/$f" "$FOREIGN/classes/$f"
done
cp lib/arm64-v8a/*.so "$FOREIGN/lib/arm64-v8a/"
cp lib/armeabi-v7a/*.so "$FOREIGN/lib/armeabi-v7a/"

echo "== 1/7 resources + assets + native libs"
# -0: model binaries and .so must be STORED (uncompressed) for Android to mmap them
aapt package -f -m -J gen -M AndroidManifest.xml -S res -A assets \
  -0 so -0 mdl -0 fst -0 int -0 conf -0 stats -0 dat \
  -I "$SDK" -F build/base.apk
# Native libs (.so) must be injected as APK lib/ entries; classes go into classes.dex only.
(cd "$FOREIGN" && zip -q -r "$ROOT/apk/build/base.apk" lib)

echo "== 2/7 javac (source/target 8 — d8 cannot read class 55+)"
"$J11/javac" -source 8 -target 8 -Xlint:-options -bootclasspath "$SDK" \
  -cp "$FOREIGN/classes" -d build/classes $(find src gen -name '*.java')

echo "== 3/7 dex (app + vosk + jna)"
# Flat class list, NOT a pipe/while subshell: array writes in a subshell are lost.
: > build/classlist.txt
find build/classes -name '*.class' >> build/classlist.txt
find "$FOREIGN/classes" -name '*.class' >> build/classlist.txt
mapfile -t CLASSES < build/classlist.txt
echo "   class inputs: ${#CLASSES[@]}"
"$J11/java" -cp "$D8" com.android.tools.r8.D8 --min-api 24 --lib "$SDK" \
  --output out/dex "${CLASSES[@]}"

echo "== 4/7 inject dex"
cp build/base.apk build/unsigned.apk
(cd out/dex && aapt add "$ROOT/apk/build/unsigned.apk" classes.dex >/dev/null)

echo "== 5/7 align (4-byte; .so pages already aligned by -0)"
zipalign -f -p 4 build/unsigned.apk build/aligned.apk

echo "== 6/7 sign"
apksigner sign --ks "$KS" --ks-key-alias "$ALIAS" --ks-pass pass:$PASS \
  --out "$OUT" build/aligned.apk
apksigner verify "$OUT" && echo SIGN-OK

echo "== 7/7 report"
aapt dump badging "$OUT" 2>/dev/null | grep -E '^package|application-label|sdkVersion' | head -4
echo "--- native libs in APK ---"
unzip -l "$OUT" | grep -E 'lib/.*\.so'
echo -n "--- model entries in APK: "
unzip -l "$OUT" | grep -c 'assets/model/'
unzip -l "$OUT" | grep -E 'assets/www/(index.html|core.js|radix-app.js|radix-theme.css)'
ls -lh "$OUT"
echo APK-BUILD-OK
