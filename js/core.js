// Shared lighting: one sun with a sharp near shadow map and a baked whole-district map, plus warm haze.
import * as T from 'three';
import { SH } from './shadow.js';

// The season is chosen before anything loads: ?winter / ?autumn in the address, else what was picked last time.
export const WINTER = (() => { if (window.__WINTER !== undefined) return !!window.__WINTER; const q = new URLSearchParams(location.search); if (q.has('winter')) return true; if (q.has('autumn')) return false; try { return localStorage.getItem('kl130a-season') === 'winter'; } catch { return false; } })();

// What the graphics chip can do. LITE: a phone with a small one (Mali-G615 and the like). It gets shorter shaders, so that it can afford a sharp picture: the same maps and the same light, fewer looks at each.
export const GPU = (() => { try { const g = document.createElement('canvas').getContext('webgl2'), e = g.getExtension('WEBGL_debug_renderer_info'), n = String(g.getParameter(e ? e.UNMASKED_RENDERER_WEBGL : g.RENDERER)); g.getExtension('WEBGL_lose_context')?.loseContext(); return n; } catch { return ''; } })();
export const TOUCH = matchMedia('(pointer:coarse)').matches;
export const STRONG = window.__STRONG ?? (/Adreno[^0-9]*(7[3-9]\d|8\d\d)|Immortalis|Mali-G(7[1-9]\d|[89]\d\d)|Xclipse 9[3-9]\d|Apple (M\d|A1[6-9]|A2\d)/i.test(GPU) || /Apple/i.test(GPU) && (devicePixelRatio || 1) >= 3 && (navigator.hardwareConcurrency || 0) >= 6);
export const LITE = window.__LITE ?? (new URLSearchParams(location.search).has('lite') || TOUCH && !STRONG);

export const SUN = new T.Vector3(Math.cos(.868), 0, Math.sin(.868)).multiplyScalar(Math.cos(.227)); SUN.y = Math.sin(.227);   // 13 deg up, south-east, matches the sky photo
export const U = { tb: { value: new T.Vector4(0, -999, 0, 0) }, td: { value: new T.Vector2(1, 0) }, pm: { value: 0 }, time: { value: 0 }, refl: { value: null }, reflVP: { value: new T.Matrix4() }, reflOn: { value: 0 }, wet: { value: 1 }, hero: { value: new T.Vector3() }, noise: { value: null }, wall: { value: null }, cam: { value: new T.Vector3() }, fwd: { value: new T.Vector2(0, 1) }, fr: { value: 0 }, run: { value: new T.Vector4(0, 0, 0, 0) } };
const f = n => n.toFixed(5), SV = `vec3(${f(SUN.x)},${f(SUN.y)},${f(SUN.z)})`;
export const HAZE_COOL = 'vec3(.50,.52,.56)', HAZE_WARM = 'vec3(1.95,1.15,.55)';

