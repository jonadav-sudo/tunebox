// TuneBox - app shell, views and wiring.
import { settings, getAllTracks, addTrack, updateTrack, deleteTrack, clearTracks, getAllPlaylists, addPlaylist, putPlaylist, deletePlaylist, clearPlaylists, storageEstimate } from './db.js';
import { parseTags, parseFilename, parseLrc, looksLikeLrc } from './id3.js';
import { Equalizer, BANDS, BAND_LABELS, PRESETS } from './eq.js';
import { STATIONS } from './radio.js';
import { YTEngine, parseVideoId, searchVideos, searchVideosKeyless, thumbUrl } from './youtube.js';
import { Player, localItem, radioItem, youtubeItem, remoteItem, itemTitle, itemSub, itemKey } from './player.js';
import { searchFreeMusic, getFreeItem, fetchFreeAudio } from './freemusic.js';
import { LICENSES, loadCommunityTracks, buildSubmissionUrl } from './community.js';

const $ = (sel) => document.querySelector(sel);
const $$ = (sel) => [...document.querySelectorAll(sel)];
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const icon = (name, cls = '') => `<svg class="ic ${cls}"><use href="#i-${name}"/></svg>`;

const state = {
  view: 'library',
  playlistId: null,
  search: '',
  sort: settings.get('sort', 'artist'),
  tracks: [],
  playlists: [],
  favorites: new Set(settings.get('favorites', [])),
  customStations: settings.get('customStations', []),
  ytKey: settings.get('ytKey', ''),
  ytResults: [],
  ytQuery: '',
  ytSearched: false,
  ytInline: { query: '', results: [], loading: false, error: '' },
  ytFavs: settings.get('ytFavs', []),
  free: { tab: 'archive', query: '', results: [], loading: false, error: '', loaded: false, opened: null, tracks: [], tracksLoading: false, tracksError: '' },
  community: { tracks: [], loading: false, loaded: false, error: '' },
  commDraft: { file: null, fileName: '', title: '', artist: '', license: LICENSES[1], link: '', fileLink: '', rights: false },
  accent: settings.get('accent', '#e5a44a'),
  theme: settings.get('theme', 'warm'),
  appIcon: settings.get('appIcon', 'amber'),
};

export const ACCENTS = [
  { id: 'amber', label: 'Amber', hex: '#e5a44a' },
  { id: 'ember', label: 'Ember', hex: '#e0704a' },
  { id: 'rose', label: 'Rose', hex: '#e4749a' },
  { id: 'plum', label: 'Plum', hex: '#b684e8' },
  { id: 'ocean', label: 'Ocean', hex: '#5b9df0' },
  { id: 'teal', label: 'Teal', hex: '#3fc0aa' },
  { id: 'moss', label: 'Moss', hex: '#9cba59' },
  { id: 'gold', label: 'Gold', hex: '#f0c549' },
];

export const ICON_STYLES = [
  { id: 'amber', label: 'Amber Note' },
  { id: 'vinyl', label: 'Vinyl' },
  { id: 'bars', label: 'Sound Bars' },
  { id: 'cream', label: 'Cream' },
];

export const THEMES = [
  { id: 'warm', label: 'Warm Charcoal' },
  { id: 'midnight', label: 'Midnight' },
  { id: 'light', label: 'Daylight' },
];

const ytInlineCache = new Map();
let ytInlineSeq = 0;
let ytInlineTimer = null;

const coverCache = new Map();
const pendingLrc = new Map();
const APP_VERSION = '1.5.0';

let eq;
let yt;
let player;
let swReg = null;
let lastPosUpdate = 0;

/* ================= helpers ================= */

function fmtTime(s) {
  if (!isFinite(s) || s < 0) s = 0;
  const m = Math.floor(s / 60);
  const sec = Math.floor(s % 60);
  return `${m}:${String(sec).padStart(2, '0')}`;
}
function fmtBytes(b) {
  if (!b) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  let i = 0;
  while (b >= 1024 && i < units.length - 1) { b /= 1024; i++; }
  return `${b.toFixed(i ? 1 : 0)} ${units[i]}`;
}

let toastTimer = null;
function toast(msg) {
  const el = $('#toast');
  el.textContent = msg;
  el.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('show'), 3200);
}

function toastAction(msg, label, fn) {
  const el = $('#toast');
  el.innerHTML = `${esc(msg)} <button class="toast-btn">${esc(label)}</button>`;
  el.querySelector('button').onclick = () => {
    el.classList.remove('show');
    fn();
  };
  el.classList.add('show');
  clearTimeout(toastTimer);
}

function coverUrl(track) {
  if (!track.cover) return null;
  let url = coverCache.get(track.id);
  if (!url) {
    url = URL.createObjectURL(track.cover);
    coverCache.set(track.id, url);
  }
  return url;
}

function saveFileToDisk(file, name) {
  const url = URL.createObjectURL(file);
  const a = document.createElement('a');
  a.href = url;
  a.download = name || 'track';
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
}

function saveFavorites() {
  settings.set('favorites', [...state.favorites]);
}

/* ================= customization ================= */

function parseHex(hex) {
  let h = String(hex || '').replace('#', '').trim();
  if (h.length === 3) h = h.split('').map((c) => c + c).join('');
  if (!/^[0-9a-f]{6}$/i.test(h)) return null;
  return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
}
function shadeHex(hex, pct) {
  const rgb = parseHex(hex);
  if (!rgb) return hex;
  const out = rgb.map((c) => {
    const v = pct < 0 ? c * (1 + pct / 100) : c + (255 - c) * (pct / 100);
    return Math.round(Math.max(0, Math.min(255, v)));
  });
  return '#' + out.map((c) => c.toString(16).padStart(2, '0')).join('');
}
function applyAccent(hex) {
  const rgb = parseHex(hex) || [229, 164, 74];
  const [r, g, b] = rgb;
  const root = document.documentElement;
  const lum = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  const glowAlpha = state.theme === 'light' ? 0.10 : 0.07;
  root.style.setProperty('--accent', hex);
  root.style.setProperty('--accent-soft', `rgba(${r}, ${g}, ${b}, .14)`);
  root.style.setProperty('--bg-glow', `rgba(${r}, ${g}, ${b}, ${glowAlpha})`);
  root.style.setProperty('--accent-ink', lum > 0.58 ? '#1a1308' : '#ffffff');
  root.style.setProperty('--accent-hover', shadeHex(hex, lum > 0.58 ? -9 : 12));
}
function applyTheme(theme) {
  state.theme = THEMES.some((t) => t.id === theme) ? theme : 'warm';
  document.documentElement.dataset.theme = state.theme;
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.setAttribute('content', state.theme === 'light' ? '#f5efe4' : state.theme === 'midnight' ? '#0c1116' : '#111110');
  applyAccent(state.accent);
}
function applyAppIcon(style) {
  state.appIcon = ICON_STYLES.some((s) => s.id === style) ? style : 'amber';
  const base = `icons/${state.appIcon}-`;
  const apple = $('#appleIcon');
  if (apple) apple.href = base + '180.png';
  const fav = $('#favicon');
  if (fav) fav.href = base + '180.png';
  const brand = $('#brandIcon');
  if (brand) brand.src = base + '180.png';
  const manifest = $('#manifestLink');
  if (manifest) manifest.href = state.appIcon === 'amber' ? 'manifest.webmanifest' : `manifest-${state.appIcon}.webmanifest`;
}
function applyCustomization() {
  applyTheme(state.theme);
  applyAppIcon(state.appIcon);
}

function applyUrlOverrides() {
  try {
    const p = new URLSearchParams(location.search);
    const ic = p.get('icon');
    if (ic && ICON_STYLES.some((s) => s.id === ic)) { state.appIcon = ic; settings.set('appIcon', ic); }
    const th = p.get('theme');
    if (th && THEMES.some((t) => t.id === th)) { state.theme = th; settings.set('theme', th); }
    const ac = p.get('accent');
    if (ac) {
      const h = ac.startsWith('#') ? ac : '#' + ac;
      if (parseHex(h)) { state.accent = h; settings.set('accent', h); }
    }
  } catch { /* ignore malformed URL */ }
}

function isIOS() {
  return /iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
}

// Tell iOS this is a music playback session (keeps audio alive with the screen locked).
function setPlaybackAudioSession() {
  try { if ('audioSession' in navigator) navigator.audioSession.type = 'playback'; } catch { /* ignore */ }
}

function iconShareLink() {
  const base = location.origin === 'null' ? location.pathname : location.origin + location.pathname;
  return `${base}?icon=${encodeURIComponent(state.appIcon)}`;
}

function isAudioFile(f) {
  return /\.(mp3|m4a|aac|flac|ogg|oga|opus|wav|wma|aiff?|webm)$/i.test(f.name) || (f.type || '').startsWith('audio/');
}

function getDuration(file) {
  return new Promise((resolve) => {
    const a = new Audio();
    const url = URL.createObjectURL(file);
    let done = false;
    const finish = (d) => {
      if (done) return;
      done = true;
      URL.revokeObjectURL(url);
      resolve(d || 0);
    };
    a.addEventListener('loadedmetadata', () => finish(a.duration), { once: true });
    a.addEventListener('error', () => finish(0), { once: true });
    setTimeout(() => finish(0), 8000);
    a.src = url;
  });
}

function allStations() {
  return [...STATIONS, ...state.customStations.map((s) => ({ ...s, custom: true }))];
}
function filteredStations() {
  const q = state.search.toLowerCase();
  return allStations().filter((s) => !q || [s.name, s.genre, s.desc].some((x) => (x || '').toLowerCase().includes(q)));
}

function sortedTracks(list) {
  const arr = [...list];
  if (state.sort === 'title') arr.sort((a, b) => a.title.localeCompare(b.title));
  else if (state.sort === 'recent') arr.sort((a, b) => (b.addedAt || 0) - (a.addedAt || 0));
  else arr.sort((a, b) => (a.artist || '').localeCompare(b.artist || '') || a.title.localeCompare(b.title));
  return arr;
}
function filteredLibrary() {
  const q = state.search.toLowerCase();
  return sortedTracks(state.tracks.filter((t) => !q || [t.title, t.artist, t.album].some((s) => (s || '').toLowerCase().includes(q))));
}

function playlistById(id) {
  return state.playlists.find((p) => p.id === id) || null;
}
function playlistTracks(pl) {
  return pl ? pl.trackIds.map((id) => state.tracks.find((t) => t.id === id)).filter(Boolean) : [];
}

/* ================= context menu ================= */

function showMenu(x, y, items, opts = {}) {
  const guardMs = opts.guardMs || 0; // touch menus ignore the tap that opened them
  document.querySelector('.ctx-menu')?.remove();
  const menu = document.createElement('div');
  menu.className = 'ctx-menu';
  menu.innerHTML = items.map((it, i) => it === 'sep'
    ? '<div class="ctx-sep"></div>'
    : `<button class="ctx-item ${it.danger ? 'danger' : ''}" data-mi="${i}">${icon(it.icon)}<span>${esc(it.label)}</span></button>`).join('');
  document.body.appendChild(menu);
  const openedAt = Date.now();
  const r = menu.getBoundingClientRect();
  menu.style.left = Math.max(8, Math.min(x, innerWidth - r.width - 8)) + 'px';
  menu.style.top = Math.max(8, Math.min(y, innerHeight - r.height - 8)) + 'px';
  const close = () => {
    menu.remove();
    document.removeEventListener('click', outside, true);
    document.removeEventListener('keydown', escKey);
  };
  const outside = (e) => { if (!menu.contains(e.target)) close(); };
  const escKey = (e) => { if (e.key === 'Escape') close(); };
  menu.querySelectorAll('[data-mi]').forEach((b) => {
    b.onclick = () => {
      if (guardMs && Date.now() - openedAt < guardMs) return;
      const it = items[Number(b.dataset.mi)];
      close();
      it.onClick();
    };
  });
  setTimeout(() => {
    document.addEventListener('click', outside, true);
    document.addEventListener('keydown', escKey);
  }, 0);
}

