import { tr, lang } from '../i18n.js';
import { isTouch } from '../render/quality.js';
const SND = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 9.5h3.5L12 6v12l-4.5-3.5H4zM15.5 9.2a4 4 0 0 1 0 5.6M18 6.8a7.4 7.4 0 0 1 0 10.4"/></svg>', OFF = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 9.5h3.5L12 6v12l-4.5-3.5H4zM16 9.5l5 5M21 9.5l-5 5"/></svg>';
/** The lines of the story are titles in the picture, so it works without the sound. (?v= in the address of the film: raise it when the files change, browsers keep the old ones for hours.) The minute-long film over the menu: starts by itself without sound on the first visit, and from the settings with it. The menu and the track load underneath. */
export function openTrailer(root, { sound = false, done }) {
  const d = document.createElement('dialog'), dir = `${import.meta.env.BASE_URL}trailer/`, net = navigator.connection; d.className = 'film'; d.tabIndex = -1; d.setAttribute('aria-label', tr('Трейлер'));
  d.innerHTML = `<video playsinline preload="none" poster="${dir}poster.webp" src="${dir}${lang}-${isTouch() ? 720 : 1080}.mp4?v=3" disablepictureinpicture></video><button class="play" aria-label="${tr('Смотреть трейлер')}" hidden><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 4l13 8-13 8z"/></svg></button><div class="bar"><button class="fb snd"></button><button class="fb skip">${tr('Пропустить')}</button></div><i class="prog"></i>`;
  const q = (s) => d.querySelector(s), v = q('video'), big = q('.play'), snd = q('.snd'), prog = q('.prog'); let over = false, heard = sound, raf = 0;
  const label = () => { snd.innerHTML = v.muted ? `${OFF}<span>${tr('Включить звук')}</span>` : `${SND}<span>${tr('Выключить звук')}</span>`; };
  const play = () => v.play().then(() => { big.hidden = true; }).catch((e) => { if (over || e.name === 'AbortError') return; if (!v.muted) { v.muted = true; label(); return play(); } big.hidden = false; }); // refused: the player starts it
  const close = () => { if (over) return; over = true; cancelAnimationFrame(raf); if (location.hash === '#trailer') history.replaceState(null, '', location.pathname + location.search); document.removeEventListener('visibilitychange', vis); v.pause(); d.classList.add('out'); done?.(); setTimeout(() => { v.removeAttribute('src'); v.load(); d.close(); d.remove(); }, 380); };
  const vis = () => { if (document.hidden) v.pause(); else if (big.hidden) play(); };
  const tick = () => { raf = requestAnimationFrame(tick); prog.style.transform = `scaleX(${v.duration ? v.currentTime / v.duration : 0})`; };
  v.muted = !sound; label(); v.addEventListener('ended', close); v.addEventListener('error', () => !over && close());
  snd.onclick = () => { v.muted = !v.muted; label(); if (!v.muted && !heard) { heard = true; v.currentTime = 0; } play(); }; // the first time with the sound: from the top
  q('.skip').onclick = close; big.onclick = play; v.onclick = () => { if (v.paused) play(); else { v.pause(); big.hidden = false; } }; d.addEventListener('cancel', (e) => { e.preventDefault(); close(); }); document.addEventListener('visibilitychange', vis);
  root.append(d); d.showModal(); d.focus({ preventScroll: true }); tick();
  if (!sound && (net?.saveData || /2g/.test(net?.effectiveType || '') || matchMedia('(prefers-reduced-motion:reduce)').matches)) big.hidden = false; else play(); return close;
}
