// Winter evening, 27 December, five past six: deep snow, sodium lamps, tracks that stay where you made them.
import * as T from 'three';
import { U, LP, TERR, NOISE, BK } from './core.js';
import { MASK } from './ground.js';

const PER = 204.8, TS = 25.6, TN = 8, TRES = 2048;                       // the track map: ten centimetres a texel, wrapped, filled tile by tile
export const WU = { uSW: { value: null }, uST: { value: null }, uTK: { value: null }, uTW: { value: new T.Vector3(0, 0, 90) } };
const HD = 'precision highp sampler2D;\n';
export const DEPTH = /* glsl */`uniform sampler2D uSW,uTK; uniform vec3 uTW;
vec2 suv(vec2 e){return (e+340.)/1160.;} // smooth over the half-metre texels, else every drift has facets
float sdep(vec2 e){ vec2 p=suv(e)*2320.-.5,i=floor(p),f=p-i,f2=f*f,f3=f2*f,w0=(1.-3.*f+3.*f2-f3)/6.,w1=(4.-6.*f2+3.*f3)/6.,w3=f3/6.,w2=1.-w0-w1-w3,g0=w0+w1,g1=w2+w3; vec2 a=(i+.5-1.+w1/g0)/2320.,b=(i+.5+1.+w3/g1)/2320.;
  float r=g0.y*(g0.x*textureLod(uSW,a,0.).r+g1.x*textureLod(uSW,vec2(b.x,a.y),0.).r)+g1.y*(g0.x*textureLod(uSW,vec2(a.x,b.y),0.).r+g1.x*textureLod(uSW,b,0.).r); return r*r*2.2; }
float sdl(vec2 e){ float r=textureLod(uSW,suv(e),0.).r; return r*r*2.2; }
vec2 trk(vec2 e){ vec2 d=abs(e-uTW.xy); return textureLod(uTK,e/${PER.toFixed(1)},0.).rg*step(max(d.x,d.y),uTW.z); }
float press(float dep,vec2 k){ return -min(dep*.80,.24)*k.r+min(.055,.012+dep*.14)*k.g; }`;

export async function loadWinter(terr, tx) {
  const data = t => { t.colorSpace = T.NoColorSpace; t.flipY = false; t.needsUpdate = true; return t; }, [S, GL, a, b, bin] = await Promise.all([tx('data/snow.webp', 0, 0, 1), tx('data/glow.webp', 0, 0, 1), tx('snow_a.jpg', 0, 1, 4, 1), tx('snow_b.jpg', 0, 1, 4, 1), fetch('data/winter.bin').then(r => r.arrayBuffer())]);
  for (const t of [S, GL]) { data(t); t.minFilter = T.LinearFilter; t.generateMipmaps = false; } data(a); data(b); WU.uSW.value = S; WU.uST.value = b; LP.uSN1.value = a; LP.uLB.value = GL;
  const hl = new Uint32Array(bin, 0, 1)[0], H = JSON.parse(new TextDecoder().decode(new Uint8Array(bin, 4, hl))), n = H.L.length, cs = H.n, gi = new Uint8Array(bin, 4 + hl, cs * cs * 4), sh = new Uint8Array(bin, 4 + hl + gi.length, n * H.S * 2);
  const C = [[1, .62, .29], [1, .70, .40], [1, .74, .40], [.80, .92, 1]], L = new Float32Array(n * 8);
  const near = (t, w) => { t.minFilter = t.magFilter = T.NearestFilter; t.generateMipmaps = false; t.unpackAlignment = 1; t.needsUpdate = true; return t; };
  H.L.forEach(([x, y, z, r, c, I], i) => { const s = r > 20; L.set([x, terr.at(x, y) + z, -y, r], i * 4); L.set([...C[c], H.PW[s ? 0 : 1] * I], (n + i) * 4); });
  LP.uLG.value = near(new T.DataTexture(gi, cs, cs, T.RGBAFormat)); LP.uLP.value = near(new T.DataTexture(L, n, 2, T.RGBAFormat, T.FloatType)); LP.uLS.value = near(new T.DataTexture(sh, H.S, n, T.RGFormat));
  // the same snow for the wheels, one metre fine
  const N = 1160, c = new OffscreenCanvas(N, N), x = c.getContext('2d', { willReadFrequently: true }); x.drawImage(S.image, 0, 0, N, N); const d = x.getImageData(0, 0, N, N).data, D = new Float32Array(N * N), P = new Uint8Array(N * N); for (let i = 0; i < D.length; i++) { D[i] = (d[i * 4] / 255) ** 2 * 2.2; P[i] = d[i * 4 + 2]; }
  const depth = (X, Y) => { const u = Math.max(0, Math.min(N - 1.01, X + 339.5)), v = Math.max(0, Math.min(N - 1.01, Y + 339.5)), i = u | 0, j = v | 0, f = u - i, g = v - j, k = j * N + i; return (D[k] * (1 - f) + D[k + 1] * f) * (1 - g) + (D[k + N] * (1 - f) + D[k + N + 1] * f) * g; };
  return { H, depth, bare: (X, Y) => P[Math.max(0, Math.min(N - 1, Y + 340 | 0)) * N + Math.max(0, Math.min(N - 1, X + 340 | 0))] / 255, L: H.L };
}