function trackMenu(track, x, y, mode, opts = {}) {
  const fav = state.favorites.has(track.id);
  const listForContext = () => state.view === 'playlist'
    ? playlistTracks(playlistById(state.playlistId))
    : state.view === 'favorites'
      ? sortedTracks(state.tracks.filter((t) => state.favorites.has(t.id)))
      : filteredLibrary();
  const items = [
    { label: 'Play now', icon: 'play', onClick: () => { const l = listForContext(); playTrackFromList(track, l.length ? l : [track]); } },
    { label: 'Play next', icon: 'next', onClick: () => { player.playNextUp([localItem(track)]); toast('Will play next.'); } },
    { label: 'Add to queue', icon: 'queue', onClick: () => { player.enqueue([localItem(track)]); toast('Added to queue.'); } },
    { label: fav ? 'Remove from favorites' : 'Add to favorites', icon: fav ? 'heart-fill' : 'heart', onClick: () => toggleFavorite(track.id) },
    { label: 'Add to playlist', icon: 'plus', onClick: () => playlistPicker(track.id) },
    { label: 'Download', icon: 'download', onClick: () => { saveFileToDisk(track.file, track.fileName || `${track.title}.mp3`); toast(`Downloading “${track.title}”…`); } },
    'sep',
  ];
  if (mode === 'playlist') {
    items.push({ label: 'Remove from playlist', icon: 'close', onClick: () => removeFromPlaylist(track.id) });
    items.push({ label: 'Move up', icon: 'prev', onClick: () => movePlTrack(track.id, -1) });
    items.push({ label: 'Move down', icon: 'next', onClick: () => movePlTrack(track.id, 1) });
  } else {
    items.push({ label: 'Delete from library', icon: 'trash', danger: true, onClick: () => deleteTrackById(track.id) });
  }
  showMenu(x, y, items, opts);
}

async function removeFromPlaylist(trackId) {
  const pl = playlistById(state.playlistId);
  if (!pl) return;
  pl.trackIds = pl.trackIds.filter((x) => x !== trackId);
  await putPlaylist(pl);
  render();
}

async function movePlTrack(trackId, dir) {
  const pl = playlistById(state.playlistId);
  if (!pl) return;
  const i = pl.trackIds.indexOf(trackId);
  const j = i + dir;
  if (i < 0 || j < 0 || j >= pl.trackIds.length) return;
  [pl.trackIds[i], pl.trackIds[j]] = [pl.trackIds[j], pl.trackIds[i]];
  await putPlaylist(pl);
  render();
}

/* ================= modals ================= */

function showModal(html) {
  const root = $('#modalRoot');
  root.innerHTML = `<div class="modal-back"><div class="modal">${html}</div></div>`;
  const modal = root.querySelector('.modal');
  const close = () => { root.innerHTML = ''; };
  root.querySelector('.modal-back').addEventListener('click', (e) => {
    if (e.target.classList.contains('modal-back')) close();
  });
  return { modal, close };
}

function promptModal(title, value = '') {
  return new Promise((resolve) => {
    const { modal, close } = showModal(`
      <h3>${esc(title)}</h3>
      <input id="promptInput" value="${esc(value)}" placeholder="Name…">
      <div class="modal-actions">
        <button class="btn" id="promptCancel">Cancel</button>
        <button class="btn primary" id="promptOk">OK</button>
      </div>`);
    const input = modal.querySelector('#promptInput');
    input.focus();
    input.select();
    const done = (v) => { close(); resolve(v); };
    modal.querySelector('#promptOk').onclick = () => done(input.value.trim() || null);
    modal.querySelector('#promptCancel').onclick = () => done(null);
    input.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') done(input.value.trim() || null);
      if (e.key === 'Escape') done(null);
    });
  });
}

function playlistPicker(trackId) {
  const pls = state.playlists;
  const { modal, close } = showModal(`
    <h3>Add to playlist</h3>
    <div class="picker-list">
      ${pls.length ? pls.map((p) => `<button class="btn pick" data-plpick="${p.id}" style="width:100%;justify-content:flex-start;margin-bottom:6px">${icon('queue')} ${esc(p.name)} <span class="muted" style="margin-left:auto">${p.trackIds.length}</span></button>`).join('') : '<p class="muted">No playlists yet.</p>'}
    </div>
    <div class="modal-actions">
      <button class="btn" id="plNewBtn">${icon('plus')}New playlist</button>
      <button class="btn" id="modalCancel">Cancel</button>
    </div>`);
  modal.querySelector('#modalCancel').onclick = close;
  modal.querySelector('#plNewBtn').onclick = async () => {
    const name = await promptModal('New playlist');
    if (!name) return;
    const pl = { name, trackIds: [trackId], createdAt: Date.now() };
    pl.id = await addPlaylist(pl);
    state.playlists.push(pl);
    renderNav();
    close();
    toast(`Added to “${name}”.`);
  };
  modal.querySelectorAll('[data-plpick]').forEach((btn) => {
    btn.onclick = async () => {
      const pl = playlistById(Number(btn.dataset.plpick));
      if (!pl) return;
      if (!pl.trackIds.includes(trackId)) pl.trackIds.push(trackId);
      await putPlaylist(pl);
      close();
      toast(`Added to “${pl.name}”.`);
    };
  });
}

/* ================= import ================= */

let decodeCtx = null;
function getDecodeCtx() {
  if (!decodeCtx) decodeCtx = new (window.AudioContext || window.webkitAudioContext)();
  return decodeCtx;
}

function isVideoFile(f) {
  return /\.(mp4|m4v|mov|webm|mkv)$/i.test(f.name) || (f.type || '').startsWith('video/');
}

let lamePromise = null;
function loadLame() {
  if (window.lamejs) return Promise.resolve(window.lamejs);
  if (lamePromise) return lamePromise;
  lamePromise = new Promise((resolve, reject) => {
    const s = document.createElement('script');
    s.src = 'lib/lamejs.min.js';
    s.onload = () => (window.lamejs ? resolve(window.lamejs) : reject(new Error('MP3 encoder missing.')));
    s.onerror = () => { lamePromise = null; reject(new Error('MP3 encoder could not load.')); };
    document.head.appendChild(s);
  });
  return lamePromise;
}

const MP3_RATES = [8000, 11025, 12000, 16000, 22050, 24000, 32000, 44100, 48000];

/** Encode an AudioBuffer to a real MP3 (192 kbps) using the bundled lamejs encoder. */
async function encodeMp3(audioBuf, kbps = 192) {
  await loadLame();
  const channels = Math.min(2, audioBuf.numberOfChannels);
  let buf = audioBuf;
  if (!MP3_RATES.includes(buf.sampleRate)) {
    // MP3 needs a standard sample rate - resample to 44.1 kHz.
    const OAC = window.OfflineAudioContext || window.webkitOfflineAudioContext;
    const off = new OAC(channels, Math.ceil(buf.duration * 44100), 44100);
    const src = off.createBufferSource();
    src.buffer = buf;
    src.connect(off.destination);
    src.start();
    buf = await off.startRendering();
  }
  const enc = new window.lamejs.Mp3Encoder(channels, buf.sampleRate, kbps);
  const block = 1152;
  const left = buf.getChannelData(0);
  const right = channels > 1 ? buf.getChannelData(1) : null;
  const l16 = new Int16Array(block);
  const r16 = channels > 1 ? new Int16Array(block) : null;
  const chunks = [];
  for (let i = 0; i < left.length; i += block) {
    const n = Math.min(block, left.length - i);
    for (let j = 0; j < n; j++) {
      const s = Math.max(-1, Math.min(1, left[i + j]));
      l16[j] = s < 0 ? s * 0x8000 : s * 0x7fff;
      if (r16) {
        const s2 = Math.max(-1, Math.min(1, right[i + j]));
        r16[j] = s2 < 0 ? s2 * 0x8000 : s2 * 0x7fff;
      }
    }
    const lSlice = n === block ? l16 : l16.subarray(0, n);
    const out = r16
      ? enc.encodeBuffer(lSlice, n === block ? r16 : r16.subarray(0, n))
      : enc.encodeBuffer(lSlice);
    if (out.length) chunks.push(new Uint8Array(out));
  }
  const tail = enc.flush();
  if (tail.length) chunks.push(new Uint8Array(tail));
  return new Blob(chunks, { type: 'audio/mpeg' });
}

/** Extract the audio track of a video file (MP4/MOV/WebM/…) and encode it as an MP3 File. */
async function convertVideoToAudio(file) {
  const buf = await file.arrayBuffer();
  const audioBuf = await getDecodeCtx().decodeAudioData(buf);
  const mp3 = await encodeMp3(audioBuf);
  const base = file.name.replace(/\.[^.]+$/, '');
  return new File([mp3], base + '.mp3', { type: 'audio/mpeg' });
}

async function importFiles(fileList) {
  const files = [...fileList];
  const mediaFiles = files.filter((f) => isAudioFile(f) || isVideoFile(f));
  const lrcFiles = files.filter((f) => /\.lrc$/i.test(f.name));
  if (!mediaFiles.length && !lrcFiles.length) return toast('No supported audio or video files found.');

  let added = 0;
  let skipped = 0;
  const matchedLrc = new Set();
  for (let i = 0; i < mediaFiles.length; i++) {
    const f = mediaFiles[i];
    if (state.tracks.some((t) => (t.sourceName || t.fileName) === f.name)) { skipped++; continue; }
    if (mediaFiles.length > 1 || isVideoFile(f)) toast(`${isVideoFile(f) ? 'Converting to MP3' : 'Importing'} ${i + 1}/${mediaFiles.length}: ${f.name}`);
    let src = f;
    if (isVideoFile(f)) {
      try {
        src = await convertVideoToAudio(f);
      } catch {
        toast(`Could not convert “${f.name}” - no readable audio track?`);
        continue;
      }
    }
    const tags = await parseTags(src);
    const fb = parseFilename(src.name);
    const duration = await getDuration(src);
    const base = f.name.replace(/\.[^.]+$/, '').toLowerCase();
    let lrc = pendingLrc.get(base) || '';
    const lrcFile = lrcFiles.find((l) => l.name.replace(/\.lrc$/i, '').toLowerCase() === base);
    if (lrcFile) {
      lrc = await lrcFile.text();
      pendingLrc.delete(base);
      matchedLrc.add(lrcFile.name);
    }
    const rec = {
      title: tags.title || fb.title || src.name,
      artist: tags.artist || fb.artist || '',
      album: tags.album || '',
      genre: tags.genre || '',
      year: tags.year || '',
      fileName: src.name,
      sourceName: f.name,
      size: src.size,
      duration,
      addedAt: Date.now(),
      file: src,
      cover: tags.cover || null,
      lyrics: tags.lyrics || '',
      lrc,
    };
    try {
      rec.id = await addTrack(rec);
      state.tracks.push(rec);
      added++;
    } catch (e) {
      console.error(e);
      toast('Storage error while importing ' + f.name);
    }
  }
  for (const l of lrcFiles) {
    if (matchedLrc.has(l.name)) continue;
    const base = l.name.replace(/\.lrc$/i, '').toLowerCase();
    if (!pendingLrc.has(base)) pendingLrc.set(base, await l.text());
  }
  toast(`Imported ${added} track${added === 1 ? '' : 's'}${skipped ? ` · skipped ${skipped} duplicate${skipped === 1 ? '' : 's'}` : ''}.`);
  render();
}

