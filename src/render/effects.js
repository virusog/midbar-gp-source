import * as THREE from 'three';
import { softDot } from './textures.js';
import { clamp, lerp, rng } from '../core/math.js';

/** rubber and gravel tracks: ring buffer of quads laid on the ground */
export class Skids {
  constructor(max = 3600) {
    this.max = max; this.i = 0; const g = this.g = new THREE.BufferGeometry(); this.P = new Float32Array(max * 12); this.C = new Float32Array(max * 16); const I = new Uint32Array(max * 6); for (let k = 0; k < max; k++) I.set([k * 4, k * 4 + 2, k * 4 + 1, k * 4 + 1, k * 4 + 2, k * 4 + 3], k * 6);
    g.setAttribute('position', new THREE.BufferAttribute(this.P, 3).setUsage(THREE.DynamicDrawUsage)); g.setAttribute('color', new THREE.BufferAttribute(this.C, 4).setUsage(THREE.DynamicDrawUsage)); g.setIndex(new THREE.BufferAttribute(I, 1));
    this.mesh = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -16 })); this.mesh.frustumCulled = false; this.mesh.renderOrder = 3; this.last = new Map();
  }
  update(cars) { let dirty = false;
    for (const c of cars) for (const w of c.wheels) { const id = c.id * 4 + w.i, l = this.last.get(id), loose = w.type >= 2, sl = w.slip, a = w.fz < 100 ? 0 : loose ? clamp(c.speed / 6, 0, .42) : clamp((sl - .95) * .55, 0, .62) * clamp(w.vs / 3, 0, 1) * clamp(w.fz / w.load0, .3, 1.2); if (a < .02 || c.speed < .8) { if (l) this.last.delete(id); continue; }
      const x = w.cx, z = w.cz, y = c.track.grid.sample(x, z)[0] + .022; if (!l) { this.last.set(id, { x, y, z, a: 0, lx: null }); continue; } const dx = x - l.x, dz = z - l.z, d = Math.hypot(dx, dz); if (d < .28) continue; if (d > 6) { this.last.delete(id); continue; }
      const hw = c.spec.tyre.width * (loose ? .55 : .46), nx = -dz / d * hw, nz = dx / d * hw, k = this.i++ % this.max, P = this.P, C = this.C, col = loose ? [.17, .135, .1] : [.018, .018, .02], A = l.lx ? [l.lx, l.ly, l.lz, l.rx, l.ry, l.rz] : [l.x - nx, l.y, l.z - nz, l.x + nx, l.y, l.z + nz]; P.set([...A, x - nx, y, z - nz, x + nx, y, z + nz], k * 12); for (let q = 0; q < 4; q++) C.set([...col, q < 2 ? l.a : a], k * 16 + q * 4); Object.assign(l, { x, y, z, a, lx: x - nx, ly: y, lz: z - nz, rx: x + nx, ry: y, rz: z + nz }); dirty = true; }
    if (dirty) { this.g.attributes.position.needsUpdate = true; this.g.attributes.color.needsUpdate = true; } }
  clear() { this.P.fill(0); this.C.fill(0); this.last.clear(); this.g.attributes.position.needsUpdate = this.g.attributes.color.needsUpdate = true; }
}

