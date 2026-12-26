import * as THREE from 'three';

/** reflections of the real surroundings, shared by every car. k = 0: fall back to the sky map */
export const live = { liveCube: { value: null }, liveK: { value: 0 }, liveSize: { value: 128 } };

const ENV = THREE.ShaderChunk.envmap_physical_pars_fragment
  .replace('return PI * envMapColor.rgb * envMapIntensity;', 'return PI * envMapColor.rgb * envMapIntensity * skyOcc( worldNormal );')
  .replace('return envMapColor.rgb * envMapIntensity;', `vec3 e = envMapColor.rgb * envMapIntensity;
    if ( liveK > 0. && roughness < .6 ) { vec3 dx = dFdx( reflectVec ), dy = dFdy( reflectVec ); float l = max( roughness * 7.5, .5 * log2( max( dot( dx, dx ), dot( dy, dy ) ) * liveSize * liveSize * .3 + 1e-6 ) );
      e = mix( e, min( textureLod( liveCube, reflectVec, l ).rgb, vec3( 5. ) ) * REFL, liveK * ( 1. - smoothstep( .28, .6, roughness ) ) ); }
    return e * roadOcc( reflectVec );`);
if (!ENV.includes('liveCube') || !ENV.includes('skyOcc')) console.warn('car reflections: three.js shader changed');
const HEAD = (body, refl) => `\n#define REFL ${refl}\n varying vec3 vB; varying vec2 vU; uniform samplerCube liveCube; uniform float liveK, liveSize; float gOcc = 1.;
  float h31( vec3 p ) { p = fract( p * vec3( .1031, .1130, .0977 ) ); p += dot( p, p.yzx + 33.33 ); return fract( ( p.x + p.y ) * p.z ); }
  float skyOcc( vec3 n ) { ${body ? 'float d = saturate( .5 - n.y * .5 ); return gOcc * mix( 1., .22 + .78 * smoothstep( 0., .9, vB.y ), d );' : 'return gOcc;'} }
  float dn3( vec3 p ) { vec3 i = floor( p ), f = fract( p ); f = f * f * ( 3. - 2. * f ); return mix( mix( mix( h31( i ), h31( i + vec3( 1, 0, 0 ) ), f.x ), mix( h31( i + vec3( 0, 1, 0 ) ), h31( i + vec3( 1, 1, 0 ) ), f.x ), f.y ), mix( mix( h31( i + vec3( 0, 0, 1 ) ), h31( i + vec3( 1, 0, 1 ) ), f.x ), mix( h31( i + vec3( 0, 1, 1 ) ), h31( i + vec3( 1, 1, 1 ) ), f.x ), f.y ), f.z ); }
  float roadOcc( vec3 r ) { ${body ? 'float dn = smoothstep( .1, -.35, r.y ); return gOcc * mix( 1., .12 + .88 * smoothstep( .05, 1.3, vB.y * length( r.xz ) / max( -r.y, .04 ) ), dn );' : 'return gOcc;'} }\n`;