function importViaInput(folder = false) {
  const input = document.createElement('input');
  input.type = 'file';
  input.multiple = true;
  input.accept = 'audio/*,video/mp4,video/quicktime,video/webm,.mp3,.m4a,.flac,.ogg,.wav,.opus,.aac,.lrc,.mp4,.m4v,.mov,.webm';
  if (folder) input.webkitdirectory = true;
  input.onchange = () => { if (input.files?.length) importFiles(input.files); };
  input.click();
}

/* ================= views ================= */

function trackRow(track, idx, mode = 'library') {
  const isCurrent = player.current?.kind === 'local' && player.current.track.id === track.id;
  const fav = state.favorites.has(track.id);
  const cover = coverUrl(track);
  const actions = mode === 'playlist'
    ? `<button class="icon-btn" data-action="queue" data-id="${track.id}" title="Add to queue">${icon('queue')}</button>
       <button class="icon-btn" data-action="fav" data-id="${track.id}" title="Favorite">${icon(fav ? 'heart-fill' : 'heart')}</button>
       <button class="icon-btn" data-action="unpl" data-id="${track.id}" title="Remove from playlist">${icon('close')}</button>
       <button class="icon-btn" data-action="plup" data-id="${track.id}" title="Move up">↑</button>
       <button class="icon-btn" data-action="pldown" data-id="${track.id}" title="Move down">↓</button>`
    : `<button class="icon-btn t-add" data-action="queue" data-id="${track.id}" title="Add to queue">${icon('queue')}</button>
       <button class="icon-btn" data-action="fav" data-id="${track.id}" title="Favorite">${icon(fav ? 'heart-fill' : 'heart')}</button>
       <button class="icon-btn t-add" data-action="addpl" data-id="${track.id}" title="Add to playlist">${icon('plus')}</button>
       <button class="icon-btn t-add" data-action="save" data-id="${track.id}" title="Download original file">${icon('download')}</button>
       <button class="icon-btn" data-action="del" data-id="${track.id}" title="Delete from library">${icon('trash')}</button>`;
  return `<div class="track ${isCurrent ? 'playing' : ''}" data-action="menu" data-id="${track.id}">
    <span class="idx">${isCurrent ? icon('eq') : idx + 1}</span>
    <div class="t-cover">${cover ? `<img src="${cover}" alt="">` : icon('music')}</div>
    <div class="t-main">
      <div class="t-title ellipsis">${esc(track.title)}</div>
      <div class="t-sub ellipsis">${esc(track.artist || 'Unknown artist')}</div>
    </div>
    <div class="t-album ellipsis">${esc(track.album || '')}</div>
    <span class="t-dur">${fmtTime(track.duration)}</span>
    <div class="t-actions">${actions}</div>
  </div>`;
}

function emptyBox(iconName, title, sub = '') {
  return `<div class="empty">${icon(iconName)}<h3>${esc(title)}</h3>${sub ? `<p>${esc(sub)}</p>` : ''}</div>`;
}

function viewLibrary() {
  const list = filteredLibrary();
  const total = list.reduce((a, t) => a + (t.duration || 0), 0);
  const pls = state.playlists;
  return `
    <div class="view-head">
      <span class="title">${list.length} track${list.length === 1 ? '' : 's'} · ${fmtTime(total)}</span>
      <div class="btnrow">
        <select id="sortSelect" class="text" title="Sort">
          <option value="artist" ${state.sort === 'artist' ? 'selected' : ''}>Artist</option>
          <option value="title" ${state.sort === 'title' ? 'selected' : ''}>Title</option>
          <option value="recent" ${state.sort === 'recent' ? 'selected' : ''}>Recently added</option>
        </select>
        <button class="btn" data-action="import-files">${icon('upload')}Import files</button>
        <button class="btn" data-action="import-folder">${icon('folder')}Import folder</button>
        ${list.length ? `<button class="btn" data-action="shuffle-all">${icon('dice')}Shuffle all</button>` : ''}
      </div>
    </div>
    <div class="dropzone ${state.tracks.length ? 'compact' : ''}" id="dropzone">
      ${icon('upload')}
      <h3>Drop music or video here</h3>
      <p>MP3, M4A, FLAC, OGG, WAV, OPUS … and .lrc lyrics files. MP4/MOV/WebM videos are converted to MP3 automatically. Everything stays on your device.</p>
      <button class="btn primary" data-action="import-files">${icon('plus')}Choose files</button>
    </div>
    ${pls.length ? `<h3 style="margin:6px 0 10px">Playlists</h3>${pls.map((p) => `
      <div class="playlist-card" data-action="pl-open" data-id="${p.id}">
        <div class="t-cover">${icon('queue')}</div>
        <div class="grow"><div class="t-title ellipsis">${esc(p.name)}</div><div class="t-sub">${p.trackIds.length} track${p.trackIds.length === 1 ? '' : 's'}</div></div>
        <button class="icon-btn" data-action="pl-play-card" data-id="${p.id}" title="Play">${icon('play')}</button>
      </div>`).join('')}<div style="height:14px"></div>` : ''}
    <div class="tracklist">
      ${list.length ? list.map((t, i) => trackRow(t, i)).join('') : (state.tracks.length ? emptyBox('search', 'Nothing matches your search') : '')}
    </div>
    ${inlineYtSection()}`;
}

function stationCard(st) {
  const active = player.current?.kind === 'radio' && player.current.station.id === st.id;
  return `<div class="station ${active ? 'playing' : ''}">
    <div class="station-top">
      <div><div class="name">${esc(st.name)}</div><div class="genre">${esc(st.genre || 'Radio')}</div></div>
      ${active && player.playing ? '<span class="live-dot"></span>' : ''}
    </div>
    <div class="desc">${esc(st.desc || '')}</div>
    <div class="station-actions">
      <button class="btn" data-action="radio" data-id="${esc(st.id)}">${active && player.playing ? icon('pause') + 'Pause' : icon('play') + 'Listen'}</button>
      <button class="icon-btn" data-action="radioq" data-id="${esc(st.id)}" title="Add to queue">${icon('queue')}</button>
      ${st.custom ? `<button class="icon-btn" data-action="radiorm" data-id="${esc(st.id)}" title="Remove station">${icon('trash')}</button>` : ''}
    </div>
  </div>`;
}

function viewRadio() {
  const list = filteredStations();
  return `
    <div class="view-head"><span class="title">${list.length} free stations · no account needed</span></div>
    <form id="customStationForm" class="search-big">
      <input id="customStationName" placeholder="Station name (optional)">
      <input id="customStationUrl" placeholder="https://… stream URL (MP3/AAC)" required>
      <button class="btn" type="submit">${icon('plus')}Add station</button>
    </form>
    <div class="stations">${list.map(stationCard).join('')}</div>
    ${list.length ? '' : emptyBox('radio', 'No stations match', 'Try another search or add your own stream URL.')}`;
}

function ytCard(v) {
  const saved = state.ytFavs.some((f) => f.videoId === v.videoId);
  return `<div class="yt-card" data-action="ytplay" data-id="${esc(v.videoId)}">
    <div class="yt-thumb">
      <img src="${esc(v.thumb || thumbUrl(v.videoId))}" loading="lazy" alt="">
      <button class="yt-fav ${saved ? 'on' : ''}" data-action="ytfav" data-id="${esc(v.videoId)}" title="${saved ? 'Remove from saved' : 'Save to favorites'}">${icon(saved ? 'heart-fill' : 'heart')}</button>
    </div>
    <div class="yt-meta">
      <div class="yt-title">${esc(v.title)}</div>
      <div class="yt-chan">${esc(v.channel || '')}</div>
    </div>
  </div>`;
}

function findYtVideo(id) {
  return state.ytFavs.find((v) => v.videoId === id)
    || state.ytResults.find((v) => v.videoId === id)
    || state.ytInline.results.find((v) => v.videoId === id)
    || { videoId: id, title: 'YouTube video', channel: '' };
}

function toggleYtFav(id) {
  const i = state.ytFavs.findIndex((f) => f.videoId === id);
  if (i >= 0) {
    state.ytFavs.splice(i, 1);
    toast('Removed from saved.');
  } else {
    const v = findYtVideo(id);
    state.ytFavs.unshift({ videoId: id, title: v.title, channel: v.channel, thumb: v.thumb || thumbUrl(id), savedAt: Date.now() });
    toast('Saved to favorites.');
  }
  settings.set('ytFavs', state.ytFavs);
  render();
}

/* ---------- inline YouTube search under the library search ---------- */

function scheduleInlineYtSearch(raw) {
  clearTimeout(ytInlineTimer);
  const q = (raw || '').trim();
  if (q.length < 2) {
    state.ytInline = { query: q, results: [], loading: false, error: '' };
    return;
  }
  const cached = ytInlineCache.get(q.toLowerCase());
  if (cached) {
    state.ytInline = { query: q, results: cached, loading: false, error: '' };
    return;
  }
  state.ytInline = { query: q, results: [], loading: true, error: '' };
  ytInlineTimer = setTimeout(() => runInlineYtSearch(q), 550);
}

async function runInlineYtSearch(q) {
  const seq = ++ytInlineSeq;
  try {
    const results = state.ytKey ? await searchVideos(q, state.ytKey) : await searchVideosKeyless(q);
    if (seq !== ytInlineSeq || state.search.trim() !== q) return;
    ytInlineCache.set(q.toLowerCase(), results);
    if (ytInlineCache.size > 80) ytInlineCache.delete(ytInlineCache.keys().next().value);
    state.ytInline = { query: q, results, loading: false, error: '' };
    render();
  } catch (e) {
    if (seq !== ytInlineSeq || state.search.trim() !== q) return;
    state.ytInline = { query: q, results: [], loading: false, error: e.message };
    render();
  }
}

function inlineYtSection() {
  const s = state.ytInline;
  if (!s || (s.query || '').trim().length < 2) return '';
  let body;
  if (s.loading) body = `<div class="yt-inline-status">Searching YouTube…</div>`;
  else if (s.error) body = `<div class="yt-inline-status">${esc(s.error)}</div>`;
  else if (!s.results.length) body = `<div class="yt-inline-status">No YouTube results.</div>`;
  else body = `<div class="yt-results">${s.results.slice(0, 8).map(ytCard).join('')}</div>`;
  return `<div class="yt-inline">
    <div class="yt-inline-head">${icon('youtube')}<h3>From YouTube</h3><span class="muted">for “${esc(s.query)}”</span></div>
    ${body}
  </div>`;
}

function viewYoutube() {
  const keyRow = state.ytKey
    ? `<p class="hint" style="margin:-6px 0 14px">Using your own YouTube API key. <button class="linklike" data-action="yt-key-remove">Remove key</button></p>`
    : `<div class="yt-keyless">
        ${icon('youtube')}
        <input id="ytKeyInput" class="text" placeholder="Optional: your YouTube API key" autocomplete="off">
        <button class="btn" data-action="yt-key-save">Save key</button>
      </div>`;
  return `
    <div class="view-head"><span class="title">Official YouTube player</span></div>
    <div class="search-big">
      <input id="ytSearchInput" placeholder="Search YouTube…" value="${esc(state.ytQuery)}">
      <button class="btn primary" data-action="yt-search">${icon('search')}Search</button>
    </div>
    ${keyRow}
    <div class="yt-results" id="ytResults">${state.ytResults.map(ytCard).join('')}</div>
    ${state.ytSearched && !state.ytResults.length ? emptyBox('search', 'No results') : ''}
    <div class="search-big" style="margin-top:18px">
      <input id="ytLinkInput" placeholder="Or paste a YouTube link / video ID…">
      <button class="btn" data-action="yt-link">${icon('play')}Play link</button>
    </div>
    <div class="yt-now">${icon('youtube')} <span id="ytNow">${player.current?.kind === 'youtube' ? 'Playing: ' + esc(itemTitle(player.current)) : 'Nothing from YouTube is playing.'}</span></div>
    ${isIOS() ? '<p class="ios-note">iPhone: YouTube videos pause when the screen locks or you switch apps. Imported songs and radio keep playing with the screen locked.</p>' : ''}`;
}

