# Before & After Post Maker

A free, simple web app for any service business that posts job photos: cleaning, detailing, landscaping, remodeling, pressure washing and more.

Drop in a before photo and an after photo, and get a polished card ready to post: side by side or top and bottom, in square (1080×1080), portrait (1080×1350) or wide (1600×1000). Add your business name, a short tagline, BEFORE / AFTER labels and pick a color theme. Download it as a PNG, or share it straight from your phone.

If you want, AI can look at the two photos and write three short captions: one for Google Business, one for Facebook and one for Instagram (with a few hashtags). Captions are optional; the app works fully without them.

## Install on your phone

It works like an app once added to your home screen, and opens even without internet (captions still need internet).

- **iPhone (Safari):** open the site, tap the Share button, then **Add to Home Screen**.
- **Android (Chrome):** open the site, tap the ⋮ menu, then **Install app** or **Add to Home screen**.

## What's new

- **Install to home screen** with its own icon, and it opens offline (a small service worker keeps a copy of the app files; AI caption requests always go straight to Google and are never stored).
- **One-tap Share** on phones: opens the share sheet with the picture attached and copies your caption so you can paste it. Where sharing pictures isn't supported, the button saves the picture and copies the caption instead.
- **Your recent posts:** the last 12 posts you saved, shared or wrote captions for are kept on this device (a small preview and the words, never the full photos). Tap **Use these words again** to bring back the business name, colors and captions. **Clear all** removes them.
- **Nicer link previews** when the site link is pasted into Facebook, iMessage, LinkedIn or X.
- **Phone-friendly layout:** bigger tap targets, room for the notch when installed, and a dark look when your phone is in dark mode.
- **Clear photo errors:** if a browser can't open an iPhone HEIC photo, the app says so and asks for a JPG or a screenshot instead of failing quietly.
- **Tell a friend** button to share the app link, and a small "Made with BY5" link in the footer. The optional credit line on the picture now ends with "by5.app" (turn it off in Colors).

## How to use

1. **Add your photos.** Pick or take a before photo and an after photo. Drag each one in the preview to line it up, and use Zoom or "Fit whole photo" if needed.
2. **Make it yours.** Choose the layout and size, type your business name and tagline, and pick colors.
3. **Save and post.** Press **Download picture** (or **Share** on a phone). Optionally press **Write captions** and copy the one you need.

## Privacy

- Your photos stay in your browser. Nothing is uploaded to any server run by this app (there isn't one).
- Photos are only sent to Google if you press **Write captions**, using **your own** Google AI key. They are shrunk to about 1024 pixels first.
- Your key is saved only in your browser's local storage. Use **Remove my key** in Settings to delete it.
- On Google's free tier, Google may use what you send to improve its products, so don't send anything you're not okay with.
- Your layout choices, business name and tagline are remembered in your browser's local storage so you don't have to retype them.
- Recent posts (a small preview picture and the words) are kept only in this browser's local storage. Use **Clear all** under Your recent posts to delete them.
- There are no analytics, trackers or ads.

- **BY5 links:** after you download or share a picture or write captions, a small note (you can hide it) and a footer line link to BY5's free sign-up. Links carry UTM tags that say only which tool and spot the click came from (built in `js/by5-link.js`).

## Captions (optional)

1. Get a free key at <https://aistudio.google.com/apikey>.
2. Open **Settings** in the Captions section, paste the key and press **Save**.
3. The default model is `gemini-3.1-flash-lite`. You can type a different model id in Settings.

## Google Play

This app can also ship on Google Play as a Trusted Web Activity (TWA): a small Android app that opens the live site
(<https://wheelereli94-blip.github.io/before-after-post/>) full screen in Chrome, with no browser bar.

- `android/twa-manifest.json`: the [Bubblewrap](https://github.com/GoogleChromeLabs/bubblewrap) config. Package name
  `app.by5.beforeafterpost`, launcher name "Before/After", version 1.0.0 (code 1).
- `android/.gitignore`: keeps signing keys and build outputs out of git.
- `play/listing.md`: store listing draft (name, descriptions, content rating, Data safety and App access answers, screenshot list).
- `play/icon-512.png` and `play/feature-graphic.png`: store graphics. Redraw with `python3 tools/make-play-images.py`.
- `privacy.html`: the privacy policy (linked in the footer; use its live address in Play Console).

The build happens **after the site is public**, because Bubblewrap downloads the icons from the live site and the
Android app checks `https://wheelereli94-blip.github.io/.well-known/assetlinks.json` (in the
`wheelereli94-blip.github.io` repo) to open without a browser bar. Then, on a computer with Node:

1. `npm i -g @bubblewrap/cli`
2. In `android/`, create your own signing key (keep the file and its passwords safe; they are never committed):
   `keytool -genkeypair -v -keystore android.keystore -alias android -keyalg RSA -keysize 2048 -validity 10000`
3. In `android/`: `bubblewrap update --skipVersionUpgrade` (creates the Android project from `twa-manifest.json`),
   then `bubblewrap build`. Upload `app-release-bundle.aab` in Play Console.
4. In Play Console, open App integrity, copy the app signing key's SHA-256 fingerprint and paste it into
   `.well-known/assetlinks.json` in the user-site repo for `app.by5.beforeafterpost`.

Bubblewrap's Android template targets API level 36, which Google Play requires for new apps (`twa-manifest.json` has no
target SDK setting; `minSdkVersion` is Bubblewrap's default, 24). For each new release, raise `appVersionCode` and
`appVersionName` (for example with `bubblewrap update`).

## Run it locally

It is a plain static site: `index.html`, one CSS file and a few ES modules in `js/`. No build step and no packages.

Browsers block ES modules on `file://`, so serve the folder with any static server, for example:

```sh
python3 -m http.server 8000
# then open http://localhost:8000
```

Run the tests (Node 20 or newer, nothing to install):

```sh
node --test
```

## Files

- `index.html` – the page
- `styles.css` – the look
- `manifest.webmanifest`, `icons/` – home screen name and icons
- `sw.js` – offline copy of the app files (bump `VERSION` when you change the file list)
- `og-image.png` – the link-preview picture
- `tools/make-images.py` – re-creates the icons and link-preview picture (needs Python with Pillow; not used by the site)
- `js/app.js` – connects the page controls to the card
- `js/render.js` – draws the card on a canvas
- `js/gemini.js` – the optional caption request to Google
- `js/logic.js` – pure logic (layout math, photo placement, reading the AI's JSON, share choices, photo error messages), covered by `test/logic.test.js` and `test/upgrades.test.js`
- `js/history.js` – pure logic for the recent posts list, covered by `test/history.test.js`

## License

MIT. See [LICENSE](LICENSE).
