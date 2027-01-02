// Hand-crafted hyper-realistic Gagarina Boulevard & River Angara Embankment (Irkutsk City Center).
// Calibrated directly from Sept 2026 / Oct 2021 Yandex Panoramas + official OSM footprints & Angara river shoreline:
//   - Pixel-perfect Angara Embankment: continuous white bevelled concrete parapet, 45° sloped precast concrete
//     slab revetment plunging into the cobalt Angara, two-tone geometric pavers, modern curved lamps, benches
//   - White House (ISU Library, bulv. Gagarina 24, id 778281249): cream-yellow classical palace + wrought-iron ring fence
//   - Irkutsk Regional Museum ("Moorish Castle", K.Marxa 2, id 97181901): terracotta brick, cream bands, corner dome turret
//   - ISU Law Institute (bulv. Gagarina 36, id 778281250): corner cylinder tower with silver dome (seen along embankment!)
//   - Alexander III Monument + grand embankment terrace, Yuri Gagarin Monument, Okhlopkov Drama Theatre
//   - Glazkovsky Bridge spanning the flowing Angara River

import * as T from 'three';
import { WINTER } from './core.js';
import { buildGraniteEmbankment } from './water.js';
import { pbrMat, makeUrnGeo, makeStatueGeo, makeOnionDomeGeo } from './pbr.js';

export const GAGARINA_HAND = new Set([
  '778281249', // White House (ISU Library)
  '97181901',  // Regional Museum (Moorish Castle)
  '778281253', // ISU Admin (K.Marxa 1)
  '778281250', // ISU Law Institute (Gagarina 36, silver corner dome)
  '109086062', // Okhlopkov Drama Theatre
]);

export function gagarinaMap(W) {
  W.lanes = W.lanes || {};
  W.lanes.kl = [];
  W.lanes.kn = [];
  W.lanes.sv = [];
  // Traffic spine along Gagarina Boulevard (south->north)
  W.lanes.main = [
    [255, -240], [225, -150], [192, -30], [156, 75], [116, 185],
    [68, 310], [10, 440], [-56, 560], [-115, 650],
  ];
  // Clear stray trees & parked cars inside the promenade/riverfront corridor
  if (W.trees && W.embankment?.length) {
    W.trees = W.trees.filter(([x, y]) => {
      for (let i = 0; i < W.embankment.length; i += 2) {
        if (Math.hypot(x - W.embankment[i][0], y - W.embankment[i][1]) < 11.5) return false;
      }
      return true;
    });
    // Iconic Siberian spruces & golden autumn birches framing the boulevard park lawn (off footpath!)
    W.trees.push(
      [172, -12, 7, 1.05], [164, 18, 1, 0.96], [148, 86, 7, 1.12],
      [134, 118, 1, 0.98], [118, 168, 7, 1.10], [102, 212, 7, 1.08],
      [88, 255, 1, 0.95], [76, 285, 7, 1.06], [48, 345, 7, 1.12],
      [20, 415, 1, 0.96], [-18, 490, 7, 1.08], [-58, 565, 7, 1.14],
      [218, -145, 7, 1.05], [242, -195, 1, 0.96],
    );
  }
  // Extend Gagarina embankment seamlessly north to Glazkovsky Bridge abutment (~[-114, 625])
  if (W.embankment?.length > 2) {
    const last = W.embankment[W.embankment.length - 1];
    if (last[1] > 400 && last[1] < 600) {
      W.embankment.push([-74, 482], [-88, 532], [-102, 580], [-114, 625]);
    }
  }
}

export function gagarinaTerr(terr) {
  void terr;
}

export function gagarinaDeck(terr) {
  void terr;
}

export function gagarinaGarlands(terr) {
  return [
    { tree: [172, -12, 8.2, 2.4] },
    { tree: [102, 212, 8.6, 2.5] },
    { line: [[195, -55, terr.at(195, -55) + 7.5], [170, 5, terr.at(170, 5) + 7.5], 0.6, 36] },
    { line: [[82, 270, terr.at(82, 270) + 7.5], [46, 350, terr.at(46, 350) + 7.5], 0.6, 36] },
  ];
}