function viewFavorites() {
  const list = sortedTracks(state.tracks.filter((t) => state.favorites.has(t.id)));
  const ytFavs = state.ytFavs;
  return `
    <div class="view-head"><span class="title">${list.length} favorite${list.length === 1 ? '' : 's'}${ytFavs.length ? ` · ${ytFavs.length} saved from YouTube` : ''}</span>
      ${list.length ? `<div class="btnrow"><button class="btn" data-action="fav-play">${icon('play')}Play all</button></div>` : ''}
    </div>
    ${list.length ? `<div class="tracklist">${list.map((t, i) => trackRow(t, i)).join('')}</div>` : (ytFavs.length ? '' : emptyBox('heart', 'No favorites yet', 'Tap the heart on any track.'))}
    ${ytFavs.length ? `<div class="yt-inline">
      <div class="yt-inline-head">${icon('youtube')}<h3>Saved from YouTube</h3></div>
      <div class="yt-results">${ytFavs.map(ytCard).join('')}</div>
    </div>` : ''}
    ${inlineYtSection()}`;
}

function viewPlaylist() {
  const pl = playlistById(state.playlistId);
  if (!pl) return emptyBox('queue', 'Playlist not found');
  const tracks = playlistTracks(pl);
  return `
    <div class="view-head">
      <div>
        <h2>${esc(pl.name)}</h2>
        <span class="title">${tracks.length} track${tracks.length === 1 ? '' : 's'}</span>
      </div>
      <div class="btnrow">
        <button class="btn primary" data-action="pl-play">${icon('play')}Play</button>
        <button class="btn" data-action="pl-queue">${icon('queue')}Queue</button>
        <button class="btn" data-action="pl-download">${icon('download')}Download</button>
        <button class="btn" data-action="pl-rename">Rename</button>
        <button class="btn danger" data-action="pl-del">${icon('trash')}Delete</button>
      </div>
    </div>
    <div class="tracklist">${tracks.length ? tracks.map((t, i) => trackRow(t, i, 'playlist')).join('') : emptyBox('queue', 'Empty playlist', 'Add tracks with the + button in your library.')}</div>
    ${inlineYtSection()}`;
}

/* ---------- Free Music (Internet Archive: Free Music Archive + Netlabels) ---------- */

function licenseShort(url) {
  const s = String(url || '');
  const m = s.match(/licenses\/([a-z-]+)\/(\d\.\d)/i);
  if (m) return `CC ${m[1].toUpperCase()} ${m[2]}`;
  if (/publicdomain/i.test(s)) return 'Public Domain';
  return 'Creative Commons';
}

function freeCard(item) {
  return `<div class="free-card" data-action="free-open" data-id="${esc(item.identifier)}">
    <div class="free-thumb">
      <span class="free-thumb-ic">${icon('disc')}</span>
      <img src="${esc(item.thumb)}" loading="lazy" alt="" onerror="this.remove()">
    </div>
    <div class="free-meta">
      <div class="free-title">${esc(item.title)}</div>
      <div class="free-sub">${esc(item.creator || 'Various')}${item.year ? ' · ' + esc(item.year) : ''}</div>
    </div>
  </div>`;
}

function freeTrackRow(t, i) {
  const cur = player.current?.kind === 'remote' && player.current.id === t.id;
  return `<div class="track free-track ${cur ? 'playing' : ''}" data-action="free-play" data-i="${i}">
    <span class="idx">${cur ? icon('eq') : i + 1}</span>
    <div class="t-cover">${icon('music')}</div>
    <div class="t-main">
      <div class="t-title ellipsis">${esc(t.title)}</div>
      <div class="t-sub ellipsis">${esc(t.artist || 'Free Music')}</div>
    </div>
    <span class="t-dur">${t.length ? fmtTime(t.length) : fmtBytes(t.size)}</span>
    <div class="t-actions">
      <button class="icon-btn" data-action="free-play" data-i="${i}" title="Play">${icon('play')}</button>
      <button class="icon-btn" data-action="free-download" data-i="${i}" title="Download MP3">${icon('download')}</button>
    </div>
  </div>`;
}

function freeTabs(active) {
  return `<div class="seg-tabs" role="tablist">
    <button class="seg ${active === 'archive' ? 'on' : ''}" data-action="free-tab" data-tab="archive">Free Music Archive</button>
    <button class="seg ${active === 'community' ? 'on' : ''}" data-action="free-tab" data-tab="community">Community</button>
  </div>`;
}

function commTrackRow(t, i) {
  const cur = player.current?.kind === 'remote' && player.current.id === t.id;
  return `<div class="track comm-track ${cur ? 'playing' : ''}" data-action="comm-play" data-i="${i}">
    <span class="idx">${cur ? icon('eq') : i + 1}</span>
    <div class="t-cover">${icon('music')}</div>
    <div class="t-main">
      <div class="t-title ellipsis">${esc(t.title)}</div>
      <div class="t-sub ellipsis">${esc(t.artist)} · ${esc(t.license)}</div>
    </div>
    <div class="t-actions">
      <button class="icon-btn" data-action="comm-play" data-i="${i}" title="Play">${icon('play')}</button>
      <button class="icon-btn" data-action="comm-download" data-i="${i}" title="Download">${icon('download')}</button>
    </div>
  </div>`;
}