// ---- Winter evening: 89 street lamps, bulbs over the doors, headlights. Each 8 m square knows its four strongest lamps; each lamp knows how far it sees in 512 directions, so walls and trunks throw shadows without a single shadow map.
export const LP = { uFL: { value: [new T.Vector3(0, -999, 0), new T.Vector3(0, -999, 0)] }, uLG: { value: null }, uLS: { value: null }, uLB: { value: null }, uSN1: { value: null }, uHL: { value: Array.from({ length: 4 }, () => new T.Vector4(0, -99, 0, 0)) }, uHD: { value: Array.from({ length: 4 }, () => new T.Vector4(1, 0, 0, 0)) }, uHC: { value: Array.from({ length: 4 }, () => new T.Vector3(1, .84, .58)) }, uOA: { value: Array.from({ length: 12 }, () => new T.Vector4(0, -999, 0, 0)) }, uOB: { value: Array.from({ length: 12 }, () => new T.Vector4(1, 1, 1, 1)) } };
const LAMPS = /* glsl */`
uniform highp sampler2D uLG,uLS; uniform vec4 uHL[4],uHD[4]; uniform vec3 uHC[4],uFL[2];
#ifdef RLN
// whatever moves throws a shadow away from each lamp and each headlamp: riders, cars and walkers as a dozen soft ellipsoids, worked out per pixel
bool gMv=false; void nearMove(vec3 p){ gMv=false; for(int i=0;i<OCN;i++){ vec3 c=p-uOA[i].xyz; if(dot(c,c)<64.){ gMv=true; break; } } }
float moved(vec3 p,vec3 l){ if(!gMv)return 1.; float s=1.; for(int i=0;i<OCN;i++){ vec3 c=p-uOA[i].xyz; float c2=dot(c,c); if(c2>64.)continue; float k=uOB[i].w,q=uOA[i].w; vec3 o=vec3(k*c.x-q*c.z,c.y,q*c.x+k*c.z)/uOB[i].xyz,d=vec3(k*l.x-q*l.z,l.y,q*l.x+k*l.z)/uOB[i].xyz; if(length(o+d)<1.45)continue; float t=-dot(o,d)/dot(d,d); if(t<=.0||t>=1.)continue; float r=length(o+d*t)+.6*smoothstep(.86,1.,t),pn=clamp(length(l)*t*.035,.05,.40); s*=mix(1.,.10+.90*smoothstep(1.02-pn,1.04+pn,r),smoothstep(64.,36.,c2)); } return s; }
#else
#define moved(p,l) 1.
#define nearMove(p)
#endif
vec3 lampSum(vec3 p,vec3 n,out vec3 dM,out vec3 cM){
  float jt=fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715)))); vec3 E=vec3(0.); dM=vec3(0.,1.,0.); cM=vec3(0.); float best=0.,sec=0.;
  nearMove(p); ivec2 g=clamp(ivec2((vec2(p.x,-p.z)+340.)/8.),ivec2(0),ivec2(144)); vec4 id=texelFetch(uLG,g,0)+.5;
  for(int i=0;i<${!LITE ? '4' : 'LAMPN'};i++){ int k=int(id[i])-1; if(k<0)break; vec4 a=texelFetch(uLG,ivec2(k,145),0),b=texelFetch(uLG,ivec2(k,146),0); vec3 l=a.xyz-p; float hd=length(l.xz),q=hd/a.w; if(q>=1.)continue;
    float d2=dot(l,l),d=sqrt(d2),nl=dot(n,l)/d; if(nl<=-.15)continue; nl=max((nl+.15)/1.15,0.);
    float u=fract(atan(l.z,-l.x)*.1591549)*512.-.5+(jt-.5)*2.6; int i0=int(floor(u)); float f=u-floor(u); ${LITE ? 'if(f>.5)i0++; f=0.; vec2 s0=texelFetch(uLS,ivec2(i0&511,k),0).rg*1.004,s1=s0;' : 'vec2 s0=texelFetch(uLS,ivec2(i0&511,k),0).rg*1.004,s1=texelFetch(uLS,ivec2((i0+1)&511,k),0).rg*1.004;'} float bi=q-.45/a.w,ti=q-.12/a.w;
    float w=mix(step(bi,s0.r),step(bi,s1.r),smoothstep(.2,.8,f)); if(w<=0.)continue; vec2 tk=vec2(step(ti,s0.g),step(ti,s1.g)); tk=max(tk,vec2(1.-smoothstep(.55,.12,ti-s0.g),1.-smoothstep(.55,.12,ti-s1.g))); w*=.22+.78*mix(tk.x,tk.y,f); if(i<2&&w*q<.8)w*=moved(p,l);
    float at=(1.-q*q)*(1.-q*q)*b.a/(d2+.6), lobe=a.w>20.?smoothstep(-.05,.62,l.y/d):1.; vec3 c=b.rgb*(at*lobe*w); E+=c*nl; float m=c.g*nl; if(m>best){sec=best;best=m;dM=l/d;cM=c;}else sec=max(sec,m); }
  for(int i=0;i<4;i++){ vec4 h=uHL[i]; if(h.w<=0.)continue; vec3 l=h.xyz-p; float d2=dot(l,l); if(d2>${LITE ? '900.' : '1600.'})continue; float d=sqrt(d2); vec3 q=-l/d; vec3 hd=normalize(vec3(uHD[i].x,0.,uHD[i].z)),hs=vec3(-hd.z,0.,hd.x); float fw=dot(q,hd); if(fw<=.12)continue; float ax=dot(q,hs)/fw,ay=q.y/fw-uHD[i].y, beam=0.; for(int s=-1;s<=1;s+=2){ float x=ax-float(s)*uHD[i].w*.9/max(d*fw,.4); ${LITE ? 'float x2=x*x,y1=SQ((ay+.035)/.075),y2=SQ((ay+.10)/.17); beam+=.70/SQ(1.+.5*(x2*9.+y1))+.42/SQ(1.+.5*(x2*2.2+y2))+.05*smoothstep(-1.1,-.1,ay)/(1.+x2); }' : 'beam+=.70*exp(-x*x*9.)*exp(-SQ((ay+.035)/.075))+.42*exp(-x*x*2.2)*exp(-SQ((ay+.10)/.17))+.07*exp(-x*x*.9)*smoothstep(-1.1,-.1,ay); }'} beam*=smoothstep(.035,-.015,ay-max(ax,0.)*.10); if(beam<=.002)continue; float nl=dot(n,l)/d; nl=max((nl+.12)/1.12,0.); vec3 cl=uHC[i]*(moved(p,l)*h.w*beam*1.25/(d2*.095+9.)*(1.-d2/1600.)); E+=cl*nl; float m=cl.g*nl; if(m>best){sec=best;best=m;dM=l/d;cM=cl;}else sec=max(sec,m); }
  if(abs(p.x-uFL[0].x)+abs(p.z-uFL[0].z)<34.) for(int i=0;i<2;i++){ vec3 l=uFL[i]-p; float d2=dot(l,l); if(d2<400.){ vec3 c=vec3(1.,.86,.62)*(260./(d2+18.))*SQ(1.-d2/400.)*smoothstep(.2,1.6,p.y-uFL[i].y+1.1); float nl=max(dot(n,l)/sqrt(d2)*.85+.15,0.); E+=c*nl; if(c.g*nl>best){sec=best;best=c.g*nl;dM=l/sqrt(d2);cM=c;} } }      // two floodlights at the foot of the tank
  { vec3 l=uHL[0].xyz-p; float d2=dot(l,l); E+=uHC[0]*(uHL[0].w*.018*(.65+.35*dot(n,l)/sqrt(d2+.01))/(d2+1.2)); }      // the beam comes back from the snow on to the rider
  cM*=smoothstep(.0,.55,1.-sec/max(best,1e-5));      // two lights of the same strength share one highlight: it fades where they change places
  return E; }`;

