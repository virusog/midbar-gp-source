import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { rng } from '../core/math.js';
import { canvasTex } from './textures.js';
import { std, box, paint, flat, windTime } from './props.js';
import { houses, nearTrack } from './facade.js';
import { trees3d, street, occupancy } from './citylife.js';
import { prepare, landmarks, people } from './sights.js';

/** A street circuit: houses standing on their real footprints, street trees, sea, lamps, signals, crossings and the sights of the town. */
const M4 = new THREE.Matrix4(), Q = new THREE.Quaternion(), V = new THREE.Vector3(), S = new THREE.Vector3(), UP = new THREE.Vector3(0, 1, 0), C = new THREE.Color();
const attr = (g, n, a, k) => g.setAttribute(n, new THREE.Float32BufferAttribute(a, k));
const hash = (a, b) => { const t = Math.sin(a * 12.9898 + b * 78.233) * 43758.5453; return t - Math.floor(t); };
/** five trees of the coast on one sheet: date palm, ficus, cypress, pine, fan palm */
function treeSheet() {
  const N = 512; return canvasTex(N * 5, N, (g) => {
    const r = rng(91); g.clearRect(0, 0, N * 5, N); g.lineCap = 'round';
    const cell = (i, fn) => { g.save(); g.beginPath(); g.rect(i * N, 0, N, N); g.clip(); g.translate(i * N, 0); g.scale(N / 384, N / 384); fn(); g.restore(); };
    const blob = (x, y, w, l, h, s, v) => { g.save(); g.translate(x, y); g.rotate(r() * 6.28); g.fillStyle = `hsl(${h},${s}%,${v}%)`; g.beginPath(); g.ellipse(0, 0, w, l, 0, 0, 6.29); g.fill(); g.restore(); };
    const trunk = (x, y0, y1, w0, w1, col, rings) => { g.fillStyle = col; g.beginPath(); g.moveTo(x - w0, y0); g.lineTo(x - w1, y1); g.lineTo(x + w1, y1); g.lineTo(x + w0, y0); g.fill(); if (rings) { g.strokeStyle = 'rgba(40,28,18,.55)'; g.lineWidth = 2; for (let y = y0; y > y1; y -= 7) { const w = w0 + (w1 - w0) * (y0 - y) / (y0 - y1); g.beginPath(); g.moveTo(x - w, y); g.lineTo(x + w, y - 3); g.stroke(); } } };
    const frond = (x, y, a, L, droop, hue) => { let px = x, py = y; const n = 26; for (let i = 1; i <= n; i++) { const t = i / n, qx = x + Math.cos(a) * L * t, qy = y + Math.sin(a) * L * t + droop * t * t; g.strokeStyle = `hsl(${hue + r() * 14},${30 + r() * 14}%,${16 + r() * 12}%)`; g.lineWidth = 3.2; g.beginPath(); g.moveTo(px, py); g.lineTo(qx, qy); g.stroke(); const d = Math.atan2(qy - py, qx - px), l = (11 + 17 * Math.sin(t * 3.1)) * (L / 150); for (const s of [-1, 1]) { g.lineWidth = 2.3; g.beginPath(); g.moveTo(qx, qy); g.lineTo(qx + Math.cos(d + s * 1.15) * l, qy + Math.sin(d + s * 1.15) * l + 3 * t); g.stroke(); } px = qx; py = qy; } };
    cell(0, () => { trunk(192, 384, 138, 9, 7, '#6b5540', true); for (let i = 0; i < 30; i++) { const a = -Math.PI * (i + r() * .6) / 30 * 1.24 + .38; frond(192, 136, a, 120 + r() * 46, 60 + r() * 90 + Math.abs(Math.cos(a)) * 30, 84); } for (let i = 0; i < 26; i++) blob(192 + (r() - .5) * 22, 140 + r() * 16, 4, 7, 32, 40, 24 + r() * 12); });
    cell(1, () => { trunk(192, 384, 250, 13, 9, '#5d5348'); g.strokeStyle = '#5d5348'; for (const s of [-1, 1]) { g.lineWidth = 8; g.beginPath(); g.moveTo(192, 270); g.lineTo(192 + s * 60, 190); g.stroke(); } const B = []; for (let i = 0; i < 150; i++) { const a = r() * 6.28, d = Math.sqrt(r()); B.push([192 + Math.cos(a) * d * 168, 150 + Math.sin(a) * d * 124]); } B.sort((a, b) => b[1] - a[1]); for (const [x, y] of B) { const v = r() * 6; for (let i = 0; i < 34; i++) { const a = r() * 6.28, d = Math.sqrt(r()) * 26; blob(x + Math.cos(a) * d, y + Math.sin(a) * d * .7, 2.6, 5, 96 + r() * 26, 30 + r() * 16, 11 + v + r() * 9 + (1 - y / 280) * 9); } } });
    cell(2, () => { trunk(192, 384, 340, 5, 4, '#4f4438'); for (let i = 0; i < 2600; i++) { const t = r() ** .8, y = 350 - t * 340, w = 34 * Math.sin(Math.min(1, t * 1.25 + .1) * 2.6) * (1 - t * .35) + 3, x = 192 + (r() - .5) * 2 * w; blob(x, y, 1.8, 6, 120 + r() * 22, 22 + r() * 14, 9 + r() * 10 + (x - 192 + w) / w * 3); } });
    cell(3, () => { trunk(192, 384, 150, 9, 5, '#6a5546'); g.strokeStyle = '#6a5546'; for (let i = 0; i < 7; i++) { g.lineWidth = 5 - i * .3; g.beginPath(); g.moveTo(192, 230 - i * 14); g.lineTo(192 + (i % 2 ? 1 : -1) * (60 + r() * 70), 150 - i * 8 + r() * 30); g.stroke(); } const B = []; for (let i = 0; i < 62; i++) { const a = r() * 6.28, d = Math.sqrt(r()); B.push([192 + Math.cos(a) * d * 160, 120 + Math.sin(a) * d * 76 - (1 - d) * 30]); } B.sort((a, b) => b[1] - a[1]); for (const [x, y] of B) { const v = r() * 7; for (let i = 0; i < 70; i++) { const a = r() * 6.28, d = Math.sqrt(r()) * 30, px = x + Math.cos(a) * d, py = y + Math.sin(a) * d * .55; g.strokeStyle = `hsl(${92 + r() * 26},${20 + r() * 12}%,${15 + v + r() * 10 + (1 - py / 220) * 7}%)`; g.lineWidth = 1.5; g.beginPath(); g.moveTo(px, py); g.lineTo(px + (r() - .5) * 13, py - 4 - r() * 9); g.stroke(); } } });
    cell(4, () => { trunk(192, 384, 96, 6, 4.5, '#77634e', true); for (let i = 0; i < 40; i++) blob(192 + (r() - .5) * 26, 104 + r() * 34, 5, 13, 36, 30, 26 + r() * 12); for (let i = 0; i < 44; i++) { const a = -r() * Math.PI * 1.5 + .78, L = 34 + r() * 22, x = 192 + Math.cos(a) * L, y = 84 + Math.sin(a) * L * .8; g.strokeStyle = '#5d6a3a'; g.lineWidth = 2; g.beginPath(); g.moveTo(192, 86); g.lineTo(x, y); g.stroke(); g.fillStyle = `hsl(${86 + r() * 18},${30 + r() * 14}%,${15 + r() * 14}%)`; g.beginPath(); g.moveTo(x, y); for (let j = -5; j <= 5; j++) { const b2 = a + j * .17, R = 26 * (1 - Math.abs(j) * .035) * (j % 2 ? 1 : .86); g.lineTo(x + Math.cos(b2) * R, y + Math.sin(b2) * R); } g.fill(); } });
  }, { aniso: 4 });
}
function trees(list, y0, q) {
  const grp = new THREE.Group(), map = treeSheet(), mat = std({ map, alphaTest: .42, side: THREE.DoubleSide, roughness: .95, envMapIntensity: .45 }); mat.alphaToCoverage = !!q.msaa;
  mat.onBeforeCompile = (s) => { s.uniforms.wt = windTime; s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nuniform float wt;').replace('#include <begin_vertex>', '#include <begin_vertex>\n#ifdef USE_INSTANCING\n float ph=instanceMatrix[3].x*.21+instanceMatrix[3].z*.17; transformed.xz+=vec2(sin(wt*1.2+ph),cos(wt*.9+ph*1.3))*.012*position.y*position.y;\n#endif'); };
  const depth = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, map, alphaTest: .42 }), by = [[], [], [], [], []]; for (const t of list) by[t[2]]?.push(t);
  by.forEach((L, kind) => { if (!L.length) return; const P = [], N = [], U = [], I = []; for (let k = 0; k < 2; k++) { const a = k * Math.PI / 2 + .4, c = Math.cos(a), s = Math.sin(a), b = P.length / 3; for (const [u, v] of [[0, 0], [1, 0], [1, 1], [0, 1]]) { const x = u - .5; P.push(x * c, v, x * s); const l = Math.hypot(x * .5, .8); N.push(x * c * .5 / l, .8 / l, x * s * .5 / l); U.push((kind + .004 + u * .992) / 5, v); } I.push(b, b + 1, b + 2, b, b + 2, b + 3); }
    const g = new THREE.BufferGeometry(); attr(g, 'position', P, 3); attr(g, 'normal', N, 3); attr(g, 'uv', U, 2); g.setIndex(I); const o = new THREE.InstancedMesh(g, mat, L.length);
    L.forEach(([x, z, , h], i) => { const a = hash(x, z), w = h * (kind === 1 ? 1.25 : kind === 3 ? 1.1 : 1) * (.9 + a * .25); Q.setFromAxisAngle(UP, a * 6.28); M4.compose(V.set(x, y0(x, z) - .12, z), Q, S.set(w, h, w)); o.setMatrixAt(i, M4); C.setHSL(.2 + a * .08, .12, .62 + hash(z, x) * .3); o.setColorAt(i, C); });
    o.customDepthMaterial = depth; o.castShadow = true; o.receiveShadow = true; o.computeBoundingSphere(); grp.add(o); });
  return grp;
}