function viewCommunity() {
  const c = state.community;
  const d = state.commDraft;
  return `
    ${freeTabs('community')}
    <div class="view-head"><span class="title">${c.tracks.length} community track${c.tracks.length === 1 ? '' : 's'} · shared by listeners, reviewed before publishing</span></div>
    ${c.loading ? '<div class="yt-inline-status">Loading community music…</div>' : ''}
    ${c.error ? `<div class="yt-inline-status">${esc(c.error)}</div>` : ''}
    ${!c.loading && !c.error && c.loaded && !c.tracks.length ? emptyBox('disc', 'No community tracks yet', 'Be the first to share a song - use the form below.') : ''}
    <div class="tracklist">${c.tracks.map((t, i) => commTrackRow(t, i)).join('')}</div>
    <div class="settings-card comm-upload" id="commUpload">
      <h3>Upload your music</h3>
      <p>Share a song with the TuneBox community. Only upload music you created yourself or are allowed to share under a free license. Every submission is reviewed by a maintainer before it appears here.</p>
      <div class="comm-grid">
        <label class="comm-field"><span>Audio file (MP3 preferred, max 25 MB)</span>
          <input type="file" id="commFile" accept="audio/*,.mp3,.m4a,.ogg,.wav,.flac">
          <small id="commFileName">${d.fileName ? esc(d.fileName) : 'No file selected'}</small>
        </label>
        <label class="comm-field"><span>Title *</span>
          <input class="text" id="commTitle" value="${esc(d.title)}" placeholder="Song title" autocomplete="off">
        </label>
        <label class="comm-field"><span>Artist *</span>
          <input class="text" id="commArtist" value="${esc(d.artist)}" placeholder="Your artist name" autocomplete="off">
        </label>
        <label class="comm-field"><span>License *</span>
          <select class="text" id="commLicense">${LICENSES.map((l) => `<option ${d.license === l ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select>
        </label>
        <label class="comm-field"><span>Link to you (optional)</span>
          <input class="text" id="commLink" value="${esc(d.link)}" placeholder="https://…" autocomplete="off" inputmode="url">
        </label>
        <label class="comm-field"><span>Or link to the audio file (optional)</span>
          <input class="text" id="commFileLink" value="${esc(d.fileLink)}" placeholder="https://…" autocomplete="off" inputmode="url">
        </label>
      </div>
      <label class="comm-check"><input type="checkbox" id="commRights" ${d.rights ? 'checked' : ''}><span>I created this track or have permission from the rights holder to share it under this license.</span></label>
      <div class="row" style="margin-top:14px">
        <span class="muted">Continues on GitHub, where you attach the file and send it for review.</span>
        <button class="btn primary" data-action="comm-submit">${icon('upload')}Continue on GitHub…</button>
      </div>
    </div>`;
}

async function loadCommunity() {
  const c = state.community;
  c.loading = true;
  c.error = '';
  render();
  try {
    c.tracks = await loadCommunityTracks();
    c.loaded = true;
    c.loading = false;
  } catch (e) {
    c.loading = false;
    c.error = e.message || 'Could not load community music.';
  }
  if (state.view === 'free' && state.free.tab === 'community') render();
}

function submitCommunityUpload() {
  const d = state.commDraft;
  const fileLink = d.fileLink.trim();
  if (!d.file && !fileLink) return toast('Choose an audio file first.');
  if (d.file && d.file.size > 25 * 1024 * 1024) return toast('File is larger than 25 MB - use an MP3 or paste a link to the file instead.');
  if (!d.title.trim() || !d.artist.trim()) return toast('Please enter title and artist.');
  if (!d.rights) return toast('Please confirm that you have the rights to share this track.');
  const url = buildSubmissionUrl({ title: d.title.trim(), artist: d.artist.trim(), license: d.license, link: d.link.trim(), fileLink });
  window.open(url, '_blank', 'noopener');
  toast('GitHub opened - attach your file and submit the issue.');
}

function viewFree() {
  const f = state.free;
  if (f.tab === 'community') return viewCommunity();
  if (f.opened) {
    const item = f.opened;
    return `
      ${freeTabs('archive')}
      <div class="view-head">
        <div class="free-head-left">
          <button class="icon-btn" data-action="free-back" title="Back to Free Music">${icon('prev')}</button>
          <img class="free-cover" src="${esc(item.thumb)}" alt="" loading="lazy" onerror="this.remove()">
          <div style="min-width:0">
            <h2 class="ellipsis">${esc(item.title)}</h2>
            <span class="title ellipsis">${esc(item.creator || 'Various')}${item.license ? ' · ' + esc(licenseShort(item.license)) : ''}</span>
          </div>
        </div>
      </div>
      ${f.tracksLoading ? '<div class="yt-inline-status">Loading tracks…</div>' : ''}
      ${f.tracksError ? `<div class="yt-inline-status">${esc(f.tracksError)}</div>` : ''}
      ${!f.tracksLoading && !f.tracksError && !f.tracks.length ? emptyBox('music', 'No MP3 tracks in this album') : ''}
      <div class="tracklist">${f.tracks.map((t, i) => freeTrackRow(t, i)).join('')}</div>`;
  }
  return `
    ${freeTabs('archive')}
    <div class="view-head"><span class="title">Creative Commons music from the Free Music Archive &amp; Netlabels · free to stream and download</span></div>
    <form id="freeSearchForm" class="search-big">
      <input id="freeSearchInput" placeholder="Search free music (artist, genre, mood)…" value="${esc(f.query)}" autocomplete="off">
      <button class="btn primary" type="submit">${icon('search')}Search</button>
    </form>
    ${f.loading ? '<div class="yt-inline-status">Searching free music…</div>' : ''}
    ${f.error ? `<div class="yt-inline-status">${esc(f.error)}</div>` : ''}
    ${!f.loading && !f.error && f.loaded && !f.results.length ? emptyBox('disc', 'Nothing found', 'Try another artist, genre or mood.') : ''}
    <div class="free-grid">${f.results.map(freeCard).join('')}</div>`;
}

async function openFreeItem(item) {
  state.free.opened = item;
  state.free.tracks = [];
  state.free.tracksError = '';
  state.free.tracksLoading = true;
  render();
  try {
    const data = await getFreeItem(item.identifier, item);
    if (state.free.opened !== item) return;
    state.free.opened = { ...item, title: data.title, creator: data.creator, license: data.license, thumb: data.thumb };
    state.free.tracks = data.tracks;
    state.free.tracksLoading = false;
    render();
  } catch (e) {
    if (state.free.opened !== item) return;
    state.free.tracksLoading = false;
    state.free.tracksError = e.message || 'Could not load this album.';
    render();
  }
}

async function runFreeSearch(query) {
  state.free.query = query;
  state.free.loading = true;
  state.free.error = '';
  state.free.opened = null;
  state.free.tracks = [];
  render();
  try {
    state.free.results = await searchFreeMusic(query);
    state.free.loaded = true;
    state.free.loading = false;
    state.free.error = '';
  } catch (e) {
    state.free.loading = false;
    state.free.error = e.message || 'Search failed.';
  }
  if (state.view === 'free') render();
}

async function refreshStorage() {
  const est = await storageEstimate();
  const bar = $('#storageBar');
  const label = $('#storageLabel');
  if (!bar || !label) return;
  if (!est) { label.textContent = 'Storage information is not available in this browser.'; return; }
  const pct = est.quota ? Math.min(100, (est.usage / est.quota) * 100) : 0;
  bar.firstElementChild.style.width = pct.toFixed(1) + '%';
  label.textContent = `${fmtBytes(est.usage)} used of ~${fmtBytes(est.quota)} available to this app · ${state.tracks.length} tracks stored`;
}

function viewSettings() {
  return `
    <div class="settings-grid">
      <div class="settings-card">
        <h3>Storage</h3>
        <div class="storage-bar" id="storageBar"><div></div></div>
        <p id="storageLabel">Checking…</p>
        <div class="row" style="margin-top:12px">
          <span>Remove all imported tracks</span>
          <button class="btn danger" data-action="settings-clear-lib">${icon('trash')}Clear library</button>
        </div>
        <div class="row">
          <span>Remove all playlists</span>
          <button class="btn danger" data-action="settings-clear-pl">${icon('trash')}Clear playlists</button>
        </div>
      </div>
      ${state.ytKey ? `<div class="settings-card">
        <h3>YouTube</h3>
        <div class="row">
          <span>API key saved on this device</span>
          <button class="btn" data-action="yt-key-remove">Remove key</button>
        </div>
      </div>` : ''}
      <div class="settings-card">
        <h3>About TuneBox</h3>
        <p>Your private music player. No accounts, no tracking, no ads.</p>
        <p>Local music is stored in your browser (IndexedDB) and plays offline. Radio needs internet; YouTube needs internet.</p>
        <p>Keyboard: <kbd>Space</kbd> play/pause · <kbd>←</kbd>/<kbd>→</kbd> seek · <kbd>↑</kbd>/<kbd>↓</kbd> volume · <kbd>N</kbd>/<kbd>P</kbd> next/previous · <kbd>/</kbd> search</p>
        <div class="row">
          <span>TuneBox v${APP_VERSION}</span>
          <button class="btn" data-action="check-update">${icon('repeat')}Check for updates</button>
        </div>
      </div>
    </div>`;
}

function viewCustomize() {
  const accentHex = parseHex(state.accent) ? state.accent : '#e5a44a';
  return `
    <div class="settings-grid">
      <div class="settings-card">
        <h3>Accent color</h3>
        <p>Colors the buttons, highlights and glow across the app.</p>
        <div class="swatches">
          ${ACCENTS.map((a) => `<button class="swatch ${state.accent.toLowerCase() === a.hex ? 'on' : ''}" data-action="accent" data-hex="${a.hex}" style="--sw:${a.hex}" title="${a.label}" aria-label="${a.label}"></button>`).join('')}
        </div>
        <div class="row">
          <span>Custom color</span>
          <input type="color" id="accentPicker" value="${accentHex}" aria-label="Custom accent color">
        </div>
      </div>
      <div class="settings-card">
        <h3>Theme</h3>
        <div class="theme-opts">
          ${THEMES.map((t) => `<button class="theme-card ${state.theme === t.id ? 'on' : ''}" data-action="theme" data-theme-id="${t.id}">
            <span class="theme-prev prev-${t.id}"><i></i><b></b><b></b></span>
            <span>${t.label}</span>
          </button>`).join('')}
        </div>
      </div>
      <div class="settings-card">
        <h3>App icon</h3>
        <p>Used for the home-screen / desktop icon and the TuneBox logo.</p>
        <div class="icon-grid">
          ${ICON_STYLES.map((s) => `<button class="icon-card ${state.appIcon === s.id ? 'on' : ''}" data-action="appicon" data-style="${s.id}">
            <img src="icons/${s.id}-180.png" alt="" loading="lazy">
            <span>${s.label}</span>
          </button>`).join('')}
        </div>
        <div class="icon-share">
          <p class="hint">iPhone / iPad: iOS saves the Home Screen icon when the app is added and can't change an installed icon by itself. To apply this icon: delete TuneBox from your Home Screen, open this link in Safari, then Share → Add to Home Screen.</p>
          <div class="linkcopy">
            <input id="iconLinkInput" class="text" readonly value="${esc(iconShareLink())}" aria-label="Home Screen link for the selected icon">
            <button class="btn" data-action="copy-icon-link">Copy link</button>
          </div>
        </div>
      </div>
    </div>`;
}

function viewHtml() {
  switch (state.view) {
    case 'radio': return viewRadio();
    case 'youtube': return viewYoutube();
    case 'free': return viewFree();
    case 'favorites': return viewFavorites();
    case 'customize': return viewCustomize();
    case 'settings': return viewSettings();
    case 'playlist': return viewPlaylist();
    default: return viewLibrary();
  }
}

const VIEW_TITLES = { library: 'Library', radio: 'Radio', youtube: 'YouTube', free: 'Free Music', favorites: 'Favorites', customize: 'Customize', settings: 'Settings', playlist: 'Playlist' };

function render() {
  $('#viewTitle').textContent = VIEW_TITLES[state.view] || 'TuneBox';
  const showSearch = ['library', 'radio', 'favorites', 'playlist'].includes(state.view);
  $('#searchWrap').classList.toggle('hidden', !showSearch);
  $('#searchInput').placeholder = state.view === 'radio' ? 'Search stations…' : 'Search your library…';
  $('#ytDock').classList.toggle('offscreen', state.view !== 'youtube');
  if (!yt.player) {
    $('#ytHost').innerHTML = `<div class="yt-placeholder">${icon('youtube')}<span>Search or paste a link to start a video</span></div>`;
  }
  const view = $('#view');
  view.dataset.view = state.view;
  view.innerHTML = viewHtml();
  bindView();
  if (state.view === 'settings') refreshStorage();
}

function bindView() {
  const sort = $('#sortSelect');
  if (sort) sort.onchange = () => { state.sort = sort.value; settings.set('sort', state.sort); render(); };

  const ytSearch = $('#ytSearchInput');
  if (ytSearch) {
    ytSearch.onkeydown = (e) => { if (e.key === 'Enter') doYtSearch(); };
    ytSearch.oninput = () => { state.ytQuery = ytSearch.value; scheduleYtLiveSearch(); };
  }
  const ytLink = $('#ytLinkInput');
  if (ytLink) ytLink.onkeydown = (e) => { if (e.key === 'Enter') playYtLink(); };
  const ytKey = $('#ytKeyInput');
  if (ytKey) ytKey.onkeydown = (e) => { if (e.key === 'Enter') saveYtKey(); };

  const picker = $('#accentPicker');
  if (picker) {
    picker.oninput = () => {
      state.accent = picker.value;
      settings.set('accent', picker.value);
      applyAccent(picker.value);
      $$('#view .swatch').forEach((b) => b.classList.remove('on'));
    };
    picker.onchange = () => render();
  }

  const freeForm = $('#freeSearchForm');
  if (freeForm) {
    freeForm.onsubmit = (e) => {
      e.preventDefault();
      const q = $('#freeSearchInput').value.trim();
      state.free.query = q;
      runFreeSearch(q);
    };
  }

  if ($('#commUpload')) {
    const bindText = (id, key) => {
      const el = $('#' + id);
      if (el) el.addEventListener('input', () => { state.commDraft[key] = el.value; });
    };
    bindText('commTitle', 'title');
    bindText('commArtist', 'artist');
    bindText('commLink', 'link');
    bindText('commFileLink', 'fileLink');
    const lic = $('#commLicense');
    if (lic) lic.addEventListener('change', () => { state.commDraft.license = lic.value; });
    const rights = $('#commRights');
    if (rights) rights.addEventListener('change', () => { state.commDraft.rights = rights.checked; });
    const fileInput = $('#commFile');
    if (fileInput) {
      fileInput.addEventListener('change', () => {
        const f = fileInput.files && fileInput.files[0];
        state.commDraft.file = f || null;
        state.commDraft.fileName = f ? f.name : '';
        const lbl = $('#commFileName');
        if (lbl) lbl.textContent = f ? `${f.name} (${fmtBytes(f.size)})` : 'No file selected';
        if (f && !state.commDraft.title) {
          const guess = f.name.replace(/\.[^.]+$/, '').replace(/_/g, ' ').trim();
          state.commDraft.title = guess;
          const ti = $('#commTitle');
          if (ti) ti.value = guess;
        }
      });
    }
  }

  const form = $('#customStationForm');
  if (form) {
    form.onsubmit = (e) => {
      e.preventDefault();
      const name = $('#customStationName').value.trim();
      const url = $('#customStationUrl').value.trim();
      if (!/^https?:\/\//i.test(url)) return toast('Enter a stream URL starting with http(s)://');
      let host = url;
      try { host = new URL(url).hostname; } catch { /* ignore */ }
      state.customStations.push({ id: 'custom:' + Date.now(), name: name || host, genre: 'Custom', desc: host, url });
      settings.set('customStations', state.customStations);
      render();
      toast('Station added.');
    };
  }
}

/* ================= nav ================= */

function renderNav() {
  $$('#mainNav > .navbtn').forEach((b) => {
    b.classList.toggle('active', b.dataset.view === state.view);
  });
  const plNav = $('#playlistNav');
  plNav.innerHTML = state.playlists.map((p) => `
    <button class="navbtn ${state.view === 'playlist' && state.playlistId === p.id ? 'active' : ''}" data-playlist="${p.id}">
      ${icon('queue')}<span class="ellipsis">${esc(p.name)}</span>
    </button>`).join('');
  plNav.querySelectorAll('[data-playlist]').forEach((b) => {
    b.onclick = () => setView('playlist', Number(b.dataset.playlist));
  });
}

function setView(view, playlistId = null) {
  state.view = view;
  state.playlistId = playlistId;
  state.search = '';
  state.ytInline = { query: '', results: [], loading: false, error: '' };
  clearTimeout(ytInlineTimer);
  ytInlineSeq++;
  $('#searchInput').value = '';
  renderNav();
  render();
  if (view === 'free') {
    if (state.free.tab === 'community') {
      if (!state.community.loaded && !state.community.loading) loadCommunity();
    } else if (!state.free.loaded && !state.free.loading) {
      runFreeSearch(state.free.query);
    }
  }
}

/* ================= actions ================= */

async function deleteTrackById(id) {
  const track = state.tracks.find((t) => t.id === id);
  if (!track) return;
  if (!confirm(`Delete “${track.title}” from your library?`)) return;
  for (const pl of state.playlists) {
    if (pl.trackIds.includes(id)) {
      pl.trackIds = pl.trackIds.filter((x) => x !== id);
      await putPlaylist(pl);
    }
  }
  for (let i = player.queue.length - 1; i >= 0; i--) {
    const it = player.queue[i];
    if (it.kind === 'local' && it.track.id === id) player.removeAt(i);
  }
  await deleteTrack(id);
  state.tracks = state.tracks.filter((t) => t.id !== id);
  state.favorites.delete(id);
  saveFavorites();
  if (coverCache.has(id)) { URL.revokeObjectURL(coverCache.get(id)); coverCache.delete(id); }
  render();
}

async function toggleFavorite(id) {
  if (state.favorites.has(id)) state.favorites.delete(id);
  else state.favorites.add(id);
  saveFavorites();
  if (state.view === 'favorites') render();
  else {
    const btn = $(`#view [data-action="fav"][data-id="${id}"]`);
    if (btn) {
      const on = state.favorites.has(id);
      btn.innerHTML = icon(on ? 'heart-fill' : 'heart');
    }
    updateFavBtn();
  }
  renderNav();
}

