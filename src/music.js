import { tr } from './i18n.js';
import { NATIVE } from './native.js';

/** Soundtrack: instrumentals made in Suno for this game. Each belongs to a circuit (`also`: plays there too), «Midbar» is the title theme.
 *  A replaced recording needs a new file name: players keep the old one in their cache. */
export const TUNES = [
  { id: 'midbar', name: 'Midbar', mood: 'desert' },
  { id: 'negev-sprint', name: 'Negev Sprint', mood: 'drive', track: 'motorcity' },
  { id: 'arad-dust', name: 'Arad Dust', mood: 'drive', track: 'arad' },
  { id: 'corkscrew', name: 'Corkscrew', mood: 'drive', track: 'laguna', also: 'poria' },
  { id: 'scorpion-pass', name: 'Scorpion Pass', mood: 'focus', track: 'akrabim' },
  { id: 'eifel-fog', name: 'Eifel Fog', mood: 'focus', track: 'nurburgring' },
  { id: 'jordan-valley-heat', name: 'Jordan Valley Heat', mood: 'desert', track: 'pezael' },
  { id: 'white-city-nights', name: 'White City Nights', mood: 'calm', track: 'telaviv' },
  { id: 'red-sea-lights', name: 'Red Sea Lights', mood: 'calm', track: 'eilat', also: 'haifa' },
];
export const MOODS = [['auto', tr('Под трассу'), tr('у каждой своя тема')], ['drive', tr('Драйв'), tr('рок и брейкбит')], ['focus', tr('Концентрация'), tr('техно и драм-н-бейс')], ['desert', tr('Пустыня'), tr('уд и дарбука')], ['calm', tr('Спокойно'), tr('вечер у моря')], ['off', tr('Без музыки')]];
export const moodName = (m) => MOODS.find((x) => x[0] === m)?.[1] || '';

/** what plays in this mood, in order; «auto» starts with the theme of the circuit and goes on to its kin */
export function playlist(mood, place) {
  if (mood === 'off') return []; if (mood !== 'auto') return TUNES.filter((t) => t.mood === mood);
  const a = TUNES.find((t) => place && t.track === place) || TUNES.find((t) => place && t.also === place) || TUNES[0]; return [a, ...TUNES.filter((t) => t !== a && t.mood === a.mood), ...TUNES.filter((t) => t.mood !== a.mood)];
}

const CACHE = 'gp-music-1', LEVEL = { menu: .7, drive: 1, result: .8, pause: .45 };
// a tenth of a second of silence: played on the first tap, it lets Safari start the later tunes without one
const HUSH = () => 'data:audio/wav;base64,' + btoa('RIFF\x44\x03\0\0WAVEfmt \x10\0\0\0\x01\0\x01\0\x40\x1f\0\0\x40\x1f\0\0\x01\0\x08\0data\x20\x03\0\0' + '\x80'.repeat(800));
/** whole file as a blob: plays without a network next time, and needs no range requests from the service worker */
async function load(id) {
  const u = `${import.meta.env.BASE_URL}music/${id}.mp3`, get = async () => { const r = await fetch(u); if (!r.ok || /html/.test(r.headers.get('content-type') || '')) throw new Error(u); return r; };
  if (NATIVE || !import.meta.env.PROD || typeof caches === 'undefined') return (await get()).blob();
  let c = null; try { c = await caches.open(CACHE); const m = await c.match(u); if (m) return m.blob(); } catch { c = null; }
  const r = await get(); if (c) c.put(u, r.clone()).catch(() => {}); return r.blob();
}

