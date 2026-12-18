// 10-band graphic equalizer built on the Web Audio API.
// - Fully bypassed when disabled or flat, so untouched audio stays bit-clean.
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

export class Equalizer {
  constructor(audioEl) {
    this.audioEl = audioEl;
    this.ctx = null;
    this.filters = [];
    this.source = null;
    this.preamp = null;
    this.routed = null; // 'bypass' | 'eq'
    this.enabled = settings.get('eqEnabled', true);
    const saved = settings.get('eqGains', null);
    this.gains = Array.isArray(saved) && saved.length === BANDS.length ? saved : [...PRESETS.Flat];
    this.preset = settings.get('eqPreset', 'Flat');
  }

  /** Must be called from a user gesture at least once (creates the AudioContext). */
  ensure() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') this.ctx.resume().catch(() => {});
      return;
    }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    this.ctx = new AC({ latencyHint: 'playback' });
    this.source = this.ctx.createMediaElementSource(this.audioEl);
    this.preamp = this.ctx.createGain();
    this.preamp.connect(this.ctx.destination);
    for (const freq of BANDS) {
      const bq = this.ctx.createBiquadFilter();
      bq.type = 'peaking';
      bq.frequency.value = freq;
      bq.Q.value = 1.1;
      bq.gain.value = 0;
      this.filters.push(bq);
    }
    this.route();
    this.apply();
  }

  get flat() {
    return this.gains.every((g) => g === 0);
  }

  get active() {
    return this.enabled && !this.flat;
  }

  /** Wire source -> (filters?) -> preamp -> destination, skipping the chain when inactive. */
  route() {
    if (!this.ctx) return;
    const mode = this.active ? 'eq' : 'bypass';
    if (this.routed === mode) return;
    try { this.source.disconnect(); } catch { /* ignore */ }
    for (const f of this.filters) { try { f.disconnect(); } catch { /* ignore */ } }
    if (mode === 'eq') {
      let node = this.source;
      for (const f of this.filters) { node.connect(f); node = f; }
      node.connect(this.preamp);
    } else {
      this.source.connect(this.preamp);
    }
    this.routed = mode;
  }

  apply() {
    this.filters.forEach((f, i) => { f.gain.value = this.enabled ? this.gains[i] : 0; });
    // Automatic headroom: attenuate by the strongest boost so nothing clips.
    const boost = this.enabled ? Math.max(0, ...this.gains) : 0;
    if (this.preamp) this.preamp.gain.value = Math.pow(10, -boost / 20);
    this.route();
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
