import en from './lang/en.js';
import he from './lang/he.js';

/** The interface is written in Russian, and the Russian text is the key: a string with no translation shows as it was written. */
const DICT = { en, he }, KEY = 'midbar-gp:lang';
export const LANGS = [['ru', 'Русский', 'RU'], ['en', 'English', 'EN'], ['he', 'עברית', 'עב׳']];
const known = (l) => l === 'ru' || l in DICT;
function pick() {
  if (typeof location === 'undefined') return 'ru'; // outside a browser (tests) the source text is used
  let old = false; // someone who played while the game was only in Russian keeps it until they switch
  try { const q = new URLSearchParams(location.search).get('lang'); if (known(q)) { localStorage.setItem(KEY, q); return q; } const s = localStorage.getItem(KEY); if (known(s)) return s; old = !!localStorage.getItem('midbar-gp:v1'); } catch { /* no storage: go by the browser */ }
  const l = old ? 'ru' : byBrowser(); try { localStorage.setItem(KEY, l); } catch { /* private mode */ } return l;
}
function byBrowser() {
  for (const l of navigator.languages || [navigator.language || '']) { const c = String(l).toLowerCase().slice(0, 2); if (c === 'ru') return 'ru'; if (c === 'he' || c === 'iw') return 'he'; if (c === 'en') return 'en'; }
  return 'en';
}
export const DICTS = DICT, lang = pick(), rtl = lang === 'he';
export function setLang(l) { if (!known(l) || l === lang) return; try { localStorage.setItem(KEY, l); } catch { /* private mode */ } const u = new URL(location.href); u.searchParams.delete('lang'); location.replace(u); }
/** a number with a sign or a time keeps its order inside right-to-left text */
const iso = (v) => (rtl && (typeof v === 'number' || /^[+\-−\d][\d\s:.,+\-−–…]*$/.test(v)) ? `\u2066${v}\u2069` : v);
/** numbered places {0}, {1} take the arguments; a translation may also be a function of them */
export function translate(d, s, a) { const r = d && Object.hasOwn(d, s) ? d[s] : s; if (typeof r === 'function') return r(...a); return a.length ? r.replace(/\{(\d)\}/g, (m, i) => (a[i] == null ? m : iso(a[i]))) : r; }
export const tr = (s, ...a) => translate(DICT[lang], s, a);
/** 5,97 in Russian, 5.97 elsewhere */
export const num = (x, d = 0) => (lang === 'ru' ? x.toFixed(d).replace('.', ',') : x.toFixed(d));
const ruLaps = (n) => (n % 10 === 1 && n % 100 !== 11 ? 'круг' : n % 10 > 1 && n % 10 < 5 && (n % 100 < 10 || n % 100 > 20) ? 'круга' : 'кругов');
export const lapsText = (n, l = lang) => (l === 'en' ? `${n} ${n === 1 ? 'lap' : 'laps'}` : l === 'he' ? (n === 1 ? 'הקפה אחת' : n === 2 ? 'שתי הקפות' : `${n} הקפות`) : `${n} ${ruLaps(n)}`);
/** a track is named in the player's language, with its other name beside it: Hebrew for most, English for the Hebrew reader */
export const tname = (I) => (lang === 'he' ? I.he : lang === 'en' ? I.en : I.name) || I.name;
export const talt = (I) => (lang === 'he' ? I.en : I.he) || '';
export function applyLang(doc = document) { doc.documentElement.lang = lang; doc.documentElement.dir = rtl ? 'rtl' : 'ltr'; doc.title = tr('MIDBAR GP — гоночный симулятор'); doc.querySelector('meta[name="description"]')?.setAttribute('content', tr('Гоночный симулятор: трассы Израиля, Лагуна Сека и Нюрбургринг. Восемь машин, настоящий рельеф.')); }
