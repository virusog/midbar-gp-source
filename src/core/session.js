import { Car, DT, collide } from './car.js';
import { Damage } from './damage.js';
import { Driver } from './ai.js';
import { rng } from './math.js';

const GHOST_HZ = 20;
export const DIFF = { easy: { skill: .84, name: 'Любитель' }, mid: { skill: .905, name: 'Клубный' }, hard: { skill: .955, name: 'Профи' }, alien: { skill: .995, name: 'Инопланетянин' } };
const NAMES = ['Ноам', 'Итай', 'Майя', 'Йонатан', 'Дана', 'Омер', 'Шира', 'Лиор', 'Тамар'];
const COLORS = ['#3550a5', '#f4f1ea', '#1f8a5b', '#d7263d', '#6a4c93', '#f29e4c', '#111418', '#19a7ce', '#8d99ae'];

/** Lap bookkeeping for one car */
class Timer {
  constructor(track) { this.t = track; this.lap = 0; this.start = 0; this.progress = 0; this.last = null; this.best = null; this.valid = true; this.sec = [null, null, null]; this.sector = 0; this.laps = []; this.trace = new Float32Array(track.n).fill(NaN); this.bestTrace = null; this.wrong = 0; this.finished = false; this.off = 0; this.secStart = 0; this.bestSec = [null, null, null]; }
  begin(car) { this.s = car.loc.s = this.t.locate(car.p[0], car.p[2], car.loc.i).s; this.progress = !this.t.open && this.s > this.t.length / 2 ? this.s - this.t.length : this.s; }
}

