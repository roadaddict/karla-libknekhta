// The lads: tracksuits and flat caps, a deep squat with the heels down, waiting for empties. Also the bottle itself.
import * as T from 'three';

// Half-litre brown beer bottle with a short neck, the kind that went back to the shop for a deposit. Origin at the base. The label is made up.
let LAB = null; const labelTex = () => { if (LAB) return LAB; const c = document.createElement('canvas'); c.width = 256; c.height = 96; const x = c.getContext('2d'); x.fillStyle = '#d9c79a'; x.fillRect(0, 0, 256, 96); for (const o of [0, 128]) { x.fillStyle = '#8f1d16'; x.fillRect(o + 8, 10, 112, 76); x.fillStyle = '#e9dcb4'; x.fillRect(o + 13, 15, 102, 66); x.fillStyle = '#7a1711'; x.font = '700 34px "Arial Narrow",Arial,sans-serif'; x.textAlign = 'center'; x.fillText('ПИВО', o + 64, 52, 94); x.font = '700 15px Arial,sans-serif'; x.fillText('0,5 л', o + 64, 72); } LAB = new T.CanvasTexture(c); LAB.colorSpace = T.SRGBColorSpace; return LAB; };
export function bottle(plain) {
  const seg = plain ? 9 : 18, V = L => L.map(p => new T.Vector2(...p)), G = new T.Group();
  const lab = new T.Mesh(new T.CylinderGeometry(.0342, .0342, .062, seg, 1, true), new T.MeshStandardMaterial({ map: labelTex(), roughness: .8 })); lab.geometry.translate(0, .082, 0); lab.castShadow = false;
  const glass = new T.Mesh(new T.LatheGeometry(V([[0, .002], [.028, .001], [.033, .006], [.0336, .020], [.0336, .128], [.0325, .142], [.026, .160], [.0175, .180], [.0150, .196], [.0142, .222], [.0168, .224], [.0170, .234], [.0130, .235], [.0115, .215]]), seg), new T.MeshStandardMaterial({ color: 0x4a2206, roughness: .07, metalness: .12, envMapIntensity: 1.7, emissive: 0x2a1000, emissiveIntensity: .7 })); glass.castShadow = true;
  G.add(lab, glass); return G;
}