// Exact watertight 4-slope hipped roof BufferGeometry matching (w, d) footprint
function buildHipRoof(w, d, h, mat) {
  const hw = w / 2, hd = d / 2, ridge = Math.max(0.2, Math.abs(d - w) / 2);
  const pos = [], uv = [];
  const tri = (a, b, c) => {
    pos.push(...a, ...b, ...c);
    uv.push(a[0] * 0.12, a[2] * 0.12, b[0] * 0.12, b[2] * 0.12, c[0] * 0.12, c[2] * 0.12);
  };
  const quad = (a, b, c, d_) => { tri(a, b, c); tri(a, c, d_); };
  const p0 = [-hw, 0, -hd], p1 = [hw, 0, -hd], p2 = [hw, 0, hd], p3 = [-hw, 0, hd];
  if (d >= w) {
    const r0 = [0, h, -ridge], r1 = [0, h, ridge];
    quad(p1, p2, r1, r0); quad(p3, p0, r0, r1); tri(p0, p1, r0); tri(p2, p3, r1);
  } else {
    const r0 = [-ridge, h, 0], r1 = [ridge, h, 0];
    quad(p0, p1, r1, r0); quad(p2, p3, r0, r1); tri(p3, p0, r0); tri(p1, p2, r1);
  }
  const g = new T.BufferGeometry();
  g.setAttribute('position', new T.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new T.Float32BufferAttribute(uv, 2));
  g.computeVertexNormals();
  const m = new T.Mesh(g, mat);
  m.castShadow = m.receiveShadow = true;
  return m;
}

// Crisp classical window sheet material (cream/white mullions, subtle dark reflective glass)
function makeClassicWinMat(cols = 2, rows = 3, mullion = '#f0efe9', seed = 10) {
  const CW = 256, CH = 384;
  const c = document.createElement('canvas');
  c.width = CW; c.height = CH;
  const ctx = c.getContext('2d');
  const g = ctx.createLinearGradient(0, 0, 0, CH);
  g.addColorStop(0, '#4f6c82');
  g.addColorStop(0.5, '#2b3e4f');
  g.addColorStop(1, '#182430');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, CW, CH);
  ctx.strokeStyle = mullion;
  ctx.lineWidth = 14;
  ctx.strokeRect(7, 7, CW - 14, CH - 14);
  for (let i = 1; i < cols; i++) {
    ctx.fillStyle = mullion;
    ctx.fillRect((CW * i) / cols - 5, 0, 10, CH);
  }
  for (let j = 1; j < rows; j++) {
    ctx.fillStyle = mullion;
    ctx.fillRect(0, (CH * j) / rows - 4, CW, 8);
  }
  void seed;
  const tex = new T.CanvasTexture(c);
  tex.colorSpace = T.SRGBColorSpace;
  tex.anisotropy = 4;
  const m = new T.MeshStandardMaterial({
    map: tex,
    roughness: WINTER ? 0.16 : 0.10,
    metalness: 0.65,
    envMapIntensity: 1.5,
    emissive: WINTER ? 0xffbb66 : 0x000000,
    emissiveIntensity: WINTER ? 0.42 : 0,
  });
  m.defines = { ...m.defines, NOSNOW: '' };
  return m;
}

