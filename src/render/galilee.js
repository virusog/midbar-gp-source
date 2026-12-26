import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { clamp, rng } from '../core/math.js';
import { canvasTex } from './textures.js';
import { std, box, paint, flat } from './props.js';
import { water } from './city.js';
import { figures } from './sights.js';

/** The hill climb from the Kinneret to Poria: the lake, guard rails along the drops, tape elsewhere, the sea level sign. */
const M4 = new THREE.Matrix4(), Q = new THREE.Quaternion(), V = new THREE.Vector3(), S = new THREE.Vector3(1, 1, 1), UP = new THREE.Vector3(0, 1, 0);

/** ring clipped to a rectangle (Sutherland–Hodgman) */
function clip(P, b) {
  for (const [k, v, sg] of [[0, b.x0, 1], [0, b.x1, -1], [1, b.z0, 1], [1, b.z1, -1]]) { const o = [], d = (p) => (p[k] - v) * sg; for (let i = 0; i < P.length; i++) { const a = P[i], c = P[(i + 1) % P.length], da = d(a), dc = d(c); if (da >= 0) o.push(a); if ((da >= 0) !== (dc >= 0)) { const t = da / (da - dc); o.push([a[0] + (c[0] - a[0]) * t, a[1] + (c[1] - a[1]) * t]); } } P = o; if (!P.length) break; } return P;
}
const sheet = (P) => new THREE.ShapeGeometry(new THREE.Shape(P.map((p) => new THREE.Vector2(p[0], -p[1])))).rotateX(-Math.PI / 2);
/** the whole lake for the far scene and the piece by the start for the near one */
export function lake(track) {
  const L = track.data.lake, N = track.data.near, near = clip(L.pts, { x0: N.x0 + 6, z0: N.z0 + 6, x1: N.x0 + (N.nx - 1) * N.step - 6, z1: N.z0 + (N.nz - 1) * N.step - 6 });
  return { far: water(0, L.y, sheet(L.pts)), near: near.length > 2 ? water(0, L.y, sheet(near)) : null };
}

function strip(rows, uv) { // rows of equally long profiles → smooth ribbon
  const P = [], U = [], I = []; for (const R of rows) { const K = R[0].p.length; for (const r of R) r.p.forEach((p, c) => { P.push(...p); U.push(r.s * uv, c / (K - 1)); }); const b = P.length / 3 - R.length * K; for (let i = 0; i < R.length - 1; i++) for (let c = 0; c < K - 1; c++) { const a = b + i * K + c; I.push(a, a + 1, a + K, a + 1, a + K + 1, a + K); } }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2)); g.setIndex(I); g.computeVertexNormals(); return g;
}
const put = (g, m, L, col) => { const o = new THREE.InstancedMesh(g, m, Math.max(1, L.length)), c = new THREE.Color(); o.count = L.length; L.forEach((p, i) => { Q.setFromAxisAngle(UP, p[3]); M4.compose(V.set(p[0], p[1], p[2]), Q, S); o.setMatrixAt(i, M4); if (col) o.setColorAt(i, c.set(col[p[4] % col.length])); }); o.castShadow = o.receiveShadow = true; o.frustumCulled = false; return o; };

