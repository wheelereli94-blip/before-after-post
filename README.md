# Before & After Post Maker

A free, simple web app for any service business that posts job photos: cleaning, detailing, landscaping, remodeling, pressure washing and more.

Drop in a before photo and an after photo, and get a polished card ready to post: side by side or top and bottom, in square (1080×1080), portrait (1080×1350) or wide (1600×1000). Add your business name, a short tagline, BEFORE / AFTER labels and pick a color theme. Download it as a PNG, or share it straight from your phone.

If you want, AI can look at the two photos and write three short captions: one for Google Business, one for Facebook and one for Instagram (with a few hashtags). Captions are optional; the app works fully without them.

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

## Captions (optional)

1. Get a free key at <https://aistudio.google.com/apikey>.
2. Open **Settings** in the Captions section, paste the key and press **Save**.
3. The default model is `gemini-3.1-flash-lite`. You can type a different model id in Settings.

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
- `js/app.js` – connects the page controls to the card
- `js/render.js` – draws the card on a canvas
- `js/gemini.js` – the optional caption request to Google
- `js/logic.js` – pure logic (layout math, photo placement, reading the AI's JSON), covered by `test/logic.test.js`

## License

MIT. See [LICENSE](LICENSE).