// =========================================================================
// 1. WHITE HOUSE (Белый дом — ISU Library, id 778281249, (+228, -34))
//    Matched directly to white_house_real.png!
// =========================================================================
function buildWhiteHouse(group, h0, solids) {
  const cx = 228, cy = -34, ang = -0.34;
  const g = new T.Group();
  g.position.set(cx, h0, -cy);
  g.rotation.y = ang;

  const cream = pbrMat('plastered_wall_04', { color: 0xeadfc0, repX: 4, repY: 2, normalScale: 0.65, roughness: 0.76 });
  const trim = pbrMat('grey_plaster_02', { color: 0xf4f3ec, repX: 3, repY: 1, normalScale: 0.45, roughness: 0.66 });
  const roof = pbrMat('corrugated_iron', { color: 0x5c6862, repX: 6, repY: 4, normalScale: 0.75, roughness: 0.52, metalness: 0.36, side: T.DoubleSide });
  const greenRoof = pbrMat('corrugated_iron', { color: 0x2c6852, repX: 3, repY: 3, normalScale: 0.70, roughness: 0.48, metalness: 0.32, side: T.DoubleSide });
  const iron = new T.MeshStandardMaterial({ color: 0x1e2226, roughness: 0.36, metalness: 0.80, envMapIntensity: 1.4 });
  const winMat = makeClassicWinMat(2, 3, '#f2f1ea', 11);

  // Main Sibiryakov Palace block (3-story cream-yellow classical facade, sunk 3m into slope)
  const main = new T.Mesh(new T.BoxGeometry(26, 18.2, 46), cream);
  main.position.y = 6.1;
  main.castShadow = main.receiveShadow = true;
  g.add(main);
  // White belt courses & top classical dentil cornice
  for (const [yy, hh, ex] of [[5.2, 0.55, 0.7], [15.1, 0.7, 1.3], [14.4, 0.45, 0.9]]) {
    const b = new T.Mesh(new T.BoxGeometry(26 + ex, hh, 46 + ex), trim);
    b.position.y = yy;
    g.add(b);
  }
  // Shallow watertight hipped standing-seam metal roof
  const rf = buildHipRoof(27.8, 47.8, 3.6, roof);
  rf.position.y = 15.4;
  g.add(rf);

  // Grand 6-column portico facing Gagarina Blvd / Angara (-X, sunk into slope)
  const portBase = new T.Mesh(new T.BoxGeometry(3.8, 3.8, 18.0), trim);
  portBase.position.set(-14.2, -1.1, 0);
  g.add(portBase);
  for (let i = -2.5; i <= 2.5; i += 1) {
    const col = new T.Mesh(new T.CylinderGeometry(0.42, 0.48, 13.6, 14), trim);
    col.position.set(-15.2, 7.6, i * 2.9);
    col.castShadow = true;
    g.add(col);
    const capB = new T.Mesh(new T.CylinderGeometry(0.62, 0.44, 0.42, 14), trim);
    capB.position.set(-15.2, 14.4, i * 2.9);
    g.add(capB);
  }
  const ent = new T.Mesh(new T.BoxGeometry(4.2, 1.2, 18.4), trim);
  ent.position.set(-14.5, 15.1, 0);
  g.add(ent);
  // Triangular pediment
  const pedS = new T.Shape();
  pedS.moveTo(-9.2, 0); pedS.lineTo(9.2, 0); pedS.lineTo(0, 3.2); pedS.closePath();
  const ped = new T.Mesh(new T.ExtrudeGeometry(pedS, { depth: 1.0, bevelEnabled: false }), trim);
  ped.rotation.y = -Math.PI / 2;
  ped.position.set(-15.8, 15.7, 0);
  g.add(ped);

  // Classical tall windows w/ white triangular pediments along both main facades
  for (const s of [-1, 1]) {
    for (let i = -5; i <= 5; i++) {
      if (s < 0 && Math.abs(i) < 2) continue;
      for (const [wy, wh] of [[2.8, 2.2], [8.2, 3.1], [12.8, 1.6]]) {
        const w = new T.Mesh(new T.PlaneGeometry(1.75, wh), winMat);
        w.position.set(s * 13.06, wy, i * 3.8);
        w.rotation.y = s > 0 ? Math.PI / 2 : -Math.PI / 2;
        g.add(w);
        if (wy > 6 && wy < 10) {
          const cap = new T.Mesh(new T.BoxGeometry(0.35, 0.3, 2.25), trim);
          cap.position.set(s * 13.15, wy + wh / 2 + 0.25, i * 3.8);
          g.add(cap);
        }
      }
    }
  }

  // Iconic green-roofed corner gatehouse & cream pillars w/ wrought-iron ring fence + sculpted urns
  const gh = new T.Mesh(new T.BoxGeometry(4.2, 6.3, 4.2), cream);
  gh.position.set(-16.5, 0.65, -20.5);
  gh.castShadow = true;
  g.add(gh);
  const ghr = buildHipRoof(4.9, 4.9, 1.7, greenRoof);
  ghr.position.set(-16.5, 3.8, -20.5);
  g.add(ghr);
  const urnGeo = makeUrnGeo(0.72, 14);
  for (let i = -4; i <= 4; i++) {
    const p = new T.Mesh(new T.BoxGeometry(0.68, 4.8, 0.68), cream);
    p.position.set(-16.5, 0.4, i * 5.0);
    g.add(p);
    const urn = new T.Mesh(urnGeo, iron);
    urn.position.set(-16.5, 2.8, i * 5.0);
    g.add(urn);
    if (i < 4) {
      // Ornamental wrought-iron circle rings between pillars (white_house_real.png!)
      for (let k = 0; k < 4; k++) {
        const ring = new T.Mesh(new T.TorusGeometry(0.32, 0.035, 6, 12), iron);
        ring.rotation.y = Math.PI / 2;
        ring.position.set(-16.5, 1.75, i * 5.0 + 0.95 + k * 1.02);
        g.add(ring);
      }
    }
  }
  const railTop = new T.Mesh(new T.BoxGeometry(0.10, 0.09, 40), iron);
  railTop.position.set(-16.5, 2.3, 0);
  g.add(railTop);
  const railBot = new T.Mesh(new T.BoxGeometry(0.10, 0.09, 40), iron);
  railBot.position.set(-16.5, 1.15, 0);
  g.add(railBot);

  group.add(g);
  solids.push([[cx - 16, cy - 23], [cx + 16, cy - 23], [cx + 16, cy + 23], [cx - 16, cy + 23]]);
}

