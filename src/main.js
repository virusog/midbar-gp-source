import '@fontsource-variable/sofia-sans-condensed/wght.css';
import '@fontsource-variable/sofia-sans-extra-condensed/wght.css';
import '@fontsource-variable/noto-sans-hebrew/wdth.css';
import './ui/style.css';
import { Game } from './game.js';
import { Audio } from './audio.js';
import { Input } from './input.js';
import { Hud, drawDash } from './ui/hud.js';
import { Touch } from './ui/touch.js';
import { Look } from './ui/look.js';
import { Menu, bestKey, lapsKey, MODES } from './ui/menu.js';
import { openTrailer } from './ui/trailer.js';
import { trackInfo, TRACKS } from './ui/info.js';
import { store, saveGhost, loadGhost } from './store.js';
import { online } from './online.js';
import { Music, MOODS, moodName } from './music.js';
import { CARS } from './core/specs.js';
import { CAMS } from './render/cameras.js';
import { isTouch } from './render/quality.js';
import { lie, side } from './ui/side.js';
import { sponsorsReady } from './render/sponsors.js';
import { Driver } from './core/ai.js';
import { fmtTime } from './core/math.js';
import { tr, num, lapsText, tname, applyLang } from './i18n.js';
import { NATIVE, ANDROID, native, feel } from './native.js';

applyLang();

const ui = document.getElementById('ui'), S = store.settings; document.documentElement.classList.toggle('is-touch', isTouch());
const el = (h) => { const t = document.createElement('template'); t.innerHTML = h.trim(); return t.content.firstChild; };
const load = el('<div class="load"><b>MIDBAR<i> GP</i></b><div class="bar"><i></i></div><span role="status">' + tr('Загрузка') + '</span></div>');
ui.append(load);
const prog = (p, s) => { load.querySelector('.bar i').style.transform = `scaleX(${p})`; load.querySelector('span').textContent = s; };
const fail = (e) => { console.error(e); load.className = 'load'; load.innerHTML = `<b>${tr('Не вышло')}</b><span>${/webgl/i.test(e?.message || '') ? NATIVE ? tr('Не удалось запустить 3D-графику. Закрой игру и открой её снова.') : tr('Браузер не дал доступ к 3D-графике (WebGL). Обнови браузер или включи аппаратное ускорение.') : tr('Не удалось загрузить трассу. Проверь соединение и попробуй ещё раз.')}</span><button class="btn" style="max-width:280px">${tr('Повторить')}</button>`; load.querySelector('button').onclick = () => location.reload(); };

let film = null, still = 0; // the trailer is on: the game under it is silent, and once it is ready it stops drawing
function trailer(sound) { if (film) return; still = 90; music.hidden(true); film = openTrailer(ui, { sound, done: () => { film = null; music.hidden(document.hidden); if (navigator.userActivation?.hasBeenActive) music.wake(); offline(); } }); store.seen.trailer = 1; store.save(); }
const runs = { prev: null }; // record before the current run
const recKey = () => online.pre + bestKey(S); let rank = null; // place in the rating after the last sent lap
let game, menu, hud, touch, audio = new Audio(), input, state = 'load', cfg = null, over = null, installEvt = null, stale = false, resT = 0;
const music = new Music(audio, S, (t) => { if (state === 'drive') calm() || hud.tune(t.name, moodName(S.music)); else redraw(); });
let began = 0; const calm = () => isTouch() && performance.now() - began < 12000; // on a phone nothing but the road at the start
const redraw = () => state === 'menu' && menu?.tab === 'set' && menu.render();
function setMood(m) { S.music = m; store.save(); music.mood(m); if (state === 'drive') hud.tune(moodName(m), m === 'off' ? '' : music.cur?.name || '', m === 'off'); }
for (const e of ['click', 'pointerup', 'keydown']) addEventListener(e, () => film || music.wake(), true);
addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); installEvt = e; if (state === 'menu') menu.render(); });
const sel = () => ({ track: S.track, layout: S.layout, reverse: S.reverse, time: S.time });

