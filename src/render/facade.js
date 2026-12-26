import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { canvasTex } from './textures.js';
import { std, box, paint, flat } from './props.js';
import { strip } from './brand.js';
import { sponsorStrip } from './sponsors.js';

/** Town houses on their real footprints. Walls are flat, the depth is drawn in the shader: every window is a little room seen through its
    opening, loggias and the space under houses on stilts are boxes the eye looks into, and the sun throws its shadow inside them.
    Houses that stand by the street also get real balconies, parapets, awnings and the things that live on an Israeli roof. */
export const citySun = { value: new THREE.Vector3(.3, .8, .5) };
const attr = (g, n, a, k) => g.setAttribute(n, new THREE.Float32BufferAttribute(a, k));
const hash = (a, b) => { const t = Math.sin(a * 12.9898 + b * 78.233) * 43758.5453; return t - Math.floor(t); };
const C = new THREE.Color(), M4 = new THREE.Matrix4(), Q = new THREE.Quaternion(), V = new THREE.Vector3(), S = new THREE.Vector3(), UP = new THREE.Vector3(0, 1, 0);

/** distance from a point to the lap, good up to about 100 m: [metres, station] */
export function nearTrack(track) {
  const G = 100, H = new Map(); for (let i = 0; i < track.n; i += 3) { const k = `${Math.floor(track.x[i] / G)},${Math.floor(track.z[i] / G)}`; (H.get(k) || H.set(k, []).get(k)).push(i); }
  return (x, z) => { const ci = Math.floor(x / G), cj = Math.floor(z / G); let best = 1e12, bi = -1; for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) for (const i of H.get(`${ci + a},${cj + b}`) || []) { const d = (track.x[i] - x) ** 2 + (track.z[i] - z) ** 2; if (d < best) { best = d; bi = i; } } return [Math.sqrt(best), bi]; };
}

/** wall colours of a town by kind of house: [hue, saturation, lightness, spread of lightness] */
const WALL = {
  telaviv: [[[.11, .12, .85, .07], [.1, .3, .74, .08], [.6, .04, .8, .08], [.07, .36, .64, .08], [.1, .22, .68, .08], [.12, .1, .88, .05], [.11, .16, .8, .06]], [[.57, .12, .62, .1]], [[.1, .1, .86, .05], [.08, .2, .78, .06]], [[.58, .03, .6, .15]], [[.1, .1, .74, .08]]],
  haifa: [[[.1, .4, .56, .08], [.09, .44, .5, .08], [.11, .3, .64, .08], [.07, .34, .48, .08], [.12, .12, .74, .06]], [[.57, .12, .6, .1]], [[.1, .14, .8, .06]], [[.58, .03, .58, .15]], [[.1, .32, .58, .06]], [[.1, .42, .56, .06], [.09, .36, .62, .06]]],
  eilat: [[[.09, .2, .84, .06], [.06, .42, .66, .06], [.1, .36, .7, .06], [.55, .08, .84, .05]], [[.55, .12, .64, .1]], [[.09, .16, .86, .05], [.04, .44, .64, .06], [.1, .38, .7, .05], [.52, .2, .74, .05]], [[.58, .03, .64, .12]], [[.09, .14, .8, .06]]],
};
const BAY = [3.5, 1.5, 3.8, 6, 4.2, 3.1], FLOOR = [3.05, 3.7, 3.15, 4.2, 4.2, 3.3], TOWN = { telaviv: 0, haifa: 1, eilat: 2 };

