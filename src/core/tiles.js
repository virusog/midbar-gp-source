import { clamp } from './math.js';

/** Sparse world for long circuits: square tiles only along the road. Same interface as HeightGrid and Fields. */
export class TileMap {
  constructor(near) {
    this.T = near.tiles; this.step = near.step; this.size = near.tiles * near.step; this.list = near.list; this.count = near.list.length; this.atlas = near.atlas;
    let a = 1e9, b = -1e9, c = 1e9, d = -1e9; for (const [i, j] of near.list) { a = Math.min(a, i); b = Math.max(b, i); c = Math.min(c, j); d = Math.max(d, j); }
    this.i0 = a; this.j0 = c; this.w = b - a + 1; this.h = d - c + 1; this.id = new Int16Array(this.w * this.h).fill(-1); near.list.forEach(([i, j], k) => { this.id[(j - c) * this.w + i - a] = k; });
  }
  /** tile number at a point, -1 where there is none */
  find(x, z) { return this.cell(Math.floor(x / this.size), Math.floor(z / this.size)); }
  cell(i, j) { i -= this.i0; j -= this.j0; return i < 0 || j < 0 || i >= this.w || j >= this.h ? -1 : this.id[j * this.w + i]; }
  origin(k) { return [this.list[k][0] * this.size, this.list[k][1] * this.size]; }
}

/** heights: every tile carries one extra ring of nodes, so the cubic B-spline is seamless */
export class TileGrid {
  constructor(near, buf) {
    const M = this.map = new TileMap(near), n = M.count, S = this.S = M.T + 3, hd = new Float32Array(buf, 0, n * 2), src = new Uint16Array(buf, n * 8), N = S * S; this.step = M.step; this.h = new Float32Array(n * N); this.g = new Float64Array(3); this.base = null;
    for (let k = 0; k < n; k++) for (let i = 0; i < N; i++) this.h[k * N + i] = hd[k * 2] + src[k * N + i] * hd[k * 2 + 1];
  }
  contains(x, z, m = 0) { return this.map.find(x, z) >= 0 && (!m || (this.map.find(x - m, z - m) >= 0 && this.map.find(x + m, z + m) >= 0 && this.map.find(x - m, z + m) >= 0 && this.map.find(x + m, z - m) >= 0)); }
  bilinear(x, z) { return this.sample(x, z)[0]; }
  sample(x, z) {
    const M = this.map, g = this.g; let t = M.find(x, z);
    if (t < 0) { if (this.base) { g[0] = this.base.bilinear(x, z); g[1] = g[2] = 0; } else g[1] = g[2] = 0; return g; }
    const st = this.step, o = M.list[t], fx = (x - o[0] * M.size) / st, fz = (z - o[1] * M.size) / st, i = Math.min(M.T - 1, fx | 0), j = Math.min(M.T - 1, fz | 0), u = fx - i, v = fz - j, h = this.h, nx = this.S;
    const u2 = u * u, u3 = u2 * u, v2 = v * v, v3 = v2 * v, s = 1 / 6;
    const a0 = (1 - 3 * u + 3 * u2 - u3) * s, a1 = (4 - 6 * u2 + 3 * u3) * s, a2 = (1 + 3 * u + 3 * u2 - 3 * u3) * s, a3 = u3 * s;
    const d0 = (-1 + 2 * u - u2) * .5, d1 = (-4 * u + 3 * u2) * .5, d2 = (1 + 2 * u - 3 * u2) * .5, d3 = u2 * .5;
    const b0 = (1 - 3 * v + 3 * v2 - v3) * s, b1 = (4 - 6 * v2 + 3 * v3) * s, b2 = (1 + 3 * v + 3 * v2 - 3 * v3) * s, b3 = v3 * s;
    const e0 = (-1 + 2 * v - v2) * .5, e1 = (-4 * v + 3 * v2) * .5, e2 = (1 + 2 * v - 3 * v2) * .5, e3 = v2 * .5;
    let k = t * nx * nx + j * nx + i; // node (i-1, j-1) of the tile sits at [j][i] of the padded block
    const p0 = a0 * h[k] + a1 * h[k + 1] + a2 * h[k + 2] + a3 * h[k + 3], q0 = d0 * h[k] + d1 * h[k + 1] + d2 * h[k + 2] + d3 * h[k + 3]; k += nx;
    const p1 = a0 * h[k] + a1 * h[k + 1] + a2 * h[k + 2] + a3 * h[k + 3], q1 = d0 * h[k] + d1 * h[k + 1] + d2 * h[k + 2] + d3 * h[k + 3]; k += nx;
    const p2 = a0 * h[k] + a1 * h[k + 1] + a2 * h[k + 2] + a3 * h[k + 3], q2 = d0 * h[k] + d1 * h[k + 1] + d2 * h[k + 2] + d3 * h[k + 3]; k += nx;
    const p3 = a0 * h[k] + a1 * h[k + 1] + a2 * h[k + 2] + a3 * h[k + 3], q3 = d0 * h[k] + d1 * h[k + 1] + d2 * h[k + 2] + d3 * h[k + 3];
    g[0] = b0 * p0 + b1 * p1 + b2 * p2 + b3 * p3; g[1] = (b0 * q0 + b1 * q1 + b2 * q2 + b3 * q3) / st; g[2] = (e0 * p0 + e1 * p1 + e2 * p2 + e3 * p3) / st; return g;
  }
}

