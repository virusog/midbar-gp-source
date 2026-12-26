import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { rng } from '../core/math.js';
import { canvasTex } from './textures.js';
import { std, box, paint, flat, windTime } from './props.js';
import { logo, strip, BLUE, NAVY, SITE, RATIO } from './brand.js';
import { sponsorStrip, sponsorTile } from './sponsors.js';

/** What makes a street look lived in: trees with real crowns by the road, parked cars in the side streets, bus shelters, lamp banners,
    and the partner's name where a town would really carry it: on a roof, on a blank wall, in a shelter poster. */
const M4 = new THREE.Matrix4(), Q = new THREE.Quaternion(), V = new THREE.Vector3(), S = new THREE.Vector3(), UP = new THREE.Vector3(0, 1, 0), C = new THREE.Color();
const attr = (g, n, a, k) => g.setAttribute(n, new THREE.Float32BufferAttribute(a, k));
const hash = (a, b) => { const t = Math.sin(a * 12.9898 + b * 78.233) * 43758.5453; return t - Math.floor(t); };
const GP = { telaviv: ['TEL AVIV GP', '#1c6fa3', 'תל אביב'], haifa: ['HAIFA GP', '#c92a1f', 'חיפה'], eilat: ['EILAT GP', '#e07a1f', 'אילת'] };

/** which ground is under a roof: 2 m cells of every footprint */
export function occupancy(buildings) {
  const O = new Set(), key = (i, j) => i * 73856093 + j * 19349663;
  for (const b of buildings) { const P = b.pts, n = P.length; let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9; for (const p of P) { x0 = Math.min(x0, p[0]); x1 = Math.max(x1, p[0]); z0 = Math.min(z0, p[1]); z1 = Math.max(z1, p[1]); }
    for (let i = Math.floor(x0 / 2) - 1; i <= Math.ceil(x1 / 2); i++) for (let j = Math.floor(z0 / 2) - 1; j <= Math.ceil(z1 / 2); j++) { const x = i * 2 + 1, z = j * 2 + 1; let inn = false; for (let a = 0, c = n - 1; a < n; c = a++) if ((P[a][1] > z) !== (P[c][1] > z) && x < (P[c][0] - P[a][0]) * (z - P[a][1]) / (P[c][1] - P[a][1]) + P[a][0]) inn = !inn; if (inn) for (let a = -1; a <= 1; a++) for (let c = -1; c <= 1; c++) O.add(key(i + a, j + c)); } }
  return (x, z) => O.has(key(Math.floor(x / 2), Math.floor(z / 2)));
}