export function buildGopniks(W, terr, q, cars, crowd) {
  const group = new T.Group(), C = crowd.D.clips, SUIT = [[0, 1, 0, 1], [-2.25, .75, 0, 1], [2.3, .55, 0, .9], [0, .16, 0, .8], [-2.9, .5, 0, 1]], mat = new T.MeshStandardMaterial({ vertexColors: true, roughness: .72, side: T.DoubleSide }), empt = bottle(true), solids = [], stops = [], far = q.alt ? 60 : 110;
  // how high is the bonnet of the Lada under his heels
  let hood = .86; { let m = 0; for (const p of cars.types.riva.lv.at(-1)) { const a = p.g.attributes.position; for (let i = 0; i < a.count; i++) { const x = a.getX(i); if (x > .95 && x < 1.65 && Math.abs(a.getZ(i)) < .6) m = Math.max(m, a.getY(i)); } } if (m > .5 && m < 1.3) hood = m; }
  let PX = 2.08; const PY = .465; { let m = 0; for (const p of cars.types.riva.lv.at(-1)) { const a = p.g.attributes.position; for (let i = 0; i < a.count; i++) if (Math.abs(a.getZ(i)) < .35 && Math.abs(a.getY(i) - PY) < .12) m = Math.max(m, a.getX(i)); } if (m > 1.8) PX = m + .012; }
  // sunflower seed husks round the feet
  const husk = (x, y, n) => { const P = [], C = [], I = []; for (let i = 0; i < n; i++) { const r = .25 + Math.random() ** .7 * .75, a = Math.random() * 6.28, u = x + Math.cos(a) * r, v = y + Math.sin(a) * r, h = terr.on(u, v) + .009, t = Math.random() * 3.14, c = Math.cos(t), s = Math.sin(t), g = Math.random() < .5 ? .62 : .05, o = P.length / 3; for (const [e, f] of [[-.009, 0], [0, -.004], [.009, 0], [0, .004]]) { P.push(u + e * c - f * s, h, -(v + e * s + f * c)); C.push(g, g, g * .9); } I.push(o, o + 1, o + 2, o, o + 2, o + 3); } const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new T.Float32BufferAttribute(P.map((_, i) => i % 3 === 1 ? 1 : 0), 3)); g.setAttribute('color', new T.Float32BufferAttribute(C, 3)); g.setIndex(I); const m = new T.Mesh(g, mat); m.receiveShadow = true; return m; };
  const NUM = ['о130ка', 'х078ам', 'а027ор', 'м057ук', 'е132кх', 'с078то', 'р145не', 'к125ра', 'т014ше', 'в118ос'], plate = t => { const c = document.createElement('canvas'); c.width = 520; c.height = 112; const x = c.getContext('2d'); x.fillStyle = '#e9e9e4'; x.fillRect(0, 0, 520, 112); x.strokeStyle = '#1a1a1a'; x.lineWidth = 6; x.strokeRect(5, 5, 510, 102); x.beginPath(); x.moveTo(398, 5); x.lineTo(398, 107); x.stroke(); x.fillStyle = '#1a1a1a'; x.textBaseline = 'alphabetic'; x.font = '700 84px "Arial Narrow",Arial,sans-serif'; x.fillText(t.toUpperCase(), 26, 88, 356); x.font = '700 58px Arial,sans-serif'; x.fillText('38', 424, 62); x.font = '700 24px Arial,sans-serif'; x.fillText('RUS', 414, 94); const m = new T.CanvasTexture(c); m.colorSpace = T.SRGBColorSpace; return m; };
  let id = 0; for (const d of W.dele) if (d.s) {
    const G = new T.Group(), L = [], hx = d.p[0], hy = -d.p[1]; G.visible = false; group.add(G);
    d.s.forEach(([x, y, a, on], i) => {
      const n = id++, sc = .97 + (n * 37 % 13) / 200, h = on ? carTop(x, y) : terr.on(x, y), hand = new T.Group(), b = empt.clone(true); b.scale.setScalar(1.1); b.visible = false; G.add(hand); G.add(b); const m = crowd.add(['l1', 'l3', 'l2', 'l4'][(n * 3 + (n >> 2)) % 4], { clip: 'squat', s: sc, tint: SUIT[(n * 2 + (n >> 1)) % 5], px3: x, py3: h - (on ? .012 : 0), pz3: -y, ry: a + Math.PI / 2, hand, arms: [[C.seed, 0], [C.catch, 0]] });
      if (!on) { solids.push([[x - .28, y - .28], [x + .28, y - .28], [x + .28, y + .28], [x - .28, y + .28]]); G.add(husk(x + Math.cos(a) * .35, y + Math.sin(a) * .35, 34)); } L.push({ m, hand, b, a, x, y, h, s: sc, on, up: 0, u: 0, sd: 0, ph: n * 1.7, yaw: 0, has: 0 }); });
    if (d.c) { const [x, y, a] = d.c, c = Math.cos(a), t = Math.sin(a), F = terr.on(x + c * 1.25, y + t * 1.25), R = terr.on(x - c * 1.25, y - t * 1.25), p = Math.atan2(F - R, 2.5), m = new T.Mesh(new T.PlaneGeometry(.52, .112), new T.MeshStandardMaterial({ map: plate(NUM[stops.length % 10]), roughness: .6 })); m.position.set(x + c * PX, (F + R) / 2 - .02 + PY + Math.sin(p) * PX, -(y + t * PX)); m.rotation.set(0, a + Math.PI / 2, 0); G.add(m); }
    stops.push({ n: d.n, L, G, x: hx, z: hy });
  }
  function carTop(x, y) { return terr.on(x, y) - .02 + hood - .015; }
  const api = { group, solids, stops,
    reach(n) { const s = stops.find(e => e.n === n); if (!s) return null; const g = s.L.find(e => !e.has) || s.L[0], f = Math.cos(g.a), t = Math.sin(g.a); g.at = [g.x + f * .32 + t * .27, g.y + t * .32 - f * .27, g.h + 1.22 * g.s]; return g; },
    take(g) { g.has = 1; g.b.visible = true; g.hold = 1.6; g.up = 1; },
    update(dt, S, cam) { for (const s of stops) { s.G.visible = Math.hypot(cam.position.x - s.x, cam.position.z - s.z) < far; if (!s.G.visible) continue; for (const g of s.L) { g.ph += dt; if (g.hold > 0 && (g.hold -= dt) <= 0) g.up = 0;
      // now and then a seed goes to the mouth; when the rider is near they all turn to look
      const seed = !g.has && !g.up && Math.sin(g.ph * .55) > .6 ? Math.min(1, .55 + .45 * Math.sin(g.ph * 5)) : 0; g.sd += (seed - g.sd) * Math.min(1, dt * 5); g.u += ((g.up ? 1 : 0) - g.u) * Math.min(1, dt * (g.up ? 9 : 4)); const m = g.m; m.t += dt; m.arms[0][1] = g.sd; m.arms[1][1] = g.u;
      const dx = S.x - g.x, dy = S.y - g.y, d = Math.hypot(dx, dy); let t = Math.atan2(dy, dx) - g.a; t = Math.atan2(Math.sin(t), Math.cos(t)); t = d < 26 ? Math.max(-1.15, Math.min(1.15, t)) : Math.sin(g.ph * .31) * .4; g.yaw += (t - g.yaw) * Math.min(1, dt * 4); m.look = g.yaw; if (g.has && m.seen) { const h = g.hand; g.b.position.set(-.02, -.085, .03).applyQuaternion(h.quaternion).add(h.position); g.b.position.y = h.position.y - .10; g.b.rotation.set((1 - g.u) * .35, g.a, (1 - g.u) * .25); } } } } };
  return api;
}
