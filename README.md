# Tabbit

Split a bill by what each person ordered, including service charge and tax (Indonesia). The UI is in Indonesian.

- Shared items are split between the people who had them
- Discount, service charge, then tax; rounding never loses a rupiah
- In-app camera with a frame for the receipt, or pick a photo from the gallery
- Straightens the photo and evens out the light (`foto.js`), then reads it on the device with Tesseract.js (the photo is not uploaded)
- Bill history with who has paid, and a reminder message per person
- Share the receipt as an image or text, with your transfer details
- Optional Google sign-in to sync bills between devices
- Backup and restore as a file; installable on the web and works offline

Tax presets: restaurant tax (PBJT) 10%, VAT 11% effective, VAT 12% for luxury goods. Regional rates can differ.

## Account and sync (optional)
Without signing in, everything stays on the device. Signing in with Google syncs the data between devices through Supabase.
- `gabung.js` merges changes from two devices (three-way merge), `akun.js` handles login (PKCE) and sync. Both files are the same in Nibble and Tabbit.
- Schema and security rules live in the Nibble repo, `supabase/sinkron.sql`.
- The key in `akun.js` is a publishable key. Row Level Security limits each account to its own rows.

## Android app
`KEYSTORE=/path/key.keystore KEYSTORE_PASS=... android/build.sh` builds an APK that works fully offline.

Open `index.html` to run. Test the calculation with `node --test`.

Built with AI assistance (Claude).