// =========================================================================
// 2. REGIONAL MUSEUM "MOORISH CASTLE" (ул. Карла Маркса, 2, id 97181901)
//    Matched directly to moorish_museum_real.png!
// =========================================================================
function buildMoorishMuseum(group, h0, solids) {
  const cx = 284, cy = -99, ang = -0.35;
  const g = new T.Group();
  g.position.set(cx, h0, -cy);
  g.rotation.y = ang;

  const terra = pbrMat('red_brick', { color: 0xb6604e, repX: 5, repY: 2.5, normalScale: 0.90, roughness: 0.80 });
  const band = pbrMat('plastered_wall_04', { color: 0xe6dac4, repX: 4, repY: 0.5, normalScale: 0.55, roughness: 0.72 });
  const roof = pbrMat('corrugated_iron', { color: 0x7a8286, repX: 5, repY: 3, normalScale: 0.70, roughness: 0.44, metalness: 0.48, envMapIntensity: 1.4, side: T.DoubleSide });
  const winMat = makeClassicWinMat(2, 3, '#e8e0cf', 22);

  // Main red-brick body (sunk 3m into slope)
  const body = new T.Mesh(new T.BoxGeometry(20, 13.6, 36), terra);
  body.position.y = 3.8;
  body.castShadow = body.receiveShadow = true;
  g.add(body);
  // Crisp horizontal cream bands (classic neo-Moorish motif!)
  for (const by of [1.8, 4.8, 7.6, 10.3]) {
    const bd = new T.Mesh(new T.BoxGeometry(20.4, 0.48, 36.4), band);
    bd.position.y = by;
    g.add(bd);
  }
  const rf = buildHipRoof(21.4, 37.4, 3.2, roof);
  rf.position.y = 10.6;
  g.add(rf);

  // Iconic corner round turrets + sculpted LatheGeometry cupolas + spires (sunk 3m)
  const cupolaGeo = makeOnionDomeGeo(3.2, 4.4, 22);
  for (const tz of [-17.5, 17.5]) {
    const tur = new T.Mesh(new T.CylinderGeometry(3.2, 3.2, 15.8, 16), terra);
    tur.position.set(-9.6, 4.9, tz);
    tur.castShadow = true;
    g.add(tur);
    const dome = new T.Mesh(cupolaGeo, roof);
    dome.position.set(-9.6, 12.5, tz);
    g.add(dome);
    const spire = new T.Mesh(new T.ConeGeometry(0.24, 3.2, 8), roof);
    spire.position.set(-9.6, 18.2, tz);
    g.add(spire);
    // Decorative white collar band
    const col = new T.Mesh(new T.CylinderGeometry(3.48, 3.48, 0.55, 16), band);
    col.position.set(-9.6, 12.5, tz);
    g.add(col);
  }
  // Arched Moorish windows along facade
  for (let i = -3; i <= 3; i++) {
    const w = new T.Mesh(new T.PlaneGeometry(1.85, 3.0), winMat);
    w.position.set(-10.08, 7.6, i * 4.2);
    w.rotation.y = -Math.PI / 2;
    g.add(w);
  }

  group.add(g);
  solids.push([[cx - 12, cy - 20], [cx + 12, cy - 20], [cx + 12, cy + 20], [cx - 12, cy + 20]]);
}

