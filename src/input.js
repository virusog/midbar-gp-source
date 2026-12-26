import { clamp, lerp } from './core/math.js';
import { side } from './ui/side.js';
const K = { up: ['ArrowUp', 'KeyW'], down: ['Space', 'ArrowDown', 'KeyS'], left: ['ArrowLeft', 'KeyA'], right: ['ArrowRight', 'KeyD'], hand: ['MetaLeft', 'KeyX'] };
const DRIVE = new Set(Object.values(K).flat());
/** keyboard, gamepad, touch and tilt merged into analogue controls */
export class Input {
  constructor(on) { this.keys = new Set(); this.doubt = new Set(); this.cmdUps = false; this.on = on; this.steer = 0; this.x = 0; this.thr = 0; this.brk = 0; this.touch = { steer: 0, thr: 0, brk: 0, hand: 0, active: false }; this.tilt = { on: false, v: 0, zero: null, seen: false }; this.mode = 'buttons'; this.sens = 1; this.help = true; this.gpPrev = []; this.enabled = false; this.device = 'keys';
    addEventListener('keydown', (e) => { const cmd = this.enabled && (e.code === 'MetaLeft' || this.keys.has('MetaLeft')); if (e.ctrlKey || e.altKey || (e.metaKey && !cmd)) return;
      if (cmd || (this.enabled && /^(Arrow|Space)/.test(e.code))) e.preventDefault(); // ⌘← would leave the page
      if (e.repeat) { if (this.enabled && DRIVE.has(e.code)) this.keys.add(e.code); return; } this.press(e.code); this.device = 'keys'; const a = { KeyC: 'cam', KeyR: 'recover', Escape: 'pause', KeyP: 'pause', KeyE: 'up', ShiftLeft: 'up', KeyQ: 'down', ControlLeft: 'down', KeyH: 'hud', KeyL: 'line', KeyG: 'ghost', KeyM: 'mute', KeyN: 'tune', KeyT: 'mood', KeyF: 'repair', Backspace: 'restart' }[e.code] || (/^Digit[1-9]$/.test(e.code) ? 'cam' + e.code[5] : 0); if (a) this.on(a); });
    addEventListener('keyup', (e) => { if (e.code === 'MetaLeft') this.releaseCmd(); else if (e.metaKey) this.cmdUps = true; this.keys.delete(e.code); this.doubt.delete(e.code); }); addEventListener('blur', () => { this.keys.clear(); this.doubt.clear(); });
    addEventListener('beforeunload', (e) => { if (this.enabled && this.keys.has('MetaLeft')) e.preventDefault(); }); // ⌘W with WASD: ask before closing
    // Steering is how far the right edge of the screen has dropped. Taken from the direction of "up" as the phone sees it,
    // so it reads the same whether the phone lies in the hands or is held upright like a wheel.
    this.onTilt = (e) => { if (e.beta == null || e.gamma == null) return; const o = side.on ? 90 : window.orientation ?? screen.orientation?.angle ?? 0, b = e.beta * Math.PI / 180, g = e.gamma * Math.PI / 180, flat = Math.cos(b) * Math.sin(g);
      const right = o === 90 ? Math.sin(b) : o === -90 || o === 270 ? -Math.sin(b) : o === 180 ? -flat : flat; this.tilt.v = Math.asin(clamp(right, -1, 1)) * 180 / Math.PI; this.tilt.seen = true; };
  }
  /** must be called from a tap on iOS */
  async enableTilt() { try { if (typeof DeviceOrientationEvent === 'undefined') return false; if (DeviceOrientationEvent.requestPermission) { if (await DeviceOrientationEvent.requestPermission() !== 'granted') return false; } if (!this.tilt.on) addEventListener('deviceorientation', this.onTilt); return (this.tilt.on = true); } catch { return false; } }
  press(code) {
    this.keys.add(code); this.doubt.delete(code);
    if (this.keys.has('MetaLeft') && !this.cmdUps) for (const [a, b] of [['left', 'right'], ['right', 'left']]) if (K[a].includes(code)) for (const k of K[b]) this.keys.delete(k); // countersteer: the last key wins
    if (K.down.includes(code)) for (const k of this.doubt) { this.keys.delete(k); this.doubt.delete(k); }
  }
  /** macOS may swallow keyup of other keys while ⌘ is down. Until this browser proves otherwise, forget steering and brake
   *  (auto-repeat brings a key that is still held right back); keep the throttle, but let the next braking cancel it. */
  releaseCmd() { if (this.cmdUps || !this.keys.has('MetaLeft')) return; for (const a of ['left', 'right', 'down']) for (const k of K[a]) this.keys.delete(k); for (const k of K.up) if (this.keys.has(k)) this.doubt.add(k); }
  has(a) { return K[a].some((k) => this.keys.has(k)); }
  pad() { const p = [...(navigator.getGamepads?.() || [])].find((g) => g && g.connected && g.buttons.length >= 8); if (!p) return null; const b = (i) => p.buttons[i]?.value || 0, prs = (i) => { const d = b(i) > .5, w = this.gpPrev[i]; this.gpPrev[i] = d; return d && !w; }; const act = { 5: 'up', 4: 'down', 0: 'up', 2: 'down', 3: 'cam', 9: 'pause', 8: 'recover', 13: 'repair' }; const fired = Object.entries(act).filter(([i]) => prs(+i)).map(([, a]) => a); let x = p.axes[0] || 0; const dz = .06; x = Math.abs(x) < dz ? 0 : (x - Math.sign(x) * dz) / (1 - dz); if (x || b(7) > .05 || b(6) > .05 || fired.length) this.device = 'pad'; return { x: Math.sign(x) * Math.abs(x) ** 1.5, t: b(7), b: b(6), hand: b(1), look: b(11) > .5, vx: p.axes[2] || 0, vy: p.axes[3] || 0, fired }; }
  /** called every frame before physics; menus poll it too */
  update(car, dt) {
    const g = this.pad(); if (g) for (const a of g.fired) this.on(a); this.stick = g && Math.hypot(g.vx, g.vy) > .15 ? [g.vx, g.vy] : null; if (!car) return; const c = car.controls, v = car.speed, spec = car.spec; let tS, thr, brk, hand = 0;
    if (g && this.device === 'pad') { tS = g.x; thr = g.t; brk = g.b; hand = g.hand; this.thr = thr; this.brk = brk; }
    else if (this.touch.active && this.device === 'touch') { const T = this.touch; if (this.mode === 'tilt' && this.tilt.on) { this.tilt.zero ??= 0; tS = clamp((this.tilt.v - this.tilt.zero) / 26, -1, 1); tS = Math.sign(tS) * Math.abs(tS) ** 1.2; } else if (this.mode === 'slider') { tS = Math.sign(T.steer) * Math.abs(T.steer) ** 1.35; } else { tS = T.steer; } const e = (k, to, up, dn) => (this[k] += clamp(to - this[k], -dn * dt, up * dt)); thr = e('thr', T.thr, 5, 9); brk = e('brk', T.brk, 5.5, 10); hand = T.hand; }
    else { tS = (this.has('right') ? 1 : 0) - (this.has('left') ? 1 : 0); const T = this.has('up') ? 1 : 0, B = this.has('down') ? 1 : 0; this.thr += clamp(T - this.thr, -9 * dt, 4.2 * dt); this.brk += clamp(B - this.brk, -10 * dt, 4.6 * dt); thr = this.thr; brk = this.brk; hand = this.has('hand') ? 1 : 0; }
    // Steering is asked for as front slip angle on top of the wheel's own castering direction: full input means
    // "as much grip as the front tyres have", so a key press never parks the wheels at full lock at 150 km/h.
    const digital = this.device === 'keys' || (this.device === 'touch' && this.mode === 'buttons'), sx = Math.sign(tS - this.x), back = tS === 0 || this.x * tS < 0; this.x += sx * Math.min(Math.abs(tS - this.x), dt * (digital ? (back ? 9 : lerp(4.4, 2.8, clamp(v / 40, 0, 1))) : 14));
    const R = car.R, w = car.w, vy = R[0] * car.v[0] + R[3] * car.v[1] + R[6] * car.v[2], yaw = -(R[1] * w[0] + R[4] * w[1] + R[7] * w[2]), vx = Math.max(car.vx, .1), ang = Math.atan2(vy + yaw * spec.a, Math.max(vx, 4)), rear = Math.abs(Math.atan2(vy - yaw * spec.b, Math.max(vx, 4))), ap = spec.tyre.ap[0], k = clamp((v - 4) / 6, 0, 1);
    const lock = Math.min(spec.steer.max, Math.atan(car.L * spec.tyre.mu * 9.81 / Math.max(9, v * v)) + ap * 1.1); let peak = ap * (digital ? .92 : 1.12); if (this.help && Math.sign(this.x) === Math.sign(yaw)) peak *= clamp(1.75 - rear / spec.tyre.ap[1] * .85, .25, 1); // rear on the limit: ask the front for less
    const cast = this.help ? 1 : digital ? .8 : 0, soft = this.x * peak + ang * cast, plain = this.x * lock; let d = lerp(plain, digital || this.help ? soft : plain, k) * this.sens; d = clamp(d, -spec.steer.max, spec.steer.max) / spec.steer.max;
    const r = digital ? 7 : 12; this.steer += clamp(d - this.steer, -r * dt, r * dt); c.steer = this.steer; c.throttle = thr; c.brake = brk; c.hand = hand; this.look = this.keys.has('KeyB') || g?.look || this.touch.look;
  }
  reset() { this.x = this.steer = this.thr = this.brk = 0; this.keys.clear(); this.doubt.clear(); Object.assign(this.touch, { steer: 0, thr: 0, brk: 0, hand: 0, look: false }); this.tilt.zero = null; }
}
