// Community music: tracks shared by listeners, stored in this repo under community/
// (community/index.json lists them, community/audio/ holds the MP3 files).
// Uploads are submitted through a pre-filled GitHub issue and reviewed by the maintainer.

export const COMMUNITY_REPO = 'jonadav-sudo/tunebox';
export const COMMUNITY_LABEL = 'community-music';
export const LICENSES = ['CC0 1.0 (Public Domain)', 'CC BY 4.0', 'CC BY-SA 4.0', 'Public Domain', 'Other free license'];

export async function loadCommunityTracks() {
  const base = document.baseURI || location.href;
  const res = await fetch(new URL('community/index.json', base).href, { cache: 'no-store' });
  if (!res.ok) throw new Error(`Community library unavailable (${res.status}).`);
  const data = await res.json();
  const list = Array.isArray(data) ? data : (data.tracks || []);
  return list
    .filter((t) => t && t.title && t.file)
    .map((t) => {
      const rel = String(t.file).replace(/^\/+/, '');
      return {
        id: 'community/' + (t.id || rel),
        title: String(t.title),
        artist: String(t.artist || 'Community'),
        file: rel,
        url: new URL('community/' + rel, base).href,
        fileName: rel.split('/').pop() || 'track.mp3',
        album: 'Community',
        license: String(t.license || 'Free license'),
        length: Number(t.length || 0) || 0,
        addedBy: String(t.addedBy || ''),
        addedAt: String(t.addedAt || ''),
        thumb: '',
      };
    });
}

export function buildSubmissionUrl(d) {
  const issueTitle = `[Community Music] ${d.artist} - ${d.title}`;
  const lines = [
    '### Community music submission',
    '',
    `**Title:** ${d.title}`,
    `**Artist:** ${d.artist}`,
    `**License:** ${d.license}`,
  ];
  if (d.link) lines.push(`**Creator link:** ${d.link}`);
  if (d.fileLink) lines.push(`**Audio link:** ${d.fileLink}`);
  lines.push(
    '',
    '**Rights:** I created this track or have permission from the rights holder to share it under this license.',
    '',
    '---',
    '**Attach the audio file here** (MP3 preferred, max ~25 MB): drag it into this box or use "Attach files".',
    '',
    'A maintainer reviews every submission before it appears in the Community library.'
  );
  return `https://github.com/${COMMUNITY_REPO}/issues/new?title=${encodeURIComponent(issueTitle)}&body=${encodeURIComponent(lines.join('\n'))}&labels=${encodeURIComponent(COMMUNITY_LABEL)}`;
}
