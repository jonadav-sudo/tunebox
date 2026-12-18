// IndexedDB storage for the music library and playlists, plus small settings helpers.

const DB_NAME = 'tunebox';
const DB_VERSION = 1;
let dbPromise = null;

export function openDB() {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains('tracks')) db.createObjectStore('tracks', { keyPath: 'id', autoIncrement: true });
      if (!db.objectStoreNames.contains('playlists')) db.createObjectStore('playlists', { keyPath: 'id', autoIncrement: true });
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
  return dbPromise;
}

async function withStore(store, mode, fn) {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const t = db.transaction(store, mode);
    const os = t.objectStore(store);
    let result;
    try {
      result = fn(os);
    } catch (e) {
      reject(e);
      return;
    }
    t.oncomplete = () => resolve(result && result.__req ? result.__req.result : result);
    t.onerror = () => reject(t.error);
    t.onabort = () => reject(t.error);
  });
}

const wrap = (req) => ({ __req: req });

/* ---------- Tracks ---------- */
export function addTrack(track) {
  return withStore('tracks', 'readwrite', (os) => wrap(os.add(track)));
}
export function putTrack(track) {
  return withStore('tracks', 'readwrite', (os) => wrap(os.put(track)));
}
export function getAllTracks() {
  return withStore('tracks', 'readonly', (os) => wrap(os.getAll()));
}
export function getTrack(id) {
  return withStore('tracks', 'readonly', (os) => wrap(os.get(id)));
}
export async function updateTrack(id, patch) {
  const t = await getTrack(id);
  if (!t) return null;
  Object.assign(t, patch);
  return putTrack(t);
}
export function deleteTrack(id) {
  return withStore('tracks', 'readwrite', (os) => wrap(os.delete(id)));
}
export function clearTracks() {
  return withStore('tracks', 'readwrite', (os) => wrap(os.clear()));
}

/* ---------- Playlists ---------- */
export function addPlaylist(p) {
  return withStore('playlists', 'readwrite', (os) => wrap(os.add(p)));
}
export function putPlaylist(p) {
  return withStore('playlists', 'readwrite', (os) => wrap(os.put(p)));
}
export function getAllPlaylists() {
  return withStore('playlists', 'readonly', (os) => wrap(os.getAll()));
}
export function deletePlaylist(id) {
  return withStore('playlists', 'readwrite', (os) => wrap(os.delete(id)));
}
export function clearPlaylists() {
  return withStore('playlists', 'readwrite', (os) => wrap(os.clear()));
}

/* ---------- Settings (localStorage) ---------- */
export const settings = {
  get(key, fallback) {
    try {
      const raw = localStorage.getItem('tunebox.' + key);
      return raw == null ? fallback : JSON.parse(raw);
    } catch {
      return fallback;
    }
  },
  set(key, value) {
    try {
      localStorage.setItem('tunebox.' + key, JSON.stringify(value));
    } catch {
      /* storage full / blocked */
    }
  },
  del(key) {
    localStorage.removeItem('tunebox.' + key);
  },
};

export async function storageEstimate() {
  if (navigator.storage && navigator.storage.estimate) {
    try {
      return await navigator.storage.estimate();
    } catch {
      /* ignore */
    }
  }
  return null;
}