async function showWorld() { // serialised: the last selection wins
  if (game.loading) { stale = true; return; } load.classList.add('soft'); load.classList.remove('off'); prog(.02, tr('Загрузка трассы')); try { do { stale = false; await game.loadTrack(sel(), prog); } while (stale); } catch (e) { return fail(e); }
  if (state === 'menu') game.showroom(S.car, S.colors[S.car] || CARS[S.car].color); layoutShift(); requestAnimationFrame(() => requestAnimationFrame(() => load.classList.add('off')));
}
/** keep the car centred in the free part of the screen */
function layoutShift() { const p = document.querySelector('.panel'), r = p?.getBoundingClientRect(), o = game.rig.orbit; if (!r || !r.width) { o.shift = null; return; } const w = innerWidth, h = innerHeight, free = Math.max(r.left, w - r.right), side = r.left > w - r.right ? 1 : -1; /* the panel stands on the right in Hebrew */ o.shift = r.width > w * .9 ? [0, (h - r.top) / h / 2 - .035] : [side * (1 - free / w) / 2, h > 700 ? .06 : .04]; const fa = r.width > w * .9 ? w / r.top : free / h; o.r = Math.min(14, Math.max(6.2, 8.6 / fa)) * (r.width > w * .9 ? h / r.top * .74 : 1); }
async function toMenu() { state = 'menu'; over?.remove(); over = null; document.body.classList.remove('driving'); lie(false); hud.hide(); touch.hide(); input.enabled = false; audio.fade(0); audio.stop(); music.set('menu'); menu.show(true); game.showKey = null; await showWorld(); wake(false); }
let tiltNote = ''; const TILT_NO = tr('Телефон не дал доступ к датчику наклона, поэтому включены кнопки. Чтобы он спросил снова, закрой игру и открой её заново, выбери «Наклон» и ответь «Разрешить».'), TILT_MUTE = tr('Датчик наклона молчит, поэтому включены кнопки.');
function noTilt(msg) { S.touch = 'buttons'; store.save(); if (menu) menu.tilt = msg; if (state === 'drive') { touch.show('buttons', !S.assist.auto); hud.help(msg, 9000); } else tiltNote = msg; }
/** Safari on iPhone has no install prompt: the menu explains the way through «Поделиться» instead */
function iosInstall() { if (NATIVE) return ''; const ua = navigator.userAgent, ios = /iPhone|iPad|iPod/.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1); if (!ios || navigator.standalone || matchMedia('(display-mode: standalone)').matches) return ''; return /Safari\//.test(ua) ? 'safari' : 'inapp'; }
/** some browsers never answer */
const soon = (p) => Promise.race([p, new Promise((r) => setTimeout(r, 1500))]);
async function drive() {
  audio.init().then(() => state === 'drive' && audio.start(game.session)).catch(() => {}); audio.volume(S.vol); if (isTouch()) { if (S.touch === 'tilt' && !await input.enableTilt()) noTilt(TILT_NO); if (!NATIVE) try { await soon(document.documentElement.requestFullscreen?.({ navigationUI: 'hide' })); await soon(screen.orientation?.lock?.('landscape')); } catch { /* iPhone has neither, and the browsers inside other apps refuse: then side.js turns the game */ } /* the app fills the screen as it is, and asking for more there crashes it */ }
  while (game.loading) await new Promise((r) => setTimeout(r, 60)); over?.remove(); over = null; resT = 0;
  if (game.track.open && S.mode === 'race') S.mode = 'time'; runs.prev = store.best[recKey()]?.time ?? null; rank = null;
  cfg = { car: S.car, mode: S.mode, laps: S[lapsKey(game.track.length)], opponents: S.opponents, diff: S.diff, damage: S.damage, assist: { ...S.assist }, color: S.colors[S.car] || CARS[S.car].color, line: S.line, cam: S.cam, seed: Math.floor(Math.random() * 1e6) }; const s = game.start(cfg); game.showGhost = S.ghost; input.reset(); input.help = S.help; input.enabled = true; menu.show(false); hud.start(s, game.track, cfg); document.body.classList.add('driving'); lie(true); began = performance.now(); if (isTouch()) touch.show(S.touch, !S.assist.auto); state = 'drive'; audio.start(s); music.set('drive'); const had = music.cur; music.at(S.track); hud.el.querySelector('.mus').classList.toggle('no', !music.on); if (had && had === music.cur && music.on && !calm()) hud.tune(had.name, moodName(S.music)); if (isTouch() && S.touch === 'tilt') { input.tilt.seen = false; setTimeout(() => { if (state === 'drive' && game.session === s && S.touch === 'tilt' && !input.tilt.seen) noTilt(TILT_MUTE); }, 3000); }
  if (cfg.mode === 'time') { const g = await Promise.race([online.ghost(bestKey(S), game.track), new Promise((r) => setTimeout(r, 2500))]) || await loadGhost(recKey()); if (g && game.session === s && s.timers[0].lap === 0) s.setGhost(g); }
  if (!store.seen.help) { hud.help(isTouch() ? tr('Зелёные штрихи: газ, красные: тормоз') : tr('Газ и руль: стрелки или WASD. Тормоз: пробел или ↓. Ручник: левый ⌘ или X. Камера: C или 1–8, осмотреться: мышью. Вернуться на трассу: R. Починить: F. Звук: M. Музыка: T. Пауза: Esc.<br>Штрихи на асфальте подсказывают: на зелёных газ, на красных тормоз.'), isTouch() ? 5000 : 11000); store.seen.help = 1; store.save(); } if (tiltNote) { hud.help(tiltNote, 9000); tiltNote = ''; } wake(true);
}
let lock = null; async function wake(on) { if (NATIVE) return void native('awake', { on }).catch(() => {}); try { if (on) lock = await navigator.wakeLock?.request('screen'); else { lock?.release(); lock = null; } } catch { /* optional */ } }

