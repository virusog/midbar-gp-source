import { clamp, rng, noise2 } from './math.js';

/** Drives the same physics car as the player: pure pursuit on the racing line + friction-aware speed target. */
export class Driver {
  constructor(car, track, { skill = .95, seed = 1 } = {}) {
    this.car = car; this.t = track; this.skill = skill; this.thin = track.length > 9000; /* the Nordschleife: narrow, bumpy, no run-off */ this.prof = track.speedProfile(car.spec, this.thin ? .885 : 1).v; const r = rng(seed * 977 + 5); this.seed = r() * 99; this.off = 0; this.offT = 0; this.bias = (r() - .5) * .5; this.stuck = 0; this.steer = 0; this.time = 0; this.margin = track.open ? .945 : 1; /* no run-off on a mountain road */ Object.assign(car.assist, { abs: true, tc: true, esc: true, auto: true }); this.pace = 1;
  }
  update(dt, others = []) {
    const c = this.car, t = this.t, n = t.n, s = c.spec, v = Math.max(0, c.vx), i = c.loc.i, L = t.locate(c.p[0], c.p[2], i), lat = L.lat, ls = L.s; this.time += dt;
    // --- traffic: pick a side, follow if there is no room
    let want = 0, follow = Infinity;
    for (const o of others) {
      if (o === c) continue; let ds = t.s[o.loc.i] - ls; if (!t.open) { if (ds > t.length / 2) ds -= t.length; if (ds < -t.length / 2) ds += t.length; } if (ds < -6 || ds > 12 + v * 1.1) continue;
      const ol = t.locate(o.p[0], o.p[2], o.loc.i).lat, closing = v - o.vx, sep = (s.size[0] + o.spec.size[0]) / 2 + .55;
      if (ds > -5.5 && ds < 5.5) { if (Math.abs(ol - lat) < sep + .7) want += Math.sign(lat - ol || 1) * (sep + .6 - Math.abs(ol - lat)); }
      else if (ds > 0 && (closing > -1 || ds < 12)) { const lo = -L.hw + 1.2, hi = L.hw - 1.2, my = t.line[t.w(i + Math.round(ds / t.ds))] + this.off, clash = Math.abs(my - ol) < sep; if (clash) { const l = ol - sep, r = ol + sep, okl = l > lo, okr = r < hi; const side = okl && okr ? (Math.abs(l - lat) < Math.abs(r - lat) ? l : r) : okl ? l : okr ? r : null; if (side !== null) want += side - my + this.off; if (Math.abs(ol - lat) < sep - .25) follow = Math.min(follow, o.vx + Math.max(-3, (ds - s.size[2] - 2.2) * .9)); } }
    }
    this.offT = clamp(want, -7, 7); const rate = (Math.abs(want) > .01 ? 3.6 : 1.3) * dt; this.off += clamp(this.offT - this.off, -rate, rate);
    // --- steering
    const look = 3.6 + v * .235, k = t.w(i + Math.round(look / t.ds)), hw = t.hw[k] - 1.0, wander = noise2(this.time * .35, this.seed) * (1 - this.skill) * 3.2;
    const lt = clamp(t.line[k] + this.off + wander + this.bias * .4, -hw, hw), x = t.x[k] - t.tz[k] * lt, z = t.z[k] + t.tx[k] * lt, R = c.R;
    const dx = x - c.p[0], dz = z - c.p[2], lx = R[0] * dx + R[6] * dz, lz = -(R[2] * dx + R[8] * dz), d2 = lx * lx + lz * lz;
    let del = Math.atan2(2 * c.L * lx, d2) * (1 + (v / 60) ** 2 * .9); const beta = v > 4 ? Math.atan2(R[0] * c.v[0] + R[6] * c.v[2], v) : 0; del += beta * .55; // counter-steer
    if (lz < 0) del = Math.sign(lx) * s.steer.max; const slipLim = s.tyre.ap[0] * 1.15 + Math.abs(Math.atan(c.L * (-c.w[1]) / Math.max(v, 5))); if (v > 8) del = clamp(del, -slipLim, slipLim);
    const tg = clamp(del / s.steer.max, -1, 1); this.steer += clamp(tg - this.steer, -dt * 5.5, dt * 5.5); c.controls.steer = this.steer;
    // --- speed
    const g = this.skill * this.pace * this.margin, at = (m) => this.prof[t.w(i + Math.round(m / t.ds))] * g; let vt = Math.min(at(v * .06), at(v * .16) + .4, at(v * .3) + 2.4); const offLine = Math.abs(lat - t.line[i]); if (Math.abs(t.lk[t.w(i + 5)]) > .012) vt *= 1 - Math.min(.09, Math.max(0, offLine - .8) * .022); vt = Math.min(vt, Math.max(2, follow));
    if (Math.abs(lat) > L.hw + .4) vt = Math.min(vt, 19); else if ((t.open || this.thin) && Math.abs(lat) > L.hw - s.size[0] / 2 - .1) vt *= .9; // narrow road: back off before the edge
    const e = vt - v; let th = clamp(e * .55 + .32, 0, 1), br = clamp(-e * .3 - .06, 0, 1); const use = Math.abs(c.ay) / s.tyre.mu; if (th > .3) th *= clamp(1.35 - use * (v < 30 ? .62 : .3), .3, 1); if (e > 3 && Math.abs(this.steer) < .12) th = 1; if (br > 0) th = 0; br *= clamp(1.25 - use * .55, .35, 1);
    c.controls.throttle = th; c.controls.brake = br;
    // --- unstick
    if (v < 1.2 && c.gear > 0) this.stuck += dt; else if (v > 3) this.stuck = 0; if (this.stuck > 3.2 || c.R[4] < .25) { this.stuck = 0; c.recover(); this.off = 0; return true; } return false;
  }
}
