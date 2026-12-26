import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { rng } from '../core/math.js';
import { canvasTex } from './textures.js';
import { std, box, paint, flat } from './props.js';
import { nearTrack } from './facade.js';

/** The landmarks of the three towns, each standing where it really stands: metres east and south of the town's origin (x, z), or latitude and longitude (ll).
 *  w, d, a are the real footprint from the map (a in degrees, as the map tool gives it); clear removes the plain houses the model replaces; style repaints a house that is already there. */
const SITES = {
  telaviv: [
    { k: 'opera', x: -728, z: -159, w: 58, d: 68, a: -73, clear: 46, to: [-900, -159] },
    { k: 'synagogue', x: -123, z: 894, w: 34, d: 40, a: -21, clear: 30 },
    { k: 'habima', x: 521, z: -32, w: 66, d: 40, a: -76, to: [550, 31] },
    { k: 'rising', x: 550, z: 31, w: 6, d: 6 },
    { k: 'firewater', x: 65, z: -607, clear: 10 },
    { k: 'memorial', x: 677, z: -854, w: 14, d: 14 },
    { k: 'marganit', x: 1335, z: -272, clear: 8 },
    { k: 'mosque', x: -951, z: 678, w: 27, d: 31, a: -65 },
    { k: 'jaffa', ll: [32.0546, 34.7522], ll2: [32.0553, 34.7563] },
    { k: 'reading', ll: [32.1025, 34.7745], far: 1, y: 3 },
    { k: 'hut', x: -558, z: -1176, n: 0 }, { k: 'hut', x: -631, z: -886, n: 1 }, { k: 'hut', x: -743, z: -584, n: 2 }, { k: 'hut', x: -841, z: -248, n: 3 }, { k: 'hut', x: -925, z: 35, n: 0 },
    { style: 1, x: 1708, z: -235, c: [.58, .2, .8] }, { style: 1, x: 1720, z: -154, c: [.58, .2, .8] }, { style: 1, x: 1777, z: -229, c: [.58, .2, .8] }, // the round, the triangular and the square tower
    { style: 1, x: -358, z: 913, c: [.1, .14, .8] }, { style: 1, x: -10, z: 1022, c: [.1, .02, .93] }, { style: 1, x: 668, z: -1030, c: [.1, .07, .7] }, { style: 1, x: 609, z: -101, c: [.1, .03, .9], k: 4, h: 21 },
  ],
  haifa: [
    { k: 'terraces', x: -220, z: 210, ax: [-.248, .969] },
    { k: 'stella', x: -1804, z: -1191, w: 62, d: 50, a: -65 },
    { k: 'cable', p: [-1806, -1642], e: [-1818, -1282] },
    { k: 'dagon', x: 487, z: -728, w: 58, d: 183, a: -61, clear: 20 },
    { k: 'sail', x: 1242, z: 26, w: 40, d: 32, a: -10, clear: 15 },
    { k: 'ship', x: 1500, z: -2500, ry: .5, v: 0 }, { k: 'ship', x: 2500, z: -3000, ry: -.3, v: 0 }, { k: 'ship', x: 150, z: -2380, ry: 1.25, v: 1 },
    { k: 'cooling', ll: [32.7975, 35.056], far: 1, y: 5 }, { k: 'cooling', ll: [32.7966, 35.0577], far: 1, y: 5 },
  ],
  eilat: [
    { k: 'dome', x: 981, z: -154, w: 116, d: 116, clear: 40 },
    { k: 'castle', x: 1059, z: 237, w: 64, d: 83, a: -69, clear: 20 },
    { k: 'pyramid', x: -307, z: 59, w: 46, d: 46, a: -18, clear: 15 },
    { k: 'inkflag', x: -215, z: 379, w: 8, d: 8 },
    { k: 'bridge', p: [427.5, 283.9], e: [500, 285.8] }, { k: 'bridge', p: [811.4, -27.8], e: [711.6, -63.9] },
    { k: 'port', x: -1462, z: 2100 }, { k: 'port', x: -1462, z: 2340 },
  ],
};
const RAD = Math.PI / 180, PI = Math.PI;
const cyl = (rt, rb, h, n = 16, y = 0, x = 0, z = 0) => new THREE.CylinderGeometry(rt, rb, h, n).translate(x, y + h / 2, z);
const bx = (w, h, d, x = 0, y = 0, z = 0, ry = 0) => box(w, h, d, x, y + h / 2, z, ry);
const dome = (r, y, sy = 1, x = 0, z = 0, n = 24) => new THREE.SphereGeometry(r, n, 10, 0, 2 * PI, 0, PI / 2).scale(1, sy, 1).translate(x, y, z);
const cone = (r, h, n, y, x = 0, z = 0, ry = 0) => new THREE.ConeGeometry(r, h, n).rotateY(ry).translate(x, y + h / 2, z);
/** a box whose walls repeat the window sheet: one bay and one floor per tile */
const wbx = (w, h, d, x = 0, y = 0, z = 0, bay = 3.2, fl = 3.3) => { const g = new THREE.BoxGeometry(w, h, d), u = g.attributes.uv; for (let i = 0; i < 24; i++) { const f = i >> 2; if (f === 2 || f === 3) u.setXY(i, .02, .02); else u.setXY(i, u.getX(i) * Math.max(1, Math.round((f < 2 ? d : w) / bay)), u.getY(i) * Math.max(1, Math.round(h / fl))); } return g.translate(x, y + h / 2, z); };
const winTex = () => { const t = canvasTex(64, 64, (g) => { g.fillStyle = '#fff'; g.fillRect(0, 0, 64, 64); const G = g.createLinearGradient(0, 8, 0, 48); G.addColorStop(0, '#5d7f96'); G.addColorStop(1, '#2c4254'); g.fillStyle = G; g.fillRect(7, 8, 50, 38); g.fillStyle = 'rgba(255,255,255,.5)'; g.fillRect(31, 8, 2, 38); }); t.wrapS = t.wrapT = THREE.RepeatWrapping; return t; };