export class Music {
  /** say(tune) is called when another tune starts */
  constructor(audio, S, say) { this.a = audio; this.S = S; this.say = say; this.cur = null; this.place = null; this.scene = 'menu'; this.n = 0; this.bad = 0; }
  get on() { return this.S.music !== 'off'; }
  get list() { return playlist(this.S.music, this.place); }
  /** any tap or key: browsers let sound start only from one */
  wake() {
    if (!this.on || !this.S.vol || document.hidden) return; if (this.a.ctx?.state !== 'running') this.a.init()?.catch?.(() => {}); if (!this.a.ctx) return;
    if (!this.el) {
      const e = this.el = document.createElement('audio'); e.preload = 'auto'; e.src = HUSH(); e.play().catch(() => {}); this.g = this.a.ctx.createGain(); this.g.gain.value = 0; this.a.ctx.createMediaElementSource(e).connect(this.g).connect(this.a.out);
      e.addEventListener('ended', () => this.live && this.next()); e.addEventListener('error', () => this.live && this.skip());
      const m = navigator.mediaSession; if (m) for (const [k, f] of [['nexttrack', () => this.next()], ['previoustrack', () => this.next(-1)], ['play', () => this.resume()], ['pause', () => e.pause()]]) try { m.setActionHandler(k, f); } catch { /* not known here */ }
    }
    if (!this.cur) this.play(this.first()); else if (this.live) { if (this.el.paused) this.resume(); } else if (!this.busy && this.bad < 3) this.play(this.cur);
  }
  first() { const l = this.list; return this.S.music === 'auto' ? l[0] : l[Math.floor(Math.random() * l.length)]; }
  resume() { if (this.live && this.on && this.S.vol) this.el.play().catch(() => {}); }
  level(k = .25) { if (this.g) this.g.gain.setTargetAtTime(this.on && this.live ? this.S.mvol * Math.min(1.25, this.S.vol / .8) * LEVEL[this.scene] : 0, this.a.ctx.currentTime, k); }
  async play(t) {
    if (!t) return; this.cur = t; this.say?.(t); if (!this.el) return; const n = ++this.n; this.busy = true; this.live = false; this.level(.09);
    try {
      const [b] = await Promise.all([load(t.id), new Promise((r) => setTimeout(r, this.url ? 320 : 0))]); if (n !== this.n) return; this.el.pause(); if (this.url) URL.revokeObjectURL(this.url);
      this.el.src = this.url = URL.createObjectURL(b); this.live = true; this.busy = false; this.level(.3); if (!document.hidden && this.on && this.S.vol) await this.el.play(); this.bad = 0;
      if (navigator.mediaSession && window.MediaMetadata) navigator.mediaSession.metadata = new MediaMetadata({ title: t.name, artist: 'MIDBAR GP' });
    } catch { if (n === this.n && !this.live) { this.busy = false; this.skip(); } } // not loaded; a refused play() waits for the next tap
  }
  /** a tune that will not load gives way to the next one; without a network give up until the next choice */
  skip() { this.live = false; if (++this.bad < 3) this.next(); }
  next(d = 1) { const l = this.list; if (!l.length) return; const i = l.indexOf(this.cur); this.play(l[i < 0 ? 0 : (i + d + l.length) % l.length]); }
  mood(m) {
    this.S.music = m; this.bad = 0; if (m === 'off') { this.n++; this.live = this.busy = false; this.level(.12); this.cur = null; this.el?.pause(); return; }
    if (!this.el) { this.cur = null; return this.wake(); } if (m === 'auto' || !this.list.includes(this.cur)) { const t = this.first(); if (t !== this.cur || !this.live) this.play(t); } }
  /** the player came to another circuit: with «auto» its own theme starts */
  at(place) { if (this.place === place) return; this.place = place; this.bad = 0; if (this.S.music === 'auto' && this.el && this.list[0] !== this.cur) this.play(this.list[0]); }
  pick(id) { const t = TUNES.find((x) => x.id === id); if (!t) return; this.bad = 0; if (!this.on) this.S.music = t.mood; if (!this.el) { this.cur = t; this.wake(); } this.play(t); }
  set(scene) { this.scene = scene; this.level(); }
  volume() { this.level(.08); if (!this.S.vol) this.el?.pause(); else if (!this.el || !this.cur) this.wake(); else this.resume(); }
  hidden(h) { if (h) this.el?.pause(); else this.resume(); }
}
