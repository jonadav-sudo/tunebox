// YouTube support through the official IFrame Player API.
// Playback uses YouTube's own embedded player (it carries YouTube's ads - we can't change that).
// In-app search is optional and uses the user's own YouTube Data API key.

let apiPromise = null;

export function loadYT() {
  if (window.YT && window.YT.Player) return Promise.resolve();
  if (apiPromise) return apiPromise;
  apiPromise = new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('YouTube player could not load (offline?)')), 15000);
    const prev = window.onYouTubeIframeAPIReady;
    window.onYouTubeIframeAPIReady = () => {
      clearTimeout(timer);
      if (typeof prev === 'function') prev();
      resolve();
    };
    const s = document.createElement('script');
    s.src = 'https://www.youtube.com/iframe_api';
    s.onerror = () => { clearTimeout(timer); reject(new Error('YouTube player could not load (offline?)')); };
    document.head.appendChild(s);
  });
  return apiPromise;
}

export function parseVideoId(input) {
  if (!input) return null;
  const s = input.trim();
  if (/^[\w-]{11}$/.test(s)) return s;
  try {
    const url = new URL(/^https?:\/\//i.test(s) ? s : 'https://' + s);
    const host = url.hostname.replace(/^(www|m|music)\./, '');
    if (host === 'youtu.be') {
      const id = url.pathname.slice(1).split(/[/?#]/)[0];
      return /^[\w-]{11}$/.test(id) ? id : null;
    }
    if (host === 'youtube.com' || host === 'youtube-nocookie.com') {
      if (url.pathname === '/watch') {
        const v = url.searchParams.get('v');
        return v && /^[\w-]{11}$/.test(v) ? v : null;
      }
      const m = url.pathname.match(/^\/(shorts|embed|live)\/([\w-]{11})/);
      if (m) return m[2];
    }
  } catch {
    /* not a url */
  }
  return null;
}

export function thumbUrl(videoId) {
  return `https://i.ytimg.com/vi/${encodeURIComponent(videoId)}/mqdefault.jpg`;
}

function decodeEntities(s) {
  const t = document.createElement('textarea');
  t.innerHTML = s;
  return t.value;
}

export async function searchVideos(query, key) {
  const url = 'https://www.googleapis.com/youtube/v3/search'
    + '?part=snippet&type=video&videoEmbeddable=true&maxResults=12'
    + `&q=${encodeURIComponent(query)}&key=${encodeURIComponent(key)}`;
  const res = await fetch(url);
  if (!res.ok) {
    let msg = `YouTube search failed (${res.status})`;
    try {
      const j = await res.json();
      if (j?.error?.message) msg = j.error.message;
    } catch { /* ignore */ }
    throw new Error(msg);
  }
  const data = await res.json();
  return (data.items || []).map((it) => ({
    videoId: it.id.videoId,
    title: decodeEntities(it.snippet.title),
    channel: decodeEntities(it.snippet.channelTitle),
    thumb: it.snippet.thumbnails?.medium?.url || thumbUrl(it.id.videoId),
  })).filter((v) => v.videoId);
}

// Keyless search through community-run Piped mirrors (no API key needed, but may be flaky).
const PIPED_MIRRORS = [
  'https://api.piped.private.coffee',
  'https://pipedapi.kavin.rocks',
  'https://pipedapi.adminforge.de',
  'https://pipedapi.ducks.party',
  'https://pipedapi.darkness.services',
];

export async function searchVideosKeyless(query) {
  let lastErr = '';
  for (const base of PIPED_MIRRORS) {
    try {
      const res = await fetch(`${base}/search?q=${encodeURIComponent(query)}&filter=videos`, {
        signal: AbortSignal.timeout(7000),
      });
      if (!res.ok) { lastErr = `${base} (${res.status})`; continue; }
      const data = await res.json();
      const items = (data.items || [])
        .map((it) => {
          const m = (it.url || '').match(/[?&]v=([\w-]{11})/);
          return {
            videoId: m ? m[1] : null,
            title: decodeEntities(it.title || ''),
            channel: decodeEntities(it.uploaderName || ''),
            thumb: it.thumbnail || (m ? thumbUrl(m[1]) : ''),
          };
        })
        .filter((v) => v.videoId);
      if (items.length) return items;
      lastErr = `${base} (no results)`;
    } catch (e) {
      lastErr = `${base} (${e.name === 'TimeoutError' ? 'timeout' : 'unreachable'})`;
    }
  }
  throw new Error(`Keyless YouTube search is unavailable right now - the community mirrors are down (${lastErr}). Paste a link instead, or add your own API key.`);
}

/** Thin wrapper around YT.Player that keeps one persistent iframe alive. */
export class YTEngine {
  constructor(hostEl) {
    this.host = hostEl;
    this.player = null;
    this.ready = false;
    this.onEnded = null;
    this.onState = null;
    this.onError = null;
    this.pendingVideo = null;
  }

  async ensure(videoId) {
    await loadYT();
    if (this.player) return;
    await new Promise((resolve) => {
      const mount = document.createElement('div');
      this.host.innerHTML = '';
      this.host.appendChild(mount);
      const opts = {
        width: '100%',
        height: '100%',
        playerVars: { autoplay: 1, playsinline: 1, rel: 0, origin: location.origin },
        events: {
          onReady: () => {
            this.ready = true;
            if (this.pendingVideo) {
              this.player.loadVideoById(this.pendingVideo);
              this.player.playVideo();
              this.pendingVideo = null;
            }
            resolve();
          },
          onStateChange: (e) => {
            const YT = window.YT;
            if (e.data === YT.PlayerState.ENDED) this.onEnded?.();
            else if (e.data === YT.PlayerState.PLAYING) this.onState?.('playing');
            else if (e.data === YT.PlayerState.PAUSED) this.onState?.('paused');
            else if (e.data === YT.PlayerState.BUFFERING) this.onState?.('buffering');
          },
          onError: (e) => this.onError?.(e.data),
        },
      };
      if (videoId) opts.videoId = videoId;
      this.player = new window.YT.Player(mount, opts);
    });
  }

  async load(videoId) {
    await this.ensure(videoId);
    if (!this.ready) { this.pendingVideo = videoId; return; }
    let cur = '';
    try { cur = this.player.getVideoData?.().video_id || ''; } catch { /* ignore */ }
    if (cur !== videoId) this.player.loadVideoById(videoId);
    this.player.playVideo();
  }

  play() { if (this.ready) this.player.playVideo(); }
  pause() { if (this.ready) this.player.pauseVideo(); }
  setVolume(v) { if (this.ready) this.player.setVolume(Math.max(0, Math.min(100, v))); }
  setRate(r) {
    if (!this.ready) return;
    try { this.player.setPlaybackRate(r); } catch { /* unsupported rate */ }
  }
  seek(sec) { if (this.ready) this.player.seekTo(sec, true); }
  getTime() { return this.ready ? this.player.getCurrentTime() || 0 : 0; }
  getDuration() { return this.ready ? this.player.getDuration() || 0 : 0; }
}
