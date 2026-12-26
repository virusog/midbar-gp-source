import { clamp } from '../core/math.js';
import { spot, view } from './side.js';
/** looking around: drag with a mouse or a finger, wheel or pinch to come closer, double click to look ahead again */
export class Look {
  constructor(el, rig, on) {
    const P = new Map(); let gap = 0; const live = () => on(); const spread = () => { const [a, b] = [...P.values()]; return Math.hypot(a.x - b.x, a.y - b.y); };
    el.addEventListener('pointerdown', (e) => { if (!live() || e.button > 0) return; const [x, y] = spot(e); P.set(e.pointerId, { x, y }); try { el.setPointerCapture(e.pointerId); } catch { /* synthetic */ } rig().free.held = true; if (P.size === 2) gap = spread(); });
    el.addEventListener('pointermove', (e) => { const p = P.get(e.pointerId); if (!p) return; const k = 3.4 / Math.max(520, Math.min(view()[0], 1100)), [x, y] = spot(e), dx = x - p.x, dy = y - p.y; p.x = x; p.y = y; if (P.size === 2) { const g = spread(); if (gap > 20) rig().zoom(clamp(gap / g, .8, 1.25)); gap = g; return; } rig().turn(dx * k, dy * k * .8); });
    const end = (e) => { if (!P.delete(e.pointerId)) return; if (!P.size) rig().free.held = false; }; for (const t of ['pointerup', 'pointercancel', 'lostpointercapture']) el.addEventListener(t, end);
    el.addEventListener('wheel', (e) => { if (!live()) return; e.preventDefault(); rig().zoom(Math.exp(clamp(e.deltaY, -60, 60) * .0022)); }, { passive: false }); el.addEventListener('dblclick', () => { if (live()) Object.assign(rig().free, { yaw: 0, pitch: 0, zoom: 1 }); });
  }
}
