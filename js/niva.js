// The other way to do the round: a Niva 2121 that has seen forty Siberian winters. Rust, primer and mud are painted in the shader, in the car's own space.
import * as T from 'three';
import { WINTER, NIGHTGLASS } from './core.js';
import { U, NOISE } from './core.js';
import { bottle } from './gopniks.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
export const NIVA_R = .345;

const RUST = (kind) => s => {
  s.uniforms.uNoise = U.noise;
  s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vOP;varying vec3 vON;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvOP=position;vON=normal;');
  s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\n${NOISE}varying vec3 vOP;varying vec3 vON;float gR;
    vec3 T3(vec3 p){vec3 w=pow(abs(vON),vec3(4.));w/=w.x+w.y+w.z;return N3(p.zy)*w.x+N3(p.xz)*w.y+N3(p.xy)*w.z;}`)
    .replace('#include <color_fragment>', kind === 'paint' ? `#include <color_fragment>
      { vec3 p=vOP; vec3 a=T3(p*.31+.17),b=T3(p*1.13),d=T3(p*4.1); float arch=min(length(p.yz-vec2(.345,1.255)),length(p.yz-vec2(.345,-1.085)));
        float side=abs(vON.x), up=max(vON.y,0.);
        float run=N3(vec2(p.z*2.3+p.x*2.3,p.y*.11+.2)).g;                                  // streaks running down from seams and windows
        float k=.055; k+=smoothstep(.60,.40,arch)*.42*side; k+=smoothstep(.78,.44,p.y)*.40; k+=smoothstep(1.02,.90,p.y)*smoothstep(.5,.72,run)*.24*side; k+=up*smoothstep(1.5,1.6,p.y)*.13; k+=smoothstep(1.55,1.92,abs(p.z))*.12; k+=up*step(p.y,1.2)*.10;
        float m=k+(a.r-.5)*.62+(b.g-.5)*.50+(d.r-.5)*.22; gR=smoothstep(.36,.42,m); float halo=smoothstep(.22,.38,m)*(1.-gR), pit=smoothstep(.52,.66,m+(d.g-.5)*.3);
        vec3 base=vec3(.062,.0045,.0095)*(.80+.42*a.b); base=mix(base,vec3(.110,.030,.034),.08+.20*up);                 // bordo, bleached and chalky on top
        float door=step(.0,p.x)*step(p.z,.66)*step(-.42,p.z)*step(p.y,1.03)*step(.5,side); base=mix(base,vec3(.200,.196,.185)*(.8+.4*b.r),door);   // one door in grey primer
        float wing=step(p.x,0.)*step(.72,p.z)*step(p.y,1.02)*step(.4,side); base=mix(base,vec3(.47,.44,.36)*(.85+.3*b.b),wing);              // a wing off another car
        base*=1.-.25*smoothstep(.62,.80,d.b)*.8; base=mix(base,vec3(.30,.175,.085),halo*.55);
        vec3 rust=mix(vec3(.215,.075,.022),vec3(.36,.150,.040),smoothstep(.35,.7,b.r)); rust=mix(rust,vec3(.060,.026,.014),pit); rust*=.65+.7*d.g;
        vec3 c=mix(base,rust,gR); float mud=smoothstep(.95,.30,p.y+(b.b-.5)*.5+(d.r-.5)*.16)*.80; mud=max(mud,smoothstep(.62,.38,arch+(d.g-.5)*.2)*.75); c=mix(c,vec3(.118,.088,.058)*(.7+.6*d.r),mud*.8); gR=max(gR,mud*.9); diffuseColor.rgb=c; }`
      : kind === 'steel' ? `#include <color_fragment>\n{ vec3 b=T3(vOP*1.7),d=T3(vOP*6.); gR=smoothstep(.40,.72,b.g+(d.r-.5)*.6)*.9; diffuseColor.rgb=mix(diffuseColor.rgb,mix(vec3(.23,.085,.028),vec3(.08,.036,.018),d.g),gR); }`
      : `#include <color_fragment>\n{ vec3 b=T3(vOP*2.1),d=T3(vOP*7.); gR=smoothstep(.30,.85,b.g*.6+d.r*.4)*smoothstep(1.5,.3,vOP.y); diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.075,.058,.041),gR*.55); }`)
    .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor=mix(roughnessFactor,.93,gR);')
    .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\nmetalnessFactor*=1.-gR;')
    .replace('#include <normal_fragment_maps>', '{ float hh=gR*.0022; vec3 X=dFdx(vViewPosition),Y=dFdy(vViewPosition); vec3 r1=cross(Y,normal),r2=cross(normal,X); float q=dot(X,r1); vec3 gd=sign(q)*(dFdx(hh)*r1+dFdy(hh)*r2); normal=normalize(abs(q)*normal-gd); }');
};
export async function buildNiva(base = './') {
  const buf = await fetch(base + 'models/niva.bin').then(r => r.arrayBuffer()), hl = new Uint32Array(buf, 0, 1)[0], idx = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 4, hl))), off = 4 + hl;
  const std = (o, k) => { const m = new T.MeshStandardMaterial(o); if (k) { m.onBeforeCompile = RUST(k); m.customProgramCacheKey = () => 'niva' + k; } return m; };
  const M = { paint: std({ color: 0xffffff, roughness: .46 }, 'paint'), dark: std({ color: 0x171614, roughness: .78 }, 'dirt'), chrome: std({ color: 0xb9b6ae, roughness: .30, metalness: .9 }, 'steel'), red: std({ color: 0x6d0906, roughness: .22, emissive: 0xff1a08, emissiveIntensity: .55 }), amber: std({ color: 0xb04a08, roughness: .25 }), lens: std({ color: 0xcfcabc, roughness: .15, emissive: 0xffe0a8, emissiveIntensity: .35 }), glass: new T.MeshStandardMaterial({ color: 0x0b0f10, roughness: .06, transparent: true, opacity: .36, depthWrite: false, side: T.DoubleSide, name: 'nivaglass' }), tyre: std({ color: 0x141413, roughness: .9 }, 'dirt'), disk: std({ color: 0x8d8a80, roughness: .5, metalness: .4 }, 'steel') };
  if (WINTER) { M.lens.emissiveIntensity = 5; M.red.emissiveIntensity = 1.4; M.glass.onBeforeCompile = s => { s.fragmentShader = s.fragmentShader.replace('#include <opaque_fragment>', NIGHTGLASS + '#include <opaque_fragment>'); }; M.glass.customProgramCacheKey = () => 'nivaglass'; }
  const root = new T.Group(), tilt = new T.Group(), wheels = [], front = [], g3 = {}; root.add(tilt);
  for (const p of idx) { const P = new Float32Array(p.v * 3), N = new Float32Array(p.v * 3), a = new Int16Array(buf, off + p.o, p.v * 6), b = new Int8Array(buf, off + p.o, p.v * 12); for (let i = 0; i < p.v; i++) for (let k = 0; k < 3; k++) { P[i * 3 + k] = a[i * 6 + k] / 16000; N[i * 3 + k] = b[i * 12 + 6 + k] / 127; } const g = new T.BufferGeometry(); g.setAttribute('position', new T.BufferAttribute(P, 3)); g.setAttribute('normal', new T.BufferAttribute(N, 3)); g.setIndex(new T.BufferAttribute(new Uint16Array(buf, off + p.io, p.i), 1)); g3[p.m] = g; }
  const add = (g, m, par = tilt) => { const q = new T.Mesh(g, m); q.castShadow = q.receiveShadow = true; q.frustumCulled = false; par.add(q); return q; };
  for (const k of ['paint', 'dark', 'chrome', 'red', 'amber', 'lens']) add(g3[k], M[k]); const gl = add(g3.glass, M.glass); gl.castShadow = false; gl.renderOrder = 2;
  for (const [x, z] of [[.74, 1.255], [-.74, 1.255], [.74, -1.085], [-.74, -1.085]]) { const h = new T.Group(), w = new T.Group(); h.position.set(x, NIVA_R, z); if (x < 0) h.rotation.y = Math.PI; h.add(w); add(g3.tyre, M.tyre, w); add(g3.disk, M.disk, w); tilt.add(h); w.userData.s = x < 0 ? -1 : 1; wheels.push(w); if (z > 0) front.push(h); }
  // number plate, our own
  const pc = document.createElement('canvas'); pc.width = 520; pc.height = 112; { const x = pc.getContext('2d'); x.fillStyle = '#d9d8d0'; x.fillRect(0, 0, 520, 112); x.strokeStyle = '#1a1a1a'; x.lineWidth = 6; x.strokeRect(5, 5, 510, 102); x.beginPath(); x.moveTo(398, 5); x.lineTo(398, 107); x.stroke(); x.fillStyle = '#1a1a1a'; x.font = '700 84px "Arial Narrow",Arial,sans-serif'; x.fillText('А130АК', 26, 88, 356); x.font = '700 58px Arial,sans-serif'; x.fillText('38', 424, 62); x.font = '700 24px Arial,sans-serif'; x.fillText('RUS', 414, 94); x.globalAlpha = .35; x.fillStyle = '#5a452c'; for (let i = 0; i < 60; i++) { x.beginPath(); x.ellipse(Math.random() * 520, 60 + Math.random() * 60, 8 + Math.random() * 40, 4 + Math.random() * 14, 0, 0, 7); x.fill(); } } const pt = new T.CanvasTexture(pc); pt.colorSpace = T.SRGBColorSpace; const pm = std({ map: pt, roughness: .7 });
  { const a = add(new T.PlaneGeometry(.52, .112), pm); a.position.set(0, .755, -1.905); a.rotation.y = Math.PI; const b = add(new T.PlaneGeometry(.52, .112), pm); b.position.set(0, .50, 2.005); }
  // roof rack with the crate
  const tube = [], bar = (x, y, z, w, h, d) => { const g = new T.BoxGeometry(w, h, d); g.translate(x, y, z); tube.push(g); }; for (const x of [-.58, .58]) { bar(x, 1.775, -.35, .022, .022, 1.5); bar(x, 1.86, -.35, .018, .018, 1.5); for (const z of [-1.0, -.35, .30]) bar(x, 1.735, z, .02, .27, .03); } for (let i = 0; i < 7; i++) bar(0, 1.775, -1.08 + i * .243, 1.16, .02, .024); bar(0, 1.86, .40, 1.16, .018, .018); bar(0, 1.86, -1.10, 1.16, .018, .018); add(mergeGeometries(tube), std({ color: 0x55534d, roughness: .6, metalness: .3 }, 'steel'));
  const wood = []; { const b = (x, y, z, w, h, d) => { const g = new T.BoxGeometry(w, h, d); g.translate(x, y, z); wood.push(g); }; for (const y of [.035, .125]) { for (const s of [-1, 1]) { b(0, y, s * .215, .52, .07, .014); b(s * .26, y, 0, .014, .07, .43); } } b(0, .006, 0, .52, .012, .43); for (const sx of [-1, 1]) for (const sz of [-1, 1]) b(sx * .245, .08, sz * .2, .03, .16, .03); }
  const crate = new T.Group(); crate.position.set(0, 1.788, -.62); add(mergeGeometries(wood), std({ color: 0x8a6a42, roughness: .85 }), crate); const X = new T.Matrix4(), sets = bottle().children.map(p => { const m = new T.InstancedMesh(p.geometry, p.material, 12); for (let i = 0; i < 12; i++) m.setMatrixAt(i, X.makeTranslation((i % 4 - 1.5) * .118, .012, ((i / 4 | 0) - 1) * .125)); m.frustumCulled = false; m.castShadow = true; crate.add(m); return m; }); tilt.add(crate);
  return { root, tilt, wheels, M, seat: new T.Vector3(.39, .42, -.06), load(n) { for (const m of sets) m.count = n; }, aux() { },
    update({ steer: a, spin, lean = 0, pitch = 0, t = 0, speed = 0, bump = 0 }) { for (const h of front) h.rotation.y = a + (h.position.x < 0 ? Math.PI : 0); for (const w of wheels) w.rotation.x = spin * w.userData.s; const id = Math.sin(t * 58) * .0016; tilt.rotation.set(pitch + Math.sin(t * 29) * .0006, 0, lean); tilt.position.y = bump + id; } };
}