// Car windows after dark: you look through them at whatever is lit on the far side, and the road film on the glass catches the lamps
export const NIGHTGLASS = WINTER ? `{ vec3 gw=cameraPosition-vViewPosition*mat3(viewMatrix),gd=normalize(gw-cameraPosition); vec3 g0=texture2D(uLB,(vec2(gw.x,-gw.z)+340.)/1160.).rgb,g1=texture2D(uLB,(vec2(gw.x+gd.x*7.,-gw.z-gd.z*7.)+340.)/1160.).rgb; float dn=texture2D(uSN1,gw.xy*.9+gw.z*.7).r; outgoingLight+=g1*g1*vec3(.20,.21,.20)+g0*g0*(.05+.22*smoothstep(.45,.75,dn)); diffuseColor.a=clamp(diffuseColor.a*.62+dot(g0*g0,vec3(.03)),0.,.55); }\n` : '';
const C = T.ShaderChunk;
{
  const s = C.lights_fragment_begin, a = s.indexOf('#if ( NUM_DIR_LIGHTS > 0 ) && defined( RE_Direct )'), b = s.indexOf('#if ( NUM_RECT_AREA_LIGHTS > 0 )');
  if (a < 0 || b < 0) throw new Error('three.js light chunk changed');
  if (WINTER) C.lights_fragment_begin = s.slice(0, a) + /* glsl */`
#if defined( RE_Direct ) && defined( LAMPS )
  { vec3 lW = cameraPosition - vViewPosition * mat3( viewMatrix ), lN = inverseTransformDirection( geometryNormal, viewMatrix ), lD, lC, lE = lampSum( lW, lN, lD, lC );
    directLight.direction = normalize( ( viewMatrix * vec4( lD, 0. ) ).xyz ); directLight.color = lC; directLight.visible = true; gSun = lC; gShadow = 1.;
    #if defined( STANDARD ) || defined( PHYSICAL )
      reflectedLight.directDiffuse += lE * BRDF_Lambert( material.diffuseColor );
      float lH = saturate( dot( geometryNormal, directLight.direction ) ); if ( lH > 0. ${LITE ? '&& material.roughness < .62' : ''} ) reflectedLight.directSpecular += lC * lH * BRDF_GGX( directLight.direction, geometryViewDir, geometryNormal, material );
    #else
      reflectedLight.directDiffuse += lE * BRDF_Lambert( material.diffuseColor );
    #endif
  }
#endif
` + s.slice(b); else C.lights_fragment_begin = s.slice(0, a) + /* glsl */`
#if ( NUM_DIR_LIGHTS > 0 ) && defined( RE_Direct )
  DirectionalLight directionalLight = directionalLights[0];
  getDirectionalLightInfo( directionalLight, directLight );
  gSun = directLight.color; gShadow = 1.;
  #if defined( USE_SHADOWMAP ) && NUM_DIR_LIGHT_SHADOWS > 1
    vec3 sp0 = vDirectionalShadowCoord[0].xyz; float se = max( abs( sp0.x - .5 ), abs( sp0.y - .5 ) ) * 2.;
    float sNear = 1., sFar = 1.;
    if ( se < .99 ) { vec3 c0 = vDirectionalShadowCoord[0].xyz; c0.z += directionalLightShadows[0].shadowBias; float o = .85 / directionalLightShadows[0].shadowMapSize.x; sNear = .25 * ( texture( uSN, c0 + vec3( o, o * .4, 0. ) ) + texture( uSN, c0 + vec3( - o * .4, o, 0. ) ) + texture( uSN, c0 + vec3( - o, - o * .4, 0. ) ) + texture( uSN, c0 + vec3( o * .4, - o, 0. ) ) ); }
    vec4 sc1 = vDirectionalShadowCoord[1];
    #ifdef SOFTF
      { float n0 = fract(52.9829189*fract(dot(floor(gl_FragCoord.xy)+uFr*5.588238,vec2(.06711056,.00583715)))); sc1.xy += ( vec2( n0, fract( n0 * 7.13 ) ) - .5 ) * .0075; }   // crowns on cards: a ragged edge of light instead of a ruled line
    #endif
    if ( se > .80 ) { vec3 c1 = sc1.xyz; c1.z += directionalLightShadows[1].shadowBias; float o = .6 / directionalLightShadows[1].shadowMapSize.x; sFar = .5 * ( texture( uSF, c1 + vec3( o, o, 0. ) ) + texture( uSF, c1 - vec3( o, o, 0. ) ) ); if ( max( abs( sc1.x - .5 ), abs( sc1.y - .5 ) ) > .5 ) sFar = 1.; }
    gShadow = receiveShadow ? mix( sNear, sFar, smoothstep( .82, .98, se ) ) : 1.;
    directLight.color *= gShadow;
  #endif
  RE_Direct( directLight, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight );
#endif
` + s.slice(b);
}
C.shadowmap_pars_fragment = '#ifdef USE_SHADOWMAP\nuniform highp sampler2DShadow uSN,uSF;\n#endif\n' + C.shadowmap_pars_fragment;
C.common += (LITE ? '\n#define LITE\n#ifdef LEAF\n#define LAMPN 2\n#else\n#define LAMPN 3\n#endif\n' : '') + '\n#define SQ(x) ((x)*(x))\nvec3 gSun=vec3(0.);float gShadow=1.;\n' + (WINTER ? 'uniform sampler2D uLB,uSN1;\n' : '');
if (WINTER) { C.lights_physical_pars_fragment += LAMPS + '\n#define LAMPS\n'; C.lights_physical_fragment = SNOWTOP() + C.lights_physical_fragment; }
function SNOWTOP() { return /* glsl */`#if !defined( NOSNOW ) && !defined( BAKEG )
{ vec3 sW = cameraPosition - vViewPosition * mat3( viewMatrix ), sN = inverseTransformDirection( normal, viewMatrix ); vec3 sT = texture2D( uSN1, sW.xz * .31 ).rgb; float sK = smoothstep( .50, .74, sN.y + ( sT.r - .5 ) * .35 ); sK = max( sK, smoothstep( .72, .95, sT.r + .25 * sN.y ) * .10 );
  #ifdef SNOWK
  sK *= SNOWK;
  #endif
  diffuseColor.rgb = mix( diffuseColor.rgb, vec3( .80, .83, .88 ), sK ); roughnessFactor = mix( roughnessFactor, .72, sK ); metalnessFactor *= 1. - sK; }
#endif
`; }

