import * as THREE from 'three';
import { detailTextures } from './textures.js';
import { HeightGrid } from '../core/heightfield.js';
import { sunDir } from './sky.js';
import { rng } from '../core/math.js';

export const GLSL = {
  grade: `vec3 grade(vec3 c){ float l=dot(c,vec3(.3,.59,.11)); c=mix(vec3(l),c,.74); c=c/(1.+c*.55); return c*vec3(.86,.84,.86); }
    float hh(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);} float vn(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(hh(i),hh(i+vec2(1,0)),f.x),mix(hh(i+vec2(0,1)),hh(i+vec2(1,1)),f.x),f.y);}
    float fb3(vec2 p){return vn(p)*.55+vn(p*2.13+7.)*.3+vn(p*4.7+3.)*.15;}`,
};
/** Distance fields + baked sun blobs of trees in one half-float texture */
export function fieldTexture(F, time) {
  const n = F.nx * F.nz, a = new Uint16Array(n * 4), H = THREE.DataUtils.toHalfFloat, sh = new Float32Array(n), s = sunDir(time), R = { oak: 2.9, pine: 2.6, acacia: 3.4, cypress: 1.3, tamarisk: 2.4, orchard: 1.8, bush: 1.1, shrub: .45 }, HT = { oak: 3.2, pine: 5, acacia: 3.6, cypress: 6, tamarisk: 3, orchard: 2.2, bush: .8, shrub: .25 };
  const k = Math.min(4.2, Math.hypot(s.x, s.z) / Math.max(.05, s.y)), l = Math.hypot(s.x, s.z) || 1, ux = -s.x / l, uz = -s.z / l;
  for (const t of F.trees) { const r = R[t.kind] * t.s, h = HT[t.kind] * t.s, len = r + h * k * .5, cx = t.x - F.x0 + ux * h * k * .62, cz = t.z - F.z0 + uz * h * k * .62, B = Math.ceil(len + 2);
    for (let j = -B; j <= B; j++) for (let i = -B; i <= B; i++) { const x = Math.round(cx) + i, z = Math.round(cz) + j; if (x < 0 || z < 0 || x >= F.nx || z >= F.nz) continue; const dx = x - cx, dz = z - cz, p = (dx * ux + dz * uz) / len, q = (-dx * uz + dz * ux) / r, d = p * p + q * q; if (d < 1.4) { const e = z * F.nx + x; sh[e] = Math.max(sh[e], Math.min(1, (1.4 - d) * 1.3)); } } }
  for (let i = 0; i < n; i++) { a[i * 4] = H(F.asphalt[i]); a[i * 4 + 1] = H(F.gravel[i]); a[i * 4 + 2] = H(F.road[i]); a[i * 4 + 3] = H(sh[i]); }
  const t = new THREE.DataTexture(a, F.nx, F.nz, THREE.RGBAFormat, THREE.HalfFloatType); t.minFilter = t.magFilter = THREE.LinearFilter; t.needsUpdate = true; return t;
}

/** the same for a tiled circuit: 65×65 nodes per tile side by side in an atlas; shade comes from the wood */
export function tileFieldTexture(F, time) {
  const M = F.map, A = M.atlas, S = F.S, W = A * S, a = new Uint16Array(W * W * 4), H = THREE.DataUtils.toHalfFloat, sh = woodShade(F, time), z0 = H(0);
  for (let k = 0; k < M.count; k++) { const [ox, oz] = M.origin(k), c = (k % A) * S, r = (k / A | 0) * S; for (let j = 0; j < S; j++) for (let i = 0; i < S; i++) { const q = k * S * S + j * S + i, o = ((r + j) * W + c + i) * 4, s = sh(ox + i * M.step, oz + j * M.step); a[o] = H(F.asphalt[q]); a[o + 1] = H(F.gravel[q]); a[o + 2] = H(F.road[q]); a[o + 3] = s ? H(s) : z0; } }
  const t = new THREE.DataTexture(a, W, W, THREE.RGBAFormat, THREE.HalfFloatType); t.minFilter = t.magFilter = THREE.LinearFilter; t.needsUpdate = true; return t;
}
/** how much the trees towards the sun shade a point, 0..1 */
export function woodShade(F, time) { const s = sunDir(time), l = Math.hypot(s.x, s.z) || 1, ux = s.x / l, uz = s.z / l, tan = s.y / l, D = [3, 7, 12, 18, 26, 38, 56, 80].filter((d) => d * tan < 26); return (x, z) => { let m = 0; for (const d of D) { const e = F.canopyAt(x + ux * d, z + uz * d) - d * tan; if (e > m) { m = e; if (m > 3) return 1; } } return m / 3; }; }