// =========================================================================
// 3. ISU LAW INSTITUTE (б-р Гагарина, 36, id 778281250) — silver corner dome!
//    Seen on left of embank_mid_south_real.png!
// =========================================================================
function buildISUDomeBuilding(group, h0, solids) {
  const cx = 195, cy = 221, ang = -0.32;
  const g = new T.Group();
  g.position.set(cx, h0, -cy);
  g.rotation.y = ang;

  const stone = pbrMat('plastered_wall_04', { color: 0xe2d3be, repX: 4, repY: 2.5, normalScale: 0.65, roughness: 0.76 });
  const trim = pbrMat('grey_plaster_02', { color: 0xf0ece4, repX: 2, repY: 1, normalScale: 0.45, roughness: 0.68 });
  const domeMat = new T.MeshStandardMaterial({ color: 0xaab2b8, roughness: 0.22, metalness: 0.86, envMapIntensity: 1.9 });
  const winMat = makeClassicWinMat(2, 3, '#f0ece4', 33);

  const main = new T.Mesh(new T.BoxGeometry(22, 16.5, 42), stone);
  main.position.y = 8.25;
  main.castShadow = main.receiveShadow = true;
  g.add(main);
  const cornice = new T.Mesh(new T.BoxGeometry(22.9, 0.7, 42.9), trim);
  cornice.position.y = 16.6;
  g.add(cornice);
  // Iconic round corner tower facing the Angara embankment with gleaming ribbed silver dome!
  const cyl = new T.Mesh(new T.CylinderGeometry(5.6, 5.6, 17.5, 22), stone);
  cyl.position.set(-10.2, 8.75, 18.2);
  cyl.castShadow = true;
  g.add(cyl);
  const dome = new T.Mesh(new T.SphereGeometry(5.55, 24, 16, 0, Math.PI * 2, 0, Math.PI / 2), domeMat);
  dome.position.set(-10.2, 17.5, 18.2);
  g.add(dome);
  const finial = new T.Mesh(new T.ConeGeometry(0.26, 2.4, 8), domeMat);
  finial.position.set(-10.2, 23.9, 18.2);
  g.add(finial);
  for (let r = 0; r < 3; r++) {
    for (let i = -3; i <= 3; i++) {
      const w = new T.Mesh(new T.PlaneGeometry(1.75, 2.5), winMat);
      w.position.set(-11.08, 4.2 + r * 4.4, i * 4.6);
      w.rotation.y = -Math.PI / 2;
      g.add(w);
    }
  }
  group.add(g);
  solids.push([[cx - 14, cy - 22], [cx + 14, cy - 22], [cx + 14, cy + 22], [cx - 14, cy + 22]]);
}

// =========================================================================
// 4. ISU ADMIN (778281253) & OKHLOPKOV DRAMA THEATRE (109086062)
// =========================================================================
function buildOtherCenterBuildings(group, terr, solids) {
  // ISU Admin (K.Marxa 1)
  {
    const cx = 252, cy = 9, h0 = terr.at(cx, cy);
    const stone = pbrMat('plastered_wall_04', { color: 0xe2d8c5, repX: 3, repY: 2, normalScale: 0.65, roughness: 0.76 });
    const m = new T.Mesh(new T.BoxGeometry(20, 14.5, 34), stone);
    m.position.set(cx, h0 + 7.25, -cy);
    m.rotation.y = -0.34;
    m.castShadow = m.receiveShadow = true;
    group.add(m);
    solids.push([[cx - 12, cy - 18], [cx + 12, cy - 18], [cx + 12, cy + 18], [cx - 12, cy + 18]]);
  }
  // Okhlopkov Drama Theatre (K.Marxa 14)
  {
    const cx = 503, cy = 112, h0 = terr.at(cx, cy);
    const g = new T.Group();
    g.position.set(cx, h0, -cy);
    g.rotation.y = -0.30;
    const ochre = pbrMat('plastered_wall_04', { color: 0xe6cfa0, repX: 4, repY: 2, normalScale: 0.65, roughness: 0.74 });
    const white = pbrMat('grey_plaster_02', { color: 0xf4f2ea, repX: 2, repY: 1, normalScale: 0.45, roughness: 0.66 });
    const roof = pbrMat('corrugated_iron', { color: 0x526458, repX: 5, repY: 3, normalScale: 0.72, roughness: 0.50, metalness: 0.34, side: T.DoubleSide });
    const body = new T.Mesh(new T.BoxGeometry(28, 19.5, 44), ochre);
    body.position.y = 6.75;
    body.castShadow = body.receiveShadow = true;
    g.add(body);
    for (let i = -3; i <= 3; i++) {
      const col = new T.Mesh(new T.CylinderGeometry(0.55, 0.62, 13.8, 12), white);
      col.position.set(-14.6, 5.4, i * 3.8);
      g.add(col);
    }
    const rf = buildHipRoof(29.4, 45.4, 4.0, roof);
    rf.position.y = 16.5;
    g.add(rf);
    group.add(g);
    solids.push([[cx - 16, cy - 24], [cx + 16, cy - 24], [cx + 16, cy + 24], [cx - 16, cy + 24]]);
  }
}

