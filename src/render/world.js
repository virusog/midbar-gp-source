import * as THREE from 'three';
import { Track } from '../core/track.js';
import { HeightGrid } from '../core/heightfield.js';
import { TIMES, sunDir, Sky } from './sky.js';
import { fieldTexture, tileFieldTexture, terrainMaterial, nearTerrain, ringTerrain } from './terrain.js';
import { roadMesh, kerbMesh, lineMesh } from './road.js';
import { vegetation, barriers, structures, windTime } from './props.js';
import { detailTextures } from './textures.js';
import { Stream, village, banks } from './stream.js';
import { city } from './city.js';
import { lake, roadside } from './galilee.js';
import { citySun } from './facade.js';
import { sponsorsReady } from './sponsors.js';
import { tr } from '../i18n.js';

const BASE = import.meta.env.BASE_URL + 'tracks/', cache = new Map(), tick = () => new Promise((r) => setTimeout(r, 0));
/** json + near relief: enough for physics and menu outlines */
export function trackData(id) { if (!cache.has(id)) cache.set(id, (async () => { const data = await (await fetch(`${BASE}${id}.json`)).json(); const [near, cover] = await Promise.all([data.near.file, data.near.cover].map((f) => f && fetch(BASE + f).then((r) => r.arrayBuffer()))); return { data, bufs: { near, cover } }; })().catch((e) => { cache.delete(id); throw e; })); return cache.get(id); }
const loadTex = (f) => new THREE.TextureLoader().loadAsync(BASE + f).then((t) => { t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t; });

