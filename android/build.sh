#!/bin/bash
# Needs: npm, javac, aapt, dalvik-exchange, zipalign, apksigner, android.jar, Python with Pillow
set -e
cd "$(dirname "$0")"
: "${KEYSTORE:?path to your keystore}" "${KEYSTORE_PASS:?keystore password}"
export KEYSTORE_PASS
J=${ANDROID_JAR:-/usr/lib/android-sdk/platforms/android-23/android.jar}
rm -rf out && mkdir -p out/cls out/assets/ocr out/assets/fonts out/res/mipmap-xxxhdpi out/npm
(cd out/npm && npm i --silent tesseract.js@5.1.1 tesseract.js-core@5 @tesseract.js-data/ind@1 @fontsource/bricolage-grotesque@5 @fontsource/dm-sans@5 @fontsource/space-mono@5 >/dev/null)
N=out/npm/node_modules
cp $N/tesseract.js/dist/{tesseract.min.js,worker.min.js} out/assets/ocr/
cp $N/tesseract.js-core/tesseract-core{,-simd}-lstm.wasm.js out/assets/ocr/
cp $N/@tesseract.js-data/ind/4.0.0_best_int/ind.traineddata.gz out/assets/ocr/ind.traineddata.gz.bin
for f in bricolage-grotesque-latin-{600,800} dm-sans-latin-{400,600} space-mono-latin-{400,700}; do
  cp $N/@fontsource/${f%-latin-*}/files/$f-normal.woff2 out/assets/fonts/
done
cp ../split.js out/assets/
python3 - <<'P'
import re
css = ''.join("@font-face{font-family:'%s';font-weight:%d;src:url(fonts/%s-latin-%d-normal.woff2)}" % (fam, w, d, w)
    for fam, d, ws in [('Bricolage Grotesque', 'bricolage-grotesque', (600, 800)), ('DM Sans', 'dm-sans', (400, 600)), ('Space Mono', 'space-mono', (400, 700))] for w in ws)
html = open('../index.html', encoding='utf-8').read()
html, n = re.subn(r'<link rel="stylesheet" href="https://fonts[^>]*>', lambda m: '<style>' + css + '</style>', html)
assert n == 1
open('out/assets/index.html', 'w', encoding='utf-8').write(html)
from PIL import Image, ImageDraw
im = Image.new('RGBA', (768, 768), (0, 0, 0, 0)); d = ImageDraw.Draw(im)
d.rounded_rectangle((0, 0, 767, 767), 170, fill='#0d7a4e')
d.polygon([(210,130),(558,130),(558,630),(500,590),(442,630),(384,590),(326,630),(268,590),(210,630)], fill='white')
for y in (240, 320, 400): d.rounded_rectangle((270, y, 498, y + 32), 16, fill='#0d7a4e')
d.rounded_rectangle((270, 480, 384, 524), 20, fill='#46d696')
im.resize((192, 192), Image.LANCZOS).save('out/res/mipmap-xxxhdpi/ic_launcher.png')
P
javac --release 8 -cp "$J" -d out/cls MainActivity.java
dalvik-exchange --dex --output=out/classes.dex out/cls
aapt package -f -M AndroidManifest.xml -S out/res -A out/assets -I "$J" -F out/u.apk
(cd out && aapt add u.apk classes.dex >/dev/null)
zipalign -f 4 out/u.apk out/a.apk
apksigner sign --ks "$KEYSTORE" --ks-pass env:KEYSTORE_PASS --key-pass env:KEYSTORE_PASS --out out/Patungan.apk out/a.apk
