// Playback engine: one queue across local files, radio streams and YouTube.
import { settings } from './db.js';

const IS_IOS = /iP(hone|ad|od)/.test(navigator.userAgent)
  || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);

export function localItem(track) { return { kind: 'local', track }; }
export function radioItem(station) { return { kind: 'radio', station }; }
export function youtubeItem(v) { return { kind: 'youtube', videoId: v.videoId, title: v.title, channel: v.channel }; }
export function remoteItem(t) {
  return {
    kind: 'remote', id: t.id, url: t.url, title: t.title, artist: t.artist || '',
    album: t.album || '', thumb: t.thumb || '', duration: t.length || 0, fileName: t.name || '',
  };
}

const isFileItem = (it) => it && (it.kind === 'local' || it.kind === 'remote');

export function itemTitle(it) {
  if (!it) return '';
  if (it.kind === 'local') return it.track.title;
  if (it.kind === 'radio') return it.station.name;
  if (it.kind === 'remote') return it.title || 'Free Music';
  return it.title || 'YouTube video';
}
export function itemSub(it) {
  if (!it) return '';
  if (it.kind === 'local') return it.track.artist || 'Unknown artist';
  if (it.kind === 'radio') return `Radio · ${it.station.genre}`;
  if (it.kind === 'remote') return it.artist || 'Free Music Archive';
  return `YouTube${it.channel ? ' · ' + it.channel : ''}`;
}
export function itemKey(it) {
  if (!it) return '';
  if (it.kind === 'local') return 'l' + it.track.id;
  if (it.kind === 'radio') return 'r' + it.station.id;
  if (it.kind === 'remote') return 'f' + it.id;
  return 'y' + it.videoId;
}

export class Player {
  constructor({ localEl, radioEl, eq, yt }) {
    this.local = localEl;
    this.radio = radioEl;
    this.eq = eq;
    this.yt = yt;

    this.queue = [];
    this.index = -1;
    this.playing = false;
    this.repeat = settings.get('repeat', 'off'); // off | all | one
    this.shuffle = settings.get('shuffle', false);
    this.rate = settings.get('rate', 1);
    this.volume = settings.get('volume', 1);
    this.listeners = new Map();
    this.currentUrl = null;
    this.ytTimer = null;

    this.sleepAt = 0;
    this.sleepEnd = false;
    this.sleepTimer = null;
    this.fadeFactor = 1;
    this._lastTime = 0;

    this.bindLocal(localEl);
    this.radio.addEventListener('error', () => {
      if (this.current?.kind === 'radio' && this.radio.getAttribute('src') && this.radio.error) this.emit('error', 'Radio stream unavailable.');
    });

    this.yt.onEnded = () => this.handleEnded();
    this.yt.onState = (s) => {
      if (this.current?.kind !== 'youtube') return;
      if (s === 'playing') { this.playing = true; this.emit('state'); this.startYtTimer(); }
      else if (s === 'paused') { this.playing = false; this.emit('state'); }
      else if (s === 'buffering') { /* keep optimistic state */ }
    };
    this.yt.onError = () => {
      if (this.current?.kind === 'youtube') this.emit('error', 'This video cannot be played here (embedding disabled or unavailable).');
    };

    this.applyVolume();
  }

  bindLocal(el) {
    el.addEventListener('timeupdate', () => { this.onLocalTime(); this.emit('time'); });
    el.addEventListener('durationchange', () => this.emit('time'));
    el.addEventListener('ended', () => this.handleEnded());
    el.addEventListener('error', () => {
      if (isFileItem(this.current) && el.getAttribute('src') && el.error) this.emit('error', 'Could not play this track.');
    });
  }

  /* ---------- iOS standalone PWA background helpers ----------
   * iOS tears down the background playback assertion when an <audio> element
   * reaches its natural end in a home-screen PWA (WebKit #261858). To keep a
   * queue running while locked, the element is looped and we advance manually
   * shortly before the end (or if the loop wrapped first).
   */
  iosShouldLoopForNext() {
    if (!IS_IOS || !isFileItem(this.current) || !this.queue.length) return false;
    if (this.repeat === 'all' || this.repeat === 'one') return true;
    return this.index < this.queue.length - 1;
  }