/** distance fields at 2 m: tarmac, gravel and roads are drawn here, the barrier comes measured from the builder */
export class TileFields {
  constructor(data, bufs) {
    const M = this.map = new TileMap(data.near), n = M.count, S = this.S = M.T + 1, N = n * S * S, mk = (v, out) => { const a = new Float32Array(N).fill(v); a.out = out; return a; };
    this.asphalt = mk(60, 60); this.gravel = mk(60, 60); this.road = mk(60, 60); this.barrier = mk(-16, -16); this.wall = this.barrier; this.trees = []; this.n = new Float64Array(3);
    const b = new Int8Array(bufs.cover, 0, N), C = this.C = M.T / 2; for (let i = 0; i < N; i++) this.barrier[i] = b[i] / 8; this.canopy = new Uint8Array(bufs.cover, N, n * C * C); // height/3 m, high bit = conifer
    for (const l of [...data.layouts.map((l) => ({ closed: true, pts: l.pts, hw: l.hw })), ...data.network]) this.#line(this.asphalt, l.pts, l.hw, l.closed, 42);
    for (const p of data.polys) this.#poly(p.kind === 'tarmac' ? this.asphalt : this.gravel, p.pts, p.kind === 'tarmac' ? 20 : 12);
    for (const r of data.roads) if (r.paved) this.#line(this.road, r.pts, r.pts.map(() => r.w / 2), false, 6);
  }
  #cells(x0, z0, x1, z1, fn) { // every node inside a rectangle, tile by tile
    const M = this.map, st = M.step, S = this.S; for (let tj = Math.floor(z0 / M.size); tj <= Math.floor(z1 / M.size); tj++) for (let ti = Math.floor(x0 / M.size); ti <= Math.floor(x1 / M.size); ti++) { const k = M.cell(ti, tj); if (k < 0) continue; const ox = ti * M.size, oz = tj * M.size; fn(ox, oz, Math.max(0, Math.ceil((x0 - ox) / st)), Math.min(S - 1, Math.floor((x1 - ox) / st)), Math.max(0, Math.ceil((z0 - oz) / st)), Math.min(S - 1, Math.floor((z1 - oz) / st)), k * S * S); }
  }
  #line(F, pts, hw, closed, R) {
    const m = pts.length, last = closed ? m : m - 1, S = this.S, st = this.map.step;
    for (let i = 0; i < last; i++) { const a = pts[i], b = pts[(i + 1) % m], wa = hw[i], dw = hw[(i + 1) % m] - wa, dx = b[0] - a[0], dz = b[1] - a[1], L = dx * dx + dz * dz || 1e-9, r = (i % 4 ? 14 : R); // the far field is smooth: every fourth piece reaches out
      this.#cells(Math.min(a[0], b[0]) - r, Math.min(a[1], b[1]) - r, Math.max(a[0], b[0]) + r, Math.max(a[1], b[1]) + r, (ox, oz, i0, i1, j0, j1, base) => { for (let j = j0; j <= j1; j++) { const pz = oz + j * st - a[1]; for (let k = i0; k <= i1; k++) { const px = ox + k * st - a[0]; let t = (px * dx + pz * dz) / L; t = t < 0 ? 0 : t > 1 ? 1 : t; const ex = px - dx * t, ez = pz - dz * t, d = Math.sqrt(ex * ex + ez * ez) - wa - dw * t, q = base + j * S + k; if (d < F[q]) F[q] = d; } } }); }
  }
  #poly(F, P, R) {
    const m = P.length, S = this.S, st = this.map.step; let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9; for (const p of P) { x0 = Math.min(x0, p[0]); x1 = Math.max(x1, p[0]); z0 = Math.min(z0, p[1]); z1 = Math.max(z1, p[1]); }
    this.#cells(x0 - R, z0 - R, x1 + R, z1 + R, (ox, oz, i0, i1, j0, j1, base) => { for (let j = j0; j <= j1; j++) for (let k = i0; k <= i1; k++) { const x = ox + k * st, z = oz + j * st; let d = 1e9, inside = false;
      for (let a = 0, b = m - 1; a < m; b = a++) { const A = P[a], B = P[b], dx = B[0] - A[0], dz = B[1] - A[1]; let t = ((x - A[0]) * dx + (z - A[1]) * dz) / (dx * dx + dz * dz || 1e-9); t = t < 0 ? 0 : t > 1 ? 1 : t; const ex = x - A[0] - dx * t, ez = z - A[1] - dz * t, e = ex * ex + ez * ez; if (e < d) d = e; if ((A[1] > z) !== (B[1] > z) && x < dx * (z - A[1]) / dz + A[0]) inside = !inside; }
      d = Math.sqrt(d); if (inside) d = -d; const q = base + j * S + k; if (d < F[q]) F[q] = d; } });
  }
  at(F, x, z) {
    const M = this.map, t = M.find(x, z); if (t < 0) return F.out; const o = M.list[t], S = this.S, fx = clamp((x - o[0] * M.size) / M.step, 0, S - 1.001), fz = clamp((z - o[1] * M.size) / M.step, 0, S - 1.001), i = fx | 0, j = fz | 0, u = fx - i, v = fz - j, k = t * S * S + j * S + i;
    return (F[k] * (1 - u) + F[k + 1] * u) * (1 - v) + (F[k + S] * (1 - u) + F[k + S + 1] * u) * v;
  }
  /** this.n = [distance, nx, nz] – normal points into free space */
  wallAt(x, z) {
    const F = this.wall, d = this.at(F, x, z), n = this.n; n[0] = d; if (d > 6) return n; const gx = this.at(F, x + 1, z) - this.at(F, x - 1, z), gz = this.at(F, x, z + 1) - this.at(F, x, z - 1), l = Math.hypot(gx, gz) || 1; n[1] = gx / l; n[2] = gz / l; return n;
  }
  /** height of trees above the ground at a point, 0 = open */
  canopyAt(x, z) { const M = this.map, t = M.find(x, z); if (t < 0) return 0; const o = M.list[t], C = this.C, i = Math.min(C - 1, (x - o[0] * M.size) / 4 | 0), j = Math.min(C - 1, (z - o[1] * M.size) / 4 | 0); return (this.canopy[t * C * C + j * C + i] & 127) / 3; }
}