/** once per town: find the ground under every landmark, take away the plain houses it replaces, repaint the ones that only need their colours, plant the cypresses of the gardens */
export function prepare(D, track) {
  if (D.sites) return; const town = D.look.city, G = track.grid, T = track, nr = nearTrack(track), kx = Math.cos(D.lat * RAD) * 111320, kz = 110574;
  const gy = (x, z) => G.sample(x, z)[0], room = (x, z) => { const [d, i] = nr(x, z); return d - T.hw[i]; };
  const cen = D.buildings.map((b) => { let x = 0, z = 0; for (const p of b.pts) { x += p[0] / b.pts.length; z += p[1] / b.pts.length; } return [x, z]; }), gone = new Set(), first = [];
  D.sites = []; D.marks = D.marks || [];
  for (const s0 of SITES[town] || []) {
    const s = { ...s0 }; if (s.ll) { s.x = (s.ll[1] - D.lon) * kx; s.z = -(s.ll[0] - D.lat) * kz; }
    if (s.style) { let m = -1, md = 26; cen.forEach((c, i) => { const d = Math.hypot(c[0] - s.x, c[1] - s.z); if (d < md) { md = d; m = i; } }); if (m >= 0) { const b = D.buildings[m]; b.c = s.c; if (s.k !== undefined) b.k = s.k; if (s.h) b.h = s.h; first.push(m); } continue; }
    let y = 1e9; if (s.clear) cen.forEach((c, i) => { if (Math.hypot(c[0] - s.x, c[1] - s.z) < s.clear) { gone.add(i); y = Math.min(y, D.buildings[i].y); } });
    s.y = s.y !== undefined ? s.y : y < 1e9 ? y : s.x !== undefined ? gy(s.x, s.z) : 0; s.s = 1;
    if (s.w) { // which way it looks, and whether it stands clear of the cars
      const to = s.to || (() => { const i = nr(s.x, s.z)[1]; return [T.x[i], T.z[i]]; })(); let best = -2; s.ry = 0;
      for (let k = 0; k < 4; k++) { const ry = -(s.a || 0) * RAD + k * PI / 2, L = Math.hypot(to[0] - s.x, to[1] - s.z) || 1, dt = (Math.sin(ry) * (to[0] - s.x) + Math.cos(ry) * (to[1] - s.z)) / L; if (dt > best) { best = dt; s.ry = ry; s.W = k % 2 ? s.d : s.w; s.D = k % 2 ? s.w : s.d; } }
      const c = Math.cos(s.ry), n = Math.sin(s.ry), free = (f) => { let m = 1e9; for (const [u, v] of [[-1, -1], [1, -1], [1, 1], [-1, 1], [0, 1], [0, -1], [1, 0], [-1, 0]]) { const lx = u * s.W / 2 * f, lz = v * s.D / 2 * f; m = Math.min(m, room(s.x + lx * c + lz * n, s.z - lx * n + lz * c)); } return m; };
      for (let i = 0; i < 9 && free(s.s) < 5; i++) s.s *= .88; if (free(s.s) < 3) continue;
    }
    if (s.k === 'port') { let dx = 0; while (dx < 700 && gy(s.x + dx, s.z) > .5) dx += 10; if (dx >= 700) continue; D.marks.push({ k: 'crane', x: s.x + dx - 24, z: s.z, ry: PI / 2 }); if (s0 === SITES.eilat.find((q) => q.k === 'port')) D.sites.push({ k: 'ship', x: s.x + dx + 90, z: s.z + 110, ry: .12, v: 0, y: 0, s: .8 }); continue; }
    if (s.k === 'terraces') for (let t = -300; t <= 430; t += 13) for (const sg of [-1, 1]) { const x = s.x + s.ax[0] * t + s.ax[1] * sg * 6.5, z = s.z + s.ax[1] * t - s.ax[0] * sg * 6.5; if (Math.abs(t) > 30 && room(x, z) > 9) D.trees.push([x, z, 2, 8.5]); }
    D.sites.push(s);
  }
  if (gone.size || first.length) { const F = new Set(first); D.buildings = [...first.filter((i) => !gone.has(i)).map((i) => D.buildings[i]), ...D.buildings.filter((b, i) => !gone.has(i) && !F.has(i))]; }
}