/** 32 shop signs on one sheet, two across and sixteen down; the first three belong to the partner's estate agency */
function signSheet(town) {
  const he = ['קפה', 'מאפייה', 'פלאפל', 'מכולת', 'פרחים', 'ספרים', 'אופטיקה', 'בית מרקחת', 'גלידה', 'מספרה', 'חומוס', 'פיצה', 'ירקות ופירות', 'צילום', 'אופניים', 'תכשיטים', 'נעליים', 'קיוסק', 'שווארמה', 'מעדנייה', 'סטודיו', 'בגדים', 'צעצועים', 'מוזיקה'], en = town === 'eilat' ? ['DIVE CENTER', 'SURF SHOP', 'BEACH BAR', 'SOUVENIRS', 'ICE CREAM'] : town === 'haifa' ? ['ESPRESSO', 'GALLERY', 'BAKERY', 'BOOKS', 'WINE BAR'] : ['ESPRESSO', 'GALLERY', 'BAKERY', 'VINYL', 'BRUNCH'];
  const names = [...he, ...en], ink = [['#1d2b36', '#f4efe2'], ['#f4efe2', '#1d2b36'], ['#8c1d18', '#fff3df'], ['#0f5a4a', '#f3f0e0'], ['#e9b524', '#20201c'], ['#2f4a7a', '#ffffff'], ['#f1f1ee', '#b3261c'], ['#3a2a22', '#f0d9a8'], ['#d7592a', '#fff6ea'], ['#e8e4da', '#27506a']];
  return canvasTex(1024, 1024, (g) => {
    for (let i = 0; i < 32; i++) { const x = (i % 2) * 512, y = (i >> 1) * 64;
      if (i < 3) { strip(g, x, y, 512, 64, { blue: i !== 1, site: i !== 2 }); continue; } if (i < 8) { sponsorStrip(g, i - 3, x, y, 512, 64); continue; }
      const [bg, fg] = ink[(i * 7) % ink.length], t = names[(i - 8) % names.length], heb = /[\u0590-\u05ff]/.test(t); g.fillStyle = bg; g.fillRect(x, y, 512, 64); g.fillStyle = fg; g.globalAlpha = .5; g.fillRect(x + 10, y + 56, 492, 2); g.globalAlpha = 1;
      g.font = `${heb ? 800 : 700} ${heb ? 42 : 36}px ${heb ? 'Arial' : '"Arial Narrow",Arial'},sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.direction = heb ? 'rtl' : 'ltr'; const w = g.measureText(t).width, k = Math.min(1, 440 / w); g.save(); g.translate(x + 256, y + 31); g.scale(k, 1); g.fillText(t, 0, 0); g.restore(); }
  }, { aniso: 8 });
}

const GLSL = `
  varying vec3 vF; varying vec4 vX; varying vec4 vY; varying vec3 vWp; varying vec3 vNw; uniform vec3 sunW; uniform float town; uniform sampler2D tSign; float gls, PX;
  float h1(vec2 p){ return fract(sin(dot(p,vec2(41.3,289.1)))*43758.5453); }
  float vn2(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.-2.*f); return mix(mix(h1(i),h1(i+vec2(1.,0.)),f.x),mix(h1(i+vec2(0.,1.)),h1(i+vec2(1.,1.)),f.x),f.y); }
  float bx(float x,float a,float b){ float w=PX*.7+.002; return smoothstep(a-w,a+w,x)*(1.-smoothstep(b-w,b+w,x)); }
  float rect(vec2 p,vec2 lo,vec2 hi){ return bx(p.x,lo.x,hi.x)*bx(p.y,lo.y,hi.y); }
  bool inr(vec2 p,vec2 lo,vec2 hi){ return p.x>lo.x&&p.x<hi.x&&p.y>lo.y&&p.y<hi.y; }
  // is a point inside a recess in the sun: its ray to the sun has to leave through the opening
  float lit(vec3 q,vec3 L,vec2 lo,vec2 hi){ if(L.z>-.03) return 0.; vec2 e=q.xy+L.xy*(q.z/(-L.z)); return step(lo.x,e.x)*step(e.x,hi.x)*step(lo.y,e.y)*step(e.y,hi.y); }
  // a ray enters a box behind the wall: where it lands and on which face (0 back, 1 side, 2 ceiling, 3 floor)
  float boxhit(vec2 p,vec3 d,vec2 lo,vec2 hi,float D,out vec3 q){ vec2 t2=mix(p-lo,hi-p,step(0.,d.xy))/(abs(d.xy)+1e-4); float tz=D/d.z, t=min(tz,min(t2.x,t2.y)); q=vec3(p+d.xy*t,d.z*t); return t>=tz-1e-4?0.:(t2.x<t2.y?1.:(d.y>0.?2.:3.)); }
  vec3 room(vec2 pg,vec3 d,vec2 lo,vec2 hi,float D,float id,float lum){ vec3 q; float f=boxhit(pg,d,lo,hi,D,q); vec3 tint=.6+.3*cos(6.28*(h1(vec2(id,3.7))+vec3(0.,.1,.26)));
    vec3 c=f<.5?tint*(.7+.3*step(.5,h1(vec2(id,9.1))))*(1.-.4*rect(q.xy,mix(lo,hi,vec2(.22,.0)),mix(lo,hi,vec2(.55,.72)))):f<1.5?tint*.78:f<2.5?vec3(.92):vec3(.4,.34,.28);
    if(lum>.9&&f<.5){ vec2 sq=q.xy*vec2(2.6,2.4); float it=h1(floor(sq)+id); vec3 pc=.5+.4*cos(6.28*(it+vec3(0.,.33,.67))); c=mix(vec3(.86,.83,.77),pc,step(.3,fract(sq.y))*step(.14,fract(sq.x))*step(.25,it)); } if(lum>.9&&f>1.5&&f<2.5) c=vec3(1.25);
    return c*lum*exp(-q.z*.15); }
  vec3 win(vec2 p,vec3 d,vec3 L,vec2 lo,vec2 hi,vec3 wc,float id,float r,float D,float lum,float shut,vec3 frc){
    vec3 q; vec2 pg=p+d.xy*(r/d.z);
    if(pg.x<lo.x||pg.x>hi.x||pg.y<lo.y||pg.y>hi.y){ float f=boxhit(p,d,lo,hi,r,q); return wc*(f>2.5?1.06:f>1.5?.58:.8)*(.62+.38*lit(q,L,lo,hi)); }
    float sh=.62+.38*lit(vec3(pg,r),L,lo,hi); vec2 s=hi-lo, f=(pg-lo)/s;
    if(f.y>1.-shut) return vec3(.8,.79,.74)*(.78+.22*step(.3,fract(pg.y*13.)))*sh;
    float fr=1.-rect(pg,lo+.05,hi-.05); if(s.x>1.05) fr=max(fr,bx(pg.x,(lo.x+hi.x)*.5-.025,(lo.x+hi.x)*.5+.025)); if(s.y>2.6) fr=max(fr,bx(pg.y,lo.y+2.1,lo.y+2.16));
    vec3 c=room(pg,d,vec2(lo.x-.7,lo.y-.95),vec2(hi.x+.7,hi.y+.4),D,id,lum);
    vec2 pc=pg+d.xy*(.22/d.z); float cf=(pc.x-lo.x)/s.x, cur=step(D,5.)*step(.4,h1(vec2(id,5.3)))*max(step(cf,.1+.3*h1(vec2(id,6.1))),step(1.-(.1+.3*h1(vec2(id,7.7))),cf));
    c=mix(c,vec3(.8,.78,.72)*(.5+.2*sin(pc.x*40.))*sh,cur*.94);
    c=mix(c,vec3(.34,.48,.62)*.5,.16+.6*pow(1.-d.z,3.)); gls=1.-fr; return mix(c,frc*sh,fr); }
  vec3 logg(vec2 p,vec3 d,vec3 L,vec2 lo,vec2 hi,vec3 wc,float D,float glassRail,vec3 frc){
    float rail=lo.y+1.02; if(p.y<rail&&glassRail<.5) return wc*1.04*(1.-.16*bx(p.y,rail-.06,rail));
    vec3 q; float f=boxhit(p,d,lo,hi,D,q), sh=.55+.45*lit(q,L,lo,hi); vec3 c;
    if(f<.5){ vec2 dl=vec2(mix(lo.x,hi.x,.2),lo.y), dh=vec2(mix(lo.x,hi.x,.88),lo.y+2.2); c=wc*.95*sh;
      if(inr(q.xy,dl,dh)){ float fr=max(1.-rect(q.xy,dl+.06,dh-.06),bx(q.x,(dl.x+dh.x)*.5-.03,(dl.x+dh.x)*.5+.03)); c=mix(vec3(.05,.07,.09)+.05*sh,frc*sh,fr); gls=(1.-fr)*.9; } }
    else if(f<1.5) c=wc*.86*sh; else if(f<2.5) c=wc*.56; else c=vec3(.56,.54,.5)*sh;
    c*=mix(.72,1.,smoothstep(0.,.7,min(q.x-lo.x,hi.x-q.x)+q.z*.3));
    if(p.y<rail){ c=mix(c,vec3(.32,.46,.52),.4); gls=max(gls,.7); c=mix(c,vec3(.8),bx(p.y,rail-.045,rail)); }
    return c; }`;
const MAIN = `
  gls=0.; { float k=vF.z, h=vF.y, sd=vX.x, fh=vX.y, bw=vX.z, gt=vX.w, bs=max(vY.x,1.), bo=vY.y, mode=vY.z, nf=vY.w; vec3 wc=diffuseColor.rgb, col=wc; PX=max(fwidth(vF.y),fwidth(vF.x)*max(bw,.01))+1e-4;
  float dist=length(vWp-cameraPosition), nearK=1.-smoothstep(80.,230.,dist), fine=1.-smoothstep(.012,.05,PX);
  if(k<-4.5){ col=mix(wc,vec3(.95),step(.5,fract(vF.x)))*(.8+.2*vF.y); }
  else if(k<-3.5){ gls=.75; col=mix(wc,vec3(.8),step(.94,vF.y)); }
  else if(k<-2.5){ float row=floor(vWp.y*4.6), cx=dot(vWp.xz,vec2(.7,.71))*3.2+.5*mod(row,2.); col=wc*(.8+.28*h1(vec2(floor(cx),row)))*(1.-.3*fine*step(.86,fract(vWp.y*4.6)))*(.85+.3*vn2(vWp.xz*.4)); }
  else if(k<-1.5){ float n=vn2(vWp.xz*.22+sd*30.), m=vn2(vWp.xz*1.7); col=wc*(.8+.3*n)*(.93+.1*m); col*=1.-.1*fine*max(step(.97,fract(vWp.x*.8+vWp.z*.13)),step(.97,fract(vWp.z*.8-vWp.x*.13))); col=mix(col,col*vec3(.74,.72,.68),smoothstep(.62,.9,vn2(vWp.xz*.09+sd*7.))); }
  else if(k<-.5){ col=wc*(.93+.12*vn2(vWp.xz*.9+vWp.y*1.3)); }
  else {
    vec3 Nw=normalize(vec3(vNw.x,0.,vNw.z)+1e-5), T=vec3(Nw.z,0.,-Nw.x), Vd=normalize(vWp-cameraPosition), d=vec3(dot(Vd,T),Vd.y,-dot(Vd,Nw)); d.z=max(d.z,.045); vec3 L=vec3(dot(sunW,T),sunW.y,-dot(sunW,Nw));
    float bay=floor(vF.x), ux=(vF.x-bay)*bw, fl=floor(h/fh), vy=h-fl*fh, id=bay*7.13+fl*131.7+sd*977.; vec2 p=vec2(ux,vy), um=vec2(vF.x*bw,h); bool inF=h>0.&&fl<nf, gr=fl<.5; float rD=nearK;
    // the wall itself: weathered plaster, or dressed stone
    float n1=vn2(um*.3+sd*50.), n2=vn2(um*vec2(2.6,.2)+sd*13.), stone=k>4.5?1.:k>3.5?step(.5,town)*step(town,1.5):step(.5,town)*step(town,1.5)*step(.42,fract(sd*7.31));
    wc*=.91+.16*n1; wc*=1.-.14*smoothstep(.5,.95,n2)*(.4+.6*smoothstep(nf*fh*.3,nf*fh,h));
    if(stone>.5){ float row=floor(h/.34), cx=um.x/.62+.5*mod(row,2.); wc*=.84+.26*h1(vec2(floor(cx),row)+sd); wc*=1.-.3*fine*(1.-bx(fract(cx)*.62,.014,.606)*bx(fract(h/.34)*.34,.014,.326)); }
    col=wc; vec3 frc=fract(sd*11.3)<.6?vec3(.86,.86,.84):vec3(.14,.15,.16), gc=vec3(.035,.05,.062);
    float shv=h1(vec2(id,1.3)), shut=shv<.16?1.:shv<.36?.5:0.;
    if(!inF){ if(h>0.) col=wc*(1.-.2*bx(h-nf*fh,0.,.07)); }
    else if(k<.5){
      if(gr){
        if(gt<.5){ if(h1(vec2(bay,sd))>.84){ vec2 lo=vec2(bw*.5-.55,.02), hi=vec2(bw*.5+.55,2.2); if(inr(p,lo,hi)) col=win(p,d,L,lo,hi,wc,id,.2*rD,4.,.2,0.,frc); } else { vec2 lo=vec2(bw*.5-.6,1.15), hi=vec2(bw*.5+.6,2.25); if(inr(p,lo,hi)) col=win(p,d,L,lo,hi,wc,id,.14*rD,3.5,.2,shut,frc); } }
        else if(gt<1.5){ vec2 lo=vec2(.16,.3), hi=vec2(bw-.16,2.42); col=wc*.96; if(inr(p,lo,hi)) col=win(p,d,L,lo,hi,wc,id,.14*rD,6.,1.15,0.,vec3(.12,.13,.14));
          if(vy>2.54&&vy<3.&&ux>.12&&ux<bw-.12&&h1(vec2(bay,sd*1.7))>.14){ float ix=floor(h1(vec2(bay,sd*3.1))*32.); vec2 uv=vec2((mod(ix,2.)+(ux-.12)/(bw-.24))*.5,1.-(floor(ix*.5)+(3.-vy)/.46)/16.); col=texture2D(tSign,uv).rgb*(.94+.1*n1); }
          col*=1.-.3*step(vy,.28)*step(.16,ux); }
        else if(gt<2.5){ vec2 lo=vec2(.34,0.), hi=vec2(bw-.34,fh-.42); if(inr(p,lo,hi)){ vec3 q; float f=boxhit(p,d,vec2(-40.,0.),vec2(40.,fh-.42),7.*rD+.3,q), sh=.5+.5*lit(q,L,vec2(-40.,0.),vec2(40.,fh-.42)); float qb=fract(q.x/bw);
            col=f<.5?wc*.5*(1.-.5*bx(qb,.3,.62)*step(q.y,2.15)):f<2.5?wc*.4:vec3(.34,.33,.32)*sh; col*=.6+.4*sh; } }
        else { vec2 lo=vec2(.07,.12), hi=vec2(bw-.07,fh-.5); if(inr(p,lo,hi)) col=win(p,d,L,lo,hi,wc,id,.12*rD,9.,.55,0.,vec3(.12,.13,.14)); }
      } else {
        bool stack=mod(bay-bo+bs*64.,bs)<.5&&bw>2.4;
        if(stack&&mode<.5){ vec2 lo=vec2(.2,0.), hi=vec2(bw-.2,fh-.36); if(inr(p,lo,hi)) col=logg(p,d,L,lo,hi,wc,1.4*rD+.04,step(.55,fract(sd*5.3)),frc); }
        else if(stack){ vec2 lo=vec2(bw*.5-.85,.04), hi=vec2(bw*.5+.85,2.2); if(inr(p,lo,hi)) col=win(p,d,L,lo,hi,wc,id,.12*rD,3.6,.2,shut*.6,frc);
          if(mode>1.5){ if(vy<1.02&&ux>.07*bw&&ux<.93*bw) col=wc*1.05*(1.-.14*bx(vy,.96,1.02)); col*=1.-.26*step(fh-.26,vy)*bx(ux,.07*bw,.93*bw); } }
        else if(h1(vec2(bay,sd+2.))>.09){ float rib=step(fract(sd*3.7),.3); vec2 lo=vec2(mix(bw*.5-.62,bw*.1,rib),.95), hi=vec2(mix(bw*.5+.62,bw*.9,rib),2.18);
          if(inr(p,lo,hi)) col=win(p,d,L,lo,hi,wc,id,.15*rD,3.6,.2,shut,frc);
          else { col*=1.-.13*n2*smoothstep(.75,0.,lo.y-vy)*step(vy,lo.y)*bx(ux,lo.x,hi.x);
            if(h1(vec2(id,2.2))>.7&&rib<.5){ vec2 a=vec2(hi.x-.84,.22), b=vec2(hi.x-.04,.74); float ac=rect(p,a,b); col=mix(col,vec3(.8,.81,.8)*(.82+.18*step(.5,fract(vy*22.))),ac); col*=1.-.3*rect(p,a-vec2(0.,.1),vec2(b.x,a.y)); } } }
        col*=1.-.1*bx(vy,0.,.05);
      }
    }
    else if(k<1.5){
      if(gr&&gt>2.5){ vec2 lo=vec2(.05,.1), hi=vec2(bw-.05,fh-.5); if(inr(p,lo,hi)) col=win(p,d,L,lo,hi,wc,id,.1*rD,9.,.5,0.,vec3(.14)); }
      else { vec3 tint=mix(vec3(.13,.21,.29),vec3(.16,.23,.21),step(.6,fract(sd*9.1))); tint=mix(tint,vec3(.2,.2,.21),step(.82,fract(sd*4.7))); float sp=.92, mu=max(1.-bx(ux,.035,bw-.035),bx(vy,sp-.04,sp));
        if(vy<sp){ col=tint*1.25*(.9+.2*h1(vec2(bay,fl)+sd)); gls=.85; }
        else { vec2 pr=vec2(mod(bay,4.)*bw+ux,vy); col=room(pr,d,vec2(0.),vec2(4.*bw,fh-.2),8.*rD+.4,floor(bay*.25)+fl*31.+sd*9.,.42); col=mix(col,tint,.46); col=mix(col,vec3(.34,.48,.62)*.55,.2+.6*pow(1.-d.z,3.)); gls=1.; }
        col=mix(col,wc*.8,mu*.9); gls*=1.-mu; }
    }
    else if(k<2.5){
      if(gr){ vec2 lo=vec2(.07,.12), hi=vec2(bw-.07,fh-.55); if(inr(p,lo,hi)) col=win(p,d,L,lo,hi,wc,id,.12*rD,9.,.55,0.,vec3(.14)); }
      else if(fract(sd*6.1)<.72){ vec2 lo=vec2(.14,0.), hi=vec2(bw-.14,fh-.34); if(inr(p,lo,hi)) col=logg(p,d,L,lo,hi,wc,1.5*rD+.04,step(.35,fract(sd*5.3)),frc); }
      else { vec2 lo=vec2(bw*.14,.9), hi=vec2(bw*.86,2.3); if(inr(p,lo,hi)) col=win(p,d,L,lo,hi,wc,id,.16*rD,4.,.22,shut*.5,frc); }
      col*=1.-.1*bx(vy,0.,.05);
    }
    else if(k<3.5){ col*=.9+.1*step(.5,fract(um.x*.83)); float door=rect(p,vec2(bw*.3,0.),vec2(bw*.7,3.4))*step(.66,h1(vec2(bay,sd)))*step(fl,.5); col=mix(col,vec3(.2,.21,.22)*(.8+.2*step(.5,fract(vy*5.))),door); col*=1.-.12*bx(fract(h/1.2)*1.2,0.,.03)*fine; }
    else if(k<4.5){ vec2 lo=vec2(bw*.5-.8,.95), hi=vec2(bw*.5+.8,fh-.6); if(inr(p,lo,hi)) col=win(p,d,L,lo,hi,wc,id,.3*rD,5.,.25,0.,frc); col*=1.-.1*bx(vy,0.,.06); }
    else { vec2 lo=vec2(bw*.5-.5,gr&&h1(vec2(bay,sd))>.8?.02:.95), hi=vec2(bw*.5+.5,2.45); vec3 gn=mix(vec3(.16,.3,.24),vec3(.2,.27,.36),step(.5,fract(sd*3.3)));
      if(h1(vec2(bay,sd+2.))>.12){ if(inr(p,lo,hi)) col=win(p,d,L,lo,hi,wc,id,.24*rD,3.6,.18,0.,gn*.8);
        else { float sht=max(rect(p,vec2(lo.x-.52,lo.y),vec2(lo.x-.04,hi.y)),rect(p,vec2(hi.x+.04,lo.y),vec2(hi.x+.52,hi.y)))*step(.3,lo.y); col=mix(col,gn*(.8+.2*step(.4,fract(vy*9.))),sht); col=mix(col,wc*1.12,(1.-sht)*rect(p,lo-vec2(.14,.14),hi+vec2(.14,.2))*.6); } } }
    col*=1.-.3*bx(h,-3.,.22);
    col=mix(col,wc*.8,smoothstep(.2,.55,PX)*.7); gls*=1.-smoothstep(.3,.7,PX);
  }
  diffuseColor.rgb=col; }`;

/** things that stand on roofs */
function roofKit() {
  const blue = 0x1b2b45, steel = 0x9a9d9c;
  const boiler = mergeGeometries([paint(flat(new THREE.BoxGeometry(1, .06, 1.9).rotateX(.72).translate(0, .78, .1)), blue), paint(flat(new THREE.CylinderGeometry(.27, .27, 1.25, 7).rotateZ(Math.PI / 2).translate(0, 1.56, -.62)), 0xf1f1ec), paint(flat(box(.05, 1.5, .05, -.46, .75, -.62)), steel), paint(flat(box(.05, 1.5, .05, .46, .75, -.62)), steel)]);
  const ac = mergeGeometries([paint(flat(box(1.1, .8, .5, 0, .5, 0)), 0xd6d8d6), paint(flat(box(.7, .6, .04, 0, .5, .27)), 0x30363a)]);
  const dish = mergeGeometries([paint(flat(new THREE.SphereGeometry(.5, 8, 4, 0, 6.29, 0, .9).rotateX(1.9).translate(0, 1.1, 0)), 0xe6e6e2), paint(flat(box(.05, 1.1, .05, 0, .55, 0)), steel)]);
  const tank = mergeGeometries([paint(flat(new THREE.CylinderGeometry(.6, .6, 1.25, 9).translate(0, 1.55, 0)), 0x1c1d1f), paint(flat(box(1., .9, 1., 0, .45, 0)), steel)]);
  return { boiler, ac, dish, tank };
}

export function houses(D, q, town, track) {
  const near = nearTrack(track), cells = new Map(), grp = new THREE.Group(), list = q.hi ? D.buildings : D.buildings.slice(0, 2600), pal = WALL[town], kit = { boiler: new Map(), ac: [], dish: [], tank: [] }, tiers = [];
  const push = (o, p, n, col, u, X, Y) => { o.P.push(p[0], p[1], p[2]); o.N.push(n[0], n[1], n[2]); o.K.push(col.r, col.g, col.b); o.U.push(u[0], u[1], u[2]); o.X.push(X[0], X[1], X[2], X[3]); o.Y.push(Y[0], Y[1], Y[2], Y[3]); };
  /** a quad given by its corners in order; the triangles are wound to agree with the normal */
  const quad = (o, p, n, col, u, X, Y) => { const ax = p[1][0] - p[0][0], ay = p[1][1] - p[0][1], az = p[1][2] - p[0][2], bx = p[2][0] - p[0][0], by = p[2][1] - p[0][1], bz = p[2][2] - p[0][2], f = (ay * bz - az * by) * n[0] + (az * bx - ax * bz) * n[1] + (ax * by - ay * bx) * n[2] > 0 ? [0, 1, 2, 0, 2, 3] : [0, 2, 1, 0, 3, 2]; for (const i of f) push(o, p[i], n, col, u[i], X, Y); };
  const tri3 = (o, a, b, c, n, col, k, X, Y) => { const ax = b[0] - a[0], ay = b[1] - a[1], az = b[2] - a[2], bx = c[0] - a[0], by = c[1] - a[1], bz = c[2] - a[2], ok = (ay * bz - az * by) * n[0] + (az * bx - ax * bz) * n[1] + (ax * by - ay * bx) * n[2] > 0; for (const p of ok ? [a, b, c] : [a, c, b]) push(o, p, n, col, [0, 0, k], X, Y); };
  const Z4 = [0, 0, 0, 0], plain = [[0, 0, -1], [0, 0, -1], [0, 0, -1], [0, 0, -1]];
  for (const b of list) {
    const P = b.pts, n = P.length; let cx = 0, cz = 0, ar = 0; for (let i = 0; i < n; i++) { const a = P[i], c = P[(i + 1) % n]; cx += a[0] / n; cz += a[1] / n; ar += (a[0] * c[1] - c[0] * a[1]) / 2; }
    let dt = near(cx, cz)[0]; for (const p of P) dt = Math.min(dt, near(p[0], p[1])[0]); const tier = dt < 60 ? 0 : dt < 100 ? 1 : 2; tiers.push(tier);
    const key = `${Math.floor(cx / 320)},${Math.floor(cz / 320)}`, o = cells.get(key) || cells.set(key, { P: [], N: [], K: [], U: [], X: [], Y: [] }).get(key), k = b.k, sd = hash(cx, cz), sd2 = hash(cz, cx), sd3 = hash(cx + 7, cz - 3), A = Math.abs(ar), R = ar > 0 ? P : [...P].reverse();
    const hip = k === 5 && n <= 8 ? Math.min(b.h * .36, 3.2) : 0, par = hip ? 0 : tier < 2 ? .95 : .45, y0 = b.y - 1.5, y1 = b.y + b.h - hip, yr = y1 - par, nf = Math.max(1, Math.round((yr - b.y) / FLOOR[k])), fh = (yr - b.y) / nf;
    const pc = pal[k] || pal[0], c = pc[Math.floor(sd * pc.length) % pc.length]; C.setHSL(c[0], c[1], c[2] + (sd2 - .5) * c[3]); if (b.c) C.setHSL(b.c[0], b.c[1], b.c[2]); const wall = C.clone(), dark = wall.clone().multiplyScalar(.86), under = new THREE.Color(.5, .52, .56).multiply(wall), roof = hip ? new THREE.Color().setHSL(.03, .52, .3 + sd * .08) : new THREE.Color().setHSL(.1, .05, k === 1 ? .36 : town === 'haifa' ? .52 + sd2 * .2 : .66 + sd2 * .2);
    const gt = k === 0 ? (town === 'telaviv' ? (tier === 0 ? (sd3 < .55 ? 1 : 2) : sd3 < .5 ? 2 : 0) : tier === 0 && sd3 < (town === 'haifa' ? .45 : .3) ? 1 : 0) : k === 1 || k === 2 ? 3 : 0;
    const bs = sd2 < .5 ? 2 : 3, bo = sd3 < .5 ? 0 : 1, mode = k !== 0 ? 0 : sd2 * 7 % 1 < .45 ? 0 : tier === 0 ? 1 : 2, X = [sd, fh, 1, gt], Y = [bs, bo, mode, nf];
    const glassB = sd * 5.3 % 1 > .6, awn = [0xb3261c, 0x1f5f8b, 0x2f7d57, 0xd9a11e, 0x40464d][Math.floor(sd3 * 5)];
    for (let i = 0; i < n; i++) {
      const a = R[i], e = R[(i + 1) % n], dx = e[0] - a[0], dz = e[1] - a[1], L = Math.hypot(dx, dz); if (L < .05) continue; const nx = dz / L, nz = -dx / L, tx = nz, tz = -nx, sw = a[0] * tx + a[1] * tz < e[0] * tx + e[1] * tz, l = sw ? a : e, r = sw ? e : a;
      const kk = L < 2.4 ? -1 : k, m = Math.max(1, Math.round(L / BAY[k])), bw = L / m, u0 = i * 16, Xw = [sd, fh, bw, gt], N = [nx, 0, nz];
      quad(o, [[l[0], y0, l[1]], [r[0], y0, r[1]], [r[0], y1, r[1]], [l[0], y1, l[1]]], N, wall, [[u0, -1.5, kk], [u0 + m, -1.5, kk], [u0 + m, y1 - b.y, kk], [u0, y1 - b.y, kk]], Xw, Y);
      if (hip) tri3(o, [l[0], y1, l[1]], [r[0], y1, r[1]], [cx, y1 + hip, cz], [nx * .5, .86, nz * .5], roof, -3, X, Y);
      if (tier === 0 && kk === 0) for (let j = 0; j < m; j++) { const ox = l[0] + tx * (j + .5) * bw, oz = l[1] + tz * (j + .5) * bw, pt = (s, d, y) => [ox + tx * s + nx * d, y, oz + tz * s + nz * d];
        if (mode === 1 && bw > 2.4 && ((u0 + j - bo) % bs + bs) % bs === 0) for (let f = 1; f < nf; f++) { const y = b.y + f * fh, w = bw * .43, dp = 1.2, rc = glassB ? new THREE.Color(.2, .3, .34) : wall, ru = glassB ? [[0, 0, -4], [1, 0, -4], [1, 1, -4], [0, 1, -4]] : plain; // a balcony: slab and parapet
          quad(o, [pt(-w, 0, y - .14), pt(w, 0, y - .14), pt(w, dp, y - .14), pt(-w, dp, y - .14)], [0, -1, 0], under, plain, X, Y); quad(o, [pt(-w, 0, y), pt(w, 0, y), pt(w, dp, y), pt(-w, dp, y)], [0, 1, 0], dark, plain, X, Y); quad(o, [pt(-w, dp, y - .14), pt(w, dp, y - .14), pt(w, dp, y), pt(-w, dp, y)], N, wall, plain, X, Y);
          quad(o, [pt(-w, dp, y), pt(w, dp, y), pt(w, dp, y + 1), pt(-w, dp, y + 1)], N, rc, ru, X, Y); quad(o, [pt(-w, 0, y), pt(-w, dp, y), pt(-w, dp, y + 1), pt(-w, 0, y + 1)], [-tx, 0, -tz], rc, ru, X, Y); quad(o, [pt(w, 0, y), pt(w, dp, y), pt(w, dp, y + 1), pt(w, 0, y + 1)], [tx, 0, tz], rc, ru, X, Y); }
        if (gt === 1 && hash(ox, oz) < .42) { const w = bw * .45, y = b.y + 2.5; C.set(awn); quad(o, [pt(-w, .02, y + .12), pt(w, .02, y + .12), pt(w, 1.05, y - .3), pt(-w, 1.05, y - .3)], [nx * .37, .93, nz * .37], C.clone(), [[0, 1, -5], [5, 1, -5], [5, 0, -5], [0, 0, -5]], X, Y); } }
    }
    if (hip) continue;
    const T2 = THREE.ShapeUtils.triangulateShape(R.map((p) => new THREE.Vector2(p[0], p[1])), []); for (const t of T2) tri3(o, [R[t[0]][0], yr, R[t[0]][1]], [R[t[1]][0], yr, R[t[1]][1]], [R[t[2]][0], yr, R[t[2]][1]], [0, 1, 0], roof, -2, X, Y);
    if (tier < 2 && n <= 24) { const I = R.map((p, i) => { const a = R[(i + n - 1) % n], e = R[(i + 1) % n]; let ax = p[1] - a[1], az = -(p[0] - a[0]), bx = e[1] - p[1], bz = -(e[0] - p[0]); const la = Math.hypot(ax, az) || 1, lb = Math.hypot(bx, bz) || 1; ax /= la; az /= la; bx /= lb; bz /= lb; const d = 1 + ax * bx + az * bz, t = .24; return d < .25 ? [p[0] - bx * t, p[1] - bz * t] : [p[0] - (ax + bx) / d * t, p[1] - (az + bz) / d * t]; }); // the parapet has thickness
      for (let i = 0; i < n; i++) { const a = R[i], e = R[(i + 1) % n], ia = I[i], ie = I[(i + 1) % n], L = Math.hypot(e[0] - a[0], e[1] - a[1]) || 1, nx = (e[1] - a[1]) / L, nz = -(e[0] - a[0]) / L; quad(o, [[a[0], y1, a[1]], [e[0], y1, e[1]], [ie[0], y1, ie[1]], [ia[0], y1, ia[1]]], [0, 1, 0], wall, plain, X, Y); quad(o, [[ia[0], yr, ia[1]], [ie[0], yr, ie[1]], [ie[0], y1, ie[1]], [ia[0], y1, ia[1]]], [-nx, 0, -nz], dark, plain, X, Y); } }
    // what stands on the roof
    const areas = T2.map((t) => Math.abs((R[t[1]][0] - R[t[0]][0]) * (R[t[2]][1] - R[t[0]][1]) - (R[t[2]][0] - R[t[0]][0]) * (R[t[1]][1] - R[t[0]][1])) / 2), tot = areas.reduce((s, v) => s + v, 0) || 1; let rs = sd * 997;
    const rnd = () => { rs = (rs * 16807 + 11) % 2147483647; return (rs % 100000) / 100000; }, spot = () => { let v = rnd() * tot, i = 0; while (i < areas.length - 1 && v > areas[i]) v -= areas[i++]; const t = T2[i], a = R[t[0]], e = R[t[1]], g = R[t[2]]; let u = .15 + rnd() * .7, w = .15 + rnd() * .7; if (u + w > 1) { u = 1 - u; w = 1 - w; } const m = 1 - u - w; return [a[0] * m + e[0] * u + g[0] * w, a[1] * m + e[1] * u + g[1] * w]; };
    if (A > 60 && tier < 2) { const w = k === 1 ? 4.5 : 1.7, h = k === 1 ? 3.6 : 2.4, [x, z] = spot(), q4 = [[x - w, z - w], [x + w, z - w], [x + w, z + w], [x - w, z + w]]; // stair head, lift room
      for (let i = 0; i < 4; i++) { const a = q4[i], e = q4[(i + 1) % 4], nx = (e[1] - a[1]) / (2 * w), nz = -(e[0] - a[0]) / (2 * w); quad(o, [[a[0], yr, a[1]], [e[0], yr, e[1]], [e[0], yr + h, e[1]], [a[0], yr + h, a[1]]], [nx, 0, nz], wall, plain, X, Y); } quad(o, q4.map((p) => [p[0], yr + h, p[1]]), [0, 1, 0], roof, [[0, 0, -2], [0, 0, -2], [0, 0, -2], [0, 0, -2]], X, Y); }
    if (k === 0 && A > 40) { const nb = tier === 2 ? (sd3 < .5 ? 1 : 0) : Math.min(7, Math.max(1, Math.round(A / 60))), L = kit.boiler.get(key) || kit.boiler.set(key, []).get(key); for (let i = 0; i < nb; i++) { const [x, z] = spot(); L.push([x, yr, z, (rnd() - .5) * .3, .9 + rnd() * .2]); }
      if (tier < 2 && sd2 < .4) { const [x, z] = spot(); kit.dish.push([x, yr, z, rnd() * 6.28, 1]); } if (tier < 2 && town === 'haifa' && sd3 < .35) { const [x, z] = spot(); kit.tank.push([x, yr, z, 0, 1]); } }
    else if (k !== 0 && tier < 2) for (let i = 0; i < Math.min(6, Math.round(A / 140)); i++) { const [x, z] = spot(); kit.ac.push([x, yr, z, Math.round(rnd() * 3) * 1.5708, 1 + rnd() * .5]); }
  }
  const m = std({ vertexColors: true, roughness: .88, side: THREE.DoubleSide, shadowSide: THREE.BackSide, envMapIntensity: .9 }), U = { sunW: citySun, town: { value: TOWN[town] }, tSign: { value: signSheet(town) } };
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, U);
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec3 aW; attribute vec4 aX; attribute vec4 aY; varying vec3 vF; varying vec4 vX; varying vec4 vY; varying vec3 vWp; varying vec3 vNw;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvF=aW; vX=aX; vY=aY; vWp=position; vNw=normal;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\n${GLSL}`).replace('#include <color_fragment>', `#include <color_fragment>\n${MAIN}`).replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n roughnessFactor=mix(roughnessFactor,.07,gls);');
  };
  for (const o of cells.values()) { const g = new THREE.BufferGeometry(); attr(g, 'position', o.P, 3); attr(g, 'normal', o.N, 3); attr(g, 'color', o.K, 3); attr(g, 'aW', o.U, 3); attr(g, 'aX', o.X, 4); attr(g, 'aY', o.Y, 4); g.computeBoundingSphere(); const x = new THREE.Mesh(g, m); x.castShadow = x.receiveShadow = true; x.matrixAutoUpdate = false; grp.add(x); }
  const K = roofKit(), km = std({ vertexColors: true, roughness: .6, metalness: .1 }), inst = (g, L) => { if (!L.length) return; const o = new THREE.InstancedMesh(g, km, L.length); L.forEach((t, i) => { Q.setFromAxisAngle(UP, t[3]); M4.compose(V.set(t[0], t[1], t[2]), Q, S.set(t[4], t[4], t[4])); o.setMatrixAt(i, M4); }); o.receiveShadow = true; o.computeBoundingSphere(); grp.add(o); };
  for (const L of kit.boiler.values()) inst(K.boiler, L); inst(K.ac, kit.ac); inst(K.dish, kit.dish); inst(K.tank, kit.tank);
  grp.userData.tiers = tiers; return grp;
}