/* ---------- trees ---------- */
const WHITE = [1000 / 1024, 1 - 1000 / 1024];
/** leaves of the coast on one sheet: a palm frond, a fan leaf, a spray of broad leaves, a tuft of pine, a cypress */
function leafSheet() {
  return canvasTex(1024, 1024, (g) => {
    const r = rng(77); g.clearRect(0, 0, 1024, 1024); g.lineCap = 'round'; g.fillStyle = '#fff'; g.fillRect(984, 984, 40, 40);
    // frond: stalk along x, leaflets raked forward
    g.strokeStyle = '#6f7a3a'; g.lineWidth = 7; g.beginPath(); g.moveTo(0, 96); g.lineTo(1010, 96); g.stroke();
    for (let x = 30; x < 1010; x += 7) { const t = x / 1010, len = 86 * Math.pow(Math.sin(Math.PI * (.08 + .92 * t)), .55) * (.85 + r() * .3); for (const s of [-1, 1]) { g.strokeStyle = `hsl(${78 + r() * 22},${34 + r() * 16}%,${17 + r() * 15}%)`; g.lineWidth = 4.2 + r() * 1.6; g.beginPath(); g.moveTo(x, 96); g.quadraticCurveTo(x + 22, 96 + s * len * .55, x + 34 + r() * 10, 96 + s * len); g.stroke(); } }
    // fan leaf: pleats spreading from the stalk at the bottom
    for (let i = 0; i < 46; i++) { const a = -Math.PI / 2 + (i / 45 - .5) * 2.9, L = 150 * (.72 + .28 * Math.cos((i / 45 - .5) * 2.4)) * (.9 + r() * .2), x0 = 160, y0 = 500; g.fillStyle = `hsl(${82 + r() * 18},${32 + r() * 14}%,${18 + r() * 14}%)`; g.beginPath(); g.moveTo(x0, y0); g.lineTo(x0 + Math.cos(a - .05) * L, y0 + Math.sin(a - .05) * L); g.lineTo(x0 + Math.cos(a) * L * 1.08, y0 + Math.sin(a) * L * 1.08); g.lineTo(x0 + Math.cos(a + .05) * L, y0 + Math.sin(a + .05) * L); g.fill(); }
    g.strokeStyle = '#7a7a44'; g.lineWidth = 6; g.beginPath(); g.moveTo(160, 512); g.lineTo(160, 470); g.stroke();
    // broad leaves, pine needles
    const spray = (cx, cy, R, leaf) => { const B = []; for (let i = 0; i < 520; i++) { const a = r() * 6.28, d = Math.pow(r(), .62) * R; B.push([cx + Math.cos(a) * d, cy + Math.sin(a) * d * .92, d / R]); } B.sort((a, b) => b[1] - a[1]); for (const [x, y, e] of B) if (r() > e * e * .5) leaf(x, y, 1 - (y - cy + R) / (2 * R)); };
    spray(496, 368, 166, (x, y, up) => { g.save(); g.translate(x, y); g.rotate(r() * 6.28); g.fillStyle = `hsl(${96 + r() * 28},${34 + r() * 16}%,${10 + up * 13 + r() * 10}%)`; g.beginPath(); g.ellipse(0, 0, 5.5, 11, 0, 0, 6.29); g.fill(); g.restore(); });
    spray(848, 368, 166, (x, y, up) => { g.strokeStyle = `hsl(${88 + r() * 26},${24 + r() * 12}%,${12 + up * 11 + r() * 9}%)`; g.lineWidth = 2.6; for (let i = 0; i < 4; i++) { const a = r() * 6.28; g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(a) * 17, y + Math.sin(a) * 17); g.stroke(); } });
    // cypress
    for (let i = 0; i < 3400; i++) { const t = Math.pow(r(), .8), y = 1014 - t * 464, w = 100 * Math.pow(Math.sin(Math.min(1, t * 1.1 + .08) * 2.75), .8) * (1 - t * .3) + 5, x = 112 + (r() - .5) * 2 * w; g.save(); g.translate(x, y); g.rotate((r() - .5) * .5); g.fillStyle = `hsl(${118 + r() * 22},${24 + r() * 12}%,${8 + r() * 10 + (x - 112 + w) / w * 4}%)`; g.beginPath(); g.ellipse(0, 0, 3.6, 11, 0, 0, 6.29); g.fill(); g.restore(); }
  }, { aniso: 8 });
}
const cell = (x, y, w, h) => [x / 1024, 1 - (y + h) / 1024, (x + w) / 1024, 1 - y / 1024]; // u0 v0 u1 v1, v up
const FROND = cell(0, 0, 1024, 192), FAN = cell(0, 192, 320, 320), LEAF = cell(330, 202, 332, 332), PINE = cell(682, 202, 332, 332), CYP = cell(0, 544, 224, 480);
class Mesh3 { constructor() { this.P = []; this.N = []; this.U = []; this.K = []; }
  v(p, n, u, c) { this.P.push(p[0], p[1], p[2]); this.N.push(n[0], n[1], n[2]); this.U.push(u[0], u[1]); this.K.push(c[0], c[1], c[2]); }
  /** corners in order 00 10 11 01 of the picture */
  quad(p, n, uv, c = [1, 1, 1]) { const u = [[uv[0], uv[1]], [uv[2], uv[1]], [uv[2], uv[3]], [uv[0], uv[3]]]; for (const i of [0, 1, 2, 0, 2, 3]) this.v(p[i], Array.isArray(n[0]) ? n[i] : n, u[i], c); }
  solid(geo, col) { const g = flat(geo), p = g.attributes.position, nn = g.attributes.normal; C.set(col); for (let i = 0; i < p.count; i++) this.v([p.getX(i), p.getY(i), p.getZ(i)], [nn.getX(i), nn.getY(i), nn.getZ(i)], WHITE, [C.r, C.g, C.b]); }
  geo() { const g = new THREE.BufferGeometry(); attr(g, 'position', this.P, 3); attr(g, 'normal', this.N, 3); attr(g, 'uv', this.U, 2); attr(g, 'color', this.K, 3); g.computeBoundingSphere(); return g; } }
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], add = (a, b, k = 1) => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k], norm = (a) => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; }, cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const trunk = (m, r0, r1, H, col, lean = 0) => { const g = new THREE.CylinderGeometry(r1, r0, H, 7, 4).translate(0, H / 2, 0), p = g.attributes.position; for (let i = 0; i < p.count; i++) { const y = p.getY(i) / H; p.setX(i, p.getX(i) + lean * Math.sin(y * 2.4)); } g.computeVertexNormals(); m.solid(g, col); };
/** every tree is one unit tall; the instance scales it */
function treeKit() {
  const r = rng(5), K = [];
  { const m = new Mesh3(), H = .8; trunk(m, .028, .018, H, 0x6a5743, .025); const c0 = [.025 * Math.sin(2.4), H, 0]; m.solid(new THREE.SphereGeometry(.036, 6, 4).translate(c0[0], H - .01, 0), 0x7b6442); // date palm
    for (const [cnt, e0, droop, L] of [[9, .1, 1.5, .4], [8, .62, 1.35, .42], [6, 1.15, 1.05, .36]]) for (let i = 0; i < cnt; i++) { const a = (i + r() * .5) / cnt * 6.283, ac = [-Math.sin(a), 0, Math.cos(a)]; let p = c0, n = 6; for (let k = 0; k < n; k++) { const t0 = k / n, t1 = (k + 1) / n, e = e0 + (r() - .5) * .04 - droop * Math.pow((t0 + t1) / 2, 1.5), d = [Math.cos(a) * Math.cos(e), Math.sin(e), Math.sin(a) * Math.cos(e)], q = add(p, d, L / n), w = .062, nn = norm(add(cross(ac, d), [0, .6, 0]));
      m.quad([add(p, ac, -w), add(q, ac, -w), add(q, ac, w), add(p, ac, w)], nn, [FROND[0] + (FROND[2] - FROND[0]) * t0, FROND[1], FROND[0] + (FROND[2] - FROND[0]) * t1, FROND[3]]); p = q; } } K.push(m.geo()); }
  const crown = (m, c0, rx, ry, n, size, uv, lowCut) => { for (let i = 0; i < n; i++) { let d; do d = norm([r() * 2 - 1, r() * 2 - 1, r() * 2 - 1]); while (d[1] < lowCut); const k = .5 + r() * .5, c = [c0[0] + d[0] * rx * k, c0[1] + d[1] * ry * k, c0[2] + d[2] * rx * k], nr = norm(add(d, [r() - .5, r() - .2, r() - .5], .5)), a = norm(cross(nr, Math.abs(nr[1]) > .9 ? [1, 0, 0] : [0, 1, 0])), b = cross(nr, a), ro = r() * 6.283, s = size * (.8 + r() * .4), ax = add([0, 0, 0], add([0, 0, 0], a, Math.cos(ro)), 1), u = add(add([0, 0, 0], a, Math.cos(ro) * s), b, Math.sin(ro) * s), w = add(add([0, 0, 0], a, -Math.sin(ro) * s), b, Math.cos(ro) * s), sn = norm(add(sub(c, c0), [0, ry * .5, 0])); void ax;
      m.quad([add(add(c, u, -1), w, -1), add(add(c, u, 1), w, -1), add(add(c, u, 1), w, 1), add(add(c, u, -1), w, 1)], sn, uv, [.8 + k * .2, .8 + k * .2, .8 + k * .2]); }
    for (let i = 0; i < 3; i++) { const a = i * 1.047 + .3, t = [Math.cos(a) * rx * 1.02, 0, Math.sin(a) * rx * 1.02], nn = [-Math.sin(a) * .5, .7, Math.cos(a) * .5]; m.quad([add(add(c0, t, -1), [0, -ry, 0]), add(add(c0, t, 1), [0, -ry, 0]), add(add(c0, t, 1), [0, ry, 0]), add(add(c0, t, -1), [0, ry, 0])], norm(nn), uv, [.62, .62, .62]); } };
  { const m = new Mesh3(); trunk(m, .034, .024, .42, 0x5b5148, .01); for (const a of [0.4, 2.5, 4.6]) m.solid(new THREE.CylinderGeometry(.012, .02, .3, 5).translate(0, .15, 0).rotateZ(.75).rotateY(a).translate(0, .36, 0), 0x5b5148); crown(m, [0, .68, 0], .4, .3, 26, .2, LEAF, -.45); K.push(m.geo()); } // ficus
  { const m = new Mesh3(); m.solid(new THREE.CylinderGeometry(.012, .016, .08, 5).translate(0, .04, 0), 0x4f4438); for (let i = 0; i < 3; i++) { const a = i * 1.047 + .2, t = [Math.cos(a) * .11, 0, Math.sin(a) * .11]; m.quad([add([0, .03, 0], t, -1), add([0, .03, 0], t, 1), add([0, 1, 0], t, 1), add([0, 1, 0], t, -1)], [[-t[0] * 6, .3, -t[2] * 6], [t[0] * 6, .3, t[2] * 6], [t[0] * 6, .3, t[2] * 6], [-t[0] * 6, .3, -t[2] * 6]].map(norm), CYP); } K.push(m.geo()); } // cypress
  { const m = new Mesh3(); trunk(m, .026, .014, .7, 0x6c5648, .05); for (const a of [0.9, 3.0, 5.1]) m.solid(new THREE.CylinderGeometry(.008, .014, .26, 5).translate(0, .13, 0).rotateZ(.95).rotateY(a).translate(.05 * Math.sin(1.5), .58, 0), 0x6c5648); crown(m, [.04, .8, 0], .36, .17, 20, .17, PINE, -.3); K.push(m.geo()); } // pine
  { const m = new Mesh3(), H = .86; trunk(m, .02, .012, H, 0x7a6650, .015); m.solid(new THREE.ConeGeometry(.045, .12, 7).rotateX(Math.PI).translate(0, H - .05, 0), 0x8a7550); // fan palm with its skirt
    for (let i = 0; i < 20; i++) { const a = r() * 6.283, e = -.5 + r() * 1.7, d = [Math.cos(a) * Math.cos(e), Math.sin(e), Math.sin(a) * Math.cos(e)], ac = [-Math.sin(a), 0, Math.cos(a)], c0 = [0, H, 0], p = add(c0, d, .02), q = add(c0, d, .2), s = .09, nn = norm(add(cross(ac, d), [0, .5, 0])); m.quad([add(p, ac, -s), add(p, ac, s), add(q, ac, s), add(q, ac, -s)], nn, FAN); } K.push(m.geo()); }
  return K;
}
export function trees3d(list, y0, q) {
  const grp = new THREE.Group(), map = leafSheet(), mat = std({ map, vertexColors: true, alphaTest: .4, side: THREE.DoubleSide, roughness: .92, envMapIntensity: .5 }); mat.alphaToCoverage = !!q.msaa;
  mat.onBeforeCompile = (s) => { s.uniforms.wt = windTime; s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nuniform float wt;').replace('#include <begin_vertex>', '#include <begin_vertex>\n#ifdef USE_INSTANCING\n float ph=instanceMatrix[3].x*.21+instanceMatrix[3].z*.17, bend=position.y*position.y; transformed.xz+=vec2(sin(wt*1.2+ph),cos(wt*.9+ph*1.3))*.014*bend+vec2(sin(wt*3.1+ph+position.x*40.),cos(wt*2.7+position.z*40.))*.004*bend;\n#endif'); };
  const depth = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, map, alphaTest: .4 }), by = [[], [], [], [], []], K = treeKit(); for (const t of list) by[t[2]]?.push(t);
  by.forEach((L, kind) => { if (!L.length) return; const o = new THREE.InstancedMesh(K[kind], mat, L.length);
    L.forEach(([x, z, , h], i) => { const a = hash(x, z), w = (kind === 1 ? 1.22 : kind === 3 ? 1.1 : 1) * (.9 + a * .25); Q.setFromAxisAngle(UP, a * 6.283); M4.compose(V.set(x, y0(x, z) - .1, z), Q, S.set(h * w, h, h * w)); o.setMatrixAt(i, M4); C.setHSL(.22 + a * .08, .16, .66 + hash(z, x) * .3); o.setColorAt(i, C); });
    o.customDepthMaterial = depth; o.castShadow = o.receiveShadow = true; o.computeBoundingSphere(); grp.add(o); });
  return grp;
}

