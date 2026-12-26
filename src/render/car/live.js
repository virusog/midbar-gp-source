import * as THREE from 'three';
import { live } from './material.js';

/** Surroundings of the player's car as a cube map. full: whole scene, refreshed one face per frame;
 *  otherwise sky and hills plus a stand-in ground, taken once per track (phones). */
export class LiveEnv {
  constructor(renderer, full) {
    this.r = renderer; this.every = full; const n = full ? 256 : 128; this.rt = new THREE.WebGLCubeRenderTarget(n, { type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter }); this.cam = new THREE.CubeCamera(.4, 1500, this.rt); this.cam.coordinateSystem = renderer.coordinateSystem; this.cam.updateCoordinateSystem(); this.i = 0; this.p = new THREE.Vector3(); live.liveSize.value = n; live.liveK.value = 0;
    if (!full) { const g = new THREE.CircleGeometry(900, 48, 0, Math.PI * 2).rotateX(-Math.PI / 2); this.ground = new THREE.Mesh(g, new THREE.ShaderMaterial({ depthTest: false, depthWrite: false, uniforms: { a: { value: new THREE.Color() }, b: { value: new THREE.Color() } }, vertexShader: 'varying vec2 p; void main(){ p=position.xz; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }', fragmentShader: 'varying vec2 p; uniform vec3 a,b; void main(){ float r=length(p); gl_FragColor=vec4(mix(a,b,smoothstep(7.,11.,r+sin(atan(p.x,p.y)*5.)*1.5)),1.); }' })); this.ground.renderOrder = 50; this.ground.frustumCulled = false; }
  }
  reset() { this.i = 0; this.done = false; }
  face(world, at, hide) {
    const r = this.r, k = this.i % 6; if (k === 0 || !this.every) this.p.copy(at).y += .85; this.cam.position.copy(this.p); this.cam.updateMatrixWorld(true); const c = this.cam.children[k], vis = hide.map((o) => o.visible), au = r.shadowMap.autoUpdate; hide.forEach((o) => (o.visible = false)); r.shadowMap.autoUpdate = false; this.rt.texture.generateMipmaps = k === 5; const { liveCube: q, liveK: a } = live, cube = q.value, on = a.value; q.value = null; a.value = 0; /* rivals must not sample the map being drawn */ world.render(c, this.rt, k, this.ground ? this.lit(world) : null); q.value = cube; a.value = on; r.shadowMap.autoUpdate = au; r.setRenderTarget(null); hide.forEach((o, i) => (o.visible = vis[i]));
    if (++this.i >= 6) { live.liveCube.value = this.rt.texture; live.liveK.value = 1; this.done = true; }
  }
  lit(w) { const g = this.ground, T = w.time, u = g.material.uniforms, e = Math.max(.2, w.dir.y); g.position.set(this.p.x, this.p.y - .85, this.p.z); u.a.value.set(0x3a3a3b).multiplyScalar(e * T.sunI * .3 + T.amb * .4); u.b.value.set(0x9c8562).multiplyScalar(e * T.sunI * .3 + T.amb * .4); return g; }
  /** called once per frame before the main view */
  update(world, at, hide) { if (!this.done) for (let i = 0; i < (this.every ? 6 : 1); i++) this.face(world, at, hide); else if (this.every) this.face(world, at, hide); }
  full(m, g) { this.reset(); for (let i = 0; i < 6; i++) this.face(g.world, m.root.position, [m.root, g.fx.mesh, g.skids.mesh]); }
}
