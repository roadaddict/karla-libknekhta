// Parked cars and live traffic. Two levels of detail per model, colours per instance.
import * as T from 'three';
import { WINTER, NIGHTGLASS } from './core.js';
export const CAR_COL = ['#c9cbca', '#dcdcd8', '#1a1c1f', '#5b6066', '#8d9296', '#7a1518', '#1f3a63', '#d8d6cf', '#2b2e31', '#4a6a86', '#a9aba8', '#2f4a3a'];
// lacquer: a second, sharp reflection of the sky over the paint, strongest at glancing angles
const COAT = s => s.replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
#ifdef USE_ENVMAP
{ float cf=(.045+.80*pow(1.-saturate(dot(geometryNormal,geometryViewDir)),4.))*COATK; vec3 cr=mix(gBounce,getIBLRadiance(geometryViewDir,geometryNormal,.06),gOpen)*mix(.6,1.,gShadow); reflectedLight.indirectSpecular=mix(reflectedLight.indirectSpecular,cr,cf); }
#endif`);
// The street, Irkutsk around 2006: second-hand right-hand-drive Toyotas off the ferry, Germans from the eighties and early nineties, and what the Soviet Union left. All bodies share one atlas and one material.
const KINDS = { mark2: [0, 1, 4, 8, 3, 6], chaser: [0, 1, 4, 2, 5], corolla: [1, 7, 0, 9, 4], tercel: [1, 0, 4, 9, 7], passat: [5, 8, 1, 6, 11, 4], passat2: [6, 5, 7, 10, 11], e34: [2, 6, 4, 11, 5], e30: [5, 1, 2, 9], vaz8: [5, 1, 9, 10, 11, 7], volga: [1, 2, 7, 3, 10], m2141: [7, 9, 5, 11, 1], uaz: [1], gazel: [1, 1, 7, 0], paz: [1] };
export const LONG = { gazel: 5.5, paz: 7 }, halfLen = k => (LONG[k] || 4.6) / 2, carTint = (k, c) => { const l = KINDS[k]; return new T.Color(CAR_COL[l ? l[c % l.length] : c]); };
const FLEET = () => {
  const m = new T.MeshStandardMaterial({ side: T.DoubleSide, metalness: .1 }), g = new T.MeshStandardMaterial({ color: 0x0b0f11, roughness: .05, metalness: 0, transparent: true, opacity: .5, depthWrite: false, side: T.DoubleSide }); m.customProgramCacheKey = () => 'fleet'; if (WINTER) { m.defines = { ...m.defines, SNOWK: 'step(.5,vPt)*smoothstep(.62,.72,vLp.y)' }; g.defines = { ...g.defines, SNOWK: '.55' }; } g.customProgramCacheKey = () => 'fleetglass';
  m.onBeforeCompile = s => {
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 aP;attribute float aQ;varying float vQ;varying float vPt;varying vec3 vB;varying vec3 vI;varying vec2 vS;').replace('#include <uv_vertex>', `#include <uv_vertex>
vQ=aQ;vPt=aP.a;vB=aP.rgb*aP.rgb;vI=vec3(1.);vS=vec2(0.);
#ifdef USE_INSTANCING_COLOR
vI=instanceColor.xyz; float hh=fract(dot(vI,vec3(91.7,37.3,53.9))); vS=vec2(position.y,hh);
if(uv.x>.4999&&uv.x<.6251&&uv.y>.7499&&uv.y<.7800){ float k=floor(hh*7.99); vMapUv=uv+vec2(mod(k,2.)*.125,floor(k*.5)*.03125); }
vS.y=hh;
#endif`).replace('#include <begin_vertex>', '#include <begin_vertex>\nvLp=position;').replace('varying vec2 vS;', 'varying vec2 vS;varying vec3 vLp;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vQ;varying float vPt;varying vec3 vB;varying vec3 vI;varying vec2 vS;varying vec3 vLp;float gR=.5;').replace('#include <map_fragment>', `vec4 tx=texture2D(map,vMapUv); { vec3 c=tx.rgb*vB; float mx=max(c.r,max(c.g,c.b)),mn=min(c.r,min(c.g,c.b)),pt=vPt,rv=step(.7499,vMapUv.x)*step(.7499,vMapUv.y),tq=step(vMapUv.x,.4999)+step(.4999,vMapUv.x)*step(vMapUv.y,.7499)+rv; pt*=mix(1.,smoothstep(.10,.26,mn)*smoothstep(.30,.12,mx-mn),tq); c*=mix(vec3(1.),vI,pt); gR=mix(vQ,mix(.62,.26,pt),tq*step(.5,vPt));
float gl=tq*(1.-smoothstep(.008,.02,mx))*min(1.,step(vMapUv.x,.4999)*step(vMapUv.y,.4999)+rv); gR=mix(gR,.05,gl);
float n=sin(vLp.x*7.+vS.y*40.+sin(vLp.y*11.+vLp.z*5.)*1.7)*.5+.5; float dz=smoothstep(.62+.16*n,.16,vLp.y)*(.35+.5*fract(vS.y*7.3))*step(.02,mx); c=mix(c,vec3(.155,.128,.098),dz*.8); gR=mix(gR,.8,dz); diffuseColor.rgb*=c; }`).replace('#include <color_fragment>', '').replace('#include <roughnessmap_fragment>', 'float roughnessFactor=gR;'); s.fragmentShader = COAT(s.fragmentShader).replaceAll('COATK', 'smoothstep(.45,.28,gR)');
  };
  g.onBeforeCompile = s => { s.fragmentShader = COAT(s.fragmentShader).replaceAll('COATK', '1.').replace('#include <opaque_fragment>', NIGHTGLASS + 'diffuseColor.a=clamp(diffuseColor.a+dot(outgoingLight,vec3(.45)),0.,1.);\n#include <opaque_fragment>'); }; return { m, g };
};
// packed models: header, then 20 bytes a vertex (position, normal, roughness, colour, paint flag, uv) and 16-bit indices
export function unpack(b) { const n = new Uint32Array(b, 0, 1)[0], H = JSON.parse(new TextDecoder().decode(new Uint8Array(b, 4, n))), o0 = 4 + n; return H.map(h => { if (h.c) return h; const S = new Int16Array(b, o0 + h.o, h.v * 10), N8 = new Int8Array(b, o0 + h.o, h.v * 20), U = new Uint16Array(b, o0 + h.o, h.v * 10), P = new Float32Array(h.v * 3), N = new Float32Array(h.v * 3), V = new Float32Array(h.v * 2); for (let i = 0; i < h.v; i++) { for (let c = 0; c < 3; c++) { P[i * 3 + c] = S[i * 10 + c] / 8000; N[i * 3 + c] = N8[i * 20 + 8 + c] / 127; } V[i * 2] = U[i * 10 + 8] / 65535; V[i * 2 + 1] = U[i * 10 + 9] / 65535; } return { k: h.k, P, N, U: V, I: new Uint16Array(b, o0 + h.io, h.i) }; }); }
async function fleet(base, q, types) {
  const { m, g } = FLEET(), get = f => fetch(base + 'models/' + f).then(r => r.arrayBuffer()), bin = q.alt ? ['lo'] : ['hi', 'lo'], [tx, ...bs] = await Promise.all([new T.TextureLoader().loadAsync(`${base}models/cars05${q.alt ? '_s' : ''}.webp`), ...bin.map(l => get(`cars05_${l}.bin`))]);
  tx.colorSpace = T.SRGBColorSpace; tx.flipY = false; tx.anisotropy = 4; m.map = tx;
  for (const b of bs) { const n = new Uint32Array(b, 0, 1)[0], H = JSON.parse(new TextDecoder().decode(new Uint8Array(b, 4, n))), o0 = 4 + n;
    for (const h of H) { const S = new Int16Array(b, o0 + h.o, h.v * 10), B = new Uint8Array(b, o0 + h.o, h.v * 20), N8 = new Int8Array(b, o0 + h.o, h.v * 20), U = new Uint16Array(b, o0 + h.o, h.v * 10), I = new Uint16Array(b, o0 + h.io, h.i + h.g), P = new Float32Array(h.v * 3), N = new Int8Array(h.v * 4), A = new Uint8Array(h.v * 4), Q8 = new Uint8Array(h.v * 4), V = new Uint16Array(h.v * 2);
      for (let i = 0; i < h.v; i++) { for (let c = 0; c < 3; c++) { P[i * 3 + c] = S[i * 10 + c] / 8000; N[i * 4 + c] = N8[i * 20 + 8 + c]; A[i * 4 + c] = B[i * 20 + 12 + c]; } A[i * 4 + 3] = B[i * 20 + 15]; Q8[i * 4] = B[i * 20 + 11]; V[i * 2] = U[i * 10 + 8]; V[i * 2 + 1] = U[i * 10 + 9]; }
      const at = { position: new T.BufferAttribute(P, 3), normal: new T.InterleavedBufferAttribute(new T.InterleavedBuffer(N, 4), 3, 0, true), uv: new T.BufferAttribute(V, 2, true), aP: new T.BufferAttribute(A, 4, true), aQ: new T.InterleavedBufferAttribute(new T.InterleavedBuffer(Q8, 4), 1, 0, true) }, mk = (idx, mat, paint) => { const e = new T.BufferGeometry(); for (const k in at) if (mat === m || k === 'position' || k === 'normal') e.setAttribute(k, at[k]); e.setIndex(new T.BufferAttribute(idx, 1)); return { g: e, m: mat, paint, glass: !paint }; };
      const t = types[h.k] ||= { all: [], lv: [] }, parts = [mk(I.slice(0, h.i), m, true)]; if (h.g) parts.push(mk(I.slice(h.i), g, false)); parts.push(shade(LONG[h.k] || 4.5, h.k === 'paz' || h.k === 'gazel' ? 3.1 : 2.5)); t.lv.push(parts); } }
}
// the dark, soft patch under every car: no sky reaches the ground there
const dark = (a, e0, e1) => { const m = new T.MeshBasicMaterial({ color: 0x000000, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }); m.defines = { USE_UV: '' }; m.customProgramCacheKey = () => 'carunder' + a; m.onBeforeCompile = s => { s.fragmentShader = s.fragmentShader.replace('#include <color_fragment>', `vec2 q=abs(vUv*2.-1.); diffuseColor=vec4(vec3(0.004),${a.toFixed(2)}*(1.-smoothstep(${e0.toFixed(2)},1.,q.x))*(1.-smoothstep(${e1.toFixed(2)},1.,q.y)));`); }; return m; }, UNDER = dark(.78, .76, .56), UNDER1 = dark(.46, .30, .20);
export const under = (x, z, w, l) => { const g = new T.PlaneGeometry(l, w); g.rotateX(-Math.PI / 2); g.rotateY(Math.PI / 2); g.translate(x, .03, z); const m = new T.Mesh(g, UNDER1); m.castShadow = false; m.receiveShadow = false; return m; };
const shade = (len, wid = 2.5) => { const g = new T.PlaneGeometry(len + .9, wid); g.rotateX(-Math.PI / 2); g.translate(0, .035, 0); return { g, m: UNDER, paint: false, glass: true }; };
// Leave room to ride: kerb parking on one side only and well spaced, nothing on the shoulders or in the mouths of side roads, gaps in the bays. The lads' Ladas never move.
export function clearWay(W) {
  const roads = W.roads.filter(r => r.h !== 'foot'), rel = (p, i, x, y) => { const [ax, ay] = p[i - 1], bx = p[i][0] - ax, by = p[i][1] - ay, l = Math.hypot(bx, by) || 1, ux = bx / l, uy = by / l, dx = x - ax, dy = y - ay, t = Math.max(0, Math.min(l, dx * ux + dy * uy)); return { t, ux, uy, d: Math.hypot(dx - ux * t, dy - uy * t), lat: ux * dy - uy * dx }; };
  const lads = W.dele.filter(d => d.c).map(d => d.c), info = W.cars.map((c, n) => {
    const [x, y, a] = c; let b = null; roads.forEach((r, id) => { let s = 0; for (let i = 1; i < r.p.length; i++) { const e = rel(r.p, i, x, y), g = e.d - r.w / 2; if (!b || g < b.g - .01) b = { ...e, g, id, w: r.w, hw: r.h, s: s + e.t }; s += Math.hypot(r.p[i][0] - r.p[i - 1][0], r.p[i][1] - r.p[i - 1][1]); } });
    return { c, n, x, y, ...b, side: Math.sign(b.lat), par: Math.abs(Math.cos(a) * b.ux + Math.sin(a) * b.uy) > .7, lad: c[3] === 'riva' && lads.some(l => Math.hypot(l[0] - x, l[1] - y) < 1.5) };
  });
  const mouth = o => roads.some(r => r.p.some((_, i) => { if (!i) return false; const e = rel(r.p, i, o.x, o.y); return Math.abs(e.ux * o.ux + e.uy * o.uy) < .85 && e.d < r.w / 2 + 1.5; }));
  const kn = W.lanes?.kn || [];
  const moving = o => kn.some((_, i) => { if (!i) return false; const e = rel(kn, i, o.x, o.y); return Math.abs(Math.abs(e.lat) - e.d) < .3 && [-1.6, 4.8].some(k => Math.abs(e.lat - k) < 1.9); });
  const keep = info.filter(o => o.lad), kerb = keep.slice(), bays = [];
  for (const o of info) {
    if (o.lad) continue; const half = o.w / 2;
    if (!o.par) { if (o.d >= half && !mouth(o)) bays.push(o); continue; }
    if (o.d > half + 2.2) { keep.push(o); continue; }
    if (o.d > half - .2 || mouth(o) || moving(o)) continue;
    const gap = o.w < 5 ? 18 : 13; if (kerb.some(k => Math.hypot(k.x - o.x, k.y - o.y) < 10 || k.id === o.id && k.d < half + 1 && Math.abs(k.s - o.s) < (k.side === o.side ? gap : 26))) continue;
    kerb.push(o); keep.push(o);
  }
  bays.sort((a, b) => a.id - b.id || a.side - b.side || a.s - b.s); let last = null, run = 0;
  for (const o of bays) { const near = last && last.id === o.id && last.side === o.side && o.s - last.s < 5; if (near && run >= 2) continue; run = near ? run + 1 : 1; last = o; keep.push(o); }
  // yards were half empty in 2006: two out of three gone there, one in three gone along the streets
  const cnt = {}; return keep.sort((a, b) => a.n - b.n).filter(o => { if (o.lad) return true; const y = o.hw === 'service' || o.d > o.w / 2 + 7, k = y ? 'y' : 's', i = cnt[k] = (cnt[k] ?? -1) + 1; return y ? i % 3 === 0 : i % 3 !== 1; }).map(o => o.c);
}
export const carCol = (k, c) => carTint(k, c);
export async function buildCars(W, terr, q, base = './') {
  const group = new T.Group(), types = {};
  await fleet(base, q, types);
  W.cars.forEach(([x, y, a, k, c]) => { const t = types[k] || types.corolla, H = halfLen(k) * .56, ca = Math.cos(a), sa = Math.sin(a), f = terr.on(x + ca * H, y + sa * H), b = terr.on(x - ca * H, y - sa * H), l = terr.on(x - sa * .7, y + ca * .7), r = terr.on(x + sa * .7, y - ca * .7); t.all.push({ x, y, a, h: (f + b) / 2 - .02, p: Math.atan2(f - b, 2 * H), r: Math.atan2(l - r, 1.4), c: carTint(k, c).multiplyScalar(.86 + .14 * Math.abs(Math.sin(x * 12.99 + y * 78.2))) }); });
  const M = new T.Matrix4(), E = new T.Euler(0, 0, 0, 'YZX'), Q = new T.Quaternion(), P = new T.Vector3(), O = new T.Vector3(1, 1, 1);
  for (const k in types) { const t = types[k], n = t.all.length + 10; if (t.lv.length < 2) t.lv.unshift([]); t.im = t.lv.map(parts => { const mats = new T.InstancedBufferAttribute(new Float32Array(n * 16), 16), cols = new T.InstancedBufferAttribute(new Float32Array(n * 3).fill(1), 3), meshes = parts.map(p => { const m = new T.InstancedMesh(p.g, p.m, n); m.instanceMatrix = mats; if (p.paint) m.instanceColor = cols; m.frustumCulled = false; m.castShadow = !p.glass; m.receiveShadow = true; m.count = 0; group.add(m); return m; }); const o = { mats, cols, meshes, n: 0 }; for (const m of meshes) { m.onBeforeShadow = () => { m.count = limitS ? o.ns : o.n; }; m.onAfterShadow = () => { m.count = o.n; }; } return o; }); }
  let limitS = false; const live = [], L0 = [], L1 = [], put = (im, o) => { E.set(o.r || 0, o.a, o.p || 0); Q.setFromEuler(E); P.set(o.x, o.h, -o.y); M.compose(P, Q, O); M.toArray(im.mats.array, im.n * 16); im.cols.setXYZ(im.n, o.c.r, o.c.g, o.c.b); im.n++; };
  return { group, types, live, mirror(on) { for (const k in types) for (const o of types[k].im) for (const m of o.meshes) m.visible = (m.count = on ? o.nm : o.n) > 0; }, update(cam, near, far, dir, full = true) { for (const k in types) { const t = types[k]; if (!full && !live.some(l => l.k === k)) continue; for (const i of t.im) i.n = 0; const go = o => { const ex = o.x - cam.x, ez = -o.y - cam.z, d = Math.hypot(ex, ez); if (dir && d > 28 && ex * dir.x + ez * dir.z < d * .42) return; if (d < far) { o.dd = d; (d < near && !q.alt ? L0 : L1).push(o); } }; L0.length = L1.length = 0; t.all.forEach(go); for (const l of live) if (l.k === k) go(l); [L0, L1].forEach((L, i) => { const m = t.im[i]; if (far < 1000) L.sort((a, b) => a.dd - b.dd); for (const o of L) put(m, o); m.ns = L.filter(o => o.dd < 38).length; m.nm = L.filter(o => o.dd < 60).length; }); limitS = far < 1000; for (const i of t.im) { i.mats.needsUpdate = i.cols.needsUpdate = true; for (const m of i.meshes) m.visible = (m.count = i.n) > 0; } } } };
}