/* ---------- parked cars ---------- */
function carKit() {
  const mk = (body, glass, len, wid, wheelX) => { const sh = (P) => { const s = new THREE.Shape(); P.forEach((p, i) => (i ? s.lineTo(p[0], p[1]) : s.moveTo(p[0], p[1]))); s.closePath(); return s; }, ex = (P, d, bevel) => { const g = new THREE.ExtrudeGeometry(sh(P), { depth: d - bevel * 2, bevelEnabled: bevel > 0, bevelSize: bevel, bevelThickness: bevel, bevelSegments: 2, curveSegments: 1 }).translate(0, 0, -(d - bevel * 2) / 2); g.deleteAttribute('uv'); return g; };
    const parts = [paint(flat(ex(body, wid, .09)), 0xffffff), paint(flat(ex(glass, wid - .12, 0)), 0x10161c)];
    for (const x of wheelX) for (const z of [-1, 1]) { const w = new THREE.CylinderGeometry(.31, .31, .2, 10).rotateX(Math.PI / 2).translate(x, .31, z * (wid / 2 - .12)); w.deleteAttribute('uv'); parts.push(paint(flat(w), 0x0b0c0d)); }
    for (const z of [-1, 1]) { const a = box(.06, .13, .3, len / 2 - .02, .68, z * (wid / 2 - .32)), b = box(.06, .13, .3, -len / 2 + .02, .72, z * (wid / 2 - .32)); a.deleteAttribute('uv'); b.deleteAttribute('uv'); parts.push(paint(flat(a), 0xf4f2e6), paint(flat(b), 0x8a1410)); }
    return mergeGeometries(parts); };
  return [
    mk([[-2.05, .28], [-2.05, .78], [-1.9, .9], [-1.1, .96], [-.5, 1.42], [.75, 1.42], [1.45, .98], [1.98, .86], [2.05, .62], [2.05, .28]], [[-1.2, .97], [-.52, 1.37], [.72, 1.37], [1.38, .97]], 4.1, 1.74, [-1.3, 1.32]),
    mk([[-2.2, .28], [-2.2, .82], [-2.05, .94], [-1.55, .98], [-1.05, 1.44], [.35, 1.44], [1.05, 1.0], [2.05, .9], [2.2, .7], [2.2, .28]], [[-1.62, .99], [-1.07, 1.39], [.32, 1.39], [.98, 1.0]], 4.4, 1.78, [-1.4, 1.4]),
    mk([[-2.3, .34], [-2.3, 1.62], [-2.2, 1.78], [.95, 1.78], [1.7, 1.2], [2.25, 1.08], [2.3, .7], [2.3, .34]], [[.0, 1.18], [.0, 1.7], [.92, 1.7], [1.6, 1.18]], 4.6, 1.86, [-1.45, 1.45]),
  ];
}
const PAINT = [0xf2f2ef, 0xf2f2ef, 0xe9e9e6, 0xc9ccd0, 0xa9adb2, 0x8d9197, 0x55595f, 0x1d1f22, 0x1d1f22, 0x24457a, 0x7b1c1c, 0xb3261c, 0x6d7f8e, 0xc8b89a];
function parked(D, y0, track, near, occ, q) {
  const r = rng(41), F = track.fields, G = track.grid, L = [[], [], []], cap = q.hi ? 520 : 240; let n = 0;
  for (const road of D.roads) { if (n >= cap) break; if ((road.w || 0) < 5.5) continue; const P = road.pts; let run = 0, len = 0; for (let i = 1; i < P.length; i++) len += Math.hypot(P[i][0] - P[i - 1][0], P[i][1] - P[i - 1][1]); if (len < 30) continue;
    for (let i = 1, s = 0; i < P.length; i++) { const a = P[i - 1], b = P[i], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, tx = (b[0] - a[0]) / l, tz = (b[1] - a[1]) / l; for (; run < s + l; run += 5.4 + r() * .9) { if (run < 9 || run > len - 9) continue; const t = run - s, cx = a[0] + tx * t, cz = a[1] + tz * t; for (const sd of [-1, 1]) { if (r() > .6) continue; const o = road.w / 2 - 1.02, x = cx - tz * sd * o, z = cz + tx * sd * o, [d] = near(x, z); if (d > 95 || !G.contains(x, z) || F.at(F.barrier, x, z) > -2.4 || occ(x, z)) continue;
        L[r() < .5 ? 0 : r() < .7 ? 1 : 2].push([x, y0(x, z) + .02, z, Math.atan2(-tz * sd, tx * sd) + (r() - .5) * .06, PAINT[Math.floor(r() * PAINT.length)]]); n++; } } s += l; } }
  const grp = new THREE.Group(), mat = std({ vertexColors: true, roughness: .38, metalness: .25, envMapIntensity: 1 }), K = carKit();
  L.forEach((items, k) => { if (!items.length) return; const o = new THREE.InstancedMesh(K[k], mat, items.length); items.forEach((it, i) => { Q.setFromAxisAngle(UP, it[3]); M4.compose(V.set(it[0], it[1], it[2]), Q, S.set(1, 1, 1)); o.setMatrixAt(i, M4); C.set(it[4]); o.setColorAt(i, C); }); o.castShadow = o.receiveShadow = true; o.computeBoundingSphere(); grp.add(o); });
  return grp;
}

