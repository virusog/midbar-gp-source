import { clamp } from './math.js';

/**
 * What crashes do to one car. Works in body space (X right, Y up from the ground, Z backwards), knows nothing about drawing:
 * `log` is a list of crushes and scuffs for the renderer, the rest feeds back into the physics when `mech` is on.
 */
export class Damage {
  constructor(car, mech = true, soft = 1) { this.car = car; this.mech = mech; this.soft = soft; this.rearEngine = car.spec.a > car.spec.b * 1.15; this.rev = 0; this.r0 = car.wheels.map((w) => w.r); this.reset(); }
  reset() {
    this.rev++; this.log = []; this.pend = null; this.time = 0; this.rub = [0, 0, 0, 0, 0, 0, 0]; this.front = this.rear = this.left = this.right = this.roof = this.engine = this.glass = 0; this.wheel = [0, 0, 0, 0]; this.toe = [0, 0, 0, 0]; this.flat = [false, false, false, false]; this.lamp = [0, 0, 0, 0]; // front left, front right, rear left, rear right
    this.off = { wing: false, splitter: false, mirrorL: false, mirrorR: false }; this.car.wheels.forEach((w, i) => (w.r = this.r0[i])); this.#sum();
  }
  /** physics multipliers and one number for the whole car */
  #sum() {
    const m = this.mech ? 1 : 0, s = Math.max(this.left, this.right); this.power = 1 - m * .5 * this.engine; this.af = 1 - m * (.35 * this.front + (this.off.splitter ? .35 : 0)); this.ar = 1 - m * (.2 * this.rear + (this.off.wing ? .6 : 0)); this.cd = 1 + m * (.22 * this.front + .1 * this.rear + .06 * s);
    this.grip = this.wheel.map((w, i) => 1 - m * (this.flat[i] ? .42 : .2 * w)); this.drag = this.flat.map((f) => (m && f ? .035 : 0)); this.total = clamp(Math.max(this.front, this.rear, s, this.roof) * .45 + this.engine * .3 + Math.max(...this.wheel) * .3, 0, 1);
  }
  body(x, y, z) { const { R, p, spec } = this.car, a = x - p[0], b = y - p[1], c = z - p[2]; return [R[0] * a + R[3] * b + R[6] * c, R[1] * a + R[4] * b + R[7] * c + spec.cgH, R[2] * a + R[5] * b + R[8] * c]; }
  dir(x, y, z) { const R = this.car.R; return [R[0] * x + R[3] * y + R[6] * z, R[1] * x + R[4] * y + R[7] * z, R[2] * x + R[5] * y + R[8] * z]; }
  /** contact at a world point, normal into the car, closing speed m/s. One crash arrives as several contacts: they are gathered for 60 ms */
  hit(x, y, z, nx, ny, nz, v, wide) {
    v *= this.soft; if (v < 2.2) return; const c = this.body(x, y, z), n = this.dir(nx, ny, nz), P = this.pend;
    if (P && P.n[0] * n[0] + P.n[1] * n[1] + P.n[2] * n[2] > .8) { const w = v / (P.w + v); for (let k = 0; k < 3; k++) P.c[k] += (c[k] - P.c[k]) * w; P.w += v; P.v = Math.max(P.v, v); return; }
    if (P) this.#crush(P); this.pend = { c, n, v, w: v, wide, t: .06 };
  }
  /** sliding along something: paint only. k tells contacts apart, so that each leaves its own mark */
  scuff(k, x, y, z, nx, nz, d) { if ((this.rub[k] += d) < .7 || this.log.length > 400) return; this.rub[k] = 0; this.log.push({ scuff: 1, c: this.body(x, y, z), n: this.dir(nx, 0, nz), k: .16 }); }
  tick(dt) { this.time += dt; if (this.pend && (this.pend.t -= dt) <= 0) { const p = this.pend; this.pend = null; this.#crush(p); } }
  #crush({ c, n, v, wide }) {
    const s = clamp((v - 2.2) / 17, 0, 1), W = this.car.wheels, up = (k, d) => (this[k] = Math.min(1, this[k] + d)), f = Math.max(0, n[2]), r = Math.max(0, -n[2]), side = Math.abs(n[0]), roof = Math.max(0, -n[1]);
    this.log.push({ c, n, d: Math.min(.24, (v - 2.2) * .0145), wide, s, seed: this.log.length * 1.7 + v }); up('front', f * f * s * 1.25); up('rear', r * r * s * 1.25); up(n[0] > 0 ? 'left' : 'right', side * side * s * 1.1); up('roof', roof * s * 1.3);
    up('engine', Math.max(0, s - .12) * (this.rearEngine ? r * r * 1.05 + f * f * .35 : f * f * 1.05)); up('glass', Math.max(0, s - .35) * .95 + roof * s * .8);
    if (roof < .5) W.forEach((w, i) => { const k = clamp(1.15 - Math.hypot(Math.max(0, Math.abs(c[0] - w.x) - (wide ? .55 : 0)), c[2] - w.z) / 1.15, 0, 1) * s; if (k <= 0) return; this.wheel[i] = Math.min(1, this.wheel[i] + k * 1.25); const sx = Math.sign(w.x); this.toe[i] = clamp(this.toe[i] - sx * (w.front ? 1 : -1) * k * .03 * (side + .35), -.032, .032); if (this.wheel[i] > .92 && s > .35 && !this.flat[i]) { this.flat[i] = true; if (this.mech) w.r = this.r0[i] - .03; } this.lamp[i] = Math.min(1, this.lamp[i] + k * (w.front ? f + .3 : r + .3) * 1.6); });
    const o = this.off, z = c[2]; if (this.front > .42) o.splitter = true; if (this.rear > .45 || this.roof > .3) o.wing = true; if (Math.abs(z + .5) < 1.2 && side * s > .16 || roof * s > .2 || this.left > .45) if (n[0] > 0 || roof > .3) o.mirrorL = true; if (Math.abs(z + .5) < 1.2 && side * s > .16 || roof * s > .2 || this.right > .45) if (n[0] < 0 || roof > .3) o.mirrorR = true; this.last = s; this.#sum();
  }
}
