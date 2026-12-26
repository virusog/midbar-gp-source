import { clamp } from './math.js';

/** Regular height grid (uint16 on disk). Sampling is a uniform cubic B-spline: C2 smooth, so suspension never sees facets. */
export class HeightGrid {
  constructor(meta, buf) {
    Object.assign(this, meta);
    const src = new Uint16Array(buf); this.h = new Float32Array(src.length);
    for (let i = 0; i < src.length; i++) this.h[i] = this.min + src[i] * this.scale;
    this.x1 = this.x0 + (this.nx - 1) * this.step; this.z1 = this.z0 + (this.nz - 1) * this.step;
    this.g = new Float64Array(3);
  }
  contains(x, z, m = 0) { return x > this.x0 + m && x < this.x1 - m && z > this.z0 + m && z < this.z1 - m; }
  bilinear(x, z) {
    const fx = clamp((x - this.x0) / this.step, 0, this.nx - 1.001), fz = clamp((z - this.z0) / this.step, 0, this.nz - 1.001);
    const i = fx | 0, j = fz | 0, u = fx - i, v = fz - j, h = this.h, k = j * this.nx + i;
    return (h[k] * (1 - u) + h[k + 1] * u) * (1 - v) + (h[k + this.nx] * (1 - u) + h[k + this.nx + 1] * u) * v;
  }
  /** returns this.g = [height, dh/dx, dh/dz] */
  sample(x, z) {
    const fx = clamp((x - this.x0) / this.step, 1, this.nx - 2.001), fz = clamp((z - this.z0) / this.step, 1, this.nz - 2.001);
    const i = fx | 0, j = fz | 0, u = fx - i, v = fz - j, h = this.h, nx = this.nx;
    const u2 = u * u, u3 = u2 * u, v2 = v * v, v3 = v2 * v, s = 1 / 6;
    const a0 = (1 - 3 * u + 3 * u2 - u3) * s, a1 = (4 - 6 * u2 + 3 * u3) * s, a2 = (1 + 3 * u + 3 * u2 - 3 * u3) * s, a3 = u3 * s;
    const d0 = (-1 + 2 * u - u2) * .5, d1 = (-4 * u + 3 * u2) * .5, d2 = (1 + 2 * u - 3 * u2) * .5, d3 = u2 * .5;
    const b0 = (1 - 3 * v + 3 * v2 - v3) * s, b1 = (4 - 6 * v2 + 3 * v3) * s, b2 = (1 + 3 * v + 3 * v2 - 3 * v3) * s, b3 = v3 * s;
    const e0 = (-1 + 2 * v - v2) * .5, e1 = (-4 * v + 3 * v2) * .5, e2 = (1 + 2 * v - 3 * v2) * .5, e3 = v2 * .5;
    let k = (j - 1) * nx + i - 1;
    const p0 = a0 * h[k] + a1 * h[k + 1] + a2 * h[k + 2] + a3 * h[k + 3], q0 = d0 * h[k] + d1 * h[k + 1] + d2 * h[k + 2] + d3 * h[k + 3]; k += nx;
    const p1 = a0 * h[k] + a1 * h[k + 1] + a2 * h[k + 2] + a3 * h[k + 3], q1 = d0 * h[k] + d1 * h[k + 1] + d2 * h[k + 2] + d3 * h[k + 3]; k += nx;
    const p2 = a0 * h[k] + a1 * h[k + 1] + a2 * h[k + 2] + a3 * h[k + 3], q2 = d0 * h[k] + d1 * h[k + 1] + d2 * h[k + 2] + d3 * h[k + 3]; k += nx;
    const p3 = a0 * h[k] + a1 * h[k + 1] + a2 * h[k + 2] + a3 * h[k + 3], q3 = d0 * h[k] + d1 * h[k + 1] + d2 * h[k + 2] + d3 * h[k + 3];
    const g = this.g;
    g[0] = b0 * p0 + b1 * p1 + b2 * p2 + b3 * p3;
    g[1] = (b0 * q0 + b1 * q1 + b2 * q2 + b3 * q3) / this.step;
    g[2] = (e0 * p0 + e1 * p1 + e2 * p2 + e3 * p3) / this.step;
    return g;
  }
}