function pause(v) { if (state !== (v ? 'drive' : 'pause')) return; if (v) { state = 'pause'; game.paused = true; audio.fade(0); music.set('pause'); input.enabled = false; over = sheetPause(); } else { over?.remove(); over = null; state = 'drive'; game.paused = false; audio.fade(1); music.set('drive'); input.reset(); input.enabled = true; } }
const sheet = (html, on) => { const o = el(`<div class="over"><div class="sheet" role="dialog" aria-modal="true">${html}</div></div>`); o.addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) { audio.cue('ui'); on(b.dataset, b); } }); ui.append(o); o.querySelector('.btn')?.focus({ preventScroll: true }); return o; };
function lapsTable(s) { const L = s.timers[0].laps; if (!L.length) return ''; const b = Math.min(...L.filter((l) => l.valid).map((l) => l.time)); return `<table class="res num"><tr><th>${tr('Круг')}</th><th>${tr('С1')}</th><th>${tr('С2')}</th><th>${tr('С3')}</th><th>${tr('Время')}</th></tr>${L.slice(-6).map((l, i) => `<tr class="${l.time === b ? 'best' : ''} ${l.valid ? '' : 'inv'}"><td>${Math.max(0, L.length - 6) + i + 1}</td>${l.sec.map((x) => `<td>${x ? x.toFixed(2) : '–'}</td>`).join('')}<td>${fmtTime(l.time)}${l.valid ? '' : ' ✕'}</td></tr>`).join('')}</table>`; }
function sheetPause() { const s = game.session; return sheet(`<h2>${tr('Пауза')}</h2><p class="sub">${tname(game.track.data)}, ${MODES[cfg.mode][0].toLowerCase()}</p>${cfg.mode === 'free' ? '' : lapsTable(s)}<h3>${tr('Музыка')}</h3><div class="chips">${MOODS.map(([m, l]) => `<button class="chip" data-mood="${m}" aria-pressed="${m === S.music}">${l}</button>`).join('')}</div><h3>${tr('Камера')}</h3><div class="chips">${CAMS.map((c) => `<button class="chip" data-cam="${c.id}" aria-pressed="${c.id === game.camId}">${tr(c.name)}</button>`).join('')}</div><div class="row" style="margin-top:18px;grid-template-columns:1fr"><button class="btn" data-a="resume">${tr('Продолжить')}</button></div><div class="row">${s.player.damage?.log.length && !(s.player.fix > 0) ? `<button class="btn alt" data-a="fix" style="grid-column:1/-1">${cfg.mode === 'race' ? tr('Починить машину, стоянка до 12 с') : tr('Починить машину, круг не засчитается')}</button>` : ''}<button class="btn alt" data-a="restart">${tr('Заново')}</button><button class="btn alt" data-a="menu">${tr('В меню')}</button></div>`, (d, b) => { if (d.mood) setMood(d.mood); if (d.cam) { game.setCam(d.cam); S.cam = d.cam; store.save(); } if (d.mood || d.cam) { b.parentNode.querySelectorAll('.chip').forEach((c) => c.setAttribute('aria-pressed', c === b)); } if (d.a === 'resume') pause(false); if (d.a === 'fix') { pause(false); repair(); } if (d.a === 'restart') drive(); if (d.a === 'menu') toMenu(); }); }
function stageResult() { const s = game.session, L = s.timers[0].laps.at(-1), k = store.best[recKey()], pb = runs.prev, d = pb ? L.time - pb : null; const sub = !L.valid ? tr('Заезд не засчитан: машина была за пределами дороги') : d == null ? tr('Первый зачётный заезд') : d < 0 ? tr('Новый рекорд, быстрее на {0} с', num(-d, 3)) : tr('До рекорда {0} с', num(d, 3));
  over = sheet(`<h2 class="num">${fmtTime(L.time)}</h2><p class="sub">${sub}</p><p class="rank" role="status">${rank || ''}</p><table class="res num"><tr><th>${tr('Участок 1')}</th><th>${tr('Участок 2')}</th><th>${tr('Участок 3')}</th><th>${tr('Рекорд')}</th></tr><tr class="me">${L.sec.map((x) => `<td>${x ? x.toFixed(2) : '–'}</td>`).join('')}<td>${k ? fmtTime(k.time) : '–'}</td></tr></table><div class="row"><button class="btn" data-a="again">${tr('Ещё раз')}</button><button class="btn alt" data-a="menu" style="min-height:58px">${tr('В меню')}</button></div>`, (b) => (b.a === 'again' ? drive() : toMenu())); }
