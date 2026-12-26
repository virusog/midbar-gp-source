import { LOGO } from './brand-paths.js';

/* APPartment, partner of the series. Rules of the brand guide: the coloured logo only on white or on the brand blue,
   one plain colour everywhere else, never stretched, free space of one letter "m" around it. */
export const BLUE = '#3550a5', NAVY = '#243c86', PALE = '#f2f9ff', SITE = 'APPARTMENT.CO.IL';
const ROOF = { light: ['#cde1fc', '#a3c9f6', '#95befe', '#799ee4', '#3550a5'], dark: ['#f2f9ff', '#f2f9ff', '#cde1fc', '#a3c9f6', '#95befe'] };
let P; const paths = () => (P ||= { rest: new Path2D(LOGO.rest), app: new Path2D(LOGO.app), roof: new Path2D(LOGO.roof) });
export const RATIO = LOGO.w / LOGO.h;

/** true for the paint jobs that carry the partner's stickers */
export function isBlue(color) { const n = parseInt(color.slice(1), 16), r = n >> 16, g = n >> 8 & 255, b = n & 255, M = Math.max(r, g, b), m = Math.min(r, g, b); if (M !== b || M - m < 60) return false; const h = 240 + 60 * (r - g) / (M - m); return h > 205 && h < 250; }

/** centred at x, y; h = height in canvas units. ink: 'light' = colours for white, 'dark' = colours for the brand blue, or one CSS colour. sx undoes the stretch of the surface */
export function logo(g, x, y, h, ink, { sx = 1, flip = false } = {}) {
  const k = h / LOGO.h, p = paths(), two = ROOF[ink]; g.save(); g.translate(x, y); g.scale((flip ? -1 : 1) * k * sx, k); g.translate(-LOGO.w / 2, -LOGO.h / 2);
  g.fillStyle = two ? (ink === 'light' ? BLUE : '#ffffff') : ink; g.fill(p.rest); g.fill(p.app);
  if (two) { const G = g.createLinearGradient(6, 22, 92, 98); two.forEach((c, i) => G.addColorStop([0, .3, .5, .7, 1][i], c)); g.fillStyle = G; } g.fill(p.roof); g.restore();
}
/** advertising strip: logo, with or without the address next to it */
export function strip(g, x, y, w, h, { blue = true, site = true, sx = 1 } = {}) {
  g.save(); if (blue) { const G = g.createLinearGradient(x, y + h, x + w, y); G.addColorStop(0, NAVY); G.addColorStop(1, BLUE); g.fillStyle = G; } else g.fillStyle = '#ffffff'; g.fillRect(x, y, w, h);
  const lh = h * .58, lw = lh * RATIO * sx, ink = blue ? 'dark' : 'light'; if (!site) logo(g, x + w / 2, y + h / 2, lh, ink, { sx }); else {
    const px = h * .4; g.font = `800 ${px}px Arial,sans-serif`; const tw = g.measureText(SITE).width, room = w - lw - h * 1.1 * sx, tx = Math.min(sx, room / tw), gap = h * .42 * sx, x0 = x + (w - lw - gap - tw * tx) / 2; logo(g, x0 + lw / 2, y + h / 2, lh, ink, { sx });
    g.fillStyle = blue ? '#ffffff' : BLUE; g.textAlign = 'left'; g.textBaseline = 'middle'; g.direction = 'ltr'; g.translate(x0 + lw + gap, y + h * .53); g.scale(tx, 1); g.fillText(SITE, 0, 0); }
  g.restore();
}