// ---- Light worked out beforehand by ray tracing (see the bake folder): how much sky each spot sees and from where, and what the sunlit walls and lawns throw back.
// One set of numbers lights everything, houses and people alike: a volume of probes every 2.5 m that follows the terrain, eight layers high, and a half-metre map for the ground itself.
export const BK = { uBA: { value: null }, uBB: { value: null }, uBT: { value: null }, uBG: { value: null } };
{
  const get = T.ShaderChunk.lights_fragment_maps, old = 'iblIrradiance += getIBLIrradiance( geometryNormal );';
  if (!get.includes(old)) throw new Error('three.js ambient chunk changed');
  const rad = 'radiance += getIBLRadiance( geometryViewDir, geometryNormal, material.roughness );'; if (!get.includes(rad)) throw new Error('three.js radiance chunk changed');
  if (LITE) { const c = C.cube_uv_reflection_fragment, a = 'float mipF = fract( mip );'; if (!c.includes(a)) throw new Error('three.js cube chunk changed'); C.cube_uv_reflection_fragment = c.replace(a, 'mip = floor( mip + .5 ); float mipF = 0.;'); }
  C.lights_fragment_maps = get.replace(old, 'iblIrradiance += bakedLight( geometryNormal, geometryViewDir );').replace(rad, LITE ? 'if ( material.roughness > .55 ) radiance += iblIrradiance * .3183; else ' + rad : rad) + `
#if defined( USE_ENVMAP ) && defined( RE_IndirectSpecular )
  radiance = mix( gBounce, radiance, gOpen );
  #ifdef USE_CLEARCOAT
    clearcoatRadiance = mix( gBounce, clearcoatRadiance, gOpen );
  #endif
#endif`;
  C.envmap_physical_pars_fragment += /* glsl */`
#ifdef USE_ENVMAP
${WINTER ? '#define NIGHT' : ''}
#ifndef BKP
#define BKP .52
#endif
uniform highp sampler3D uBA,uBB; uniform highp sampler2D uBT,uBG; float gOpen=1.; vec3 gBounce=vec3(0.);
vec3 bakedLight( vec3 n, vec3 vd ){
  vec3 wn=inverseTransformDirection(n,viewMatrix), wp=cameraPosition-vViewPosition*mat3(viewMatrix), p=wp+wn*1.2;
  vec2 g=(vec2(p.x,-p.z)+341.25)/1162.5; float h=max(p.y-texture(uBT,g).r-.25,0.), k=log2(h/1.6+1.)/.66;
  vec3 q=vec3(g,(k+.5)/8.); vec4 a=texture(uBA,q), b=texture(uBB,q); float s=1.9*pow(max(a.x*a.x*1.368,.012),BKP); vec3 d=(a.yzw-.504)*3.;
  float e=max(0.,1.+dot(d,wn));
  #ifdef BAKEG
    float gm=texture(uBG,(vec2(wp.x,-wp.z)+340.)/1160.).r; float E=2.95*pow(max(gm*gm,.012),BKP)*e/max(.25,1.+d.y);
  #else
    float E=s*e;
  #endif
  E=max(E,.10); vec3 tint=vec3(.910,1.026,1.108)+vec3(.626,.700,.841)*wn.y; tint/=dot(tint,vec3(.3,.59,.11));
  vec3 bo=b.rgb*b.rgb*2.4; float by=(b.a-.504)*4.;
  vec3 R=inverseTransformDirection(reflect(-vd,n),viewMatrix); float vis=s*(1.+1.5*dot(d,R))/(1.9*max(.4,1.+dot(R,vec3(.45,1.04,.77))));
  gOpen=smoothstep(.05,.62,vis); gBounce=bo*.318*max(.4,1.+1.5*by*R.y-.6*dot(d.xz,R.xz));
  #ifdef NIGHT
    // blue hour: what is left of the sky, plus lamplight and skylight that has bounced between snow and walls up to five times (traced beforehand, bake/nbake.c)
    gBounce=bo*.318*max(.35,1.+1.5*by*R.y)+vec3(.006,.008,.012); return vec3(.165,.196,.268)*E*(.80+.30*wn.y)+bo*max(.15,1.+by*wn.y);
  #endif
  return tint*E+bo*max(.25,1.+by*wn.y-.45*dot(d.xz,wn.xz));
}
#endif`;
  // every material gets the four textures, whatever else it does to its own shader
  const P = T.Material.prototype, none = P.onBeforeCompile, wrap = f => { const w = function (s, r) { Object.assign(s.uniforms, BK, SH); if (WINTER) Object.assign(s.uniforms, LP); f.call(this, s, r); }; w.toString = () => String(f); return w; }, plain = wrap(none); Object.defineProperty(P, 'onBeforeCompile', { configurable: true, get() { return this._obw || plain; }, set(f) { this._obw = wrap(f); } });
}
export async function loadBake(terr, dir = 'data/') {
  const px = async u => { const b = await img(u), c = new OffscreenCanvas(b.width, b.height), x = c.getContext('2d', { willReadFrequently: true }); x.drawImage(b, 0, 0); b.close?.(); return x.getImageData(0, 0, c.width, c.height).data; }, N = 465, L = 8, [A, B, D] = await Promise.all((WINTER ? ['b1', 'n2', 'n3'] : ['b1', 'b2', 'b3']).map(k => px(`${dir}${k}.webp`))), a = new Uint8Array(N * N * L * 4), b = new Uint8Array(a.length);
  let o = 0; for (let k = 0; k < L; k++) for (let j = 0; j < N; j++) { let i = (((k >> 2) * N + j) * N * 4 + (k & 3) * N) * 4; for (let x = 0; x < N; x++, i += 4, o += 4) { a[o] = A[i]; a[o + 1] = A[i + 1]; a[o + 2] = A[i + 2]; a[o + 3] = D[i]; b[o] = B[i]; b[o + 1] = B[i + 1]; b[o + 2] = B[i + 2]; b[o + 3] = D[i + 1]; } }
  const vol = d => { const t = new T.Data3DTexture(d, N, N, L); t.format = T.RGBAFormat; t.type = T.UnsignedByteType; t.minFilter = t.magFilter = T.LinearFilter; t.unpackAlignment = 1; t.needsUpdate = true; t.onUpdate = () => { t.image.data = null; t.onUpdate = null; }; return t; };
  BK.uBA.value = vol(a); BK.uBB.value = vol(b); const hf = new Uint16Array(terr.f.length); for (let i = 0; i < hf.length; i++) hf[i] = T.DataUtils.toHalfFloat(terr.f[i]); const h = new T.DataTexture(hf, terr.n, terr.n, T.RedFormat, T.HalfFloatType); h.minFilter = h.magFilter = T.LinearFilter; h.needsUpdate = true; BK.uBT.value = h;
  const g = new T.Texture(await img(`${dir}b0.webp`)); g.format = T.RedFormat; g.flipY = false; g.colorSpace = T.NoColorSpace; g.minFilter = T.LinearFilter; g.generateMipmaps = false; g.unpackAlignment = 1; g.needsUpdate = true; BK.uBG.value = g;
}
C.fog_pars_vertex = '#ifdef USE_FOG\nvarying vec3 vFogP;\n#endif'; C.fog_vertex = '#ifdef USE_FOG\nvFogP=mvPosition.xyz;\n#endif';
C.fog_pars_fragment = /* glsl */`#ifdef USE_FOG
  uniform vec3 fogColor; uniform float fogDensity; varying vec3 vFogP;
${WINTER ? `  vec3 hazeAt(vec3 vp){ vec3 d=vp*mat3(viewMatrix); float l=length(d); d/=l; vec3 ${LITE ? 'b=cameraPosition+d*min(l*.65,60.),h=texture2D(uLB,(vec2(b.x,-b.z)+340.)/1160.).rgb,g=h*h*2.;' : 'a=cameraPosition+d*min(l*.45,34.),b=cameraPosition+d*min(l*.85,90.); vec3 g=texture2D(uLB,(vec2(a.x,-a.z)+340.)/1160.).rgb,h=texture2D(uLB,(vec2(b.x,-b.z)+340.)/1160.).rgb; g=g*g+h*h;'} return vec3(.048,.056,.080)+vec3(.044,.028,.016)*exp(-max(d.y,0.)*5.)+g*.16*exp(-max(d.y,0.)*4.); }` : `  vec3 hazeAt(vec3 vp){ vec3 d=normalize(vp); float m=max(dot(d,(viewMatrix*vec4(${SV},0.)).xyz),0.); return ${HAZE_COOL}+${HAZE_WARM}*(pow(m,3.)*.40+pow(m,40.)*.8); }`}
#endif`;
C.fog_fragment = /* glsl */`#ifdef USE_FOG
  { float d=length(vFogP); float k=1.-exp(-max(d-6.,0.)*fogDensity); gl_FragColor.rgb=mix(gl_FragColor.rgb,hazeAt(vFogP),k*.92); if(any(isnan(gl_FragColor.rgb)))gl_FragColor.rgb=vec3(.05); gl_FragColor.rgb=clamp(gl_FragColor.rgb,0.,22.); }
#endif`;

