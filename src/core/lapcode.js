/** Compact form of a recorded lap: centimetre steps and 16-bit quaternions, base64. Shared by the game and the rating server. */
export const HZ = 20;
export function packLap(data) {
  const n = data.length / 7 | 0, b = new Uint8Array(12 + n * 14), v = new DataView(b.buffer), p = [0, 1, 2].map((k) => Math.round(data[k] * 100)); p.forEach((x, k) => v.setInt32(k * 4, x));
  for (let i = 0; i < n; i++) { const o = 12 + i * 14; for (let k = 0; k < 3; k++) { const x = Math.round(data[i * 7 + k] * 100), d = Math.max(-32768, Math.min(32767, x - p[k])); v.setInt16(o + k * 2, d); p[k] += d; } for (let k = 0; k < 4; k++) v.setInt16(o + 6 + k * 2, Math.round(Math.max(-1, Math.min(1, data[i * 7 + 3 + k])) * 32767)); }
  let s = ''; for (let i = 0; i < b.length; i += 8192) s += String.fromCharCode(...b.subarray(i, i + 8192)); return btoa(s);
}
export function unpackLap(str) {
  const s = atob(str), b = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) b[i] = s.charCodeAt(i); if (b.length < 26 || (b.length - 12) % 14) throw new Error('lap format');
  const v = new DataView(b.buffer), n = (b.length - 12) / 14, out = new Float32Array(n * 7), p = [v.getInt32(0), v.getInt32(4), v.getInt32(8)];
  for (let i = 0; i < n; i++) { const o = 12 + i * 14; for (let k = 0; k < 3; k++) { p[k] += v.getInt16(o + k * 2); out[i * 7 + k] = p[k] / 100; } for (let k = 0; k < 4; k++) out[i * 7 + 3 + k] = v.getInt16(o + 6 + k * 2) / 32767; } return out;
}