// =========================================================================
// 5. ALEXANDER III MONUMENT & YURI GAGARIN MONUMENT
// =========================================================================
function buildMonuments(group, terr, solids) {
  const terraceGran = pbrMat('gravel_concrete', { color: 0x9b9288, repX: 3, repY: 3, normalScale: 0.80, roughness: 0.76 });
  const redGran = pbrMat('road_stone', { color: 0x7c3e35, repX: 2, repY: 2, normalScale: 0.72, roughness: 0.34, metalness: 0.12, envMapIntensity: 1.3 });
  const darkGran = pbrMat('road_stone', { color: 0x3e4246, repX: 1.5, repY: 2, normalScale: 0.65, roughness: 0.36, metalness: 0.15, envMapIntensity: 1.3 });
  const bronze = new T.MeshStandardMaterial({ color: 0x3a4337, roughness: 0.34, metalness: 0.82, envMapIntensity: 1.6 });
  const iron = new T.MeshStandardMaterial({ color: 0x1f2428, roughness: 0.38, metalness: 0.78 });
  const gold = new T.MeshStandardMaterial({ color: 0xe6b83e, roughness: 0.18, metalness: 0.94, envMapIntensity: 2.0 });

  // Alexander III Monument (x=220, y=-172) overlooking the Angara!
  {
    const x = 220, y = -172, h0 = terr.at(x, y);
    const g = new T.Group();
    g.position.set(x, h0, -y);
    g.rotation.y = -0.35;
    // Stepped broad granite terrace plinth
    const s1 = new T.Mesh(new T.BoxGeometry(10.8, 0.8, 10.8), terraceGran); s1.position.y = 0.4; s1.receiveShadow = true; g.add(s1);
    const s2 = new T.Mesh(new T.BoxGeometry(7.2, 0.9, 7.2), redGran); s2.position.y = 1.25; g.add(s2);
    // Tapered massive burgundy granite pedestal
    const ped = new T.Mesh(new T.BoxGeometry(3.8, 5.2, 3.8), redGran); ped.position.y = 4.25; ped.castShadow = true; g.add(ped);
    const cap = new T.Mesh(new T.BoxGeometry(4.5, 0.58, 4.5), redGran); cap.position.y = 7.05; g.add(cap);
    // Bronze Imperial double-headed eagle emblem facing Angara (-X)
    const eagle = new T.Mesh(new T.SphereGeometry(0.68, 12, 10), gold);
    eagle.scale.set(0.35, 1.0, 1.25);
    eagle.position.set(-2.0, 4.8, 0);
    g.add(eagle);
    // Sculpted bronze Tsar Alexander III standing figure (LatheGeometry + cloak)
    const statue = new T.Mesh(makeStatueGeo(4.4, 20), bronze);
    statue.position.y = 7.34;
    statue.castShadow = true;
    g.add(statue);
    const cape = new T.Mesh(new T.CylinderGeometry(0.45, 0.78, 3.1, 10, 1, true, -Math.PI * 0.4, Math.PI * 0.8), bronze);
    cape.position.set(0.38, 9.1, 0);
    cape.rotation.y = Math.PI / 2;
    g.add(cape);
    // 4 granite corner bollards linked by draped iron chains
    for (const [bx, bz] of [[-4.8, -4.8], [4.8, -4.8], [4.8, 4.8], [-4.8, 4.8]]) {
      const bol = new T.Mesh(new T.CylinderGeometry(0.28, 0.34, 1.35, 10), redGran);
      bol.position.set(bx, 1.45, bz);
      g.add(bol);
      const fin = new T.Mesh(new T.SphereGeometry(0.26, 8, 6), bronze);
      fin.position.set(bx, 2.22, bz);
      g.add(fin);
    }
    for (const [ax, az, bx, bz] of [[-4.8, -4.8, 4.8, -4.8], [4.8, -4.8, 4.8, 4.8], [4.8, 4.8, -4.8, 4.8], [-4.8, 4.8, -4.8, -4.8]]) {
      const curve = new T.QuadraticBezierCurve3(new T.Vector3(ax, 1.85, az), new T.Vector3((ax + bx) / 2, 1.25, (az + bz) / 2), new T.Vector3(bx, 1.85, bz));
      const chain = new T.Mesh(new T.TubeGeometry(curve, 12, 0.045, 6, false), iron);
      g.add(chain);
    }
    group.add(g);
    solids.push([[x - 5.5, y - 5.5], [x + 5.5, y - 5.5], [x + 5.5, y + 5.5], [x - 5.5, y + 5.5]]);
  }

  // Yuri Gagarin Monument (x=167, y=+24) on Gagarina Boulevard promenade
  {
    const x = 167, y = 24, h0 = terr.at(x, y);
    const g = new T.Group();
    g.position.set(x, h0, -y);
    const base = new T.Mesh(new T.BoxGeometry(3.2, 0.5, 3.2), darkGran); base.position.y = 0.25; g.add(base);
    const stele = new T.Mesh(new T.CylinderGeometry(0.48, 0.65, 3.6, 8), darkGran); stele.position.y = 2.3; stele.castShadow = true; g.add(stele);
    const bust = new T.Mesh(makeStatueGeo(1.35, 16), new T.MeshStandardMaterial({ color: 0xc2c7ca, roughness: 0.24, metalness: 0.88, envMapIntensity: 1.8 }));
    bust.position.y = 4.05;
    g.add(bust);
    group.add(g);
    solids.push([[x - 2, y - 2], [x + 2, y - 2], [x + 2, y + 2], [x - 2, y + 2]]);
  }
}

