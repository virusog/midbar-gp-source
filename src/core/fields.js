import { clamp, rng } from './math.js';

/**
 * 1 m distance fields around the circuit, shared by physics and by the terrain shader:
 *  asphalt  – distance to asphalt edge (negative inside), all real tarmac incl. unused links and paddock
 *  gravel   – distance to gravel run-off polygons
 *  road     – distance to public roads (visual only)
 *  wall     – distance to the nearest obstacle (tyre barrier, building, tree); positive = free space
 */
export class Fields {
  constructor(data, layout) {
    const n = data.near; this.x0 = n.x0; this.z0 = n.z0; this.nx = Math.round((n.nx - 1) * n.step) + 1; this.nz = Math.round((n.nz - 1) * n.step) + 1;
    const N = this.nx * this.nz, FAR = 60;
    this.asphalt = new Float32Array(N).fill(FAR); this.gravel = new Float32Array(N).fill(FAR); this.road = new Float32Array(N).fill(FAR);
    const ways = [...data.network, ...data.layouts.map((l) => ({ closed: !data.open, pts: l.pts, hw: l.hw }))];
    for (const w of ways) this.#line(this.asphalt, w.pts, w.hw, w.closed, 45);
    for (const p of data.polys) if (p.kind === 'tarmac') this.#poly(this.asphalt, p.pts, 45); else if (p.kind === 'gravel') this.#poly(this.gravel, p.pts, 45);
    for (const r of data.roads) if (r.paved) this.#line(this.road, r.pts, r.pts.map(() => r.w / 2), false, 14);
    this.#obstacles(data);
    this.n = new Float64Array(3);
  }
  #line(F, pts, hw, closed, R) {
    const m = pts.length, last = closed ? m : m - 1, { nx, nz, x0, z0 } = this;
    for (let i = 0; i < last; i++) {
      const a = pts[i], b = pts[(i + 1) % m], wa = hw[i], wb = hw[(i + 1) % m];
      const ax = a[0] - x0, az = a[1] - z0, bx = b[0] - x0, bz = b[1] - z0, dx = bx - ax, dz = bz - az, L = dx * dx + dz * dz || 1e-9;
      const i0 = Math.max(0, Math.floor(Math.min(ax, bx) - R)), i1 = Math.min(nx - 1, Math.ceil(Math.max(ax, bx) + R));
      const j0 = Math.max(0, Math.floor(Math.min(az, bz) - R)), j1 = Math.min(nz - 1, Math.ceil(Math.max(az, bz) + R));
      for (let j = j0; j <= j1; j++) for (let k = i0; k <= i1; k++) {
        let t = ((k - ax) * dx + (j - az) * dz) / L; t = t < 0 ? 0 : t > 1 ? 1 : t;
        const ex = k - ax - dx * t, ez = j - az - dz * t, d = Math.sqrt(ex * ex + ez * ez) - (wa + (wb - wa) * t), q = j * nx + k;
        if (d < F[q]) F[q] = d;
      }
    }
  }
  #poly(F, pts, R) {
    const { nx, nz, x0, z0 } = this, P = pts.map((p) => [p[0] - x0, p[1] - z0]), m = P.length;
    const xs = P.map((p) => p[0]), zs = P.map((p) => p[1]);
    const i0 = Math.max(0, Math.floor(Math.min(...xs) - R)), i1 = Math.min(nx - 1, Math.ceil(Math.max(...xs) + R)), j0 = Math.max(0, Math.floor(Math.min(...zs) - R)), j1 = Math.min(nz - 1, Math.ceil(Math.max(...zs) + R));
    for (let j = j0; j <= j1; j++) for (let k = i0; k <= i1; k++) {
      let d = 1e9, inside = false;
      for (let a = 0, b = m - 1; a < m; b = a++) {
        const A = P[a], B = P[b], dx = B[0] - A[0], dz = B[1] - A[1]; let t = ((k - A[0]) * dx + (j - A[1]) * dz) / (dx * dx + dz * dz || 1e-9); t = t < 0 ? 0 : t > 1 ? 1 : t;
        const ex = k - A[0] - dx * t, ez = j - A[1] - dz * t, e = ex * ex + ez * ez; if (e < d) d = e;
        if ((A[1] > j) !== (B[1] > j) && k < (B[0] - A[0]) * (j - A[1]) / (B[1] - A[1]) + A[0]) inside = !inside;
      }
      d = Math.sqrt(d); if (inside) d = -d; const q = j * nx + k; if (d < F[q]) F[q] = d;
    }
  }
  #obstacles(data) {
    const { nx, nz } = this, N = nx * nz, margin = data.margin ?? (data.id === 'arad' ? 9 : 15);
    // region outside of the outer barrier: flood fill from the map border
    const out = new Uint8Array(N), free = (q) => Math.min(this.asphalt[q] - margin, this.gravel[q] - 3) > 0;
    const st = []; const push = (q) => { if (!out[q] && free(q)) { out[q] = 1; st.push(q); } };
    for (let i = 0; i < nx; i++) { push(i); push((nz - 1) * nx + i); } for (let j = 0; j < nz; j++) { push(j * nx); push(j * nx + nx - 1); }
    while (st.length) { const q = st.pop(), i = q % nx, j = (q / nx) | 0; if (i > 0) push(q - 1); if (i < nx - 1) push(q + 1); if (j > 0) push(q - nx); if (j < nz - 1) push(q + nx); }
    // morphological closing of the free space border → barrier without tight pockets
    const R = Math.min(5, margin * .8); // a mountain road is narrower than the usual radius
    let d = signedDistance(out, nx, nz); for (let i = 0; i < N; i++) out[i] = d[i] > R ? 0 : 1; // grow walls
    d = signedDistance(out, nx, nz); for (let i = 0; i < N; i++) out[i] = d[i] < -R ? 1 : 0; // shrink back
    d = signedDistance(out, nx, nz); blur(d, nx, nz, margin < 5 ? 1 : 2);
    this.barrier = d; // smooth outer barrier only – its zero contour is the tyre wall mesh
    // trees and buildings
    this.trees = plantTrees(this, data);
    const wall = Float32Array.from(d);
    const disc = (x, z, r) => { const cx = x - this.x0, cz = z - this.z0, R = 14; for (let j = Math.max(0, cz - R | 0); j <= Math.min(nz - 1, cz + R); j++) for (let i = Math.max(0, cx - R | 0); i <= Math.min(nx - 1, cx + R); i++) { const e = Math.hypot(i - cx, j - cz) - r, q = j * nx + i; if (e < wall[q]) wall[q] = e; } };
    for (const t of this.trees) if (t.solid && d[(Math.round(t.z - this.z0)) * nx + Math.round(t.x - this.x0)] > -2) disc(t.x, t.z, .45);
    for (const b of data.boxes) {
      const c = Math.cos(b.rot * Math.PI / 180), s = Math.sin(b.rot * Math.PI / 180), R = 22;
      for (let j = -R; j <= R; j++) for (let i = -R; i <= R; i++) {
        const k = Math.round(b.x - this.x0) + i, l = Math.round(b.z - this.z0) + j; if (k < 0 || l < 0 || k >= nx || l >= nz) continue;
        const wx = k + this.x0 - b.x, wz = l + this.z0 - b.z, lx = Math.abs(wx * c + wz * s) - b.w / 2, lz = Math.abs(-wx * s + wz * c) - b.d / 2;
        const e = lx > 0 && lz > 0 ? Math.hypot(lx, lz) : Math.max(lx, lz), q = l * nx + k; if (e < wall[q]) wall[q] = e;
      }
    }
    this.wall = wall;
  }
  /** bilinear lookup of any field */
  at(F, x, z) {
    const fx = clamp(x - this.x0, 0, this.nx - 1.001), fz = clamp(z - this.z0, 0, this.nz - 1.001), i = fx | 0, j = fz | 0, u = fx - i, v = fz - j, k = j * this.nx + i;
    return (F[k] * (1 - u) + F[k + 1] * u) * (1 - v) + (F[k + this.nx] * (1 - u) + F[k + this.nx + 1] * u) * v;
  }
  /** this.n = [distance, nx, nz] – normal points into free space */
  wallAt(x, z) {
    const F = this.wall, d = this.at(F, x, z), n = this.n; n[0] = d; if (d > 6) return n;
    const gx = this.at(F, x + 1, z) - this.at(F, x - 1, z), gz = this.at(F, x, z + 1) - this.at(F, x, z - 1), l = Math.hypot(gx, gz) || 1;
    n[1] = gx / l; n[2] = gz / l; return n;
  }
}

