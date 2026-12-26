import { isTouch } from '../render/quality.js';
/** A phone held upright whose browser will not turn (Facebook's and Telegram's own browsers, rotation locked): while driving, the game
 *  itself lies on its side and the player just turns the phone. As soon as the screen does turn, the page goes back to normal. */
export const side = { on: false, want: false, change: () => {} };
const LOW = /^\((max-height:|height<=)480px\)$/, rules = [];
/** size of the game's screen as the player sees it */
export const view = () => (side.on ? [innerHeight, innerWidth] : [innerWidth, innerHeight]);
/** a touch in the game's own axes */
export const spot = (e) => (side.on ? [e.clientY, innerWidth - e.clientX] : [e.clientX, e.clientY]);
/** left edge of an element in the same axes */
export const leftOf = (el) => { const r = el.getBoundingClientRect(); return side.on ? r.top : r.left; };
/** styles for low screens ask for the height of the window, which on its side is the width */
function low(all) {
  if (!rules.length) for (const s of document.styleSheets) { let R; try { R = s.cssRules; } catch { continue; } for (const r of R) if (r.media && LOW.test(r.media.mediaText.replace(/\s/g, ''))) rules.push([r.media, r.media.mediaText]); }
  for (const [m, own] of rules) m.mediaText = all ? 'all' : own;
}
function update() {
  const on = side.want && isTouch() && innerHeight > innerWidth, st = document.documentElement.style; if (on) { st.setProperty('--w', innerWidth + 'px'); st.setProperty('--h', innerHeight + 'px'); }
  if (on || side.on) low(on && innerWidth <= 480); if (on === side.on) return; side.on = on; document.documentElement.classList.toggle('side', on); side.change();
}
export function lie(want) { side.want = want; update(); }
addEventListener('resize', update);
