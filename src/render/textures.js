import * as THREE from 'three';
import { rng, clamp } from '../core/math.js';

/** tileable value-noise lattice */
function lattice(n, seed) { const r = rng(seed), a = new Float32Array(n * n); for (let i = 0; i < a.length; i++) a[i] = r(); return (x, y) => { x = ((x % n) + n) % n; y = ((y % n) + n) % n; const i = x | 0, j = y | 0; let u = x - i, v = y - j; u = u * u * (3 - 2 * u); v = v * v * (3 - 2 * v); const i1 = (i + 1) % n, j1 = (j + 1) % n; return (a[j * n + i] * (1 - u) + a[j * n + i1] * u) * (1 - v) + (a[j1 * n + i] * (1 - u) + a[j1 * n + i1] * u) * v; }; }
function fbm(S, base, oct, seed) { const L = []; for (let o = 0; o < oct; o++) L.push(lattice(base << o, seed + o * 17)); return (x, y) => { let s = 0, a = .5, t = 0; for (let o = 0; o < oct; o++) { const f = (base << o) / S; s += L[o](x * f, y * f) * a; t += a; a *= .55; } return s / t; }; }
/** tileable worley, returns [F1, F2, id] */
function worley(S, n, seed) { const r = rng(seed), p = []; for (let i = 0; i < n * n; i++) p.push([r(), r(), r()]); const c = S / n, o = [0, 0, 0]; return (x, y) => { const gx = x / c, gy = y / c, i = Math.floor(gx), j = Math.floor(gy); let a = 9, b = 9, id = 0; for (let v = -1; v < 2; v++) for (let u = -1; u < 2; u++) { const q = p[((j + v + n) % n) * n + ((i + u + n) % n)], dx = i + u + q[0] - gx, dy = j + v + q[1] - gy, d = dx * dx + dy * dy; if (d < a) { b = a; a = d; id = q[2]; } else if (d < b) b = d; } o[0] = Math.sqrt(a); o[1] = Math.sqrt(b); o[2] = id; return o; }; }

function make(S, fn, strength, srgb = true) { // fn → [h, r, g, b]
  const h = new Float32Array(S * S), c = new Uint8Array(S * S * 4), n = new Uint8Array(S * S * 4);
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) { const q = y * S + x, v = fn(x, y); h[q] = v[0]; c[q * 4] = clamp(v[1], 0, 1) * 255; c[q * 4 + 1] = clamp(v[2], 0, 1) * 255; c[q * 4 + 2] = clamp(v[3], 0, 1) * 255; c[q * 4 + 3] = clamp(v[0], 0, 1) * 255; }
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) { const q = y * S + x, dx = (h[y * S + (x + 1) % S] - h[y * S + (x + S - 1) % S]) * strength, dy = (h[((y + 1) % S) * S + x] - h[((y + S - 1) % S) * S + x]) * strength, l = 1 / Math.hypot(dx, dy, 1); n[q * 4] = (-dx * l * .5 + .5) * 255; n[q * 4 + 1] = (-dy * l * .5 + .5) * 255; n[q * 4 + 2] = (l * .5 + .5) * 255; n[q * 4 + 3] = 255; }
  const tx = (d, s) => { const t = new THREE.DataTexture(d, S, S, THREE.RGBAFormat); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.anisotropy = 12; t.colorSpace = s ? THREE.SRGBColorSpace : THREE.NoColorSpace; t.needsUpdate = true; return t; };
  return { map: tx(c, srgb), normal: tx(n, false) };
}
let cache = null;
export function detailTextures(S = 512) {
  if (cache) return cache; const N1 = fbm(S, 4, 6, 11), N2 = fbm(S, 8, 6, 53), N3 = fbm(S, 32, 4, 97), W1 = worley(S, 34, 5), W2 = worley(S, 78, 9), W3 = worley(S, 120, 21), W4 = worley(S, 20, 77); const r = rng(4242);
  // values are neutral-ish: multiplied by the satellite tint in the shader
  const sand = make(S, (x, y) => { const a = N1(x, y), b = N2(x, y), g = N3(x, y), w = W1(x, y); const peb = w[2] > .62 ? Math.max(0, 1 - w[0] / (.16 + w[2] * .16)) : 0, w2 = W2(x, y), p2 = w2[2] > .55 ? Math.max(0, 1 - w2[0] / .3) : 0, crack = Math.max(0, 1 - (W4(x, y)[1] - W4(x, y)[0]) * 14) * (a > .5 ? .5 : 0); const h = .38 + a * .25 + b * .12 + g * .1 + peb * .3 + p2 * .12 - crack * .16; const v = .47 + (a - .5) * .28 + (b - .5) * .2 + (g - .5) * .2 + peb * .13 * (w[2] - .55) * 3 + p2 * .05 - crack * .16 + (r() - .5) * .05; return [h, v * 1.02, v, v * .965]; }, 5);
  const gravel = make(S, (x, y) => { const w = W1(x, y), d1 = Math.max(0, 1 - w[0] * 1.35), i1 = w[2], w2 = W2(x, y), d2 = Math.max(0, 1 - w2[0] * 1.3), i2 = w2[2], g = N3(x, y); const top = i1 > .4, h = top ? .4 + d1 * .55 : .15 + d2 * .5, id = top ? i1 : i2, v = (.33 + id * .3 + (g - .5) * .16) * (.55 + Math.min(1, h * 1.1) * .55); return [h, v * (1.01 + (id - .5) * .06), v, v * (.98 - (id - .5) * .08)]; }, 7);
  const asphalt = make(S, (x, y) => { const w = W2(x, y), w3 = W3(x, y), g = N3(x, y), a = N1(x, y); const st = Math.max(0, 1 - w[0] * 1.5), s3 = Math.max(0, 1 - w3[0] * 1.45); const h = .45 + st * .35 * (w[2] > .35 ? 1 : .3) + s3 * .16; const v = .43 + (w[2] - .5) * .2 * st + (w3[2] - .5) * .17 * s3 + (g - .5) * .1 + (a - .5) * .07 - (1 - Math.max(st, s3)) * .12; return [h, v, v, v]; }, 3.2);
  const rock = make(S, (x, y) => { const a = N1(x, y), b = N2(x, y), g = N3(x, y), w = W4(x, y), e = Math.min(1, (w[1] - w[0]) * 3.2), st = .5 + .5 * Math.sin((y / S) * 6.283 * 9 + a * 7); const h = a * .4 + b * .2 + e * .28 + st * .14 + g * .05, v = .32 + h * .32 + (w[2] - .5) * .09; return [h, v * 1.03, v, v * .94]; }, 7);
  cache = { sand, gravel, asphalt, rock }; return cache;
}
export function canvasTex(w, h, draw, { srgb = true, aniso = 8, mip = true } = {}) { const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h); const t = new THREE.CanvasTexture(c); t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace; t.anisotropy = aniso; t.generateMipmaps = mip; if (!mip) t.minFilter = THREE.LinearFilter; return t; }