export function water(R, y, geo = new THREE.PlaneGeometry(2 * R, 2 * R).rotateX(-Math.PI / 2)) {
  const m = std({ color: 0x1a5670, roughness: .14, metalness: .05, envMapIntensity: 1.25 });
  m.onBeforeCompile = (s) => { s.uniforms.wt = windTime; s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vWp;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvWp=(modelMatrix*vec4(position,1.)).xyz;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vWp; uniform float wt;').replace('#include <normal_fragment_maps>', `{ vec2 w=vWp.xz; float dd=length(vViewPosition), nr=1.-smoothstep(25.,260.,dd);
      vec2 d=vec2(sin(w.x*.21+wt*.9)+sin(w.y*.15-wt*.7+w.x*.08),sin(w.y*.25+wt*.8)+sin(w.x*.13+wt*.6-w.y*.06))*.022; d+=vec2(sin(w.x*2.3+wt*2.1+w.y*1.3),sin(w.y*2.9-wt*1.9+w.x*1.1))*.035*nr; d+=vec2(sin(w.x*7.1-wt*3.+w.y*5.3),sin(w.y*6.3+wt*2.7-w.x*4.1))*.02*nr*nr;
      normal=normalize((viewMatrix*vec4(normalize(vec3(d.x,1.,d.y)),0.)).xyz); }`).replace('#include <color_fragment>', '#include <color_fragment>\n diffuseColor.rgb*=.85+.3*smoothstep(200.,2500.,length(vViewPosition));'); };
  const o = new THREE.Mesh(geo, m); o.position.y = y; o.receiveShadow = true; return o;
}

function furniture(D, y0, q, add) {
  const L = D.layouts[0], P = L.pts, n = P.length, grp = new THREE.Group(), r = rng(19);
  const st = (i) => { i = ((i % n) + n) % n; const a = P[(i + n - 1) % n], b = P[(i + 1) % n], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; return { x: P[i][0], z: P[i][1], tx: (b[0] - a[0]) / l, tz: (b[1] - a[1]) / l, hw: L.hw[i] }; };
  const inst = (g, m, items, shadow = true) => { if (!items.length) return; const o = new THREE.InstancedMesh(g, m, items.length); items.forEach((it, i) => { Q.setFromAxisAngle(UP, it[3] || 0); const s = it[4] || 1; M4.compose(V.set(it[0], it[1], it[2]), Q, S.set(s, s, s)); o.setMatrixAt(i, M4); if (it[5] !== undefined) { C.set(it[5]); o.setColorAt(i, C); } }); o.castShadow = shadow; o.receiveShadow = true; o.computeBoundingSphere(); grp.add(o); };
  const solid = std({ vertexColors: true, roughness: .7, metalness: .2 });
  // traffic lights at the junctions that have them
  const head = (z) => [paint(flat(box(.34, 1., .3, 0, 3.6, z)), 0x16181a), ...[[0xd8261c, 3.92], [0xe0a81c, 3.6], [0x2fae4a, 3.28]].map(([c, y]) => paint(flat(new THREE.SphereGeometry(.1, 8, 6).translate(0, y, z + Math.sign(z) * .13)), c))], sig = mergeGeometries([paint(flat(new THREE.CylinderGeometry(.06, .07, 4.1, 6).translate(0, 2.05, 0)), 0x2c3134), ...head(.22), ...head(-.22)]);
  inst(sig, solid, (D.signals || []).map(([s, sg]) => { const o = st(Math.round(s / 2)), x = o.x - o.tz * sg * (o.hw + 2.3), z = o.z + o.tx * sg * (o.hw + 2.3); return [x, y0(x, z) - .05, z, Math.atan2(o.tx, o.tz)]; }));
  // zebra crossings painted over the tarmac
  const ZP = [], ZN = [], ZI = []; for (const s of D.zebra || []) { const i = Math.round(s / 2); for (let lat = -st(i).hw + .9; lat < st(i).hw - 1.2; lat += 1) { const b = ZP.length / 3; for (let k = -1; k <= 1; k++) { const o = st(i + k); for (const d of [0, .5]) { const x = o.x - o.tz * (lat + d), z = o.z + o.tx * (lat + d); ZP.push(x, y0(x, z) + .03, z); ZN.push(0, 1, 0); } } ZI.push(b, b + 1, b + 2, b + 1, b + 3, b + 2, b + 2, b + 3, b + 4, b + 3, b + 5, b + 4); } }
  if (ZI.length) { const g = new THREE.BufferGeometry(); attr(g, 'position', ZP, 3); attr(g, 'normal', ZN, 3); g.setIndex(ZI); const o = new THREE.Mesh(g, std({ color: 0xd9d7cc, roughness: .75, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3, side: THREE.DoubleSide })); o.receiveShadow = true; grp.add(o); }
  // yachts in the lagoon, parasols on the sand
  const hull = new THREE.BoxGeometry(1, .13, .3, 6, 1, 1).translate(0, .05, 0), hp = hull.attributes.position; for (let i = 0; i < hp.count; i++) { const x = hp.getX(i), t = Math.max(0, x) * 2; hp.setZ(i, hp.getZ(i) * (1 - t * t * .9)); if (hp.getY(i) < .03) hp.setZ(i, hp.getZ(i) * .6); }
  const boat = mergeGeometries([paint(flat(hull), 0xf3f1ea), paint(flat(box(.3, .07, .2, -.08, .15, 0)), 0xe4e6e8), paint(flat(new THREE.CylinderGeometry(.006, .008, 1.1, 5).translate(.06, .65, 0)), 0xcfd2d4), paint(flat(box(.42, .012, .03, -.16, .26, 0)), 0x2b4f7a)]); boat.computeVertexNormals();
  inst(boat, solid, (D.boats || []).map(([x, z, a, len]) => [x, add.sea, z, a, len]));
  const sun = mergeGeometries([paint(flat(new THREE.ConeGeometry(1.35, .5, 10).translate(0, 2.25, 0)), 0xffffff), paint(flat(new THREE.CylinderGeometry(.03, .03, 2.2, 5).translate(0, 1.1, 0)), 0xffffff)]), UC = [0xf4f1e6, 0x2f7fc1, 0xf2b705, 0xd8402c, 0x35a37a];
  inst(sun, std({ roughness: .8 }), (D.umbr || []).map(([x, z]) => [x, y0(x, z) - .05, z, r() * 6, .85 + r() * .3, UC[Math.floor(r() * UC.length)]]));
  return grp;
}

/** the sights that have a shape of their own */
function sights(D, y0, near, far) {
  const stone = [], gold = [], put = (L, g, c) => L.push(c === undefined ? g : paint(flat(g), c));
  for (const m of D.marks || []) {
    const y = m.k === 'flag' ? 3 : y0(m.x, m.z), at = (g, ry = 0) => { g.rotateY(ry); g.translate(m.x, y, m.z); return g; }, ry = -(m.ry || 0) * Math.PI / 180;
    if (m.k === 'shrine') { const R = m.r; // arcade, clerestory, drum and the golden dome over the Carmel
      put(stone, at(box(2 * R, 9, 2 * R, 0, 4.5, 0), ry), 0xd9cdb4); put(stone, at(box(2 * R + 1.2, .7, 2 * R + 1.2, 0, 9.3, 0), ry), 0xe6dcc6); for (let i = 0; i < 28; i++) { const s = i % 7, e = i / 7 | 0, t = (s + .5) / 7 * 2 * R - R, p = [[t, R + .05], [R + .05, t], [t, -R - .05], [-R - .05, t]][e]; put(stone, at(box(e % 2 ? .3 : 1.5, 5.6, e % 2 ? 1.5 : .3, p[0], 3.6, p[1]), ry), 0x4a4338); }
      put(stone, at(new THREE.CylinderGeometry(R * .62, R * .66, 5.5, 8).translate(0, 12.2, 0), ry + .39), 0xe2d8c2); put(stone, at(new THREE.CylinderGeometry(R * .47, R * .47, 9, 18).translate(0, 19.4, 0), ry), 0xefe8d8);
      for (let i = 0; i < 18; i++) { const a = i / 18 * 6.28; put(stone, at(box(.7, 5.4, .25, Math.sin(a) * R * .475, 19.6, Math.cos(a) * R * .475, a), ry), 0x3d4a52); }
      put(gold, at(new THREE.SphereGeometry(R * .5, 24, 12, 0, 6.29, 0, 1.58).scale(1, 1.28, 1).translate(0, 23.7, 0), ry)); put(gold, at(new THREE.CylinderGeometry(.25, .7, 3.4, 8).translate(0, 23.7 + R * .64 + 1.5, 0), ry));
    } else if (m.k === 'light') { put(stone, at(new THREE.CylinderGeometry(1.5, 2.1, 15, 12).translate(0, 7.5, 0)), 0xf1eee6); put(stone, at(new THREE.CylinderGeometry(1.9, 1.9, .4, 12).translate(0, 15.2, 0)), 0x2e3336); put(stone, at(new THREE.CylinderGeometry(1.1, 1.1, 2.4, 10).translate(0, 16.6, 0)), 0x9fc4cf); put(stone, at(new THREE.ConeGeometry(1.4, 1.3, 10).translate(0, 18.4, 0)), 0xb3261c);
    } else if (m.k === 'crane') { const a = m.ry, b = (w, h, d, x, yy, z, c) => put(stone, at(box(w, h, d, x, yy, z), a), c); for (const sx of [-9, 9]) for (const sz of [-8, 8]) b(1.1, 44, 1.1, sx, 22, sz, 0x2f6fb0); b(20, 2.2, 2.2, 0, 44, -8, 0x2f6fb0); b(20, 2.2, 2.2, 0, 44, 8, 0x2f6fb0); b(3, 2.6, 78, 0, 47, 14, 0xe9e7df); b(1.2, 22, 1.2, 0, 57, -6, 0x2f6fb0); b(.5, .5, 40, 0, 62, 13, 0x2f6fb0); b(6, 4, 7, 0, 44, -12, 0xd9d7cf);
    } else if (m.k === 'flag') { const g = [paint(flat(new THREE.CylinderGeometry(.8, 1.6, m.h, 8).translate(m.x, m.h / 2 + 3, m.z)), 0xe9e9e6)]; [0x16181a, 0x1f8f4a, 0xf4f3ee].forEach((c, i) => g.push(paint(flat(box(58, 9.6, .4, m.x + 30, m.h - 8 - i * 9.6, m.z)), c))); g.push(paint(flat(box(18, 28.8, .6, m.x + 10, m.h - 17.6, m.z)), 0xc8281e)); const o = new THREE.Mesh(mergeGeometries(g), std({ vertexColors: true, roughness: .8 })); far.add(o); } }
  if (stone.length) { const o = new THREE.Mesh(mergeGeometries(stone), std({ vertexColors: true, roughness: .82 })); o.castShadow = o.receiveShadow = true; near.add(o); }
  if (gold.length) { const o = new THREE.Mesh(mergeGeometries(gold.map((g) => flat(g))), std({ color: 0xd9a52c, metalness: .92, roughness: .24, envMapIntensity: 1.4 })); o.castShadow = true; near.add(o); }
}

export function city(track, q) {
  const D = track.data, G = track.grid, y0 = (x, z) => G.sample(x, z)[0], near = new THREE.Group(), far = new THREE.Group(), sea = -.25;
  prepare(D, track);
  const nr = nearTrack(track), occ = occupancy(D.buildings), H = houses(D, q, D.look.city, track), close = [], rest = [], reach = q.hi ? 85 : 45;
  for (const t of D.trees || []) (nr(t[0], t[1])[0] < reach ? close : rest).push(t);
  near.add(H, trees(rest, y0, q), trees3d(close, y0, q), furniture(D, y0, q, { sea }), street(D, y0, q, track, nr, occ, H.userData.tiers));
  sights(D, y0, near, far); const X = landmarks(D, track); near.add(X.near, people(track, y0, q, occ)); far.add(X.far);
  if (D.look.sea) { near.add(water(3400, sea)); far.add(water(21000, sea)); }
  return { near, far };
}
