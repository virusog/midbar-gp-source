import * as THREE from 'three';
/** time-of-day presets. az from north clockwise, el above horizon */
export const TIMES = {
  morning: { name: 'Утро', az: 98, el: 24, sun: 0xffe2bd, sunI: 4.0, zenith: 0x2f6bb3, mid: 0x86b4da, horizon: 0xe9dcc6, glow: 0xffcf96, amb: .62, fog: 0xd9d2c4, fogD: 1.0, exposure: .92, cloud: .42 },
  noon: { name: 'Полдень', az: 178, el: 57, sun: 0xfff4e2, sunI: 4.7, zenith: 0x1f5fae, mid: 0x6fa6d6, horizon: 0xd6dfe2, glow: 0xfff0d2, amb: .74, fog: 0xccd3d3, fogD: .85, exposure: .8, cloud: .3 },
  sunset: { name: 'Закат', az: 268, el: 11, sun: 0xffb06a, sunI: 3.9, zenith: 0x33538e, mid: 0x9a93b4, horizon: 0xf4b27c, glow: 0xff8f45, amb: .5, fog: 0xdca982, fogD: 1.35, exposure: 1.0, cloud: .55 },
};
export function sunDir(t) { const a = t.az * Math.PI / 180, e = t.el * Math.PI / 180; return new THREE.Vector3(Math.sin(a) * Math.cos(e), Math.sin(e), -Math.cos(a) * Math.cos(e)); }
export class Sky {
  constructor(renderer) {
    this.renderer = renderer; this.mat = new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, depthTest: false, fog: false, toneMapped: true,
      uniforms: { sun: { value: new THREE.Vector3() }, cs: { value: new THREE.Color() }, cz: { value: new THREE.Color() }, cm: { value: new THREE.Color() }, ch: { value: new THREE.Color() }, cg: { value: new THREE.Color() }, cover: { value: .4 }, time: { value: 0 }, env: { value: 0 } },
      vertexShader: 'varying vec3 d; void main(){ d = (modelMatrix*vec4(position,0.)).xyz; vec4 p = projectionMatrix*vec4((viewMatrix*vec4(d,0.)).xyz,1.); gl_Position = p.xyww; }',
      fragmentShader: `varying vec3 d; uniform vec3 sun,cs,cz,cm,ch,cg; uniform float cover,time,env;
        float h(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);} float n(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y);}
        float fb(vec2 p){float a=.5,s=0.;for(int i=0;i<6;i++){s+=a*n(p);p=p*2.03+vec2(17.,9.);a*=.5;}return s;}
        void main(){ vec3 v=normalize(d); float y=max(v.y,0.), m=dot(v,sun);
          vec3 c=mix(ch,cm,1.-exp(-y*7.)); c=mix(c,cz,1.-exp(-max(y-.02,0.)*2.1));
          float az=max(0.,dot(normalize(v.xz+1e-5),normalize(sun.xz+1e-5))); c+=cg*(pow(max(m,0.),6.)*.28+pow(max(m,0.),48.)*.45)*(1.-y*.4)+cg*pow(az,3.)*exp(-y*9.)*.22;
          if(v.y>.015){ vec2 q=v.xz/(v.y+.09); float cl=fb(q*vec2(.55,1.25)+time*.004), hi=fb(q*vec2(1.9,.6)+7.); float k=smoothstep(1.-cover,1.35-cover*.6,cl*.95+hi*.33)*smoothstep(.015,.16,v.y); vec3 cc=mix(ch*1.03,cs*1.02+cg*pow(max(m,0.),8.)*.8,.5+.35*(1.-cl)); c=mix(c,cc,k*.72); }
          if(v.y<0.) c=mix(ch,ch*vec3(.62,.52,.42),smoothstep(0.,-.12,v.y)*(env>.5?1.:.35));
          float disc=smoothstep(.99990,.99996,m); if(env<.5) c+=cs*(disc*26.+pow(max(m,0.),1400.)*2.6); else c+=cs*pow(max(m,0.),900.)*14.;
          gl_FragColor=vec4(c,1.);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }` });
    this.mesh = new THREE.Mesh(new THREE.SphereGeometry(1, 48, 24), this.mat); this.mesh.frustumCulled = false; this.mesh.renderOrder = -100; this.pm = new THREE.PMREMGenerator(renderer);
  }
  set(t) { const u = this.mat.uniforms; u.sun.value.copy(sunDir(t)); u.cs.value.set(t.sun); u.cz.value.set(t.zenith); u.cm.value.set(t.mid); u.ch.value.set(t.horizon); u.cg.value.set(t.glow); u.cover.value = t.cloud; this.env?.dispose(); u.env.value = 1; const s = new THREE.Scene(); const m = new THREE.Mesh(this.mesh.geometry, this.mat); m.frustumCulled = false; s.add(m); this.env = this.pm.fromScene(s, .012, .1, 10); u.env.value = 0; return this.env.texture; }
}