// ---- what snow looks like, for the blanket near the rider and for the bare terrain far away
const LOOK = /* glsl */`
  vec3 W1=texture(uST,e*.43).rgb, F1=texture(uSN1,e*.52).rgb, F2=texture(uSN1,(mat2(.8,.6,-.6,.8)*e)*.113+.3).rgb; vec3 nB=N3(e*.027+.3), nC=N3(e*.11+.7), nD=N3(e*.43);
  vec3 S=texture(uSW,suv(e)).rgb; float dep=S.r*S.r*2.2, tr=S.g, wo=S.b; vec2 tk=trk(e); float far=length(vW-cameraPosition), nk=1.-smoothstep(18.,60.,far);
  float ice=smoothstep(.75,.95,wo)*(1.-smoothstep(.05,.3,tr)); wo*=1.-ice;
  float jag=(nD.r-.5)*.16+(W1.r-.5)*.24*nk; tr=smoothstep(.25,.75,tr+jag);
  vec3 fresh=vec3(.80,.835,.89)*(.90+.16*F1.r+.10*(F2.r-.5)), pack=mix(vec3(.63,.645,.67),vec3(.50,.49,.47),smoothstep(.35,.7,nB.g))*(.70+.62*W1.r);
  float w=clamp(wo+jag*.55*step(.02,wo),0.,1.); vec3 dirt=mix(vec3(.40,.375,.34),vec3(.27,.245,.215),smoothstep(.3,.7,nC.b))*(.66+.70*W1.r), tar=vec3(.060,.057,.054)*(.75+.6*nD.g)+vec3(.05)*smoothstep(.55,.85,W1.r);
  vec3 road=mix(pack,dirt,smoothstep(.10,.30,w)); float bare=smoothstep(.55,.80,w+(nC.r-.5)*.16+(nB.r-.5)*.30); road=mix(road,tar,bare);
  vec3 c=mix(fresh,road,tr); float edge=smoothstep(.12,.45,tr)*smoothstep(.95,.6,tr); c=mix(c,c*vec3(.86,.84,.80),edge*.5*smoothstep(.45,.6,nB.b));
  // soot settles on the banks beside the road
  float sl=clamp((dep-.40)*1.6,0.,1.); c=mix(c,vec3(.52,.50,.47)*(.7+.5*W1.r),sl*.38*smoothstep(.35,.65,nC.g));
  c=mix(c,c*vec3(.80,.815,.84)*(.80+.35*W1.r),tk.r*(1.-tr*.6)*.75); c*=1.+.06*tk.g;
  float rough=mix(.82,mix(.60,.42,smoothstep(.2,.5,w)),tr); rough=mix(rough,.50,bare); 
  float sc=smoothstep(.60,.64,N3(e*vec2(.9,.13)).r)*.5+smoothstep(.62,.66,N3(e.yx*vec2(.8,.11)+.4).g)*.5; vec3 icec=mix(vec3(.30,.36,.40),vec3(.52,.57,.61),clamp(sc*.8+smoothstep(.5,.8,nC.r)*.6,0.,1.)); c=mix(c,icec,ice); rough=mix(rough,.13+.25*sc,ice);
  float slick=tr*(1.-bare)*smoothstep(.60,.74,nC.g+(nD.g-.5)*.3)*step(.02,wo+.03); rough=mix(rough,.24,slick*.8); c=mix(c,c*.80,slick*.6);
  // relief: drifts from the map, crust and trampling from scans, prints from the track map
  float q=.62; vec2 g=vec2(sdl(e+vec2(q,0.))-sdl(e-vec2(q,0.)),sdl(e+vec2(0.,q))-sdl(e-vec2(0.,q)))/(2.*q); g*=.9;
  if(nk>.35){ float t=.055; vec2 a=trk(e+vec2(t,0.)),b=trk(e-vec2(t,0.)),u=trk(e+vec2(0.,t)),v=trk(e-vec2(0.,t)); g+=smoothstep(.35,.7,nk)*vec2(press(dep,a)-press(dep,b),press(dep,u)-press(dep,v))/(2.*t)*1.0; }
  vec2 fn=(F1.gb*2.-1.)*.55+(F2.gb*2.-1.)*.75, tn=(W1.gb*2.-1.)*mix(1.0,.55,step(.12,wo))*(.35+.65*nk); vec2 mn=mix(fn,tn*(1.-.6*bare),tr); mn=mix(mn,tn*1.1,tk.r*.7)*(1.-.92*ice)*(1.-.75*slick);
  vec3 wn=normalize(vec3(-g.x-uSlope.x+mn.x*.55,1.,g.y+uSlope.y-mn.y*.55));`;