const MODEL = {
  /** Opera Tower on the sea front: a mall for a base, a pink tower, a stepped crown */
  opera(o, s, w, g) { const c = 0xe0bfa6; w(wbx(o.W, 11, o.D, 0, 0, 0, 4.5, 3.7), 0xdcbca4); s(bx(o.W + 1, .8, o.D + 1, 0, 11), 0xc9a78e); g(bx(14, 8, .6, 0, 0, o.D / 2 + .1), 0x24323d); w(wbx(30, 51, 30, 0, 11.8), c); s(bx(32, 1, 32, 0, 62.8), 0xcfae96); let y = 63.8; for (const [a, h] of [[25, 7], [19, 6], [13, 6], [7, 5]]) { w(wbx(a, h, a, 0, y, 0, 3.2, h), c); s(bx(a + 1, .5, a + 1, 0, y + h), 0xcfae96); y += h + .5; } s(cyl(.25, .25, 9, 6, y), 0xd8d8d8); },
  /** the Great Synagogue on Allenby: a block inside a ring of slender concrete arches, a low dome */
  synagogue(o, s, w, g) { const W = 26, Dp = 32, H = 15, c = 0xd9d3c5; s(bx(W, H, Dp), c); for (let i = 0; i <= 8; i++) for (const q of [-1, 1]) s(bx(.7, H, .7, q * (W / 2 + 2.4), 0, -Dp / 2 - 2.4 + i * (Dp + 4.8) / 8), 0xc8c1b1); for (let i = 1; i < 6; i++) for (const q of [-1, 1]) s(bx(.7, H, .7, -W / 2 - 2.4 + i * (W + 4.8) / 6, 0, q * (Dp / 2 + 2.4)), 0xc8c1b1); s(bx(W + 6, 1.1, Dp + 6, 0, H), 0xcfc8b8); s(cyl(8.6, 8.6, 3.6, 20, H + 1.1), c); s(dome(8.4, H + 4.7, .8), 0xaab6ba); g(bx(9, 9.5, .4, 0, 2, Dp / 2 + .15), 0x2a3944); s(bx(11, 1.6, 2.6, 0, 0, Dp / 2 + 1.4), 0xcfc8b8); },
  /** Habima, the national theatre: a white block with a tall rounded glass front on the square */
  habima(o, s, w, g) { const W = o.W, Dp = o.D, H = 21, R = W * .44 / Math.sin(.95), cz = Dp / 2 - R * Math.cos(.95); s(bx(W, H, Dp), 0xf2f0ea); s(bx(W * .5, 7, Dp * .6, 0, H, -Dp * .12), 0xe9e7e0); g(new THREE.CylinderGeometry(R, R, H - 4.5, 30, 1, true, -.95, 1.9).translate(0, H / 2 + .2, cz), 0x86aabd); for (const y of [1.2, H - 2]) s(cyl(R + .9, R + .9, 1.3, 36, y, 0, cz), 0xf7f5ef); for (let i = 0; i <= 10; i++) { const a = -.95 + i * .19; s(bx(.35, H - 4.5, .5, Math.sin(a) * (R + .15), 2.5, cz + Math.cos(a) * (R + .15), a), 0xf7f5ef); } },
  /** Kadishman's three rusty discs, one balanced on another */
  rising(o, s) { const d = (y, a, b, x) => s(new THREE.CylinderGeometry(2.6, 2.6, .3, 30).rotateX(PI / 2).rotateZ(b).rotateY(a).translate(x, y, 0), 0x7c4526); d(2.6, .2, 0, 0); d(7.5, -.55, .1, .5); d(12.3, .9, -.08, -.3); s(cyl(3.4, 3.4, .2, 20), 0xbdb7aa); },
  /** Agam's Fire and Water fountain: painted wheels turning one over another */
  firewater(o, s, w, g) { const P = [0xe23b2e, 0xf2a71b, 0xf4e11c, 0x3aa64a, 0x2a7bc4, 0x6a3fa0]; s(cyl(8.6, 8.6, .7, 32), 0xc4c6c8); g(cyl(8, 8, .1, 32, .66), 0x3f8098); [[5.2, 1.2], [4.3, 2.3], [3.4, 3.4], [2.5, 4.5], [1.6, 5.6]].forEach(([r, y], k) => { for (let i = 0; i < 24; i++) { const a = i / 24 * 2 * PI + k * .13; s(box(r * .262, .95, 1.1, Math.sin(a) * r, y + .47, Math.cos(a) * r, a), P[(i + k * 2) % 6]); } s(cyl(r - .5, r - .5, .2, 24, y - .12), 0xe8e8e8); }); s(cyl(.7, .7, 6.4, 10, .7), 0xdadada); },
  /** the memorial on Rabin Square: a rusty pyramid standing on its tip */
  memorial(o, s, w, g) { s(cyl(8, 8, .35, 3), 0xdcae1e); s(new THREE.ConeGeometry(6.2, 7.5, 3).rotateX(PI).translate(0, 4.2, 0), 0x8a4b2c); g(new THREE.ConeGeometry(4.2, 5, 3).translate(0, 10.6, 0), 0x55707c); },
  /** Marganit, the mast of the Kirya */
  marganit(o, s, w) { const c = 0xc3bdaf; s(bx(10, 98, 10), c); for (const [x, z] of [[-5, -5], [5, -5], [5, 5], [-5, 5]]) s(bx(1.6, 98, 1.6, x, 0, z), 0xb4ae9f); w(wbx(17, 13, 17, 0, 98, 0, 2.4, 3.2), 0xb9b3a4); s(bx(18, 1, 18, 0, 111), 0xaaa494); s(cyl(5.5, 5.5, .6, 16, 114), 0x8d8f92); s(cyl(4, 4, .6, 16, 119), 0x8d8f92); for (let i = 0; i < 7; i++) s(bx(1.7, 4, 1.7, 0, 112 + i * 4), i % 2 ? 0xf2f2f2 : 0xc8281e); },
  /** Hassan Bek mosque on the way to Jaffa */
  mosque(o, s) { const c = 0xddd3ba; s(bx(19, 8, 19), c); s(bx(26, 3.2, 30, 0, 0, 0), 0xd3c9af); s(cyl(6.3, 6.3, 2.4, 16, 8), c); s(dome(6, 10.4, .95), 0xcfc7b0); s(cyl(1.5, 1.9, 23, 8, 0, 10, -12), c); s(cyl(2.6, 2.6, .6, 12, 23, 10, -12), 0xcabfa4); s(cyl(1.15, 1.15, 6, 8, 23.6, 10, -12), c); s(cone(1.5, 5, 8, 29.6, 10, -12), 0x6d7f74); },
  /** the lifeguard hut of the Tel Aviv beaches */
  hut(o, s) { const c = [0x2a7bc4, 0xe0b21c, 0xd9432f, 0x2f9a8a][o.n]; for (const [x, z] of [[-1.5, -1.5], [1.5, -1.5], [1.5, 1.5], [-1.5, 1.5]]) s(bx(.26, 3.3, .26, x, 0, z), 0xe8e4da); s(bx(4.6, .25, 4.6, 0, 3.3), 0xe8e4da); s(bx(3.2, 2.4, 3.2, 0, 3.55), 0xf5f2ea); s(bx(3.26, .55, 3.26, 0, 4.5), c); s(bx(4.2, .28, 4.2, 0, 5.95), c); for (let i = 0; i < 6; i++) s(bx(1.2, .12, .45, 0, 3.1 - i * .55, 2.5 + i * .5), 0xd8d2c4); s(cyl(.05, .05, 3.2, 6, 6.2, 1.2, -1.2), 0xdddddd); s(bx(1.1, .7, .04, 1.78, 8.6, -1.2), 0xd9432f); },
  /** Stella Maris: the Carmelite monastery on the cape, its church under a dome */
  stella(o, s, w) { const c = 0xddd2b8; w(wbx(o.W, 11, o.D, 0, 0, 0, 3.6, 3.7), c); s(bx(o.W + 1, .7, o.D + 1, 0, 11), 0xbfae8e); s(bx(17, 17, 26, 0, 0, o.D / 2 - 11), 0xe4dac2); s(bx(18.4, 1, 27.4, 0, 17, o.D / 2 - 11), 0xcbbd9f); s(cyl(6.4, 6.4, 4.5, 16, 17, 0, o.D / 2 - 14), 0xe4dac2); s(dome(6.2, 21.5, 1, 0, o.D / 2 - 14), 0x8f9ca2); s(cyl(.9, .9, 2.4, 8, 27.6, 0, o.D / 2 - 14), 0xe4dac2); s(bx(.18, 2.2, .18, 0, 30, o.D / 2 - 14), 0x3a3a3a); s(bx(1.1, .18, .18, 0, 31.3, o.D / 2 - 14), 0x3a3a3a); },
  /** Dagon: the grain silo by the port, built like a fortress */
  dagon(o, s) { const lz = o.D > o.W, L = (lz ? o.D : o.W) * .84, B = 32, H = 44, c = 0xd4c8aa, q = (g, col) => s(lz ? g : g.rotateY(PI / 2), col); q(bx(B, H, L), c); for (let i = 0; i < 22; i++) for (const e of [-1, 1]) q(cyl(3.5, 3.5, H - 5, 10, 0, e * B / 2, -L / 2 + 4 + i * (L - 8) / 21), 0xcbbe9e); for (let i = 0; i < 40; i++) for (const e of [-1, 1]) q(bx(1.3, 1.8, 2, e * (B / 2 + .1), H, -L / 2 + 1.5 + i * (L - 3) / 39), c); q(bx(B + 1.4, 1.2, L + 1.4, 0, H - 4.4), 0xc2b594); q(bx(14, 63, 14, 0, 0, -L / 2 + 14), 0xd0c4a6); q(bx(15.4, 1.6, 15.4, 0, 63, -L / 2 + 14), 0xc2b594); for (let i = 0; i < 5; i++) for (const e of [-1, 1]) q(bx(.5, 2.2, 1.4, e * 7.05, 47 + i * 3.1, -L / 2 + 14), 0x3d4347); },
  /** the Sail Tower of the government quarter */
  sail(o, s, w, g) { const sh = new THREE.Shape(); sh.moveTo(-16, 0); sh.lineTo(16, 0); sh.lineTo(16, 82); sh.quadraticCurveTo(12, 114, -16, 137); sh.closePath(); s(bx(44, 8, 30), 0xdcd8ce); g(new THREE.ExtrudeGeometry(sh, { depth: 13, bevelEnabled: false, curveSegments: 14 }).translate(0, 8, -6.5), 0x7fa5b7); s(bx(3, 145, 14.6, -16.6, 0, 0), 0xf1f0eb); for (let y = 12; y < 90; y += 4.1) s(bx(32.4, .32, 13.5, .2, y, 0), 0xe6ecee); s(cyl(.2, .2, 12, 6, 145, -16.6), 0xd0d0d0); },
  /** a ship at anchor in the bay: 0 a container ship, 1 a white liner */
  ship(o, s, w) { if (o.v) { s(bx(29, 11, 206, 0, -1), 0xf4f4f1); s(bx(20.6, 11, 20.6, 0, -1, 103, PI / 4), 0xf4f4f1); s(bx(29.2, 1.2, 206.2, 0, -.6), 0x1f3f7a); for (let i = 0; i < 5; i++) { const L = 176 - i * 15; w(wbx(27 - i, 3.3, L, 0, 10 + i * 3.3, -8, 2.6, 3.3), 0xf8f8f6); } s(bx(9, 9, 15, 0, 26.5, -44), 0x1f3f7a); s(bx(9.2, 1.6, 15.2, 0, 34, -44), 0xd9432f); for (const e of [-1, 1]) for (let i = 0; i < 6; i++) s(bx(2.6, 2.4, 9, e * 13.4, 12.5, -70 + i * 22), 0xe8862a); return; }
    const R = rng(o.x | 0), P = [0xb5452c, 0x2c6fa6, 0x3f8a4b, 0xd9a11e, 0x8a8f96, 0x7a2f3a]; s(bx(27, 4, 160, 0, -1), 0x7a1f1a); s(bx(27, 6, 160, 0, 3), 0x1f262e); s(bx(19.1, 10, 19.1, 0, -1, 80, PI / 4), 0x1f262e); for (let z = -42; z < 66; z += 13.2) for (const x of [-8.4, 0, 8.4]) s(bx(8, 5.2 + Math.floor(R() * 4) * 2.6, 12.4, x, 9, z), P[Math.floor(R() * 6)]); s(bx(25, 17, 12, 0, 9, -62), 0xf0efe9); s(bx(27, 1.2, 14, 0, 26, -62), 0xdcdad2); s(bx(5, 8, 6, 0, 27, -66), 0x1f3f7a); s(cyl(.3, .3, 14, 6, 9, 0, 72), 0xd8d8d8); },
  /** the cooling towers of the refinery across the bay */
  cooling(o, s) { const P = []; for (let i = 0; i <= 12; i++) { const t = i / 12; P.push(new THREE.Vector2(17 + 14 * ((t - .72) / .72) ** 2, t * 78)); } const g = new THREE.LatheGeometry(P, 28); s(g, 0xcdc8be); s(bx(120, 14, 40, -90, 0, 30), 0xb9b6ae); s(cyl(2, 3, 90, 10, 0, -150, 10), 0xc9c5bc); },
  /** Reading power station at the mouth of the Yarkon: one tall chimney */
  reading(o, s) { s(cyl(4, 6, 150, 16), 0xc9c5bc); s(cyl(4.15, 4.3, 7, 16, 136), 0xc23b2e); s(cyl(4.05, 4.15, 7, 16, 143), 0xf2f2f2); s(bx(96, 36, 42, 46, 0, 0), 0xbab7af); s(bx(40, 12, 44, 60, 36, 0), 0xaeaba3); },
  /** Ice Mall: the white dome over the skating rink */
  dome(o, s, w, g) { const R = o.W / 2; s(cyl(R, R + 1.5, 9, 44), 0xeadcc3); for (let i = 0; i < 22; i++) { const a = i / 22 * 2 * PI; g(box(7, 5, .4, Math.sin(a) * (R + .9), 4, Math.cos(a) * (R + .9), a), 0x2f4b5c); } s(new THREE.SphereGeometry(R - 1, 44, 12, 0, 2 * PI, 0, PI / 2).scale(1, .5, 1).translate(0, 9, 0), 0xf6f6f2); s(cyl(R - .4, R - .4, .9, 44, 8.6), 0xd9cbb1); s(cyl(4, 4, 1.6, 16, 9 + (R - 1) * .5 - .5), 0xdfe4e6); s(cyl(.25, .25, 9, 6, 9 + (R - 1) * .5), 0xd0d0d0); },
  /** Kings City: the fairy-tale castle by the lagoon */
  castle(o, s, w, g) { const W = o.W - 12, Dp = o.D - 12, c0 = 0xdcc092, c1 = 0xcdae7c, H = 13; s(bx(W, H, Dp), c0); for (const e of [-1, 1]) { for (let t = 2; t < W - 1; t += 4) s(bx(2, 1.7, 1.2, -W / 2 + t, H, e * (Dp / 2 - .6)), c0); for (let t = 2; t < Dp - 1; t += 4) s(bx(1.2, 1.7, 2, e * (W / 2 - .6), H, -Dp / 2 + t), c0); }
    for (const x of [-1, 1]) for (const z of [-1, 1]) { s(cyl(6, 6.5, 23, 14, 0, x * W / 2, z * Dp / 2), c1); s(cyl(7, 6, 1.6, 14, 23, x * W / 2, z * Dp / 2), c0); s(cone(6.6, 10, 14, 24.6, x * W / 2, z * Dp / 2), 0x2f8f9a); }
    s(bx(24, 25, 24), c1); for (let t = 1; t < 24; t += 4) for (const e of [-1, 1]) { s(bx(2, 1.6, 1.1, -12 + t + 1, 25, e * 11.4), c1); s(bx(1.1, 1.6, 2, e * 11.4, 25, -12 + t + 1), c1); } for (const x of [-1, 1]) for (const z of [-1, 1]) { s(cyl(2.8, 2.8, 31, 10, 0, x * 12, z * 12), c0); s(cone(3.4, 7, 10, 31, x * 12, z * 12), 0xd8a93a); } s(cone(7, 12, 4, 25, 0, 0, PI / 4), 0x2f8f9a);
    g(bx(8, 9, .6, 0, 0, Dp / 2 + .2), 0x33261d); for (const e of [-1, 1]) { s(cyl(2.6, 2.8, 16, 10, 0, e * 6.5, Dp / 2 + 1), c1); s(cone(3.1, 5, 10, 16, e * 6.5, Dp / 2 + 1), 0x2f8f9a); } },
  /** the glass pyramid of the IMAX */
  pyramid(o, s, w, g) { s(bx(o.W + 4, 1.4, o.D + 4), 0xcfc8b8); g(new THREE.ConeGeometry(o.W * .7, 27, 4).rotateY(PI / 4).translate(0, 14.8, 0), 0x2f66a8); for (let i = 1; i < 6; i++) { const a = o.W * (1 - i / 6.2) + .3; s(bx(a, .22, a, 0, 1.4 + i * 4.35), 0xdfe6ea); } },
  /** Umm Rashrash: the men raising the ink flag, and the flag of the town over them */
  inkflag(o, s) { s(cyl(3.3, 3.7, 1, 16), 0xcfc7b4); for (let i = 0; i < 3; i++) s(new THREE.CapsuleGeometry(.27, 1.15, 3, 8).translate(-.9 + i * .75, 1.9, i % 2 * .5), 0x6a573a); s(new THREE.CylinderGeometry(.07, .07, 8, 6).rotateZ(-.25).translate(1.4, 4.6, 0), 0x6a573a); s(bx(2.4, 1.6, .06, 3.5, 7.2, 0), 0xf2f2ee); for (const y of [7.4, 8.45]) s(bx(2.4, .2, .08, 3.5, y, 0), 0x24408e); const X = 7, H = 26; s(cyl(.22, .34, H, 8, 0, X, 0), 0xe6e6e6); s(bx(8, 5.4, .08, X + 4.2, H - 5.6, 0), 0xf6f6f4); for (const y of [H - 5, H - 1.3]) s(bx(8, .7, .1, X + 4.2, y, 0), 0x24408e); for (const a of [0, PI]) s(new THREE.CylinderGeometry(1.25, 1.25, .1, 3).rotateX(PI / 2).rotateZ(a).translate(X + 4.2, H - 2.9, 0), 0x24408e); s(new THREE.CylinderGeometry(.85, .85, .12, 6).rotateX(PI / 2).translate(X + 4.2, H - 2.9, 0), 0xf6f6f4); },
};