  updateIosLoop() {
    if (!IS_IOS || !this.local) return;
    try {
      this.local.loop = isFileItem(this.current) && this.iosShouldLoopForNext();
    } catch { /* ignore */ }
  }

  onLocalTime() {
    if (!IS_IOS || !isFileItem(this.current)) return;
    const el = this.local;
    const t = el.currentTime || 0;
    const d = el.duration;
    if (el.loop && isFinite(d) && d > 1.2) {
      if (t >= d - 0.45) { this.next(true); return; }
      if (this._lastTime > d - 1.5 && t < 0.6) { this.next(true); return; }
    }
    this._lastTime = t;
  }

  /**
   * Replace the <audio> element with a fresh one, preserving the current local
   * track/position. Needed after the WebAudio EQ route is removed: a media
   * element source binding is permanent, so only a new element plays directly.
   */
  rebuildLocalAudio() {
    const cur = this.current;
    const isLocal = cur?.kind === 'local';
    const isFile = isFileItem(cur);
    const resumeSrc = cur?.kind === 'local' ? this.currentUrl : cur?.kind === 'remote' ? cur.url : null;
    const old = this.local;
    const saved = { time: isFile ? old.currentTime : 0, playing: isFile && !old.paused };
    const fresh = document.createElement('audio');
    fresh.id = 'audioLocal';
    fresh.preload = 'metadata';
    fresh.setAttribute('playsinline', '');
    fresh.preservesPitch = old.preservesPitch;
    old.replaceWith(fresh);
    try { old.pause(); old.removeAttribute('src'); old.load(); } catch { /* ignore */ }
    this.local = fresh;
    this.bindLocal(fresh);
    this.applyVolume();
    if (resumeSrc) {
      fresh.src = resumeSrc;
      fresh.playbackRate = this.rate;
      fresh.addEventListener('loadedmetadata', () => {
        try { fresh.currentTime = saved.time; } catch { /* ignore */ }
        if (saved.playing) fresh.play().catch(() => {});
      }, { once: true });
    }
    return fresh;
  }

  on(ev, fn) {
    if (!this.listeners.has(ev)) this.listeners.set(ev, []);
    this.listeners.get(ev).push(fn);
    return this;
  }
  emit(ev, ...args) {
    for (const fn of this.listeners.get(ev) || []) {
      try { fn(...args); } catch (e) { console.error(e); }
    }
  }

  get current() { return this.queue[this.index] || null; }

  /* ---------- queue ---------- */
  playList(items, start = 0, autoplay = true) {
    this.queue = [...items];
    this.index = this.queue.length ? Math.max(0, Math.min(start, this.queue.length - 1)) : -1;
    this.emit('queuechange');
    if (this.index >= 0) {
      this.loadCurrent();
      if (!autoplay) this.pause();
    } else this.updateIosLoop();
  }
  enqueue(items) {
    const wasEmpty = !this.current;
    this.queue.push(...items);
    this.emit('queuechange');
    if (wasEmpty && this.queue.length) {
      this.index = 0;
      this.loadCurrent();
    } else this.updateIosLoop();
  }
  playNextUp(items) {
    const at = Math.max(this.index + 1, 0);
    this.queue.splice(at, 0, ...items);
    this.emit('queuechange');
    if (!this.current) {
      this.index = 0;
      this.loadCurrent();
    } else this.updateIosLoop();
  }
  removeAt(i) {
    if (i < 0 || i >= this.queue.length) return;
    const wasCurrent = i === this.index;
    this.queue.splice(i, 1);
    if (i < this.index) this.index--;
    if (wasCurrent) {
      if (!this.queue.length) { this.index = -1; this.stop(); }
      else {
        this.index = Math.min(this.index, this.queue.length - 1);
        this.loadCurrent();
      }
    }
    this.updateIosLoop();
    this.emit('queuechange');
  }
  clearQueue() {
    this.queue = [];
    this.index = -1;
    this.stop();
    this.updateIosLoop();
    this.emit('queuechange');
  }
  moveUp(i) {
    if (i <= 0 || i >= this.queue.length) return;
    [this.queue[i - 1], this.queue[i]] = [this.queue[i], this.queue[i - 1]];
    if (this.index === i) this.index--;
    else if (this.index === i - 1) this.index++;
    this.emit('queuechange');
  }
  moveDown(i) {
    if (i < 0 || i >= this.queue.length - 1) return;
    this.moveUp(i + 1);
  }