async function doYtSearch() {
  const q = (state.ytQuery || '').trim();
  if (!q) return;
  toast(state.ytKey ? 'Searching YouTube…' : 'Searching via community mirror…');
  try {
    state.ytResults = state.ytKey ? await searchVideos(q, state.ytKey) : await searchVideosKeyless(q);
    state.ytSearched = true;
    ytInlineCache.set(q.toLowerCase(), state.ytResults);
    if (state.view === 'youtube') render();
  } catch (e) {
    toast(e.message);
  }
}

/* Live preview: as you type in the YouTube search, results update in place (input keeps focus). */
let ytLiveTimer = null;
let ytLiveSeq = 0;

function scheduleYtLiveSearch() {
  clearTimeout(ytLiveTimer);
  if (state.ytQuery.trim().length < 2) return;
  ytLiveTimer = setTimeout(runYtLiveSearch, 550);
}

async function runYtLiveSearch() {
  const q = state.ytQuery.trim();
  const box = $('#ytResults');
  if (q.length < 2 || !box) return;
  const seq = ++ytLiveSeq;
  const cached = ytInlineCache.get(q.toLowerCase());
  if (cached) {
    state.ytResults = cached;
    state.ytSearched = true;
    box.innerHTML = cached.length ? cached.map(ytCard).join('') : '';
    return;
  }
  box.innerHTML = `<div class="yt-inline-status">Searching YouTube…</div>`;
  try {
    const results = state.ytKey ? await searchVideos(q, state.ytKey) : await searchVideosKeyless(q);
    if (seq !== ytLiveSeq) return;
    state.ytResults = results;
    state.ytSearched = true;
    ytInlineCache.set(q.toLowerCase(), results);
    if (ytInlineCache.size > 80) ytInlineCache.delete(ytInlineCache.keys().next().value);
    const el = $('#ytResults');
    if (el) el.innerHTML = results.length ? results.map(ytCard).join('') : `<div class="yt-inline-status">No results.</div>`;
  } catch (e) {
    if (seq !== ytLiveSeq) return;
    const el = $('#ytResults');
    if (el) el.innerHTML = `<div class="yt-inline-status">${esc(e.message)}</div>`;
  }
}

async function playYtLink() {
  const input = $('#ytLinkInput');
  const id = parseVideoId(input?.value || '');
  if (!id) return toast('That does not look like a YouTube link.');
  let title = 'YouTube video';
  let channel = '';
  try {
    const r = await fetch(`https://www.youtube.com/oembed?url=${encodeURIComponent('https://www.youtube.com/watch?v=' + id)}&format=json`);
    if (r.ok) { const j = await r.json(); title = j.title || title; channel = j.author_name || ''; }
  } catch { /* ignore */ }
  player.playList([youtubeItem({ videoId: id, title, channel })]);
  if (input) input.value = '';
}

function saveYtKey() {
  const input = $('#ytKeyInput');
  const key = input?.value.trim();
  if (!key) return toast('Paste your API key first.');
  state.ytKey = key;
  settings.set('ytKey', key);
  render();
  toast('YouTube key saved on this device.');
}

function playTrackFromList(track, list) {
  const items = list.map(localItem);
  const idx = list.findIndex((t) => t.id === track.id);
  player.playList(items, idx);
}

async function handleViewAction(action, el, e = null) {
  const idAttr = el.dataset.id;
  const id = idAttr != null && /^\d+$/.test(idAttr) ? Number(idAttr) : idAttr;

  switch (action) {
    case 'menu': {
      const track = state.tracks.find((t) => t.id === id);
      if (!track) return;
      trackMenu(track, e?.clientX ?? innerWidth / 2, e?.clientY ?? innerHeight / 2, state.view === 'playlist' ? 'playlist' : 'library');
      break;
    }
    case 'queue': {
      const track = state.tracks.find((t) => t.id === id);
      if (track) { player.enqueue([localItem(track)]); toast('Added to queue.'); }
      break;
    }
    case 'fav':
      await toggleFavorite(id);
      break;
    case 'addpl':
      playlistPicker(id);
      break;
    case 'del':
      await deleteTrackById(id);
      break;
    case 'save': {
      const track = state.tracks.find((t) => t.id === id);
      if (!track) return;
      saveFileToDisk(track.file, track.fileName || `${track.title}.mp3`);
      toast(`Downloading “${track.title}”…`);
      break;
    }
    case 'pl-download': {
      const tracks = playlistTracks(playlistById(state.playlistId));
      if (!tracks.length) return toast('Playlist is empty.');
      if (!confirm(`Download ${tracks.length} file${tracks.length === 1 ? '' : 's'} to your device?`)) return;
      for (const t of tracks) {
        saveFileToDisk(t.file, t.fileName || `${t.title}.mp3`);
        await new Promise((r) => setTimeout(r, 600));
      }
      toast('Downloads started.');
      break;
    }
    case 'unpl': {
      const pl = playlistById(state.playlistId);
      if (!pl) return;
      pl.trackIds = pl.trackIds.filter((x) => x !== id);
      await putPlaylist(pl);
      render();
      break;
    }
    case 'plup': case 'pldown': {
      const pl = playlistById(state.playlistId);
      if (!pl) return;
      const i = pl.trackIds.indexOf(id);
      const j = action === 'plup' ? i - 1 : i + 1;
      if (i < 0 || j < 0 || j >= pl.trackIds.length) return;
      [pl.trackIds[i], pl.trackIds[j]] = [pl.trackIds[j], pl.trackIds[i]];
      await putPlaylist(pl);
      render();
      break;
    }
    case 'radio': {
      const st = allStations().find((s) => s.id === id);
      if (!st) return;
      if (player.current?.kind === 'radio' && player.current.station.id === st.id) {
        player.toggle();
      } else {
        const list = filteredStations();
        player.playList(list.map(radioItem), Math.max(0, list.findIndex((s) => s.id === st.id)));
      }
      render();
      break;
    }
    case 'radioq': {
      const st = allStations().find((s) => s.id === id);
      if (st) { player.enqueue([radioItem(st)]); toast('Added to queue.'); }
      break;
    }
    case 'radiorm': {
      state.customStations = state.customStations.filter((s) => s.id !== id);
      settings.set('customStations', state.customStations);
      render();
      break;
    }
    case 'ytplay': {
      player.playList([youtubeItem(findYtVideo(id))]);
      // Always show the player: especially on iPhone the video needs to be on-screen to start / be tapped.
      if (state.view !== 'youtube') setView('youtube');
      else render();
      break;
    }
    case 'ytfav': {
      toggleYtFav(id);
      break;
    }
    case 'yt-search': doYtSearch(); break;
    case 'yt-link': playYtLink(); break;
    case 'yt-key-save': saveYtKey(); break;
    case 'yt-key-remove':
      state.ytKey = '';
      settings.del('ytKey');
      render();
      toast('YouTube key removed.');
      break;
    case 'import-files': importViaInput(false); break;
    case 'import-folder': importViaInput(true); break;
    case 'shuffle-all': {
      const list = filteredLibrary();
      if (!list.length) return;
      const items = list.map(localItem);
      for (let i = items.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [items[i], items[j]] = [items[j], items[i]]; }
      player.playList(items, 0);
      break;
    }
    case 'pl-open': setView('playlist', Number(id)); break;
    case 'pl-play-card': {
      const pl = playlistById(Number(id));
      const tracks = playlistTracks(pl);
      if (tracks.length) player.playList(tracks.map(localItem), 0);
      break;
    }
    case 'pl-play': {
      const tracks = playlistTracks(playlistById(state.playlistId));
      if (tracks.length) player.playList(tracks.map(localItem), 0);
      break;
    }
    case 'pl-queue': {
      const tracks = playlistTracks(playlistById(state.playlistId));
      if (tracks.length) { player.enqueue(tracks.map(localItem)); toast(`Queued ${tracks.length} track(s).`); }
      break;
    }
    case 'pl-rename': {
      const pl = playlistById(state.playlistId);
      if (!pl) return;
      const name = await promptModal('Rename playlist', pl.name);
      if (!name) return;
      pl.name = name;
      await putPlaylist(pl);
      renderNav();
      render();
      break;
    }
    case 'pl-del': {
      const pl = playlistById(state.playlistId);
      if (!pl) return;
      if (!confirm(`Delete playlist “${pl.name}”?`)) return;
      await deletePlaylist(pl.id);
      state.playlists = state.playlists.filter((p) => p.id !== pl.id);
      renderNav();
      setView('library');
      break;
    }
    case 'fav-play': {
      const list = sortedTracks(state.tracks.filter((t) => state.favorites.has(t.id)));
      if (list.length) player.playList(list.map(localItem), 0);
      break;
    }
    case 'accent': {
      state.accent = el.dataset.hex;
      settings.set('accent', state.accent);
      applyAccent(state.accent);
      render();
      break;
    }
    case 'theme': {
      state.theme = el.dataset.themeId;
      settings.set('theme', state.theme);
      applyCustomization();
      render();
      break;
    }
    case 'appicon': {
      state.appIcon = el.dataset.style;
      settings.set('appIcon', state.appIcon);
      applyAppIcon(state.appIcon);
      render();
      toast('Icon updated.');
      break;
    }
    case 'copy-icon-link': {
      const inp = $('#iconLinkInput');
      const url = inp?.value || iconShareLink();
      try {
        await navigator.clipboard.writeText(url);
        toast('Link copied. Open it in Safari, then Add to Home Screen.');
      } catch {
        inp?.focus();
        inp?.select();
        toast('Link selected - copy it, then open it in Safari.');
      }
      break;
    }
    case 'free-tab': {
      const tab = el.dataset.tab === 'community' ? 'community' : 'archive';
      state.free.tab = tab;
      render();
      if (tab === 'community') {
        if (!state.community.loaded && !state.community.loading) loadCommunity();
      } else if (!state.free.loaded && !state.free.loading) {
        runFreeSearch(state.free.query);
      }
      break;
    }
    case 'comm-play': {
      const i = Number(el.dataset.i);
      const track = state.community.tracks[i];
      if (!track) break;
      player.playList(state.community.tracks.map(remoteItem), i);
      break;
    }
    case 'comm-download': {
      const track = state.community.tracks[Number(el.dataset.i)];
      if (!track) break;
      toast(`Downloading “${track.title}”…`);
      fetch(track.url)
        .then((r) => { if (!r.ok) throw new Error(`Download failed (${r.status}).`); return r.blob(); })
        .then((blob) => saveFileToDisk(blob, track.fileName || 'track.mp3'))
        .catch((err) => toast(err.message || 'Download failed.'));
      break;
    }
    case 'comm-submit':
      submitCommunityUpload();
      break;
    case 'free-open': {
      const item = state.free.results.find((r) => r.identifier === id);
      if (item) openFreeItem(item);
      break;
    }
    case 'free-back': {
      state.free.opened = null;
      state.free.tracks = [];
      state.free.tracksError = '';
      state.free.tracksLoading = false;
      render();
      break;
    }
    case 'free-play': {
      const i = Number(el.dataset.i);
      const track = state.free.tracks[i];
      if (!track) break;
      player.playList(state.free.tracks.map(remoteItem), i);
      break;
    }
    case 'free-download': {
      const track = state.free.tracks[Number(el.dataset.i)];
      if (!track) break;
      toast(`Downloading “${track.title}”…`);
      fetchFreeAudio(track)
        .then((blob) => {
          let fname = String(track.name || 'track.mp3').split('/').pop();
          if (!/\.mp3$/i.test(fname)) fname += '.mp3';
          saveFileToDisk(blob, fname);
        })
        .catch((err) => toast(err.message || 'Download failed.'));
      break;
    }
    case 'check-update':
      checkForUpdates();
      break;
    case 'settings-clear-lib':
      if (!confirm('Remove ALL imported tracks? This cannot be undone.')) return;
      await clearTracks();
      for (const url of coverCache.values()) URL.revokeObjectURL(url);
      coverCache.clear();
      state.tracks = [];
      state.favorites.clear();
      saveFavorites();
      player.clearQueue();
      render();
      break;
    case 'settings-clear-pl':
      if (!confirm('Remove ALL playlists? This cannot be undone.')) return;
      await clearPlaylists();
      state.playlists = [];
      renderNav();
      render();
      break;
    default:
      break;
  }
}

