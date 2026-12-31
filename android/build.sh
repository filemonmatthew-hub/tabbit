#!/bin/bash
# Needs: npm, javac, aapt, dalvik-exchange, zipalign, apksigner, android.jar, Python with Pillow
set -e
cd "$(dirname "$0")"
: "${KEYSTORE:?path to your keystore}" "${KEYSTORE_PASS:?keystore password}"
export KEYSTORE_PASS
J=${ANDROID_JAR:-/usr/lib/android-sdk/platforms/android-23/android.jar}
rm -rf out && mkdir -p out/cls out/assets/ocr out/assets/fonts out/res/mipmap-xxxhdpi out/npm
(cd out/npm && npm i --silent @fontsource/bricolage-grotesque@5 @fontsource/dm-sans@5 @fontsource/space-mono@5 >/dev/null)
N=out/npm/node_modules
cp ../ocr/{det.onnx,rec.onnx,huruf.json,LISENSI.txt,ort.wasm.min.js,ort-wasm-simd.wasm,ort-wasm.wasm} out/assets/ocr/
for f in bricolage-grotesque-latin-{600,800} dm-sans-latin-{400,600} space-mono-latin-{400,700}; do
  cp $N/@fontsource/${f%-latin-*}/files/$f-normal.woff2 out/assets/fonts/
done
cp ../split.js ../gabung.js ../store.js ../akun.js ../baca.js ../baca-kerja.js ../wizard.js ../scan.js ../app.js ../icon.svg out/assets/
python3 - <<'P'
import re
css = ''.join("@font-face{font-family:'%s';font-weight:%d;src:url(fonts/%s-latin-%d-normal.woff2)}" % (fam, w, d, w)
    for fam, d, ws in [('Bricolage Grotesque', 'bricolage-grotesque', (600, 800)), ('DM Sans', 'dm-sans', (400, 600)), ('Space Mono', 'space-mono', (400, 700))] for w in ws)
html = open('../index.html', encoding='utf-8').read()
html, n = re.subn(r'<link rel="stylesheet" href="https://fonts[^>]*>', lambda m: '<style>' + css + '</style>', html)
assert n == 1
open('out/assets/index.html', 'w', encoding='utf-8').write(html)
from PIL import Image
Image.open('../icon.png').resize((192, 192), Image.LANCZOS).save('out/res/mipmap-xxxhdpi/ic_launcher.png')
P
javac --release 8 -cp "$J" -d out/cls MainActivity.java ShareProvider.java
dalvik-exchange --dex --output=out/classes.dex out/cls
aapt package -f -M AndroidManifest.xml -S out/res -A out/assets -I "$J" -F out/u.apk
(cd out && aapt add u.apk classes.dex >/dev/null)
zipalign -f 4 out/u.apk out/a.apk
apksigner sign --ks "$KEYSTORE" --ks-pass env:KEYSTORE_PASS --key-pass env:KEYSTORE_PASS --out out/Tabbit.apk out/a.apk