function patch(m, key, { body = true, refl = '1.', vert = ['', ''], frag = (s) => s } = {}) {
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, live); s.vertexShader = `varying vec3 vB; varying vec2 vU; ${vert[0]}\n` + s.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>\n vB = position; vU = uv; ${vert[1]}`);
    s.fragmentShader = frag(s.fragmentShader.replace('#include <common>', '#include <common>\n' + HEAD(body, refl)).replace('#include <envmap_physical_pars_fragment>', ENV));
  };
  m.customProgramCacheKey = () => 'car-' + key; return m;
}

const DM = ['attribute float dmg; varying float vD;', 'vD = dmg;'];
/** lacquer over a metallic base; atlas alpha cuts real openings; the inside of the shell is dark */
export function paintMaterial(map, orm, bump, { flake = .075, dust = .2, alpha = true } = {}) {
  const m = new THREE.MeshPhysicalMaterial({ map, roughnessMap: orm, metalnessMap: orm, clearcoatMap: orm, bumpMap: bump || null, bumpScale: .011, roughness: 1, metalness: 1, clearcoat: 1, clearcoatRoughness: .025, side: THREE.DoubleSide, shadowSide: THREE.DoubleSide, alphaTest: alpha ? .5 : 0 }); m.alphaToCoverage = alpha;
  return patch(m, `paint${flake}${dust}`, { refl: '.74', vert: DM, frag: (f) => f
    .replace('#include <common>', '#include <common>\n varying float vD; float gScr = 0.;')
    .replace('#include <metalnessmap_fragment>', `#include <metalnessmap_fragment>
      float dirt = ${dust.toFixed(2)} * smoothstep( .5, .12, vB.y ) * ( .55 + .45 * sin( vB.z * 9. + sin( vB.y * 31. ) * 1.7 ) ); diffuseColor.rgb = mix( diffuseColor.rgb, vec3( .30, .215, .135 ), dirt ); roughnessFactor = mix( roughnessFactor, .9, dirt );
      if ( vD > .01 ) { float str = dn3( vB * vec3( 70., 130., 5. ) ) * .6 + dn3( vB * vec3( 160., 290., 13. ) ) * .4, blot = dn3( vB * 17. ) * .5 + dn3( vB * 47. ) * .3 + dn3( vB * 131. ) * .2, t = vD * 1.25 - mix( str, blot, .55 ); gScr = smoothstep( -.03, .13, t ); float deep = smoothstep( .34, .5, t );
        vec3 under = mix( vec3( .33, .33, .34 ) * ( .75 + .5 * str ), vec3( .42, .42, .43 ) * ( .6 + .7 * str ), deep ); diffuseColor.rgb = mix( diffuseColor.rgb * ( 1. - .12 * min( vD, 1. ) ), under, gScr * .92 ); roughnessFactor = mix( roughnessFactor, mix( .8, .42, deep ), gScr ); metalnessFactor = mix( metalnessFactor, deep * .85, gScr ); roughnessFactor = max( roughnessFactor, min( .62, vD * 2.2 ) ); /* crumpled panels lose the mirror finish */ }
      if ( ! gl_FrontFacing ) { float cabin = smoothstep( .8, .95, vB.y ); diffuseColor.rgb = vec3( mix( .006, .05, cabin ) ); roughnessFactor = 1.; metalnessFactor = 0.; gOcc = mix( .1, .42, cabin ); }`)
    .replace('#include <clearcoat_normal_fragment_begin>', `vec3 clearcoatNormal = normal;
      { float px = length( fwidth( vB ) ), k = 1. - smoothstep( .0005, .0019, px ); if ( k > 0. && metalnessFactor > .1 ) { vec3 c = floor( vB * 900. ); vec3 h = vec3( h31( c ), h31( c + 17.3 ), h31( c + 41.7 ) ) - .5; normal = normalize( normal + h * ${flake.toFixed(3)} * k * 2. ); } }`)
    .replace('#include <lights_physical_fragment>', '#include <lights_physical_fragment>\n material.clearcoatRoughness = max( material.clearcoatRoughness, min( .6, vD * 2.2 ) ); material.clearcoat *= gl_FrontFacing ? ( 1. - dirt ) * ( 1. - gScr ) : 0.;') });
}

const trimFrag = (f) => f
  .replace('#include <common>', '#include <common>\n varying vec4 vRM;')
  .replace('#include <color_fragment>', `#include <color_fragment>
    gOcc = vRM.w; float pat = floor( vRM.z + .5 ), rgh = vRM.x, fw = length( fwidth( vU ) );
    if ( pat == 1. ) { vec2 g = vU / .0042; float k = 1. - smoothstep( .25, 1.1, fw / .0042 ), t = step( .5, fract( ( floor( g.x ) + floor( g.y ) ) * .25 ) ), a = abs( fract( mix( g.x, g.y, t ) ) - .5 ) * 2.; diffuseColor.rgb *= mix( 1.25, mix( .55, 2.3, t ) * ( 1.15 - .5 * a * a ), k ); }
    else if ( pat == 2. ) { vec2 q = vU / .015; q.x *= 1.1547; q.y += .5 * mod( floor( q.x ), 2. ); vec2 p = abs( fract( q ) - .5 ); float e = abs( max( p.x * 1.5 + p.y, p.y * 2. ) - 1. ), k = smoothstep( .012, .004, fw ); if ( e > .27 && k > .5 ) discard; diffuseColor.rgb *= mix( .4, 1., k ); }
    else if ( pat == 3. ) { vec2 g = vU / .0032; float k = 1. - smoothstep( .3, 1.2, fw / .0032 ); vec2 w = abs( fract( g ) - .5 ); diffuseColor.rgb *= 1. + k * ( .5 - 1.6 * w.x * w.y * 4. ) * .6; }`)
  .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = rgh;').replace('#include <metalnessmap_fragment>', 'float metalnessFactor = vRM.y;');
const V = ['attribute vec4 rm; varying vec4 vRM;', 'vRM = rm;'];

/** glass keeps its reflections opaque while the tint stays see-through */
const glassFrag = (f) => f.replace('#include <opaque_fragment>', `vec3 sp = totalSpecular; float sa = clamp( max( sp.r, max( sp.g, sp.b ) ), 0., .96 ), al = 1. - ( 1. - diffuseColor.a ) * ( 1. - sa ); gl_FragColor = vec4( ( ( totalDiffuse + totalEmissiveRadiance ) * diffuseColor.a + sp ) / max( al, .001 ), al );
  if ( vD > .02 ) { vec4 cr = crack( vB, vD ); gl_FragColor = vec4( mix( gl_FragColor.rgb, vec3( .62, .68, .7 ) * ( .35 + .65 * dot( totalDiffuse + sp, vec3( .33 ) ) + .25 ), cr.a ), max( gl_FragColor.a, cr.a ) ); }`).replace('#include <common>', '#include <common>\n' + CRACK);
/** cracked laminated windscreen: stars of radial and ring cracks around one or two points */
const CRACK = `varying float vD;
  float h11( float n ) { return fract( sin( n * 127.1 ) * 43758.5453 ); }
  float star( vec2 p, float k, float id ) {
    float r = length( p ), a = atan( p.y, p.x ) / 6.2831853 + .5, N = 17., wob = .0035 * sin( r * 31. + id * 5. ) + .002 * sin( r * 83. ), best = 0., px = fwidth( r ) + .0004;
    for ( int j = -1; j <= 1; j ++ ) { float c = mod( floor( a * N ) + float( j ), N ), h = h11( c + id * 31. ), len = ( .16 + 1.15 * h * h ) * k; float da = abs( fract( a + wob * ( h - .5 ) * 3. - ( c + .2 + .6 * h11( c * 3.1 + id ) ) / N + .5 ) - .5 ) * 6.2831853 * r; best = max( best, ( 1. - smoothstep( px * .3, px * 1.1 + .0004, da ) ) * smoothstep( len, len * .75, r ) ); }
    float cell = floor( a * N ), lr = pow( r * 9., .62 ), rc = floor( lr ), rr = pow( ( rc + .25 + .5 * h11( rc * 7.7 + cell * 1.3 + id ) ) , 1.613 ) / 9., on = step( .42 + .5 * r / k, h11( rc * 3.3 + cell * 9.1 + id * 2. ) );
    best = max( best, on * ( 1. - smoothstep( px * .3, px * 1.1 + .0004, abs( r - rr * ( 1. + .1 * ( fract( a * N ) - .5 ) ) ) ) ) * step( r, .62 * k ) );
    return max( best * .8, ( 1. - smoothstep( .02, .05 + .05 * k, r ) ) * .7 ); }
  vec4 crack( vec3 p, float k ) { vec2 q = vec2( p.x, ( p.y - 1.02 ) * 1.9 ); float a = star( q - vec2( .33, .02 ), k, 1. ); if ( k > .45 ) a = max( a, star( q - vec2( -.42, .1 ), k * .8, 2. ) ); return vec4( 1., 1., 1., clamp( a, 0., .9 ) ); }`;

let M; export function materials() {
  if (M) return M; M = {};
  M.trim = patch(new THREE.MeshStandardMaterial({ vertexColors: true, side: THREE.DoubleSide }), 'trim', { vert: V, frag: trimFrag });
  M.trimW = patch(new THREE.MeshStandardMaterial({ vertexColors: true, side: THREE.DoubleSide }), 'trimW', { body: false, vert: V, frag: trimFrag });
  const g = (o, k) => patch(new THREE.MeshPhysicalMaterial({ roughness: .02, metalness: 0, transparent: true, depthWrite: false, ...o }), k, { vert: DM, frag: glassFrag });
  M.glass = g({ color: 0x0b1512, opacity: .4, specularIntensity: 1, ior: 1.6 }, 'glass'); M.screen = g({ color: 0x0b1512, opacity: .12, side: THREE.DoubleSide, ior: 1.6 }, 'glass'); M.lens = g({ color: 0x9fb4c4, opacity: .05, ior: 1.6 }, 'glass'); M.lensRed = g({ color: 0x3a0204, opacity: .5, ior: 1.6 }, 'glass');
  M.crackIn = new THREE.ShaderMaterial({ uniforms: { map: { value: null }, cut: { value: 0 } }, side: THREE.BackSide, transparent: true, depthWrite: false, vertexShader: 'attribute float dmg; varying float vD; varying vec3 vB; varying vec2 vU; void main(){ vD = dmg; vU = uv; vB = position; gl_Position = projectionMatrix * modelViewMatrix * vec4( position, 1. ); }', fragmentShader: `uniform sampler2D map; uniform float cut; varying vec3 vB; varying vec2 vU; ${CRACK} void main(){ if ( vD < .02 || cut > .5 && texture2D( map, vU ).a > .5 ) discard; /* only where the roof is cut open */ float a = crack( vB, vD ).a; if ( a < .02 ) discard; gl_FragColor = vec4( vec3( .55, .6, .62 ), a * .6 );\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n}` }); /* the same cracks seen from the driver's seat */
  M.led = new THREE.MeshBasicMaterial({ color: new THREE.Color(5.5, 5.2, 4.7), side: THREE.DoubleSide }); return M;
}
