/** App Store pictures: plays the scenes below in every language and asks tools/shots.mjs on this Mac to photograph the Simulator. Only in the build made with VITE_SHOT=1. */
import { lang, setLang } from './i18n.js';
const BLUE = '#3550a5', wait = (ms) => new Promise((r) => setTimeout(r, ms)), frames = async (n) => { while (n--) await new Promise((r) => requestAnimationFrame(r)); };
const SCENES = [
  { n: '1-telaviv', s: { track: 'telaviv', layout: 'city', car: 'gt', mode: 'race', opponents: 5, time: 'morning', cam: 'chase', color: BLUE }, sec: 10 },
  { n: '2-akrabim', s: { track: 'akrabim', layout: 'up', car: 'roadster', mode: 'time', time: 'morning', cam: 'chase', color: '#f2b705' }, sec: 20 },
  { n: '3-cars', menu: 'car', s: { track: 'haifa', layout: 'city', car: 'gt', time: 'noon', color: BLUE } },
  { n: '4-haifa', s: { track: 'haifa', layout: 'city', car: 'cup', mode: 'time', time: 'noon', cam: 'chase', color: '#e8481c' }, sec: 26 },
  { n: '5-arad', s: { track: 'arad', layout: 'full', car: 'gt', mode: 'race', opponents: 7, time: 'morning', cam: 'hood', color: BLUE }, sec: 7 },
  { n: '6-eilat', s: { track: 'eilat', layout: 'city', car: 'gt', mode: 'race', opponents: 5, time: 'noon', cam: 'heli', color: BLUE }, sec: 14 },
];
export async function run(D) {
  while (D.state !== 'menu' || !D.game || D.game.loading) await wait(300); D.store.seen.help = D.store.seen.rate = 1; if (D.S.quality !== 'high') { D.S.quality = 'high'; D.store.save(); return location.reload(); }
  for (const c of SCENES) {
    const { color, ...s } = c.s; if (D.state !== 'menu') await D.toMenu(); Object.assign(D.S, s, { reverse: false, line: true, quality: 'high', damage: 'off', vol: .8, music: 'off', touch: 'buttons' }); D.S.colors[s.car] = color; D.store.save(); await D.showWorld();
    if (c.menu) { D.menu.tab = c.menu; D.menu.render(); D.menu.el.querySelector('.card[aria-pressed=true]')?.scrollIntoView({ block: 'start' }); await wait(2500); } else { await D.drive(); await wait(500); await D.ff(c.sec); D.auto(true); await wait(2600); }
    window.gpHold = true; await frames(3); await fetch(`http://localhost:5196/?name=${lang}/${c.n}`).then((r) => r.text()); window.gpHold = false; D.auto(false);
  }
  const next = { en: 'ru', ru: 'he' }[lang]; if (next) setLang(next); else await fetch('http://localhost:5196/?name=done');
}