// Render targets hold light above white where the phone allows it.
// phones get packed 11-11-10 float targets: half the memory traffic of RGBA16F, and the tone curve hides the difference
export const RT = { type: T.HalfFloatType, pack: false, get opt() { return RT.pack && RT.type === T.HalfFloatType ? { type: T.HalfFloatType, format: T.RGBFormat, internalFormat: 'R11F_G11F_B10F' } : { type: RT.type }; }, init(gl) { if (!gl.getExtension('EXT_color_buffer_float') && !gl.getExtension('EXT_color_buffer_half_float')) RT.type = T.UnsignedByteType; } };
// Once a buffer is on the graphics chip the copy in memory is dead weight.
export function release(o) { const f = function () { this.array = null; }; o.traverse(m => { const g = m.geometry; if (!g || m.userData.keep) return; if (!g.boundingSphere) g.computeBoundingSphere(); if (m.isInstancedMesh && m.frustumCulled && !m.boundingSphere) m.computeBoundingSphere(); for (const a of [...Object.values(g.attributes), g.index]) if (a && a.isBufferAttribute && !a.isInstancedBufferAttribute && a.usage === T.StaticDrawUsage) a.onUpload(f); }); }
export const NOISE = /* glsl */`uniform sampler2D uNoise; vec3 N3(vec2 p){return texture(uNoise,p).rgb;}`;
export async function img(url) { const r = await fetch(url); if (!r.ok) throw new Error(url + ' ' + r.status); return createImageBitmap(await r.blob(), { colorSpaceConversion: 'none', premultiplyAlpha: 'none' }); }