const PARS = `${NOISE} ${MASK} ${DEPTH} uniform sampler2D uST; varying vec3 vW; vec2 uSlope; float wRough; vec3 wN; float wSpk;\n`;
const SPARK = /* glsl */`
  // frost glitter: a few grains in a thousand happen to face you
  float wS=wSpk; if(wS>0.){ vec3 V=normalize(cameraPosition-vW); vec2 cq=vec2(vW.x,-vW.z)*70.; vec2 id=floor(cq); vec3 h=fract(sin(vec3(dot(id,vec2(127.1,311.7)),dot(id,vec2(269.5,183.3)),dot(id,vec2(419.2,371.9))))*43758.5453); vec3 gN=normalize(vec3(h.x-.5,.75,h.y-.5)); vec3 Hh=normalize((vec4(directLight.direction,0.)*viewMatrix).xyz+V); float s=smoothstep(.9965,.9995,dot(gN,Hh))*step(.55,h.z)*smoothstep(.5,.2,length(fract(cq)-.5)); reflectedLight.directSpecular+=directLight.color*s*wS*2.6; }`;
function snowMat(name, extra) {
  const m = new T.MeshStandardMaterial({ color: 0xffffff, roughness: 1, metalness: 0 }); m.name = name; m.defines = { ...m.defines, BAKEG: '', NOSNOW: '' };
  m.onBeforeCompile = s => { Object.assign(s.uniforms, WU, { uNoise: U.noise, uM1: { value: null }, uM2: { value: null } }); extra?.(s);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\n' + PARS).replace('#include <map_fragment>', `vec2 e=vec2(vW.x,-vW.z); { vec3 gn=normalize(cross(dFdx(vW),dFdy(vW))); if(gn.y<0.)gn=-gn; uSlope=vec2(0.); } ${LOOK} wN=wn; wRough=rough; wSpk=(1.-tr)*(1.-smoothstep(5.,11.,far))+.35*tr*(1.-bare)*(1.-smoothstep(4.,8.,far)); diffuseColor.rgb*=c;`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor=wRough;').replace('#include <normal_fragment_maps>', 'normal=normalize((viewMatrix*vec4(wN,0.)).xyz);').replace('#include <lights_fragment_end>', '#include <lights_fragment_end>\n' + SPARK); };
  m.customProgramCacheKey = () => name; return m;
}
export const farSnow = () => snowMat('snowfar', s => { s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vW;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvW=position;'); });

// Three nested grids that travel with the rider: 15 cm, 60 cm and 2.4 m between points. They carry the drifts, the banks and the ruts as real shape.
export function buildBlanket(terr, q) {
  const G = new T.Group(), M = q.blanket ?? 160, mk = (cell, hole) => {
    const g = new T.BufferGeometry(), P = new Float32Array((M + 1) ** 2 * 3), I = []; for (let j = 0, k = 0; j <= M; j++) for (let i = 0; i <= M; i++) { P[k++] = (i - M / 2) * cell; P[k++] = 0; P[k++] = (j - M / 2) * cell; } const h = hole / cell; for (let j = 0; j < M; j++) for (let i = 0; i < M; i++) { if (hole && Math.max(Math.abs(i + .5 - M / 2), Math.abs(j + .5 - M / 2)) < h) continue; const a = j * (M + 1) + i, b = a + 1, c = a + M + 1, d = c + 1; I.push(a, b, d, a, d, c); }
    g.setAttribute('position', new T.BufferAttribute(P, 3)); g.setIndex(I); for (let i = 0; i < I.length; i += 3) { }
    const uo = { value: new T.Vector2() }, m = snowMat('blanket' + (hole ? 1 : 0), s => { Object.assign(s.uniforms, { uTerr: { value: terr.tex }, uLift: { value: terr.liftTex }, uO: uo });
      s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\nvarying vec3 vW; uniform vec2 uO; uniform sampler2D uLift; ${TERR}${DEPTH}`).replace('#include <beginnormal_vertex>', 'vec3 objectNormal=vec3(0.,1.,0.);').replace('#include <begin_vertex>', /* glsl */`
        vec2 e=uO+position.xz; float dp=sdep(e); vec2 k=trk(e); float y=terr(e)+textureLod(uLift,(e+340.)/1160.,0.).r*.255+dp+press(dp,k)+.004; ${hole ? `{ vec2 d=abs(position.xz); y-=.05*smoothstep(${(hole + cell * 3).toFixed(2)},${hole.toFixed(2)},max(d.x,d.y)); }` : ''} vec3 transformed=vec3(e.x,y,-e.y); vW=transformed;`); });
    m.side = T.DoubleSide; const o = new T.Mesh(g, m); o.frustumCulled = false; o.receiveShadow = false; o.matrixAutoUpdate = false; o.renderOrder = -2; o.userData = { uo, cell, keep: 1 }; G.add(o); return o; };
  const A = M * .15 / 2, B = M * .6 / 2, L = [mk(.15, 0), mk(.6, A - 1.6), mk(2.4, B - 5)];
  G.userData.keep = 1; G.move = (x, y, fx, fy) => { const cx = x + fx * (A * .55), cy = y + fy * (A * .55); for (const o of L) { const s = 4.8; o.userData.uo.value.set(Math.round(cx / s) * s, Math.round(cy / s) * s); } }; G.L = L; return G;
}

// ---- tracks: every print and wheel mark is remembered in its tile and drawn again when you come back
export function buildTracks(renderer, H) {
  const rt = new T.WebGLRenderTarget(TRES, TRES, { format: T.RGFormat, type: T.UnsignedByteType, depthBuffer: false, magFilter: T.LinearFilter, minFilter: T.LinearFilter, wrapS: T.RepeatWrapping, wrapT: T.RepeatWrapping, generateMipmaps: false }); WU.uTK.value = rt.texture;
  const MAX = 3000, g = new T.InstancedBufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3)); g.setIndex([0, 1, 2, 0, 2, 3]); const buf = new Float32Array(MAX * 6), ib = new T.InstancedInterleavedBuffer(buf, 6).setUsage(T.DynamicDrawUsage); g.setAttribute('aP', new T.InterleavedBufferAttribute(ib, 3, 0)); g.setAttribute('aS', new T.InterleavedBufferAttribute(ib, 3, 3));
  const m = new T.RawShaderMaterial({ glslVersion: T.GLSL3, uniforms: { o: { value: new T.Vector2() } }, depthTest: false, depthWrite: false, transparent: true, blending: T.CustomBlending, blendEquation: T.MaxEquation, blendSrc: T.OneFactor, blendDst: T.OneFactor, side: T.DoubleSide,
    vertexShader: `in vec3 position,aP,aS;uniform vec2 o;out vec2 v;flat out vec3 s;void main(){float w=aS.y*1.7,l=aS.x+(aS.z>1.5?aS.y*.7:0.);v=position.xy*vec2(l/aS.x,1.7);s=aS;vec2 p=position.xy*vec2(l,w)*.5;float c=cos(aP.z),q=sin(aP.z);vec2 e=aP.xy+vec2(c*p.x-q*p.y,q*p.x+c*p.y);gl_Position=vec4((e-o)/${TS.toFixed(1)}*2.-1.,0.,1.);}`,
    fragmentShader: `precision highp float;in vec2 v;flat in vec3 s;out vec4 c;void main(){float r,b;if(s.z>1.5){vec2 q=v;float w=mix(.62,1.,smoothstep(-.35,.45,q.x));w*=1.-.25*smoothstep(-.5,-1.,q.x);float d=length(vec2(q.x,q.y/w));r=smoothstep(1.08,.80,d);b=smoothstep(.85,1.1,d)*smoothstep(1.6,1.15,d);}else{float a=abs(v.y),e=1.;r=smoothstep(1.05,.78,a)*(.80+.20*step(.5,fract(v.x*s.x*.5/.09+a*.5)));b=smoothstep(.9,1.1,a)*smoothstep(1.65,1.2,a);}r*=min(s.z>1.5?1.:s.z,1.);c=vec4(r,b*.9,0.,1.);}` });
  const me = new T.Mesh(g, m); me.frustumCulled = false; const sc = new T.Scene(), cam = new T.Camera(); sc.add(me); sc.matrixWorldAutoUpdate = false;
  const key = (i, j) => i * 4096 + j, tiles = new Map(), add = (x, y, a, l, w, k) => { const r = (l + w) * .7; let out = null; for (let j = Math.floor((y - r) / TS); j <= Math.floor((y + r) / TS); j++) for (let i = Math.floor((x - r) / TS); i <= Math.floor((x + r) / TS); i++) { const q = key(i + 64, j + 64); let t = tiles.get(q); if (!t) tiles.set(q, t = []); if (t.length > MAX * 6 * 4) t.splice(0, 6 * 600); t.push(x, y, a, l, w, k); (out ||= []).push([i, j]); } return out; };
  let sd = 5; const R = () => (sd = sd * 16807 % 2147483647) / 2147483647; for (const t of H.trails) for (let i = 0; i + 2 < t.length; i += 3) { const s = i % 2 ? 1 : -1, a = t[i + 2]; add(t[i] - Math.sin(a) * s * .10, t[i + 1] + Math.cos(a) * s * .10, a + s * -.12, .30, .125, 2); }
  const live = new Map(), q = new Map(); let cx = 1e9, cy = 1e9; const vp = new T.Vector4(), sci = new T.Vector4();
  const draw = (i, j, A, from, wipe) => { const u = ((i % TN) + TN) % TN * (TRES / TN), v = ((j % TN) + TN) % TN * (TRES / TN), z = TRES / TN; rt.viewport.set(u, v, z, z); rt.scissor.set(u, v, z, z); rt.scissorTest = true; renderer.setRenderTarget(rt); if (wipe) renderer.clear(true, false, false); m.uniforms.o.value.set(i * TS, j * TS); for (let o = from; o < A.length; o += MAX * 6) { const n = Math.min(MAX * 6, A.length - o); buf.set(A.slice(o, o + n)); ib.clearUpdateRanges(); ib.addUpdateRange(0, n); ib.needsUpdate = true; g.instanceCount = n / 6; renderer.render(sc, cam); } };
  return { rt, add(x, y, a, l, w, k) { const o = add(x, y, a, l, w, k); for (const [i, j] of o) { const h = key(i + 64, j + 64), s = q.get(h); if (!s) q.set(h, { i, j, A: [x, y, a, l, w, k] }); else s.A.push(x, y, a, l, w, k); } },
    update(x, y) { const ac = renderer.autoClear, cc = renderer.getClearColor(new T.Color()), ca = renderer.getClearAlpha(), prev = renderer.getRenderTarget(); renderer.autoClear = false; renderer.setClearColor(0, 0); const i0 = Math.round(x / TS) - 4, j0 = Math.round(y / TS) - 4; let k = 0;
      if (i0 !== cx || j0 !== cy) { cx = i0; cy = j0; for (const [h, t] of live) if (t[0] < i0 || t[1] < j0 || t[0] >= i0 + TN || t[1] >= j0 + TN) live.delete(h); for (let j = j0; j < j0 + TN; j++) for (let i = i0; i < i0 + TN; i++) { const h = key(i + 64, j + 64); if (live.has(h)) continue; live.set(h, [i, j]); q.delete(h); draw(i, j, tiles.get(h) || [], 0, true); k++; } WU.uTW.value.set((i0 + 4) * TS, (j0 + 4) * TS, 4 * TS - .3); }
      for (const [h, s] of q) if (live.has(h)) { draw(s.i, s.j, s.A, 0, false); k++; } q.clear(); renderer.autoClear = ac; renderer.setClearColor(cc, ca); renderer.setRenderTarget(prev); return k; } };
}

// ---- sky: the last blue of the day over the river, orange murk of the city, first stars
export const SKY = /* glsl */`varying vec3 d;uniform float t;uniform sampler2D n;
float h1(vec3 p){return fract(sin(dot(p,vec3(12.9898,78.233,37.719)))*43758.5453);}
void main(){ vec3 v=normalize(d); float y=max(v.y,0.),az=dot(normalize(v.xz+1e-5),normalize(vec2(-.72,.69)));
  vec3 c=mix(vec3(.036,.066,.150),vec3(.0045,.0095,.032),pow(y,.45)); c+=vec3(.16,.070,.045)*exp(-y*9.)*smoothstep(-.3,1.,az)*.55; c+=vec3(.060,.034,.018)*exp(-y*6.5);
  vec2 q=v.xz/(y+.16); float cl=texture2D(n,q*.045+t*.0004).r*.6+texture2D(n,q*.11-t*.0006).g*.4; c=mix(c,vec3(.034,.034,.045)+vec3(.05,.030,.018)*exp(-y*4.),smoothstep(.50,.72,cl)*.75*smoothstep(.02,.2,y));
  vec3 g=floor(v*260.); float s=h1(g),f=length(fract(v*260.)-.5); c+=vec3(.75,.85,1.)*step(.9968,s)*smoothstep(.40,.05,f)*(.25+.75*fract(s*917.))*(.7+.3*sin(t*3.+s*900.))*smoothstep(.12,.45,y)*(1.-smoothstep(.45,.62,cl))*.55;
  vec3 m=normalize(vec3(.42,.52,-.74)); float mu=dot(v,m); c+=vec3(.95,.93,.85)*smoothstep(.99990,.99994,mu)*1.6*smoothstep(-.2,.6,dot(normalize(v-m*mu),normalize(vec3(-.8,.1,.3)))*.8+.35)+vec3(.05,.055,.07)*pow(max(mu,0.),260.);
  gl_FragColor=vec4(c,1.); }`;
export function nightEnv() {                              // for paint, chrome and window panes
  const w = 128, h = 64, d = new Float32Array(w * h * 4); for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) { const y = Math.sin((.5 - (j + .5) / h) * Math.PI) * -1, a = (i + .5) / w * 6.283, k = (j * w + i) * 4, u = Math.max(0, y), low = Math.exp(-Math.abs(y) * 7); let r = .03 * (1 - u) + .005, g = .05 * (1 - u) + .010, b = .11 * (1 - u) + .034; r += .10 * low; g += .058 * low; b += .030 * low; if (y < 0) { r = .040; g = .044; b = .060; } const l = Math.max(0, Math.cos(a * 7)) ** 24 * Math.exp(-(((y - .16) / .05) ** 2)); r += l * 3.4; g += l * 1.9; b += l * .7; d.set([r, g, b, 1], k); }
  const t = new T.DataTexture(d, w, h, T.RGBAFormat, T.FloatType); t.mapping = T.EquirectangularReflectionMapping; t.colorSpace = T.LinearSRGBColorSpace; t.minFilter = t.magFilter = T.LinearFilter; t.needsUpdate = true; return t;
}

// ---- glow round every lamp, frost in the air, pillars of light above the street
export function buildHalos(L, terr, extra = []) {
  const all = [...L.map(([x, y, z, r, c, I]) => [x, terr.at(x, y) + z - (r > 20 ? .12 : .0), -y, r > 20 ? 1 : .34, c]), ...extra], n = all.length, g = new T.InstancedBufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0, -1, -1, 1, 1, -1, 1, 1, 1, 1, -1, 1, 1], 3)); g.setIndex([0, 1, 2, 0, 2, 3, 4, 5, 6, 4, 6, 7]);
  g.setAttribute('aP', new T.InstancedBufferAttribute(new Float32Array(all.flatMap(a => [a[0], a[1], a[2], a[3]])), 4)); const C = [[1, .50, .15], [1, .58, .24], [1, .70, .34], [.72, .88, 1], [1, .22, .12], [.2, .5, 1], [.3, 1, .4]]; g.setAttribute('aC', new T.InstancedBufferAttribute(new Float32Array(all.flatMap(a => C[a[4]])), 3)); g.instanceCount = n;
  const m = new T.ShaderMaterial({ transparent: true, depthWrite: false, blending: T.AdditiveBlending, uniforms: { t: U.time }, vertexShader: `attribute vec4 aP;attribute vec3 aC;varying vec2 q;varying vec3 c;varying float k,z,s;void main(){vec4 v=viewMatrix*vec4(aP.xyz,1.);float D=-v.z;s=aP.w;k=position.z;vec2 p=position.xy;q=p;c=aC;z=exp(-D*.0042);if(k<.5){float r=mix(2.6,3.6,clamp(D/160.,0.,1.))*s;v.xy+=p*r;v.xyz*=1.-min(.6,D*.04)/max(D,.1);}else{v.xy+=vec2(p.x*.55,(p.y*.5+.5)*13.+.2);if(s<.9)v=vec4(0.,0.,2.,1.);}gl_Position=projectionMatrix*v;}`,
    fragmentShader: `varying vec2 q;varying vec3 c;varying float k,z,s;uniform float t;void main(){float a;if(k<.5){float r=length(q);a=exp(-r*r*700.)*9.+exp(-r*r*46.)*1.25+pow(max(1.-r,0.),2.4)*.13;}else{float u=q.y*.5+.5;a=exp(-q.x*q.x*9.)*pow(max(1.-u,0.),1.7)*.030*smoothstep(1.,.7,abs(q.x));}gl_FragColor=vec4(c*a*z,1.);}` });
  const o = new T.Mesh(g, m); o.frustumCulled = false; o.renderOrder = 6; o.userData.keep = 1; return o;
}
export function buildFlakes(n) {
  const g = new T.BufferGeometry(), p = new Float32Array(n * 3); for (let i = 0; i < p.length; i++) p[i] = Math.random(); g.setAttribute('position', new T.BufferAttribute(p, 3));
  const m = new T.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { t: U.time, px: { value: 900 }, uLB: LP.uLB, hp: { value: LP.uHL.value[0] }, hd: { value: LP.uHD.value[0] } }, vertexShader: `uniform float t,px;uniform sampler2D uLB;uniform vec4 hp,hd;varying vec4 c;void main(){vec3 B=vec3(26.,13.,26.);float r=fract(position.x*91.7+position.y*37.1);vec3 p=position*B+vec3(sin(t*.7+r*40.)*.35+t*.45,-t*(.75+.55*r),cos(t*.6+r*31.)*.35+t*.2);p=mod(p-cameraPosition,B)-B*.5;float D=length(p);vec3 w=p+cameraPosition;vec4 v=viewMatrix*vec4(w,1.);gl_Position=projectionMatrix*v;float s=(.010+.014*r)*px/max(-v.z,.4);gl_PointSize=clamp(s,1.,9.);vec3 l=texture2D(uLB,(vec2(w.x,-w.z)+340.)/1160.).rgb;l*=l*4.;vec3 q=w-hp.xyz;float d=length(q),h=hp.w>0.?smoothstep(.80,.97,dot(q/d,hd.xyz))*40./(d*d+6.):0.;c=vec4(vec3(.05,.065,.10)+l*.55+vec3(1.,.86,.62)*h*.35,min(1.,s)*smoothstep(13.,9.,D)*smoothstep(.5,1.6,D)*.8);}`,
    fragmentShader: 'varying vec4 c;void main(){float r=length(gl_PointCoord-.5);gl_FragColor=vec4(c.rgb,c.a*smoothstep(.5,.15,r));}' });
  const o = new T.Points(g, m); o.frustumCulled = false; o.renderOrder = 7; return o;
}
// bare steel posts for the lamps that had none
export function buildPosts(terr, H) { const g = new T.CylinderGeometry(.055, .085, 7.2, 7); g.translate(0, 3.4, 0); const m = new T.InstancedMesh(g, new T.MeshStandardMaterial({ color: 0x5d625f, roughness: .7 }), H.posts.length), M = new T.Matrix4(); H.posts.forEach(([x, y], i) => m.setMatrixAt(i, M.makeTranslation(x, terr.at(x, y), -y))); m.frustumCulled = false; return m; }
// ---- strings of coloured bulbs: over the crossing, in shop windows, on the New Year tree
export function buildGarlands(terr, list) {
  const P = [], C = [], col = [[1, .16, .08], [1, .62, .10], [.12, 1, .25], [.15, .45, 1], [1, .25, .75]]; let i = 0; const put = (x, z, y, k) => { P.push(x, z, -y); C.push(...(k === undefined ? col[i % 5] : k), i++ * .37 % 6.28); };
  for (const o of list) { if (o.tree) { const [x, y, h, r] = o.tree, z = terr.on(x, y); for (let k = 0; k < 190; k++) { const u = k / 190, a = k * 1.05, q = r * (1 - u) * (.92 + .1 * Math.sin(k * 5.1)); put(x + Math.cos(a) * q, z + .7 + u * (h - .8), y + Math.sin(a) * q); } } else { const [a, b, sag, n, k] = o.line; for (let j = 0; j <= n; j++) { const t = j / n; put(a[0] + (b[0] - a[0]) * t, a[2] + (b[2] - a[2]) * t - 4 * sag * t * (1 - t), a[1] + (b[1] - a[1]) * t, k); } } }
  const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(P, 3)); g.setAttribute('aC', new T.Float32BufferAttribute(C, 4)); const m = new T.ShaderMaterial({ transparent: true, depthWrite: false, blending: T.AdditiveBlending, uniforms: { t: U.time, px: { value: 900 } }, vertexShader: 'attribute vec4 aC;uniform float t,px;varying vec3 c;varying float b;void main(){vec4 v=viewMatrix*vec4(position,1.);gl_Position=projectionMatrix*v;b=.35+.65*smoothstep(-.2,.6,sin(t*2.2+aC.w*4.));c=aC.rgb;float s=.34*px/max(-v.z,1.);gl_PointSize=clamp(s,2.5,60.);b*=min(1.,s/2.5+.2)*exp(v.z*.004);}', fragmentShader: 'varying vec3 c;varying float b;void main(){float r=length(gl_PointCoord-.5)*2.;gl_FragColor=vec4(c*b*(exp(-r*r*60.)*9.+pow(max(1.-r,0.),2.5)*.35),1.);}' });
  const o = new T.Points(g, m); o.frustumCulled = false; o.renderOrder = 6; return o;
}
// ---- headlamps and tail lamps of whatever is driving about
export function buildCarLights(max = 10) {
  const n = max * 4, g = new T.BufferGeometry(), P = new Float32Array(n * 3).fill(-999), D = new Float32Array(n * 4); g.setAttribute('position', new T.BufferAttribute(P, 3).setUsage(T.DynamicDrawUsage)); g.setAttribute('aD', new T.BufferAttribute(D, 4).setUsage(T.DynamicDrawUsage));
  const m = new T.ShaderMaterial({ transparent: true, depthWrite: false, blending: T.AdditiveBlending, uniforms: { px: { value: 900 } }, vertexShader: 'attribute vec4 aD;uniform float px;varying vec3 c;varying float b;void main(){vec4 v=viewMatrix*vec4(position,1.);vec3 q=normalize(cameraPosition-position);float f=max(dot(q,aD.xyz),0.);b=aD.w>.5?.30+1.6*pow(f,6.):.15+.75*smoothstep(-.1,.6,dot(q,aD.xyz));c=aD.w>.5?vec3(1.,.84,.58):vec3(1.,.05,.02);v.xyz*=1.-min(.5,-v.z*.05)/max(-v.z,.1);gl_Position=projectionMatrix*v;float s=(aD.w>.5?1.5:.75)*px/max(-v.z,.5);gl_PointSize=clamp(s,2.,240.);b*=exp(v.z*.005);}', fragmentShader: 'varying vec3 c;varying float b;void main(){float r=length(gl_PointCoord-.5)*2.;gl_FragColor=vec4(c*b*(exp(-r*r*140.)*22.+exp(-r*r*16.)*.6+pow(max(1.-r,0.),3.)*.10),1.);}' });
  const o = new T.Points(g, m); o.frustumCulled = false; o.renderOrder = 6; o.userData.keep = 1;
  o.set = (live, cam) => { P.fill(-999); let k = 0; const L = live.map(c => [c, Math.hypot(c.x - cam.x, c.y + cam.z)]).filter(e => e[1] < 220).sort((a, b) => a[1] - b[1]).slice(0, max); for (const [c] of L) { const x = Math.cos(c.a), y = Math.sin(c.a), h = c.hl; for (const [u, w] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) { const px = c.x + x * u * (h + .04) - y * w * .58, py = c.y + y * u * (h + .04) + x * w * .58, z = c.h + (u > 0 ? .66 : .78) + u * Math.sin(c.p || 0) * h; P.set([px, z, -py], k * 3); D.set([x * u, 0, -y * u, u > 0 ? 1 : 0], k * 4); k++; } }
    g.attributes.position.needsUpdate = g.attributes.aD.needsUpdate = true; for (let i = 1; i < 4; i++) { const c = L[i - 1]?.[0], a = LP.uHL.value[i], d = LP.uHD.value[i]; if (!c || L[i - 1][1] > 70) { a.w = 0; continue; } const x = Math.cos(c.a), y = Math.sin(c.a); a.set(c.x + x * c.hl, c.h + .7, -(c.y + y * c.hl), 26); d.set(x * .994, -.10, -y * .994, 0); } }; return o;
}
