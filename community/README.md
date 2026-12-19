# TuneBox Community Music

This folder holds music shared by the TuneBox community.

- `audio/` - the audio files (MP3 preferred)
- `index.json` - the published track list shown in the app's **Free Music → Community** tab

## What may be shared

Only music that the uploader **created themselves** or is **allowed to share under a free license**
(Creative Commons, Public Domain, CC0 ...). Do **not** upload commercial tracks, YouTube rips
or anything you do not have the rights to distribute.

## How submissions work

1. In the app: **Free Music → Community → Upload your music**, fill in the form and continue to GitHub.
2. The app opens a pre-filled GitHub issue (`community-music` label). Attach the audio file there and submit.
3. A maintainer reviews the submission (rights, license, file quality) before publishing it.

## How the maintainer publishes an approved submission

1. Download the audio file from the issue and upload it to `community/audio/` (as a short slug, e.g. `my-song.mp3`).
2. Add an entry to `community/index.json`:

```json
{
  "tracks": [
    {
      "id": "my-song",
      "title": "My Song",
      "artist": "The Artist",
      "file": "audio/my-song.mp3",
      "license": "CC BY 4.0",
      "addedBy": "github-username",
      "length": 214
    }
  ]
}
```

3. Commit. GitHub Pages deploys automatically and the track appears in the Community tab.

To remove a track (e.g. a takedown request): delete the file, remove the entry from `index.json`, commit.