  /* ---------- transport ---------- */
  loadCurrent() {
    const it = this.current;
    if (!it) return;
    this.stopEngines();
    this.emit('itemchange', it);
    this.fadeFactor = 1;
    this.applyVolume();

    if (it.kind === 'local') {
      this.currentUrl = URL.createObjectURL(it.track.file);
      this.local.src = this.currentUrl;
      this.local.playbackRate = this.rate;
      if (this.eq.active) this.eq.ensure(); // only route through WebAudio when EQ actually changes the sound
      this.local.play().catch((e) => { this.playing = false; this.emit('state'); this.emit('error', 'Could not play: ' + e.message); });
    } else if (it.kind === 'remote') {
      // Free Music (remote MP3): play directly through the <audio> element, never via the WebAudio EQ.
      if (this.eq.ctx) {
        const fresh = this.rebuildLocalAudio();
        this.eq.release();
        this.eq.setAudioEl(fresh);
      }
      this.currentUrl = null;
      this.local.src = it.url;
      this.local.playbackRate = this.rate;
      this.local.play().catch(() => { this.playing = false; this.emit('state'); this.emit('error', 'Could not play this track.'); });
    } else if (it.kind === 'radio') {
      this.radio.src = it.station.url;
      this.radio.play().catch(() => { this.emit('error', 'Radio stream could not start.'); });
    } else if (it.kind === 'youtube') {
      this.yt.load(it.videoId).then(() => { this.yt.setVolume(Math.round(this.volume * 100)); this.yt.setRate(this.rate); }).catch((e) => this.emit('error', e.message));
    }
    this.playing = true;
    this.emit('state');
    this.emit('time');
    this._lastTime = 0;
    this.updateIosLoop();
  }

  play() {
    const it = this.current;
    if (!it) return;
    this.playing = true;
    if (it.kind === 'local') { if (this.eq.active) this.eq.ensure(); this.local.play().catch(() => {}); }
    else if (it.kind === 'remote') this.local.play().catch(() => {});
    else if (it.kind === 'radio') this.radio.play().catch(() => {});
    else this.yt.play();
    this.emit('state');
  }
  pause() {
    const it = this.current;
    if (!it) return;
    if (isFileItem(it)) this.local.pause();
    else if (it.kind === 'radio') this.radio.pause();
    else this.yt.pause();
    this.playing = false;
    this.emit('state');
  }
  toggle() { this.playing ? this.pause() : this.play(); }

  next(auto = false) {
    if (!this.queue.length) return;
    if (this.repeat === 'one' && auto) { this.seek(0); this.play(); return; }
    let ni = this.index + 1;
    if (ni >= this.queue.length) {
      if (this.repeat === 'all' || !auto) ni = 0;
      else { this.playing = false; this.emit('state'); return; }
    }
    this.index = ni;
    this.loadCurrent();
  }
  prev() {
    if (!this.queue.length) return;
    if (this.getTime() > 3) { this.seek(0); return; }
    let ni = this.index - 1;
    if (ni < 0) ni = this.queue.length - 1;
    this.index = ni;
    this.loadCurrent();
  }
  handleEnded() {
    if (this.sleepEnd) { this.cancelSleep(); this.playing = false; this.emit('state'); return; }
    if (this.repeat === 'one') { this.seek(0); this.play(); return; }
    this.next(true);
  }
  stop() {
    this.stopEngines();
    this.playing = false;
    this.updateIosLoop();
    this.emit('state');
    this.emit('itemchange', null);
  }

  stopEngines() {
    clearInterval(this.ytTimer);
    this.ytTimer = null;
    try { this.local.pause(); } catch { /* ignore */ }
    if (this.currentUrl) { URL.revokeObjectURL(this.currentUrl); this.currentUrl = null; }
    this.local.removeAttribute('src');
    try { this.local.load(); } catch { /* ignore */ }
    try { this.radio.pause(); } catch { /* ignore */ }
    this.radio.removeAttribute('src');
    try { this.radio.load(); } catch { /* ignore */ }
    if (this.yt.player) this.yt.pause();
  }