// Scanned Poly Haven materials live in two texture arrays: colour, and normal.xy + roughness.
export async function textureArrays(gl, renderer, base, names, size, tick, astc) {
  // block-compressed on the graphics chip when it can: a ninth of the memory, no decoding, ready-made mip levels
  const ext = astc && gl.getExtension('WEBGL_compressed_texture_astc'); if (ext) try { const an = gl.getExtension('EXT_texture_filter_anisotropic'); return await Promise.all(['d', 'n'].map(async (k, i) => { const r = await fetch(`tex512/${astc}_${k}.astc.bin`); if (!r.ok) throw r.status; const b = await r.arrayBuffer(), [sz, n, lv, bl] = new Uint32Array(b, 0, 4), t = gl.createTexture(), F = ext[i ? `COMPRESSED_RGBA_ASTC_${bl}x${bl}_KHR` : `COMPRESSED_SRGB8_ALPHA8_ASTC_${bl}x${bl}_KHR`]; gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false); gl.bindTexture(gl.TEXTURE_2D_ARRAY, t); gl.texStorage3D(gl.TEXTURE_2D_ARRAY, lv, F, sz, sz, n); let o = 16; for (let l = 0; l < lv; l++) { const w = Math.max(1, sz >> l), q = Math.ceil(w / bl) ** 2 * 16 * n; gl.compressedTexSubImage3D(gl.TEXTURE_2D_ARRAY, l, 0, 0, 0, w, w, n, F, new Uint8Array(b, o, q)); o += q; }
    for (const [p, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.REPEAT], [gl.TEXTURE_WRAP_T, gl.REPEAT]]) gl.texParameteri(gl.TEXTURE_2D_ARRAY, p, v); if (an) gl.texParameterf(gl.TEXTURE_2D_ARRAY, an.TEXTURE_MAX_ANISOTROPY_EXT, 6); if (gl.getError()) throw 'gl'; const x = new T.DataArrayTexture(null, sz, sz, n), p = renderer.properties.get(x); p.__webglTexture = t; p.__webglInit = true; x.version = 0; p.__version = 0; renderer.state.reset(); for (let j = 0; j < names.length; j++) tick?.(); return x; })); } catch (e) { console.warn('astc', e); }
  const mk = srgb => { const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D_ARRAY, t); gl.texStorage3D(gl.TEXTURE_2D_ARRAY, Math.log2(size) + 1 | 0, srgb ? gl.SRGB8_ALPHA8 : gl.RGBA8, size, size, names.length); return t; };
  const D = mk(true), N = mk(false), cv = new OffscreenCanvas(size, size), cx = cv.getContext('2d', { willReadFrequently: false });
  await Promise.all(names.flatMap((n, i) => [[D, '_d'], [N, '_n']].map(async ([t, s]) => {
    const im = await img(`${base}${n}${s}.jpg`); const src = im.width === size ? im : (cx.clearRect(0, 0, size, size), cx.drawImage(im, 0, 0, size, size), cv);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false); gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.NONE); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4);
    gl.bindTexture(gl.TEXTURE_2D_ARRAY, t); gl.texSubImage3D(gl.TEXTURE_2D_ARRAY, 0, 0, 0, i, size, size, 1, gl.RGBA, gl.UNSIGNED_BYTE, src); im.close(); tick?.();
  })));
  const an = gl.getExtension('EXT_texture_filter_anisotropic');
  return [D, N].map(t => {
    gl.bindTexture(gl.TEXTURE_2D_ARRAY, t); gl.generateMipmap(gl.TEXTURE_2D_ARRAY); gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MAG_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_WRAP_S, gl.REPEAT); gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_WRAP_T, gl.REPEAT);
    if (an) gl.texParameterf(gl.TEXTURE_2D_ARRAY, an.TEXTURE_MAX_ANISOTROPY_EXT, 6);
    const x = new T.DataArrayTexture(null, size, size, names.length); const p = renderer.properties.get(x); p.__webglTexture = t; p.__webglInit = true; x.version = 0; p.__version = 0; renderer.state.reset(); return x;
  });
}
export function patch(mat, key, fn) { const prev = mat.onBeforeCompile, pk = mat.customProgramCacheKey?.bind(mat); mat.onBeforeCompile = (s, r) => { prev?.call(mat, s, r); fn(s, r); }; mat.customProgramCacheKey = () => key + (pk && prev ? '' : ''); return mat; }

