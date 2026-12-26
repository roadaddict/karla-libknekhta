// The Jawa, its sidecar and the boy. Geometry is sculpted offline (models/hero.bin); wheels are built here.
import * as T from 'three';
import { bottle } from './gopniks.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

export const WHEEL_R = 0.315;
const AXIS_A = new T.Vector3(0, .86, .40), AXIS_B = new T.Vector3(0, .70, .455);
const AXIS = AXIS_A.clone().sub(AXIS_B).normalize();

function detail(mat, tex, scale, strength) {          // object-space triplanar cloth / leather grain
  const prev = mat.onBeforeCompile;
  mat.onBeforeCompile = (s, r) => {
    prev?.call(mat, s, r);
    s.uniforms.uDet = { value: tex };
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vOP;varying vec3 vON;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvOP=position;vON=normal;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform sampler2D uDet;varying vec3 vOP;varying vec3 vON;')
      .replace('#include <map_fragment>', `vec3 dw=pow(abs(vON),vec3(4.));dw/=dw.x+dw.y+dw.z;vec3 dp=vOP*${scale.toFixed(2)};
        vec4 dt=texture2D(uDet,dp.zy)*dw.x+texture2D(uDet,dp.xz)*dw.y+texture2D(uDet,dp.xy)*dw.z;diffuseColor.rgb*=mix(vec3(1.),dt.rgb*2.1,${strength.toFixed(2)});`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor=clamp(roughnessFactor+(.5-dt.g)*.35,.05,1.);');
  };
  mat.customProgramCacheKey = () => 'det' + scale + strength + (mat.userData.arm ? 'a' : '');
  return mat;
}
function armSkin(mat, uSteer) {                        // hands follow the handlebar
  mat.userData.arm = 1; const prev = mat.onBeforeCompile;
  mat.onBeforeCompile = (s, r) => {
    prev?.call(mat, s, r); s.uniforms.uSteer = uSteer;
    const rot = `float aA=uSteer*aW;vec3 kA=vec3(${AXIS.x.toFixed(4)},${AXIS.y.toFixed(4)},${AXIS.z.toFixed(4)}),oA=vec3(0.,.86,.40);float cA=cos(aA),sA=sin(aA);`;
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute float aW;uniform float uSteer;')
      .replace('#include <beginnormal_vertex>', `#include <beginnormal_vertex>\n${rot}objectNormal=objectNormal*cA+cross(kA,objectNormal)*sA+kA*dot(kA,objectNormal)*(1.-cA);`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>\n{${rot}vec3 q=transformed-oA;transformed=oA+q*cA+cross(kA,q)*sA+kA*dot(kA,q)*(1.-cA);}`);
  };
  return mat;
}
function makeWheel(plain) {
  const tyre = new T.LatheGeometry((() => { const p = []; for (let i = 0; i <= 22; i++) { const a = -2.5 + 5 * i / 22, w = .045, rr = .046; p.push(new T.Vector2(.268 + Math.cos(a) * rr * (Math.abs(a) < 1 ? 1.02 : 1), Math.sin(a) * w)); } return p; })(), plain ? 30 : 72);
  const tr = []; if (!plain) for (let i = 0; i < 64; i++) for (const s of [-1, 0, 1]) { const b = new T.BoxGeometry(s ? .016 : .014, .0075, .019); b.translate(s * .0245, 0, 0); b.rotateZ(s * -.42); const g = b; g.translate(0, .3135 - Math.abs(s) * .0062, 0); g.rotateX((i + (s ? .5 : 0)) / 64 * Math.PI * 2); tr.push(g); }
  tyre.rotateZ(Math.PI / 2); const rub = mergeGeometries([tyre.toNonIndexed(), ...tr.map(g => g.toNonIndexed())]);
  const rim = new T.LatheGeometry([[.252, -.034], [.236, -.032], [.231, -.02], [.226, 0], [.231, .02], [.236, .032], [.252, .034]].map(p => new T.Vector2(...p)), 64); rim.rotateZ(Math.PI / 2);
  const ch = [rim.toNonIndexed()];
  for (let i = 0; i < 36; i++) { const s = i % 2 ? 1 : -1, a = i / 36 * Math.PI * 2, b = a + (i % 4 < 2 ? .55 : -.55); const A = new T.Vector3(s * .052, Math.cos(b) * .058, Math.sin(b) * .058), B = new T.Vector3(s * .006, Math.cos(a) * .228, Math.sin(a) * .228), d = B.clone().sub(A), c = new T.CylinderGeometry(.0017, .0017, d.length(), 5, 1, true); c.applyQuaternion(new T.Quaternion().setFromUnitVectors(new T.Vector3(0, 1, 0), d.normalize())); c.translate(...A.add(B).multiplyScalar(.5).toArray()); ch.push(c.toNonIndexed()); }
  const hub = new T.LatheGeometry([[0, -.062], [.03, -.062], [.068, -.052], [.072, -.03], [.072, .03], [.068, .052], [.03, .062], [0, .062]].map(p => new T.Vector2(...p)), 32); hub.rotateZ(Math.PI / 2);
  return { rub, chrome: mergeGeometries(ch), hub };
}
export async function buildHero(base = './', o = {}) {   // o.main: the rider you see; o.aux: a lighter one for shadows and reflections
  const get = n => n ? fetch(base + `models/${n}.bin`).then(r => r.arrayBuffer()) : null, [bufA, bufB, denim] = await Promise.all([get(o.main || 'hero'), get(o.aux), new T.TextureLoader().loadAsync(base + (o.tex || 'tex/') + 'denim_d.jpg')]);
  denim.wrapS = denim.wrapT = T.RepeatWrapping; denim.colorSpace = T.SRGBColorSpace; denim.anisotropy = 4;
  const uSteer = { value: 0 }, bt = o.tex === 'tex/' ? 'ppl/' : 'ppl/s/', TL = new T.TextureLoader(), [bh, bl, bmap, bnrm] = await Promise.all([o.plain ? null : fetch(base + 'ppl/boy.bin').then(r => r.arrayBuffer()), fetch(base + 'ppl/boy_lo.bin').then(r => r.arrayBuffer()), TL.loadAsync(base + bt + 'boy.webp'), o.plain ? null : TL.loadAsync(base + 'ppl/boy_n.webp')]), M = {
    paint: new T.MeshPhysicalMaterial({ color: 0x6e0509, roughness: .34, metalness: .0, clearcoat: 1, clearcoatRoughness: .06, envMapIntensity: 1 }),
    chrome: new T.MeshStandardMaterial({ color: 0xd9d6d0, roughness: .13, metalness: 1 }),
    black: new T.MeshStandardMaterial({ color: 0x141211, roughness: .52 }),
    alu: new T.MeshStandardMaterial({ color: 0x8b8a86, roughness: .42, metalness: .85 }),
    rubber: new T.MeshStandardMaterial({ color: 0x131312, roughness: .82 }),
    lens: new T.MeshPhysicalMaterial({ color: 0xfff3d8, roughness: .08, emissive: 0xffdca0, emissiveIntensity: 5 }),
    tail: new T.MeshStandardMaterial({ color: 0x7a0503, roughness: .2, emissive: 0xff1505, emissiveIntensity: 1.6 }),
    glass: new T.MeshPhysicalMaterial({ color: 0x1b262b, roughness: .05, envMapIntensity: .22, transparent: true, opacity: .16, metalness: 0, side: T.DoubleSide, depthWrite: false }),
    jacket: armSkin(detail(new T.MeshPhysicalMaterial({ color: 0x15315c, roughness: .55, sheen: .5, sheenRoughness: .5, sheenColor: new T.Color(0x48618c) }), denim, 9, .35), uSteer),
    jeans: detail(new T.MeshStandardMaterial({ color: 0x39485e, roughness: .9 }), denim, 5, .9),
    skin: new T.MeshPhysicalMaterial({ color: 0xc98a6b, roughness: .55, sheen: .3, sheenColor: new T.Color(0xff8866) }),
    helmet: new T.MeshPhysicalMaterial({ color: 0xd9d1bb, roughness: .35, clearcoat: .7, clearcoatRoughness: .2 }),
    leather: new T.MeshStandardMaterial({ color: 0x2b1a10, roughness: .6 }),
    shoes: new T.MeshStandardMaterial({ color: 0x2a2a2c, roughness: .7 }), sole: new T.MeshStandardMaterial({ color: 0xb9b3a4, roughness: .8 }),
    gloves: armSkin(new T.MeshStandardMaterial({ color: 0x3b2415, roughness: .62 }), uSteer),
    bag: detail(new T.MeshStandardMaterial({ color: 0x6a6440, roughness: .95 }), denim, 6, .8),
    paper: new T.MeshStandardMaterial({ color: 0x4a2206, roughness: .08, envMapIntensity: 1.6, emissive: 0x2a1000, emissiveIntensity: .7 }),
  };
  M.jacket.onBeforeCompile = (prev => (s, r) => {   // light piping and a contrasting yoke, late-90s style
    prev(s, r); s.fragmentShader = s.fragmentShader.replace('#include <color_fragment>', `#include <color_fragment>
      float yk=smoothstep(1.078,1.084,vOP.y+abs(vOP.x)*.18);float pp=smoothstep(.012,.007,abs(vOP.y+abs(vOP.x)*.18-1.072));
      diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.42,.045,.035)*(dt.rgb*.8+.45),yk);diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.72,.68,.6),pp*step(abs(vOP.x),.2));`);
  })(M.jacket.onBeforeCompile);
  M.helmet.onBeforeCompile = s => { s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vOP;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvOP=position;'); s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vOP;').replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.rgb=mix(diffuseColor.rgb,vec3(.36,.02,.015),smoothstep(.030,.027,abs(vOP.x))*step(1.40,vOP.y));'); };
  const root = new T.Group(), tilt = new T.Group(), steer = new T.Group(), bodyG = new T.Group(), boy = new T.Group(); root.add(tilt); tilt.add(bodyG, steer, boy);
  steer.position.copy(AXIS_A);
  const hi = [], lo = [];
  for (const [buf, set] of [[bufA, hi], [bufB, lo]]) {
  if (!buf) continue; const dv = new DataView(buf), hl = dv.getUint32(0, true), idx = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 4, hl))), off = 4 + hl;
  for (const p of idx) {
    if (['jacket', 'skin', 'jeans', 'shoes', 'sole'].includes(p.m)) continue;   // the boy himself is a real model now, see below
    const ib = new T.InterleavedBuffer(new Int16Array(buf, off + p.o, p.v * 6), 6), ib8 = new T.InterleavedBuffer(new Int8Array(buf, off + p.o, p.v * 12), 12), g = new T.BufferGeometry();
    const pos = new Float32Array(p.v * 3), nor = new Float32Array(p.v * 3), w = new Float32Array(p.v);
    for (let i = 0; i < p.v; i++) { for (let k = 0; k < 3; k++) { pos[i * 3 + k] = ib.array[i * 6 + k] / 20000; nor[i * 3 + k] = ib8.array[i * 12 + 8 + k] / 127; } w[i] = ib8.array[i * 12 + 11] / 127; }
    g.setAttribute('position', new T.BufferAttribute(pos, 3)); g.setAttribute('normal', new T.BufferAttribute(nor, 3)); g.setAttribute('aW', new T.BufferAttribute(w, 1));
    g.setIndex(new T.BufferAttribute(p.big ? new Uint32Array(buf, off + p.io, p.i) : new Uint16Array(buf, off + p.io, p.i), 1));
    if (p.m === 'helmet' || p.m === 'leather' && p.g === 'boy') g.translate(0, .072, .134); if (p.m === 'bag' || p.m === 'paper') g.translate(0, .045, .115);
    const m = new T.Mesh(g, M[p.m]); m.name = p.g + '_' + p.m; m.castShadow = m.receiveShadow = true; m.frustumCulled = false; m.visible = set === hi; set.push(m);
    if (p.g === 'steer') { g.translate(-AXIS_A.x, -AXIS_A.y, -AXIS_A.z); steer.add(m); } else (p.g === 'boy' ? boy : bodyG).add(m);
  }
  }
  // tank and sidecar in the same paint leave in one call
  for (const set of [hi, lo]) for (let i = 0; i < set.length; i++) { const a = set[i]; for (let j = set.length - 1; j > i; j--) { const b = set[j]; if (b.parent !== a.parent || b.material !== a.material || b.material.transparent) continue; a.geometry = mergeGeometries([a.geometry, b.geometry]); b.parent.remove(b); set.splice(j, 1); } }
  // the boy: sweater, jeans and trainers from a scanned-look model, seated offline; arms follow the bars
  for (const t of [bmap, bnrm]) if (t) { t.flipY = false; t.anisotropy = 6; t.needsUpdate = true; } bmap.colorSpace = T.SRGBColorSpace; const bm = armSkin(new T.MeshStandardMaterial({ map: bmap, normalMap: bnrm, roughness: .8 }), uSteer); bm.customProgramCacheKey = () => 'boy' + !!bnrm;
  for (const [buf, set] of [[bh || bl, hi], [bufB ? bl : null, lo]]) { if (!buf) continue; const [nv, ni] = new Uint32Array(buf, 0, 2), i16 = new Int16Array(buf, 8, nv * 8), i8 = new Int8Array(buf, 8, nv * 16), u16 = new Uint16Array(buf, 8, nv * 8), P = new Float32Array(nv * 3), N = new Float32Array(nv * 3), A = new Float32Array(nv), X = new Float32Array(nv * 2); for (let i = 0; i < nv; i++) { for (let k = 0; k < 3; k++) { P[i * 3 + k] = i16[i * 8 + k] / 20000; N[i * 3 + k] = i8[i * 16 + 8 + k] / 127; } A[i] = i8[i * 16 + 11] / 127; X[i * 2] = u16[i * 8 + 6] / 65535; X[i * 2 + 1] = u16[i * 8 + 7] / 65535; }
    const g = new T.BufferGeometry(); g.setAttribute('position', new T.BufferAttribute(P, 3)); g.setAttribute('normal', new T.BufferAttribute(N, 3)); g.setAttribute('uv', new T.BufferAttribute(X, 2)); g.setAttribute('aW', new T.BufferAttribute(A, 1)); g.setIndex(new T.BufferAttribute(new Uint16Array(buf, 8 + nv * 16, ni), 1)); const m = new T.Mesh(g, bm); m.name = 'boy'; m.castShadow = m.receiveShadow = true; m.frustumCulled = false; m.visible = set === hi; set.push(m); boy.add(m); }
  const W = makeWheel(o.plain), Wl = bufB && makeWheel(true), wheels = [], wheel = (par, x, z) => { const g = new T.Group(); g.position.set(x, WHEEL_R, z); for (const [k, m] of [['rub', M.rubber], ['chrome', M.chrome], ['hub', M.alu]]) { const q = new T.Mesh(W[k], m); q.castShadow = true; q.frustumCulled = false; g.add(q); if (Wl) hi.push(q); } if (Wl) { const q = new T.Mesh(Wl.rub, M.rubber); q.castShadow = true; q.frustumCulled = false; q.visible = false; g.add(q); lo.push(q); } par.add(g); wheels.push(g); return g; };
  wheel(bodyG, 0, -.66); wheel(bodyG, -1.12, -.38); const fw = wheel(steer, 0, .66); fw.position.sub(AXIS_A);
  const lens = new T.Mesh(new T.SphereGeometry(.12, 28, 12, 0, 7, 0, .8), M.lens); lens.rotation.x = Math.PI / 2; lens.scale.set(1, .35, 1); lens.position.set(0, .815, .518).sub(AXIS_A); steer.add(lens);
  const tail = new T.Mesh(new T.SphereGeometry(.043, 20, 12), M.tail); tail.scale.z = .6; tail.position.set(0, .590, -1.004); bodyG.add(tail);
  const tail2 = new T.Mesh(new T.SphereGeometry(.026, 14, 10), M.tail); tail2.position.set(-1.12, .56, -.735); bodyG.add(tail2);
  const plate = new T.Mesh(new T.BoxGeometry(.19, .125, .006), new T.MeshStandardMaterial({ color: 0xa8a598, roughness: .5 })); plate.position.set(0, .455, -1.052); plate.rotation.x = -.16; plate.castShadow = true; plate.frustumCulled = false; bodyG.add(plate);
  const ws = new T.Shape(); ws.moveTo(-.21, 0); ws.bezierCurveTo(-.215, .33, -.08, .335, 0, .335); ws.bezierCurveTo(.08, .335, .215, .33, .21, 0); const wg = new T.Mesh(new T.ShapeGeometry(ws, 16), M.glass); wg.position.set(-.72, .735, .268); wg.rotation.x = -.31; bodyG.add(wg);
  // a wire crate in the sidecar, three by four empties
  const crate = new T.Group(), wire = [], bar = (x, y, z, w, h, d) => { const g = new T.BoxGeometry(w, h, d); g.translate(x, y, z); wire.push(g); }, CX = .15, CZ = .205; for (const y of [.004, .075, .15]) { for (const s of [-1, 1]) { bar(s * CX, y, 0, .006, .006, CZ * 2); bar(0, y, s * CZ, CX * 2, .006, .006); } } for (const s of [-1, 1]) for (let i = 0; i < 6; i++) { bar(s * CX, .075, -CZ + i * CZ * .4, .005, .15, .005); if (i < 5) bar(-CX + i * CX * .5, .075, s * CZ, .005, .15, .005); } for (let i = 1; i < 4; i++) bar(0, .004, -CZ + i * CZ * .5, CX * 2, .005, .005);
  const cm = new T.Mesh(mergeGeometries(wire), new T.MeshStandardMaterial({ color: 0xa9adaf, roughness: .35, metalness: .8 })); cm.frustumCulled = false; crate.add(cm); const parts = bottle(o.plain).children, X = new T.Matrix4(), sets = parts.map(p => { const m = new T.InstancedMesh(p.geometry, p.material, 12); for (let i = 0; i < 12; i++) m.setMatrixAt(i, X.makeTranslation((i % 3 - 1) * .096, .006, ((i / 3 | 0) - 1.5) * .098)); m.frustumCulled = false; m.castShadow = p.castShadow; m.renderOrder = p.renderOrder; crate.add(m); return m; });
  crate.position.set(-.72, o.crateY ?? .60, -.14); bodyG.add(crate);
  return { root, tilt, steer, boy, wheels, M, load(n) { for (const m of sets) m.count = n; }, aux(on) { if (!lo.length) return; for (const m of hi) m.visible = !on; for (const m of lo) m.visible = on; },
    update({ steer: a, spin, lean = 0, pitch = 0, t = 0, speed = 0, bump = 0 }) {
      steer.setRotationFromAxisAngle(AXIS, a); uSteer.value = a; for (const w of wheels) w.rotation.x = spin;
      const v = Math.min(1, .35 + speed * .06), id = Math.sin(t * 71) * .0011 * v; tilt.rotation.set(pitch, 0, lean); tilt.position.y = bump + id;
      boy.position.set(0, Math.sin(t * 9) * .0025 * Math.min(1, speed / 6) - bump * .35, 0); boy.rotation.z = -lean * .6 - a * .10;
    } };
}