  startYtTimer() {
    clearInterval(this.ytTimer);
    this.ytTimer = setInterval(() => this.emit('time'), 500);
  }

  /* ---------- time ---------- */
  getTime() {
    const it = this.current;
    if (!it) return 0;
    if (isFileItem(it)) return this.local.currentTime || 0;
    if (it.kind === 'youtube') return this.yt.getTime();
    return 0;
  }
  getDuration() {
    const it = this.current;
    if (!it) return 0;
    if (it.kind === 'local') return isFinite(this.local.duration) ? this.local.duration : (it.track.duration || 0);
    if (it.kind === 'remote') return isFinite(this.local.duration) ? this.local.duration : (it.duration || 0);
    if (it.kind === 'youtube') return this.yt.getDuration();
    return 0; // live radio
  }
  seek(sec) {
    const it = this.current;
    if (!it) return;
    if (isFileItem(it)) {
      const d = this.getDuration();
      this.local.currentTime = d ? Math.max(0, Math.min(sec, d - 0.1)) : Math.max(0, sec);
    } else if (it.kind === 'youtube') this.yt.seek(sec);
    this.emit('time');
  }

  /* ---------- settings ---------- */
  setRate(r) {
    this.rate = r;
    settings.set('rate', r);
    if (isFileItem(this.current)) this.local.playbackRate = r;
    if (this.current?.kind === 'youtube') this.yt.setRate(r);
    this.emit('rate', r);
  }
  setVolume(v) {
    this.volume = Math.max(0, Math.min(1, v));
    settings.set('volume', this.volume);
    this.applyVolume();
    this.emit('volume', this.volume);
  }
  applyVolume() {
    const eff = this.volume * this.fadeFactor;
    try { this.local.volume = eff; } catch { /* ignore */ }
    try { this.radio.volume = eff; } catch { /* ignore */ }
    if (this.yt.player) this.yt.setVolume(Math.round(eff * 100));
  }
  toggleShuffle() {
    this.shuffle = !this.shuffle;
    settings.set('shuffle', this.shuffle);
    if (this.shuffle) {
      const rest = this.queue.slice(this.index + 1);
      for (let i = rest.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [rest[i], rest[j]] = [rest[j], rest[i]];
      }
      this.queue = [...this.queue.slice(0, this.index + 1), ...rest];
      this.emit('queuechange');
    }
    this.emit('shuffle', this.shuffle);
  }
  cycleRepeat() {
    this.repeat = this.repeat === 'off' ? 'all' : this.repeat === 'all' ? 'one' : 'off';
    settings.set('repeat', this.repeat);
    this.updateIosLoop();
    this.emit('repeat', this.repeat);
  }

  /* ---------- sleep timer ---------- */
  startSleep(mode) {
    this.cancelSleep(true);
    if (mode === 'end') {
      this.sleepEnd = true;
    } else {
      this.sleepAt = Date.now() + Number(mode) * 60000;
    }
    this.sleepTimer = setInterval(() => this.sleepTick(), 500);
    this.emit('sleepchange', this.sleepInfo());
  }
  sleepInfo() {
    if (this.sleepEnd) return { mode: 'end' };
    if (!this.sleepAt) return null;
    return { mode: 'timer', remainMs: Math.max(0, this.sleepAt - Date.now()) };
  }
  sleepTick() {
    if (this.sleepEnd) return;
    const remain = this.sleepAt - Date.now();
    if (remain <= 0) {
      this.pause();
      this.cancelSleep();
      return;
    }
    if (remain < 15000) {
      this.fadeFactor = Math.max(0, remain / 15000);
      this.applyVolume();
    }
    this.emit('sleepchange', this.sleepInfo());
  }
  cancelSleep(silent = false) {
    clearInterval(this.sleepTimer);
    this.sleepTimer = null;
    this.sleepAt = 0;
    this.sleepEnd = false;
    this.fadeFactor = 1;
    this.applyVolume();
    if (!silent) this.emit('sleepchange', null);
  }
}
