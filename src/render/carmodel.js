import * as THREE from 'three';
import { canvasTex } from './textures.js';
import { Buf } from './car/geo.js';
import { SHAPE, Shell } from './car/shape.js';
import { livery } from './car/livery.js';
import { paintMaterial, materials } from './car/material.js';
import { buildBody } from './car/body.js';
import { buildCabin } from './car/cabin.js';
import { buildWheel } from './car/wheel.js';

let _b; const blobTex = () => (_b ||= canvasTex(128, 256, (g) => { const im = g.createImageData(128, 256); for (let y = 0; y < 256; y++) for (let x = 0; x < 128; x++) { const u = (x - 63.5) / 64 * 1.5, v = (y - 127.5) / 128 * 1.22, d = Math.hypot(Math.max(0, Math.abs(u) - .62), Math.max(0, Math.abs(v) - .72) * 2.2), a = Math.max(0, 1 - d / .5); im.data.set([0, 0, 0, 255 * a * a * (3 - 2 * a)], (y * 128 + x) * 4); } g.putImageData(im, 0, 0); }, { aniso: 1 }));

/** lod 2: player on a fast machine, 1: player on a phone or rivals on a fast machine, 0: rivals on a phone and the ghost */
export function buildCar(spec, { color = spec.color, no = 7, lod = 2, simple = false, texSize = 2048 } = {}) {
  const id = spec.id, sh = SHAPE[id], key = sh.fam || id, M = materials(), shell = new Shell(sh, spec, lod), L = spec.size[2], root = new THREE.Group(), body = new THREE.Group(); root.add(body);
  const tex = livery(shell, key, color, no, texSize, lod > 0), paint = paintMaterial(tex[0], tex[1], tex[2], tex[2] ? {} : { flake: 0 }), tail = new THREE.MeshStandardMaterial({ color: 0x4a0404, roughness: .3, emissive: 0xff0a03, emissiveIntensity: .35, side: THREE.DoubleSide });
  const B = { paint: new Buf(false), trim: new Buf(true, !lod), lens: new Buf(false), lensRed: new Buf(false), led: new Buf(false), tail: new Buf(false), glass: new Buf(false), screen: new Buf(false) };
  buildBody(shell, key, lod, B, color); const cab = buildCabin(shell, key, lod, B, color, simple), mesh = {}, crackIn = M.crackIn.clone(); crackIn.uniforms.map.value = tex[0]; crackIn.uniforms.cut.value = sh.cab ? 1 : 0; let glass = null;
  for (const [k, b] of Object.entries(B)) { if (!b.count) continue; const mat = k === 'paint' ? paint : k === 'tail' ? tail : M[k], o = new THREE.Mesh(b.build(), mat); o.castShadow = k === 'paint' || k === 'trim' && lod > 0; o.receiveShadow = !mat.transparent; if (mat.transparent) o.renderOrder = k === 'glass' || k === 'screen' ? 8 : 6; body.add(o); o.userData.parts = b.parts; mesh[k] = o; if (k === 'glass' || k === 'screen') glass = o; }
  body.add(cab.col, cab.ds, cab.driver);
  const wheels = [0, 1, 2, 3].map((i) => { const ax = i < 2 ? 0 : 1; return buildWheel(spec.radius[ax], spec.tyre.width * (ax && key === 'gt' ? 1.08 : 1), sh, i % 2 ? 1 : -1, lod, key === 'gt' || !!sh.slick, !ax); }); wheels.forEach((w) => root.add(w.group));
  const blob = new THREE.Mesh(new THREE.PlaneGeometry(spec.size[0] * 1.5, L * 1.22), new THREE.MeshBasicMaterial({ map: blobTex(), transparent: true, opacity: .72, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -6, polygonOffsetUnits: -30, color: 0x000000 })); blob.geometry.rotateX(-Math.PI / 2); blob.geometry.translate(0, 0, (spec.b - spec.a) / 2); blob.renderOrder = 4; root.add(blob);
  return { root, body, mesh, color, crackIn, wheels, steer: cab.steer, driver: cab.driver, tail, glass, disp: cab.disp, dispTex: cab.dispTex, blob, head: cab.head, hood: new THREE.Vector3(0, shell.C.yc(.3) + .16, shell.Zt(.3)), spec, dispose() { root.traverse((o) => o.geometry?.dispose()); tex.forEach((t) => t.dispose()); paint.dispose(); crackIn.dispose(); tail.dispose(); cab.dispTex.dispose(); wheels.forEach((w) => { w.disc.dispose(); w.blur.material.dispose(); }); } };
}