/* ---------- the partner and the race in the street ---------- */
function posters(town) { // seven sheets 2:3: the partner, the race, five sponsors
  const [gp, col, he] = GP[town], w = 384, h = 576;
  return canvasTex(w * 7, h, (g) => {
    const G = g.createLinearGradient(0, h, w, 0); G.addColorStop(0, NAVY); G.addColorStop(1, BLUE); g.fillStyle = G; g.fillRect(0, 0, w, h); logo(g, w / 2, 226, 300 / RATIO, 'dark'); g.fillStyle = '#fff'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = '800 33px Arial,sans-serif'; g.fillText(SITE, w / 2, 392); g.fillStyle = 'rgba(255,255,255,.75)'; g.fillRect(72, 332, 240, 2);
    g.fillStyle = col; g.fillRect(w, 0, w, h); g.fillStyle = '#f6efe0'; g.fillRect(w, 420, w, 156); g.fillStyle = '#fff'; g.font = '900 112px Arial,sans-serif'; g.direction = 'rtl'; g.fillText(he, w * 1.5, 172); g.direction = 'ltr'; g.font = '900 63px "Arial Narrow",Arial,sans-serif'; g.fillText(gp, w * 1.5, 315); g.fillStyle = '#16202a'; g.font = '800 45px Arial,sans-serif'; g.fillText('MIDBAR GP', w * 1.5, 498);
    for (let i = 0; i < 5; i++) sponsorTile(g, i, w * (2 + i), 0, w, h);
  }, { aniso: 8 });
}
function banners(town) { // lamp banners 1:2: the partner, the race, five sponsors, the partner on white
  const [gp, col] = GP[town];
  return canvasTex(2048, 512, (g) => {
    const G = g.createLinearGradient(0, 512, 256, 0); G.addColorStop(0, NAVY); G.addColorStop(1, BLUE); g.fillStyle = G; g.fillRect(0, 0, 256, 512); logo(g, 128, 120, 208 / RATIO, 'dark'); g.save(); g.translate(128, 330); g.rotate(-Math.PI / 2); g.fillStyle = '#fff'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = '800 34px Arial,sans-serif'; g.fillText(SITE, 0, 0); g.restore();
    g.fillStyle = col; g.fillRect(256, 0, 256, 512); g.save(); g.translate(384, 256); g.rotate(-Math.PI / 2); g.fillStyle = '#fff'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = '900 78px "Arial Narrow",Arial,sans-serif'; g.fillText(gp, 0, 4); g.restore();
    for (let i = 0; i < 5; i++) sponsorTile(g, i, 512 + i * 256, 0, 256, 512);
    g.fillStyle = '#fff'; g.fillRect(1792, 0, 256, 512); logo(g, 1920, 120, 208 / RATIO, 'light'); g.save(); g.translate(1920, 330); g.rotate(-Math.PI / 2); g.fillStyle = BLUE; g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = '800 34px Arial,sans-serif'; g.fillText(SITE, 0, 0); g.restore();
  }, { aniso: 8 });
}
const TOWN = { telaviv: 0, haifa: 2, eilat: 4 };
class Quads { constructor() { this.P = []; this.N = []; this.U = []; }
  /** a picture standing at c: right = unit vector to its right as the reader sees it, size w x h, uv rect */
  add(c, right, w, h, uv, back = true) { const n = [right[2], 0, -right[0]], a = [c[0] - right[0] * w / 2, c[1], c[2] - right[2] * w / 2], b = [c[0] + right[0] * w / 2, c[1], c[2] + right[2] * w / 2]; const put = (p, u, v, nn) => { this.P.push(p[0], p[1], p[2]); this.N.push(nn[0], 0, nn[2]); this.U.push(u, v); };
    for (const [l, r, nn] of back ? [[a, b, n], [b, a, [-n[0], 0, -n[2]]]] : [[a, b, n]]) { put(l, uv[0], uv[1], nn); put(r, uv[2], uv[1], nn); put([r[0], r[1] + h, r[2]], uv[2], uv[3], nn); put(l, uv[0], uv[1], nn); put([r[0], r[1] + h, r[2]], uv[2], uv[3], nn); put([l[0], l[1] + h, l[2]], uv[0], uv[3], nn); } }
  mesh(map, glow = .18) { if (!this.P.length) return null; const g = new THREE.BufferGeometry(); attr(g, 'position', this.P, 3); attr(g, 'normal', this.N, 3); attr(g, 'uv', this.U, 2); const o = new THREE.Mesh(g, std({ map, roughness: .6, emissive: 0xffffff, emissiveMap: map, emissiveIntensity: glow, side: THREE.FrontSide })); o.receiveShadow = true; return o; } }