/** tyre smoke, dust, gravel spray, sparks. One draw call. */
export class Particles {
  constructor(n) {
    this.n = n; this.k = 0; this.r = rng(9); const g = this.g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([-.5, -.5, 0, .5, -.5, 0, .5, .5, 0, -.5, .5, 0], 3)); g.setIndex([0, 1, 2, 0, 2, 3]); this.A = new Float32Array(n * 4); this.B = new Float32Array(n * 4); g.setAttribute('a', new THREE.InstancedBufferAttribute(this.A, 4).setUsage(THREE.DynamicDrawUsage)); g.setAttribute('b', new THREE.InstancedBufferAttribute(this.B, 4).setUsage(THREE.DynamicDrawUsage)); g.instanceCount = n;
    this.p = Array.from({ length: n }, () => ({ life: 0, x: 0, y: -999, z: 0, vx: 0, vy: 0, vz: 0, s: 0, gs: 0, a: 0, T: 1, kind: 0, rot: 0 })); this.u = { t: { value: softDot() }, lit: { value: new THREE.Color(1, 1, 1) }, amb: { value: new THREE.Color(.5, .5, .5) } };
    this.mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({ uniforms: this.u, transparent: true, depthWrite: false, vertexShader: `attribute vec4 a,b; varying vec2 vu; varying vec4 vb; void main(){ vu=uv2(position.xy); vb=b; float c=cos(b.w),s=sin(b.w); vec4 m=viewMatrix*vec4(a.xyz,1.); vec2 q=position.xy*a.w; m.xy+=mat2(c,s,-s,c)*q; m.z+=min(a.w*.4,.6); gl_Position=projectionMatrix*m; }`.replace('uv2(position.xy)', '(position.xy+.5)'), fragmentShader: `uniform sampler2D t; uniform vec3 lit,amb; varying vec2 vu; varying vec4 vb; void main(){ float k=texture2D(t,vu).a; float al=k*vb.x; if(al<.004) discard; vec3 c; if(vb.y<.5) c=vec3(.8,.8,.82)*(amb+lit*(.35+.4*vu.y)); else if(vb.y<1.5) c=vec3(.62,.5,.36)*(amb+lit*(.35+.45*vu.y)); else c=vec3(9.,4.2,1.1)*k; gl_FragColor=vec4(c,al);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
      }` })); this.mesh.frustumCulled = false; this.mesh.renderOrder = 9;
  }
  setTime(T) { this.u.lit.value.set(T.sun).multiplyScalar(T.sunI * .17); this.u.amb.value.set(T.mid).lerp(new THREE.Color(1, 1, 1), .4).multiplyScalar(T.amb * .55); }
  emit(x, y, z, vx, vy, vz, s, gs, a, T, kind) { const p = this.p[this.k++ % this.n]; p.x = x; p.y = y; p.z = z; p.vx = vx; p.vy = vy; p.vz = vz; p.s = s; p.gs = gs; p.a = a; p.T = p.life = T; p.kind = kind; p.rot = this.r() * 6.28; p.w = (this.r() - .5) * 1.2; }
  update(dt, cars, cam) { const r = this.r;
    for (const c of cars) { const near = cam ? Math.hypot(c.p[0] - cam.position.x, c.p[2] - cam.position.z) < 140 : true; if (!near) continue; for (const w of c.wheels) { if (w.fz < 50) continue; const J = (k) => (r() - .5) * k; if (w.type >= 2) { const v = c.speed, rate = clamp(v / 9 + w.vs * .25, 0, 4) * 26 * dt; if (v + w.vs > 2 && r() < rate) this.emit(w.cx + J(.3), w.cy + .12, w.cz + J(.3), c.v[0] * .28 + J(1.6), .8 + r() * 1.4, c.v[2] * .28 + J(1.6), .35 + r() * .3, 2.2 + v * .05, .3 + r() * .16, 1.1 + r() * 1.3, 1); } else { const k = clamp((w.slip - 1.5) * .5, 0, 1) * clamp((w.vs - 2.5) / 6, 0, 1); if (k > .03 && r() < k * 46 * dt) this.emit(w.cx + J(.2), w.cy + .1, w.cz + J(.2), c.v[0] * .2 + J(.9), .5 + r() * .7, c.v[2] * .2 + J(.9), .3 + r() * .2, 1.9, .1 + k * .24, .8 + r() * 1.1, 0); } }
      const D = c.damage; if (D && D.engine > .3 && c.we > 0) { const e = D.engine, R = c.R, z = D.rearEngine ? c.spec.b + .35 : -c.spec.a - .25; if (r() < (e - .2) * 34 * dt) { const x = (r() - .5) * .7; this.emit(c.p[0] + R[0] * x + R[2] * z, c.p[1] + .42 + R[5] * z, c.p[2] + R[6] * x + R[8] * z, c.v[0] * .55 + (r() - .5) * .8, .9 + r() * .9, c.v[2] * .55 + (r() - .5) * .8, .22 + r() * .2, 1.5 + e, .09 + e * .17, 1 + r() * 1.3, 0); } }
      if (D) for (const w of c.wheels) if (D.flat[w.i] && w.fz > 50 && c.speed > 5 && r() < dt * 26) this.emit(w.cx, w.cy + .06, w.cz, c.v[0] * .4 + (r() - .5) * 3, .6 + r() * 1.6, c.v[2] * .4 + (r() - .5) * 3, .05, 0, 1, .2 + r() * .3, 2);
      if ((c.scrape > .2 || c.wallHit > .4 && c.speed > 7) && r() < dt * 90) for (let i = 0; i < 3; i++) this.emit(c.p[0] + (r() - .5) * 1.8, c.p[1] - .25, c.p[2] + (r() - .5) * 1.8, c.v[0] * .5 + (r() - .5) * 5, 1 + r() * 2.4, c.v[2] * .5 + (r() - .5) * 5, .05, 0, 1, .3 + r() * .4, 2); }
    let i = 0; for (const p of this.p) { if (p.life > 0) { p.life -= dt; const d = Math.exp(-dt * (p.kind === 2 ? .4 : 1.7)); p.vx = p.vx * d + (p.kind === 2 ? 0 : 1.1 * dt); p.vz *= d; p.vy = p.kind === 2 ? p.vy - 9 * dt : p.vy * d; p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt; p.rot += p.w * dt; const u = 1 - p.life / p.T, k = i * 4; this.A[k] = p.x; this.A[k + 1] = p.y; this.A[k + 2] = p.z; this.A[k + 3] = p.s + p.gs * Math.sqrt(u); this.B[k] = p.life > 0 ? p.a * (p.kind === 2 ? 1 : Math.min(1, u * 9) * (1 - u) ** 1.4) : 0; this.B[k + 1] = p.kind; this.B[k + 3] = p.rot; i++; } } this.g.instanceCount = i; this.g.attributes.a.needsUpdate = this.g.attributes.b.needsUpdate = true; }
  clear() { this.p.forEach((p) => (p.life = 0)); this.g.instanceCount = 0; }
}