export class Session {
  constructor(track, playerSpec, opts = {}) {
    const o = this.o = { mode: 'time', laps: 5, opponents: 5, diff: 'mid', assist: {}, rivals: null, seed: 1, damage: 'off', ...opts }; // damage: off, look (body only), full
    this.track = track; this.time = 0; this.acc = 0; this.alpha = 0; this.events = []; this.over = false; this.demo = !!o.demo;
    const r = rng(o.seed * 31 + 7), n = o.mode === 'race' ? o.opponents : 0; this.cars = []; this.meta = []; this.drivers = [];
    const slot = o.mode === 'race' ? Math.min(n, o.gridPos ?? n) : 0;
    this.player = new Car(playerSpec, track, 0); Object.assign(this.player.assist, o.assist); this.cars.push(this.player); this.meta.push({ name: 'Ты', color: o.color || playerSpec.color, no: 7, player: true });
    if (this.demo) this.drivers[0] = new Driver(this.player, track, { skill: .93, seed: 3 });
    const paints = COLORS.filter((c) => c !== this.meta[0].color), base = DIFF[o.diff].skill, names = [...NAMES].sort(() => r() - .5);
    for (let i = 0; i < n; i++) { const c = new Car(playerSpec, track, i + 1); this.cars.push(c); this.meta.push({ name: names[i], color: paints[i % paints.length], no: 11 + Math.floor(r() * 80) }); this.drivers[i + 1] = new Driver(c, track, { skill: base * (1.012 - .009 * i + (r() - .5) * .008), seed: i + 2 + o.seed }); }
    let s = 0; this.cars.forEach((c, i) => { if (i === 0) c.reset(slot); else { if (s === slot) s++; c.reset(s++); } });
    if (o.mode !== 'race') { const p = track.pointAt(track.startS - (track.open ? 12 : this.demo ? 30 : 60), 0); this.player.place(p.x, p.z, p.tx, p.tz); }
    if (o.damage !== 'off') this.cars.forEach((c, i) => (c.damage = new Damage(c, o.damage === 'full', i ? .75 : 1)));
    this.timers = this.cars.map((c) => { const t = new Timer(track); t.begin(c); return t; });
    this.state = o.mode === 'race' ? 'grid' : 'run'; this.lights = 0; this.hold = 1.6; this.holdRnd = .6 + r() * 1.6;
    this.order = this.cars.map((_, i) => i); this.rec = []; this.recT = 0; this.ghost = null; this.bestGhost = null; this.finishT = null;
  }
  setGhost(g) { // {time, hz, data: Float32Array [x,y,z,qx,qy,qz,qw]…, trace}
    this.ghost = g; const t = this.timers[0]; if (g) { t.best = g.time; if (g.trace) t.bestTrace = Float32Array.from(g.trace); if (g.sectors) t.bestSec = [...g.sectors]; }
  }
  ghostPose(out) {
    const g = this.ghost, t = this.timers[0]; if (!g || t.lap < 1) return false; const f = (this.time - t.start) * g.hz, i = Math.floor(f), n = g.data.length / 7; if (i < 0 || i >= n - 1) return false; const u = f - i, a = i * 7, b = a + 7, d = g.data;
    for (let k = 0; k < 7; k++) out[k] = d[a + k] + (d[b + k] - d[a + k]) * u; const l = Math.hypot(out[3], out[4], out[5], out[6]); for (let k = 3; k < 7; k++) out[k] /= l; return true;
  }
  update(frameDt) {
    this.acc += Math.min(frameDt, .1); let n = 0; while (this.acc >= DT && n++ < 60) { this.step(); this.acc -= DT; } if (n >= 60) this.acc = 0; this.alpha = this.acc / DT;
  }
  step() {
    const T = this.track; this.tick = (this.tick || 0) + 1;
    if (this.state === 'grid') { this.hold -= DT; if (this.hold <= 0) { if (this.lights < 5) { this.lights++; this.hold = this.lights === 5 ? this.holdRnd : .85; this.events.push({ type: 'light', n: this.lights }); } else { this.state = 'run'; this.events.push({ type: 'go' }); this.timers.forEach((t) => { t.start = this.time; t.secStart = this.time; }); } } }
    const held = this.state === 'grid'; if (!held) this.time += DT; const aiTick = this.tick % 4 === 0;
    for (let i = 0; i < this.cars.length; i++) {
      const c = this.cars[i], d = this.drivers[i];
      if (d && T.open && this.timers[i].finished && this.timers[i].progress > T.length - 26) { c.controls.throttle = 0; c.controls.brake = .8; } // end of the road
      else if (d && aiTick && !held) { if (this.timers[i].finished) d.pace = .72; if (d.update(DT * 4, this.cars)) { c.damage?.reset(); this.events.push({ type: 'recover', car: i }); } }
      const fixing = c.fix > 0; if (fixing) { c.controls.throttle = 0; c.controls.up = c.controls.down = false; if ((c.fix -= DT) <= 0) { c.damage?.reset(); this.events.push({ type: 'fixed', car: i }); } }
      if (held || fixing) { const th = c.controls.throttle, up = c.controls; const keep = [up.brake, up.hand]; up.brake = 1; up.hand = 1; if (i && held) up.throttle = .55; const g = c.gear; c.gear = 0; const au = c.assist.auto; c.assist.auto = false; c.step(DT); c.assist.auto = au; c.gear = Math.max(1, g); up.brake = keep[0]; up.hand = keep[1]; up.throttle = th; } else c.step(DT);
    }
    if (this.cars.length > 1) { for (let i = 0; i < this.cars.length; i++) for (let j = i + 1; j < this.cars.length; j++) { const h = collide(this.cars[i], this.cars[j]); if (h > 1 && (i === 0)) this.events.push({ type: 'contact', v: h, with: j }); } if (this.tick % 24 === 0) this.#wakes(); }
    if (!held && this.tick % 2 === 0) for (let i = 0; i < this.cars.length; i++) this.#timing(i);
    if (this.tick % 48 === 0) this.#standings();
    if (!held && this.o.mode !== 'race') this.#record();
  }
  #wakes() { for (const c of this.cars) { let w = 1; for (const o of this.cars) { if (o === c) continue; const dx = o.p[0] - c.p[0], dz = o.p[2] - c.p[2], f = c.forward, a = dx * f[0] + dz * f[2], l = Math.abs(dx * f[2] - dz * f[0]); if (a > 3 && a < 26 && l < 1.8) w = Math.min(w, .72 + .28 * (a / 26)); } c.wake = w; } }
  #timing(i) {
    const c = this.cars[i], t = this.timers[i], T = this.track, L = T.locate(c.p[0], c.p[2], c.loc.i), s0 = t.s, s1 = L.s; let ds = s1 - s0; if (!T.open) { if (ds < -T.length / 2) ds += T.length; if (ds > T.length / 2) ds -= T.length; } t.s = s1; const p0 = t.progress; t.progress += ds;
    const f = c.forward, dir = f[0] * T.tx[L.i] + f[2] * T.tz[L.i]; t.wrong = dir < -.4 && c.speed > 3 ? t.wrong + DT * 2 : 0;
    const all = c.wheels.every((w) => Math.abs(w.lat) > T.hw[w.hint < 0 ? L.i : w.hint] + 1.2); if (all) { t.off += DT * 2; if (t.off > .12 && t.valid && t.lap > 0) { t.valid = false; if (i === 0) this.events.push({ type: 'invalid' }); } } else t.off = 0;
    if (t.finished) return;
    const lineOf = (s) => (T.open ? (s < T.startS ? 0 : s < T.finishS ? 1 : 2) : Math.floor(s / T.length)), line = lineOf(t.progress), l0 = lineOf(p0), at0 = T.open ? (line === 2 ? T.finishS : T.startS) : line * T.length;
    if (line > l0 && line > t.maxLine || (t.maxLine === undefined && line > l0)) { // crossed the line going forwards
      t.maxLine = line; const cross = this.time - DT * 2 * (ds > 0 ? (t.progress - at0) / ds : 0);
      if (t.lap > 0) this.#lapDone(i, cross); t.lap++; t.start = cross; t.secStart = cross; t.sector = 0; t.valid = true; t.trace.fill(NaN); t.off = 0; if (i === 0) { this.rec = []; this.recT = 0; if (t.lap === 1) this.events.push({ type: 'lapstart' }); }
      if (this.demo ? false : T.open ? this.o.mode === 'time' && t.lap > 1 : this.o.mode === 'race' && t.lap > this.o.laps) { t.finished = true; t.total = cross; this.events.push({ type: 'finish', car: i, time: cross }); if (i === 0) { this.over = true; this.finishT = this.time; } }
    }
    if (t.lap > 0) {
      const at = this.time - t.start; if (isNaN(t.trace[L.i])) t.trace[L.i] = at;
      if (t.sector < 2 && s1 > T.sectors[t.sector] && s1 < T.sectors[t.sector] + 60) { const v = this.time - t.secStart, k = t.sector; const pb = t.bestSec[k]; t.sec[k] = v; if (t.valid && (pb == null || v < pb)) t.bestSec[k] = v; if (i === 0) this.events.push({ type: 'sector', n: k + 1, time: v, best: pb }); t.sector++; t.secStart = this.time; }
      t.delta = t.bestTrace && !isNaN(t.bestTrace[L.i]) ? at - t.bestTrace[L.i] : null;
    }
  }
  #lapDone(i, cross) {
    const t = this.timers[i], time = cross - t.start, v = cross - t.secStart, ok = t.valid && t.sector === 2; const pb = t.bestSec[2]; t.sec[2] = v; if (ok && (pb == null || v < pb)) t.bestSec[2] = v; t.last = time; t.laps.push({ time, valid: ok, sec: [...t.sec] }); const prev = t.best, better = ok && (prev == null || time < prev);
    if (better) { t.best = time; const tr = Float32Array.from(t.trace); for (let k = 1; k < tr.length; k++) if (isNaN(tr[k])) tr[k] = tr[k - 1]; t.bestTrace = tr; if (i === 0 && this.o.mode !== 'race' && !this.demo) { this.ghost = { time, hz: GHOST_HZ, data: Float32Array.from(this.rec), trace: tr, sectors: [...t.sec] }; this.events.push({ type: 'ghost', ghost: this.ghost }); } }
    if (i === 0) this.events.push({ type: 'lap', time, valid: ok, best: better, prev, n: t.lap });
  }
  #record() { const t = this.timers[0]; if (t.lap < 1) return; const e = this.time - t.start; if (e >= this.recT) { const c = this.player; this.rec.push(...c.p, ...c.q); this.recT += 1 / GHOST_HZ; } }
  #standings() { const k = (i) => { const t = this.timers[i]; return t.finished ? 1e9 - t.total : t.progress; }; this.order.sort((a, b) => k(b) - k(a)); }
  get position() { return this.order.indexOf(0) + 1; }
  /** seconds between two cars, from progress and the follower's pace */
  gap(a, b) { const A = this.timers[a], B = this.timers[b]; if (A.finished && B.finished) return A.total - B.total; return (B.progress - A.progress) / Math.max(12, this.cars[a].speed); }
  /** back on the road. Outside a race the lap is lost anyway, so the car comes back whole */
  recover() { const c = this.player; if (c.fix > 0) return; c.recover(); if (this.o.mode !== 'race') c.damage?.reset(); const t = this.timers[0]; if (t.lap > 0) t.valid = this.o.mode === 'race'; }
  /** full repair. In a race the car stands still while it is being fixed; returns the seconds it takes */
  repair() { const c = this.player, D = c.damage; if (!D || !D.log.length || c.fix > 0 || this.timers[0].finished) return 0; if (this.o.mode !== 'race') { this.recover(); return 0; } if (this.state === 'grid') return 0; const l = this.track.locate(c.p[0], c.p[2], c.loc.i), o = this.track.pointAt(l.s, (l.lat < 0 ? -1 : 1) * Math.max(0, l.hw - 1.3)); c.place(o.x, o.z, o.tx, o.tz); c.fix = 3 + Math.round(9 * D.total); return c.fix; }
}
