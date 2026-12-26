/* Sponsors of the series next to the title partner. One sheet, built by tools/build_sponsors.py from the owners' own logos:
   five strips 4:1 at the left, five square tiles at the right. */
export const SPONSORS = [{ name: 'HaTykva.app', bg: '#fffdf6', ink: '#1a57c2' }, { name: 'Rationalis.life', bg: '#f6f2ea', ink: '#1f2a44' }, { name: 'Kuznetsov.ai', bg: '#0a0f1a', ink: '#ffffff' }, { name: 'DigitalCheck.PRO', bg: '#ffffff', ink: '#0d1b33' }, { name: 'ИИ что дальше? @aigency360', bg: '#0d0f12', ink: '#dcee0c' }];
let img = null, ok = false;
export const sponsorsReady = typeof Image === 'undefined' ? Promise.resolve() : new Promise((res) => { img = new Image(); img.onload = () => { ok = true; res(); }; img.onerror = () => res(); img.src = `${import.meta.env.BASE_URL}brand/sponsors.webp`; });
const put = (g, i, x, y, w, h, sx, src, ratio) => { const s = SPONSORS[i % SPONSORS.length]; g.save(); g.fillStyle = s.bg; g.fillRect(x, y, w, h); const cw = Math.min(w, h * ratio * sx), ch = cw / (ratio * sx);
  if (ok) g.drawImage(img, src[0], src[1], src[2], src[3], x + (w - cw) / 2, y + (h - ch) / 2, cw, ch); else { g.fillStyle = s.ink; g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = `800 ${ch * .3}px Arial,sans-serif`; g.translate(x + w / 2, y + h / 2); g.scale(Math.min(sx, cw * .9 / g.measureText(s.name).width), 1); g.fillText(s.name, 0, 0); } g.restore(); };
/** the strip of sponsor i inside a rectangle; sx undoes the stretch of the surface */
export const sponsorStrip = (g, i, x, y, w, h, sx = 1) => put(g, i, x, y, w, h, sx, [0, (i % 5) * 256, 1024, 256], 4);
export const sponsorTile = (g, i, x, y, w, h, sx = 1) => put(g, i, x, y, w, h, sx, [1024 + (i % 5 % 2) * 512, Math.floor((i % 5) / 2) * 512, 512, 512], 1);
/** which sponsor a paint job drives for; blue belongs to the title partner and gets -1 here */
export function sponsorOf(color) {
  const n = parseInt(color.slice(1), 16), r = (n >> 16) / 255, g = (n >> 8 & 255) / 255, b = (n & 255) / 255, M = Math.max(r, g, b), m = Math.min(r, g, b), l = (M + m) / 2, d = M - m;
  if (d < .2) return l > .42 ? 1 : 2; // white and silver: Rationalis, black: Kuznetsov.ai
  let h = M === r ? ((g - b) / d + 6) % 6 : M === g ? (b - r) / d + 2 : (r - g) / d + 4; h *= 60;
  return h < 42 || h >= 330 ? 0 : h < 75 ? 4 : h < 165 ? 3 : h < 205 ? 2 : h < 250 ? -1 : 4; // red and orange: HaTykva, yellow and violet: the channel, green: DigitalCheck, teal: Kuznetsov.ai
}