function results() { if (state !== 'drive') return; state = 'result'; music.set('result'); input.enabled = false; touch.hide(); if (game.track.open) return stageResult(); const s = game.session, T = s.timers, P = s.position, w = T[s.order[0]].total ?? s.time; const row = (i, n) => { const t = T[i]; return `<tr class="${i ? '' : 'me'}"><td>${n + 1}</td><td>${tr(s.meta[i].name)}</td><td><span dir="ltr">${fmtTime(t.best)}</span></td><td>${t.finished ? `<span dir="ltr">${n ? '+' + (t.total - w).toFixed(3) : fmtTime(t.total)}</span>` : tr('едет')}</td></tr>`; };
  over = sheet(`<h2>${P === 1 ? tr('Победа!') : tr('Финиш, {0}-е место', P)}</h2><p class="sub">${tname(game.track.data)}, ${lapsText(cfg.laps)}</p><table class="res num"></table><div class="row"><button class="btn" data-a="again">${tr('Ещё раз')}</button><button class="btn alt" data-a="menu" style="min-height:58px">${tr('В меню')}</button></div>`, (d) => (d.a === 'again' ? drive() : toMenu())); const fill = () => { if (!over || state !== 'result') return; over.querySelector('.res').innerHTML = `<tr><th></th><th>${tr('Гонщик')}</th><th>${tr('Лучший круг')}</th><th>${tr('Итог')}</th></tr>${s.order.map(row).join('')}`; if (T.some((t) => !t.finished)) setTimeout(fill, 700); }; fill(); }

