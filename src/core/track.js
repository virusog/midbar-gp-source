import { clamp, noise2, smooth } from './math.js';
import { HeightGrid } from './heightfield.js';
import { Fields } from './fields.js';
import { TileGrid, TileFields } from './tiles.js';

export const SURF = { ASPHALT: 0, KERB: 1, GRAVEL: 2, DIRT: 3 };
//                    grip  rolling resistance  drag from digging in
const SURF_PROPS = [{ mu: 1, rr: .012, dig: 0 }, { mu: .94, rr: .014, dig: 0 }, { mu: .62, rr: .075, dig: .9 }, { mu: .66, rr: .035, dig: .25 }];
export const KERB_W = 1.15;

const wrapSmooth = (a, r, times = 1, open = false) => { const n = a.length, w = open ? (i) => (i < 0 ? 0 : i >= n ? n - 1 : i) : (i) => (i + n) % n; let s = Float64Array.from(a); for (let t = 0; t < times; t++) { const o = new Float64Array(n); for (let i = 0; i < n; i++) { let v = 0; for (let k = -r; k <= r; k++) v += s[w(i + k)]; o[i] = v / (2 * r + 1); } s = o; } return s; };

export class Track {
  constructor(data, bufs, layoutId, reverse = false) {
    this.data = data; this.id = data.id; this.reverse = reverse; const open = this.open = !!data.open; // open = hill climb from A to B instead of a lap
    this.tiled = !!data.near.tiles; // a long circuit: relief and fields only along the road
    this.grid = this.tiled ? (bufs.gridCache ||= new TileGrid(data.near, bufs.near)) : new HeightGrid(data.near, bufs.near);
    this.fields = bufs.fieldsCache ||= this.tiled ? new TileFields(data, bufs) : new Fields(data);
    const L = data.layouts.find((l) => l.id === layoutId) || data.layouts[0]; this.layout = L; this.layoutId = L.id;
    let P = L.pts, W = L.hw; if (reverse) { P = open ? [...P].reverse() : [P[0], ...P.slice(1).reverse()]; W = open ? [...W].reverse() : [W[0], ...W.slice(1).reverse()]; }
    const n = this.n = P.length, w = this.w = open ? (i) => (i < 0 ? 0 : i >= n ? n - 1 : i) : (i) => ((i % n) + n) % n; /* neighbour index */
    this.x = Float64Array.from(P, (p) => p[0]); this.z = Float64Array.from(P, (p) => p[1]); this.hw = Float64Array.from(W);
    this.s = new Float64Array(n + 1); this.tx = new Float64Array(n); this.tz = new Float64Array(n);
    for (let i = 0; i < n; i++) { const j = w(i + 1); this.s[i + 1] = this.s[i] + Math.hypot(this.x[j] - this.x[i], this.z[j] - this.z[i]); }
    this.length = this.s[n]; this.ds = this.length / (open ? n - 1 : n);
    // timed part: a whole lap, or from the start line to the finish line
    this.startS = open ? (reverse ? this.length - L.finish : L.start) : 0; this.finishS = open ? (reverse ? this.length - L.start : L.finish) : this.length; this.timed = this.finishS - this.startS;
    for (let i = 0; i < n; i++) { const a = w(i - 1), b = w(i + 1); let dx = this.x[b] - this.x[a], dz = this.z[b] - this.z[a]; const l = Math.hypot(dx, dz); this.tx[i] = dx / l; this.tz[i] = dz / l; }
    // curvature, + = right hand corner (x east, z south, travel t → right is (-tz, tx))
    const k = new Float64Array(n); for (let i = 0; i < n; i++) { const a = w(i - 1), b = w(i + 1); k[i] = (this.tx[a] * this.tz[b] - this.tz[a] * this.tx[b]) / (2 * this.ds); }
    this.k = wrapSmooth(k, 2, 2, open);
    this.h = Float64Array.from(P, (p) => this.grid.sample(p[0], p[1])[0]);
    this.minH = Math.min(...this.h); this.maxH = Math.max(...this.h);
    this.#lookup(); this.#corners(); this.#kerbs(); this.#racingLine();
    this.names = (L.names || []).map(([s, name], i, a) => ({ s: reverse ? (this.length - (i + 1 < a.length ? a[i + 1][0] : this.length)) : s, name })).sort((a, b) => a.s - b.s);
    this.sectors = [this.startS + this.timed / 3, this.startS + this.timed * 2 / 3];
    this._c = { height: 0, nx: 0, ny: 1, nz: 0, mu: 1, rr: 0, dig: 0, type: 0, s: 0, lat: 0, i: 0 };
    this._l = { i: 0, s: 0, lat: 0, hw: 5 };
  }
  #lookup() { // coarse spatial hash for a cold locate()
    const c = 24; this.cell = c; this.hash = new Map();
    for (let i = 0; i < this.n; i++) { const key = `${Math.floor(this.x[i] / c)},${Math.floor(this.z[i] / c)}`; (this.hash.get(key) || this.hash.set(key, []).get(key)).push(i); }
  }
  nearest(x, z) {
    const c = this.cell, ci = Math.floor(x / c), cj = Math.floor(z / c); let b = -1, bd = 1e18;
    for (let R = 0; R < 60 && (b < 0 || R <= 1); R++) for (let a = -R; a <= R; a++) for (let e = -R; e <= R; e++) {
      if (Math.max(Math.abs(a), Math.abs(e)) !== R) continue; const l = this.hash.get(`${ci + a},${cj + e}`); if (!l) continue;
      for (const i of l) { const d = (this.x[i] - x) ** 2 + (this.z[i] - z) ** 2; if (d < bd) { bd = d; b = i; } }
    }
    return b;
  }
  /** project on the centre line. hint keeps it local so crossing links never steal the car. */
  locate(x, z, hint = -1) {
    const n = this.n; let b = hint;
    if (b < 0) b = this.nearest(x, z); else {
      let bd = (this.x[b] - x) ** 2 + (this.z[b] - z) ** 2;
      for (const dir of [1, -1]) { let i = b, m = 0; for (let q = 0; q < 12; q++) { i = this.w(i + dir); const d = (this.x[i] - x) ** 2 + (this.z[i] - z) ** 2; if (d < bd) { bd = d; b = i; m = 0; } else if (++m > 3) break; } }
    }
    const dx = x - this.x[b], dz = z - this.z[b], al = dx * this.tx[b] + dz * this.tz[b];
    const o = this._l; o.i = b; o.s = this.s[b] + al; if (this.open) o.s = clamp(o.s, 0, this.length); else { if (o.s < 0) o.s += this.length; if (o.s >= this.length) o.s -= this.length; }
    o.lat = -dx * this.tz[b] + dz * this.tx[b]; // curvature corrected enough at 2 m spacing
    const j = this.w(b + (al > 0 ? 1 : -1)), t = Math.min(1, Math.abs(al) / this.ds); o.hw = this.hw[b] * (1 - t) + this.hw[j] * t; return o;
  }
  pointAt(s, lat = 0, out = {}) {
    s = this.open ? clamp(s, 0, this.length) : ((s % this.length) + this.length) % this.length; const f = s / this.ds, i = Math.min(this.n - 1, f | 0), t = f - i, j = this.w(i + 1);
    let tx = this.tx[i] * (1 - t) + this.tx[j] * t, tz = this.tz[i] * (1 - t) + this.tz[j] * t; const l = Math.hypot(tx, tz) || 1; tx /= l; tz /= l;
    out.x = this.x[i] * (1 - t) + this.x[j] * t - tz * lat; out.z = this.z[i] * (1 - t) + this.z[j] * t + tx * lat; out.tx = tx; out.tz = tz; out.i = i; return out;
  }
  #corners() {
    const n = this.n, thr = 1 / 140, C = []; let i0 = 0; while (i0 < n && Math.abs(this.k[i0]) > thr) i0++;
    for (let q = 0; q < (this.open ? n - i0 : n);) {
      const i = (i0 + q) % n; if (Math.abs(this.k[i]) < thr) { q++; continue; }
      const sg = Math.sign(this.k[i]); let e = q, ang = 0, km = 0, ap = i, gap = 0, last = q;
      while (e < (this.open ? n - i0 : q + n)) { const j = (i0 + e) % n, kk = this.k[j] * sg; if (kk > thr * .55) { gap = 0; last = e; } else if (++gap > 7 || kk < -thr * .6) break; ang += this.k[j] * this.ds; if (kk > km) { km = kk; ap = j; } e++; }
      if (Math.abs(ang) > .2) C.push({ start: i, end: (i0 + last) % n, apex: ap, dir: sg, angle: Math.abs(ang), radius: 1 / km, len: (last - q + 1) }); q = Math.max(e, q + 1);
    }
    C.sort((a, b) => a.start - b.start); C.forEach((c, i) => { c.no = i + 1; c.name = `T${i + 1}`; }); this.corners = C;
  }
  #kerbs() { // kerbs[side][i] ∈ 0..1 (tapered). side 0 = left, 1 = right
    const n = this.n, K = this.kerb = [new Float64Array(n), new Float64Array(n)], F = this.fields;
    const mark = (side, from, count) => { for (let q = 0; q < count; q++) if (!this.open || (from + q >= 0 && from + q < n)) K[side][(from + q + n * 4) % n] = 1; };
    if (this.data.look?.stage) return; // a public road has none
    for (const c of this.corners) {
      const inside = c.dir > 0 ? 1 : 0, m = c.len;
      mark(inside, c.start + Math.floor(m * .12), Math.ceil(m * .8) + 1);
      if (c.radius < 90) mark(1 - inside, c.start + Math.floor(m * .72), Math.ceil(m * .28) + 13);
      if (c.angle > .9) mark(1 - inside, c.start - 9, 10);
    }
    for (let side = 0; side < 2; side++) {
      const sg = side ? 1 : -1, a = K[side];
      for (let i = 0; i < n; i++) if (a[i]) { // nothing where another strip of tarmac joins
        const o = this.hw[i] + KERB_W + .9, x = this.x[i] - this.tz[i] * sg * o, z = this.z[i] + this.tx[i] * sg * o; if (F.at(F.asphalt, x, z) < .35) a[i] = 0;
      }
      let q = 0; const full = Float64Array.from(a); // drop fragments shorter than 10 m, taper ends
      for (let i = 0; i < n; i++) { if (!full[i]) continue; let l = 0, r = 0; while (l < 6 && full[this.w(i - l - 1)]) l++; while (r < 6 && full[this.w(i + r + 1)]) r++; a[i] = l + r < 5 ? 0 : clamp((Math.min(l, r) + .4) / 2, 0, 1); }
    }
  }
  #racingLine() {
    const n = this.n, w = this.w, o = this.line = new Float64Array(n), lim = Float64Array.from(this.hw, (v) => Math.max(.4, v - (this.open ? 1.15 : this.length > 9000 ? 1.5 : 1.3)));
    // projected Gauss-Seidel on Σ|second difference|² : minimum curvature, coarse to fine
    const px = Float64Array.from(this.x), pz = Float64Array.from(this.z);
    const setP = (i) => { px[i] = this.x[i] - this.tz[i] * o[i]; pz[i] = this.z[i] + this.tx[i] * o[i]; };
    for (const [step, it] of [[8, 900], [4, 500], [2, 260], [1, 120]]) {
      for (let t = 0; t < it; t++) for (let i0 = 0; i0 < step; i0 += Math.max(1, step >> 1)) for (let i = i0; i < n; i += step) {
        const a = w(i - step), b = w(i + step), aa = w(i - 2 * step), bb = w(i + 2 * step);
        const gx = 4 * (px[a] + px[b]) - px[aa] - px[bb], gz = 4 * (pz[a] + pz[b]) - pz[aa] - pz[bb];
        const nx = -this.tz[i], nz = this.tx[i]; const want = (gx / 6 - this.x[i]) * nx + (gz / 6 - this.z[i]) * nz;
        o[i] = clamp(o[i] + (want - o[i]) * 1.2, -lim[i], lim[i]); setP(i);
      }
      if (step > 1) { const half = step >> 1; for (let i = 0; i < n; i++) if (i % half) { const a = i - (i % half), b = w(a + half), u = (i % half) / half; o[i] = clamp(o[a] * (1 - u) + o[b] * u, -lim[i], lim[i]); setP(i); } }
    }
    const s = wrapSmooth(o, 2, 2, this.open); for (let i = 0; i < n; i++) { o[i] = clamp(s[i], -lim[i], lim[i]); setP(i); }
    this.lx = px; this.lz = pz; const lk = new Float64Array(n), ls = this.lds = new Float64Array(n);
    for (let i = 0; i < n; i++) { const b = w(i + 1); ls[i] = Math.hypot(px[b] - px[i], pz[b] - pz[i]); }
    for (let i = 0; i < n; i++) { const a = w(i - 2), b = w(i + 2), ux = px[i] - px[a], uz = pz[i] - pz[a], vx = px[b] - px[i], vz = pz[b] - pz[i]; lk[i] = Math.atan2(ux * vz - uz * vx, ux * vx + uz * vz) / ((Math.hypot(ux, uz) + Math.hypot(vx, vz)) / 2); }
    this.lk = wrapSmooth(lk, 2, 2, this.open);
  }
  /** quasi-static lap: speed the given car can carry along the racing line */
  speedProfile(spec, grip = 1) {
    const n = this.n, w = this.w, open = this.open, v = new Float64Array(n), g = 9.81, m = spec.mass, rho = 1.16, mu = spec.tyre.mu * .97 * grip, cl = .5 * rho * (spec.aero.clf + spec.aero.clr), cd = .5 * rho * spec.aero.cd;
    const slope = new Float64Array(n), vert = new Float64Array(n), hh = Float64Array.from(this.lx, (x, i) => this.grid.sample(x, this.lz[i])[0]);
    for (let i = 0; i < n; i++) slope[i] = (hh[w(i + 2)] - hh[w(i - 2)]) / (4 * this.ds);
    for (let i = 0; i < n; i++) vert[i] = (hh[w(i + 4)] - 2 * hh[i] + hh[w(i - 4)]) / (16 * this.ds * this.ds);
    for (let i = 0; i < n; i++) { const k = Math.abs(this.lk[i]) + 1e-5, d = m * k - mu * cl - mu * m * vert[i]; v[i] = d > 0 ? Math.min(95, Math.sqrt(mu * m * g / d)) : 95; }
    const pw = Math.max(...spec.engine.curve.map(([r, t]) => t * r * Math.PI / 30)) * .84, split = spec.drive === 'fwd' ? .52 : .56;
    const lat = (i, u) => { const N = m * g + cl * u * u + m * vert[i] * u * u; const f = m * u * u * Math.abs(this.lk[i]) / (mu * Math.max(N, 1)); return { N, r: Math.sqrt(Math.max(0, 1 - Math.min(1, f * f))) }; };
    if (open) for (let i = 0; i < 12; i++) { v[n - 1 - i] = Math.min(v[n - 1 - i], 3); } // the road ends here: stop
    const from = open ? n - 1 : 2 * n, to = open ? n - 1 : 2 * n; if (open) v[0] = Math.min(v[0], 6);
    for (let pass = 0; pass < 2; pass++) {
      for (let q = from; q > 0; q--) { const i = (q - 1) % n, j = q % n, u = v[j], { N, r } = lat(i, Math.min(v[i], u + 2)); const a = mu * N * r * .92 / m + cd * u * u / m + g * slope[i]; v[i] = Math.min(v[i], Math.sqrt(Math.max(9, u * u + 2 * Math.max(1, a) * this.lds[i]))); }
      for (let q = 0; q < to; q++) { const i = q % n, j = (q + 1) % n, u = v[i], { N, r } = lat(i, u); const F = Math.min(mu * N * split * r, pw / Math.max(u, 6)); const a = (F - cd * u * u) / m - g * slope[i] - .12; v[j] = Math.min(v[j], Math.sqrt(Math.max(9, u * u + 2 * a * this.lds[i]))); }
    }
    let t = 0; for (let i = 0; i < n; i++) if (this.s[i] >= this.startS && this.s[i] < this.finishS) t += this.lds[i] / ((v[i] + v[w(i + 1)]) / 2); return { v, time: t };
  }
  /** name of the section at a distance from the line, if the track has them */
  nameAt(s) { let r = null; for (const n of this.names) if (n.s <= s) r = n; else break; return r?.name || null; }
  /** full contact query for one wheel */
  contact(x, z, hint) {
    const c = this._c, F = this.fields, L = this.locate(x, z, hint), g = this.grid.sample(x, z); let h = g[0], gx = g[1], gz = g[2];
    c.i = L.i; c.s = L.s; c.lat = L.lat;
    const over = Math.abs(L.lat) - L.hw, side = L.lat > 0 ? 1 : 0, kb = this.kerb[side][L.i]; let type;
    if (over > 0 && over < KERB_W && kb > 0) {
      type = SURF.KERB; const ramp = smooth(0, .35, over) * (1 - smooth(KERB_W - .12, KERB_W, over) * .6); h += kb * ramp * (.042 + .011 * Math.sin(L.s * 7.85));
    } else { const a = F.at(F.asphalt, x, z); type = a < .12 ? SURF.ASPHALT : F.at(F.gravel, x, z) < 0 ? SURF.GRAVEL : SURF.DIRT; }
    if (type === SURF.ASPHALT) h += .0028 * noise2(x * .42, z * .42) + .0011 * noise2(x * 1.7, z * 1.7);
    else if (type !== SURF.KERB) { const e = Math.min(1, Math.max(0, over) * .5 + .2); h += e * (.022 * noise2(x * .33, z * .33) + .011 * noise2(x * 1.15, z * 1.15)); }
    const p = SURF_PROPS[type]; c.type = type; c.mu = p.mu; c.rr = p.rr; c.dig = p.dig; c.height = h;
    const l = 1 / Math.sqrt(gx * gx + gz * gz + 1); c.nx = -gx * l; c.ny = l; c.nz = -gz * l; return c;
  }
  /** grid slot (2-wide staggered) */
  gridSlot(k, out = {}) { return this.pointAt(this.startS - 6 - k * 8, (k % 2 ? 1 : -1) * Math.min(2.6, this.hw[0] * .45), out); }
  ghostKey(car) { return `${this.id}/${this.layoutId}${this.reverse ? '-r' : ''}/${car}`; }
}