export class World {
  constructor(renderer, q) {
    this.renderer = renderer; this.q = q; this.scene = new THREE.Scene(); this.far = new THREE.Scene(); this.sky = new Sky(renderer); this.far.add(this.sky.mesh); this.assets = new Map();
    this.sun = new THREE.DirectionalLight(0xffffff, 4); const s = this.sun; s.castShadow = true; s.shadow.mapSize.set(q.shadow, q.shadow); const R = q.shR, c = s.shadow.camera; c.left = c.bottom = -R; c.right = c.top = R; c.near = 10; c.far = 420; s.shadow.bias = -.00012; s.shadow.normalBias = .035; s.shadow.radius = 1.6; this.scene.add(s, s.target);
    this.sunFar = new THREE.DirectionalLight(0xffffff, 4); this.far.add(this.sunFar, this.sunFar.target); this.group = null; this.farGroup = null; this.camFar = new THREE.PerspectiveCamera(60, 1, 4, 42000); this.clock = 0;
  }
  async load({ track: id, layout, reverse, time }, prog = () => {}) { await sponsorsReady;
    const key = [id, layout, !!reverse, time].join(); if (this.key === key) { this.track.speed = null; return this.track; }
    prog(.05, tr('Рельеф и трасса')); const { data, bufs } = await trackData(id); await tick();
    const track = new Track(data, bufs, layout, reverse); await tick();
    prog(.2, tr('Спутниковая съёмка')); let A = this.assets.get(id); if (!A) { for (const [k, a] of this.assets) { a.midT.dispose(); a.farT.dispose(); a.nearT?.dispose(); this.assets.delete(k); } const bin = (f) => fetch(BASE + f).then((r) => r.arrayBuffer()); const [mid, far, midT, farT, nearT] = await Promise.all([bin(data.mid.file), bin(data.far.file), loadTex(data.mid.tex), loadTex(data.far.tex), data.near.tex ? loadTex(data.near.tex) : null]); A = { mid, far, midT, farT, nearT }; this.assets.set(id, A); }
    prog(.32, tr('Материалы поверхности')); await tick(); detailTextures(); await tick();
    this.clear(); const T = this.time = TIMES[time], g = this.group = new THREE.Group(), fg = this.farGroup = new THREE.Group(), q = this.q; track.midGrid = new HeightGrid(data.mid, A.mid);
    this.setTime(T);
    if (track.tiled) await this.#tiled(track, data, A, g, fg, prog); else {
    prog(.5, tr('Ландшафт')); await tick(); const N = data.near, M = data.mid, nb = { x0: N.x0 + 6, z0: N.z0 + 6, x1: -N.x0 - 6, z1: N.z0 + (N.nz - 1) * N.step - 6 }; nb.x1 = N.x0 + (N.nx - 1) * N.step - 6;
    fg.add(ringTerrain(track, data.far, A.far, A.farT, { x0: M.x0 + 130, z0: M.z0 + 130, x1: -M.x0 - 130, z1: -M.z0 - 130 }, 9, .004)); await tick(); fg.add(ringTerrain(track, data.mid, A.mid, A.midT, nb, .8, .03)); await tick();
    const field = this.field = fieldTexture(track.fields, T), tm = terrainMaterial(track, field, A.midT, T, q, A.nearT); tm.userData.uniforms.shR.value = q.shR * .9; g.add(nearTerrain(track, tm));
    prog(.66, tr('Асфальт и поребрики')); await tick(); const road = this.road = roadMesh(track); g.add(road, kerbMesh(track)); this.line = null;
    prog(.76, tr('Отбойники, паддок')); await tick(); g.add(data.look?.rail ? roadside(track, q) : barriers(track, q)); await tick(); const st = structures(track, q); this.lamps = st.userData.lamps; g.add(st);
    if (data.lake) { const w = lake(track); fg.add(w.far); if (w.near) g.add(w.near); } if (data.look?.village) { g.add(village(track, data.buildings.filter((b) => !b.far), .6)); fg.add(village(track, data.buildings.filter((b) => b.far), .6)); }
    prog(.88, tr('Растительность')); await tick(); g.add(vegetation(track, q)); }
    this.scene.add(g); this.far.add(fg); this.track = track; this.key = key; prog(.95, tr('Прогрев графики')); await tick(); return track;
  }
  /** long circuit: the hills around share the depth of the near scene, everything close follows the car */
  async #tiled(track, data, A, g, fg, prog) {
    const M = data.mid, q = this.q, T = this.time; track.grid.base = track.midGrid; prog(.45, tr('Ландшафт')); await tick();
    fg.add(ringTerrain(track, data.far, A.far, A.farT, { x0: M.x0 + 130, z0: M.z0 + 130, x1: -M.x0 - 130, z1: -M.z0 - 130 }, 9, .004)); const field = this.field = tileFieldTexture(track.fields, T), tm = terrainMaterial(track, field, A.midT, T, q, A.nearT); tm.userData.uniforms.shR.value = q.shR * .9; A.nearT.generateMipmaps = false; A.nearT.minFilter = THREE.LinearFilter; prog(.55, tr('Лес и отбойники')); await tick();
    this.stream = new Stream(track, q, tm, data.mid, A.mid, A.midT); g.add(this.stream.group); prog(.74, tr('Асфальт и поребрики')); await tick(); const road = this.road = roadMesh(track, T); road.material.userData.uniforms.shR.value = q.shR * .9; g.add(road, kerbMesh(track)); this.line = null; prog(.82, tr('Посёлки, трибуны')); await tick(); const st = structures(track, q); this.lamps = st.userData.lamps; const town = track.data.look?.city ? city(track, q) : null; g.add(st, town ? town.near : village(track), banks(track, q)); if (town) fg.add(town.far); prog(.9, tr('Деревья у трассы')); await tick(); const p = track.pointAt(track.startS - 14); this.stream.update(p, true);
  }
  setTime(T) {
    const d = this.dir = sunDir(T), env = this.sky.set(T); citySun.value.copy(d); for (const s of [this.scene, this.far]) { s.environment = env; s.environmentIntensity = T.amb * .9; s.fog = new THREE.FogExp2(T.fog, 5.6e-5 * T.fogD); } for (const l of [this.sun, this.sunFar]) { l.color.set(T.sun); l.intensity = T.sunI; } this.sunFar.position.copy(d).multiplyScalar(1000); this.renderer.toneMappingExposure = T.exposure * 1.16;
    // light space basis for texel snapping
    const up = new THREE.Vector3(0, 1, 0); this.lx = new THREE.Vector3().crossVectors(up, d).normalize(); this.ly = new THREE.Vector3().crossVectors(d, this.lx);
  }
  setLine(on, spec) { if (this.line) { this.group.remove(this.line); this.line.geometry.dispose(); this.line = null; } if (on) { this.prof = this.track.speedProfile(spec).v; this.line = lineMesh(this.track, this.prof); this.group.add(this.line); } }
  setLights(n) { this.lamps?.forEach((l, i) => l.material.color.setRGB(...(i < n ? [7, .25, .12] : [.03, .004, .004]))); }
  update(dt, focus, fwd) {
    this.clock += dt; windTime.value = this.clock; this.stream?.update(focus); const R = this.q.shR, tx = 2 * R / this.q.shadow, p = this._p ||= new THREE.Vector3(); p.copy(focus); if (fwd) p.addScaledVector(fwd, R * .5);
    const a = Math.round(p.dot(this.lx) / tx) * tx - p.dot(this.lx), b = Math.round(p.dot(this.ly) / tx) * tx - p.dot(this.ly); p.addScaledVector(this.lx, a).addScaledVector(this.ly, b); this.sun.target.position.copy(p); this.sun.position.copy(p).addScaledVector(this.dir, 200);
  }
  /** far landscape first, then clear depth: 42 km of view with centimetre precision nearby */
  render(cam, target = null, face = 0, stand = null) {
    const r = this.renderer, f = this.camFar; f.fov = cam.fov; f.aspect = cam.aspect; f.updateProjectionMatrix(); cam.updateMatrixWorld(); f.position.setFromMatrixPosition(cam.matrixWorld); f.quaternion.setFromRotationMatrix(cam.matrixWorld);
    r.setRenderTarget(target, face); r.autoClear = false; r.clear(); if (stand) { this.far.add(stand); r.render(this.far, f); this.far.remove(stand); return; } r.render(this.far, f); r.clearDepth(); r.render(this.scene, cam);
  }
  clear() { for (const g of [this.group, this.farGroup]) if (g) { g.parent?.remove(g); g.traverse((o) => { o.geometry?.dispose(); if (o.isInstancedMesh) o.dispose(); const m = o.material; if (m) { for (const k of ['map', 'alphaMap']) if (m[k] && !m[k].isDataTexture && g !== this.farGroup) m[k].dispose(); m.dispose(); } }); } this.field?.dispose(); this.stream?.dispose(); this.stream = null; this.group = this.farGroup = this.line = null; this.key = null; }
}
