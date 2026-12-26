import * as THREE from 'three';
import { detailTextures } from './textures.js';
import { KERB_W } from '../core/track.js';
import { smooth, lerp } from '../core/math.js';
import { canvasTex } from './textures.js';
import { woodShade } from './terrain.js';
import { CARS } from '../core/specs.js';

const KERB = { pezael: [0xf2f0e8, 0x1c6fa3], arad: [0xf2f0e8, 0xc92a1f], motorcity: [0xf2f0e8, 0x1d7a55] };
const at = (t, i, lat) => [t.x[i] - t.tz[i] * lat, t.z[i] + t.tx[i] * lat];

/** race surface: own shader with rubbered line, braking marks, paint */
export function roadMesh(t, time) {
  const n = t.n, C = 10, P = [], Q = [], A = [], B = [], H = [], I = [], shade = t.tiled ? woodShade(t.fields, time) : null, prof = t.speedProfile(CARS.gt).v, brk = new Float64Array(n);
  for (let i = 0; i < n; i++) { const j = t.w(i + 3); brk[i] = Math.max(0, Math.min(1, (prof[i] ** 2 - prof[j] ** 2) / (2 * 3 * t.ds) / 11)); }
  const last = t.open ? n - 1 : n;
  for (let i = 0; i <= last; i++) { const k = i % n, s = i === n ? t.length : t.s[k], w = t.hw[k] + .16; let b = 0; for (let q = -3; q <= 3; q++) b += brk[t.w(k + q)] / 7;
    for (let c = 0; c <= C; c++) { const lat = lerp(-w, w, c / C), [x, z] = at(t, k, lat), g = t.grid.sample(x, z), l = 1 / Math.hypot(g[1], 1, g[2]); if (shade) H.push(shade(x, z)); P.push(x, g[0] + .012, z); Q.push(-g[1] * l, l, -g[2] * l); A.push(lat, s); B.push(t.line[k], t.hw[k], b, Math.min(1, Math.abs(t.lk[k]) * 45)); if (i < last && c < C) { const a = i * (C + 1) + c; I.push(a, a + 1, a + C + 1, a + 1, a + C + 2, a + C + 1); } } }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(Q, 3)); g.setAttribute('aS', new THREE.Float32BufferAttribute(A, 2)); g.setAttribute('aL', new THREE.Float32BufferAttribute(B, 4)); if (shade) g.setAttribute('aH', new THREE.Float32BufferAttribute(H, 1)); g.setIndex(I);
  const D = detailTextures(), m = new THREE.MeshStandardMaterial({ roughness: .85, envMapIntensity: .7, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -8 }); const U = m.userData.uniforms = { tA: { value: D.asphalt.map }, tAn: { value: D.asphalt.normal }, len: { value: t.length }, grid: { value: 0 }, stage: { value: t.open ? 1 : 0 }, ends: { value: new THREE.Vector2(t.startS, t.finishS) }, shR: { value: 70 }, green: { value: t.data.look?.green || 0 }, lines: { value: t.data.look?.lines || 0 }, nord: { value: t.names.length > 20 ? 1 : 0 }, conc: { value: [0, 1].map((i) => { const c = t.layout.conc?.[i]; return c ? new THREE.Vector3(t.reverse ? t.length - c[1] : c[0], t.reverse ? t.length - c[0] : c[1], t.reverse ? -c[2] : c[2]) : new THREE.Vector3(-9, -9, 1); }) }, tW: { value: t.names.length > 20 ? graffiti() : null } }; if (t.names.length > 20) m.defines = { ...m.defines, NORD: '' };
  m.onBeforeCompile = (s) => { Object.assign(s.uniforms, U);
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec2 aS; attribute vec4 aL; attribute float aH; varying float vH; varying vec2 vS; varying vec4 vL; varying vec3 vW; varying vec3 vWN;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvS=aS; vL=aL; vH=aH; vW=position; vWN=normal;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
      varying vec2 vS; varying vec4 vL; varying vec3 vW; varying vec3 vWN; uniform sampler2D tA,tAn; uniform float len,grid,stage,green,shR,lines; uniform vec2 ends; uniform vec3 conc[2]; uniform sampler2D tW; varying float vH; vec3 gN; float gR;
      float hh(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);} float vn(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(hh(i),hh(i+vec2(1,0)),f.x),mix(hh(i+vec2(0,1)),hh(i+vec2(1,1)),f.x),f.y);}
      float fb3(vec2 p){return vn(p)*.55+vn(p*2.13+7.)*.3+vn(p*4.7+3.)*.15;} float box(vec2 p, vec2 c, vec2 h){ vec2 d=abs(p-c)-h; vec2 w=fwidth(p)*.75+.004; return (1.-smoothstep(-w.x,w.x,d.x))*(1.-smoothstep(-w.y,w.y,d.y)); }`)
      .replace('#include <map_fragment>', `
      vec2 P=vW.xz; float dist=length(vViewPosition), far=smoothstep(25.,170.,dist), n1=fb3(P*.05), n2=fb3(P*.4), n3=vn(P*3.1);
      vec3 a1=texture2D(tA,P*.72).rgb, a2=texture2D(tA,mat2(.8,.6,-.6,.8)*P*.19).rgb; vec3 a=mix(a1,a2,.3)/.17; vec3 col=mix(vec3(.112,.111,.113),vec3(.084,.085,.09),smoothstep(.3,.75,n1))*mix(a,vec3(1.),far*.6);
      // resurfaced patches and sealed cracks
      float pid=floor(vS.y/37.); float pk=hh(vec2(pid,3.)); if(pk>.8){ float c=(hh(vec2(pid,9.))-.5)*vL.y; col*=1.-.24*box(vec2(vS.x,mod(vS.y,37.)),vec2(c,18.),vec2(1.7,4.+9.*hh(vec2(pid,5.)))); }
      float cr=abs(vS.x-(vn(vec2(vS.y*.13,4.))-.5)*1.3); col*=1.-.32*(1.-smoothstep(.012,.05+dist*.0006,cr))*step(.45,vn(vec2(vS.y*.02,8.)))*(1.-far);
      #ifdef NORD
      { float sg=floor(vS.y/170.+.4*vn(vec2(vS.y*.004,2.))); col*=mix(.86,1.42,hh(vec2(sg,17.)))*vec3(1.02,1.,.97); }
      #endif
      // rubbered line, braking streaks, marbles
      float d=vS.x-vL.x, st=vn(vec2(vS.x*7.,vS.y*.05)), wear=.38+.42*vL.z+.3*vL.w; float rub=exp(-d*d/3.4)*wear*(.72+.45*st);
      float tl=exp(-pow(abs(d)-.76,2.)*26.); rub+=tl*vL.z*.55*smoothstep(.38,.75,vn(vec2(vS.x*2.2,vS.y*.022)));
      rub*=1.-.55*stage; col=mix(col,col*vec3(1.42,1.34,1.22),stage*(.8-.55*lines)); col*=1.-clamp(rub,0.,.86)*.66; float dust=smoothstep(vL.y-1.7,vL.y+.1,abs(vS.x)+(n2-.5)*1.5); col=mix(col,mix(vec3(.31,.265,.205),vec3(.15,.14,.115),green)*(.7+.5*n3),dust*.5+(.05+.1*n2)*(1.-clamp(rub*2.,0.,1.)));
      #ifdef NORD
      for(int i=0;i<2;i++){ vec3 k=conc[i]; float a=smoothstep(k.x-1.,k.x+1.,vS.y)*(1.-smoothstep(k.y-1.,k.y+1.,vS.y))*smoothstep(-.06,.06,vS.x*k.z-.25); if(a>0.){ float j=min(abs(fract(vS.y/4.8)-.5)*4.8,9.); float jt=1.-smoothstep(.02,.07+dist*.0008,2.4-j); col=mix(col,vec3(.27,.262,.245)*(.78+.45*n2)*mix(a1/.17,vec3(1.),.6)*(1.-.45*jt)*(1.-.3*clamp(rub,0.,1.)),a); } }
      { float c=floor(vS.y/11.), h=hh(vec2(c,41.)); if(h>.42&&vS.y>1350.&&vS.y<17500.){ vec2 q=vec2((vS.x-(hh(vec2(c,7.))-.5)*2.6)/4.8+.5,(vS.y-c*11.-3.4)/2.5); if(q.x>0.&&q.x<1.&&q.y>0.&&q.y<1.){ float w=floor(hh(vec2(c,23.))*8.); vec2 s=vec2(9.6,10.); float a=textureGrad(tW,(vec2(mod(w,2.),floor(w*.5))+q)/vec2(2.,4.),dFdx(vS)/s,dFdy(vS)/s).a; col=mix(col,vec3(.62,.61,.58),a*smoothstep(.22,.6,n3*.5+n2*.5)*.72); } } }
      #endif
      // paint
      float e=abs(vS.x), wr=smoothstep(.2,.55,n3*.4+n2*.6+.12); float paint=box(vec2(e,0.),vec2(vL.y-.21,0.),vec2(.07,9.))*wr*(1.-.72*stage)*(1.-lines); float yel=0.;
      if(lines>.5){ yel=box(vec2(e,0.),vec2(vL.y-.42,0.),vec2(.065,9.))*(.35+.65*wr); paint=max(yel,box(vec2(e,0.),vec2(0.),vec2(.055,9.))*(.3+.7*wr)); }
      float s=vS.y>len*.5?vS.y-len:vS.y; if(stage>.5) s=abs(vS.y-ends.x)<abs(vS.y-ends.y)?vS.y-ends.x:vS.y-ends.y; if(abs(s)<.62&&e<vL.y-.1){ vec2 c=floor(vec2(vS.x/.4,(s+.6)/.4)); paint=max(paint,mod(c.x+c.y,2.)*box(vec2(0.,s),vec2(0.),vec2(9.,.6))); col=mix(col,vec3(.03),.7*box(vec2(0.,s),vec2(0.),vec2(9.,.6))); }
      if(grid>.5&&s<-4.&&s>-66.){ float k=floor((-s-4.)/8.); float side=mod(k,2.)>.5?1.:-1.; float cy=-(k*8.+6.)+2.55, cx=side*min(2.6,vL.y*.45); paint=max(paint,box(vec2(vS.x,s),vec2(cx,cy),vec2(1.15,.07))+box(vec2(vS.x,s),vec2(cx-1.1,cy-.5),vec2(.06,.55))+box(vec2(vS.x,s),vec2(cx+1.1,cy-.5),vec2(.06,.55))); }
      col=mix(col,mix(vec3(.72,.71,.68),vec3(.78,.50,.06),step(.02,yel))*(.8+.25*n3),clamp(paint,0.,1.)*.88);
      col*=1.-vH*.62*smoothstep(shR*.8,shR*1.1,dist);
      diffuseColor.rgb=col; gR=mix(.88,.6,clamp(rub,0.,1.)*.75); gR=mix(gR,.96,dust*.6); vec3 t=mix(texture2D(tAn,P*.72).rgb,vec3(.5,.5,1.),far)*2.-1.; t.xy*=.75*(1.-paint*.6); vec3 wn=normalize(vWN); gN=normalize(vec3(wn.x*t.z+t.x,wn.y*t.z,wn.z*t.z+t.y));`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor=gR;').replace('#include <normal_fragment_maps>', 'normal=normalize((viewMatrix*vec4(gN,0.)).xyz);'); };
  return pieces(g, m, 1, C * 6 * 128);
}
/** one mesh, or for a long circuit many short ones sharing the buffers, so that what is out of sight is not drawn */
function pieces(g, m, order, step) {
  const I = g.index, N = I.count, whole = N < step * 14, grp = new THREE.Group(); grp.material = m; for (let a = 0; a < N; a += whole ? N : step) { const h = whole ? g : new THREE.BufferGeometry(); if (!whole) { for (const k in g.attributes) h.setAttribute(k, g.attributes[k]); h.setIndex(I); h.setDrawRange(a, Math.min(step, N - a)); const P = g.attributes.position, b = new THREE.Box3(), v = new THREE.Vector3(); for (let i = a; i < Math.min(N, a + step); i += 3) b.expandByPoint(v.fromBufferAttribute(P, I.getX(i))); h.boundingSphere = b.getBoundingSphere(new THREE.Sphere()); h.boundingSphere.radius += 3; h.boundingBox = b; } const o = new THREE.Mesh(h, m); o.receiveShadow = true; o.renderOrder = order; o.matrixAutoUpdate = false; grp.add(o); } if (whole) { const o = grp.children[0] || new THREE.Mesh(g, m); o.removeFromParent(); return o; } return grp;
}
/** what fans leave on the Nordschleife with white paint */
function graffiti() { const T = ['VOLLGAS', 'EIFEL', 'NUR MUT!', '♥ RING ♥', 'MIDBAR GP', 'GRÜNE HÖLLE', 'FLAT OUT', '20,8 km']; return canvasTex(1024, 1024, (g) => { g.clearRect(0, 0, 1024, 1024); g.fillStyle = g.strokeStyle = '#fff'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineJoin = 'round'; T.forEach((s, i) => { const x = (i % 2) * 512, y = (3 - (i >> 1)) * 256; g.save(); g.beginPath(); g.rect(x + 4, y + 4, 504, 248); g.clip(); g.translate(x + 256, y + 128); g.rotate((i % 3 - 1) * .07); const f = Math.min(200, 760 / s.length); g.font = `700 ${f}px "Marker Felt","Comic Sans MS",Arial`; g.scale(1, 1.5); g.fillText(s, 0, 0); g.restore(); }); }); }

export function kerbMesh(t) {
  if (t.data.look?.stage) return new THREE.Group(); const kc = t.data.look?.kerb || KERB[t.id];
  const P = [], N = [], C = [], I = [], cA = new THREE.Color(kc[0]), cB = new THREE.Color(kc[1]), prof = [[-.05, 0], [.06, .004], [.36, .036], [.75, .044], [1.03, .043], [KERB_W, .016], [KERB_W + .12, -.09]];
  const sub = 2; // two stripes per 2 m sample
  for (let side = 0; side < 2; side++) { const sg = side ? 1 : -1, K = t.kerb[side];
    for (let i = 0; i < t.n; i++) { const j = t.w(i + 1); if (!K[i] && !K[j]) continue;
      for (let q = 0; q < sub; q++) { const col = (i * sub + q) & 1 ? cA : cB, base = P.length / 3; for (let e = 0; e < 2; e++) { const u = (q + e) / sub, k = lerp(K[i], K[j], u), hw = lerp(t.hw[i], t.hw[j], u); for (const [o, h] of prof) { const a = at(t, i, sg * (hw + o)), b = at(t, j, sg * (hw + o)), x = lerp(a[0], b[0], u), z = lerp(a[1], b[1], u), g = t.grid.sample(x, z); P.push(x, g[0] + .014 + (h < 0 ? h : h * k), z); const tilt = o < .4 ? -.11 * sg : o > 1 ? .3 * sg : 0; let nx = -g[1] - t.tz[i] * tilt, nz = -g[2] + t.tx[i] * tilt; const l = 1 / Math.hypot(nx, 1, nz); N.push(nx * l, l, nz * l); const w = .84 + .16 * Math.sin(i * 12.9 + o * 40); C.push(col.r * w, col.g * w, col.b * w); } }
        for (let p = 0; p < prof.length - 1; p++) { const a = base + p, b = base + prof.length + p; if (sg > 0) I.push(a, a + 1, b, a + 1, b + 1, b); else I.push(a, b, a + 1, a + 1, b, b + 1); } } } }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(C, 3)); g.setIndex(I);
  const D = detailTextures(), m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .62, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -10, envMapIntensity: .7 });
  m.onBeforeCompile = (s) => { s.uniforms.tA = { value: D.asphalt.map }; s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vW;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvW=position;'); s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vW; uniform sampler2D tA;').replace('#include <color_fragment>', '#include <color_fragment>\n float gr=texture2D(tA,vW.xz*.55).r/.17, g2=texture2D(tA,vW.xz*.06).r/.17; diffuseColor.rgb*=.62+.3*gr; diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.075),clamp((g2-.86)*1.5,0.,.62)); diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.33,.28,.21),.13);'); };
  return pieces(g, m, 2, 72 * 128);
}

/** optional driving aid: coloured dashes along the racing line (green accelerate, red brake) */
export function lineMesh(t, prof) {
  const P = [], C = [], I = [], n = t.n, c = new THREE.Color();
  for (let i = 0; i < n; i++) { const j = t.w(i + 1), b = P.length / 3; for (const k of [i, j]) for (const s of [-.16, .16]) { const [x, z] = at(t, k, t.line[k] + s); P.push(x, t.grid.sample(x, z)[0] + .035, z); C.push(0, 0, 0); } if (i % 2 === 0) I.push(b, b + 1, b + 2, b + 1, b + 3, b + 2); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(C, 3)); g.setIndex(I);
  const m = new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: .72, blending: THREE.AdditiveBlending, polygonOffset: true, polygonOffsetFactor: -5, polygonOffsetUnits: -20, depthWrite: false }), mesh = new THREE.Mesh(g, m); mesh.renderOrder = 3; mesh.frustumCulled = false;
  mesh.userData.update = (idx, v) => { const a = g.attributes.color; a.clearUpdateRanges(); { const i0 = t.w(idx - 14), c = 106; a.addUpdateRange(i0 * 12, Math.min(c, n - i0) * 12); if (i0 + c > n) a.addUpdateRange(0, (i0 + c - n) * 12); } for (let q = -14; q < 0; q++) for (let e = 0; e < 4; e++) a.setXYZ(t.w(idx + q) * 4 + e, 0, 0, 0); for (let q = 0; q < 90; q++) { if (t.open && idx + q >= n) break; const i = (idx + q) % n, over = v - prof[i] * .97; const need = over > 0 ? (v * v - (prof[i] * .97) ** 2) / (2 * Math.max(4, q * t.ds)) : 0; if (need > 8.5) c.setRGB(1, .06, .03); else if (need > 4.5) c.setRGB(1, .55, .02); else c.setRGB(.05, .8, .35); const f = smooth(90, 60, q); for (let e = 0; e < 4; e++) a.setXYZ(i * 4 + e, c.r * f, c.g * f, c.b * f); } a.needsUpdate = true; };
  return mesh;
}
