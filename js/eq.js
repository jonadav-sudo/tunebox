// 10-band graphic equalizer built on the Web Audio API.
// - Audio is only routed through WebAudio while the EQ is actually active
//   (enabled AND at least one band non-zero). Otherwise the <audio> element
//   plays directly, which is what keeps lock-screen / background playback
//   working on mobile (iOS suspends AudioContext in the background).
// - Automatic headroom: preamp compensates the strongest boost so bands can't clip.
import { settings } from './db.js';

export const BANDS = [32, 64, 125, 250, 500, 1000, 2000, 4000, 8000, 16000];
export const BAND_LABELS = ['32', '64', '125', '250', '500', '1k', '2k', '4k', '8k', '16k'];

export const PRESETS = {
  Flat: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
  'Bass Boost': [7, 6, 5, 3, 1, 0, 0, 0, 0, 0],
  'Treble Boost': [0, 0, 0, 0, 0, 0, 2, 3, 4, 5],
  Vocal: [-2, -1, 0, 1, 3, 4, 3, 1, 0, -1],
  Rock: [5, 4, 3, 1, -1, -1, 1, 3, 4, 5],
  Pop: [-1, 0, 2, 4, 4, 2, 0, -1, -1, -1],
  Jazz: [4, 3, 2, 2, -1, -1, 0, 1, 2, 3],
  Classical: [4, 3, 3, 2, 0, 0, 0, 2, 3, 4],
  Electronic: [5, 4, 1, 0, -2, 2, 1, 2, 5, 6],
  Night: [-4, -3, -2, 0, 2, 3, 2, 0, -2, -4],
};

const IS_IOS = /iP(hone|ad|od)/.test(navigator.userAgent)
  || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);

export class Equalizer {
  constructor(audioEl) {
    this.audioEl = audioEl;
    this.ctx = null;
    this.filters = [];
    this.source = null;
    this.preamp = null;
    this.routed = null; // 'eq'
    this.enabled = settings.get('eqEnabled', true);
    const saved = settings.get('eqGains', null);
    this.gains = Array.isArray(saved) && saved.length === BANDS.length ? saved : [...PRESETS.Flat];
    this.preset = settings.get('eqPreset', 'Flat');
    // On iOS/iPadOS Web Audio is suspended in the background, which stops music
    // when locking the screen. So the EQ is never routed through WebAudio there.
    this.webAudio = !IS_IOS;
  }

  setAudioEl(el) { this.audioEl = el; }

  get flat() {
    return this.gains.every((g) => g === 0);
  }

  get active() {
    return this.enabled && !this.flat;
  }

  /** Route the current <audio> element through the EQ (only if active). */
  ensure() {
    if (!this.active || !this.webAudio) return;
    if (this.ctx) {
      if (this.ctx.state === 'suspended') this.ctx.resume().catch(() => {});
      return;
    }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    this.ctx = new AC({ latencyHint: 'playback' });
    try {
      this.source = this.ctx.createMediaElementSource(this.audioEl);
    } catch {
      // element already bound to another context (should not happen) - abandon EQ
      try { this.ctx.close(); } catch { /* ignore */ }
      this.ctx = null;
      return;
    }
    this.preamp = this.ctx.createGain();
    this.preamp.connect(this.ctx.destination);
    this.filters = [];
    for (const freq of BANDS) {
      const bq = this.ctx.createBiquadFilter();
      bq.type = 'peaking';
      bq.frequency.value = freq;
      bq.Q.value = 1.1;
      bq.gain.value = 0;
      this.filters.push(bq);
    }
    this.routed = null;
    this.syncNodes();
    this.route();
    if (this.ctx.state === 'suspended') this.ctx.resume().catch(() => {});
  }

  /** Tear down the WebAudio route (caller must give us a fresh <audio> element after). */
  release() {
    if (!this.ctx) return;
    try { this.source.disconnect(); } catch { /* ignore */ }
    for (const f of this.filters) { try { f.disconnect(); } catch { /* ignore */ } }
    try { this.preamp.disconnect(); } catch { /* ignore */ }
    try { this.ctx.close(); } catch { /* ignore */ }
    this.ctx = null;
    this.source = null;
    this.preamp = null;
    this.filters = [];
    this.routed = null;
  }

  syncNodes() {
    this.filters.forEach((f, i) => { f.gain.value = this.enabled ? this.gains[i] : 0; });
    if (this.preamp) {
      const boost = this.enabled ? Math.max(0, ...this.gains) : 0;
      this.preamp.gain.value = Math.pow(10, -boost / 20);
    }
  }

  /** Wire source -> filters -> preamp -> destination (once per context). */
  route() {
    if (!this.ctx || this.routed === 'eq' || !this.source) return;
    let node = this.source;
    for (const f of this.filters) { node.connect(f); node = f; }
    node.connect(this.preamp);
    this.routed = 'eq';
  }

  apply() {
    if (!this.active || !this.webAudio) return;
    if (!this.ctx) {
      this.ensure();
    } else {
      this.syncNodes();
    }
  }

  setEnabled(on) {
    this.enabled = !!on;
    settings.set('eqEnabled', this.enabled);
    this.apply();
  }

  setBand(i, db) {
    this.gains[i] = db;
    this.preset = 'Custom';
    settings.set('eqGains', this.gains);
    settings.set('eqPreset', this.preset);
    this.apply();
  }

  applyPreset(name) {
    const p = PRESETS[name];
    if (!p) return;
    this.gains = [...p];
    this.preset = name;
    settings.set('eqGains', this.gains);
    settings.set('eqPreset', name);
    this.apply();
  }
}