export class Terrain {
  constructor(buf) { this.h = new Uint16Array(buf); this.n = 465; this.x0 = -340; this.s = 2.5; const f = new Float32Array(this.h.length); for (let i = 0; i < f.length; i++) f[i] = this.h[i] / 200; this.f = f; this.tex = new T.DataTexture(f, 465, 465, T.RedFormat, T.FloatType); this.tex.needsUpdate = true; }
  at(x, y) { let u = (x - this.x0) / this.s, v = (y - this.x0) / this.s; const m = this.n - 1.001; u = u < 0 ? 0 : u > m ? m : u; v = v < 0 ? 0 : v > m ? m : v; const i = u | 0, j = v | 0, a = u - i, b = v - j, F = this.f, k = j * this.n + i; return a + b < 1 ? F[k] + (F[k + 1] - F[k]) * a + (F[k + this.n] - F[k]) * b : F[k + this.n + 1] + (F[k + this.n] - F[k + this.n + 1]) * (1 - a) + (F[k + 1] - F[k + this.n + 1]) * (1 - b); }
}
// vertex-shader twin of Terrain.at, for grass, leaves and markings
export const TERR = /* glsl */`uniform highp sampler2D uTerr; float terr(vec2 e){ vec2 p=clamp((e+340.)/2.5,vec2(0.),vec2(463.99)); ivec2 i=ivec2(p); vec2 f=p-vec2(i); float a=texelFetch(uTerr,i,0).r,b=texelFetch(uTerr,i+ivec2(1,0),0).r,c=texelFetch(uTerr,i+ivec2(0,1),0).r,d=texelFetch(uTerr,i+ivec2(1,1),0).r; return f.x+f.y<1.?a+(b-a)*f.x+(c-a)*f.y:d+(c-d)*(1.-f.x)+(b-d)*(1.-f.y); }`;