/** everything in SITES that has a shape of its own; the far ones go behind the hills */
export function landmarks(D, track) {
  const G = track.grid, gy = (x, z) => G.sample(x, z)[0], nr = nearTrack(track), room = (x, z) => { const [d, i] = nr(x, z); return d - track.hw[i]; };
  const L = { near: { s: [], w: [], g: [] }, far: { s: [], w: [], g: [] } }, near = new THREE.Group(), far = new THREE.Group(), Q = new THREE.Quaternion(), Z = new THREE.Vector3(0, 0, 1), V = new THREE.Vector3();
  const beam = (to, a, b, t, c) => { const d = V.set(b[0] - a[0], b[1] - a[1], b[2] - a[2]), l = d.length(); Q.setFromUnitVectors(Z, d.normalize()); to.push(paint(flat(new THREE.BoxGeometry(t, t, l).applyQuaternion(Q).translate((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2)), c)); };
  for (const o of D.sites || []) {
    const B = o.far ? L.far : L.near, at = (g) => { if (o.s !== 1) g.scale(o.s, o.s, o.s); g.rotateY(o.ry || 0); g.translate(o.x, o.y, o.z); return g; }, put = (k) => (g, c) => B[k].push(paint(flat(at(g)), c)), s = put('s'), w = put('w'), g = put('g');
    if (MODEL[o.k]) { if (o.k === 'ship') { if (gy(o.x, o.z) > .6) continue; o.y = -.25; } if (o.k === 'hut') { let x = o.x; while (x > o.x - 260 && gy(x, o.z) > .9) x -= 6; o.x = x + 16; o.y = gy(o.x, o.z); o.ry = -PI / 2; } MODEL[o.k](o, s, w, g); continue; }
    const S = B.s, raw = (g, c) => S.push(paint(flat(g), c));
    if (o.k === 'jaffa') { // the old town on its hill, St Peter's over it, the clock tower below
      const R = rng(9), kx = Math.cos(D.lat * RAD) * 111320, C = [0xd9c7a0, 0xcdb88e, 0xe2d3b0, 0xc9b287]; for (let i = 0; i < 64; i++) { const a = R() * 2 * PI, r = Math.sqrt(R()), x = o.x + Math.cos(a) * r * 190 + 40, z = o.z + Math.sin(a) * r * 130, y = gy(x, z); if (y < 2.5) continue; raw(bx(8 + R() * 12, 6 + R() * 8 * (1.3 - r), 8 + R() * 12, x, y - 1.5, z, R() * 3), C[i % 4]); }
      const y = gy(o.x, o.z); raw(bx(14, 17, 34, o.x, y, o.z, .3), 0xd9a878); raw(new THREE.CylinderGeometry(10, 10, 34, 3).rotateX(-PI / 2).scale(1, .45, 1).rotateY(.3).translate(o.x, y + 19.2, o.z), 0xa8482f); const tx = o.x - Math.sin(.3) * 21, tz = o.z - Math.cos(.3) * 21; raw(bx(6.5, 41, 6.5, tx, y, tz, .3), 0xdcae80); raw(bx(7.4, 1, 7.4, tx, y + 30, tz, .3), 0xc99a6c); raw(cone(5, 8, 4, y + 41, tx, tz, .3 + PI / 4), 0xa8482f);
      const cx = (o.ll2[1] - D.lon) * kx, cz = -(o.ll2[0] - D.lat) * 110574, cy = gy(cx, cz); raw(bx(4.6, 25, 4.6, cx, cy, cz), 0xd8cdb0); raw(bx(5.6, .8, 5.6, cx, cy + 18, cz), 0xc7bb9c); raw(cone(3.6, 5, 4, cy + 25, cx, cz, PI / 4), 0x7d8a86);
    } else if (o.k === 'terraces') { // the Bahá'í gardens: one stair straight up the Carmel, a terrace every forty metres
      const [ax, az] = o.ax, ry = Math.atan2(ax, az), P = (t, e = 0) => [o.x + ax * t + az * e, o.z + az * t - ax * e];
      for (let t = -306; t <= 436; t += 3) { if (Math.abs(t) < 24) continue; const [x, z] = P(t); if (room(x, z) < 7) continue; const y = gy(x, z); raw(box(6.4, .7, 3.5, x, y - .1, z, ry), 0xe9e1cc); for (const e of [-3.5, 3.5]) { const [bxx, bz] = P(t, e); raw(box(.45, 1.5, 3.5, bxx, gy(bxx, bz) + .45, bz, ry), 0xf1ebd9); } }
      for (let k = 0; k < 18; k++) { const t = k < 9 ? -42 - k * 30 : 52 + (k - 9) * 44, [x, z] = P(t); if (room(x, z) < 26) continue; const y = gy(x, z) + .5, R = 16, th = Math.atan2(-ax, -az) - PI / 2;
        raw(new THREE.CylinderGeometry(R, R, 9, 28, 1, true, th, PI).translate(x, y - 3.5, z), 0xe6dcc4); raw(new THREE.CylinderGeometry(R - .5, R - .5, 8, 28, 1, false, th, PI).translate(x, y - 3.65, z), 0x5e9644); raw(new THREE.CylinderGeometry(R - 5, R - 5, .56, 28, 1, false, th, PI).translate(x, y + .1, z), 0xb9573a); raw(new THREE.CylinderGeometry(R - 8, R - 8, .62, 28, 1, false, th, PI).translate(x, y + .1, z), 0x5e9644);
        for (const e of [-1, 1]) { const [lx, lz] = P(t - 2, e * (R - 2)); raw(cyl(.12, .16, 3.4, 6, y, lx, lz), 0x2e3336); raw(new THREE.SphereGeometry(.42, 10, 8).translate(lx, y + 3.7, lz), 0xf3ecd2); } }
    } else if (o.k === 'cable') { // the cable car from Bat Galim up to Stella Maris, three round cabins to a train
      const a = [o.p[0], gy(o.p[0], o.p[1]) + 11, o.p[1]], b = [o.e[0], gy(o.e[0], o.e[1]) + 17, o.e[1]], dx = b[0] - a[0], dz = b[2] - a[2], l = Math.hypot(dx, dz), px = dz / l, pz = -dx / l, at2 = (t, e, dy = 0) => [a[0] + dx * t + px * e, a[1] + (b[1] - a[1]) * t + dy, a[2] + dz * t + pz * e];
      for (const e of [-2.6, 2.6]) beam(S, at2(0, e), at2(1, e), .22, 0x3a3f44); raw(bx(9, 11, 12, a[0], a[1] - 11, a[2]), 0xe9e6de); raw(bx(11, .6, 14, a[0], a[1], a[2]), 0x2f6fb0); raw(bx(9, 5, 12, b[0], b[1] - 5, b[2]), 0xe9e6de); raw(bx(11, .6, 14, b[0], b[1], b[2]), 0x2f6fb0);
      const m = at2(.52, 0), my = gy(m[0], m[2]); raw(bx(2.2, m[1] - my + 1.5, 2.2, m[0], my, m[2]), 0x8d9296); raw(box(9, .8, 1.2, m[0], m[1] + 1, m[2], Math.atan2(px, pz) + PI / 2), 0x8d9296);
      for (const [t0, e] of [[.27, -2.6], [.71, 2.6]]) for (let i = 0; i < 3; i++) { const t = t0 + i * 4.6 / l, c = at2(t, e, -4.2), h = at2(t, e); beam(S, h, c, .14, 0x3a3f44); raw(new THREE.SphereGeometry(1.75, 14, 10).translate(c[0], c[1], c[2]), 0xf3f3f1); B.g.push(paint(flat(new THREE.SphereGeometry(1.79, 14, 6, 0, 2 * PI, PI * .36, PI * .22).translate(c[0], c[1], c[2])), 0x25405a)); }
    } else if (o.k === 'bridge') { // a footbridge over the lagoon: a low deck under two white arches
      const l = Math.hypot(o.e[0] - o.p[0], o.e[1] - o.p[1]), ux = (o.e[0] - o.p[0]) / l, uz = (o.e[1] - o.p[1]) / l, y0 = Math.max(1.2, Math.max(gy(...o.p), gy(...o.e))) + .4, P = (t, e, y) => [o.p[0] + ux * l * t - uz * e, y, o.p[1] + uz * l * t + ux * e]; let ok = true; for (let i = 0; i <= 8; i++) { const q = P(i / 8, 0, 0); if (room(q[0], q[2]) < 5) ok = false; } if (!ok) continue;
      const dk = (t) => y0 + 3.4 * (1 - (2 * t - 1) ** 2), ar = (t) => y0 + 11 * (1 - (2 * t - 1) ** 2);
      for (let i = 0; i < 12; i++) { const t0 = i / 12, t1 = (i + 1) / 12; for (const e of [-2.1, 0, 2.1]) beam(S, P(t0, e, dk(t0)), P(t1, e, dk(t1)), e ? .32 : 3.9, e ? 0xf4f4f0 : 0xb9a88a); for (const e of [-2.4, 2.4]) { beam(S, P(t0, e, ar(t0)), P(t1, e, ar(t1)), .5, 0xf6f6f2); if (i) beam(S, P(t0, e, dk(t0) + .1), P(t0, e, ar(t0)), .09, 0xdfe2e4); } }
    }
  }
  const W = winTex(), M = { s: () => std({ vertexColors: true, roughness: .85, side: THREE.DoubleSide }), w: () => std({ vertexColors: true, map: W, roughness: .5, metalness: .12 }), g: () => std({ vertexColors: true, roughness: .12, metalness: .75, envMapIntensity: 1.3, side: THREE.DoubleSide }) };
  for (const [grp, B] of [[near, L.near], [far, L.far]]) for (const k of ['s', 'w', 'g']) if (B[k].length) { const m = new THREE.Mesh(mergeGeometries(B[k]), M[k]()); if (grp === near) m.castShadow = m.receiveShadow = true; m.matrixAutoUpdate = false; grp.add(m); }
  return { near, far };
}

/** people along the streets: behind the walls, on the pavement, never inside a house */
export function people(track, y0, q, occ) {
  const T = track, F = T.fields, G = T.grid, R = rng(71), cap = q.hi ? 640 : 240, L = [];
  for (let i = 0; i < T.n; i += 3) for (const sg of [-1, 1]) { if (R() > .34) continue; const n = 1 + Math.floor(R() * 2.4), off = T.hw[i] + 3 + R() * 6; for (let k = 0; k < n; k++) { const o2 = off + (R() - .5) * 1.4, al = (R() - .5) * 2.4, x = T.x[i] - T.tz[i] * sg * o2 + T.tx[i] * al, z = T.z[i] + T.tx[i] * sg * o2 + T.tz[i] * al; if (!G.contains(x, z) || F.at(F.barrier, x, z) > -1.5 || occ(x, z)) continue; L.push([x, z, Math.atan2(T.x[i] - x, T.z[i] - z) + (R() - .5) * 1.6, .9 + R() * .2, R(), R()]); } }
  return figures(L.length > cap ? L.filter((p, i) => Math.floor(i * cap / L.length) !== Math.floor((i - 1) * cap / L.length)) : L, y0, q);
}
/** standing people: [x, z, heading, size, shirt 0..1, skin 0..1] */
export function figures(pick, y0, q) {
  const M4 = new THREE.Matrix4(), Qn = new THREE.Quaternion(), UP = new THREE.Vector3(0, 1, 0), V = new THREE.Vector3(), S = new THREE.Vector3(), C = new THREE.Color(), g = new THREE.Group(); if (!pick.length) return g;
  const top = mergeGeometries([new THREE.CapsuleGeometry(.17, .5, 2, 7).translate(0, 1.16, 0), new THREE.CapsuleGeometry(.055, .5, 2, 5).translate(-.24, 1.14, 0), new THREE.CapsuleGeometry(.055, .5, 2, 5).translate(.24, 1.14, 0)].map((x) => paint(flat(x), 0xffffff)));
  const rest = mergeGeometries([paint(flat(new THREE.CapsuleGeometry(.075, .64, 2, 6).translate(-.09, .42, 0)), 0x2f3540), paint(flat(new THREE.CapsuleGeometry(.075, .64, 2, 6).translate(.09, .42, 0)), 0x2f3540), paint(flat(new THREE.SphereGeometry(.115, 9, 7).translate(0, 1.68, 0)), 0xc2946f), paint(flat(new THREE.SphereGeometry(.12, 9, 5, 0, 2 * PI, 0, 1.35).translate(0, 1.7, -.015)), 0x2b211b)]);
  const mat = std({ vertexColors: true, roughness: .9 }), a = new THREE.InstancedMesh(top, mat, pick.length), b = new THREE.InstancedMesh(rest, mat, pick.length), W = [0xf2f2ee, 0xd9432f, 0x2a7bc4, 0xf0c53a, 0x2f9a6a, 0x1d2530, 0xe8862a, 0x9c5fb5, 0xf2f2ee, 0x87a9c4, 0xd9d2c0];
  pick.forEach((p, i) => { Qn.setFromAxisAngle(UP, p[2]); M4.compose(V.set(p[0], y0(p[0], p[1]), p[1]), Qn, S.set(p[3], p[3], p[3])); a.setMatrixAt(i, M4); b.setMatrixAt(i, M4); a.setColorAt(i, C.set(W[Math.floor(p[4] * W.length)])); b.setColorAt(i, C.setHSL(.07, .25, .62 + p[5] * .38)); });
  for (const m of [a, b]) { m.computeBoundingSphere(); m.receiveShadow = true; m.castShadow = q.hi; g.add(m); } return g;
}