let loud = .8; // the volume to come back to after a mute
function act(a) {
  if (film) return;  if (a === 'pause') return pause(state === 'drive'); if (a === 'mute') { if (S.vol) loud = S.vol; S.vol = S.vol ? 0 : loud; store.save(); hud.sound(S.vol > 0); music.volume(); return audio.volume(S.vol); } if (a === 'mood') return setMood(MOODS[(MOODS.findIndex((m) => m[0] === S.music) + 1) % MOODS.length][0]); if (a === 'tune') began = 0; if (a === 'tune') return music.on ? music.next() : setMood('auto'); if (state !== 'drive') return; const c = game.session.player;
  if (a === 'up') c.controls.up = true; if (a === 'down') c.controls.down = true; if (a === 'recover') { game.session.recover(); game.rig.reset = true; } if (a === 'repair') repair(); if (a === 'restart') drive(); if (a === 'cam') cam(CAMS[(CAMS.findIndex((k) => k.id === game.camId) + 1) % CAMS.length].id); if (/^cam\d$/.test(a) && CAMS[a[3] - 1]) cam(CAMS[a[3] - 1].id); if (a === 'hud') hud.el.classList.toggle('bare'); if (a === 'line') { S.line = !S.line; store.save(); game.world.setLine(S.line, c.spec); } if (a === 'ghost') { S.ghost = !S.ghost; store.save(); game.showGhost = S.ghost; }
}
function cam(id) { game.setCam(id); S.cam = id; store.save(); hud.cams(id); }
function repair() { const D = game.session.player.damage, had = D?.log.length, t = game.session.repair(); if (!had) return; game.rig.reset = true; hud.toast(t ? tr('Ремонт') : tr('Машина целая'), t ? tr('{0} с на месте', t) : '', t ? '' : 'good', t ? 1600 : 1300); }
/** keep the recording of the best timed lap and put it into the rating */
async function sendLap(s, g) {
  const board = bestKey(S), k = recKey(), old = await loadGhost(k); if (old && old.time <= g.time) return; await saveGhost(k, g);
  if (!online.me) { if (!store.seen.rate) { store.seen.rate = 1; store.save(); setTimeout(() => state === 'drive' && hud.toast(tr('Есть рейтинг игроков'), NATIVE ? tr('вход в меню, вкладка «Рейтинг»') : tr('вход через Telegram в меню'), '', 3200), 3600); } return; }
  const r = (await online.sync())[board]; if (!r || game.session !== s) return; rank = r.ok ? tr('В рейтинге: {0}-е место из {1}', r.pos, r.total) : tr('Сервер не принял это время в рейтинг'); const p = over?.querySelector('.rank'); if (p) p.textContent = rank; else if (state === 'drive' && r.ok && !game.track.open) setTimeout(() => state === 'drive' && game.session === s && hud.toast(tr('Рейтинг'), tr('{0}-е место из {1}', r.pos, r.total), 'good', 2600), 2600);
}
function onEvent(e, s) {
  hud.event(e, s); if (e.type === 'light') audio.cue('light'); if (e.type === 'go') audio.cue('go'); if (e.type === 'invalid' && cfg.mode !== 'free') audio.cue('bad'); if (e.type === 'lap' && cfg.mode !== 'free') audio.cue(e.best ? 'best' : 'lap');
  if (e.type === 'lap' && e.valid && cfg.mode !== 'free') { const k = recKey(), b = store.best[k]; if (!b || e.time < b.time) { store.best[k] = { time: e.time, date: new Date().toISOString().slice(0, 10) }; store.save(); } } if (e.type === 'ghost' && cfg.mode === 'time') sendLap(s, { ...e.ghost, assist: cfg.assist });
  if (e.type === 'finish' && e.car === 0) { const p = s.position, L = s.timers[0].laps.at(-1); if (game.track.open) hud.toast(tr('Финиш!'), fmtTime(L.time), L.valid ? 'good' : 'bad', 2400); else hud.toast(tr('Финиш!'), tr('{0}-е место', p), p === 1 ? 'good' : '', 2400); audio.cue('best'); s.drivers[0] = new Driver(s.player, game.track, { skill: .8, seed: 5 }); s.player.assist.auto = true; game.setCam('tv'); resT = 2.6; }
}

