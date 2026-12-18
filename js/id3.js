// Minimal ID3v2 tag reader (title/artist/album/genre/year + embedded cover + lyrics)
// and LRC lyrics parser. No dependencies.

function decodeBytes(bytes, enc) {
  try {
    if (enc === 0) return new TextDecoder('iso-8859-1').decode(bytes);
    if (enc === 1) return new TextDecoder('utf-16').decode(bytes); // BOM handled by decoder
    if (enc === 2) return new TextDecoder('utf-16be').decode(bytes);
    return new TextDecoder('utf-8').decode(bytes);
  } catch {
    return new TextDecoder('utf-8').decode(bytes);
  }
}

function stripNulls(s) {
  return s.replace(/\u0000+$/g, '').replace(/^\u0000+/g, '').trim();
}

function readTextFrame(data) {
  if (!data.length) return '';
  const enc = data[0];
  return stripNulls(decodeBytes(data.subarray(1), enc));
}

function findTerminator(data, start, enc) {
  if (enc === 1 || enc === 2) {
    for (let i = start; i + 1 < data.length; i += 2) {
      if (data[i] === 0 && data[i + 1] === 0) return i;
    }
  } else {
    for (let i = start; i < data.length; i++) if (data[i] === 0) return i;
  }
  return data.length;
}

function readApic(data) {
  if (!data.length) return null;
  const enc = data[0];
  let p = 1;
  // mime type is always latin-1, null-terminated
  let mimeEnd = p;
  while (mimeEnd < data.length && data[mimeEnd] !== 0) mimeEnd++;
  const mime = decodeBytes(data.subarray(p, mimeEnd), 0) || 'image/jpeg';
  p = mimeEnd + 1;
  p += 1; // picture type
  const descEnd = findTerminator(data, p, enc);
  p = descEnd + (enc === 1 || enc === 2 ? 2 : 1);
  if (p >= data.length) return null;
  const blob = new Blob([data.subarray(p)], { type: mime });
  return blob;
}

function readUslt(data) {
  if (!data.length) return '';
  const enc = data[0];
  let p = 1 + 3; // skip language
  const descEnd = findTerminator(data, p, enc);
  p = descEnd + (enc === 1 || enc === 2 ? 2 : 1);
  return stripNulls(decodeBytes(data.subarray(p), enc));
}

function deunsync(bytes) {
  const out = [];
  for (let i = 0; i < bytes.length; i++) {
    out.push(bytes[i]);
    if (bytes[i] === 0xff && bytes[i + 1] === 0x00) i++;
  }
  return new Uint8Array(out);
}

function syncsafeVal(b0, b1, b2, b3) {
  return (b0 << 21) | (b1 << 14) | (b2 << 7) | b3;
}
function uint32(b) {
  return ((b[0] << 24) | (b[1] << 16) | (b[2] << 8) | b[3]) >>> 0;
}

/** Parse ID3v2 tags from a File/Blob. Returns { title, artist, album, genre, year, cover, lyrics } */
export async function parseTags(file) {
  const out = { title: '', artist: '', album: '', genre: '', year: '', cover: null, lyrics: '' };
  try {
    const head = new Uint8Array(await file.slice(0, Math.min(file.size, 2 * 1024 * 1024)).arrayBuffer());
    if (head.length < 10 || head[0] !== 0x49 || head[1] !== 0x44 || head[2] !== 0x33) return out; // "ID3"
    const major = head[3];
    const flags = head[5];
    const tagSize = syncsafeVal(head[6], head[7], head[8], head[9]);
    let tag = head.subarray(10, Math.min(head.length, 10 + tagSize));
    if (flags & 0x80) tag = deunsync(tag);

    let p = 0;
    if (major === 3 && flags & 0x40) {
      p = 4 + uint32(tag.subarray(0, 4)); // extended header (size excludes itself)
    } else if (major === 4 && flags & 0x40) {
      p = syncsafeVal(tag[0], tag[1], tag[2], tag[3]); // size includes itself
    }

    while (p + 10 <= tag.length) {
      const id = String.fromCharCode(tag[p], tag[p + 1], tag[p + 2], tag[p + 3]);
      if (!/^[A-Z0-9]{4}$/.test(id)) break; // padding reached
      const size = major === 4
        ? syncsafeVal(tag[p + 4], tag[p + 5], tag[p + 6], tag[p + 7])
        : uint32(tag.subarray(p + 4, p + 8));
      const frame = tag.subarray(p + 10, p + 10 + size);
      p += 10 + size;
      if (frame.length === 0) continue;
      switch (id) {
        case 'TIT2': out.title = readTextFrame(frame); break;
        case 'TPE1': out.artist = readTextFrame(frame); break;
        case 'TALB': out.album = readTextFrame(frame); break;
        case 'TCON': out.genre = readTextFrame(frame).replace(/^\(\d+\)/, ''); break;
        case 'TDRC': case 'TYER': out.year = readTextFrame(frame); break;
        case 'APIC': out.cover = out.cover || readApic(frame); break;
        case 'USLT': out.lyrics = out.lyrics || readUslt(frame); break;
      }
    }
  } catch {
    /* best effort */
  }
  return out;
}

/** "Artist - Title.mp3" -> { artist, title } */
export function parseFilename(name) {
  const base = name.replace(/\.[^.]+$/, '').replace(/_/g, ' ').trim();
  const m = base.match(/^(.+?)\s+-\s+(.+)$/);
  if (m) return { artist: m[1].trim(), title: m[2].trim() };
  return { artist: '', title: base };
}

/** Parse LRC text into [{ t, text }] sorted by time. Returns null if not LRC. */
export function parseLrc(text) {
  const lines = [];
  let offset = 0;
  let isLrc = false;
  for (const raw of text.split(/\r?\n/)) {
    const om = raw.match(/^\[offset:([+-]?\d+)\]/i);
    if (om) { offset = parseInt(om[1], 10) / 1000; isLrc = true; continue; }
    const stamps = [...raw.matchAll(/\[(\d{1,3}):(\d{1,2}(?:[.:]\d{1,3})?)\]/g)];
    const lyric = raw.replace(/\[[^\]]*\]/g, '').trim();
    for (const s of stamps) {
      isLrc = true;
      lines.push({ t: Math.max(0, (+s[1]) * 60 + parseFloat(s[2].replace(':', '.')) + offset), text: lyric });
    }
  }
  if (!isLrc) return null;
  return lines.sort((a, b) => a.t - b.t);
}

/** True if text looks like LRC (has [mm:ss] stamps) */
export function looksLikeLrc(text) {
  return /\[\d{1,3}:\d{1,2}(?:[.:]\d{1,3})?\]/.test(text);
}