// =========================================================================
// 6. GLAZKOVSKY BRIDGE (Глазковский мост) spanning west across River Angara!
// =========================================================================
function buildGlazkovskyBridge(group, hBank, hWater) {
  const conc = pbrMat('concrete_wall_007', { color: 0xc9c6be, repX: 8, repY: 1.5, normalScale: 0.78, roughness: 0.76 });
  const pierMat = pbrMat('gravel_concrete', { color: 0xa6a39c, repX: 2, repY: 3, normalScale: 0.85, roughness: 0.82 });
  const deck = pbrMat('asphalt_04', { color: 0x52565a, repX: 18, repY: 2, normalScale: 0.75, roughness: 0.86 });
  const dark = new T.MeshStandardMaterial({ color: 0x22282d, roughness: 0.38, metalness: 0.78, envMapIntensity: 1.4 });
  const lamp = new T.MeshStandardMaterial({
    color: WINTER ? 0xffecc0 : 0xf0f4f8,
    emissive: WINTER ? 0xffbb55 : 0x000000,
    emissiveIntensity: WINTER ? 2.6 : 0,
  });

  // Bridge springs westward from Gagarina Blvd north (-118, +638) across the Angara
  const bx = -245, by = 620, len = 280, w = 22, ang = -0.14;
  const g = new T.Group();
  g.position.set(bx, hBank + 1.4, -by);
  g.rotation.y = ang;

  const road = new T.Mesh(new T.BoxGeometry(len, 1.35, w), deck);
  road.castShadow = road.receiveShadow = true;
  g.add(road);
  // Concrete classical side parapets & lampposts
  for (const s of [-1, 1]) {
    const par = new T.Mesh(new T.BoxGeometry(len, 1.25, 0.85), conc);
    par.position.set(0, 1.2, s * (w / 2 - 0.45));
    g.add(par);
    for (let px = -len / 2 + 18; px <= len / 2 - 18; px += 28) {
      const p = new T.Mesh(new T.CylinderGeometry(0.08, 0.12, 5.2, 8), dark);
      p.position.set(px, 3.8, s * (w / 2 - 0.45));
      g.add(p);
      const bulb = new T.Mesh(new T.SphereGeometry(0.26, 8, 6), lamp);
      bulb.position.set(px, 6.45, s * (w / 2 - 0.45));
      g.add(bulb);
    }
  }
  // Monumental Stalinist concrete piers w/ pointed icebreaker cutwaters + under-deck arches!
  const pierH = hBank + 1.4 - (hWater - 4.0);
  const archSpan = 56;
  for (let i = -2; i <= 2; i++) {
    const px = i * archSpan;
    const pier = new T.Mesh(new T.BoxGeometry(6.5, pierH, w + 1.8), pierMat);
    pier.position.set(px, -pierH / 2 - 0.5, 0);
    pier.castShadow = true;
    g.add(pier);
    // Pointed icebreaker cutwaters upstream & downstream
    for (const s of [-1, 1]) {
      const cut = new T.Mesh(new T.CylinderGeometry(0.6, 3.4, pierH * 0.72, 3), pierMat);
      cut.rotation.y = s > 0 ? 0 : Math.PI;
      cut.position.set(px, -pierH * 0.64, s * (w / 2 + 1.6));
      g.add(cut);
    }
    // Monumental arch spandrel spanning to the next pier
    if (i < 2) {
      const span = new T.Shape();
      const hw = (archSpan - 6.0) / 2;
      span.moveTo(-hw, 0);
      span.lineTo(hw, 0);
      span.lineTo(hw, -4.6);
      span.quadraticCurveTo(0, 1.4, -hw, -4.6);
      span.closePath();
      const archGeo = new T.ExtrudeGeometry(span, { depth: w - 1.2, bevelEnabled: false });
      archGeo.translate(0, 0, -(w - 1.2) / 2);
      const arch = new T.Mesh(archGeo, conc);
      arch.position.set(px + archSpan / 2, -0.65, 0);
      arch.castShadow = true;
      g.add(arch);
    }
  }
  group.add(g);
}

