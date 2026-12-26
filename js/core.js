// Shared lighting: one sun with a sharp near shadow map and a baked whole-district map, plus warm haze.
import * as T from 'three';
import { SH } from './shadow.js';

export const SUN = new T.Vector3(Math.cos(.868), 0, Math.sin(.868)).multiplyScalar(Math.cos(.227)); SUN.y = Math.sin(.227);   // 13 deg up, south-east, matches the sky photo
export const U = { time: { value: 0 }, refl: { value: null }, reflVP: { value: new T.Matrix4() }, reflOn: { value: 0 }, wet: { value: 1 }, hero: { value: new T.Vector3() }, noise: { value: null }, cam: { value: new T.Vector3() }, fwd: { value: new T.Vector2(0, 1) }, fr: { value: 0 }, run: { value: new T.Vector4(0, 0, 0, 0) } };
const f = n => n.toFixed(5), SV = `vec3(${f(SUN.x)},${f(SUN.y)},${f(SUN.z)})`;
export const HAZE_COOL = 'vec3(.50,.52,.56)', HAZE_WARM = 'vec3(1.95,1.15,.55)';

const C = T.ShaderChunk;
{
  const s = C.lights_fragment_begin, a = s.indexOf('#if ( NUM_DIR_LIGHTS > 0 ) && defined( RE_Direct )'), b = s.indexOf('#if ( NUM_RECT_AREA_LIGHTS > 0 )');
  if (a < 0 || b < 0) throw new Error('three.js light chunk changed');
  C.lights_fragment_begin = s.slice(0, a) + /* glsl */`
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
C.common += '\nvec3 gSun=vec3(0.);float gShadow=1.;\n';

// ---- Light worked out beforehand by ray tracing (see the bake folder): how much sky each spot sees and from where, and what the sunlit walls and lawns throw back.
// One set of numbers lights everything, houses and people alike: a volume of probes every 2.5 m that follows the terrain, eight layers high, and a half-metre map for the ground itself.
export const BK = { uBA: { value: null }, uBB: { value: null }, uBT: { value: null }, uBG: { value: null } };
{
  const get = T.ShaderChunk.lights_fragment_maps, old = 'iblIrradiance += getIBLIrradiance( geometryNormal );';
  if (!get.includes(old)) throw new Error('three.js ambient chunk changed');
  C.lights_fragment_maps = get.replace(old, 'iblIrradiance += bakedLight( geometryNormal, geometryViewDir );') + `
#if defined( USE_ENVMAP ) && defined( RE_IndirectSpecular )
  radiance = mix( gBounce, radiance, gOpen );
  #ifdef USE_CLEARCOAT
    clearcoatRadiance = mix( gBounce, clearcoatRadiance, gOpen );
  #endif
#endif`;
  C.envmap_physical_pars_fragment += /* glsl */`
#ifdef USE_ENVMAP
#ifndef BKP
#define BKP .52
#endif
uniform highp sampler3D uBA,uBB; uniform highp sampler2D uBT,uBG; float gOpen=1.; vec3 gBounce=vec3(0.);
vec3 bakedLight( vec3 n, vec3 vd ){
  vec3 wn=inverseTransformDirection(n,viewMatrix), wp=cameraPosition-vViewPosition*mat3(viewMatrix), p=wp+wn*1.2;
  vec2 g=(vec2(p.x,-p.z)+341.25)/762.5; float h=max(p.y-texture(uBT,g).r-.25,0.), k=log2(h/1.6+1.)/.66;
  vec3 q=vec3(g,(k+.5)/8.); vec4 a=texture(uBA,q), b=texture(uBB,q); float s=1.9*pow(max(a.x*a.x*1.368,.012),BKP); vec3 d=(a.yzw-.504)*3.;
  float e=max(0.,1.+dot(d,wn));
  #ifdef BAKEG
    float gm=texture(uBG,(vec2(wp.x,-wp.z)+340.)/760.).r; float E=2.95*pow(max(gm*gm,.012),BKP)*e/max(.25,1.+d.y);
  #else
    float E=s*e;
  #endif
  E=max(E,.10); vec3 tint=vec3(.910,1.026,1.108)+vec3(.626,.700,.841)*wn.y; tint/=dot(tint,vec3(.3,.59,.11));
  vec3 bo=b.rgb*b.rgb*2.4; float by=(b.a-.504)*4.;
  vec3 R=inverseTransformDirection(reflect(-vd,n),viewMatrix); float vis=s*(1.+1.5*dot(d,R))/(1.9*max(.4,1.+dot(R,vec3(.45,1.04,.77))));
  gOpen=smoothstep(.05,.62,vis); gBounce=bo*.318*max(.4,1.+1.5*by*R.y-.6*dot(d.xz,R.xz));
  return tint*E+bo*max(.25,1.+by*wn.y-.45*dot(d.xz,wn.xz));
}
#endif`;
  // every material gets the four textures, whatever else it does to its own shader
  const P = T.Material.prototype, none = P.onBeforeCompile, wrap = f => { const w = function (s, r) { Object.assign(s.uniforms, BK, SH); f.call(this, s, r); }; w.toString = () => String(f); return w; }, plain = wrap(none); Object.defineProperty(P, 'onBeforeCompile', { configurable: true, get() { return this._obw || plain; }, set(f) { this._obw = wrap(f); } });
}
export async function loadBake(terr) {
  const px = async u => { const b = await img(u), c = new OffscreenCanvas(b.width, b.height), x = c.getContext('2d', { willReadFrequently: true }); x.drawImage(b, 0, 0); return x.getImageData(0, 0, b.width, b.height).data; }, N = 305, L = 8, [A, B, D] = await Promise.all(['b1', 'b2', 'b3'].map(k => px(`data/${k}.webp`))), a = new Uint8Array(N * N * L * 4), b = new Uint8Array(a.length);
  let o = 0; for (let k = 0; k < L; k++) for (let j = 0; j < N; j++) { let i = (((k >> 2) * N + j) * N * 4 + (k & 3) * N) * 4; for (let x = 0; x < N; x++, i += 4, o += 4) { a[o] = A[i]; a[o + 1] = A[i + 1]; a[o + 2] = A[i + 2]; a[o + 3] = D[i]; b[o] = B[i]; b[o + 1] = B[i + 1]; b[o + 2] = B[i + 2]; b[o + 3] = D[i + 1]; } }
  const vol = d => { const t = new T.Data3DTexture(d, N, N, L); t.format = T.RGBAFormat; t.type = T.UnsignedByteType; t.minFilter = t.magFilter = T.LinearFilter; t.unpackAlignment = 1; t.needsUpdate = true; t.onUpdate = () => { t.image.data = null; t.onUpdate = null; }; return t; };
  BK.uBA.value = vol(a); BK.uBB.value = vol(b); const hf = new Uint16Array(terr.f.length); for (let i = 0; i < hf.length; i++) hf[i] = T.DataUtils.toHalfFloat(terr.f[i]); const h = new T.DataTexture(hf, terr.n, terr.n, T.RedFormat, T.HalfFloatType); h.minFilter = h.magFilter = T.LinearFilter; h.needsUpdate = true; BK.uBT.value = h;
  const g = new T.Texture(await img('data/b0.webp')); g.format = T.RedFormat; g.flipY = false; g.colorSpace = T.NoColorSpace; g.minFilter = T.LinearFilter; g.generateMipmaps = false; g.unpackAlignment = 1; g.needsUpdate = true; BK.uBG.value = g;
}
C.fog_pars_vertex = '#ifdef USE_FOG\nvarying vec3 vFogP;\n#endif'; C.fog_vertex = '#ifdef USE_FOG\nvFogP=mvPosition.xyz;\n#endif';
C.fog_pars_fragment = /* glsl */`#ifdef USE_FOG
  uniform vec3 fogColor; uniform float fogDensity; varying vec3 vFogP;
  vec3 hazeAt(vec3 vp){ vec3 d=normalize(vp); float m=max(dot(d,(viewMatrix*vec4(${SV},0.)).xyz),0.); return ${HAZE_COOL}+${HAZE_WARM}*(pow(m,3.)*.40+pow(m,40.)*.8); }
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
  constructor(buf) { this.h = new Uint16Array(buf); this.n = 305; this.x0 = -340; this.s = 2.5; const f = new Float32Array(this.h.length); for (let i = 0; i < f.length; i++) f[i] = this.h[i] / 200; this.f = f; this.tex = new T.DataTexture(f, 305, 305, T.RedFormat, T.FloatType); this.tex.needsUpdate = true; }
  at(x, y) { let u = (x - this.x0) / this.s, v = (y - this.x0) / this.s; const m = this.n - 1.001; u = u < 0 ? 0 : u > m ? m : u; v = v < 0 ? 0 : v > m ? m : v; const i = u | 0, j = v | 0, a = u - i, b = v - j, F = this.f, k = j * this.n + i; return a + b < 1 ? F[k] + (F[k + 1] - F[k]) * a + (F[k + this.n] - F[k]) * b : F[k + this.n + 1] + (F[k + this.n] - F[k + this.n + 1]) * (1 - a) + (F[k + 1] - F[k + this.n + 1]) * (1 - b); }
}
// vertex-shader twin of Terrain.at, for grass, leaves and markings
export const TERR = /* glsl */`uniform highp sampler2D uTerr; float terr(vec2 e){ vec2 p=clamp((e+340.)/2.5,vec2(0.),vec2(303.99)); ivec2 i=ivec2(p); vec2 f=p-vec2(i); float a=texelFetch(uTerr,i,0).r,b=texelFetch(uTerr,i+ivec2(1,0),0).r,c=texelFetch(uTerr,i+ivec2(0,1),0).r,d=texelFetch(uTerr,i+ivec2(1,1),0).r; return f.x+f.y<1.?a+(b-a)*f.x+(c-a)*f.y:d+(c-d)*(1.-f.x)+(b-d)*(1.-f.y); }`;
