import * as THREE from 'three';
import { clamp, lerp } from '../../core/math.js';

/** monotone-ish cubic through [t, value] keys */
export function curve(k) {
  return (t) => {
    let i = 0; while (i < k.length - 2 && t > k[i + 1][0]) i++;
    const a = k[Math.max(0, i - 1)], b = k[i], c = k[i + 1], d = k[Math.min(k.length - 1, i + 2)], h = c[0] - b[0], u = clamp((t - b[0]) / h, 0, 1);
    const m1 = a === b ? c[1] - b[1] : (c[1] - a[1]) / (c[0] - a[0]) * h, m2 = c === d ? c[1] - b[1] : (d[1] - b[1]) / (d[0] - b[0]) * h, u2 = u * u, u3 = u2 * u;
    return (2 * u3 - 3 * u2 + 1) * b[1] + (u3 - 2 * u2 + u) * m1 + (3 * u2 - 2 * u3) * c[1] + (u3 - u2) * m2;
  };
}
/** cross-section through key points. T: tangent length per key, small = crease; rows gather at creases */
export function section(pts, T, seg) {
  const out = [], last = pts.length - 1;
  for (let i = 0; i < last; i++) {
    const a = pts[Math.max(0, i - 1)], b = pts[i], c = pts[i + 1], d = pts[Math.min(last, i + 2)], n = seg[i], s0 = T[i] < .25, s1 = T[i + 1] < .25;
    for (let k = 0; k < n + (i === last - 1 ? 1 : 0); k++) {
      let u = k / n; if (s0 && s1) u = u * u * (3 - 2 * u); else if (s0) u **= 1.55; else if (s1) u = 1 - (1 - u) ** 1.55;
      const u2 = u * u, u3 = u2 * u, H = (e) => (2 * u3 - 3 * u2 + 1) * b[e] + (u3 - 2 * u2 + u) * (c[e] - a[e]) * T[i] + (3 * u2 - 2 * u3) * c[e] + (u3 - u2) * (d[e] - b[e]) * T[i + 1]; out.push([H(0), H(1)]);
    }
  }
  return out;
}
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const unit = (a) => { const l = Math.hypot(...a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
/** smooth normals of a point grid */
export function gridNormals(R, closed = false) {
  const n = R.length, m = R[0].length, N = R.map((r) => r.map(() => [0, 0, 0])), M = closed ? m : m - 1;
  for (let i = 0; i < n - 1; i++) for (let j = 0; j < M; j++) { const k = (j + 1) % m, a = R[i][j], b = R[i][k], c = R[i + 1][j], d = R[i + 1][k], f = cross(sub(d, a), sub(b, c)); for (const v of [N[i][j], N[i][k], N[i + 1][j], N[i + 1][k]]) for (let e = 0; e < 3; e++) v[e] += f[e]; }
  for (const r of N) for (let j = 0; j < m; j++) r[j] = unit(r[j]); return N;
}

/** surface looks that share one draw call: colour, [roughness, metalness, pattern, daylight]. pattern 1 carbon, 2 honeycomb, 3 cloth */
const P = {
  black: [0x0c0d0f, .5, 0, 0, .8], gloss: [0x08090a, .12, 0, 0, 1], matte: [0x030303, 1, 0, 0, .08], dark: [0x0a0a0b, .8, 0, 0, .3], rubber: [0x111112, .85, 0, 0, .8], carbon: [0x0e0f11, .22, 0, 1, 1], carbonIn: [0x131417, .3, 0, 1, .55], chrome: [0xdfe1e3, .07, 1, 0, 1], satin: [0x9a9da1, .3, 1, 0, 1], alu: [0xb9bcc0, .34, 1, 0, .7], steel: [0x5a5c60, .38, 1, 0, .6], titan: [0x6d6660, .3, 1, 0, .8], mesh: [0x131416, .45, .5, 2, .7],
  reflector: [0xc9ccd0, .16, 1, 0, .55], housing: [0x0b0c0e, .28, .3, 0, .45], cloth: [0x202227, .95, 0, 3, .6], clothIn: [0x24262b, .95, 0, 3, .5], cage: [0x7d8084, .4, .1, 0, .5], floorIn: [0x0c0d0e, .95, 0, 0, .3], red: [0xb3140c, .42, 0, 0, .8], yellow: [0xe0a800, .4, 0, 0, .8], blue: [0x1b4fae, .35, .4, 0, .8], green: [0x178a3c, .5, 0, 0, .8], white: [0xe9e7e0, .5, 0, 0, .8], suit: [0x1f3a56, .9, 0, 3, .75], helmet: [0xf1eee6, .14, 0, 0, 1], visor: [0x08090d, .05, .6, 0, 1], glove: [0x2c2e34, .85, 0, 3, .8], accent: [0xe8481c, .4, 0, 0, .8], leather: [0x5a3420, .6, 0, 0, .7], mark: [0xe8481c, .6, 0, 0, .8],
};
const col = new THREE.Color();
export function look(name, over = {}) { const p = P[name]; col.set(over.color ?? p[0]); return { c: [col.r, col.g, col.b], r: [over.rough ?? p[1], over.metal ?? p[2], over.pat ?? p[3], over.occ ?? p[4]] }; }
const LK = {}; const lk = (s) => (typeof s === 'string' ? (LK[s] ||= look(s)) : s);

/** growing vertex buffer. trim = true adds the per-vertex look */
export class Buf {
  constructor(trim, low = 0) { this.trim = trim; this.low = low; this.p = []; this.n = []; this.u = []; this.c = []; this.r = []; this.i = []; this.parts = {}; }
  /** everything fn adds to this buffer is one detachable part */
  part(name, fn) { const a = this.i.length; fn(); (this.parts[name] ||= []).push([a, this.i.length]); }
  get count() { return this.p.length / 3; }
  v(p, n, u, st) { this.p.push(p[0], p[1], p[2]); this.n.push(n[0], n[1], n[2]); this.u.push(u[0], u[1]); if (this.trim) { this.c.push(...st.c); this.r.push(...st.r); } }
  /** point grid → mesh. from: a point the surface faces away from; out: direction (i, j) it must face */
  grid(R, { uv, closed = false, from, out, skip, nrm, st, weld } = {}) {
    if (this.trim) st = lk(st || 'black'); const n = R.length, m = R[0].length, M = closed ? m : m - 1; let N = nrm || gridNormals(R, closed), flip = false;
    if (weld) for (const r of N) { const q = unit([0, 1, 2].map((e) => r[0][e] + r[m - 1][e])); r[0] = q; r[m - 1] = q; }
    const F = (i, j) => { const k = (j + 1) % m; return cross(sub(R[i + 1][k], R[i][j]), sub(R[i][k], R[i + 1][j])); };
    if (nrm || from || out) { let s = 0; for (let i = 0; i < n - 1; i++) for (let j = 0; j < M; j++) { const f = F(i, j); s += dot(f, nrm ? nrm[i][j] : from ? sub(R[i][j], from) : typeof out === 'function' ? out(i, j) : out); } flip = s < 0; }
    if (flip && !nrm) N = N.map((r) => r.map((q) => [-q[0], -q[1], -q[2]])); const b = this.count;
    for (let i = 0; i < n; i++) for (let j = 0; j < m; j++) this.v(R[i][j], N[i][j], uv ? uv(i, j, R[i][j]) : this.box(R[i][j], N[i][j]), typeof st === 'function' ? st(i, j) : st);
    for (let i = 0; i < n - 1; i++) for (let j = 0; j < M; j++) { if (skip?.(i, j)) continue; const k = (j + 1) % m, a = b + i * m + j, c = b + i * m + k, d = b + (i + 1) * m + j, e = b + (i + 1) * m + k; if (flip) this.i.push(a, c, d, c, e, d); else this.i.push(a, d, c, c, d, e); }
    return this;
  }
  /** ready three.js geometry */
  geo(g, st, m4) {
    if (m4) g.applyMatrix4(m4); if (!g.attributes.normal) g.computeVertexNormals(); const f = typeof st === 'function' ? st : null; if (this.trim && !f) st = lk(st || 'black'); const p = g.attributes.position, n = g.attributes.normal, u = this.trim ? null : g.attributes.uv, b = this.count;
    for (let i = 0; i < p.count; i++) { const P = [p.getX(i), p.getY(i), p.getZ(i)], N = [n.getX(i), n.getY(i), n.getZ(i)]; this.v(P, N, u ? [u.getX(i), u.getY(i)] : this.box(P, N), f ? lk(f(P, N)) : st); }
    if (g.index) for (const k of g.index.array) this.i.push(k + b); else for (let i = 0; i < p.count; i++) this.i.push(i + b); g.dispose(); return this;
  }
  box(p, n) { const x = Math.abs(n[0]), y = Math.abs(n[1]), z = Math.abs(n[2]); return x > y && x > z ? [p[2], p[1]] : y > z ? [p[0], p[2]] : [p[0], p[1]]; }
  /** plain or bevelled block centred at (x, y, z) */
  block(w, h, d, x, y, z, st, { rx = 0, ry = 0, rz = 0, bevel = 0 } = {}) {
    if (this.low) bevel = 0;    let g; if (bevel) { const s = new THREE.Shape(), a = w / 2 - bevel, b = h / 2 - bevel; s.moveTo(-a, -b); s.lineTo(a, -b); s.lineTo(a, b); s.lineTo(-a, b); g = new THREE.ExtrudeGeometry(s, { depth: Math.max(.0005, d - 2 * bevel), bevelSize: bevel, bevelThickness: bevel, bevelSegments: 2, steps: 1 }).translate(0, 0, -d / 2 + bevel); } else g = new THREE.BoxGeometry(w, h, d);
    return this.geo(g, st, new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)), new THREE.Vector3(1, 1, 1)));
  }
  tube(l, r, st, { n, k = 8, closed = false, tension = .5 } = {}) { const c = new THREE.CatmullRomCurve3(l.map((p) => new THREE.Vector3(...p)), closed, 'catmullrom', tension); n ||= Math.max(8, l.length * 4); if (this.low) { n = Math.ceil(n * .45); k = Math.min(k, 5); } return this.geo(new THREE.TubeGeometry(c, n, r, k, closed), st); }
  cyl(r0, r1, h, x, y, z, st, { axis = 'y', n = 20, open = false, rx = 0 } = {}) { if (this.low) n = Math.min(n, 8); const g = new THREE.CylinderGeometry(r0, r1, h, n, 1, open); if (axis === 'x') g.rotateZ(-Math.PI / 2); if (axis === 'z') g.rotateX(Math.PI / 2); if (rx) g.rotateX(rx); return this.geo(g.translate(x, y, z), st); }
  build() {
    const g = new THREE.BufferGeometry(), f = (a, k) => new THREE.BufferAttribute(new Float32Array(a), k); g.setAttribute('position', f(this.p, 3)); g.setAttribute('normal', f(this.n, 3)); g.setAttribute('uv', f(this.u, 2)); if (this.trim) { g.setAttribute('color', f(this.c, 3)); g.setAttribute('rm', f(this.r, 4)); } g.setIndex(new THREE.BufferAttribute(this.count > 65535 ? new Uint32Array(this.i) : new Uint16Array(this.i), 1)); return g;
  }
}