/** mown grass from above: short strokes in clumps, repeats every 5 m */
let turfTex = null; function turf() {
  if (turfTex) return turfTex; const W = 1024, c = document.createElement('canvas'); c.width = c.height = W; const g = c.getContext('2d'), r = rng(77); g.fillStyle = '#6c6c66'; g.fillRect(0, 0, W, W); g.lineCap = 'round';
  const cl = Array.from({ length: 260 }, () => [r() * W, r() * W, 20 + r() * 70, r()]); for (const [x, y, R, v] of cl) for (const a of [-W, 0, W]) for (const b of [-W, 0, W]) { if (x + a < -R || x + a > W + R || y + b < -R || y + b > W + R) continue; const q = g.createRadialGradient(x + a, y + b, 0, x + a, y + b, R), k = v > .5 ? '190,190,172' : '48,50,40'; q.addColorStop(0, `rgba(${k},.2)`); q.addColorStop(1, `rgba(${k},0)`); g.fillStyle = q; g.fillRect(x + a - R, y + b - R, 2 * R, 2 * R); }
  for (let i = 0; i < 30000; i++) { const x = r() * W, y = r() * W, a = r() * 6.283, l = 7 + r() * 15, v = i / 30000, k = 60 + v * 80 + r() * 62; g.strokeStyle = `rgba(${k | 0},${k | 0},${k * .9 | 0},.75)`; g.lineWidth = 1.3 + r() * 1.5; g.beginPath(); for (const u of x < 24 ? [0, W] : x > W - 24 ? [0, -W] : [0]) for (const w of y < 24 ? [0, W] : y > W - 24 ? [0, -W] : [0]) { g.moveTo(x + u, y + w); g.lineTo(x + u + Math.cos(a) * l, y + w + Math.sin(a) * l); } g.stroke(); }
  const t = turfTex = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8; return t;
}

export function terrainMaterial(track, field, macro, time, q, aerial) {
  const D = detailTextures(), F = track.fields, m = new THREE.MeshStandardMaterial({ roughness: 1, metalness: 0, envMapIntensity: .55 }), M = track.data.mid;
  const U = m.userData.uniforms = { tF: { value: field }, tM: { value: macro }, tS: { value: track.data.look?.green ? turf() : D.sand.map }, tSn: { value: D.sand.normal }, tG: { value: D.gravel.map }, tGn: { value: D.gravel.normal }, tA: { value: D.asphalt.map }, tAn: { value: D.asphalt.normal }, tR: { value: D.rock.map }, tRn: { value: D.rock.normal },
    fo: { value: track.tiled ? new THREE.Vector4() : new THREE.Vector4(F.x0 - .5, F.z0 - .5, 1 / F.nx, 1 / F.nz) }, mo: { value: new THREE.Vector4(M.x0, M.z0, 1 / (-2 * M.x0), 1 / (-2 * M.z0)) }, shR: { value: 70 }, inF: { value: 1 }, tN: { value: aerial || macro }, no: { value: aerial && !track.tiled ? new THREE.Vector4(track.data.near.x0, track.data.near.z0, 1 / ((track.data.near.nx - 1) * track.data.near.step), 1 / ((track.data.near.nz - 1) * track.data.near.step)) : new THREE.Vector4() }, lk: { value: new THREE.Vector2(track.data.look?.grass || 0, track.data.look?.stage || 0) }, green: { value: track.data.look?.green || 0 }, atl: { value: track.tiled ? track.grid.map.atlas : 1 }, town: { value: track.data.look?.city ? 1 : 0 } }; if (track.tiled) { m.defines = { ...m.defines, TILED: '' }; Object.assign(U.no.value, { x: 0, y: 0, z: 0, w: 0 }); }
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, U);
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vW; varying vec3 vWN;\n#ifdef TILED\nattribute vec4 aT; varying vec4 vT;\n#endif').replace('#include <begin_vertex>', '#include <begin_vertex>\n vW=(modelMatrix*vec4(position,1.)).xyz; vWN=normal;\n#ifdef TILED\nvT=aT;\n#endif');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
      varying vec3 vW; varying vec3 vWN; uniform float green,atl,town; 
#ifdef TILED
 varying vec4 vT;
