// Real people: scanned-look models on a 22-bone skeleton, motion-captured clips, posed on the CPU once per frame and drawn in batches.
// Models and standing clips: Microsoft Rocketbox (MIT). Walking: CMU motion capture, matched frame by frame (motion.js). Bone matrices of everyone in view go into one float texture.
import * as T from 'three';
import { NOISE, U, WINTER } from './core.js';
import { arc } from './ragdoll.js';
import { motionDB } from './motion.js';

const NB = 22, NC = 26, NX = 30, ROW = NX * 3, HEAD = 5, RUA = 11, RCL = 10, RFO = 12, RHA = 13;
const SKIN = /* glsl */`
attribute vec4 aJ,aW; attribute vec2 aUv; attribute float aF; attribute vec4 iT; attribute vec2 iR; uniform highp sampler2D uPose; varying vec3 vU; varying vec4 vTint; varying float vF,vHi;
float lay(){ float l=iR.y; if(aF<.5)return mod(l,64.); l=floor(l/64.); if(aF>3.5||(aF>1.5&&aF<2.5))return mod(l,64.); l=floor(l/64.); return aF<1.5?mod(l,64.):floor(l/64.); }
mat4 bone(float j){ int x=int(j+.5)*3,y=int(iR.x+.5); vec4 a=texelFetch(uPose,ivec2(x,y),0),b=texelFetch(uPose,ivec2(x+1,y),0),c=texelFetch(uPose,ivec2(x+2,y),0); return mat4(a.x,b.x,c.x,0.,a.y,b.y,c.y,0.,a.z,b.z,c.z,0.,a.w,b.w,c.w,1.); }
mat4 skin(){ mat4 m=bone(aJ.x)*aW.x+bone(aJ.y)*aW.y; if(aW.z>.004)m+=bone(aJ.z)*aW.z+bone(aJ.w)*aW.w; return m; }`;
const inflate = async u => { const b = await fetch(u).then(r => r.arrayBuffer()), h = new Uint8Array(b, 0, 2); return h[0] === 31 && h[1] === 139 ? new Response(new Blob([b]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer() : b; };
// December clothes without new models: every vertex learns which garment covers it; the shader pads it out and dyes it.
function dress(g, P, F, J, W, shawl) {
  const n = F.length, Z = new Uint8Array(n * 4); let top = -9, zf = -9; for (let i = 0; i < n; i++) if (F[i] === 4) { top = Math.max(top, P[i * 3 + 1]); zf = Math.max(zf, P[i * 3 + 2]); } const K = top > 1.5 ? 1 : top / 1.6;
  for (let i = 0; i < n; i++) { const y = P[i * 3 + 1], z = P[i * 3 + 2], o = i * 4;
    if (F[i] === 0) { let c = 0, h = 0, l = 0, b = 0; for (let k = 0; k < 4; k++) { const j = J[o + k], w = W[o + k]; if (!w) continue; if (j === 9 || j === 13) h += w; else if (j < 14) c += w; else if ([14, 18].includes(j)) { const u = Math.max(0, Math.min(1, (y - top * .435) / (top * .03))); c += w * u; l += w * (1 - u); } else if (y < top * .15) b += w; else l += w; } const s = c + h + l + b || 1; Z[o] = c / s * 255; Z[o + 1] = h / s * 255; Z[o + 2] = l / s * 255; Z[o + 3] = b / s * 255; }
    else if (F[i] === 4 && !shawl) { const d = top - y, front = Math.max(0, (z - zf + .12) / .12); Z[o] = 255 * Math.max(0, Math.min(1, ((.125 - front * .052) * K - d) / .008 + .5)); Z[o + 1] = 255 * Math.max(0, Math.min(1, (d - (.225 + front * .02) * K) / .012)); }
    else if (F[i] === 1) Z[o] = top - y < .135 * K ? 255 : 0; }
  g.setAttribute('aZ', new T.BufferAttribute(Z, 4, true));
}
const COAT = /* glsl */`varying vec4 vZ;varying vec3 vBP;
  float hh(float a){return fract(sin(dot(vTint,vec4(12.9,78.2,37.7,9.1))+a)*4375.5);}
  vec3 coatc(){ float k=hh(1.); return k<.22?vec3(.034,.034,.040):k<.36?vec3(.045,.062,.120):k<.50?vec3(.150,.100,.062):k<.60?vec3(.190,.030,.040):k<.70?vec3(.105,.118,.078):k<.80?vec3(.185,.185,.195):k<.90?vec3(.300,.235,.160):vec3(.080,.150,.185); }
  vec3 hatc(){ float k=hh(5.); return k<.35?vec3(.028,.026,.026):k<.55?vec3(.085,.055,.036):k<.70?vec3(.16,.17,.18):k<.85?vec3(.17,.035,.040):vec3(.06,.09,.17); }`;
export async function loadHumans(q) {
  const full = q.ppl === 2, S = full ? 1024 : 512, [buf, buh, pic] = await Promise.all([inflate('ppl/ppl.gz.bin'), inflate('ppl/ppl_h.gz.bin'), fetch(`ppl/skins${full ? '' : '_s'}.bin`).then(r => r.arrayBuffer())]), pl = new DataView(pic).getUint32(0, true), PI = JSON.parse(new TextDecoder().decode(new Uint8Array(pic, 4, pl)));
  const hl = new DataView(buf).getUint32(0, true), H = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 4, hl))), off = 4 + hl, nB = H.nb, nH = H.nh, L = nB + nH + H.no, NS = S / 2, NL = nB + nH;
  const arr = (w, L, rg) => { const t = new T.DataArrayTexture(new Uint8Array(w * w * L * (rg ? 2 : 4)), w, w, L); if (rg) t.format = T.RGFormat; else t.colorSpace = T.SRGBColorSpace; t.generateMipmaps = true; t.minFilter = T.LinearMipmapLinearFilter; t.magFilter = T.LinearFilter; t.anisotropy = full ? 6 : 3; t.unpackAlignment = 4; return t; };
  // bodies, then heads, then sheets of hair, lashes and headgear, all in one array; normals keep two channels
  const col = arr(S, L), nrm = arr(NS, NL, 1), cv = new OffscreenCanvas(S, S), cx = cv.getContext('2d', { willReadFrequently: true }), get = async (u, w) => { const im = await createImageBitmap(new Blob([new Uint8Array(pic, 4 + pl + PI[u][0], PI[u][1])], { type: 'image/webp' })); if (cv.width !== w) cv.width = cv.height = w; cx.clearRect(0, 0, w, w); cx.drawImage(im, 0, 0, w, w); im.close(); return cx.getImageData(0, 0, w, w).data; };
  const nm = i => i < nB ? `b${i}` : i < NL ? `h${i - nB}` : `o${i - NL}`; for (let i = 0; i < L; i++) col.image.data.set(await get(nm(i), S), i * S * S * 4);
  for (let i = 0; i < NL; i++) { const p = await get(nm(i) + '_n', NS), o = nrm.image.data, b = i * NS * NS * 2; for (let k = 0, e = NS * NS; k < e; k++) { o[b + k * 2] = p[k * 4]; o[b + k * 2 + 1] = p[k * 4 + 1]; } } col.needsUpdate = nrm.needsUpdate = true;
  for (const t of [col, nrm]) t.onUpdate = () => { t.image.data = null; t.onUpdate = null; };
  const clips = {}; for (const k in H.clips) { const c = H.clips[k], s = new Int16Array(buf, off + c.o, c.n * NC * 3), f = new Float32Array(c.n * NC * 4); for (let i = 0; i < c.n * NC; i++) { const x = s[i * 3] / 32767, y = s[i * 3 + 1] / 32767, z = s[i * 3 + 2] / 32767; f[i * 4] = x; f[i * 4 + 1] = y; f[i * 4 + 2] = z; f[i * 4 + 3] = Math.sqrt(Math.max(0, 1 - x * x - y * y - z * z)); } clips[k] = { id: k, q: f, t: Float32Array.from(c.t), n: c.n, fps: c.fps, len: c.n / c.fps, stride: c.stride, once: c.stride < 0, c: c.c, talk: /talk|angry|laugh/i.test(k) }; }
  const cls = {}; for (const k in H.cls) { const c = H.cls[k]; cls[k] = { off: Float32Array.from(c.off.flat()), ib: Float32Array.from(c.rb.flatMap(q => [-q[0], -q[1], -q[2], q[3]])), pb: Float32Array.from(c.pb.flat()) }; }
  const geo = (b, o, nv, ni, shawl) => { const g = new T.BufferGeometry(), s = new T.InterleavedBuffer(new Int16Array(b, o, nv * 12), 12), P = new Float32Array(nv * 3), n8 = new Int8Array(b, o, nv * 24), u8 = new Uint8Array(b, o, nv * 24), u16 = new Uint16Array(b, o, nv * 12), N = new Int8Array(nv * 4), UV = new Uint16Array(nv * 2), J = new Uint8Array(nv * 4), W = new Uint8Array(nv * 4), F = new Uint8Array(nv);
    for (let i = 0; i < nv; i++) { for (let k = 0; k < 3; k++) { P[i * 3 + k] = s.array[i * 12 + k] / 8000; N[i * 4 + k] = n8[i * 24 + 8 + k]; } F[i] = u8[i * 24 + 6]; UV[i * 2] = u16[i * 12 + 6]; UV[i * 2 + 1] = u16[i * 12 + 7]; for (let k = 0; k < 4; k++) { J[i * 4 + k] = u8[i * 24 + 16 + k]; W[i * 4 + k] = u8[i * 24 + 20 + k]; } }
    g.setAttribute('position', new T.BufferAttribute(P, 3)); g.setAttribute('normal', new T.BufferAttribute(N, 4, true)); g.setAttribute('aUv', new T.BufferAttribute(UV, 2, true)); g.setAttribute('aJ', new T.BufferAttribute(J, 4)); g.setAttribute('aW', new T.BufferAttribute(W, 4, true)); g.setAttribute('aF', new T.BufferAttribute(F, 1)); if (WINTER) dress(g, P, F, J, W, shawl); g.setIndex(new T.BufferAttribute(new Uint16Array(b, o + nv * 24, ni), 1)); return g; };
  const who = H.who.map(w => ({ id: w.id, c: w.c, pv: Float32Array.from(w.pv), lay: w.b + 64 * (nB + w.h) + 4096 * (NL + w.o) + 262144 * (NL + w.x), g: [geo(buh, ...w.l[0], w.id[0] === 'g'), geo(buf, off + w.l[1][0], w.l[1][1], w.l[1][2], w.id[0] === 'g'), geo(buf, off + w.l[2][0], w.l[2][1], w.l[2][2], w.id[0] === 'g')] }));
  const sw = H.bones.map(b => H.bones.indexOf(/ L /.test(b) ? b.replace(' L ', ' R ') : b.replace(' R ', ' L ')));
  return { clips, cls, who, col, nrm, par: H.par, sw, db: motionDB(buf, off + H.loco.o, H.loco), L };
}
export function crowd(D, q, max = 128) {
  const group = new T.Group(), data = new Float32Array(ROW * max * 4), tex = new T.DataTexture(data, ROW, max, T.RGBAFormat, T.FloatType); tex.minFilter = tex.magFilter = T.NearestFilter; tex.generateMipmaps = false; const all = [], ups = { value: tex };
  const HT = { value: 0 }, mat = new T.MeshStandardMaterial({ roughness: .8 }); mat.defines = { NMAP: '', NOSNOW: '' }; mat.onBeforeCompile = s => {
    s.uniforms.HT = HT; s.uniforms.uTB = U.tb; s.uniforms.uTD = U.td; s.uniforms.uPose = ups; s.uniforms.uCol = { value: D.col }; s.uniforms.uNrm = { value: D.nrm };
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\n' + SKIN).replace('#include <beginnormal_vertex>', 'mat4 sk=skin();vec3 objectNormal=normalize(mat3(sk)*normal);vU=vec3(aUv,lay());vF=aF;vTint=iT;vHi=fract(iR.x)*3.333;').replace('#include <begin_vertex>', WINTER ? `vZ=aZ;vBP=position;float pu=aF<.5?.030*aZ.x+.010*aZ.y+.007*aZ.z+.014*aZ.w:aF>3.5?.017*aZ.x+.022*aZ.y:0.;vec3 transformed=(sk*vec4(position+normal*pu,1.)).xyz;` : 'vec3 transformed=(sk*vec4(position,1.)).xyz;');
    if (WINTER) { s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 aZ;varying vec4 vZ;varying vec3 vBP;\n'); }
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
      uniform lowp sampler2DArray uCol; varying vec3 vU; varying vec4 vTint; varying float vF,vHi; float skinK;
      uniform lowp sampler2DArray uNrm; uniform float HT; ${WINTER ? 'uniform vec4 uTB; uniform vec2 uTD;' : ''}
      ${WINTER ? COAT : ''}
      vec3 hueR(vec3 c,float a){ const vec3 k=vec3(.57735); float co=cos(a); return c*co+cross(k,c)*sin(a)+k*dot(k,c)*(1.-co); }`)
      .replace('#include <map_fragment>', `vec4 tx=texture(uCol,vU); bool hair=vF>.5&&vF<1.5,eye=vF>1.5&&vF<2.5,face=vF>1.5&&vF!=3.; skinK=0.;
        if(hair){ float n=fract(52.9829189*fract(dot(gl_FragCoord.xy+5.588*HT,vec2(.06711056,.00583715)))); if(tx.a<.22+.5*n)discard; ${WINTER ? 'if(vZ.x>.5)discard;' : ''} }
        else if(face)skinK=eye?0.:smoothstep(.02,.10,tx.r-tx.b)*smoothstep(.06,.2,tx.r);
        else if(vF<.5){ float top=smoothstep(.87,.93,tx.a),bot=smoothstep(.66,.72,tx.a)*(1.-top); vec3 c=tx.rgb; c=mix(c,max(hueR(c,vTint.x),0.)*vTint.y,top); c=mix(c,max(hueR(c,vTint.z),0.)*vTint.w,bot); tx.rgb=c; skinK=(1.-top-bot)*smoothstep(.02,.10,tx.r-tx.b)*smoothstep(.10,.26,tx.r); } ${WINTER ? `if(vF<.5){ float lu=dot(tx.rgb,vec3(.33)),lm=dot(textureLod(uCol,vU,5.).rgb,vec3(.33)),fo=pow(clamp((lu+.04)/(lm+.04),.45,1.7),1.35); vec3 co=coatc(); float qu=step(hh(2.),.55)*smoothstep(.0,.35,abs(fract(vBP.y*13.)-.5)*2.); co*=mix(1.,.62+.45*qu,step(hh(2.),.55)*vZ.x)*fo; co*=1.-.55*smoothstep(.012,.004,abs(vBP.x))*step(.5,vZ.x); vec3 tr=mix(vec3(.030,.032,.042),vec3(.050,.045,.040),hh(3.))*fo; if(hh(4.)<.35)tr=tx.rgb*.7; vec3 gl=hh(6.)<.7?vec3(.030):co*1.4,bo=vec3(.022,.020,.019); vec3 c=co*vZ.x+gl*vZ.y+tr*vZ.z+bo*vZ.w; tx.rgb=c; skinK=0.; }
          else if(vF>3.5){ vec3 hc=hatc()*(.80+.35*sin(vBP.y*420.)*step(hh(7.),.6)); float k=smoothstep(.4,.6,vZ.x),q=smoothstep(.4,.6,vZ.y); tx.rgb=mix(mix(tx.rgb*vec3(1.06,.95,.93),hc,k),coatc()*1.6+vec3(.02),q); skinK*=(1.-k)*(1.-q); }` : ''} diffuseColor.rgb*=tx.rgb;`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor=eye?.07:hair?.46:mix(.86,.50+.12*(1.-tx.g),skinK);' + (WINTER ? `if(!eye&&!hair){ float up=inverseTransformDirection(normalize(vNormal),viewMatrix).y; vec3 s0=texture2D(uSN1,vBP.xz*1.7+hh(9.)).rgb,s1=texture2D(uSN1,vec2(vBP.x+vBP.z,vBP.y)*2.6+hh(8.)).rgb; float du=smoothstep(.50,.92,up+(s0.r-.5)*.9)*(.35+.6*hh(11.)); du=max(du,smoothstep(.66,.74,s1.r)*.45*(1.-skinK)); du*=1.-skinK; diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.72,.76,.82),du); }` : ''))
      .replace('#include <normal_fragment_maps>', `if(vF<.5||vF>3.5){ vec2 nx=texture(uNrm,vU).xy*2.-1.; vec3 nt=vec3(nx*1.2,sqrt(max(0.,1.-dot(nx,nx)))); vec3 q0=dFdx(vViewPosition),q1=dFdy(vViewPosition); vec2 s0=dFdx(vU.xy),s1=dFdy(vU.xy); vec3 q1p=cross(q1,normal),q0p=cross(normal,q0); vec3 tg=q1p*s0.x+q0p*s1.x,bt=q1p*s0.y+q0p*s1.y; float dt=max(dot(tg,tg),dot(bt,bt)); float sc=dt==0.?0.:inversesqrt(dt); normal=normalize(-tg*(nt.x*sc)+bt*(nt.y*sc)+normal*nt.z); }`)
      .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
        { float nl=dot(geometryNormal,directLight.direction),nv=max(dot(geometryNormal,geometryViewDir),0.),bk=max(dot(-geometryViewDir,directLight.direction),0.),cl=(1.-skinK)*(eye||hair?0.:1.); vec3 sl=gSun*gShadow;
          // skin: red light travels furthest under it, so the edge of a shadow turns warm, and thin places (ears, nostrils, fingers) glow when the light is behind them
          vec3 w=vec3(.50,.22,.12),wr=max((nl+w)/((1.+w)*(1.+w)),0.)-max(nl,0.); reflectedLight.directDiffuse+=sl*diffuseColor.rgb*RECIPROCAL_PI*wr*skinK*vec3(1.,.85,.75);
          float thin=pow(1.-nv,2.2); reflectedLight.directDiffuse+=sl*skinK*vec3(.42,.085,.035)*thin*(.10+.75*bk*bk);
          if(skinK>.05&&nl>0.){ PhysicalMaterial oil=material; oil.roughness=.30; reflectedLight.directSpecular=reflectedLight.directSpecular*mix(1.,.78,skinK)+sl*nl*skinK*.42*BRDF_GGX(directLight.direction,geometryViewDir,geometryNormal,oil); }
          // cloth: the nap stands up from the weave and catches light at the edges, from the sky as well as from the sun or a lamp
          float nap=pow(1.-nv,3.); vec3 fz=mix(diffuseColor.rgb,vec3(dot(diffuseColor.rgb,vec3(.33))),.35)+.022; reflectedLight.directDiffuse+=sl*fz*nap*cl*(.16*clamp(nl*.6+.4,0.,1.)+.34*bk*bk);
          reflectedLight.indirectDiffuse*=1.+cl*(1.15*pow(1.-nv,2.4)-.10); reflectedLight.indirectDiffuse*=mix(vec3(1.),vec3(1.07,.985,.95),skinK);
          if(hair)reflectedLight.directDiffuse+=sl*diffuseColor.rgb*(.10+.55*bk*bk*bk)*nap;
          if(vHi>.01)reflectedLight.indirectDiffuse+=vec3(.10,.42,1.)*vHi*(pow(1.-nv,2.6)*${WINTER ? '.34' : '.75'}+${WINTER ? '.007' : '.012'}); }      // somebody has a job for you: a thin blue edge, the colour of his mark on the map
        ${WINTER ? `
        if(uTB.w>.5){ vec3 d=cameraPosition-vViewPosition*mat3(viewMatrix)-uTB.xyz; if(d.y>-.2&&d.y<3.3&&abs(d.x*uTD.x-d.z*uTD.y)<7.7&&abs(d.x*uTD.y+d.z*uTD.x)<1.35){ float up=inverseTransformDirection(geometryNormal,viewMatrix).y; reflectedLight.indirectDiffuse+=diffuseColor.rgb*vec3(1.,.88,.68)*(.62+.45*up)*.95; } }      // sitting in a lit tram` : ''}`);
  }; mat.customProgramCacheKey = () => 'human5';
  const dep = new T.MeshDepthMaterial({ depthPacking: T.RGBADepthPacking }); dep.onBeforeCompile = s => { s.uniforms.uPose = ups; s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\n' + SKIN).replace('#include <begin_vertex>', 'vec3 transformed=(skin()*vec4(position,1.)).xyz;if(aF>.5&&aF<1.5)transformed=vec3(0.,-900.,0.);'); }; dep.customProgramCacheKey = () => 'humanD3';
  const sets = D.who.map((w, wi) => w.g.map(g0 => { if (!g0) return null; const cap = 40, g = new T.InstancedBufferGeometry(); for (const k in g0.attributes) g.setAttribute(k, g0.attributes[k]); g.setIndex(g0.index); const R = new T.InstancedBufferAttribute(new Float32Array(cap * 2), 2), C = new T.InstancedBufferAttribute(new Float32Array(cap * 4), 4); g.setAttribute('iR', R); g.setAttribute('iT', C); g.instanceCount = 0; const m = new T.Mesh(g, mat); m.customDepthMaterial = dep; m.frustumCulled = false; m.castShadow = m.receiveShadow = true; m.visible = false; group.add(m); return { m, g, R, C, n: 0, cap }; }));
  const Q = new Float32Array(NB * 4), P = new Float32Array(NB * 3), l = new Float32Array(4), par = D.par;
  let ground = null;
  const turn = (q, b) => { const k = b * 4, a = Q[k], f = Q[k + 1], g = Q[k + 2], h = Q[k + 3], [x, y, z, v] = q; Q[k] = v * a + x * h + y * g - z * f; Q[k + 1] = v * f - x * g + y * h + z * a; Q[k + 2] = v * g + x * f - y * a + z * h; Q[k + 3] = v * h - x * a - y * f - z * g; };
  function fk(c, s, from = 1, to = NB) { for (let b = from; b < to; b++) { const p = par[b], i = p * 4, a = Q[i], f = Q[i + 1], g = Q[i + 2], h = Q[i + 3], ox = c.off[b * 3] * s, oy = c.off[b * 3 + 1] * s, oz = c.off[b * 3 + 2] * s, ux = 2 * (f * oz - g * oy), uy = 2 * (g * ox - a * oz), uz = 2 * (a * oy - f * ox); P[b * 3] = P[p * 3] + ox + h * ux + f * uz - g * uy; P[b * 3 + 1] = P[p * 3 + 1] + oy + h * uy + g * ux - a * uz; P[b * 3 + 2] = P[p * 3 + 2] + oz + h * uz + a * uy - f * ux; } }
  // feet meet the ground they are over, not the ground under the hips: the pelvis sinks to the lower foot, each leg is solved as two bones
  // and a foot that bears weight stays where it was set down, however the body above it turns or slows
  function feet(o, c, s) {
    const m = o.mm, FT = o.ft ||= [{ on: 0, x: 0, z: 0, ox: 0, oz: 0 }, { on: 0, x: 0, z: 0, ox: 0, oz: 0 }], con = m ? db.contact(Math.floor(m.f), m.mir) : o.clip2 && o.mix > .02 ? 0 : 3, dt = Math.min(.1, api.clock - (o.fc ?? -9)), fresh = api.clock - (o.fc ?? -9) > .2; o.fc = api.clock;
    for (let e = 0; e < 2; e++) { const f = FT[e], t = (17 + e * 4) * 3, X = P[t], Z = P[t + 2]; if (fresh) { f.on = 0; f.ox = f.oz = 0; } if (con >> e & 1) { if (!f.on) { f.on = 1; f.x = X + f.ox; f.z = Z + f.oz; } f.ox = f.x - X; f.oz = f.z - Z; if (Math.hypot(f.ox, f.oz) > .17 * s) { f.on = 2; } if (f.on === 2) { const k = Math.exp(-dt * 11); f.ox *= k; f.oz *= k; if (Math.hypot(f.ox, f.oz) < .015) f.on = 0; } } else { f.on = 0; const k = Math.exp(-dt * 9); f.ox *= k; f.oz *= k; } }
    const gl = ground(P[48] + FT[0].ox, P[50] + FT[0].oz) - o.py3, gr = ground(P[60] + FT[1].ox, P[62] + FT[1].oz) - o.py3; if (Math.abs(gl) + Math.abs(gr) + Math.abs(FT[0].ox) + Math.abs(FT[0].oz) + Math.abs(FT[1].ox) + Math.abs(FT[1].oz) < .008) return; const cl = v => Math.max(-.22, Math.min(.22, v)), GL = cl(gl), GR = cl(gr), dn = Math.min(0, GL, GR); for (let b = 0; b < NB; b++) P[b * 3 + 1] += dn;
    for (const [h, g] of [[14, GL], [18, GR]]) { const d = g - dn, lk = FT[h === 14 ? 0 : 1]; if (Math.abs(d) + Math.abs(lk.ox) + Math.abs(lk.oz) < .003) continue; const k = h + 1, f = h + 2, v = (a, b) => [P[a * 3] - P[b * 3], P[a * 3 + 1] - P[b * 3 + 1], P[a * 3 + 2] - P[b * 3 + 2]], u = v(k, h), w = v(f, k), l1 = Math.hypot(...u), l2 = Math.hypot(...w), t = v(f, h); t[1] += d; t[0] += lk.ox; t[2] += lk.oz; const L = Math.hypot(...t), D = Math.min(L, (l1 + l2) * .999), n = t.map(e => e / L), a = (l1 * l1 - l2 * l2 + D * D) / (2 * D), r = Math.sqrt(Math.max(0, l1 * l1 - a * a)), e = u[0] * n[0] + u[1] * n[1] + u[2] * n[2]; let p = [u[0] - n[0] * e, u[1] - n[1] * e, u[2] - n[2] * e]; let m = Math.hypot(...p); if (m < .012) { p = [Math.sin(o.ry), 0, Math.cos(o.ry)]; m = 1; } const nu = [n[0] * a + p[0] / m * r, n[1] * a + p[1] / m * r, n[2] * a + p[2] / m * r], nw = [n[0] * D - nu[0], n[1] * D - nu[1], n[2] * D - nu[2]];
      const q1 = arc(u, nu), q2 = arc(w, nw); turn(q1, h); turn(q2, k); fk(c, s, k, h + 4); }
  }
  // the local pose: a clip (with a second one blended in), or a moment of the walking database; a change of clip fades out what was on show
  const LP = new Float32Array(NC * 4), TT = [0, 0, 0], db = D.db;
  function local(o, c) {
    const A = o.clip; let tx, ty, tz;
    if (o.mm) { const m = o.mm, f = Math.floor(m.f), x = m.f - f; db.pose(f, x, m.mir, D.sw, par, LP); db.hip(f, x, m.mir, TT); const r = c.pb[1] / D.cls.m.pb[1]; TT[0] *= r; TT[1] *= r; TT[2] *= r; for (let b = NB; b < NC; b++) { const k = b * 4, u = (b < 24 ? -1 : 1) * .09; LP[k] = 0; LP[k + 1] = 0; LP[k + 2] = u; LP[k + 3] = Math.sqrt(1 - u * u); } }
    else {
      const B = o.clip2, w = B ? o.mix : 0, cl = A.once ? Math.min(o.t * A.fps, A.n - 1.001) : o.t * A.fps % A.n, fa = Math.max(0, cl), a0 = Math.floor(fa) * NC * 4, a1 = (Math.floor(fa) + 1) % A.n * NC * 4, xa = fa % 1, fb = B ? o.t2 * B.fps % B.n : 0, b0 = Math.floor(fb) * NC * 4, xb = fb % 1;
      const i0 = Math.floor(fa) * 3, i1 = (Math.floor(fa) + 1) % A.n * 3, j0 = Math.floor(fb) * 3; tx = A.t[i0] * (1 - xa) + A.t[i1] * xa; ty = A.t[i0 + 1] * (1 - xa) + A.t[i1 + 1] * xa; tz = A.t[i0 + 2] * (1 - xa) + A.t[i1 + 2] * xa; if (w) { tx += (B.t[j0] - tx) * w; ty += (B.t[j0 + 1] - ty) * w; tz += (B.t[j0 + 2] - tz) * w; } { const f = c.pb[1] / D.cls[A.c].pb[1]; TT[0] = tx * f; TT[1] = ty * f; TT[2] = tz * f; }
      for (let b = 0; b < NC; b++) { const k = b * 4; let x = 0, y = 0, z = 0, v = 0; { const p = a0 + k, r = a1 + k, d = A.q[p] * A.q[r] + A.q[p + 1] * A.q[r + 1] + A.q[p + 2] * A.q[r + 2] + A.q[p + 3] * A.q[r + 3] < 0 ? -xa : xa, e = 1 - xa; x = A.q[p] * e + A.q[r] * d; y = A.q[p + 1] * e + A.q[r + 1] * d; z = A.q[p + 2] * e + A.q[r + 2] * d; v = A.q[p + 3] * e + A.q[r + 3] * d; }
        if (w) { const p = b0 + k, d = x * B.q[p] + y * B.q[p + 1] + z * B.q[p + 2] + v * B.q[p + 3] < 0 ? -w : w, e = 1 - w; x = x * e + B.q[p] * d; y = y * e + B.q[p + 1] * d; z = z * e + B.q[p + 2] * d; v = v * e + B.q[p + 3] * d; } LP[k] = x; LP[k + 1] = y; LP[k + 2] = z; LP[k + 3] = v; }
    }
    if (o.arms) for (const [cl, u] of o.arms) if (u > .001) for (let b = RCL; b < NC; b++) if (b <= RHA || b >= 24) { const k = b * 4, d = LP[k] * cl.q[k] + LP[k + 1] * cl.q[k + 1] + LP[k + 2] * cl.q[k + 2] + LP[k + 3] * cl.q[k + 3] < 0 ? -u : u, e = 1 - u; for (let i = 0; i < 4; i++) LP[k + i] = LP[k + i] * e + cl.q[k + i] * d; }
    for (let k = 0; k < NC * 4; k += 4) { const n = 1 / Math.hypot(LP[k], LP[k + 1], LP[k + 2], LP[k + 3]); LP[k] *= n; LP[k + 1] *= n; LP[k + 2] *= n; LP[k + 3] *= n; }
    if (o.dd > 45) { o.lp = o.io = null; return; }
    // carry the difference to the pose shown last and let it melt away
    if (o.fade) { if (o.lp && api.clock - o.lc < .25) { const io = o.io ||= new Float32Array(NC * 4 + 3), l = o.lp; for (let k = 0; k < NC * 4; k += 4) { const a = l[k], f = l[k + 1], g = l[k + 2], h = l[k + 3], x = -LP[k], y = -LP[k + 1], z = -LP[k + 2], v = LP[k + 3], W = h * v - a * x - f * y - g * z, s = W < 0 ? -1 : 1; io[k] = s * (h * x + a * v + f * z - g * y); io[k + 1] = s * (h * y - a * z + f * v + g * x); io[k + 2] = s * (h * z + a * y - f * x + g * v); io[k + 3] = s * W; } for (let i = 0; i < 3; i++) io[NC * 4 + i] = l[NC * 4 + i] - TT[i]; o.i0 = api.clock; o.i1 = o.fade; } o.fade = 0; }
    if (o.io) { let u = (api.clock - o.i0) / o.i1; if (u >= 1) o.io = null; else { u = 1 - u * u * u * (u * (u * 6 - 15) + 10); const io = o.io; for (let k = 0; k < NC * 4; k += 4) { let a = io[k] * u, f = io[k + 1] * u, g = io[k + 2] * u, h = io[k + 3] * u + 1 - u; const n = 1 / Math.hypot(a, f, g, h); a *= n; f *= n; g *= n; h *= n; const x = LP[k], y = LP[k + 1], z = LP[k + 2], v = LP[k + 3]; LP[k] = h * x + a * v + f * z - g * y; LP[k + 1] = h * y - a * z + f * v + g * x; LP[k + 2] = h * z + a * y - f * x + g * v; LP[k + 3] = h * v - a * x - f * y - g * z; } for (let i = 0; i < 3; i++) TT[i] += io[NC * 4 + i] * u; } }
    const l = o.lp ||= new Float32Array(NC * 4 + 3); l.set(LP); l[NC * 4] = TT[0]; l[NC * 4 + 1] = TT[1]; l[NC * 4 + 2] = TT[2]; o.lc = api.clock;
  }
  // look = extra turn of the head; arms = [pose clip, weight] for the right arm
  function pose(o, row, near) {
    const c = D.cls[D.who[o.w].c], s = o.s, ry = o.ry, sy = Math.sin(ry / 2), cy = Math.cos(ry / 2); local(o, c);
    let tx = TT[0], ty = TT[1], tz = TT[2]; if (o.lie) { const t = ty; ty = tz; tz = -t; }
    const S = Math.sin(ry), K = Math.cos(ry), base = row * ROW * 4;
    for (let b = 0; b < NB; b++) {
      const k = b * 4; let x = LP[k], y = LP[k + 1], z = LP[k + 2], v = LP[k + 3]; const p = par[b]; if (p < 0 && o.lie) { const k = Math.SQRT1_2, a = x, f = y, g = z, h = v; x = k * (a - h); y = k * (f + g); z = k * (g - f); v = k * (h + a); } let X, Y, Z, V;
      if (p < 0) { X = cy * x + sy * z; Y = cy * y + sy * v; Z = cy * z - sy * x; V = cy * v - sy * y; P[0] = o.px3 + s * (K * tx + S * tz); P[1] = o.py3 + s * ty; P[2] = o.pz3 + s * (-S * tx + K * tz); }
      else { const i = p * 4, a = Q[i], f = Q[i + 1], g = Q[i + 2], h = Q[i + 3]; X = h * x + a * v + f * z - g * y; Y = h * y - a * z + f * v + g * x; Z = h * z + a * y - f * x + g * v; V = h * v - a * x - f * y - g * z; const ox = c.off[b * 3] * s, oy = c.off[b * 3 + 1] * s, oz = c.off[b * 3 + 2] * s, ux = 2 * (f * oz - g * oy), uy = 2 * (g * ox - a * oz), uz = 2 * (a * oy - f * ox); P[b * 3] = P[p * 3] + ox + h * ux + f * uz - g * uy; P[b * 3 + 1] = P[p * 3 + 1] + oy + h * uy + g * ux - a * uz; P[b * 3 + 2] = P[p * 3 + 2] + oz + h * uz + a * uy - f * ux; }
      if (b === 1 && (o.ln || o.rl)) { const e = (o.ln || 0) / 2, r = (o.rl || 0) / 2, ax = K * e + S * r, az = -S * e + K * r, a = X, f = Y, g = Z, h = V; X = a + ax * h - az * f; Y = f + az * a - ax * g; Z = g + az * h + ax * f; V = h - ax * a - az * g; const q = 1 / Math.hypot(X, Y, Z, V); X *= q; Y *= q; Z *= q; V *= q; }   // leans into a start, a stop or a turn
      if ((b === HEAD || b === 3) && o.look) { const lk = o.look * (b === 3 ? .3 : .7), h2 = Math.sin(lk / 2), h1 = Math.cos(lk / 2), a = X, f = Y, g = Z, h = V; X = h1 * a + h2 * g; Y = h1 * f + h2 * h; Z = h1 * g - h2 * a; V = h1 * h - h2 * f; }
      Q[k] = X; Q[k + 1] = Y; Q[k + 2] = Z; Q[k + 3] = V;
    }
    if (o.rag) o.rag.apply(Q, P, par, () => fk(c, s)); else if (o.ik && o.dd < 18 && ground) feet(o, c, s);
    for (let b = 0; b < NB; b++) {
      const k = b * 4, X = Q[k], Y = Q[k + 1], Z = Q[k + 2], V = Q[k + 3];
      const a = c.ib[k], f = c.ib[k + 1], g = c.ib[k + 2], h = c.ib[k + 3], qx = V * a + X * h + Y * g - Z * f, qy = V * f - X * g + Y * h + Z * a, qz = V * g + X * f - Y * a + Z * h, qw = V * h - X * a - Y * f - Z * g, m00 = (1 - 2 * (qy * qy + qz * qz)) * s, m01 = 2 * (qx * qy - qz * qw) * s, m02 = 2 * (qx * qz + qy * qw) * s, m10 = 2 * (qx * qy + qz * qw) * s, m11 = (1 - 2 * (qx * qx + qz * qz)) * s, m12 = 2 * (qy * qz - qx * qw) * s, m20 = 2 * (qx * qz - qy * qw) * s, m21 = 2 * (qy * qz + qx * qw) * s, m22 = (1 - 2 * (qx * qx + qy * qy)) * s, bx = c.pb[b * 3], by = c.pb[b * 3 + 1], bz = c.pb[b * 3 + 2], t = base + b * 12;
      data[t] = m00; data[t + 1] = m01; data[t + 2] = m02; data[t + 3] = P[b * 3] - (m00 * bx + m01 * by + m02 * bz); data[t + 4] = m10; data[t + 5] = m11; data[t + 6] = m12; data[t + 7] = P[b * 3 + 1] - (m10 * bx + m11 * by + m12 * bz); data[t + 8] = m20; data[t + 9] = m21; data[t + 10] = m22; data[t + 11] = P[b * 3 + 2] - (m20 * bx + m21 * by + m22 * bz);
    }
    if (near) face(o, D.who[o.w].pv, base);
    if (o.hand) { const i = RHA * 3, k = RHA * 4; o.hand.position.set(P[i], P[i + 1], P[i + 2]); o.hand.quaternion.set(Q[k], Q[k + 1], Q[k + 2], Q[k + 3]); }
  }
  // fingers curl, eyes follow, lids blink, the jaw moves when he talks: small turns about their own pivots on top of the hand and the head
  const XP = [9, 22, 13, 24, 5, 5, 5, 5];
  function face(o, pv, base) {
    const c = api.clock + o.sd * 37, bl = c % (2.6 + o.sd * 2.8), blink = bl < .16 ? Math.sin(bl / .16 * Math.PI) : 0, sac = Math.floor(c * .7 + o.sd * 9), h = Math.sin(sac * 78.233) * 43758.5453, r = h - Math.floor(h), gy = o.gaze !== undefined ? o.gaze : (r - .5) * .5, gx = ((r * 7) % 1 - .5) * .16; o.gy = (o.gy || 0) + (gy - (o.gy || 0)) * .45;
    const talk = (o.talk || o.clip?.talk && !o.mm) ? Math.max(0, Math.sin(c * 11.3) * .5 + Math.sin(c * 7.1 + 1) * .4 + .1) * Math.max(0, Math.sin(c * 1.3) + .55) * .11 : 0;
    for (let i = 0; i < 8; i++) {
      let x = 0, y = 0, z = 0, w = 1; if (i < 4) { const k = (NB + i) * 4; x = LP[k]; y = LP[k + 1]; z = LP[k + 2]; w = LP[k + 3]; if (o.grip) { const a = (i < 2 ? -1 : 1) * o.grip * (i & 1 ? .5 : .32); if (i > 1) { x = 0; y = 0; z = Math.sin(a); w = Math.cos(a); } } } else if (i === 4) { x = Math.sin(talk); w = Math.cos(talk); } else if (i === 5) { const a = blink * .27 + gx * .2; x = Math.sin(a); w = Math.cos(a); } else { const a = Math.max(-.3, Math.min(.3, o.gy)) / 2; y = Math.sin(a); x = Math.sin(gx / 2); w = Math.sqrt(1 - x * x - y * y); }
      const m = base + XP[i] * 12, t = base + (NB + i) * 12, p = i * 3, X = pv[p], Y = pv[p + 1], Z = pv[p + 2], r00 = 1 - 2 * (y * y + z * z), r01 = 2 * (x * y - z * w), r02 = 2 * (x * z + y * w), r10 = 2 * (x * y + z * w), r11 = 1 - 2 * (x * x + z * z), r12 = 2 * (y * z - x * w), r20 = 2 * (x * z - y * w), r21 = 2 * (y * z + x * w), r22 = 1 - 2 * (x * x + y * y);
      for (let e = 0; e < 3; e++) { const a = data[m + e * 4], b = data[m + e * 4 + 1], f = data[m + e * 4 + 2], d = data[m + e * 4 + 3], n0 = a * r00 + b * r10 + f * r20, n1 = a * r01 + b * r11 + f * r21, n2 = a * r02 + b * r12 + f * r22; data[t + e * 4] = n0; data[t + e * 4 + 1] = n1; data[t + e * 4 + 2] = n2; data[t + e * 4 + 3] = a * X + b * Y + f * Z + d - n0 * X - n1 * Y - n2 * Z; }
    }
  }
  let order = null; for (const s of sets) for (const e of s) if (e) { e.m.onBeforeShadow = () => { e.g.instanceCount = e.ns; }; e.m.onAfterShadow = () => { e.g.instanceCount = e.n; }; }
  const hue = q.ppl === 2 ? [11, 30] : [6.5, 17], HQ = q.ppl === 2 ? 12 : 5;
  const api = { clock: 0, group, all, D, set ground(f) { ground = f; }, mirror(on) { for (const s of sets) for (const e of s) if (e) { e.g.instanceCount = on ? e.nm : e.n; e.m.visible = e.g.instanceCount > 0; } },
    joints(o) { pose(o, 0, 0); return Array.from(P); },
    add(id, o) { const w = D.who.findIndex(e => e.id === id); const a = { w, s: 1, ry: 0, px3: 0, py3: 0, pz3: 0, t: Math.random() * 9, t2: Math.random() * 9, mix: 0, look: 0, tint: [0, 1, 0, 1], on: true, sd: Math.random(), ...o }; if (typeof a.clip === 'string') a.clip = D.clips[a.clip]; if (typeof a.clip2 === 'string') a.clip2 = D.clips[a.clip2]; all.push(a); return a; },
    update(cam, dir, far) { let r = 0, hq = 0; HT.value = (HT.value + 1) % 16; for (const s of sets) for (const e of s) if (e) e.n = e.ns = e.nm = 0; for (const o of all) o.dd = o.on ? Math.hypot(o.px3 - cam.x, o.pz3 - cam.z) : 1e9; order ||= all.slice(); if (order.length !== all.length) order = all.slice(); order.sort((a, b) => a.dd - b.dd);
      for (const o of order) { o.seen = false; if (!o.on || r >= max) continue; const dx = o.px3 - cam.x, dz = o.pz3 - cam.z, d = o.dd; if (d > far || (d > 9 && dx * dir.x + dz * dir.z < d * .3)) continue; const lv = d < hue[0] && hq < HQ ? (hq++, 0) : d < hue[1] ? 1 : 2, e = sets[o.w][lv] || sets[o.w][1]; if (e.n >= e.cap) continue; pose(o, r, lv === 0); e.R.setXY(e.n, r + (o.hi ? Math.min(1, o.hi) * .3 : 0), D.who[o.w].lay); e.C.setXYZW(e.n, ...o.tint); e.n++; if (d < 42) e.ns = e.n; if (d < 26) e.nm = e.n; r++; o.seen = true; }
      tex.needsUpdate = r > 0; for (const s of sets) for (const e of s) if (e) { e.g.instanceCount = e.n; e.m.visible = e.n > 0; if (e.n) e.R.needsUpdate = e.C.needsUpdate = true; } } };
  return api;
}