/** leaf-cluster cards. 2×2 atlas: acacia, pine, bush, dry grass */
export function foliageAtlas() {
  return canvasTex(1024, 1024, (g) => {
    const r = rng(99), Q = 512; g.clearRect(0, 0, 1024, 1024);
    const cell = (cx, cy, fn) => { g.save(); g.beginPath(); g.rect(cx * Q, cy * Q, Q, Q); g.clip(); g.translate(cx * Q, cy * Q); fn(); g.restore(); };
    const twigs = (n, col) => { g.strokeStyle = col; for (let i = 0; i < n; i++) { g.lineWidth = 1.5 + r() * 3; g.beginPath(); g.moveTo(Q / 2, Q * .62); const a = r() * 6.28, d = Q * (.2 + r() * .24); g.quadraticCurveTo(Q / 2 + Math.cos(a) * d * .5, Q / 2 + Math.sin(a) * d * .3, Q / 2 + Math.cos(a) * d, Q / 2 + Math.sin(a) * d * .8); g.stroke(); } };
    const blob = (n, w, l, hue, sat, lig, ry = .8) => { for (let i = 0; i < n; i++) { const a = r() * 6.28, d = Math.sqrt(r()) * Q * .44, x = Q / 2 + Math.cos(a) * d, y = Q / 2 + Math.sin(a) * d * ry; g.save(); g.translate(x, y); g.rotate(r() * 6.28); g.fillStyle = `hsl(${hue + (r() - .5) * 22},${sat + (r() - .5) * 14}%,${lig + (r() - .3) * 17 - (y / Q - .5) * 16}%)`; g.beginPath(); g.ellipse(0, 0, w * (.6 + r() * .8), l * (.6 + r() * .8), 0, 0, 6.29); g.fill(); g.restore(); } };
    cell(0, 0, () => { twigs(22, '#4c3d2c'); blob(2300, 2.6, 8.5, 74, 30, 31, .62); });
    cell(1, 0, () => { twigs(16, '#3c2f22'); g.lineCap = 'round'; for (let i = 0; i < 260; i++) { const a = r() * 6.28, d = Math.sqrt(r()) * Q * .38, x = Q / 2 + Math.cos(a) * d, y = Q / 2 + Math.sin(a) * d * .85; for (let k = 0; k < 18; k++) { const b = r() * 6.28, l = 14 + r() * 24; g.strokeStyle = `hsl(${96 + r() * 26},${22 + r() * 16}%,${17 + r() * 17 - (y / Q - .5) * 10}%)`; g.lineWidth = 1.6; g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(b) * l, y + Math.sin(b) * l); g.stroke(); } } });
    cell(0, 1, () => { twigs(30, '#5a4a37'); blob(1700, 3.6, 7, 62, 22, 33, .9); });
    cell(1, 1, () => { for (let i = 0; i < 120; i++) { const c = (r() + r()) / 2, x = Q * (.3 + c * .4), h = Q * (.25 + r() * .68) * (1 - Math.abs(c - .5) * .9), b = (x / Q - .5) * 900 + (r() - .5) * 190; g.strokeStyle = `hsl(${40 + r() * 12},${34 + r() * 18}%,${46 + r() * 24}%)`; g.lineWidth = 1.6 + r() * 2.2; g.beginPath(); g.moveTo(x, Q); g.quadraticCurveTo(x + b * .15, Q - h * .6, x + b * .6, Q - h); g.stroke(); } });
  }, { aniso: 4 });
}
export const softDot = () => canvasTex(128, 128, (g) => { const G = g.createRadialGradient(64, 64, 2, 64, 64, 64); G.addColorStop(0, 'rgba(255,255,255,.95)'); G.addColorStop(.35, 'rgba(255,255,255,.55)'); G.addColorStop(.7, 'rgba(255,255,255,.16)'); G.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = G; g.fillRect(0, 0, 128, 128); const r = rng(8); g.globalCompositeOperation = 'destination-out'; for (let i = 0; i < 60; i++) { const a = r() * 6.28, d = 20 + r() * 40; g.fillStyle = `rgba(0,0,0,${r() * .13})`; g.beginPath(); g.arc(64 + Math.cos(a) * d, 64 + Math.sin(a) * d, 6 + r() * 16, 0, 7); g.fill(); } }, { aniso: 1 });
