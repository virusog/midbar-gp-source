import * as THREE from 'three';
import { clamp, rng } from '../core/math.js';

const noise = (x, y, z, s) => (Math.sin(x * 9.1 + s * 3.7 + Math.sin(z * 6.3 + s)) + Math.sin(y * 13.7 - s * 1.9 + Math.sin(x * 7.7 + s * 2.3)) + Math.sin(z * 10.9 + s * 5.1 + Math.sin(y * 8.9))) / 3; // −1…1
const tri = (t) => 1 - 4 * Math.abs(t - Math.floor(t) - .5); // sharp creases, −1…1
/** the same folds rounded off: on flat doors sharp ones show the body mesh as a two-tone pattern */
const wave = (x, y, z, s) => Math.sin(z * 4.6 + y * 5.2 + s + 1.3 * Math.sin(y * 3.4 + s * 1.7)) * .55 + Math.sin(z * 9.4 - y * 7.1 + s * 2.3) * .22;
const fine = (x, y, z, s) => tri(x * 3.1 + y * 2.3 + .5 * Math.sin(z * 5.3 + s)) * .5 + tri(z * 2.7 - y * 4.1 + x * 1.9 * Math.sin(s * 1.3) + .35 * Math.sin(x * 8.1 + s)) * .5;
const MARK = new Set(['paint', 'glass', 'screen']);