/** what keeps cars on the road: steel rail where it falls away, stakes with tape where people could walk in, nothing in front of a cutting */
export function roadside(track, q) {
  const F = track.fields, G = track.grid, y = (x, z) => G.sample(x, z)[0], grp = new THREE.Group(), rails = [], tapes = [], posts = [], stakes = [], eyes = [], blocks = [], W = [[.0, .44], [.075, .49], [.075, .54], [.01, .6], [.01, .64], [.075, .7], [.075, .75], [.0, .8]];
  for (const sd of [-1, 1]) {
    const n = Math.floor(track.length), st = []; for (let s = 0; s <= n; s++) { const o = { ...track.pointAt(s) }; let l = track.hw[o.i] + .8; while (l < 14 && F.at(F.barrier, o.x - o.tz * l * sd, o.z + o.tx * l * sd) > -.12) l += .06; const at = (e) => [o.x - o.tz * e * sd, o.z + o.tx * e * sd], h = y(o.x, o.z), a = y(...at(l + 1)), b = y(...at(l + 5)); st.push({ o, l, s, ok: l < 13, drop: Math.max(h - b, (h - a) * 2), rise: Math.max(a - h, b - h) }); }
    const kind = st.map((_, i) => { let d = -9, r = 9, ok = true; for (let k = -6; k <= 6; k++) { const q = st[clamp(i + k, 0, n)]; d = Math.max(d, q.drop); r = Math.min(r, q.rise); if (Math.abs(k) < 2) ok &&= q.ok; } return !ok ? 0 : d > 1.25 ? 1 : r < 1.1 ? 2 : 0; });
    for (let i = 0; i <= n;) { let e = i; while (e < n && kind[e + 1] === kind[i]) e++; const k = kind[i], len = e - i; if (k && len > 9) {
      const R = [], ls = (j) => { let a = 0, c = 0; for (let q = -3; q <= 3; q++) { const w = st[clamp(j + q, i, e)]; a += w.l; c++; } return a / c; };
      let last = null; for (let j = i; j <= e; j++) { const { o, s } = st[j], l = ls(j), X = o.x - o.tz * l * sd, Z = o.z + o.tx * l * sd; if (last && Math.hypot(X - last[0], Z - last[1]) < .45) continue; last = [X, Z]; const g = y(X, Z), ang = Math.atan2(o.tz * sd, -o.tx * sd), nx = o.tz * sd, nz = -o.tx * sd; /* towards the road */
        if (k === 1) { const down = .62 * (1 - clamp(Math.min(j - i, e - j) / 4, 0, 1)); R.push({ s, p: W.map(([d, h]) => [X + nx * d, g + h - down, Z + nz * d]) }); if (j % 2 === 0) posts.push([X - nx * .08, g - down, Z - nz * .08, ang]); if (j % 12 === 6 && !down) eyes.push([X + nx * .09, g + .62, Z + nz * .09, ang, sd > 0 ? 0 : 1]); }
        else { const sag = .05 * Math.sin((j - i) / 5 * Math.PI) ** 2; R.push({ s, p: [[X, g + .86 - sag, Z], [X, g + .94 - sag, Z]] }); if ((j - i) % 5 === 0 || j === e) stakes.push([X, g, Z, ang]); } }
      if (R.length > 4) (k === 1 ? rails : tapes).push(R); } i = e + 1; }
  }
  for (const [e, d] of [[0, -1], [track.n - 1, 1]]) for (let l = -track.hw[e] - 1, k = 0; l <= track.hw[e] + 1; l += 1.22, k++) { const x = track.x[e] - track.tz[e] * l + track.tx[e] * 1.9 * d, z = track.z[e] + track.tx[e] * l + track.tz[e] * 1.9 * d; blocks.push([x, y(x, z), z, Math.atan2(track.tx[e], track.tz[e]), k]); } // road closed
  const add = (m) => { m.castShadow = m.receiveShadow = true; m.frustumCulled = false; grp.add(m); };
  if (rails.length) add(new THREE.Mesh(strip(rails, 1), std({ color: 0xa9adae, metalness: .72, roughness: .48, side: THREE.DoubleSide, envMapIntensity: 1 })));
  if (tapes.length) { const t = canvasTex(256, 16, (g) => { for (let i = 0; i < 4; i++) { g.fillStyle = i & 1 ? '#f4f1ea' : '#cf2a20'; g.beginPath(); g.moveTo(i * 64, 0); g.lineTo(i * 64 + 64, 0); g.lineTo(i * 64 + 64, 16); g.lineTo(i * 64, 16); g.fill(); } }); t.wrapS = THREE.RepeatWrapping; add(new THREE.Mesh(strip(tapes, .5), std({ map: t, side: THREE.DoubleSide, roughness: .55 }))); }
  add(put(box(.1, .8, .13, 0, .36, 0), std({ color: 0x8b8f90, metalness: .6, roughness: .55 }), posts)); add(put(box(.04, 1.12, .04, 0, .44, 0), std({ color: 0xb08a58 }), stakes)); add(put(box(.09, .09, .015), std({ roughness: .3 }), eyes, [0xd8261c, 0xf2b61c]));
  add(put(mergeGeometries([flat(box(1.16, .34, .42, 0, .17, 0)), flat(box(1.12, .46, .22, 0, .56, 0))]), std({ roughness: .5 }), blocks, [0xd12d20, 0xf1efe8])); grp.add(...seaLevel(track, y), spectators(track, y, q)); return grp;
}

