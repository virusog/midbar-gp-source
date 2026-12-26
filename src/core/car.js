import { clamp, lerp } from './math.js';
import { SURF } from './track.js';

export const DT = 1 / 480;
const G = 9.81, RHO = 1.16, RPM = 30 / Math.PI;

/** normalised magic formula, peak = 1 at s = 1, falls to sin(C·π/2) when fully sliding */
const mf = (s, C, B) => Math.sin(C * Math.atan(B * s));

/**
 * Rigid body with four independent suspension struts and combined-slip tyres with relaxation length.
 * Body axes: X right, Y up, Z backwards. Steering + = right.
 */
export class Car {
  constructor(spec, track, id = 0) {
    this.spec = spec; this.track = track; this.id = id;
    this.p = [0, 0, 0]; this.q = [0, 0, 0, 1]; this.v = [0, 0, 0]; this.w = [0, 0, 0];
    this.pp = [0, 0, 0]; this.pq = [0, 0, 0, 1];
    this.R = new Float64Array(9);
    const L = spec.a + spec.b, m = spec.mass, B = Math.tan(Math.PI / 2 / spec.tyre.C); this.mfB = B; this.L = L;
    this.wheels = [0, 1, 2, 3].map((i) => {
      const f = i < 2, ax = f ? 0 : 1, load = m * G * (f ? spec.b : spec.a) / L / 2, mc = load / G, w0 = 2 * Math.PI * spec.freq[ax], k = mc * w0 * w0, c0 = load / k, r = spec.radius[ax];
      const free = c0 + .06; // strut length at zero load
      return { i, front: f, ax, x: (i % 2 ? 1 : -1) * spec.track[ax] / 2, z: f ? -spec.a : spec.b, y: free - c0 + r - spec.cgH, r, k, cb: 2 * spec.zeta[0] * Math.sqrt(k * mc), cr: 2 * spec.zeta[1] * Math.sqrt(k * mc), load0: load, free, c0,
        comp: c0, len: free - c0, spin: 0, ang: 0, steer: 0, ux: 0, uy: 0, fz: load, kappa: 0, alpha: 0, slip: 0, fx: 0, fy: 0, type: 0, hint: -1, abs: 1, temp: 62, brakeT: 0, I: .5 * (f ? 19 : 21) * r * r * 1.15 + .15, cx: 0, cy: 0, cz: 0, ground: true, vs: 0, lat: 0 };
    });
    this.controls = { throttle: 0, brake: 0, steer: 0, hand: 0, up: false, down: false };
    this.assist = { abs: true, tc: true, esc: false, auto: true }; this.damage = null; // Damage, when crashes leave marks
    this.reset(0);
  }
  get speed() { return Math.hypot(this.v[0], this.v[1], this.v[2]); }
  get forward() { const R = this.R; return [-R[2], -R[5], -R[8]]; }
  /** longitudinal ground speed, signed */
  get vx() { const R = this.R, v = this.v; return -(R[2] * v[0] + R[5] * v[1] + R[8] * v[2]); }
  get rpm() { return this.we * RPM; }
  place(x, z, dx, dz) {
    const t = this.track, g = t.grid.sample(x, z); const h = t.contact(x, z, -1).height;
    const yaw = Math.atan2(-dx, -dz), S = Math.sin(yaw / 2), C = Math.cos(yaw / 2); this.q = [0, S, 0, C];
    // tilt to the slope
    const n = [-g[1], 1, -g[2]], l = Math.hypot(...n); const ax = n[2] / l, az = -n[0] / l, an = Math.hypot(ax, az); if (an > 1e-5) { const th = Math.asin(Math.min(1, an)) / 2, s = Math.sin(th) / an; this.q = qmul([ax * s, 0, az * s, Math.cos(th)], this.q); }
    this.p = [x, h + this.spec.cgH + .01, z]; this.v = [0, 0, 0]; this.w = [0, 0, 0];
    for (const w of this.wheels) { w.spin = w.ux = w.uy = 0; w.comp = w.c0; w.hint = -1; w.abs = 1; }
    this.we = this.spec.engine.idle / RPM; this.gear = 1; this.shiftT = 0; this.shiftTo = 1; this.tcCut = 1; this.revT = 0; this.escOn = 0; this.absOn = 0; this.tcOn = 0; this.clutch = 0; this.impact = 0; this.wallHit = 0; this.thr = 0; this.load = 0; this.scrape = 0; this.ax = this.ay = 0; this.air = 0;
    this.mats(); this.pp = [...this.p]; this.pq = [...this.q]; this.loc = { ...t.locate(x, z, -1) };
  }
  reset(slot) { const o = this.track.gridSlot(slot); this.place(o.x, o.z, o.tx, o.tz); }
  /** back on the road, facing the right way */
  recover() { const l = this.track.locate(this.p[0], this.p[2], this.loc.i), o = this.track.pointAt(l.s, clamp(l.lat, -l.hw * .5, l.hw * .5)); this.place(o.x, o.z, o.tx, o.tz); }
  mats() {
    const [x, y, z, w] = this.q, R = this.R;
    R[0] = 1 - 2 * (y * y + z * z); R[1] = 2 * (x * y - z * w); R[2] = 2 * (x * z + y * w);
    R[3] = 2 * (x * y + z * w); R[4] = 1 - 2 * (x * x + z * z); R[5] = 2 * (y * z - x * w);
    R[6] = 2 * (x * z - y * w); R[7] = 2 * (y * z + x * w); R[8] = 1 - 2 * (x * x + y * y);
  }
  torqueAt(rpm) { const c = this.spec.engine.curve; if (rpm <= c[0][0]) return c[0][1] * Math.max(.3, rpm / c[0][0]); for (let i = 1; i < c.length; i++) if (rpm < c[i][0]) return lerp(c[i - 1][1], c[i][1], (rpm - c[i - 1][0]) / (c[i][0] - c[i - 1][0])); return c[c.length - 1][1]; }
  ratio(g) { const s = this.spec; return g > 0 ? s.gears[g - 1] * s.final : g < 0 ? -s.reverse * s.final : 0; }
  shift(d) {
    if (this.shiftT > 0) return false; const to = this.gear + d, s = this.spec; if (to < -1 || to > s.gears.length) return false;
    if (to === -1 && this.vx > 2.5) return false; if (to === 1 && this.gear === 0 && this.vx < -2.5) return false;
    if (d < 0 && to > 0) { const r = Math.abs(this.vx) / s.radius[s.drive === 'fwd' ? 0 : 1] * this.ratio(to) * RPM; if (r > s.engine.red * 1.03) return false; }
    this.shiftTo = to; this.shiftT = s.shiftTime; this.shifted = d; return true;
  }
  #gearbox(dt, thr, brk) {
    const s = this.spec, E = s.engine, dw = s.drive === 'fwd' ? 0 : 2;
    if (this.shiftT > 0) { this.shiftT -= dt; if (this.shiftT <= 0) { this.gear = this.shiftTo; this.sinceShift = 0; } return; }
    this.sinceShift = (this.sinceShift || 0) + dt;
    if (!this.assist.auto || this.gear < 1) return;
    const vw = Math.max(0, this.vx) / s.radius[dw ? 1 : 0], r = (g) => vw * this.ratio(g) * RPM;
    const slipping = Math.max(this.wheels[dw].kappa, this.wheels[dw + 1].kappa) > s.tyre.kp * 2.2;
    if (this.rpm > E.shift && !slipping && thr > .15 && this.gear < s.gears.length && this.sinceShift > .12 && r(this.gear) > E.shift * .9) this.shift(1);
    else if (this.gear > 1 && this.sinceShift > (brk > .1 ? .1 : .45)) { const lo = r(this.gear - 1), lim = brk > .1 ? .86 : thr > .7 ? .74 : .5; if (lo < E.red * lim) this.shift(-1); }
  }
  step(dt) {
    const s = this.spec, T = s.tyre, R = this.R, p = this.p, v = this.v, w = this.w, W = this.wheels, c = this.controls, A = this.assist, tr = this.track;
    for (let i = 0; i < 3; i++) this.pp[i] = p[i]; for (let i = 0; i < 4; i++) this.pq[i] = this.q[i];
    let thr = c.throttle, brk = c.brake; const vx = this.vx, spd = Math.abs(vx);
    if (c.up) { this.shift(1); c.up = false; } if (c.down) { this.shift(-1); c.down = false; }
    if (A.auto) { // brake pedal doubles as reverse at standstill
      if (this.gear >= 1 && spd < .8 && brk > .4 && thr < .1) { this.revT += dt; if (this.revT > .25 && this.shiftT <= 0) { this.gear = -1; this.revT = 0; } }
      else if (this.gear < 0) { if (thr > .2 && vx > -.8) { this.gear = 1; } else { const t = thr; thr = brk; brk = t; } } else if (this.gear === 0) this.gear = 1; else this.revT = 0;
    }
    this.#gearbox(dt, thr, brk);
    this.thr += (thr - this.thr) * Math.min(1, dt * 28); // throttle body / manifold lag
    // --- steering, slight Ackermann
    const d = c.steer * s.steer.max, tb = s.track[0] / 2 / this.L;
    if (Math.abs(d) > 1e-4) { const t = Math.tan(d); W[0].steer = lerp(d, Math.atan(t / (1 + t * tb)), .6); W[1].steer = lerp(d, Math.atan(t / (1 - t * tb)), .6); } else W[0].steer = W[1].steer = d;
    const D = this.damage, bent = D?.mech ? D : null; if (D) { D.tick(dt); if (bent) { W[0].steer += D.toe[0]; W[1].steer += D.toe[1]; W[2].steer = D.toe[2]; W[3].steer = D.toe[3]; } else W[2].steer = W[3].steer = 0; }
    const wx = R[0] * w[0] + R[1] * w[1] + R[2] * w[2], wy = R[3] * w[0] + R[4] * w[1] + R[5] * w[2], wz = R[6] * w[0] + R[7] * w[1] + R[8] * w[2];
    let Fx = 0, Fy = -s.mass * G, Fz = 0, Tx = 0, Ty = 0, Tz = 0;
    const add = (fx, fy, fz, x, y, z) => { Fx += fx; Fy += fy; Fz += fz; const rx = x - p[0], ry = y - p[1], rz = z - p[2]; Tx += ry * fz - rz * fy; Ty += rz * fx - rx * fz; Tz += rx * fy - ry * fx; };
    const ux = R[1], uy = R[4], uz = R[7];
    // --- suspension
    let load = 0, grounded = 0;
    for (const o of W) {
      const mx = p[0] + R[0] * o.x + R[1] * o.y + R[2] * o.z, my = p[1] + R[3] * o.x + R[4] * o.y + R[5] * o.z, mz = p[2] + R[6] * o.x + R[7] * o.y + R[8] * o.z;
      const hx = mx - ux * (o.len + o.r), hz = mz - uz * (o.len + o.r);
      const g = tr.contact(hx, hz, o.hint < 0 ? this.loc.i : o.hint); o.hint = g.i; o.type = g.type; o.mu = g.mu; o.rr = g.rr; o.dig = g.dig; o.nx = g.nx; o.ny = g.ny; o.nz = g.nz; o.lat = g.lat;
      const un = Math.max(.25, ux * g.nx + uy * g.ny + uz * g.nz), dist = ((mx - hx) * g.nx + (my - g.height) * g.ny + (mz - hz) * g.nz) / un - o.r;
      const len = clamp(dist, o.free - s.travel[o.ax] - o.c0 - .02, o.free), comp = o.free - dist; o.rate = clamp((comp - o.pc) / dt || 0, -4, 4); o.pc = comp; o.comp = Math.max(0, comp); o.len = len; o.hit = comp > 0;
      o.cx = mx - ux * (len + o.r); o.cy = my - uy * (len + o.r); o.cz = mz - uz * (len + o.r);
    }
    for (const o of W) {
      if (!o.hit) { o.fz = 0; continue; }
      const other = W[o.i ^ 1], over = o.comp - o.c0 - s.travel[o.ax];
      let f = o.k * o.comp + (o.rate > 0 ? o.cb : o.cr) * o.rate + s.arb[o.ax] * (o.comp - other.comp) * .5; if (over > 0) f += 2.2e5 * over + 6e6 * over * over;
      o.fz = clamp(f, 0, o.load0 * 7); if (o.fz > 0) grounded++; load += o.fz;
    }
    this.air = grounded ? 0 : this.air + dt;
    // --- tyres
    const spdLow = Math.max(0, 1 - this.speed / 3); let absOn = 0;
    for (const o of W) {
      o.fx = o.fy = 0; const n0 = o.nx, n1 = o.ny, n2 = o.nz;
      const rx = o.cx - p[0], ry = o.cy - p[1], rz = o.cz - p[2], vcx = v[0] + wy * rz - wz * ry, vcy = v[1] + wz * rx - wx * rz, vcz = v[2] + wx * ry - wy * rx;
      const sd = Math.sin(o.steer), cd = Math.cos(o.steer); let dx = -R[2] * cd + R[0] * sd, dy = -R[5] * cd + R[3] * sd, dz = -R[8] * cd + R[6] * sd;
      const dn = dx * n0 + dy * n1 + dz * n2; dx -= n0 * dn; dy -= n1 * dn; dz -= n2 * dn; const dl = 1 / Math.hypot(dx, dy, dz); dx *= dl; dy *= dl; dz *= dl;
      const sx = dy * n2 - dz * n1, sy = dz * n0 - dx * n2, sz = dx * n1 - dy * n0;
      const lon = vcx * dx + vcy * dy + vcz * dz, lat = vcx * sx + vcy * sy + vcz * sz, vsx = o.spin * o.r - lon, vsy = -lat, al = Math.abs(lon);
      const kp = T.kp, ap = T.ap[o.ax], loose = o.type >= SURF.GRAVEL ? 2.1 : 1; // loose ground peaks at much larger slip
      if (o.fz <= 0) { o.ux *= .98; o.uy *= .98; o.kappa = o.alpha = o.slip = 0; o.vs = 0; continue; }
      const e1 = Math.exp(-al * dt / T.sigma[0]), e2 = Math.exp(-al * dt / T.sigma[1]);
      o.ux = o.ux * e1 + vsx * (al > .05 ? (1 - e1) * T.sigma[0] / al : dt); o.uy = o.uy * e2 + vsy * (al > .05 ? (1 - e2) * T.sigma[1] / al : dt);
      let qx = o.ux / T.sigma[0] / (kp * loose), qy = o.uy / T.sigma[1] / (ap * loose); let q = Math.hypot(qx, qy); if (q > 7) { const f = 7 / q; o.ux *= f; o.uy *= f; qx *= f; qy *= f; q = 7; }
      o.kappa = o.ux / T.sigma[0]; o.alpha = o.uy / T.sigma[1]; o.slip = q;
      if (spdLow > 0) { qx += vsx * .004 * spdLow / T.sigma[0] / kp; qy += vsy * .01 * spdLow / T.sigma[1] / ap; q = Math.hypot(qx, qy); }
      let ex = q > 1e-6 ? qx / q : 0, ey = q > 1e-6 ? qy / q : 0;
      const vs = Math.hypot(vsx, vsy); o.vs = vs; if (q > 1 && vs > .3) { const t = Math.min(1, (q - 1) / 3); ex = lerp(ex, vsx / vs, t); ey = lerp(ey, vsy / vs, t); const l = Math.hypot(ex, ey) || 1; ex /= l; ey /= l; }
      const tempMu = 1 - .045 * Math.min(1, ((o.temp - T.topt) / 45) ** 2);
      const mu = T.mu * (o.front ? T.muF : T.muR) * o.mu * (bent ? bent.grip[o.i] : 1) * tempMu * clamp(1 - T.ks * (o.fz / o.load0 - 1), .6, 1.1), F = mu * o.fz * mf(q, T.C, this.mfB);
      o.fx = F * ex; o.fy = F * ey; o.cap = mu * o.fz;
      if (o.dig && al > .2) { const dg = o.fz * o.dig * .16 * Math.min(1, al / 4) * Math.sign(lon); add(-dg * dx, -dg * dy, -dg * dz, o.cx, o.cy, o.cz); }
      const h = s.rc[o.ax]; add(n0 * o.fz + dx * o.fx, n1 * o.fz + dy * o.fx, n2 * o.fz + dz * o.fx, o.cx, o.cy, o.cz); add(sx * o.fy, sy * o.fy, sz * o.fy, o.cx + n0 * h, o.cy + n1 * h, o.cz + n2 * h);
      // tread temperature: friction power in, airflow out
      o.temp += dt * (Math.min(9e4, F * vs) * 3.6e-4 + al * o.fz * 1.9e-5 - (o.temp - 30) * (.035 + al * .0016));
    }
    // --- stability control
    const mz = [1, 1, 1, 1]; const escB = [0, 0, 0, 0]; this.escOn = 0;
    const yaw = -w[1];
    if (A.esc && vx > 8) {
      const lim = T.mu * G * .95 / vx, ref = clamp(vx * Math.tan(d) / (this.L * (1 + (vx / 34) ** 2)), -lim, lim), e = yaw - ref, th = .07 + 1.2 / Math.max(vx, 12);
      const beta = Math.atan2(R[0] * v[0] + R[3] * v[1] + R[6] * v[2], vx);
      if (Math.abs(yaw) > Math.abs(ref) && e * yaw > 0 && Math.abs(e) > th || Math.abs(beta) > .12) { const k = clamp((Math.abs(e) - th) * 4200 + Math.max(0, Math.abs(beta) - .1) * 9000, 0, 2600); escB[yaw > 0 ? 0 : 1] = k; mz[0] = clamp(1 - k / 1500, .1, 1); this.escOn = k > 60 ? 1 : 0; }
      else if (Math.abs(e) > th * 2 && Math.abs(yaw) < Math.abs(ref)) { escB[ref > 0 ? 3 : 2] = clamp((Math.abs(e) - th * 2) * 2600, 0, 900); mz[0] = .7; this.escOn = 1; }
    }
    // --- drivetrain
    const E = s.engine, di = s.drive === 'fwd' ? 0 : 2, a = W[di], b = W[di + 1], g = this.ratio(this.gear); let rpm = this.we * RPM;
    if (A.tc && vx > 1 && this.gear > 0) { const lim = T.kp * (1.02 + Math.max(0, 1 - vx / 9) * 1.2), k = Math.max(a.kappa, b.kappa), latUse = Math.min(1, Math.max(Math.abs(a.alpha), Math.abs(b.alpha)) / T.ap[a.ax]); const tgt = k > lim * (1 - .35 * latUse) ? .12 : 1; this.tcCut += (tgt - this.tcCut) * dt * (tgt < 1 ? 26 : 9); this.tcOn = this.tcCut < .8 && thr > .3 ? 1 : 0; } else { this.tcCut = 1; this.tcOn = 0; }
    let th = this.thr * Math.min(this.tcCut, mz[0]); if (this.shiftT > 0) th = 0;
    if (rpm > E.red) this.limiter = .035; if (this.limiter > 0) { this.limiter -= dt; th = 0; }
    let Te = this.torqueAt(rpm) * th * (bent ? bent.power : 1) - (E.brake[0] + E.brake[1] * this.we) * (1 - th); if (rpm < E.idle) Te += (E.idle - rpm) * .35 + E.brake[0];
    let we = this.we + dt * Te / E.inertia; const spinB = [];
    for (const o of W) { spinB.push(o.spin); o.spin += dt / o.I * (-o.fx * o.r); }
    let Tc = 0;
    if (this.shiftT > 0) { const tg = Math.max(E.idle, Math.abs(vx) / a.r * Math.abs(this.ratio(this.shiftTo)) * RPM) / RPM; we += (tg - we) * Math.min(1, dt * 34); this.clutch = 0; }
    else if (g) {
      const wg = g * (a.spin + b.spin) / 2, gr = Math.abs(wg) * RPM, hold = E.idle * 1.05 + thr * E.red * .42; // slip the clutch around launch revs
      const eng = gr > E.idle * 1.25 && wg * g !== 0 && gr > hold * .82 ? 1 : clamp((rpm - hold) / (E.red * .16), 0, 1) * (thr > .02 || gr > E.idle * 1.1 ? 1 : 0); this.clutch = eng > this.clutch ? Math.min(eng, this.clutch + dt * 9) : eng;
      const lock = (we - wg) / (dt * (1 / E.inertia + g * g / (2 * a.I))), cap = s.clutch * this.clutch; Tc = clamp(lock, -cap, cap); we -= dt * Tc / E.inertia; const tw = Tc * g * (Tc > 0 ? s.eff : 1) / 2; a.spin += dt * tw / a.I; b.spin += dt * tw / b.I;
      const tl = clamp((a.spin - b.spin) * a.I / (2 * dt), -1e9, 1e9), lc = s.diff.pre + Math.abs(Tc * g) * (Tc > 0 ? s.diff.power : s.diff.coast), k = clamp(tl, -lc, lc); a.spin -= dt * k / a.I; b.spin += dt * k / b.I;
    }
    this.we = clamp(we, 20, E.red * 1.12 / RPM); this.load = th;
    // --- brakes with ABS
    for (const o of W) {
      let t = brk * s.brakes.torque * (o.front ? s.brakes.bias : 1 - s.brakes.bias) / 2 + escB[o.i];
      if (A.abs && spd > 2.5) { const lim = -T.kp * (o.type >= SURF.GRAVEL ? 2.4 : 1.05); if (o.kappa < lim) { o.abs = Math.max(.08, o.abs - dt * 16); } else o.abs = Math.min(1, o.abs + dt * 5.5); t *= o.abs; if (!o.front) t *= clamp(1.25 - Math.abs(o.alpha) / T.ap[1] * .75, .25, 1); if (o.abs < .92 && brk > .2) absOn = 1; } else o.abs = 1;
      if (!o.front) t += c.hand * s.brakes.torque * .42; t += (o.rr + (bent ? bent.drag[o.i] : 0)) * o.fz * o.r; o.brakeT = t;
      const db = dt * t / o.I; o.spin = Math.abs(o.spin) <= db ? 0 : o.spin - Math.sign(o.spin) * db; o.ang = (o.ang + o.spin * dt) % 6.283185307;
    }
    this.absOn = absOn;
    // --- aerodynamics
    const V2 = vx * vx, q0 = .5 * RHO * Math.min(V2, 9e3) * Math.sign(vx), sp = this.speed, dr = .5 * RHO * s.aero.cd * (bent ? bent.cd : 1) * sp; add(-dr * v[0], -dr * v[1], -dr * v[2], p[0], p[1] + (s.aero.h - s.cgH), p[2]);
    if (vx > 0) for (const f of [0, 1]) { const D = q0 * (f ? s.aero.clr * (bent ? bent.ar : 1) : s.aero.clf * (bent ? bent.af : 1)) * (this.wake ?? 1), zz = f ? s.b : -s.a; add(-ux * D, -uy * D, -uz * D, p[0] + R[2] * zz, p[1] + R[5] * zz, p[2] + R[8] * zz); }
    // --- body against ground (bottoming, roll-over)
    const hx = s.size[0] / 2, hy = s.size[1], hz = s.size[2] / 2, bot = -s.cgH + .085; let scrape = 0;
    if (uy < .82 || W.some((o) => o.comp > o.c0 + s.travel[o.ax])) for (let i = 0; i < 8; i++) {
      const lx = i & 1 ? hx * .92 : -hx * .92, ly = i & 2 ? bot + hy * .86 : bot, lz = (i & 4 ? hz : -hz) * (i & 2 ? .45 : .96) + (s.b - s.a) / 2;
      const x = p[0] + R[0] * lx + R[1] * ly + R[2] * lz, y = p[1] + R[3] * lx + R[4] * ly + R[5] * lz, z = p[2] + R[6] * lx + R[7] * ly + R[8] * lz, pen = tr.grid.sample(x, z)[0] - y; if (pen <= 0) continue;
      const rx = x - p[0], ry = y - p[1], rz = z - p[2], vxw = v[0] + wy * rz - wz * ry, vyw = v[1] + wz * rx - wx * rz, vzw = v[2] + wx * ry - wy * rx, N = Math.max(0, pen * 1.6e5 - vyw * 9e3), vt = Math.hypot(vxw, vzw), mu = N * .45 / Math.max(vt, .6);
      add(-vxw * mu, N, -vzw * mu, x, y, z); if (D && i & 2) { D.hit(x, y, z, 0, 1, 0, -vyw); } scrape = Math.max(scrape, Math.min(1, vt / 15));
    }
    this.scrape = scrape;
    // --- integrate
    const im = dt / s.mass; const ax = Fx / s.mass, az = Fz / s.mass, ay = Fy / s.mass; v[0] += Fx * im; v[1] += Fy * im; v[2] += Fz * im;
    const f = Math.min(1, dt * 18); this.ax += (-(R[2] * ax + R[5] * (ay + G) + R[8] * az) / G - this.ax) * f; this.ay += ((R[0] * ax + R[3] * (ay + G) + R[6] * az) / G - this.ay) * f; this.gz = Fy / s.mass + G;
    const I = s.inertia, t0 = R[0] * Tx + R[3] * Ty + R[6] * Tz, t1 = R[1] * Tx + R[4] * Ty + R[7] * Tz, t2 = R[2] * Tx + R[5] * Ty + R[8] * Tz;
    const w0 = w[0] + dt * (t0 - (I[2] - I[1]) * w[1] * w[2]) / I[0], w1 = w[1] + dt * (t1 - (I[0] - I[2]) * w[2] * w[0]) / I[1], w2 = w[2] + dt * (t2 - (I[1] - I[0]) * w[0] * w[1]) / I[2]; w[0] = w0 * (1 - dt * .05); w[1] = w1 * (1 - dt * .05); w[2] = w2 * (1 - dt * .05);
    p[0] += v[0] * dt; p[1] += v[1] * dt; p[2] += v[2] * dt; this.#spin(dt);
    this.#walls(); this.loc.i = tr.locate(p[0], p[2], this.loc.i).i;
  }
  #spin(dt) { const q = this.q, w = this.w, h = dt / 2, [x, y, z, s] = q; q[0] += h * (s * w[0] + y * w[2] - z * w[1]); q[1] += h * (s * w[1] + z * w[0] - x * w[2]); q[2] += h * (s * w[2] + x * w[1] - y * w[0]); q[3] += h * (-x * w[0] - y * w[1] - z * w[2]); const l = 1 / Math.hypot(q[0], q[1], q[2], q[3]); q[0] *= l; q[1] *= l; q[2] *= l; q[3] *= l; this.mats(); }
  /** impulse at world point along unit normal, returns magnitude */
  impulse(x, y, z, nx, ny, nz, J) {
    const s = this.spec, v = this.v, R = this.R, p = this.p; v[0] += nx * J / s.mass; v[1] += ny * J / s.mass; v[2] += nz * J / s.mass;
    const rx = x - p[0], ry = y - p[1], rz = z - p[2], tx = (ry * nz - rz * ny) * J, ty = (rz * nx - rx * nz) * J, tz = (rx * ny - ry * nx) * J, I = s.inertia;
    this.w[0] += (R[0] * tx + R[3] * ty + R[6] * tz) / I[0]; this.w[1] += (R[1] * tx + R[4] * ty + R[7] * tz) / I[1]; this.w[2] += (R[2] * tx + R[5] * ty + R[8] * tz) / I[2];
  }
  velAt(x, y, z, o = []) { const R = this.R, w = this.w, v = this.v, p = this.p, wx = R[0] * w[0] + R[1] * w[1] + R[2] * w[2], wy = R[3] * w[0] + R[4] * w[1] + R[5] * w[2], wz = R[6] * w[0] + R[7] * w[1] + R[8] * w[2], rx = x - p[0], ry = y - p[1], rz = z - p[2]; o[0] = v[0] + wy * rz - wz * ry; o[1] = v[1] + wz * rx - wx * rz; o[2] = v[2] + wx * ry - wy * rx; return o; }
  invMass(x, y, z, nx, ny, nz) { const R = this.R, p = this.p, I = this.spec.inertia, rx = x - p[0], ry = y - p[1], rz = z - p[2], tx = ry * nz - rz * ny, ty = rz * nx - rx * nz, tz = rx * ny - ry * nx, a = R[0] * tx + R[3] * ty + R[6] * tz, b = R[1] * tx + R[4] * ty + R[7] * tz, c = R[2] * tx + R[5] * ty + R[8] * tz; return 1 / this.spec.mass + a * a / I[0] + b * b / I[1] + c * c / I[2]; }
  #walls() {
    const F = this.track.fields, p = this.p, R = this.R, s = this.spec; this.wallHit *= .97;
    if (F.at(F.wall, p[0], p[2]) > 4.2) return;
    const hx = s.size[0] / 2, hz = s.size[2] / 2, mid = (s.b - s.a) / 2;
    for (let i = 0; i < 6; i++) {
      const lx = i & 1 ? hx : -hx, lz = mid + (i < 2 ? -hz : i < 4 ? hz : 0), x = p[0] + R[0] * lx + R[2] * lz, y = p[1], z = p[2] + R[6] * lx + R[8] * lz, n = F.wallAt(x, z); if (n[0] >= 0) continue;
      const nx = n[1], nz = n[2], pen = -n[0]; p[0] += nx * pen * .35; p[2] += nz * pen * .35;
      const vc = this.velAt(x, y, z), vn = vc[0] * nx + vc[2] * nz; if (vn >= 0) continue;
      const J = -(1.18) * vn / this.invMass(x, y, z, nx, 0, nz); this.impulse(x, y, z, nx, 0, nz, J);
      const tx = vc[0] - vn * nx, tz = vc[2] - vn * nz, vt = Math.hypot(tx, tz); if (vt > .05) { const jt = Math.min(J * .38, vt / this.invMass(x, y, z, tx / vt, 0, tz / vt)); this.impulse(x, y, z, -tx / vt, 0, -tz / vt, jt); }
      if (-vn > .6) { this.impact = Math.max(this.impact, -vn); this.wallHit = 1; } if (this.damage) { this.damage.hit(x, y, z, nx, 0, nz, -vn, 1); if (vt > 3) this.damage.scuff(i, x, y, z, nx, nz, vt / 150); }
    }
  }
}
export function qmul(a, b) { return [a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1], a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0], a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3], a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2]]; }