/** bends the meshes of one car after its Damage log, takes parts off and puts everything back on repair */
export class Wreck {
  constructor(model, car, debris) { this.m = model; this.car = car; this.debris = debris; this.seen = 0; this.rev = car.damage.rev; this.gone = {}; this.dark = [0, 0, 0, 0]; this.orig = null; this.dirty = false; const L = car.spec.size[2], mid = (car.spec.b - car.spec.a) / 2; this.z0 = mid - L / 2; this.z1 = mid + L / 2; }
  /** copies of the untouched buffers, made at the first blow */
  #open() { if (this.orig) return; this.orig = {}; for (const [k, o] of Object.entries(this.m.mesh)) { const g = o.geometry, p = g.attributes.position; this.orig[k] = { p: p.array.slice(), n: g.attributes.normal.array.slice(), i: g.index.array.slice() }; if (MARK.has(k)) g.setAttribute('dmg', new THREE.BufferAttribute(new Float32Array(p.count), 1)); } }
  restore() { if (!this.orig) return; for (const [k, o] of Object.entries(this.m.mesh)) { const g = o.geometry, q = this.orig[k]; g.attributes.position.array.set(q.p); g.attributes.normal.array.set(q.n); g.index.array.set(q.i); g.attributes.dmg?.array.fill(0); this.#touch(g); g.index.needsUpdate = true; } this.gone = {}; this.dark = [0, 0, 0, 0]; }
  #touch(g) { g.attributes.position.needsUpdate = g.attributes.normal.needsUpdate = true; if (g.attributes.dmg) g.attributes.dmg.needsUpdate = true; }
  update() {
    const D = this.car.damage; if (D.rev !== this.rev) { this.rev = D.rev; this.seen = 0; this.restore(); } if (this.seen >= D.log.length && this.sum === D.total) return false; this.sum = D.total; this.#open(); let hard = 0;
    for (; this.seen < D.log.length; this.seen++) { const h = D.log[this.seen]; if (h.scuff) this.#scuff(h); else { this.#crush(h); hard = Math.max(hard, h.s); this.debris?.shards(this.m, this.car, h); } }
    for (const [k, off] of Object.entries(D.off)) if (off && !this.gone[k]) { this.gone[k] = 1; this.#detach(k); } this.#lamps(D); this.glass(D.glass); return hard;
  }
  #crush({ c, n, d, wide, s, seed }) {
    const P = this.orig.paint, pos = this.m.mesh.paint.geometry.attributes.position.array, side = Math.abs(n[0]) > .75, roof = Math.abs(n[1]) > .6, R = wide ? 1.7 : .85, dot = (x, y, z) => (x - c[0]) * n[0] + (y - c[1]) * n[1] + (z - c[2]) * n[2]; let s0 = 1e9; if (!P) return;
    for (let i = 0; i < pos.length; i += 3) { const x = pos[i], y = pos[i + 1], z = pos[i + 2]; if (!roof && (y < .22 || y > 1)) continue; const e = dot(x, y, z), l2 = (x - c[0]) ** 2 + (z - c[2]) ** 2; if (e < s0 && l2 < R * R * 1.6) s0 = e; } if (s0 > 5) return;
    const D = d * (side ? .62 : roof ? .55 : 1), K = side || roof ? .3 + D : D * 2.6 + .32, { z0, z1 } = this;
    /** displacement along n at a point: flattened against the obstacle in front, compressed and folded further back */
    const f = (x, y, z) => {
      const e = dot(x, y, z) - s0; if (e > K) return 0; const ax = x - c[0] - n[0] * (e + s0), az = z - c[2] - n[2] * (e + s0), l = (ax * ax + az * az) / (R * R); if (l > 1) return 0;
      const u = Math.max(0, e) / K, w = (1 - l) ** (wide ? .6 : 1.4), h = roof ? 1 : 1 - .82 * clamp((y - .78) / .4, 0, 1); let q = Math.max(D * .72 - e, D * (1 - u) ** 1.6); q *= 1 + .4 * noise(x, y, z, seed) + (side ? .75 * wave(x, y, z, seed) : .55 * fine(x, y, z, seed)); return Math.max(0, q) * w * h;
    };
    /** bonnet and boot lid buckle upwards in folds across the blow */
    const lift = (x, y, z) => { if (side || roof || y < .5) return 0; const e = dot(x, y, z) - s0; if (e > K || e < -.02) return 0; const ax = x - c[0] - n[0] * (e + s0), az = z - c[2] - n[2] * (e + s0), l = (ax * ax + az * az) / (R * R); if (l > 1) return 0; const u = Math.max(0, e) / K; return D * clamp((y - .5) / .14, 0, 1) * clamp((1.02 - y) / .14, 0, 1) * (1 - l) * Math.sin(Math.PI * Math.min(1, u * 1.15 + .06)) * (.24 + .4 * tri(e / (.17 + D * .6) + .35 * noise(x * .6, 0, z * .3, seed) + seed)); };
    const lim = (z) => { const a = Math.min(z - z0, z1 - z); return side || roof ? .13 : clamp(.34 - a * .16, .06, .34); };
    for (const [k, o] of Object.entries(this.m.mesh)) {
      const g = o.geometry, A = g.attributes.position.array, N = g.attributes.normal.array, O = this.orig[k].p, M = g.attributes.dmg?.array; let any = false;
      for (let i = 0, v = 0; i < A.length; i += 3, v++) {
        const x = A[i], y = A[i + 1], z = A[i + 2], q = f(x, y, z); if (q < .0008) continue; any = true; const h = .012, gx = (f(x + h, y, z) - q) / h, gy = (f(x, y + h, z) - q) / h, gz = (f(x, y, z + h) - q) / h, t = lift(x, y, z), tx = t ? (lift(x + h, y, z) - t) / h : 0, tz = t ? (lift(x, y, z + h) - t) / h : 0;
        let X = x + n[0] * q, Y = y + n[1] * q + t, Z = z + n[2] * q; const ox = X - O[i], oy = Y - O[i + 1], oz = Z - O[i + 2], l = Math.hypot(ox, oy, oz), m = lim(O[i + 2]); if (l > m) { const t = m / l; X = O[i] + ox * t; Y = O[i + 1] + oy * t; Z = O[i + 2] + oz * t; } A[i] = X; A[i + 1] = Y; A[i + 2] = Z;
        const nd = (N[i] * n[0] + N[i + 1] * n[1] + N[i + 2] * n[2]) / Math.max(.45, 1 + n[0] * gx + n[1] * gy + n[2] * gz), ny = N[i + 1]; let a = N[i] - clamp(gx, -1.4, 1.4) * nd - clamp(tx, -1.2, 1.2) * ny, b = ny - clamp(gy, -1.4, 1.4) * nd, e = N[i + 2] - clamp(gz, -1.4, 1.4) * nd - clamp(tz, -1.2, 1.2) * ny; const r = 1 / (Math.hypot(a, b, e) || 1); N[i] = a * r; N[i + 1] = b * r; N[i + 2] = e * r;
        if (M && k === 'paint') M[v] = Math.min(1, M[v] + clamp((q + Math.abs(t)) / D, 0, 1) ** (side ? 1.2 : 1.8) * (side ? .6 + .7 * s : .34 + .55 * s) * (.6 + .4 * noise(x * 1.7, y, z * 1.7, seed + 4) + .35 * Math.abs(fine(x, y, z, seed))));
      }
      if (any) this.#touch(g);
    }
  }
  #scuff({ c, n, k }) {
    const g = this.m.mesh.paint?.geometry; if (!g) return; const A = g.attributes.position.array, M = g.attributes.dmg.array, side = Math.abs(n[0]) > .7; let s0 = 1e9; const far = (x, z) => (side ? Math.abs(z - c[2]) > .75 : (x - c[0]) ** 2 + (z - c[2]) ** 2 > .7);
    for (let i = 0; i < A.length; i += 3) { if (A[i + 1] < .3 || A[i + 1] > .9 || far(A[i], A[i + 2])) continue; const e = (A[i] - c[0]) * n[0] + (A[i + 2] - c[2]) * n[2]; if (e < s0) s0 = e; } if (s0 > 5) return;
    for (let i = 0, v = 0; i < A.length; i += 3, v++) { const y = A[i + 1]; if (y < .26 || y > .92 || far(A[i], A[i + 2])) continue; const e = (A[i] - c[0]) * n[0] + (A[i + 2] - c[2]) * n[2] - s0; if (e > .075) continue; const band = .45 + .55 * Math.sin(y * 34 + c[2]) ** 2; M[v] = Math.min(.62, M[v] + k * (1 - e / .075) * band); } g.attributes.dmg.needsUpdate = true;
  }
  /** smashed lamps go dark: their light sources collapse into a point inside the car */
  #lamps(D) { D.lamp.forEach((v, i) => { if (v < .45 || this.dark[i]) return; this.dark[i] = 1; const rear = i > 1, sx = i % 2 ? 1 : -1; for (const k of rear ? ['tail'] : ['led']) { const g = this.m.mesh[k]?.geometry; if (!g) continue; const O = this.orig[k].p, I = g.index.array; for (let q = 0; q < I.length; q += 3) { const a = I[q] * 3, x = O[a], z = O[a + 2]; if (x * sx > .3 && (z > 0) === rear) I[q + 1] = I[q + 2] = I[q]; } g.index.needsUpdate = true; } }); }
  glass(v) { for (const k of ['glass', 'screen']) { const g = this.m.mesh[k]?.geometry; if (!g || v < .05) continue; const M = g.attributes.dmg.array, N = this.orig[k].n; for (let i = 0; i < M.length; i++) M[i] = N[i * 3 + 2] < -.35 ? v : v > .8 ? v * .55 : 0; /* the windscreen first, side windows only in the worst crashes */ g.attributes.dmg.needsUpdate = true; } }
  #detach(name) {
    for (const [k, o] of Object.entries(this.m.mesh)) { const R = o.userData.parts?.[name]; if (!R) continue; const g = o.geometry, I = g.index.array, src = this.orig[k].i, ids = []; for (const [a, b] of R) for (let q = a; q < b; q++) { ids.push(src[q]); I[q] = 0; } g.index.needsUpdate = true; this.debris?.part(this.m, this.car, o, ids); }
  }
}

const V = new THREE.Vector3(), Q = new THREE.Quaternion(), E = new THREE.Euler();
/** pieces lying and flying around: torn-off parts and small shards */
export class Debris {
  constructor(scene, n = 70) {
    this.scene = scene; this.parts = []; this.r = rng(17); this.n = n; this.k = 0; const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([-.5, 0, -.35, .5, .04, -.2, .12, .02, .5, -.3, .1, .3], 3)); g.setIndex([0, 1, 2, 0, 2, 3]); g.computeVertexNormals(); this.mesh = new THREE.InstancedMesh(g, new THREE.MeshStandardMaterial({ roughness: .45, metalness: .1, side: THREE.DoubleSide }), n); this.mesh.setColorAt(0, new THREE.Color(1, 1, 1)); this.mesh.frustumCulled = false; this.mesh.castShadow = false; this.mesh.count = 0; scene.add(this.mesh); this.s = Array.from({ length: n }, () => ({ on: false, p: new THREE.Vector3(), v: new THREE.Vector3(), q: new THREE.Quaternion(), w: new THREE.Vector3(), s: 1, t: 0 })); this.M = new THREE.Matrix4(); this.sc = new THREE.Vector3(); this.col = new THREE.Color();
  }
  shards(model, car, h) { const r = this.r, n = Math.round(h.s * 22); for (let i = 0; i < n; i++) { const o = this.s[this.k++ % this.n]; o.on = true; o.t = 14; V.set(h.c[0] + (r() - .5) * .9, .35 + r() * .35, h.c[2] + (r() - .5) * .5).applyQuaternion(model.root.quaternion).add(model.root.position); o.p.copy(V); o.v.set(car.v[0] * .55 + (r() - .5) * 7, 1 + r() * 3.6, car.v[2] * .55 + (r() - .5) * 7); o.w.set((r() - .5) * 26, (r() - .5) * 26, (r() - .5) * 26); o.q.set(r(), r(), r(), r()).normalize(); o.s = .035 + r() * r() * .16; const p = r(); this.col.set(p < .5 ? model.color : p < .8 ? 0x111214 : 0xb9c4c8); this.mesh.setColorAt((this.k - 1) % this.n, this.col); } this.mesh.instanceColor.needsUpdate = true; this.track = car.track; }
  part(model, car, mesh, ids) {
    const g = new THREE.BufferGeometry(), src = mesh.geometry.attributes, map = new Map(), idx = ids.map((i) => { if (!map.has(i)) map.set(i, map.size); return map.get(i); }); for (const [k, a] of Object.entries(src)) { const o = new Float32Array(map.size * a.itemSize); for (const [i, j] of map) for (let e = 0; e < a.itemSize; e++) o[j * a.itemSize + e] = a.array[i * a.itemSize + e]; g.setAttribute(k, new THREE.BufferAttribute(o, a.itemSize)); } g.setIndex(idx); g.computeBoundingBox(); const c = g.boundingBox.getCenter(new THREE.Vector3()), size = g.boundingBox.getSize(new THREE.Vector3()); g.translate(-c.x, -c.y, -c.z);
    const o = new THREE.Mesh(g, mesh.material); o.castShadow = true; o.position.copy(c).applyQuaternion(model.root.quaternion).add(model.root.position); o.quaternion.copy(model.root.quaternion); this.scene.add(o); const r = this.r, side = Math.sign(c.x) || (r() < .5 ? -1 : 1); const v = V.set(side * (1 + r() * 2.4), 0, 0).applyQuaternion(model.root.quaternion); this.parts.push({ o, own: true, v: new THREE.Vector3(car.v[0] * .72 + v.x, 1.8 + r() * 2.2, car.v[2] * .72 + v.z), w: new THREE.Vector3((r() - .5) * 9, (r() - .5) * 7, (r() - .5) * 9), h: Math.max(.02, Math.min(size.x, size.y, size.z) * .5), t: 0 }); this.track = car.track; if (this.parts.length > 10) this.#drop(0);
  }
  #drop(i) { const [d] = this.parts.splice(i, 1); this.scene.remove(d.o); d.o.geometry.dispose(); }
  #spin(q, w, dt) { const a = w.length() * dt; if (a < 1e-5) return; Q.setFromAxisAngle(V.copy(w).normalize(), a); q.premultiply(Q); }
  update(dt) {
    const T = this.track; if (!T) return; const fly = (p, v, w, q, h) => { v.y -= 9.8 * dt; p.addScaledVector(v, dt); this.#spin(q, w, dt); const g = T.grid.sample(p.x, p.z)[0] + h; if (p.y < g) { p.y = g; if (v.y < 0) v.y = v.y < -1.2 ? -v.y * .32 : 0; const k = Math.exp(-dt * 5); v.x *= k; v.z *= k; w.multiplyScalar(Math.exp(-dt * 7)); return true; } return false; };
    for (const d of this.parts) { d.t += dt; if (d.t > 25 || d.v.lengthSq() < .01 && d.rest) continue; d.rest = fly(d.o.position, d.v, d.w, d.o.quaternion, d.h); if (d.rest) { E.setFromQuaternion(d.o.quaternion, 'YXZ'); E.x *= Math.exp(-dt * 6); E.z *= Math.exp(-dt * 6); d.o.quaternion.setFromEuler(E); } }
    let c = 0; this.s.forEach((o, i) => { if (o.on) { o.t -= dt; if (o.t <= 0) o.on = false; if (o.v.lengthSq() > .004) fly(o.p, o.v, o.w, o.q, .012); } this.M.compose(o.p, o.q, this.sc.setScalar(o.on ? o.s * Math.min(1, o.t) : 0)); this.mesh.setMatrixAt(i, this.M); if (o.on) c = i + 1; }); this.mesh.count = c; this.mesh.instanceMatrix.needsUpdate = true;
  }
  clear() { while (this.parts.length) this.#drop(0); for (const o of this.s) o.on = false; this.mesh.count = 0; }
}
