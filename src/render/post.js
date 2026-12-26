import * as THREE from 'three';
const VS = 'varying vec2 u; void main(){ u=position.xy*.5+.5; gl_Position=vec4(position.xy,0.,1.); }';
/** HDR pipeline: MSAA half-float scene → energy-preserving bloom pyramid → speed blur, vignette, tone mapping */
export class Post {
  constructor(r) {
    this.r = r; this.cam = new THREE.OrthographicCamera(); const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3)); this.tri = new THREE.Mesh(g); this.tri.frustumCulled = false; this.sc = new THREE.Scene(); this.sc.add(this.tri);
    const sm = (fs, un, o = {}) => new THREE.ShaderMaterial({ vertexShader: VS, fragmentShader: fs, uniforms: Object.fromEntries(Object.entries(un).map(([k, v]) => [k, { value: v }])), depthTest: false, depthWrite: false, toneMapped: false, ...o });
    this.down = sm(`varying vec2 u; uniform sampler2D t; uniform vec2 px; uniform float first; vec3 s(vec2 o){ vec3 c=min(texture2D(t,u+o*px).rgb,vec3(40.)); return c; } float w(vec3 c){ return first>.5?1./(1.+max(c.r,max(c.g,c.b))):1.; }
      void main(){ vec3 a=s(vec2(-1,-1)),b=s(vec2(1,-1)),c=s(vec2(-1,1)),d=s(vec2(1,1)),e=s(vec2(0)); vec3 f=s(vec2(-2,0)),g=s(vec2(2,0)),h=s(vec2(0,-2)),i=s(vec2(0,2)); float wa=w(a),wb=w(b),wc=w(c),wd=w(d),we=w(e)*1.2,wf=w(f)*.5,wg=w(g)*.5,wh=w(h)*.5,wi=w(i)*.5; gl_FragColor=vec4((a*wa+b*wb+c*wc+d*wd+e*we+f*wf+g*wg+h*wh+i*wi)/(wa+wb+wc+wd+we+wf+wg+wh+wi),1.); }`, { t: null, px: new THREE.Vector2(), first: 0 });
    this.up = sm(`varying vec2 u; uniform sampler2D t; uniform vec2 px; uniform float k; void main(){ vec3 c=texture2D(t,u).rgb*4.; for(int i=0;i<4;i++){ float a=float(i)*1.5708; vec2 d=vec2(cos(a),sin(a)); c+=texture2D(t,u+d*px).rgb*2.; c+=texture2D(t,u+vec2(d.x-d.y,d.x+d.y)*px).rgb; } gl_FragColor=vec4(c/16.*k,1.); }`, { t: null, px: new THREE.Vector2(), k: 1 }, { blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, blendEquation: THREE.AddEquation, transparent: true });
    this.out = sm(`varying vec2 u; uniform sampler2D t,b; uniform float sp,hit,time,asp; float h(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
      void main(){ vec2 d=u-.5; float r=dot(d*vec2(asp*.62,1.),d*vec2(asp*.62,1.)); vec3 c=texture2D(t,u).rgb; if(sp>.02){ float k=sp*.034*smoothstep(.05,.42,r); float j=h(gl_FragCoord.xy+time)*.9; vec3 s=c; for(int i=1;i<7;i++) s+=texture2D(t,u-d*k*(float(i)-j)).rgb; c=s/7.; }
        c=mix(c,texture2D(b,u).rgb,.055); c*=1.-.36*smoothstep(.1,.62,r); c=mix(c,vec3(dot(c,vec3(.4))),hit*.35); float l=dot(c,vec3(.2126,.7152,.0722)); c=max(vec3(0.),mix(vec3(l),c,1.16)); gl_FragColor=vec4(c,1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        gl_FragColor.rgb+=(h(gl_FragCoord.xy*.7+time*7.)-.5)*.012; }`, { t: null, b: null, sp: 0, hit: 0, time: 0, asp: 1.6 }, { toneMapped: true });
    this.mips = [];
  }
  setSize(w, h) { if (this.w === w && this.h === h) return; this.w = w; this.h = h; this.rt?.dispose(); this.mips.forEach((m) => m.dispose()); this.rt = new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType, samples: 4 }); this.mips = []; let a = w, b = h; for (let i = 0; i < 6; i++) { a = Math.max(2, a >> 1); b = Math.max(2, b >> 1); this.mips.push(new THREE.WebGLRenderTarget(a, b, { type: THREE.HalfFloatType, depthBuffer: false })); } this.out.uniforms.asp.value = w / h; }
  pass(m, t) { this.tri.material = m; this.r.setRenderTarget(t); this.r.render(this.sc, this.cam); }
  render(world, cam, fx) {
    const r = this.r, M = this.mips; world.render(cam, this.rt); r.autoClear = false; const D = this.down.uniforms, U = this.up.uniforms; let src = this.rt;
    M.forEach((m, i) => { D.t.value = src.texture; D.px.value.set(1 / src.width, 1 / src.height); D.first.value = i ? 0 : 1; this.pass(this.down, m); src = m; });
    for (let i = M.length - 1; i > 0; i--) { U.t.value = M[i].texture; U.px.value.set(1 / M[i].width, 1 / M[i].height); U.k.value = 1; this.pass(this.up, M[i - 1]); }
    const O = this.out.uniforms; O.t.value = this.rt.texture; O.b.value = M[0].texture; O.sp.value = fx.speed || 0; O.hit.value = fx.hit || 0; O.time.value = (fx.time || 0) % 100; this.pass(this.out, null);
  }
}