/** Android's «Back»: pause, then on, from the results to the menu, from the menu out of the game */
if (ANDROID) globalThis.gpBack = () => { if (state === 'drive') pause(true); else if (state === 'pause') pause(false); else if (state === 'result') toMenu(); else native('leave').catch(() => {}); };
async function boot() {
  try {
    prog(.02, tr('Трассы')); await sponsorsReady; const info = Object.fromEntries((await Promise.all(TRACKS.map(trackInfo))).map((i) => [i.id, i])); if (!info[S.track]?.layouts[S.layout]) { S.track = info[S.track] ? S.track : 'motorcity'; S.layout = info[S.track].first; }
    game = new Game(document.getElementById('gl'), S.quality); input = new Input(act); hud = new Hud(ui, { act, cam, touch: isTouch }); hud.sound(S.vol > 0); new Look(document.getElementById('gl'), () => game.rig, () => state === 'drive' && !game.session.timers[0].finished || state === 'menu'); touch = new Touch(ui, input, act);
    menu = new Menu(ui, info, { go: drive, ui: () => audio.cue('ui'), volume: (v) => { audio.volume(v); hud.sound(v > 0); music.volume(); }, mood: setMood, place: (t) => music.at(t), playing: () => (music.on ? music.cur : null), tune: (id) => { music.pick(id); store.save(); menu.render(); }, quality: () => location.reload(), world: showWorld, car: () => { game.showroom(S.car, S.colors[S.car] || CARS[S.car].color); layoutShift(); }, touch: async (m) => { menu.tilt = tiltNote = ''; if (m === 'tilt' && !await input.enableTilt()) { noTilt(TILT_NO); tiltNote = ''; } menu.render(); }, trailer: () => trailer(true), iosInstall, copy: async () => { try { await navigator.clipboard.writeText(location.href); return true; } catch { return false; } }, canInstall: () => !!installEvt, install: async () => { installEvt?.prompt(); await installEvt?.userChoice; installEvt = null; menu.render(); } }); ui.append(load);
    side.change = () => game.resize(); game.onEvent = onEvent; game.control = (car, dt) => { if (!game.session.timers[0].finished) { input.update(car, dt); game.rig.back = !!input.look; const k = input.stick; if (k) { game.rig.free.idle = 0; game.rig.turn(k[0] * 2.6 * dt, k[1] * 1.6 * dt); } } }; game.drawDash = (m, s) => { if (game.rig.mode === 'cockpit') drawDash(m, s, performance.now()); }; online.change = () => state === 'menu' && menu.render(); const back = await online.finish(); if (back) menu.back(back); else online.refresh(); await showWorldFirst();
  } catch (e) { return fail(e); }
  addEventListener('resize', () => state === 'menu' && layoutShift()); document.addEventListener('visibilitychange', () => { music.hidden(document.hidden || !!film); if (document.hidden) pause(true); else if (state === 'drive') wake(true); });
  let last = performance.now(); const loop = (now) => { requestAnimationFrame(loop); const dt = Math.min(.25, (now - last) / 1000); last = now; if (window.gpHold || (film && !game.loading && still-- < 0)) return; tick(dt); }; requestAnimationFrame(loop);
}
async function showWorldFirst() { state = 'menu'; await showWorld(); }
function tick(dt) { if (state === 'pause') input.pad()?.fired.forEach(act); const adt = state === 'pause' ? 0 : dt; game.frame(adt); if (state === 'drive' || state === 'result') { hud.update(dt, game.rig.mode); audio.update(game.session, game.rig.cam, game.rig.mode); feel(game.session.player); if (resT > 0 && (resT -= dt) <= 0) results(); } }
// newcomers see the trailer once; an installed game is no first visit, and on iPhone it keeps a store of its own. midbargp.com/#trailer shows it to anyone
if (!NATIVE && (location.hash === '#trailer' || (import.meta.env.PROD && store.fresh && !matchMedia('(display-mode: standalone)').matches && !navigator.standalone))) trailer(false);
boot(); 
if (import.meta.env.DEV || __SHOT__) import('./dev.js').then((m) => m.install({ get menu() { return menu; }, get game() { return game; }, get state() { return state; }, get input() { return input; }, get audio() { return audio; }, music, get hud() { return hud; }, get touch() { return touch; }, tick, store, act, S, drive, toMenu, showWorld })).then(() => { if (__SHOT__) import('./shots.js').then((m) => m.run(window.gpDev)); });
/** the copy for playing without a network: 35 MB that must not fight the trailer for the line */
function offline() { if (!NATIVE && 'serviceWorker' in navigator && import.meta.env.PROD && !film && document.readyState === 'complete') navigator.serviceWorker.register('./sw.js').catch(() => {}); }
addEventListener('load', offline);