/** car against car: two capsule-ish rows of circles, impulse with friction */
export function collide(A, B) {
  const dx = B.p[0] - A.p[0], dz = B.p[2] - A.p[2]; if (dx * dx + dz * dz > 32 || Math.abs(A.p[1] - B.p[1]) > 1.6) return 0; let hit = 0;
  for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) {
    const ra = A.spec.size[0] / 2, rb = B.spec.size[0] / 2, la = (A.spec.size[2] / 2 - ra) * i, lb = (B.spec.size[2] / 2 - rb) * j;
    const ax = A.p[0] + A.R[2] * la, az = A.p[2] + A.R[8] * la, bx = B.p[0] + B.R[2] * lb, bz = B.p[2] + B.R[8] * lb; let nx = bx - ax, nz = bz - az; const d = Math.hypot(nx, nz), pen = ra + rb - d; if (pen <= 0 || d < 1e-4) continue;
    nx /= d; nz /= d; const m = A.spec.mass / (A.spec.mass + B.spec.mass), c = pen * .4; A.p[0] -= nx * c * (1 - m); A.p[2] -= nz * c * (1 - m); B.p[0] += nx * c * m; B.p[2] += nz * c * m;
    const x = ax + nx * ra, z = az + nz * ra, y = (A.p[1] + B.p[1]) / 2, va = A.velAt(x, y, z), vb = B.velAt(x, y, z), rx = vb[0] - va[0], rz = vb[2] - va[2], vn = rx * nx + rz * nz; if (vn >= 0) continue;
    const J = -1.25 * vn / (A.invMass(x, y, z, nx, 0, nz) + B.invMass(x, y, z, nx, 0, nz)); A.impulse(x, y, z, -nx, 0, -nz, J); B.impulse(x, y, z, nx, 0, nz, J);
    const tx = rx - vn * nx, tz = rz - vn * nz, vt = Math.hypot(tx, tz); if (vt > .1) { const jt = Math.min(J * .25, vt / (A.invMass(x, y, z, tx / vt, 0, tz / vt) + B.invMass(x, y, z, tx / vt, 0, tz / vt))); A.impulse(x, y, z, tx / vt, 0, tz / vt, jt); B.impulse(x, y, z, -tx / vt, 0, -tz / vt, jt); }
    hit = Math.max(hit, -vn); A.damage?.hit(x, y, z, -nx, 0, -nz, -vn * .62, 0); B.damage?.hit(x, y, z, nx, 0, nz, -vn * .62, 0); if (vt > 1) { A.damage?.scuff(6, x, y, z, -nx, -nz, vt / 240); B.damage?.scuff(6, x, y, z, nx, nz, vt / 240); }
  }
  if (hit > .4) { A.impact = Math.max(A.impact, hit); B.impact = Math.max(B.impact, hit); } return hit;
}
