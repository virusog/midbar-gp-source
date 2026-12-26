import { view } from './ui/side.js';
import * as THREE from 'three';
import { World } from './render/world.js';
import { Post } from './render/post.js';
import { CameraRig, CAMS } from './render/cameras.js';
import { Skids, Particles, poseCar, poseGhost, ghostify } from './render/effects.js';
import { buildCar } from './render/carmodel.js';
import { Wreck, Debris } from './render/damage.js';
import { LiveEnv } from './render/car/live.js';
import { TIERS, autoTier, softShadows } from './render/quality.js';
import { Session } from './core/session.js';
import { CARS } from './core/specs.js';
import { DT } from './core/car.js';
import { clamp } from './core/math.js';

/** owns renderer, world, cars and the running session; knows nothing about DOM widgets */
export class Game {
  constructor(canvas, tier) {
    this.tier = tier === 'auto' || !TIERS[tier] ? autoTier() : tier; const q = this.q = TIERS[this.tier];
    const r = this.renderer = new THREE.WebGLRenderer({ canvas, antialias: !q.post && q.msaa, powerPreference: 'high-performance', stencil: false }); r.shadowMap.enabled = true; r.shadowMap.type = softShadows() ? THREE.PCFShadowMap : THREE.BasicShadowMap; r.toneMapping = THREE.ACESFilmicToneMapping; r.info.autoReset = false;
    this.world = new World(r, q); this.rig = new CameraRig(); this.post = q.post ? new Post(r) : null; this.skids = new Skids(q.hi ? 4200 : 1800); this.fx = new Particles(q.particles); this.world.scene.add(this.skids.mesh, this.fx.mesh); this.debris = new Debris(this.world.scene, q.hi ? 90 : 40); this.wrecks = [];
    this.live = this.tier === 'low' ? null : new LiveEnv(r, q.post); this.models = []; this.ghost = null; this.session = null; this.paused = true; this.scale = 1; this.ft = 16; this.time = 0; this.onEvent = () => {}; this.control = null; this.resize();
    addEventListener('resize', () => this.resize());
  }
  resize() { const [w, h] = view(), pr = Math.min(devicePixelRatio || 1, this.q.pr) * this.scale; this.renderer.setPixelRatio(pr); this.renderer.setSize(w, h, false); this.post?.setSize(Math.floor(w * pr), Math.floor(h * pr)); this.rig.resize(w / h); }
  async loadTrack(sel, prog) { this.loading = true; try { const t = await this.world.load(sel, prog); this.fx.setTime(this.world.time); this.live?.reset(); this.track = t; this.rig.cam.far = t.tiled ? 9500 : 4000; return t; } finally { this.loading = false; } }
  dropModels() { this.wrecks = []; this.debris.clear(); for (const m of this.models) { this.world.scene.remove(m.root); m.dispose(); } if (this.ghost) { this.world.scene.remove(this.ghost.root); this.ghost.dispose(); } this.models = []; this.ghost = null; this.hidden = null; this.live?.reset(); this.skids.clear(); this.fx.clear(); }
  /** parked car under the orbiting menu camera */
  showroom(carId, color) { const k = [carId, color, this.world.key].join(); if (this.showKey === k && this.session?.show) return; this.showKey = k; this.dropModels(); const s = this.session = new Session(this.track, CARS[carId], { mode: 'free', color }); s.show = true; const p = this.track.pointAt(this.track.startS - 14, 0); s.player.place(p.x, p.z, p.tx, p.tz); s.player.assist.auto = false; /* otherwise the held brake selects reverse */ s.player.controls.brake = 1; for (let i = 0; i < 400; i++) s.player.step(DT); this.addModel(CARS[carId], { color, no: 7 }); this.world.setLine(false); this.world.setLights(0); this.world.road.material.userData.uniforms.grid.value = this.track.open ? 0 : 1; this.rig.set('orbit'); this.rig.orbit.az = Math.atan2(p.tx, p.tz) + .75; this.paused = false; }
  addModel(spec, o) { const m = buildCar(spec, { lod: this.q.car[0], texSize: this.q.tex, ...o }); this.world.scene.add(m.root); this.models.push(m); return m; }
  start(cfg) {
    this.dropModels(); this.showKey = null; const spec = CARS[cfg.car], s = this.session = new Session(this.track, spec, cfg); s.cars.forEach((c, i) => { const mt = s.meta[i]; const m = buildCar(spec, { color: mt.color, no: mt.no, lod: this.q.car[i ? 1 : 0], simple: i > 0, texSize: i ? 1024 : this.q.tex }); this.world.scene.add(m.root); this.models.push(m); });
    if (s.player.damage) this.wrecks = s.cars.map((c, i) => new Wreck(this.models[i], c, this.debris));
    if (cfg.mode !== 'race') { this.ghost = ghostify(buildCar(spec, { lod: 0, simple: true, texSize: 64 })); this.ghost.root.visible = false; this.world.scene.add(this.ghost.root); } this.gp = new Float32Array(7); this.world.setLine(cfg.line, spec); this.world.setLights(0); this.world.road.material.userData.uniforms.grid.value = cfg.mode === 'race' ? 1 : 0; this.setCam(cfg.cam || 'chase'); this.paused = false; this.goT = 0; return s;
  }
  setCam(id) { this.rig.set(id); this.camId = id; }
  nextCam() { const i = CAMS.findIndex((c) => c.id === this.camId); this.setCam(CAMS[(i + 1) % CAMS.length].id); return this.camId; }
  step(dt) {
    const s = this.session; if (!s) return; if (!this.paused && !s.show) { this.control?.(s.player, dt); s.update(dt); for (const e of s.events.splice(0)) { if (e.type === 'light') this.world.setLights(e.n); if (e.type === 'go') { this.world.setLights(0); } this.onEvent(e, s); } this.skids.update(s.cars); this.fx.update(dt, s.cars, this.rig.cam); for (const w of this.wrecks) w.update(); this.debris.update(dt); }
    const al = s.show ? 1 : s.alpha; s.cars.forEach((c, i) => poseCar(this.models[i], c, al, s.acc)); const m = this.models[0], md = this.rig.mode, inn = md === 'cockpit'; m.driver.visible = !inn; if (m.glass) { const D = s.player.damage, ck = inn && !!D && D.glass > .05; m.glassMat ||= m.glass.material; m.glass.material = inn ? m.crackIn : m.glassMat; m.glass.visible = !inn || ck; } if (this.ghost) { const ok = this.showGhost !== false && s.ghostPose(this.gp); this.ghost.root.visible = ok; if (ok) { poseGhost(this.ghost, this.gp); this.ghost.fade(clamp((Math.hypot(this.gp[0] - s.player.p[0], this.gp[2] - s.player.p[2]) - 2.4) / 5, 0, 1)); } }
    this.rig.update(dt, s.player, m, this.track); if (this.world.line) this.world.line.userData.update(s.player.loc.i, s.player.speed); this.drawDash?.(m, s); s.cars.forEach((c) => { if (!this.paused) c.impact *= Math.exp(-dt * 8); });
    this.focus ||= new THREE.Vector3(); this.fw ||= new THREE.Vector3(); this.focus.copy(m.root.position); this.fw.set(0, 0, -1).applyQuaternion(this.rig.cam.quaternion); this.world.update(dt, this.focus, s.show || this.rig.mode === 'tv' ? null : this.fw);
  }
  render() { if (!this.session || this.loading) return; const r = this.renderer; r.info.reset(); if (this.live && this.models[0]) this.live.update(this.world, this.models[0].root.position, this.hidden ||= [this.fx.mesh, this.skids.mesh, this.debris.mesh, this.models[0].root]); const s = this.session, sp = s.player.speed, m = this.rig.mode; if (this.post) this.post.render(this.world, this.rig.cam, { speed: s.show || m === 'tv' ? 0 : clamp((sp - 22) / 50, 0, 1), hit: 0, time: this.time }); else this.world.render(this.rig.cam); }
  frame(dt) { this.time += dt; this.adapt(); this.step(Math.min(dt, .1)); this.render(); }
  /** dynamic resolution: hold the display's frame rate */
  adapt() {
    // mean of a window in real time, without its longest frame: a lone hitch says nothing, and a phone that cannot keep up delivers short and very long frames in turn
    const now = performance.now(), W = this.win; if (document.hidden || this.loading || !W) { this.win = document.hidden || this.loading ? null : { t: now, last: now, n: 0, max: 0 }; return; }
    W.max = Math.max(W.max, now - W.last); W.last = now; W.n++; if (now - W.t < 1800 || W.n < 4) return; this.ft = (now - W.t - W.max) / (W.n - 1); this.win = { t: now, last: now, n: 0, max: 0 }; const old = this.scale, p = this.probe;
    // Low Power Mode caps the display at 30 Hz: if fewer pixels did not help three times, resolution is not the limit, so give it back
    if (p && this.scale < p.scale) { if (this.ft < 100 && this.ft > p.ft * .93) { if (++p.n >= 3) { this.scale = p.scale; this.probe = null; this.floor = this.ft * 1.12; } } else this.probe = null; }
    if (this.scale <= old && this.ft > Math.max(21, this.floor || 0) && this.scale > .55) { this.probe ||= { scale: this.scale, ft: this.ft, n: 0 }; this.scale = Math.max(.55, this.scale * (this.ft > 60 ? .7 : .87)); }
    else if (this.ft < 17.2 && this.scale < 1 && (this.good = (this.good || 0) + 1) > 6) { this.scale = Math.min(1, this.scale * 1.08); this.good = 0; this.floor = 0; }
    if (old !== this.scale) this.resize();
  }
}
