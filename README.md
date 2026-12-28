# Tabbit

Split a bill by what each person ordered, including service charge and tax (Indonesia). The UI is in Indonesian.

- Shared items are split between the people who had them
- Discount, service charge, then tax; rounding never loses a rupiah
- Reads receipt photos in the browser with Tesseract.js (the photo is not uploaded)
- Bill history with who has paid, and a reminder message per person
- Share the receipt as an image or text, with your transfer details
- Backup and restore as a file; installable on the web and works offline

Tax presets: restaurant tax (PBJT) 10%, VAT 11% effective, VAT 12% for luxury goods. Regional rates can differ.

## Android app
`KEYSTORE=/path/key.keystore KEYSTORE_PASS=... android/build.sh` builds an APK that works fully offline.

Open `index.html` to run. Test the calculation with `node --test`.

Built with AI assistance (Claude).