/** polygon with rounded corners, long edges subdivided so it can follow a curved panel */
export function outline(pts, r = .03, n = 4, step = .05) {
  const o = [], m = pts.length;
  for (let i = 0; i < m; i++) {
    const a = pts[(i + m - 1) % m], b = pts[i], c = pts[(i + 1) % m], la = Math.hypot(a[0] - b[0], a[1] - b[1]), lc = Math.hypot(c[0] - b[0], c[1] - b[1]), q = Math.min(r, la * .45, lc * .45), A = [lerp(b[0], a[0], q / la), lerp(b[1], a[1], q / la)], C = [lerp(b[0], c[0], q / lc), lerp(b[1], c[1], q / lc)];
    for (let k = 0; k <= n; k++) { const u = k / n; o.push([0, 1].map((e) => (1 - u) ** 2 * A[e] + 2 * u * (1 - u) * b[e] + u * u * C[e])); }
    const d = pts[(i + 2) % m], ld = Math.hypot(d[0] - c[0], d[1] - c[1]), q2 = Math.min(r, lc * .45, ld * .45), E = [lerp(c[0], b[0], q2 / lc), lerp(c[1], b[1], q2 / lc)], l = Math.hypot(E[0] - C[0], E[1] - C[1]), s = Math.floor(l / step); for (let k = 1; k < s; k++) o.push([lerp(C[0], E[0], k / s), lerp(C[1], E[1], k / s)]);
  }
  return o;
}
/** outward 2D normals of a closed outline */
export function outNormals(o) { let A = 0; const m = o.length; for (let i = 0; i < m; i++) { const a = o[i], b = o[(i + 1) % m]; A += a[0] * b[1] - b[0] * a[1]; } const s = A > 0 ? 1 : -1; return o.map((_, i) => { const a = o[(i + m - 1) % m], b = o[(i + 1) % m], x = (b[1] - a[1]) * s, y = -(b[0] - a[0]) * s, l = Math.hypot(x, y) || 1; return [x / l, y / l]; }); }
export const grow = (o, d) => { const n = outNormals(o); return o.map((p, i) => [p[0] + n[i][0] * d, p[1] + n[i][1] * d]); };
export { lerp, clamp, dot, sub };
