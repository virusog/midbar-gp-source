import { clamp } from '../core/math.js';
import { tr } from '../i18n.js';
import { spot, leftOf } from './side.js';
/** on-screen controls; writes into input.touch */
export class Touch {
  constructor(root, input, act) { this.i = input; this.act = act; this.el = document.createElement('div'); this.el.className = 'touch hud'; this.el.hidden = true; root.append(this.el); this.el.addEventListener('contextmenu', (e) => e.preventDefault()); }
  show(mode, manual) {
    const T = this.i.touch; this.el.hidden = false; T.active = true; this.i.device = 'touch'; this.i.mode = mode; const ar = (d) => `<svg viewBox="0 0 24 24"><path d="${d}"/></svg>`;
    this.el.innerHTML = `${mode === 'buttons' ? `<div class="tb L" data-s="-1">${ar('M16 3L5 12l11 9z')}</div><div class="tb R" data-s="1">${ar('M8 3l11 9-11 9z')}</div>` : mode === 'slider' ? '<div class="pad"><div class="rail"><i></i></div></div>' : ''}<div class="tb brk">${tr('Тормоз')}</div><div class="tb gas">${tr('Газ')}</div>${manual ? '<div class="tb sh su">+</div><div class="tb sh sd">−</div>' : ''}`;
    const q = (s) => this.el.querySelector(s), hold = (el, dn, up) => { if (!el) return; const ids = new Set(); el.addEventListener('pointerdown', (e) => { e.preventDefault(); this.i.device = 'touch'; try { el.setPointerCapture(e.pointerId); } catch { /* synthetic */ } ids.add(e.pointerId); el.classList.add('on'); dn(e); }); const end = (e) => { if (!ids.delete(e.pointerId) || ids.size) return; el.classList.remove('on'); up(e); }; el.addEventListener('pointerup', end); el.addEventListener('pointercancel', end); el.addEventListener('lostpointercapture', end); };
    const st = { L: 0, R: 0 }, upd = () => (T.steer = st.R - st.L); hold(q('.L'), () => { st.L = 1; upd(); }, () => { st.L = 0; upd(); }); hold(q('.R'), () => { st.R = 1; upd(); }, () => { st.R = 0; upd(); });
    // sliding a thumb between the two steering buttons without lifting it
    for (const k of ['.L', '.R']) q(k)?.addEventListener('pointermove', (e) => { if (!e.buttons && e.pointerType === 'mouse') return; if (!st.L && !st.R) return; const right = spot(e)[0] > leftOf(q('.R')) - 5; if ((st.R === 1) !== right) { st.R = right ? 1 : 0; st.L = right ? 0 : 1; q('.R').classList.toggle('on', right); q('.L').classList.toggle('on', !right); upd(); } }); for (const k of ['.L', '.R']) q(k)?.addEventListener('pointerup', () => { st.L = st.R = 0; q('.L').classList.remove('on'); q('.R').classList.remove('on'); upd(); });
    const pad = q('.pad'); if (pad) { let x0 = 0; const knob = pad.querySelector('i'), set = (v) => { T.steer = v; knob.style.transform = `translateX(${v * 82}px)`; }; hold(pad, (e) => { x0 = spot(e)[0]; }, () => set(0)); pad.addEventListener('pointermove', (e) => { if (pad.classList.contains('on')) set(clamp((spot(e)[0] - x0) / 82, -1, 1)); }); }
    hold(q('.gas'), () => (T.thr = 1), () => (T.thr = 0)); hold(q('.brk'), () => (T.brk = 1), () => (T.brk = 0)); hold(q('.su'), () => this.act('up'), () => {}); hold(q('.sd'), () => this.act('down'), () => {});
  }
  hide() { this.el.hidden = true; this.i.touch.active = false; this.i.reset(); }
}