/* ================= player bar ================= */

function setPlayIcon(playing) {
  $('#btnPlay use').setAttribute('href', playing ? '#i-pause' : '#i-play');
}

function updateFavBtn() {
  const favBtn = $('#btnFav');
  const it = player.current;
  if (!it || it.kind !== 'local') { favBtn.classList.add('hidden'); return; }
  const on = state.favorites.has(it.track.id);
  favBtn.classList.remove('hidden');
  favBtn.classList.toggle('faved', on);
  favBtn.querySelector('use').setAttribute('href', on ? '#i-heart-fill' : '#i-heart');
}

function updateMediaSession(it) {
  if (!('mediaSession' in navigator)) return;
  if (!it) { navigator.mediaSession.metadata = null; return; }
  const artwork = it.kind === 'local' && it.track.cover
    ? [{ src: coverUrl(it.track), sizes: '512x512' }]
    : it.kind === 'remote' && it.thumb ? [{ src: it.thumb, sizes: '512x512' }] : [];
  try {
    navigator.mediaSession.metadata = new MediaMetadata({
      title: itemTitle(it),
      artist: itemSub(it),
      album: it.kind === 'local' ? it.track.album || '' : it.kind === 'remote' ? it.album || '' : '',
      artwork,
    });
  } catch { /* ignore */ }
}

function updatePositionState() {
  if (!('mediaSession' in navigator) || !navigator.mediaSession.setPositionState) return;
  const d = player.getDuration();
  if (!d || !isFinite(d)) return;
  try {
    navigator.mediaSession.setPositionState({ duration: d, position: Math.min(player.getTime(), d), playbackRate: player.rate || 1 });
  } catch { /* ignore */ }
}

function updateProgress() {
  const t = player.getTime();
  const d = player.getDuration();
  const live = player.current?.kind === 'radio';
  $('#curTime').textContent = live ? 'LIVE' : fmtTime(t);
  $('#durTime').textContent = live ? '' : fmtTime(d);
  const seek = $('#seekBar');
  seek.disabled = live || !player.current;
  if (document.activeElement !== seek) seek.value = d ? Math.round((t / d) * 1000) : 0;
}

function renderQueue() {
  const list = $('#queueList');
  if (!$('#queuePanel').classList.contains('hidden')) {
    list.innerHTML = player.queue.length
      ? player.queue.map((it, i) => {
        const active = i === player.index;
        return `<div class="q-item ${active ? 'active' : ''}">
          <span class="q-num">${active ? icon('eq') : i + 1}</span>
          <div class="q-meta">
            <div class="q-title ellipsis">${esc(itemTitle(it))}</div>
            <div class="q-sub ellipsis">${esc(itemSub(it))}</div>
          </div>
          <button class="icon-btn" data-qaction="up" data-i="${i}" title="Move up">↑</button>
          <button class="icon-btn" data-qaction="down" data-i="${i}" title="Move down">↓</button>
          <button class="icon-btn" data-qaction="rm" data-i="${i}" title="Remove">${icon('close')}</button>
        </div>`;
      }).join('')
      : emptyBox('queue', 'Queue is empty', 'Play something or add tracks with the queue button.');
  }
  $('#queueClearBtn').disabled = !player.queue.length;
}

function renderLyrics() {
  const body = $('#lyricsBody');
  const it = player.current;
  if (!it || it.kind !== 'local') {
    body.innerHTML = emptyBox('lyrics', 'No track playing', 'Lyrics are available for local files.');
    return;
  }
  const t = it.track;
  const lrc = t.lrc ? parseLrc(t.lrc) : null;
  if (lrc && lrc.length) {
    body.innerHTML = `<div class="lyrics-lines">${lrc.map((l) => `<div class="lyric-line" data-t="${l.t}">${esc(l.text) || '♪'}</div>`).join('')}</div>`;
  } else if (t.lyrics) {
    body.innerHTML = `<div class="lyrics-plain">${esc(t.lyrics)}</div>`;
  } else {
    body.innerHTML = emptyBox('lyrics', 'No lyrics yet', 'Add them with the + button, or import a matching .lrc file.');
  }
  updateLyricHighlight();
}

function updateLyricHighlight() {
  const panel = $('#lyricsPanel');
  if (panel.classList.contains('hidden')) return;
  const lines = [...panel.querySelectorAll('.lyric-line')];
  if (!lines.length) return;
  const t = player.getTime();
  let active = -1;
  for (let i = 0; i < lines.length; i++) {
    if (parseFloat(lines[i].dataset.t) <= t + 0.25) active = i;
    else break;
  }
  lines.forEach((l, i) => l.classList.toggle('active', i === active));
  if (active >= 0) {
    const el = lines[active];
    const bodyEl = panel.querySelector('.panel-body');
    const r = el.getBoundingClientRect();
    const br = bodyEl.getBoundingClientRect();
    if (r.top < br.top + 40 || r.bottom > br.bottom - 40) el.scrollIntoView({ block: 'center', behavior: 'smooth' });
  }
}

function syncEqRouting() {
  if (eq.active) {
    if (player.current?.kind === 'local') eq.ensure();
  } else if (eq.ctx) {
    // EQ is off/flat again: give the player a fresh <audio> element so playback
    // goes directly through the browser (keeps iOS background/lock playback alive).
    player.rebuildLocalAudio();
    eq.release();
    eq.setAudioEl(player.local);
  }
}

function renderEqBands() {
  const off = isIOS();
  $('#eqBands').innerHTML = BANDS.map((f, i) => `
    <div class="eq-band">
      <output>${eq.gains[i] > 0 ? '+' : ''}${eq.gains[i]}</output>
      <input type="range" min="-12" max="12" step="1" value="${eq.gains[i]}" data-band="${i}" aria-label="${BAND_LABELS[i]} Hz" ${off ? 'disabled' : ''}>
      <label>${BAND_LABELS[i]}</label>
    </div>`).join('');
  $$('#eqBands input[data-band]').forEach((inp) => {
    inp.oninput = () => {
      const i = Number(inp.dataset.band);
      eq.setBand(i, Number(inp.value));
      syncEqRouting();
      inp.parentElement.querySelector('output').textContent = (Number(inp.value) > 0 ? '+' : '') + inp.value;
      renderEqPresets();
    };
  });
}

function renderEqPresets() {
  const off = isIOS();
  $('#eqPresets').innerHTML = Object.keys(PRESETS).map((n) => `<button data-preset="${n}" class="${eq.preset === n ? 'on' : ''}" ${off ? 'disabled' : ''}>${n}</button>`).join('');
  $$('#eqPresets [data-preset]').forEach((b) => {
    b.onclick = () => {
      if (isIOS()) return;
      eq.applyPreset(b.dataset.preset);
      syncEqRouting();
      renderEqBands();
      renderEqPresets();
    };
  });
}

function openPanel(id) {
  for (const p of ['queuePanel', 'eqPanel', 'lyricsPanel']) $('#' + p).classList.toggle('hidden', p !== id);
  if (id === 'queuePanel') renderQueue();
  if (id === 'lyricsPanel') renderLyrics();
  if (id === 'eqPanel') {
    renderEqBands();
    renderEqPresets();
    $('#eqEnabled').checked = eq.enabled;
    $('#eqEnabled').disabled = isIOS();
    const hint = $('#eqHint');
    if (hint) {
      hint.textContent = isIOS()
        ? 'The equalizer is switched off on iPhone and iPad so music keeps playing when you lock the screen or leave the app. It works on desktop and Android.'
        : 'The equalizer applies to your local files. Radio streams and YouTube play outside it (browser limits).';
    }
  }
}
function closePanels() {
  for (const p of ['queuePanel', 'eqPanel', 'lyricsPanel']) $('#' + p).classList.add('hidden');
}

function updateSleepUi(info) {
  const badge = $('#sleepBadge');
  if (!info) { badge.classList.add('hidden'); $('#sleepCancel').classList.add('hidden'); return; }
  badge.classList.remove('hidden');
  if (info.mode === 'end') badge.textContent = 'end';
  else badge.textContent = Math.ceil(info.remainMs / 60000) + 'm';
  $('#sleepCancel').classList.remove('hidden');
}

function wirePlayerBar() {
  $('#btnPlay').onclick = () => player.toggle();
  $('#btnPrev').onclick = () => player.prev();
  $('#btnNext').onclick = () => player.next(false);
  $('#btnShuffle').onclick = () => player.toggleShuffle();
  $('#btnRepeat').onclick = () => player.cycleRepeat();
  $('#btnFav').onclick = () => { const it = player.current; if (it?.kind === 'local') toggleFavorite(it.track.id); };

  $('#seekBar').addEventListener('input', (e) => {
    const d = player.getDuration();
    player.seek((Number(e.target.value) / 1000) * d);
  });
  $('#volBar').addEventListener('input', (e) => player.setVolume(Number(e.target.value) / 100));

  $('#btnQueue').onclick = () => { const p = $('#queuePanel'); p.classList.contains('hidden') ? openPanel('queuePanel') : p.classList.add('hidden'); };
  $('#btnEq').onclick = () => { const p = $('#eqPanel'); p.classList.contains('hidden') ? openPanel('eqPanel') : p.classList.add('hidden'); };
  $('#btnLyrics').onclick = () => { const p = $('#lyricsPanel'); p.classList.contains('hidden') ? openPanel('lyricsPanel') : p.classList.add('hidden'); };
  $$('[data-close]').forEach((b) => { b.onclick = () => $('#' + b.dataset.close).classList.add('hidden'); });

  $('#btnSpeed').onclick = () => { $('#sleepPopover').classList.add('hidden'); $('#speedPopover').classList.toggle('hidden'); };
  $('#btnSleep').onclick = () => { $('#speedPopover').classList.add('hidden'); $('#sleepPopover').classList.toggle('hidden'); };
  $$('#speedPopover [data-speed]').forEach((b) => {
    b.onclick = () => { player.setRate(Number(b.dataset.speed)); $('#speedPopover').classList.add('hidden'); };
  });
  $$('#sleepPopover [data-sleep]').forEach((b) => {
    b.onclick = () => { player.startSleep(b.dataset.sleep); $('#sleepPopover').classList.add('hidden'); };
  });
  $('#sleepCancel').onclick = () => { player.cancelSleep(); $('#sleepPopover').classList.add('hidden'); };

  $('#eqEnabled').onchange = (e) => { eq.setEnabled(e.target.checked); syncEqRouting(); };

  document.addEventListener('click', (e) => {
    if (!e.target.closest('.popover') && !e.target.closest('#btnSleep') && !e.target.closest('#btnSpeed')) {
      $('#sleepPopover').classList.add('hidden');
      $('#speedPopover').classList.add('hidden');
    }
  });

  $('#queueList').addEventListener('click', (e) => {
    const b = e.target.closest('[data-qaction]');
    if (!b) return;
    const i = Number(b.dataset.i);
    if (b.dataset.qaction === 'rm') player.removeAt(i);
    else if (b.dataset.qaction === 'up') player.moveUp(i);
    else if (b.dataset.qaction === 'down') player.moveDown(i);
  });
  $('#queueClearBtn').onclick = () => player.clearQueue();

  $('#lyricsBody').addEventListener('click', (e) => {
    const line = e.target.closest('.lyric-line');
    if (line) player.seek(parseFloat(line.dataset.t));
  });
  $('#lyricsEditBtn').onclick = async () => {
    const it = player.current;
    if (!it || it.kind !== 'local') return toast('Play a local track first.');
    const t = it.track;
    const { modal, close } = showModal(`
      <h3>Lyrics · ${esc(t.title)}</h3>
      <p class="muted" style="margin:0 0 8px">Paste plain text or an LRC file content ([mm:ss.xx] lines).</p>
      <textarea id="lyricsInput" placeholder="[00:12.30] First line…">${esc(t.lrc || t.lyrics || '')}</textarea>
      <div class="modal-actions">
        <button class="btn" id="lyricsCancel">Cancel</button>
        <button class="btn primary" id="lyricsSave">Save</button>
      </div>`);
    modal.querySelector('#lyricsCancel').onclick = close;
    modal.querySelector('#lyricsSave').onclick = async () => {
      const val = modal.querySelector('#lyricsInput').value;
      const isLrc = looksLikeLrc(val);
      await updateTrack(t.id, { lrc: isLrc ? val : '', lyrics: isLrc ? '' : val });
      t.lrc = isLrc ? val : '';
      t.lyrics = isLrc ? '' : val;
      close();
      renderLyrics();
    };
  };
}