// The town goes on past the edge of the map: three ranks of far blocks and tree tops along the horizon, drawn in the sky. x = how much of it covers the sky here, y = a lit window, z = rank
export const SKYLINE = /* glsl */`
float slh(float n){return fract(sin(n*127.1+3.7)*43758.5453);}
vec3 skyline(vec3 v){ if(v.y>.10||v.y<-.12)return vec3(0.); float az=atan(v.z,v.x),fy=max(fwidth(v.y),2e-4); vec3 o=vec3(0.);
  for(int k=0;k<3;k++){ float K=float(k),n=mix(150.,64.,K*.5),u=(az+3.14159)/6.28318*n+K*.37,i=floor(u),f=u-i,a=slh(i+K*71.),b=slh(i*1.7+K*13.+9.);
    float sz=.55+.35*K, h=(a>.80?.050:a>.34?.027:.012)*sz*(.85+.3*b), x0=.04+.22*b,x1=1.-.20*slh(i+5.),fx=fwidth(az)*n/6.28318+1e-4; float in1=smoothstep(x0-fx,x0+fx,f)*smoothstep(x1+fx,x1-fx,f);
    float q=u*9.,tr=(.0075+.0065*slh(floor(q)+K)*(1.-SK2(fract(q)*2.-1.)*.7)+.004*slh(floor(q*2.7)))*sz; float m=max(smoothstep(h+fy,h-fy,v.y)*in1,smoothstep(tr+fy,tr-fy,v.y));
    vec2 g=vec2(f*26.,v.y/(.0042*sz)),c=floor(g),w=fract(g); float lit=in1*step(tr+.002,v.y)*step(v.y,h-.0022*sz)*step(.62,slh(c.x+c.y*57.+i*131.+K*7.))*step(abs(w.x-.5),.27)*step(abs(w.y-.5),.24)*smoothstep(.0030*sz,.0012*sz,fy);
    if(m>.001)o=mix(o,vec3(1.,lit,K),m); }
  return o; }`.replace('SK2(fract(q)*2.-1.)', '(fract(q)*2.-1.)*(fract(q)*2.-1.)');
