/** Sign-in with Telegram, sending personal bests and reading the tables. Everything else in the game works without it. */
import { store, saveGhost, loadGhost } from './store.js';
import { tr } from './i18n.js';
import { HZ, packLap, unpackLap } from './core/lapcode.js';
import { NATIVE, ANDROID, APP_URL, native } from './native.js';

const API = (import.meta.env.DEV && localStorage.getItem('midbar-gp:api')) || import.meta.env.VITE_API || 'https://api.midbargp.com', KEY = 'midbar-gp:online', VK = 'midbar-gp:v';
const read = () => { try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch { return {}; } };
let A = read(); // { token, me:{id,name,nick,hidden}, first: id of the first account on this device, sent:{key: time} }
const keep = () => { try { localStorage.setItem(KEY, JSON.stringify(A)); } catch { /* private mode */ } };
const b64 = (u) => btoa(String.fromCharCode(...u)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
async function call(method, path, body) {
  const c = new AbortController(), t = setTimeout(() => c.abort(), 15000), token = A.token;
  try { const r = await fetch(API + path, { method, signal: c.signal, headers: { ...(token && { authorization: 'Bearer ' + token }), ...(body && { 'content-type': 'application/json' }) }, body: body && JSON.stringify(body) }), d = await r.json(); if (r.status === 401 && token && token === A.token && path !== '/auth/exchange') { delete A.token; delete A.me; keep(); online.change(); } if (!r.ok) throw Object.assign(new Error(d.error || 'server'), { status: r.status }); return d; } finally { clearTimeout(t); }
}
const rnd = () => b64(crypto.getRandomValues(new Uint8Array(32)));
const adopt = (p) => { A.me = { id: p.id, name: p.name, nick: p.nick, hidden: p.hidden, via: p.via }; A.first ??= p.id; keep(); for (const l of p.laps) { const k = online.pre + l.board, b = store.best[k]; if (!b || l.time < b.time - .0006) store.best[k] = { time: l.time, date: new Date(l.at * 1000).toISOString().slice(0, 10) }; } store.save(); online.server = Object.fromEntries(p.laps.map((l) => [l.board, l.time])); };
let busy = null, again = false;

export const online = {
  server: null, change() {}, get me() { return A.token ? A.me : null; },
  /** a second account on the same device keeps its own records */
  get pre() { return this.me && this.me.id !== A.first ? `u${this.me.id}|` : ''; },
  async login(via) { if (via === 'apple') return this.apple(); if (!(await call('GET', '/')).login) throw Object.assign(new Error('off'), { off: true }); const v = rnd(), ch = b64(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(v)))); localStorage.setItem(VK, v); const to = (u) => `${API}/auth/start?ch=${ch}&to=${encodeURIComponent(u)}`; if (!NATIVE) { location.href = to(location.origin + location.pathname.replace(/index\.html$/, '')); return null; }
    try { return await this.take(/#login=([\w-]+)$/.exec((await native('web', { url: to(APP_URL) })).url)?.[1] || 'failed'); } catch (e) { return this.take(e.code === 'cancelled' ? 'cancelled' : 'failed'); } },
  /** the app only: Apple's own sheet, then the server checks what Apple has signed */
  async apple() {
    const nonce = rnd(); let a; try { a = await native('apple', { nonce }); } catch (e) { return { ok: false, text: e.code === 'cancelled' ? tr('Вход отменён.') : tr('Apple не подтвердил вход. Попробуй ещё раз.') }; }
    try { const d = await call('POST', '/auth/apple', { token: a.token, nonce, name: a.name }); A.token = d.token; adopt(d); this.sync(); return { ok: true }; } catch (e) { return { ok: false, text: e.status === 401 ? tr('Apple не подтвердил вход. Попробуй ещё раз.') : tr('Нет связи с сервером рейтинга. Попробуй ещё раз.') }; }
  },
  /** back from Telegram: returns null when there was nothing to finish, otherwise { ok, text } */
  async finish() {
    const code = /#login=([\w-]+)$/.exec(ANDROID ? (await native('launch').catch(() => null))?.url || '' : location.hash)?.[1]; if (!code) return null; if (ANDROID) return this.take(code); /* Android closed the game while the player was in Telegram */ history.replaceState(null, '', location.pathname + location.search); return this.take(code);
  },
  async take(code) {
    const v = localStorage.getItem(VK); localStorage.removeItem(VK);
    if (code === 'cancelled') return { ok: false, text: tr('Вход отменён.') }; if (code === 'expired') return { ok: false, text: tr('Вход занял слишком много времени. Попробуй ещё раз.') }; if (code === 'failed') return { ok: false, text: tr('Telegram не подтвердил вход. Попробуй ещё раз.') }; if (!v) return { ok: false, text: tr('Вход начался в другом браузере. Нажми «Войти» ещё раз здесь.') };
    try { const d = await call('POST', '/auth/exchange', { code, v }); A.token = d.token; adopt(d); this.sync(); return { ok: true }; } catch (e) { return { ok: false, text: e.status === 401 ? tr('Ссылка для входа устарела. Попробуй ещё раз.') : tr('Нет связи с сервером рейтинга. Попробуй ещё раз.') }; }
  },
  async refresh() { if (!A.token) return; try { adopt(await call('GET', '/me')); this.change(); await this.sync(); } catch { /* offline: next time */ } },
  async out() { try { await call('POST', '/auth/out'); } catch { /* the token is dropped here anyway */ } delete A.token; delete A.me; this.server = null; keep(); },
  async hide(v) { adopt(await call('PATCH', '/me', { hidden: v })); },
  async drop() {
    // Apple asks to withdraw its permission together with the account: that takes a fresh confirmation in its sheet
    const p = this.pre; let proof; if (NATIVE && A.me?.via === 'apple') { const nonce = rnd(); try { const a = await native('apple', { nonce, name: false }); proof = { token: a.token, code: a.code, nonce }; } catch (e) { if (e.code === 'cancelled') throw Object.assign(new Error('cancelled'), { cancelled: true }); } }
    await call('DELETE', '/me', proof); for (const k of Object.keys(A.sent || {})) if (p ? k.startsWith(p) : !k.includes('|')) delete A.sent[k]; if (A.first === A.me?.id) delete A.first; delete A.token; delete A.me; this.server = null; keep(); },
  board: (conf, car) => call('GET', `/board?conf=${conf}${car ? '&car=' + car : ''}`), total: () => call('GET', '/total'),
  /** sends every recorded best the server has not seen; resolves to { board: {ok,pos,total,why} } */
  sync() {
    if (busy) { again = true; return busy; } return (busy = (async () => {
      const res = {}; do { again = false; const pre = this.pre, tok = A.token; if (!tok) break; A.sent ??= {};
        for (const k of Object.keys(store.best)) {
          if (pre ? !k.startsWith(pre) : k.includes('|')) continue; const board = k.slice(pre.length), g = await loadGhost(k); if (!g || A.sent[k] === g.time || this.server?.[board] <= g.time + .0006) continue; if (A.token !== tok) return res;
          const r = await call('POST', '/laps', { board, time: g.time, sectors: g.sectors, assist: g.assist, rec: packLap(g.data) }); A.sent[k] = g.time; keep(); if (r.ok) (this.server ??= {})[board] = r.time; res[board] = r;
        } } while (again); return res;
    })().catch(() => ({})).finally(() => { busy = null; }));
  },
  /** own record made on another device: bring its ghost here */
  async ghost(board, track) {
    const k = this.pre + board, g = await loadGhost(k), t = this.server?.[board]; if (!this.me || !t || g && g.time <= t + .0006) return g;
    try { const d = await call('GET', `/ghost?board=${board}`), data = unpackLap(d.rec), n = { time: d.time, hz: HZ, data, trace: traceOf(track, data), sectors: d.sectors }; (A.sent ??= {})[k] = n.time; keep(); await saveGhost(k, n); return n; } catch { return g; }
  },
};
/** time at every point of the centre line, rebuilt from the recording */
export function traceOf(T, d) {
  const out = new Float32Array(T.n).fill(NaN); let h, p = null; for (let i = 0; i < d.length / 7; i++) { const L = T.locate(d[i * 7], d[i * 7 + 2], h), t = i / HZ; h = L.i; if (p && L.i !== p.i) { let n = L.i - p.i; if (n < -T.n / 2) n += T.n; if (n > 0 && n < 60) for (let k = 1; k <= n; k++) { const j = (p.i + k) % T.n; if (isNaN(out[j])) out[j] = p.t + (t - p.t) * k / n; } } if (!p) out[L.i] = 0; if (!p || L.i !== p.i) p = { i: L.i, t }; }
  for (let k = 1; k < out.length; k++) if (isNaN(out[k])) out[k] = out[k - 1]; return out;
}
addEventListener('online', () => online.refresh());
