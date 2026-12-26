/** 1 круг, 2 круга, 5 кругов */
export const lapsWord = (n) => (n % 10 === 1 && n % 100 !== 11 ? 'круг' : n % 10 > 1 && n % 10 < 5 && (n % 100 < 10 || n % 100 > 20) ? 'круга' : 'кругов');
export const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
export const lerp = (a, b, t) => a + (b - a) * t;
export const smooth = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
export const sign = (v) => (v < 0 ? -1 : 1);
/** deterministic PRNG so that scenery and AI are reproducible */
export function rng(seed) {
  let a = seed >>> 0;
  return () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
const H = new Float32Array(65536); { const r = rng(1337); for (let i = 0; i < H.length; i++) H[i] = r() * 2 - 1; }
const h2 = (x, y) => H[(Math.imul(x, 7919) + Math.imul(y, 104729)) & 65535];
/** smooth value noise in [-1,1] */
export function noise2(x, y) {
  const xi = Math.floor(x), yi = Math.floor(y); let u = x - xi, v = y - yi;
  u = u * u * (3 - 2 * u); v = v * v * (3 - 2 * v);
  const a = h2(xi, yi), b = h2(xi + 1, yi), c = h2(xi, yi + 1), d = h2(xi + 1, yi + 1);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}
export function fmtTime(t, sign = false) {
  if (t == null || !isFinite(t)) return '–:––.–––';
  const neg = t < 0; t = Math.round(Math.abs(t) * 1000);
  const m = Math.floor(t / 60000), s = Math.floor((t % 60000) / 1000), ms = t % 1000;
  const body = (m || !sign) ? `${m}:${String(s).padStart(2, '0')}.${String(ms).padStart(3, '0')}` : `${s}.${String(ms).padStart(3, '0')}`;
  return (sign ? (neg ? '−' : '+') : '') + body;
}
