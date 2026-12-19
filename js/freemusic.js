// Free Music via the Internet Archive's Creative Commons collections
// (Free Music Archive + Netlabels). Search, metadata and MP3 URLs - no API key needed.

const SEARCH = 'https://archive.org/advancedsearch.php';
const META = 'https://archive.org/metadata/';
const DOWNLOAD = 'https://archive.org/download/';
const COLLECTIONS = '(collection:freemusicarchive OR collection:netlabels)';

function first(v) {
  return Array.isArray(v) ? v[0] : v;
}
function creatorOf(v) {
  if (Array.isArray(v)) return v.filter(Boolean).join(', ');
  return v || '';
}

export function freeThumb(identifier) {
  return `https://archive.org/services/img/${encodeURIComponent(identifier)}`;
}

export async function searchFreeMusic(query) {
  const term = (query || '').trim();
  // Browsing (no search) shows the music-focused Free Music Archive; search covers both collections.
  const scope = term ? COLLECTIONS : 'collection:freemusicarchive';
  const q = `${term ? `(${term}) AND ` : ''}${scope} AND mediatype:(audio)`;
  const params = new URLSearchParams();
  params.set('q', q);
  for (const f of ['identifier', 'title', 'creator', 'year', 'downloads']) params.append('fl[]', f);
  params.append('sort[]', 'downloads desc');
  params.set('rows', '24');
  params.set('page', '1');
  params.set('output', 'json');
  const res = await fetch(`${SEARCH}?${params.toString()}`, { signal: AbortSignal.timeout(15000) });
  if (!res.ok) throw new Error(`Free Music search failed (${res.status}).`);
  const data = await res.json();
  return (data.response?.docs || []).map((d) => ({
    identifier: d.identifier,
    title: first(d.title) || d.identifier,
    creator: creatorOf(d.creator),
    year: d.year || '',
    downloads: d.downloads || 0,
    thumb: freeThumb(d.identifier),
  }));
}

const MP3_RANK = (f) => {
  const fmt = (f.format || '').toLowerCase();
  if (fmt.includes('vbr')) return 4;
  if (fmt.includes('mp3') && !/64/.test(fmt)) return 3;
  if (fmt.includes('mp3')) return 1;
  return 0;
};

export async function getFreeItem(identifier, info = {}) {
  const res = await fetch(`${META}${encodeURIComponent(identifier)}`, { signal: AbortSignal.timeout(15000) });
  if (!res.ok) throw new Error(`Could not load this album (${res.status}).`);
  const data = await res.json();
  const meta = data.metadata || {};
  const creator = creatorOf(meta.creator) || info.creator || '';
  const title = first(meta.title) || info.title || identifier;
  const license = first(meta.licenseurl) || '';
  const thumb = info.thumb || freeThumb(identifier);

  const byBase = new Map();
  for (const f of data.files || []) {
    if (!/mp3/i.test(f.format || '') || !f.name || /\.zip$/i.test(f.name)) continue;
    const base = f.name.replace(/\.[^.]+$/, '');
    const prev = byBase.get(base);
    const better = !prev
      || MP3_RANK(f) > MP3_RANK(prev)
      || (MP3_RANK(f) === MP3_RANK(prev) && Number(f.size || 0) > Number(prev.size || 0));
    if (better) byBase.set(base, f);
  }

  const tracks = [...byBase.values()].map((f) => {
    const cleanTitle = (f.title || f.name.replace(/\.[^.]+$/, '')).replace(/_/g, ' ').trim();
    return {
      id: `${identifier}/${f.name}`,
      identifier,
      name: f.name,
      title: cleanTitle,
      artist: creator,
      album: title,
      length: parseFloat(f.length || '0') || 0,
      size: Number(f.size || 0),
      url: `${DOWNLOAD}${encodeURIComponent(identifier)}/${f.name.split('/').map(encodeURIComponent).join('/')}`,
      thumb,
      license,
    };
  }).sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));

  return { identifier, title, creator, license, thumb, tracks };
}

export async function fetchFreeAudio(track) {
  const res = await fetch(track.url, { signal: AbortSignal.timeout(180000) });
  if (!res.ok) throw new Error(`Download failed (${res.status}).`);
  return res.blob();
}