function wirePlayerEvents() {
  player.on('itemchange', (it) => {
    $('#pbTitle').textContent = it ? itemTitle(it) : 'Nothing playing';
    $('#pbArtist').textContent = it ? itemSub(it) : '';
    const coverEl = $('#pbCover');
    if (it?.kind === 'local' && it.track.cover) coverEl.innerHTML = `<img src="${coverUrl(it.track)}" alt="">`;
    else coverEl.innerHTML = icon(it?.kind === 'radio' ? 'radio' : it?.kind === 'youtube' ? 'youtube' : 'music');
    updateFavBtn();
    updateMediaSession(it);
    if (!$('#lyricsPanel').classList.contains('hidden')) renderLyrics();
    if (!$('#queuePanel').classList.contains('hidden')) renderQueue();
    const ytNow = $('#ytNow');
    if (ytNow) ytNow.textContent = it?.kind === 'youtube' ? 'Playing: ' + itemTitle(it) : 'Nothing from YouTube is playing.';
    updateProgress();
    render(); // refresh playing highlight in lists
  });
  player.on('state', () => {
    setPlayIcon(player.playing);
    if (player.playing) setPlaybackAudioSession();
    if ('mediaSession' in navigator) navigator.mediaSession.playbackState = player.playing ? 'playing' : 'paused';
    if (!$('#queuePanel').classList.contains('hidden')) renderQueue();
    if (state.view === 'radio') render();
  });
  player.on('time', () => {
    updateProgress();
    updateLyricHighlight();
    const now = Date.now();
    if (now - lastPosUpdate > 4000) {
      lastPosUpdate = now;
      updatePositionState();
    }
  });
  player.on('queuechange', () => { if (!$('#queuePanel').classList.contains('hidden')) renderQueue(); });
  player.on('rate', (r) => { $('#btnSpeed').textContent = `${r}×`; });
  player.on('shuffle', (s) => { $('#btnShuffle').classList.toggle('on', s); });
  player.on('repeat', (r) => {
    $('#btnRepeat').classList.toggle('on', r !== 'off');
    $('#btnRepeat use').setAttribute('href', r === 'one' ? '#i-repeat-one' : '#i-repeat');
  });
  player.on('sleepchange', updateSleepUi);
  player.on('error', (msg) => toast(msg));
}

/* ================= keyboard ================= */

function wireKeyboard() {
  document.addEventListener('keydown', (e) => {
    const tag = e.target.tagName;
    if (['INPUT', 'TEXTAREA', 'SELECT', 'BUTTON'].includes(tag) || e.target.isContentEditable) return;
    if (e.key === ' ') { e.preventDefault(); player.toggle(); }
    else if (e.key === 'ArrowRight') player.seek(player.getTime() + 5);
    else if (e.key === 'ArrowLeft') player.seek(player.getTime() - 5);
    else if (e.key === 'ArrowUp') { e.preventDefault(); player.setVolume(player.volume + 0.05); }
    else if (e.key === 'ArrowDown') { e.preventDefault(); player.setVolume(player.volume - 0.05); }
    else if (e.key === 'n' || e.key === 'N') player.next(false);
    else if (e.key === 'p' || e.key === 'P') player.prev();
    else if (e.key === '/') { e.preventDefault(); $('#searchInput').focus(); }
  });
}

/* ================= drag & drop ================= */

function wireDrop() {
  const zone = () => $('#dropzone');
  document.addEventListener('dragover', (e) => {
    if (![...(e.dataTransfer?.types || [])].includes('Files')) return;
    e.preventDefault();
    zone()?.classList.add('dragover');
  });
  document.addEventListener('dragleave', (e) => {
    if (e.relatedTarget === null) zone()?.classList.remove('dragover');
  });
  document.addEventListener('drop', (e) => {
    e.preventDefault();
    zone()?.classList.remove('dragover');
    if (e.dataTransfer?.files?.length) importFiles(e.dataTransfer.files);
  });
}

/* ================= auto-update ================= */

async function setupServiceWorker() {
  if (!('serviceWorker' in navigator) || !location.protocol.startsWith('http')) return;
  let refreshing = false;
  let hadController = !!navigator.serviceWorker.controller;
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (!hadController) { hadController = true; return; } // first install, not an update
    if (refreshing) return;
    refreshing = true;
    // Never kill playback silently: ask first while music is playing.
    if (player?.playing) {
      toastAction('A new TuneBox version is ready.', 'Update', () => location.reload());
    } else {
      location.reload();
    }
  });
  try {
    swReg = await navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' });
    setInterval(() => swReg.update().catch(() => {}), 5 * 60 * 1000);
    document.addEventListener('visibilitychange', () => {
      if (!document.hidden) swReg.update().catch(() => {});
    });
  } catch (e) {
    console.warn('SW registration failed', e);
  }
}

async function checkForUpdates() {
  if (!swReg) return toast('Updates only work when the app is served over http(s).');
  try {
    await swReg.update();
    await new Promise((r) => setTimeout(r, 800));
    toast(swReg.installing || swReg.waiting ? 'Update found - installing…' : 'You are up to date.');
  } catch {
    toast('Could not check for updates.');
  }
}

/* ================= init ================= */

async function init() {
  let suppressClick = false;
  const localEl = $('#audioLocal');
  const radioEl = $('#audioRadio');
  eq = new Equalizer(localEl);
  yt = new YTEngine($('#ytHost'));
  player = new Player({ localEl, radioEl, eq, yt });
  applyUrlOverrides();
  applyCustomization();

  state.tracks = await getAllTracks();
  state.playlists = await getAllPlaylists();

  // nav
  $$('#mainNav > .navbtn').forEach((b) => { b.onclick = () => setView(b.dataset.view); });
  $('#sidebar .sidebar-footer .navbtn').onclick = () => setView('settings');
  $('#versionMark').textContent = 'v' + APP_VERSION;
  $('#newPlaylistBtn').onclick = async () => {
    const name = await promptModal('New playlist');
    if (!name) return;
    const pl = { name, trackIds: [], createdAt: Date.now() };
    pl.id = await addPlaylist(pl);
    state.playlists.push(pl);
    renderNav();
    toast(`Playlist “${name}” created.`);
  };

  // search
  $('#searchInput').addEventListener('input', (e) => {
    state.search = e.target.value;
    scheduleInlineYtSearch(state.search);
    render();
  });

  // view delegation
  $('#view').addEventListener('click', (e) => {
    if (suppressClick) { suppressClick = false; return; }
    const el = e.target.closest('[data-action]');
    if (!el || !$('#view').contains(el)) return;
    handleViewAction(el.dataset.action, el, e);
  });
  $('#view').addEventListener('contextmenu', (e) => {
    const row = e.target.closest('.track');
    if (!row) return;
    e.preventDefault();
    const track = state.tracks.find((t) => t.id === Number(row.dataset.id));
    if (track) trackMenu(track, e.clientX, e.clientY, state.view === 'playlist' ? 'playlist' : 'library');
  });

  // press & hold on touch screens opens the same menu
  let pressTimer = null;
  let pressStart = null;
  const cancelPress = () => { clearTimeout(pressTimer); pressTimer = null; pressStart = null; };
  $('#view').addEventListener('touchstart', (e) => {
    if (e.touches.length !== 1) return;
    const row = e.target.closest('.track');
    if (!row) return;
    pressStart = { x: e.touches[0].clientX, y: e.touches[0].clientY };
    clearTimeout(pressTimer);
    pressTimer = setTimeout(() => {
      pressTimer = null;
      suppressClick = true;
      setTimeout(() => { suppressClick = false; }, 500);
      const track = state.tracks.find((t) => t.id === Number(row.dataset.id));
      if (track) {
        if (navigator.vibrate) navigator.vibrate(14);
        trackMenu(track, pressStart.x, pressStart.y, state.view === 'playlist' ? 'playlist' : 'library', { guardMs: 350 });
      }
    }, 480);
  }, { passive: true });
  $('#view').addEventListener('touchmove', (e) => {
    if (!pressStart || !pressTimer) return;
    const t = e.touches[0];
    if (Math.hypot(t.clientX - pressStart.x, t.clientY - pressStart.y) > 12) cancelPress();
  }, { passive: true });
  $('#view').addEventListener('touchend', cancelPress);
  $('#view').addEventListener('touchcancel', cancelPress);

  wirePlayerBar();
  wirePlayerEvents();
  wireKeyboard();
  wireDrop();

  // restore UI state
  $('#volBar').value = Math.round(player.volume * 100);
  $('#btnSpeed').textContent = `${player.rate}×`;
  $('#btnShuffle').classList.toggle('on', player.shuffle);
  $('#btnRepeat').classList.toggle('on', player.repeat !== 'off');
  $('#btnRepeat use').setAttribute('href', player.repeat === 'one' ? '#i-repeat-one' : '#i-repeat');
  $('#playerbar').classList.remove('hidden');
  setPlayIcon(false);

  if ('mediaSession' in navigator) {
    const msSet = (name, fn) => { try { navigator.mediaSession.setActionHandler(name, fn); } catch { /* unsupported action */ } };
    msSet('play', () => player.play());
    msSet('pause', () => player.pause());
    msSet('previoustrack', () => player.prev());
    msSet('nexttrack', () => player.next(false));
    msSet('seekbackward', (d) => player.seek(Math.max(0, player.getTime() - (d?.seekOffset || 10))));
    msSet('seekforward', (d) => player.seek(player.getTime() + (d?.seekOffset || 10)));
    msSet('seekto', (d) => { if (typeof d?.seekTime === 'number') player.seek(d.seekTime); });
    msSet('stop', () => player.pause());
  }

  renderNav();
  render();

  setupServiceWorker();

  document.body.dataset.ready = '1';
}

window.addEventListener('error', (e) => { document.body.dataset.error = String(e.message || e); });
window.addEventListener('unhandledrejection', (e) => { document.body.dataset.error = String(e.reason?.message || e.reason); });

init().catch((e) => {
  console.error(e);
  document.body.dataset.error = String(e?.message || e);
  toast('Something went wrong while starting TuneBox: ' + (e?.message || e));
});