// =========================================================================
// MAIN GAGARINA BUILDER
// =========================================================================
export function buildGagarinaCity(ctx) {
  const { terr, W, group } = ctx;
  const solids = [];
  const hBank = (W.water_h != null ? W.water_h + 3.6 : terr.at(195, 221));
  const hWater = (W.water_h != null ? W.water_h : hBank - 3.6);

  // 1) Pixel-perfect Gagarina Blvd white concrete parapet + sloped precast concrete Angara embankment!
  const emb = buildGraniteEmbankment(ctx, W, hBank, hWater, { style: 'concrete' });
  solids.push(...emb.solids);

  // 2) Hand-crafted architectural icons & monuments
  buildWhiteHouse(group, terr.at(228, -34), solids);
  buildMoorishMuseum(group, terr.at(284, -99), solids);
  buildISUDomeBuilding(group, terr.at(195, 221), solids);
  buildOtherCenterBuildings(group, terr, solids);
  buildMonuments(group, terr, solids);
  buildGlazkovskyBridge(group, hBank, hWater);

  // 3) Strolling pedestrians enjoying the Angara embankment promenade
  const people = [];
  if (emb.pts && emb.pts.length > 20) {
    const poses = ['idleM', 'talkF', 'phoneM', 'idleM2', 'talkM', 'listenF'];
    for (let i = 10; i < emb.pts.length - 10; i += 24) {
      const [px, py] = emb.pts[i];
      const [nx, ny] = emb.norms[i];
      people.push([px + nx * 4.8, py + ny * 4.8, Math.atan2(-ny, -nx), i % 2 ? 'lady' : 'man', poses[i % poses.length]]);
    }
  }

  return { solids, beds: [], people, school: null, mast: () => [0, 0, 0] };
}

export function buildGagarinaSigns(W, terr, sign) {
  const G = new T.Group();
  const metal = new T.MeshStandardMaterial({ color: 0x8e9498, roughness: 0.42, metalness: 0.72 });
  const put = (tex, w, h, x, hh, y, a, em = 0) => {
    const m = new T.MeshStandardMaterial({
      map: tex, roughness: 0.65,
      emissive: em ? 0xffffff : 0, emissiveMap: em ? tex : null, emissiveIntensity: em,
    });
    const e = new T.Mesh(new T.PlaneGeometry(w, h), m);
    e.position.set(x, hh, -y);
    e.rotation.y = a;
    G.add(e);
  };
  const post = (x, y, H = 3.6) => {
    const h = terr.on(x, y);
    const p = new T.Mesh(new T.CylinderGeometry(0.045, 0.05, H, 8), metal);
    p.position.set(x, h + H / 2, -y);
    G.add(p);
    return h;
  };

  // Boulevard heritage sign
  {
    const h = post(180, -38, 3.6);
    put(sign('БУЛЬВАР ГАГАРИНА', { w: 512, h: 128, bg: '#164c8c', fg: '#f4f6f4', font: '700 44px Oswald,Arial,sans-serif', sub: 'НАБЕРЕЖНАЯ РЕКИ АНГАРЫ' }), 2.8, 0.75, 180, h + 3.1, -38, -0.35, 0.14);
  }
  // Portal signpost north toward Kirov Square & Lower Embankment
  {
    const h = post(-92, 635, 4.0);
    put(sign('↑ СКВЕР КИРОВА · НАБЕРЕЖНАЯ', { w: 512, h: 128, bg: '#1a529e', fg: '#ffd452', font: '700 32px Oswald,Arial,sans-serif' }), 3.2, 0.8, -92, h + 3.4, 635, 0.15, 0.25);
  }

  void W;
  return { group: G, lamps: [], lod() {} };
}
