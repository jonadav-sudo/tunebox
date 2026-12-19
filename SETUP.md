# TuneBox - Setup on every device

TuneBox is a web app (PWA), so the same app runs everywhere. You can either use the hosted version or run it locally.

**Hosted app (recommended):** https://jonadav-sudo.github.io/tunebox/

---

## iPhone / iPad (iOS / iPadOS)

1. Open the link above in **Safari** (it must be Safari - Chrome/Firefox on iOS can't add web apps to the home screen).
2. Tap **Share** (the square with the arrow) → **Add to Home Screen** → **Add**.
3. TuneBox now runs full-screen like a normal app, with its own icon.

Notes:
- iOS 16.4 or newer gives you the complete app experience (offline mode etc.).
- **Keep it on the Home Screen** - Safari may delete a site's stored music after ~7 days without use, but home-screen apps are exempt.
- Import music with the file picker (the Files app: on-device, iCloud Drive…). "Import folder" is not supported on iOS - use "Import files" instead.
- Downloaded files land in the **Files** app (Downloads).
- Lock-screen playback controls work; if audio stops when the screen locks, start playback from the app once more while unlocked.
- The YouTube player plays inline inside the app.

## Android

1. Open the link in **Chrome**.
2. Menu (⋮) → **Install app** (or "Add to Home screen").
3. The app appears in your launcher and works offline.

Notes:
- "Import folder" works in Chrome on Android.
- Downloaded files go to **Downloads**.
- Everything (playlists, EQ, library) is stored on the device.

## Windows

**Option A - hosted app (no install):**
1. Open the link in Edge or Chrome.
2. Click the **install icon** in the address bar (or menu → Apps → Install TuneBox).
3. It opens as its own window and works offline.

**Option B - run it locally:**
1. Install [Node.js](https://nodejs.org/) (or Python 3).
2. Download this repo: green **Code** button → **Download ZIP**, then extract it (or `git clone https://github.com/jonadav-sudo/tunebox.git`).
3. Double-click **`start.cmd`** - it starts the local server and opens http://localhost:8080 in your browser.
4. If Windows SmartScreen warns about `start.cmd`, choose **More info → Run anyway** (it's an unsigned script; you can read it - it just runs `node server.js`).

## macOS

**Option A - hosted app:**
- Chrome/Edge: open the link → install icon in the address bar.
- Safari 17+ (Sonoma): **File → Add to Dock**.

**Option B - run it locally:**
```bash
git clone https://github.com/jonadav-sudo/tunebox.git
cd tunebox
node server.js        # or: python3 -m http.server 8080
```
Then open http://localhost:8080 (on macOS the server doesn't auto-open the browser).

## Linux

**Option A - hosted app:** open in Chrome/Chromium (or Edge) → install icon in the address bar.

**Option B - run it locally:**
```bash
git clone https://github.com/jonadav-sudo/tunebox.git
cd tunebox
python3 -m http.server 8080    # or: node server.js
```
Open http://localhost:8080.

---

## Where is my music stored?

- Your imported songs live in the **browser storage of that device** (IndexedDB) - not in the cloud, not in the repo.
- Each device/browser has its own library. Importing on the PC does not magically put files on the iPhone.
- Clearing browsing data (or uninstalling the app) deletes the library - keep your original files.
- The **download button** on each track (and on playlists) saves the original files back to disk - that's how you move your music to another device: download on one, import on the other.

## Updating

Nothing to do - TuneBox updates itself through its service worker. When a new version is on GitHub, the app picks it up within a few minutes (or on the next visit) and reloads automatically. If music is playing, it asks before reloading. You can also check manually: **Settings → Check for updates**.

## Troubleshooting

| Problem | Fix |
|---|---|
| No sound | Tap play once inside the page (browsers block autoplay). Check the volume slider and OS volume. |
| Equalizer has no effect on radio/YouTube | Expected - browser security limits the EQ to local files. |
| A radio station doesn't play | The station may be down or region-blocked. Try another or add your own stream URL in the Radio tab. |
| YouTube search fails | The keyless community mirrors can be down - paste a YouTube link instead, or add your own free API key in the YouTube tab. |
| Free Music doesn't load | The Free Music tab uses archive.org (Internet Archive) and needs internet. Searches are Creative Commons / free-licensed music from the Free Music Archive and Netlabels collections. |
| MP4 video won't convert | Videos are converted to MP3 in the browser. Files with audio codecs the browser can't decode (or DRM-protected files) can't be converted. Longer videos take a while (pure-JS encoder). |
| YouTube shows ads | That's YouTube's own ad in their player - TuneBox itself is ad-free but can't strip YouTube's. |
| Music stops when iPhone locks or I go to the Home Screen | **YouTube videos**: expected - YouTube's embed pauses in the background on iPhone (YouTube/iOS rule; only YouTube's own app with Premium can play in the background). **Your imported songs and radio stations** keep playing (v1.3.2+, EQ is automatically switched off on iOS and auto-advance uses an iOS background workaround). Requirements: iOS 15.4+, added via Safari → Share → Add to Home Screen (not Chrome/In-App browser), and the current app version (Settings → About shows v1.3.2). If in doubt, delete the Home Screen icon and re-add it from Safari. |
| Home Screen icon didn't change | iOS fixes a web app's icon when it is added. In TuneBox → Customize → App icon, choose the icon, copy the link there, delete the TuneBox icon from your Home Screen, open the link in Safari and add it again. |
| App zooms in when I tap a field | Update to v1.3.1+ (inputs now use 16px and pinch zoom is locked in the app shell). If it persists, delete and re-add the Home Screen app to refresh the Safari cache. |
| Import button does nothing | Some file types aren't supported by your browser (e.g. WMA). Convert to MP3/M4A/FLAC/OGG/WAV. |
| Library disappeared | Site data was cleared. Re-import your files (keep backups via the download buttons). |