function edt1(f, n, d, v, z) {
  let k = 0; v[0] = 0; z[0] = -1e20; z[1] = 1e20;
  for (let q = 1; q < n; q++) { let s; do { const r = v[k]; s = (f[q] + q * q - f[r] - r * r) / (2 * q - 2 * r); } while (s <= z[k] && --k > -1); k++; v[k] = q; z[k] = s; z[k + 1] = 1e20; }
  k = 0; for (let q = 0; q < n; q++) { while (z[k + 1] < q) k++; const r = v[k]; d[q] = (q - r) * (q - r) + f[r]; }
}
function edt(mask, on, nx, nz) {
  const g = new Float64Array(nx * nz), m = Math.max(nx, nz), f = new Float64Array(m), d = new Float64Array(m), v = new Int32Array(m), z = new Float64Array(m + 1);
  for (let i = 0; i < g.length; i++) g[i] = (mask[i] ? 1 : 0) === on ? 0 : 1e12;
  for (let i = 0; i < nx; i++) { for (let j = 0; j < nz; j++) f[j] = g[j * nx + i]; edt1(f, nz, d, v, z); for (let j = 0; j < nz; j++) g[j * nx + i] = d[j]; }
  for (let j = 0; j < nz; j++) { for (let i = 0; i < nx; i++) f[i] = g[j * nx + i]; edt1(f, nx, d, v, z); for (let i = 0; i < nx; i++) g[j * nx + i] = Math.sqrt(d[i]); }
  return g;
}
/** positive where mask = 0 */
function signedDistance(mask, nx, nz) {
  const a = edt(mask, 1, nx, nz), b = edt(mask, 0, nx, nz), o = new Float32Array(nx * nz);
  for (let i = 0; i < o.length; i++) o[i] = a[i] > 0 ? a[i] - .5 : .5 - b[i]; return o;
}
function blur(F, nx, nz, times) {
  const t = new Float32Array(F.length);
  for (let p = 0; p < times; p++) {
    for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) { const q = j * nx + i, a = i > 1 ? q - 2 : q, b = i > 0 ? q - 1 : q, c = i < nx - 1 ? q + 1 : q, d = i < nx - 2 ? q + 2 : q; t[q] = (F[a] + 4 * F[b] + 6 * F[q] + 4 * F[c] + F[d]) / 16; }
    for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) { const q = j * nx + i, a = j > 1 ? q - 2 * nx : q, b = j > 0 ? q - nx : q, c = j < nz - 1 ? q + nx : q, d = j < nz - 2 ? q + 2 * nx : q; F[q] = (t[a] + 4 * t[b] + 6 * t[q] + 4 * t[c] + t[d]) / 16; }
  }
}
function plantTrees(F, data) {
  const r = rng(data.scatter.seed * 7919), T = [], SOLID = { oak: 1, pine: 1, acacia: 1, cypress: 1, tamarisk: 1, orchard: 1, bush: 0 };
  const put = (x, z, kind, clear) => {
    if (x < F.x0 + 4 || z < F.z0 + 4 || x > F.x0 + F.nx - 5 || z > F.z0 + F.nz - 5) return;
    if (F.at(F.asphalt, x, z) < clear || F.at(F.gravel, x, z) < 1.5 || F.at(F.road, x, z) < 2) return;
    const b = F.at(F.barrier, x, z); if (Math.abs(b) < 2.2) return;
    T.push({ x, z, kind, s: .75 + r() * .5, rot: r() * 6.283, tint: r(), solid: SOLID[kind] });
  };
  for (const [x, z, kind, s] of data.trees || []) if (F.at(F.asphalt, x, z) > (data.look?.rail ? 3.8 : 2.5) && F.at(F.gravel, x, z) > 1.5) T.push({ x, z, kind, s, rot: r() * 6.283, tint: r(), solid: SOLID[kind] });
  for (const g of data.groves) for (let i = 0; i < g.n; i++) { const a = r() * 6.283, d = Math.sqrt(r()) * g.r; put(g.c[0] + Math.cos(a) * d, g.c[1] + Math.sin(a) * d, g.kind, g.kind === 'bush' ? 5 : 7); }
  for (const w of data.rows) for (let i = 0; i < w.n; i++) { const t = (i + .5) / w.n; put(w.a[0] + (w.b[0] - w.a[0]) * t + (r() - .5) * 1.5, w.a[1] + (w.b[1] - w.a[1]) * t + (r() - .5) * 1.5, w.kind, 6); }
  const s = data.scatter; let guard = 0, placed = 0;
  while (placed < s.n && guard++ < s.n * 30) {
    const x = F.x0 + r() * F.nx, z = F.z0 + r() * F.nz, u = (x - F.x0) / F.nx, v = (z - F.z0) / F.nz;
    const p = Math.exp(-((u - s.bias[0]) ** 2 + (v - s.bias[1]) ** 2) * 5); if (r() > p || F.at(F.barrier, x, z) > -4) continue; const k = T.length; put(x, z, s.kind, 10); if (T.length > k) placed++;
  }
  // low shrubs everywhere, never solid
  for (let i = 0; i < 520; i++) put(F.x0 + r() * F.nx, F.z0 + r() * F.nz, 'shrub', 2.5);
  return T;
}
