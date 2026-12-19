# TuneBox

Your own ad-free music player that runs in the browser. No accounts, no tracking, no ads.

**Local library · Internet radio · YouTube · 10-band equalizer · Sleep timer · Playback speed · Lyrics (LRC) · Playlists · Favorites · Offline PWA**

## Run it

Double-click **`start.cmd`** (or run `node server.js`) and open http://localhost:8080.

The app is a static site - any static file server works, e.g. `python -m http.server 8080`.

> A server is needed because the app uses ES modules and a service worker; opening `index.html` directly from disk won't work.

📱 **Per-device instructions (iPhone, Android, Windows, macOS, Linux): see [SETUP.md](SETUP.md).**

### Install it like an app

- **Desktop (Edge/Chrome):** click the install icon in the address bar → TuneBox gets its own window and works offline.
- **iPhone / iPad (Safari):** open the site, tap **Share → Add to Home Screen**. TuneBox then runs full-screen like a native app. (iOS needs HTTPS for offline/install - GitHub Pages below provides it.)
- **Android (Chrome):** menu → **Install app**.
- **Phone via your PC:** open `http://<your-PC-IP>:8080` on the same Wi-Fi. Note: phones treat plain `http://` LAN addresses as insecure, so install/offline may not be available there - host it on HTTPS (e.g. GitHub Pages) for the full PWA.

### Put it on GitHub (and get an iPhone-ready URL)

```bash
cd TuneBox
git init -b main
git add .
git commit -m "TuneBox - my music player"
git remote add origin https://github.com/<your-user>/<repo>.git
git push -u origin main
```

Then on GitHub: **Settings → Pages → Deploy from a branch → `main` / (root)**. Your app is then live at `https://<your-user>.github.io/<repo>/` - open that on your iPhone in Safari and add it to your Home Screen.

## What it does

| Feature | Notes |
|---|---|
| Local library | Drop in MP3, M4A, FLAC, OGG, WAV, OPUS, AAC… Stored in your browser (IndexedDB), so it survives restarts and plays offline. Titles/artists/albums/cover art are read from ID3 tags. |
| Video converter | Drop in MP4/MOV/WebM video files - the audio track is extracted and encoded to a real MP3 (192 kbps, via the bundled lamejs encoder) and added to your library. Download it with the track's Download button. |
| Internet radio | ~27 curated free stations (SomaFM, Radio Paradise, KEXP, Radio Swiss, WQXR, NPR…) plus your own stream URLs. |
| YouTube | Official YouTube embed player. The main search box searches YouTube inline, and the YouTube tab previews results live while you type. Search works without a key via community mirrors (may be flaky), or paste a link directly. Optionally add your own free YouTube Data API key for reliable search. |
| Equalizer | 10 bands, presets, remembered between sessions (applies to local files). |
| Sleep timer | 15/30/45/60 min or end-of-track, with a 15-second fade-out. |
| Playback speed | 0.5× - 2× for local files and YouTube. |
| Lyrics | Synced LRC highlighting, plain text lyrics, or import `.lrc` files next to your songs. |
| Playlists & favorites | Create playlists, reorder tracks, heart favorites - including YouTube videos you save for later. |
| Downloads | Save any track's original file back to your device, or download a whole playlist at once (great for backups). |
| Customize | Accent color (presets + custom color picker), 3 themes (Warm Charcoal, Midnight, Daylight), and 4 app icons. Saved on the device. On iPhone the Home Screen icon is fixed at add-time by iOS - use the copy-link button in Customize to re-add with the chosen icon. |
| Lock screen & background | Media Session controls (lock screen / control center: play, pause, skip, seek) and direct audio routing. Local songs and radio keep playing when the screen locks or the app is backgrounded (iOS audio session set to "playback", EQ bypassed on iOS, background auto-advance workaround for iOS home-screen apps). **YouTube's embedded player pauses when an iPhone locks or switches apps - that is a YouTube/iOS restriction.** |
| Track menu | Left-click, right-click or long-press a track for Play now / next / queue / favorite / playlist / download / delete. |
| Queue | Add to queue, reorder, remove. Shuffle & repeat. |
| Privacy | Everything stays on your device. The only network requests are radio streams, YouTube, and YouTube search (when you use them). |

Keyboard: <kbd>Space</kbd> play/pause · <kbd>←</kbd>/<kbd>→</kbd> seek · <kbd>↑</kbd>/<kbd>↓</kbd> volume · <kbd>N</kbd>/<kbd>P</kbd> next/previous · <kbd>/</kbd> search.

## Honest limitations

- **YouTube ads:** YouTube's embedded player always shows YouTube's own ads. TuneBox itself has no ads, but I can't legally strip YouTube's from their embed. Using YouTube's official embed keeps this on the right side of their terms.
- **YouTube on iPhone:** the official YouTube embed pauses when the screen locks or you switch apps (YouTube/iOS rule). Lock-screen playback works for your imported songs and radio stations.
- **iPhone Home Screen icon:** iOS snapshots the icon when the app is added. Change the icon in Customize, copy the link shown there, delete the old Home Screen app, open the link in Safari and add it again.
- **No ripping:** This app does not download or extract audio from YouTube or other services, but it can save your own imported files back to disk. YouTube Premium's own app offers official offline downloads.
- **Streaming services:** Spotify/Apple Music playback inside a web app is only possible through their official SDKs (Spotify requires Premium). Not included.
- **Browser storage:** Your music lives in this browser's storage. Clearing site data deletes the library (files are not copied anywhere else). Use *Settings → Clear library* to do it deliberately.
- **Radio streams** are third-party public streams; a station may occasionally be down or region-blocked - the app shows an error and you can try another or add your own URL.
- **YouTube search** works without a key through community-run Piped mirrors - they are free but can be down at times. Adding your own free YouTube Data API key (optional, in the YouTube tab) makes search reliable.

## Files

```
index.html            app shell
css/style.css         all styles
js/app.js             views, UI wiring
js/player.js          playback engine (queue, sleep timer, speed)
js/eq.js              Web Audio equalizer
js/id3.js             ID3v2 tag + LRC parsing
js/db.js              IndexedDB storage
js/radio.js           radio station directory
js/youtube.js         YouTube IFrame API wrapper
js/freemusic.js       Internet Archive free-music search/metadata
js/community.js       Community tracks index + GitHub submission builder
community/            Community music: index.json + audio/ files (see community/README.md)
lib/lamejs.min.js     bundled MP3 encoder (lamejs, LGPL-3.0) for video?MP3
sw.js                 service worker (offline app shell)
manifest.webmanifest  PWA manifest
server.js             tiny dev server (node server.js)
start.cmd             Windows launcher
SETUP.md              setup guide for every device (iOS, Android, Windows, macOS, Linux)
```

Enjoy your music. 🎵