const V = new THREE.Vector3(), Q1 = new THREE.Quaternion(), Q2 = new THREE.Quaternion();
/** physics state (interpolated) → visual model */
export function poseCar(m, car, alpha, acc) {
  Q1.fromArray(car.pq); Q2.fromArray(car.q); m.root.quaternion.slerpQuaternions(Q1, Q2, alpha); m.root.position.set(lerp(car.pp[0], car.p[0], alpha), lerp(car.pp[1], car.p[1], alpha), lerp(car.pp[2], car.p[2], alpha)); V.set(0, -car.spec.cgH, 0).applyQuaternion(m.root.quaternion); m.root.position.add(V);
  car.wheels.forEach((w, i) => { const g = m.wheels[i]; g.group.position.set(w.x, w.y - w.len + car.spec.cgH, w.z); g.group.rotation.y = -w.steer; g.group.rotation.z = car.damage ? (i % 2 ? 1 : -1) * car.damage.wheel[i] * .085 : 0; g.spin.rotation.x = -(w.ang + w.spin * acc); const s = Math.abs(w.spin), b = clamp((s - 34) / 40, 0, 1); g.blur.visible = b > .02; g.blur.material.opacity = b * .8; g.spokes.visible = b < .98; g.glow = lerp(g.glow || 0, clamp(w.brakeT * s / 9e4, 0, 1), .02); g.disc.emissiveIntensity = g.glow > .35 ? (g.glow - .35) * 2.6 : 0; });
  m.steer.rotation.z = -car.controls.steer * 2.1; m.tail.emissiveIntensity = car.controls.brake > .05 ? 3.2 : .35; m.blob.visible = car.air < .05;
}
export function poseGhost(m, a) { Q1.set(a[3], a[4], a[5], a[6]); m.root.quaternion.copy(Q1); V.set(0, -m.spec.cgH, 0).applyQuaternion(Q1); m.root.position.set(a[0], a[1], a[2]).add(V); m.wheels.forEach((g, i) => { const s = m.spec, f = i < 2; g.group.position.set((i % 2 ? 1 : -1) * s.track[f ? 0 : 1] / 2, s.radius[f ? 0 : 1], f ? -s.a : s.b); }); }
/** translucent rival of yourself */
export function ghostify(m) { const mat = new THREE.MeshBasicMaterial({ color: 0x7fd6ff, transparent: true, opacity: .2, depthWrite: false, blending: THREE.AdditiveBlending }); m.root.traverse((o) => { if (o.isMesh) { o.material = mat; o.castShadow = false; o.receiveShadow = false; o.renderOrder = 7; } }); m.driver.visible = false; m.blob.visible = false; m.fade = (k) => { mat.opacity = .24 * k; m.root.visible = k > .02; }; return m; }