export function street(D, y0, q, track, near, occ, tiers) {
  const town = D.look.city, t0 = TOWN[town] || 0, grp = new THREE.Group(), T = track, n = T.n, F = T.fields, G = T.grid, r = rng(23), solid = [], post = new Quads(), flag = new Quads(), sign = new Quads();
  const put = (g, c) => solid.push(paint(flat(g), c)), free = (x, z) => G.contains(x, z) && F.at(F.barrier, x, z) < -1.2 && !occ(x, z);
  const side = (i, sg, off) => { const x = T.x[i] - T.tz[i] * sg * (T.hw[i] + off), z = T.z[i] + T.tx[i] * sg * (T.hw[i] + off); return [x, z]; };
  // lamps: a mast behind the wall, the arm over the street; every second one carries two banners
  for (let i = 8, k = 0; i < n; i += 17, k++) { const sg = k % 2 ? 1 : -1, [x, z] = side(i, sg, 2.4); if (occ(x, z)) continue; const y = y0(x, z) - .1, a = Math.atan2(T.tz[i] * sg, -T.tx[i] * sg), at = (g) => g.rotateY(-a + Math.PI / 2).translate(x, y, z);
    put(at(new THREE.CylinderGeometry(.07, .11, 9, 6).translate(0, 4.5, 0)), 0x8a8d8c); put(at(box(2.2, .1, .1, -1, 8.9, 0)), 0x8a8d8c); put(at(box(.7, .12, .3, -2.1, 8.82, 0)), 0xe8e6da);
    { const lat = [-T.tz[i], 0, T.tx[i]], right = lat, j = k >> 1, cells = [k % 2 ? 2 + (t0 + j) % 5 : k % 4 ? 7 : 0, k % 4 === 1 ? 2 + (t0 + j + 2) % 5 : 1]; for (const [s2, cl] of [[-1, cells[0]], [1, cells[1]]]) { const u0 = cl / 8; const c = [x + lat[0] * s2 * sg * .62, y + 4.4, z + lat[2] * s2 * sg * .62]; flag.add(c, right, 1.05, 2.1, [u0, 0, u0 + .125, 1]); put(box(.05, .05, .05, c[0], c[1] + 2.12, c[2]), 0x8a8d8c); } } }
  // bus shelters with a poster at the end, two of three are the partner's
  for (let i = 60, k = 0; i < n - 60; i += 1) { const j = (i + 6) % n, turn = Math.abs(T.tx[i] * T.tz[j] - T.tz[i] * T.tx[j]); if (turn > .02) continue; const sg = k % 2 ? 1 : -1, [x, z] = side(i, sg, 4.2), [x2, z2] = side(i, sg, 5.4); if (!free(x, z) || !free(x2, z2) || !free(...side((i + 2) % n, sg, 4.2)) || !free(...side((i + n - 2) % n, sg, 4.2))) continue;
    const y = y0(x, z) - .06, ang = Math.atan2(T.tx[i], T.tz[i]), at = (g) => g.rotateY(ang).translate(x, y, z), out = [-T.tz[i] * sg, 0, T.tx[i] * sg], f = [T.tx[i], 0, T.tz[i]];
    put(at(box(1.5, .08, 4.2, sg * .3, 2.5, 0)), 0x30363a); put(at(box(.05, 2.5, 4., sg * .95, 1.25, 0)), 0x5f7a86); for (const e of [-2, 2]) put(at(box(.08, 2.5, .08, sg * .95, 1.25, e)), 0x30363a); put(at(box(.4, .06, 2.4, sg * .7, .5, 0)), 0x8a6a45);
    for (const e of [-1, 1]) { const c = [x + f[0] * e * 2.05 + out[0] * .25, y + .45, z + f[2] * e * 2.05 + out[2] * .25]; const cl = e < 0 ? (k % 2 ? 2 + (t0 + (k >> 1)) % 5 : 0) : k % 3 === 2 ? 1 : 2 + (t0 + k + 2) % 5; post.add(c, [out[0] * e, 0, out[2] * e], 1.2, 1.8, [cl / 7, 0, (cl + 1) / 7, 1]); put(box(.12, 1.9, .12, c[0], y + 1.35, c[2]), 0x30363a); }
    k++; i += 210 + Math.floor(r() * 60); }
  // the partner's name on a roof and on blank walls that face the cars coming
  const cand = []; D.buildings.forEach((b, bi) => { if (tiers[bi] === undefined || tiers[bi] > 1) return; const P = b.pts, m = P.length; let cx = 0, cz = 0; for (const p of P) { cx += p[0] / m; cz += p[1] / m; } const [d, st] = near(cx, cz); cand.push({ b, cx, cz, d, st }); });
  const taken = [], far = (st, gap) => taken.every((t) => { const d = Math.abs(t - st); return Math.min(d, n - d) * T.ds > gap; });
  for (const c of [...cand].filter((c) => c.b.h > 22 && c.d < 90 && !(c.b.k === 5)).sort((a, b) => b.b.h - a.b.h)) { if (taken.length >= 3) break; if (!far(c.st, 700)) continue; taken.push(c.st); const b = c.b, dx = T.x[c.st] - c.cx, dz = T.z[c.st] - c.cz, l = Math.hypot(dx, dz) || 1, o = [dx / l, 0, dz / l], right = [-o[2], 0, o[0]]; let ext = 0; for (const p of b.pts) ext = Math.max(ext, (p[0] - c.cx) * o[0] + (p[1] - c.cz) * o[2]); const w = Math.min(16, Math.max(9, b.h * .42)), h = w / 4, top = b.y + b.h, cc = [c.cx + o[0] * (ext - .6), top + .8, c.cz + o[2] * (ext - .6)];
    const row = taken.length - 1; sign.add(cc, right, w, h, [0, 1 - (row + 1) / 3, 1, 1 - row / 3], false); for (const e of [-.4, 0, .4]) put(box(.14, h + .8, .14, cc[0] + right[0] * w * e - o[0] * .15, top + (h + .8) / 2, cc[2] + right[2] * w * e - o[2] * .15), 0x3a4046); put(box(.1, .1, .1, cc[0], top, cc[2]), 0x3a4046); }
  const walls = []; for (const c of cand) { const b = c.b; if (b.k !== 0 || b.h < 13 || c.d > 45) continue; const P = b.pts, m = P.length, fw = 1; for (let i = 0; i < m; i++) { const a = P[i], e = P[(i + 1) % m], L = Math.hypot(e[0] - a[0], e[1] - a[1]); if (L < 8.5) continue; let nx = (e[1] - a[1]) / L, nz = -(e[0] - a[0]) / L; const mx = (a[0] + e[0]) / 2, mz = (a[1] + e[1]) / 2; if ((mx - c.cx) * nx + (mz - c.cz) * nz < 0) { nx = -nx; nz = -nz; } const [, st] = near(mx, mz); if (st < 0) continue; if ((nx * T.tx[st] + nz * T.tz[st]) * fw > -.75 || occ(mx + nx * 3, mz + nz * 3)) continue; walls.push({ st, c: [mx + nx * .08, b.y + b.h * .5 - 5.5 + 1, mz + nz * .08], right: [-nz, 0, nx], w: Math.min(7.4, L - 1.5) }); } }
  const tk2 = []; for (const w of walls.sort((a, b) => a.st - b.st)) { if (tk2.length >= 5) break; if (!tk2.every((t) => { const d = Math.abs(t - w.st); return Math.min(d, n - d) * T.ds > 650; })) continue; const cl = tk2.length % 2 ? 2 + (t0 + 3 + (tk2.length >> 1)) % 5 : 0; tk2.push(w.st); post.add(w.c, w.right, w.w, w.w * 1.5, [cl / 7, 0, (cl + 1) / 7, 1], false); }
  if (solid.length) { const o = new THREE.Mesh(mergeGeometries(solid), std({ vertexColors: true, roughness: .7, metalness: .2 })); o.castShadow = o.receiveShadow = true; grp.add(o); }
  const pm = post.mesh(posters(town), .12), fm = flag.mesh(banners(town), .1), sm = sign.mesh(canvasTex(1024, 768, (g) => { strip(g, 0, 0, 1024, 256, { blue: true, site: true }); sponsorStrip(g, t0 + 1, 0, 256, 1024, 256); sponsorStrip(g, t0 + 3, 0, 512, 1024, 256); }, { aniso: 8 }), .3); for (const o of [pm, fm, sm]) if (o) grp.add(o);
  grp.add(parked(D, y0, track, near, occ, q)); return grp;
}