/** free entry: small groups at the start, the finish and the slow corners, behind the tape and never below the road */
function spectators(track, y, q) {
  const F = track.fields, R = rng(7677), L = [], at = [track.startS + 6, track.startS + 40, track.finishS - 12, track.finishS + 25]; for (const c of track.corners) if (c.angle > .9) at.push(...[-34, -14, 4, 22].map((d) => track.s[c.apex] + d));
  for (const s0 of at) for (const sd of [-1, 1]) { if (R() < .25) continue; const n = Math.round((2 + R() * 5) * (q.hi ? 1 : .55)), l0 = 3.5 + R() * 3; for (let k = 0; k < n; k++) { const o = track.pointAt(s0 + (R() - .5) * 9), l = track.hw[o.i] + l0 + (R() - .5) * 2, x = o.x - o.tz * l * sd, z = o.z + o.tx * l * sd, d = y(x, z) - y(o.x, o.z); if (d < -1 || d > 3.2 || F.at(F.barrier, x, z) > -.9 || F.at(F.wall, x, z) > -.5 || F.at(F.road, x, z) < .5 || F.trees.some((t) => t.kind !== 'shrub' && Math.hypot(t.x - x, t.z - z) < 1.1) || L.some((p) => Math.hypot(p[0] - x, p[1] - z) < .55)) continue; L.push([x, z, Math.atan2(o.x - x, o.z - z) + (R() - .5) * .9, .9 + R() * .18, R(), R()]); } }
  return figures(L, y, q);
}

/** the road starts 200 m below the sea and leaves it behind on the way up */
function seaLevel(track, y) {
  let k = 0; while (k < track.n && (track.h[k] < 0) === (track.h[0] < 0)) k++; if (k >= track.n) return [];
  const tex = canvasTex(1024, 512, (g) => { g.fillStyle = '#f7f6f1'; g.fillRect(0, 0, 1024, 512); g.fillStyle = '#1259a8'; g.fillRect(14, 14, 996, 484); g.strokeStyle = '#f7f6f1'; g.lineWidth = 10; g.strokeRect(36, 36, 952, 440); g.fillStyle = '#fff'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.direction = 'rtl'; g.font = '800 148px "Arial Hebrew",Arial'; g.fillText('גובה פני הים', 512, 150); g.direction = 'ltr'; g.font = '700 104px Arial'; g.fillText('SEA LEVEL', 512, 284); g.lineWidth = 12; g.beginPath(); for (let x = 150; x <= 874; x += 4) g[x === 150 ? 'moveTo' : 'lineTo'](x, 398 + Math.sin((x - 150) / 28) * 14); g.stroke(); });
  const F = track.fields, out = []; let p = null; for (const sd of [1, -1]) for (let l = track.hw[k] + 3.4; l < 8 && !p; l += .4) { const x = track.x[k] - track.tz[k] * l * sd, z = track.z[k] + track.tx[k] * l * sd, h = y(x, z) - track.h[k]; if (F.at(F.barrier, x, z) < -.6 && h > -1.6 && h < 1.4) p = [x, z]; } if (!p) return []; const g0 = track.h[k], [x, z] = p;
  const m = new THREE.Mesh(new THREE.PlaneGeometry(2.6, 1.3), std({ map: tex, roughness: .5 })); m.position.set(x, g0 + 2.15, z); m.rotation.y = Math.atan2(-track.tx[k], -track.tz[k]); m.castShadow = true; out.push(m); const b = m.clone(); b.rotation.y += Math.PI; b.translateZ(.07); m.translateZ(.01); out.push(b);
  const L = Math.max(3, 3 + g0 - y(x, z)), q = mergeGeometries([-1, 1].map((s) => flat(paint(box(.09, L, .06, s * .95, 2.8 - L / 2, -.03), 0xb9bdbf)))); const post = new THREE.Mesh(q, std({ vertexColors: true })); post.position.set(x, g0, z); post.rotation.y = m.rotation.y; post.castShadow = true; out.push(post); return out;
}