#endif
 uniform vec4 no; uniform vec2 lk; uniform sampler2D tN,tF,tM,tS,tSn,tG,tGn,tA,tAn,tR,tRn; uniform vec4 fo,mo; uniform float shR; ${GLSL.grade} vec3 gN; float gR;
      vec3 two(sampler2D t, vec2 p, float k){ vec3 a=texture2D(t,p).rgb, b=texture2D(t,mat2(.8,.6,-.6,.8)*p*.27+.37).rgb; return mix(a,b,k); }`)
      .replace('#include <map_fragment>', `
      vec2 P=vW.xz; float dist=length(vViewPosition); float far=smoothstep(40.,260.,dist); vec3 wn=normalize(vWN);
      #ifdef TILED
      vec2 tc=floor(vT.zw+.5); vec4 fd=texture2D(tF,(tc*65.+.5+vT.xy*64.)/(atl*65.));
      #else
      vec2 fu=(P-fo.xy)*fo.zw; vec4 fd = (fu.x>0.&&fu.x<1.&&fu.y>0.&&fu.y<1.)?texture2D(tF,fu):vec4(60.,60.,60.,0.);
      #endif
      vec2 mu=(P-mo.xy)*mo.zw; mu.y=1.-mu.y; vec3 mac=grade(texture2D(tM,mu).rgb); if(no.z>0.){ vec2 nu=(P-no.xy)*no.zw; float ni=smoothstep(0.,.05,min(min(nu.x,1.-nu.x),min(nu.y,1.-nu.y))); nu.y=1.-nu.y; mac=mix(mac,grade(texture2D(tN,nu).rgb),ni); }
      #ifdef TILED
      { vec2 nu=(tc*128.+clamp(vT.xy*128.,.5,127.5))/(atl*128.); nu.y=1.-nu.y; mac=grade(texture2D(tN,nu).rgb); }
      #endif
      float n1=fb3(P*.045), n2=fb3(P*.31), n3=vn(P*2.3), slope=1.-wn.y;
      float wood2=green*smoothstep(3.,9.,fd.r)*smoothstep(.3,1.,fd.a)*smoothstep(30.,0.,dist)*0.;
      // --- ground
      vec3 sd=mix(two(tS,P*.19,.42), texture2D(tS,P*.041).rgb, .25+.45*far)/.2; vec3 g=mac*sd; vec3 gn=mix(two(tSn,P*.19,.42), vec3(.5,.5,1.), far*.75);
      g*=.84+.34*n1; g=mix(g,g*vec3(1.1,.94,.78),smoothstep(.5,.72,n1)*.55);
      g=mix(g, mac*mix(vec3(1.22,1.02,.68),vec3(.98,.86,.6),n2)*(.55+.95*n3)*(sd*.5+.5), lk.x*.6*smoothstep(1.,4.,fd.r)*(1.-far*.6));
      float grass=smoothstep(.5,.74,fb3(P*.085+31.)+.16*(n2-.5)+(.36-dot(mac,vec3(.33)))*.5)*smoothstep(1.5,7.,fd.r); g=mix(g, mix(vec3(.30,.235,.115),vec3(.2,.19,.085),n2)*(.62+.8*n3)*(sd*.6+.4), grass*.62*(1.-smoothstep(.12,.3,slope)));
      if(lk.y>.5&&green<.5){ g*=mix(vec3(.80,.70,.585),vec3(.66,.565,.465),smoothstep(.35,.7,n1)); mac*=vec3(.74,.63,.52); float vr=smoothstep(.42,.7,fb3(P*.021+11.)+.25*(n2-.5)); g*=mix(vec3(1.),vec3(.74,.67,.60),vr*.8); mac*=mix(vec3(1.),vec3(.78,.71,.64),vr*.7); float pb=smoothstep(.6,.74,vn(P*5.3))*(1.-smoothstep(18.,70.,dist)); g*=1.-.42*pb*smoothstep(.3,1.6,fd.r)*(.5+vr); }
      if(green>.5){ vec3 lush=mix(vec3(.052,.078,.020),vec3(.092,.112,.034),n2); lush=mix(lush,vec3(.150,.135,.062),smoothstep(.5,.78,n1)*.5); vec3 tf=mix(two(tS,P*.21,.35),vec3(.2),far*.7)/.2; float ml=dot(mac,vec3(.33)); g=mix(mix(mac,vec3(ml)*vec3(1.02,1.16,.52),.5)*.92,lush,.55)*mix(vec3(1.),tf,.62)*(.8+.4*n1); gn=vec3(.5,.5,1.); gn.xy+=(tf.xy-1.)*.10*(1.-far); if(wood2>0.) g*=1.-.45*wood2; }
      float rs=mix(.11,.29,lk.y); vec3 rk=two(tR,vec2(P.x+P.y,vW.y*2.)*rs,.3)/.2; float rock=smoothstep(mix(.09,.028,lk.y),mix(.27,.15,lk.y),slope+.07*(n2-.5))*(1.-lk.x*.8)*(1.-green*.7); rk*=1.-.35*lk.y*smoothstep(.35,.65,vn(vec2((P.x+P.y)*.05,vW.y*1.9+n1*3.))); g=mix(g,mac*vec3(.82,.78,.76)*rk,rock); gn=mix(gn,two(tRn,P*rs,.3),rock*(1.-.45*lk.y));
      float rough=.96;
      // worn dusty verge next to tarmac
      float verge=(1.-smoothstep(.0,mix(4.5+3.*n1,.5+1.3*n1*n2,green),fd.r))*step(0.,fd.r)*(1.-.35*green); vec3 gv=two(tG,P*.42,.35)/.2; g=mix(g, mix(mac,vec3(.33,.29,.235),.55)*mix(sd,gv,.6)*(.8+.3*n2), verge*.75); gn=mix(gn,texture2D(tGn,P*.42).rgb,verge*.5*(1.-far));
      if(town>.5){ float lw=smoothstep(.012,.045,mac.g-max(mac.r,mac.b)*.94), sa=smoothstep(.15,.26,mac.r-mac.b)*(1.-lw); vec2 pv=P*vec2(5.,2.5); pv.x+=.5*floor(pv.y); float nearP=1.-smoothstep(12.,48.,dist), jt=(1.-smoothstep(.0,.09,min(fract(pv.x),fract(pv.y)*.5)))*nearP, bt=fract(sin(dot(floor(pv),vec2(41.3,289.1)))*43758.5);
        vec3 pcol=mix(vec3(.6,.585,.56),vec3(.58,.43,.37),smoothstep(.56,.62,n1)*.8); pcol=mix(pcol,vec3(.47,.47,.48),smoothstep(.6,.66,n2)*.6);
        vec3 pave=mix(mac,pcol,.62)*(.92+.16*n3)*(1.+(bt-.5)*.2*nearP)*(1.-.3*jt), lawn=mac*mix(vec3(.8,.92,.62),vec3(1.06,1.1,.8),n2)*(.74+.5*n3)*(sd*.4+.6), snd=mac*(sd*.55+.45)*(.9+.2*n1);
        g=mix(mix(pave,snd,sa),lawn,lw); gn=mix(vec3(.5,.5,1.),gn,.2+.6*max(sa,lw)); rough=mix(.9,.97,max(sa,lw)); }
      // gravel run-off
      float gr=1.-smoothstep(-.7,.5,fd.g+(n2-.5)*1.6); g=mix(g, mix(vec3(.40,.375,.325),vec3(.35,.33,.295),green)*(two(tG,P*.55,.3)/.2)*(.86+.28*n1)*(.93+.14*sin(P.x*.9+P.y*2.6+n1*5.)), gr); gn=mix(gn,mix(two(tGn,P*.55,.3),vec3(.5,.5,1.),far),gr);
      // public roads
      float rb=fd.b+(n3-.5)*.5*(1.-town), rd=1.-smoothstep(-.35+.3*town,.25-.2*town,rb); g=mix(g, vec3(.105,.104,.106)*(texture2D(tA,P*.33).rgb/.2)*(.9+.35*n1)*(1.-.25*town*smoothstep(-.9,-.1,rb)), rd); gn=mix(gn,texture2D(tAn,P*.33).rgb,rd);
      if(town>.5){ float kb=smoothstep(-.02,.04,rb)*(1.-smoothstep(.3,.36,rb)), ck=abs(step(.5,fract(P.x*.5))-step(.5,fract(P.y*.5))); vec3 kc=vec3(.62,.61,.58); kc=mix(kc,mix(vec3(.9),vec3(.13,.25,.62),ck),step(.6,n1)); kc=mix(kc,mix(vec3(.9),vec3(.72,.12,.1),ck),step(n1,.3)); g=mix(g,kc*(.85+.25*n3),kb); rough=mix(rough,.8,kb); }
      // circuit tarmac (links, paddock, pit lane)
      float ae=fd.r+(n3-.5)*.18, as=1.-smoothstep(-.07,.07,ae); vec3 ac=mix(vec3(.128,.126,.125),vec3(.088,.089,.093),smoothstep(.35,.7,n1))*(two(tA,P*.62,.3)/.17); ac=mix(ac, mac*.62+.05, .16+.38*smoothstep(-2.4,0.,fd.r)*n2+.2*smoothstep(.55,.8,n2)); g=mix(g,ac,as); gn=mix(gn,mix(two(tAn,P*.62,.3),vec3(.5,.5,1.),far),as); rough=mix(rough,.86,as);
      g*=1.-fd.a*.62*smoothstep(shR*.8,shR*1.1,dist);
      diffuseColor.rgb=g; gR=rough; vec3 t=gn*2.-1.; t.xy*=mix(.95,.35,far); gN=normalize(vec3(wn.x*t.z+t.x, wn.y*t.z, wn.z*t.z+t.y));`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor=gR;')
      .replace('#include <normal_fragment_maps>', 'normal=normalize((viewMatrix*vec4(gN,0.)).xyz);');
  };
  return m;
}

/** chunked near terrain; fine (2 m) around the circuit, 4 m elsewhere */
export function nearTerrain(track, mat) {
  const G = track.grid, F = track.fields, grp = new THREE.Group(), C = 32, down = lowerUnderRoad(track);
  for (let cj = 0; cj < G.nz - 1; cj += C) for (let ci = 0; ci < G.nx - 1; ci += C) {
    const w = Math.min(C, G.nx - 1 - ci), h = Math.min(C, G.nz - 1 - cj); let near = 1e9; for (let j = 0; j <= h; j += 4) for (let i = 0; i <= w; i += 4) near = Math.min(near, F.at(F.asphalt, G.x0 + (ci + i) * 2, G.z0 + (cj + j) * 2));
    const st = near < 40 ? 1 : 2, nx = Math.ceil(w / st) + 1, nz = Math.ceil(h / st) + 1, ring = 2 * (nx + nz) - 4, N = nx * nz + ring, P = new Float32Array(N * 3), Q = new Float32Array(N * 3), I = [];
    for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) { const gi = Math.min(G.nx - 1, ci + Math.min(w, i * st)), gj = Math.min(G.nz - 1, cj + Math.min(h, j * st)), x = G.x0 + gi * G.step, z = G.z0 + gj * G.step, s = G.sample(x, z), q = (j * nx + i) * 3; P[q] = x; P[q + 1] = s[0] - down[gj * G.nx + gi]; P[q + 2] = z; const l = 1 / Math.hypot(s[1], 1, s[2]); Q[q] = -s[1] * l; Q[q + 1] = l; Q[q + 2] = -s[2] * l; if (i < nx - 1 && j < nz - 1) { const a = j * nx + i; if ((i + j) & 1) I.push(a, a + nx, a + 1, a + 1, a + nx, a + nx + 1); else I.push(a, a + nx, a + nx + 1, a, a + nx + 1, a + 1); } }
    const rim = []; for (let i = 0; i < nx; i++) rim.push(i); for (let j = 1; j < nz; j++) rim.push(j * nx + nx - 1); for (let i = nx - 2; i >= 0; i--) rim.push((nz - 1) * nx + i); for (let j = nz - 2; j > 0; j--) rim.push(j * nx);
    rim.forEach((a, k) => { const b = nx * nz + k; for (let c = 0; c < 3; c++) { P[b * 3 + c] = P[a * 3 + c]; Q[b * 3 + c] = Q[a * 3 + c]; } P[b * 3 + 1] -= 1.2; const n = (k + 1) % rim.length, a2 = rim[n], b2 = nx * nz + n; I.push(a, a2, b, a2, b2, b); });
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.BufferAttribute(Q, 3)); g.setIndex(I); g.computeBoundingSphere(); const m = new THREE.Mesh(g, mat); m.receiveShadow = true; m.matrixAutoUpdate = false; grp.add(m);
  }
  return grp;
}
function lowerUnderRoad(t) { const G = t.grid, F = t.fields, inn = t.data.look?.rail ? .25 : 1, deep = t.data.look?.rail ? .15 : .11, o = new Float32Array(G.nx * G.nz); for (let j = 0; j < G.nz; j++) for (let i = 0; i < G.nx; i++) { const x = G.x0 + i * G.step, z = G.z0 + j * G.step; if (F.at(F.asphalt, x, z) > .1 - inn) continue; const b = t.nearest(x, z), d = Math.hypot(t.x[b] - x, t.z[b] - z); if (d < t.hw[b] - inn) o[j * G.nx + i] = deep; } return o; }

/** mid (±3.2 km) and far (±20 km) rings textured with Sentinel-2 imagery */
export function ringMaterial(track, tex, detail) {
  const D = detailTextures(), m = new THREE.MeshStandardMaterial({ map: tex, roughness: 1, envMapIntensity: .5 }), lush = track.data.look?.green;
  m.onBeforeCompile = (s) => { s.uniforms.tS = { value: D.sand.map }; s.uniforms.tR = { value: D.rock.map }; s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vW; varying float vS;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvW=position; vS=1.-normal.y;'); s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec3 vW; varying float vS; uniform sampler2D tS,tR; ${GLSL.grade}`).replace('#include <map_fragment>', lush ? `vec3 mc=grade(texture2D(map,vMapUv).rgb); float wd=length(vViewPosition), wood=1.-smoothstep(.035,.075,dot(mc,vec3(.33))); float cr=vn(vW.xz*.3+vW.y*.11)*.6+vn(vW.xz*.8+vW.y*.4)*.4; float ml=dot(mc,vec3(.33)); vec3 wd3=mix(vec3(.030,.052,.018),vec3(.050,.078,.024),fb3(vW.xz*.012))*(.55+ml*9.), fl=mix(mc,vec3(ml)*vec3(.98,1.14,.5),.62)*.95; mc=mix(fl,wd3,wood); diffuseColor.rgb=mc*mix(1.,mix(.35+1.35*cr,1.,smoothstep(250.,2200.,wd)),wood*.85+.15)*(.85+.3*fb3(vW.xz*.021));` : `vec3 mc=grade(texture2D(map,vMapUv).rgb); vec3 dt=mix(texture2D(tS,vW.xz*${detail}).rgb,texture2D(tR,vW.xz*${detail}*.6).rgb,smoothstep(.02,.15,vS))/.2; mc*=${track.open ? 'mix(vec3(.74,.64,.53),vec3(.56,.46,.37),.75*smoothstep(.42,.7,fb3(vW.xz*.021+11.)))' : '1.'}; diffuseColor.rgb=mc*mix(vec3(1.),dt,.6)*(.86+.3*fb3(vW.xz*${detail}*1.7));`); };
  return m;
}
export function ringTerrain(track, meta, buf, tex, hole, drop, detail) {
  const G = new HeightGrid(meta, buf), P = [], Q = [], U = [], I = [], id = new Int32Array(G.nx * G.nz).fill(-1); const inside = (x, z) => hole && x > hole.x0 && x < hole.x1 && z > hole.z0 && z < hole.z1;
  const v = (i, j) => { const k = j * G.nx + i; if (id[k] >= 0) return id[k]; const x = G.x0 + i * G.step, z = G.z0 + j * G.step, h = G.h, a = h[j * G.nx + Math.max(0, i - 1)], b = h[j * G.nx + Math.min(G.nx - 1, i + 1)], c = h[Math.max(0, j - 1) * G.nx + i], d = h[Math.min(G.nz - 1, j + 1) * G.nx + i], dx = (b - a) / (2 * G.step), dz = (d - c) / (2 * G.step), l = 1 / Math.hypot(dx, 1, dz); const near = hole && x > hole.x0 - G.step * 2 && x < hole.x1 + G.step * 2 && z > hole.z0 - G.step * 2 && z < hole.z1 + G.step * 2; P.push(x, h[k] - (near ? drop : 0), z); Q.push(-dx * l, l, -dz * l); U.push(i / (G.nx - 1), 1 - j / (G.nz - 1)); return id[k] = P.length / 3 - 1; };
  for (let j = 0; j < G.nz - 1; j++) for (let i = 0; i < G.nx - 1; i++) { const x = G.x0 + i * G.step, z = G.z0 + j * G.step, s = G.step; if (inside(x, z) && inside(x + s, z) && inside(x, z + s) && inside(x + s, z + s)) continue; const a = v(i, j), b = v(i + 1, j), c = v(i, j + 1), d = v(i + 1, j + 1); I.push(a, c, b, b, c, d); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(Q, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2)); g.setIndex(I);
  const m = ringMaterial(track, tex, detail);
  const mesh = new THREE.Mesh(g, m); mesh.matrixAutoUpdate = false; mesh.frustumCulled = false; mesh.userData.grid = G; return mesh;
}
