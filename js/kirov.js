// Hand-crafted hyper-realistic Kirov Square & Lower Embankment (Irkutsk Historic Center).
// Calibrated directly from Dec 2025 / Sept 2026 Yandex Panoramas + official OSM footprints & Angara shoreline:
//   - Lower Embankment (style: 'iron'): vertical coursed retaining wall, ornate dark teal-grey cast-iron
//     balustrade between stone piers, vintage triple-globe lamps, and Founders of Irkutsk Monument (red granite!)
//   - Kirov Square Park & Central Granite Fountain (animated water jets in Autumn; giant lit Christmas tree in Winter!)
//   - Sery Dom (Oblast Government, id 80238973): monumental grey Stalinist palace + night floodlights + twin flags
//   - Angara Hotel (id 727105171): curved Soviet concrete hotel with rooftop "ГОСТИНИЦА АНГАРА" sign
//   - Spasskaya Church (id 161547511): white Siberian Baroque walls, emerald-green tent bell tower & gold cross
//   - Polish Roman Catholic Church (id 121410043): red-brick Neo-Gothic twin spires & rose window
//   - Epiphany Cathedral (id 121410047): white Baroque walls, terracotta-red trim & gleaming gold onion domes!

import * as T from 'three';
import { WINTER } from './core.js';
import { buildGraniteEmbankment } from './water.js';
import { pbrMat, loadTex, makeOnionDomeGeo, makeStatueGeo } from './pbr.js';

export const KIROV_HAND = new Set([
  '80238973',  // Sery Dom (Дом Советов)
  '727105171', // Angara Hotel
  '161547511', // Spasskaya Church
  '121410043', // Polish Roman Catholic Church
  '121410047', // Epiphany Cathedral
]);

export function kirovMap(W) {
  W.lanes = W.lanes || {};
  W.lanes.kl = [];
  W.lanes.kn = [];
  W.lanes.sv = [];
  // Traffic loop along Lenina / Sukhe-Batora around Kirov Square
  W.lanes.main = [
    [195, -40], [180, 110], [178, 250], [270, 265], [360, 240], [340, 120],
  ];
  if (W.trees) {
    // Keep Kirov Square central fountain / Christmas tree & Lower Embankment rail clear
    W.trees = W.trees.filter(([x, y]) => {
      if (Math.hypot(x - 259, y - 92) < 34) return false;
      if (W.embankment) {
        for (let i = 0; i < W.embankment.length; i += 2) {
          if (Math.hypot(x - W.embankment[i][0], y - W.embankment[i][1]) < 11.0) return false;
        }
      }
      return true;
    });
    // Siberian spruces & larches framing Kirov Square & Spasskaya Church (matches real panoramas!)
    W.trees.push(
      [212, 118, 7, 1.15], [206, 148, 7, 1.22], [304, 138, 7, 1.18],
      [310, 168, 7, 1.10], [218, 52, 7, 1.12], [295, 50, 7, 1.08],
      [274, 422, 3, 1.22], [292, 412, 3, 1.18], [312, 416, 3, 1.25],
      [325, 434, 3, 1.15], [160, 315, 7, 1.05], [310, 325, 7, 1.08],
    );
  }
}

export function kirovTerr(terr) {
  void terr;
}

export function kirovDeck(terr) {
  void terr;
}

export function kirovGarlands(terr) {
  return [
    { tree: [212, 118, 8.8, 2.5] },
    { tree: [304, 138, 8.6, 2.5] },
    { line: [[225, 130, terr.at(225, 130) + 7.5], [295, 130, terr.at(295, 130) + 7.5], 0.7, 36] },
  ];
}

function makeWinGrid(cols, rows, tintTop = '#4c687e', tintBot = '#1a2734', mullion = '#d8dcd8', warm = 0.42) {
  const CW = 512, CH = 256;
  const c = document.createElement('canvas');
  c.width = CW; c.height = CH;
  const ctx = c.getContext('2d');
  const g = ctx.createLinearGradient(0, 0, 0, CH);
  g.addColorStop(0, tintTop);
  g.addColorStop(1, tintBot);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, CW, CH);
  const emC = WINTER ? document.createElement('canvas') : null;
  let ec = null;
  if (emC) { emC.width = CW; emC.height = CH; ec = emC.getContext('2d'); ec.fillStyle = '#000'; ec.fillRect(0, 0, CW, CH); }
  const pw = CW / cols, ph = CH / rows;
  for (let r = 0; r < rows; r++) {
    for (let col = 0; col < cols; col++) {
      if (ec && ((r * 7 + col * 13) % 10) < warm * 10) {
        ec.fillStyle = (r + col) % 3 === 0 ? '#dbeaff' : '#ffbf70';
        ec.fillRect(col * pw + 4, r * ph + 4, pw - 8, ph - 8);
      }
    }
  }
  ctx.fillStyle = mullion;
  for (let i = 0; i <= cols; i++) ctx.fillRect(Math.round(i * pw) - 3, 0, 6, CH);
  for (let j = 0; j <= rows; j++) ctx.fillRect(0, Math.round(j * ph) - 3, CW, 6);
  const tex = new T.CanvasTexture(c);
  tex.colorSpace = T.SRGBColorSpace;
  let emTex = null;
  if (emC) { emTex = new T.CanvasTexture(emC); emTex.colorSpace = T.SRGBColorSpace; }
  return new T.MeshStandardMaterial({
    map: tex, roughness: 0.14, metalness: 0.65, envMapIntensity: 1.6,
    emissive: WINTER ? 0xffffff : 0x000000, emissiveMap: emTex, emissiveIntensity: WINTER ? 0.85 : 0,
  });
}

// =========================================================================
// 1. SERY DOM (Дом Советов / Правительство, Ленина 1А, id 80238973)
//    Matched directly to serydom_facade_real.png!
// =========================================================================
function buildSeryDom(group, h0, solids) {
  const cx = 230, cy = 357, ang = -0.10;
  const g = new T.Group();
  g.position.set(cx, h0, -cy);
  g.rotation.y = ang;

  const grey = pbrMat('grey_plaster_02', {
    color: 0xb6bbbe, repX: 8, repY: 2.5, normalScale: 0.65, roughness: 0.68,
    emissive: WINTER ? 0x6282a4 : 0x000000, emissiveIntensity: WINTER ? 0.68 : 0,
  });
  const trim = pbrMat('plastered_wall_04', {
    color: 0xe6e8e8, repX: 6, repY: 1, normalScale: 0.45, roughness: 0.58,
    emissive: WINTER ? 0xaad0f5 : 0x000000, emissiveIntensity: WINTER ? 0.85 : 0,
  });
  const winMat = makeWinGrid(16, 4, '#546b7c', '#1c2a36', '#c8ccce', 0.48);

  // Broad monumental Stalinist government block + two projecting corner pavilions
  const main = new T.Mesh(new T.BoxGeometry(92, 20.5, 22), grey);
  main.position.y = 10.25; main.castShadow = main.receiveShadow = true; g.add(main);
  for (const sx of [-42, 42]) {
    const wing = new T.Mesh(new T.BoxGeometry(16, 18.8, 28), grey);
    wing.position.set(sx, 9.4, 2.5); wing.castShadow = true; g.add(wing);
  }
  // White illuminated cornice crown & vertical pilasters facing south toward Kirov Square (+Z)
  const corn = new T.Mesh(new T.BoxGeometry(94, 1.35, 23.8), trim);
  corn.position.y = 20.4; g.add(corn);
  for (let i = -10; i <= 10; i++) {
    const pil = new T.Mesh(new T.BoxGeometry(0.95, 19.8, 0.75), trim);
    pil.position.set(i * 4.0, 9.9, 11.2); g.add(pil);
  }
  // Reflective window curtain grid across south facade
  const wPane = new T.Mesh(new T.PlaneGeometry(82, 16.5), winMat);
  wPane.position.set(0, 10.2, 11.08);
  g.add(wPane);
  // Twin rooftop flagpoles (Russia + Irkutsk Oblast flags)
  const poleM = new T.MeshStandardMaterial({ color: 0xc8ccd0, metalness: 0.85, roughness: 0.28 });
  for (const fx of [-2.8, 2.8]) {
    const p = new T.Mesh(new T.CylinderGeometry(0.08, 0.1, 7.5, 8), poleM);
    p.position.set(fx, 24.4, 4); g.add(p);
  }
  const flag1 = new T.Mesh(new T.PlaneGeometry(2.8, 1.7), new T.MeshStandardMaterial({ color: 0xd63028, side: T.DoubleSide }));
  flag1.position.set(-1.4, 27.0, 4); g.add(flag1);
  const flag2 = new T.Mesh(new T.PlaneGeometry(2.8, 1.7), new T.MeshStandardMaterial({ color: 0x3b86d6, side: T.DoubleSide }));
  flag2.position.set(4.2, 27.0, 4); g.add(flag2);

  // Small white golden-domed Chapel right beside Sery Dom's east corner (serydom_facade_real.png!)
  {
    const ch = new T.Group();
    ch.position.set(56, 0, 10);
    const white = pbrMat('plastered_wall_04', { color: 0xf2f0ea, repX: 2, repY: 2, normalScale: 0.55, roughness: 0.65 });
    const gold = new T.MeshStandardMaterial({ color: 0xe6b83e, roughness: 0.14, metalness: 0.96, envMapIntensity: 2.2 });
    const base = new T.Mesh(new T.CylinderGeometry(3.2, 3.4, 6.2, 8), white); base.position.y = 3.1; ch.add(base);
    const dm = new T.Mesh(makeOnionDomeGeo(2.6, 3.8, 24), gold); dm.position.y = 6.2; ch.add(dm);
    const cr = new T.Mesh(new T.CylinderGeometry(0.08, 0.08, 2.4, 6), gold); cr.position.y = 11.1; ch.add(cr);
    const crH = new T.Mesh(new T.BoxGeometry(1.0, 0.12, 0.12), gold); crH.position.y = 11.45; ch.add(crH);
    g.add(ch);
  }

  group.add(g);
  solids.push([[cx - 48, cy - 13], [cx + 48, cy - 13], [cx + 48, cy + 13], [cx - 48, cy + 13]]);
}

// =========================================================================
// 2. ANGARA HOTEL (Гостиница «Ангара», id 727105171, (+348, +94))
//    Matched directly to kirov_angara_hotel_real.png!
// =========================================================================
function buildAngaraHotel(group, h0, solids, sign) {
  const cx = 348, cy = 94, ang = -0.10;
  const g = new T.Group();
  g.position.set(cx, h0, -cy);
  g.rotation.y = ang;

  const bodyMat = pbrMat('concrete_tile_facade', { color: 0xc2c0b6, repX: 10, repY: 3, normalScale: 0.78, roughness: 0.76 });
  const winMat = makeWinGrid(22, 6, '#506a7c', '#1c2832', '#c8c6bc', 0.35);

  const main = new T.Mesh(new T.BoxGeometry(20, 22.0, 96), bodyMat);
  main.position.y = 11.0; main.castShadow = main.receiveShadow = true; g.add(main);
  const wPane = new T.Mesh(new T.PlaneGeometry(92, 18.0), winMat);
  wPane.position.set(-10.12, 11.4, 0);
  wPane.rotation.y = -Math.PI / 2;
  g.add(wPane);
  group.add(g);

  // Iconic glowing rooftop sign "ГОСТИНИЦА   АНГАРА" facing WEST toward Kirov Square!
  const tex = sign('', {
    w: 1024, h: 128, bg: null,
    draw: (c, W, H) => {
      c.clearRect(0, 0, W, H);
      c.font = '800 84px "Oswald","Arial Narrow",Arial,sans-serif';
      c.textAlign = 'center'; c.textBaseline = 'middle';
      c.fillStyle = WINTER ? '#dceeff' : '#254a7e';
      c.fillText('ГОСТИНИЦА      АНГАРА', W / 2, H / 2 + 4);
    },
  });
  const sm = new T.Mesh(
    new T.PlaneGeometry(66, 6.2),
    new T.MeshStandardMaterial({
      map: tex, transparent: true, alphaTest: 0.1,
      emissive: WINTER ? 0x99ccff : 0x000000, emissiveMap: WINTER ? tex : null, emissiveIntensity: WINTER ? 1.8 : 0,
    }),
  );
  sm.position.set(cx - 9.5, h0 + 25.0, -cy);
  sm.rotation.y = ang - Math.PI / 2;
  group.add(sm);
  solids.push([[cx - 12, cy - 49], [cx + 12, cy - 49], [cx + 12, cy + 49], [cx - 12, cy + 49]]);
}

// Watertight 4-slope hipped roof BufferGeometry matching (w, d) footprint
function buildHipRoof(w, d, h, mat) {
  const hw = w / 2, hd = d / 2, ridge = Math.max(0.2, Math.abs(d - w) / 2);
  const pos = [], uv = [];
  const tri = (a, b, c) => {
    pos.push(...a, ...b, ...c);
    uv.push(a[0] * 0.14, a[2] * 0.14, b[0] * 0.14, b[2] * 0.14, c[0] * 0.14, c[2] * 0.14);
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
  const geo = new T.BufferGeometry();
  geo.setAttribute('position', new T.Float32BufferAttribute(pos, 3));
  geo.setAttribute('uv', new T.Float32BufferAttribute(uv, 2));
  geo.computeVertexNormals();
  const m = new T.Mesh(geo, mat);
  m.castShadow = m.receiveShadow = true;
  return m;
}

// =========================================================================
// 3. SPASSKAYA CHURCH (id 161547511), POLISH CHURCH (121410043) & EPIPHANY CATHEDRAL (121410047)
//    Matched directly to spasskaya_church_real.png & lower_embank_east_real.png!
// =========================================================================
function buildChurches(group, terr, solids) {
  const white = pbrMat('plastered_wall_04', { color: 0xf4f3ee, repX: 3, repY: 2.5, normalScale: 0.60, roughness: 0.66 });
  const green = pbrMat('corrugated_iron', { color: 0x205244, repX: 3, repY: 3, normalScale: 0.72, roughness: 0.44, metalness: 0.34, envMapIntensity: 1.3, side: T.DoubleSide });
  const brick = pbrMat('red_brick', { color: 0x9e4b3c, repX: 4, repY: 3, normalScale: 0.92, roughness: 0.80 });
  const terra = pbrMat('red_brick', { color: 0xb85234, repX: 4, repY: 0.5, normalScale: 0.75, roughness: 0.70 });
  const gold = new T.MeshStandardMaterial({ color: 0xe8bc42, roughness: 0.14, metalness: 0.96, envMapIntensity: 2.2 });
  const archWin = new T.MeshStandardMaterial({ color: 0x283a4a, roughness: 0.18, metalness: 0.55, emissive: WINTER ? 0xffbb55 : 0x000000, emissiveIntensity: WINTER ? 0.45 : 0 });

  // Spasskaya Church (+296, +454): crisp white walls + emerald-green hip roof & tent bell tower + gold cupola!
  {
    const cx = 296, cy = 454, h0 = terr.at(cx, cy);
    const g = new T.Group(); g.position.set(cx, h0, -cy); g.rotation.y = 0.08;
    const nave = new T.Mesh(new T.BoxGeometry(13, 14.5, 22), white); nave.position.y = 5.25; nave.castShadow = true; g.add(nave);
    const trimBand = new T.Mesh(new T.BoxGeometry(13.5, 0.55, 22.5), green); trimBand.position.y = 12.2; g.add(trimBand);
    const rf = buildHipRoof(13.8, 22.8, 3.8, green); rf.position.y = 12.5; g.add(rf);
    const nCup = new T.Mesh(makeOnionDomeGeo(1.15, 1.8, 18), gold); nCup.position.set(0, 16.0, -2.0); g.add(nCup);
    // Arched Siberian Baroque windows along east/west nave walls
    for (const s of [-1, 1]) {
      for (const wz of [-6.5, -2.2, 2.2, 6.5]) {
        const w = new T.Mesh(new T.BoxGeometry(0.18, 2.4, 1.35), archWin); w.position.set(s * 6.55, 5.2, wz); g.add(w);
        const fr = new T.Mesh(new T.BoxGeometry(0.28, 0.35, 1.75), green); fr.position.set(s * 6.55, 6.55, wz); g.add(fr);
      }
    }
    const belfry = new T.Mesh(new T.CylinderGeometry(4.2, 4.6, 20.0, 8), white); belfry.position.set(0, 8.0, 12.5); belfry.castShadow = true; g.add(belfry);
    const bRing = new T.Mesh(new T.CylinderGeometry(4.45, 4.45, 0.55, 8), green); bRing.position.set(0, 17.8, 12.5); g.add(bRing);
    for (let k = 0; k < 4; k++) {
      const a = k * Math.PI / 2;
      const bw = new T.Mesh(new T.BoxGeometry(0.95, 2.6, 0.95), archWin);
      bw.position.set(Math.cos(a) * 3.9, 14.2, 12.5 + Math.sin(a) * 3.9);
      g.add(bw);
    }
    const tent = new T.Mesh(new T.ConeGeometry(4.3, 12.5, 8), green); tent.position.set(0, 24.2, 12.5); tent.castShadow = true; g.add(tent);
    const bCup = new T.Mesh(makeOnionDomeGeo(0.95, 1.6, 18), gold); bCup.position.set(0, 30.2, 12.5); g.add(bCup);
    const cross = new T.Mesh(new T.CylinderGeometry(0.09, 0.09, 3.6, 6), gold); cross.position.set(0, 33.4, 12.5); g.add(cross);
    const crossH = new T.Mesh(new T.BoxGeometry(1.4, 0.14, 0.14), gold); crossH.position.set(0, 34.0, 12.5); g.add(crossH);
    const crossS = new T.Mesh(new T.BoxGeometry(0.85, 0.10, 0.10), gold); crossS.rotation.z = 0.45; crossS.position.set(0, 32.8, 12.5); g.add(crossS);
    group.add(g);
    solids.push([[cx - 8, cy - 14], [cx + 8, cy - 14], [cx + 8, cy + 16], [cx - 8, cy + 16]]);
  }

  // Polish Roman Catholic Church (+379, +379): real scanned red-brick Neo-Gothic twin pointed spires!
  {
    const cx = 379, cy = 379, h0 = terr.at(cx, cy);
    const g = new T.Group(); g.position.set(cx, h0, -cy); g.rotation.y = 0.08;
    const nave = new T.Mesh(new T.BoxGeometry(15, 16.5, 32), brick); nave.position.y = 8.25; nave.castShadow = true; g.add(nave);
    const roofG = buildHipRoof(15.6, 32.6, 5.4, green); roofG.position.y = 16.5; g.add(roofG);
    for (const sx of [-5.2, 5.2]) {
      const tw = new T.Mesh(new T.BoxGeometry(4.4, 24.0, 4.4), brick); tw.position.set(sx, 12.0, 15.0); tw.castShadow = true; g.add(tw);
      const sp = new T.Mesh(new T.ConeGeometry(2.8, 14.5, 4), green); sp.rotation.y = Math.PI / 4; sp.position.set(sx, 31.2, 15.0); sp.castShadow = true; g.add(sp);
      const cr = new T.Mesh(new T.CylinderGeometry(0.06, 0.06, 2.4, 6), gold); cr.position.set(sx, 39.2, 15.0); g.add(cr);
    }
    const rose = new T.Mesh(new T.CircleGeometry(2.3, 24), new T.MeshStandardMaterial({ color: 0x354d6b, roughness: 0.18, metalness: 0.45, emissive: WINTER ? 0xffbb55 : 0x000000, emissiveIntensity: WINTER ? 0.6 : 0 }));
    rose.position.set(0, 11.5, 16.12); g.add(rose);
    const roseRim = new T.Mesh(new T.TorusGeometry(2.35, 0.22, 8, 24), brick);
    roseRim.position.set(0, 11.5, 16.12); g.add(roseRim);
    group.add(g);
    solids.push([[cx - 9, cy - 17], [cx + 9, cy - 17], [cx + 9, cy + 17], [cx - 9, cy + 17]]);
  }

  // Epiphany Cathedral (+396, +573): white Siberian Baroque + terracotta trim/pilasters + 5 sculpted gleaming gold onion domes!
  {
    const cx = 396, cy = 573, h0 = terr.at(cx, cy);
    const g = new T.Group(); g.position.set(cx, h0, -cy); g.rotation.y = -0.18;
    const base = new T.Mesh(new T.BoxGeometry(20, 13.0, 28), white); base.position.y = 4.5; base.castShadow = true; g.add(base);
    const oct = new T.Mesh(new T.CylinderGeometry(8.5, 9.2, 9.5, 8), white); oct.position.set(0, 15.5, 0); oct.castShadow = true; g.add(oct);
    // Terracotta-red horizontal Baroque trim bands matching lower_embank_east_real.png!
    const trim1 = new T.Mesh(new T.BoxGeometry(20.6, 0.75, 28.6), terra); trim1.position.y = 10.8; g.add(trim1);
    const trim2 = new T.Mesh(new T.CylinderGeometry(8.9, 8.9, 0.75, 8), terra); trim2.position.y = 19.8; g.add(trim2);
    // Vertical terracotta pilasters & arched window frames around all sides
    for (const [px, pz] of [[-10.1, -14.1], [10.1, -14.1], [-10.1, 14.1], [10.1, 14.1], [-10.1, 0], [10.1, 0]]) {
      const pil = new T.Mesh(new T.BoxGeometry(0.65, 11.2, 0.65), terra);
      pil.position.set(px, 5.4, pz); g.add(pil);
    }
    for (const s of [-1, 1]) {
      for (const wz of [-8.5, -3.5, 3.5, 8.5]) {
        const w = new T.Mesh(new T.BoxGeometry(0.22, 2.8, 1.45), archWin); w.position.set(s * 10.06, 5.8, wz); g.add(w);
        const cap = new T.Mesh(new T.BoxGeometry(0.38, 0.45, 2.0), terra); cap.position.set(s * 10.10, 7.35, wz); g.add(cap);
      }
      for (const wx of [-5.5, 0, 5.5]) {
        const w = new T.Mesh(new T.BoxGeometry(1.45, 2.8, 0.22), archWin); w.position.set(wx, 5.8, s * 14.06); g.add(w);
        const cap = new T.Mesh(new T.BoxGeometry(2.0, 0.45, 0.38), terra); cap.position.set(wx, 7.35, s * 14.10); g.add(cap);
      }
    }
    // Bright gleaming gold central onion dome & 4 corner onion cupolas (LatheGeometry)
    const cDrum = new T.Mesh(new T.CylinderGeometry(2.4, 2.4, 4.5, 14), white); cDrum.position.set(0, 22.5, 0); g.add(cDrum);
    const cDome = new T.Mesh(makeOnionDomeGeo(3.0, 4.8, 28), gold); cDome.position.set(0, 24.4, 0); g.add(cDome);
    const cCross = new T.Mesh(new T.CylinderGeometry(0.1, 0.1, 3.8, 6), gold); cCross.position.set(0, 31.0, 0); g.add(cCross);
    const cCrossH = new T.Mesh(new T.BoxGeometry(1.5, 0.14, 0.14), gold); cCrossH.position.set(0, 31.7, 0); g.add(cCrossH);
    const miniDomeGeo = makeOnionDomeGeo(1.55, 2.6, 20);
    for (const [dx, dz] of [[-7, -9], [7, -9], [-7, 9], [7, 9]]) {
      const dr = new T.Mesh(new T.CylinderGeometry(1.05, 1.05, 2.2, 10), white); dr.position.set(dx, 12.2, dz); g.add(dr);
      const dm = new T.Mesh(miniDomeGeo, gold); dm.position.set(dx, 13.1, dz); g.add(dm);
      const cr = new T.Mesh(new T.CylinderGeometry(0.06, 0.06, 2.0, 6), gold); cr.position.set(dx, 16.6, dz); g.add(cr);
    }
    group.add(g);
    solids.push([[cx - 12, cy - 16], [cx + 12, cy - 16], [cx + 12, cy + 16], [cx - 12, cy + 16]]);
  }
}

// =========================================================================
// 4. KIROV SQUARE CENTRAL FOUNTAIN / WINTER CHRISTMAS TREE + 5-GLOBE LAMPS
//    & FOUNDERS OF IRKUTSK MONUMENT (Якову Похабову, lower_embank_river_real.png!)
// =========================================================================
function buildSquareAndMemorials(group, terr, solids) {
  // Kirov Square Center (+259, +92)
  {
    const cx = 259, cy = 92, h0 = terr.at(cx, cy);
    const gran = pbrMat('gravel_concrete', { color: 0xb8bab5, repX: 3, repY: 1, normalScale: 0.78, roughness: 0.68 });
    const plazaMat = pbrMat('square_brick_paving', { color: 0xb4b6b0, repX: 12, repY: 12, normalScale: 0.72, roughness: 0.80 });
    const plaza = new T.Mesh(new T.CylinderGeometry(28, 28, 0.28, 36), plazaMat);
    plaza.position.set(cx, h0 + 0.14, -cy); plaza.receiveShadow = true; group.add(plaza);

    if (!WINTER) {
      // Multi-tier granite fountain basin with shimmering reflective water pool & spray jets
      const rim = new T.Mesh(new T.CylinderGeometry(9.2, 9.6, 1.15, 32), gran); rim.position.set(cx, h0 + 0.65, -cy); group.add(rim);
      const pool = new T.Mesh(new T.CylinderGeometry(8.5, 8.5, 0.2, 28), new T.MeshStandardMaterial({ color: 0x1d758f, roughness: 0.06, metalness: 0.78, envMapIntensity: 1.9 })); pool.position.set(cx, h0 + 1.18, -cy); group.add(pool);
      const bowl = new T.Mesh(new T.CylinderGeometry(2.8, 1.4, 2.2, 18), gran); bowl.position.set(cx, h0 + 2.1, -cy); group.add(bowl);
      const jet = new T.Mesh(new T.ConeGeometry(1.1, 4.4, 14), new T.MeshStandardMaterial({ color: 0xe3f6ff, transparent: true, opacity: 0.65, roughness: 0.15 })); jet.position.set(cx, h0 + 4.9, -cy); group.add(jet);
    } else {
      // Iconic giant illuminated Kirov Square Siberian Christmas Tree (rich green spruce, NOSNOW!)
      const spruceTex = loadTex('tex/leaf_spruce.webp', true, 4, 2);
      const treeMat = new T.MeshStandardMaterial({
        map: spruceTex, color: 0x266242, roughness: 0.85, side: T.DoubleSide,
        emissive: 0x102a1c, emissiveIntensity: 0.45,
      });
      treeMat.defines = { ...treeMat.defines, NOSNOW: '' };
      const tiers = [
        [6.6, 7.6, 4.8],
        [5.6, 7.0, 8.6],
        [4.5, 6.2, 12.2],
        [3.3, 5.4, 15.6],
        [2.0, 4.6, 18.8],
      ];
      for (const [r, h, y] of tiers) {
        const tier = new T.Mesh(new T.ConeGeometry(r, h, 18), treeMat);
        tier.position.set(cx, h0 + y, -cy);
        tier.castShadow = true;
        group.add(tier);
      }
      const star = new T.Mesh(new T.OctahedronGeometry(1.15, 0), new T.MeshStandardMaterial({ color: 0xfff090, emissive: 0xffc030, emissiveIntensity: 3.4 }));
      star.position.set(cx, h0 + 21.8, -cy); group.add(star);
      const ringCols = [0x45e8ff, 0x38d975, 0xffaa33];
      for (let k = 0; k < 6; k++) {
        const y = h0 + 3.0 + k * 3.0, r = 5.9 - k * 0.88;
        const ring = new T.Mesh(new T.TorusGeometry(r, 0.14, 8, 28), new T.MeshStandardMaterial({ color: ringCols[k % 3], emissive: ringCols[k % 3], emissiveIntensity: 2.4 }));
        ring.rotation.x = Math.PI / 2; ring.position.set(cx, y, -cy); group.add(ring);
      }
    }
    solids.push([[cx - 9.5, cy - 9.5], [cx + 9.5, cy - 9.5], [cx + 9.5, cy + 9.5], [cx - 9.5, cy + 9.5]]);

    // Ornate 5-globe black cast-iron candelabra lampposts around Kirov Square!
    const dark = new T.MeshStandardMaterial({ color: 0x1e2226, roughness: 0.36, metalness: 0.80, envMapIntensity: 1.4 });
    const bulbM = new T.MeshStandardMaterial({ color: WINTER ? 0xfff0c8 : 0xf4f2e8, emissive: WINTER ? 0xffbb55 : 0x000000, emissiveIntensity: WINTER ? 2.8 : 0 });
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      const lx = cx + Math.cos(a) * 24, ly = cy + Math.sin(a) * 24;
      const lh = terr.at(lx, ly);
      const pole = new T.Mesh(new T.CylinderGeometry(0.10, 0.16, 6.2, 8), dark); pole.position.set(lx, lh + 3.1, -ly); group.add(pole);
      for (let j = 0; j < 5; j++) {
        const ga = (j / 5) * Math.PI * 2;
        const b = new T.Mesh(new T.SphereGeometry(0.28, 10, 8), bulbM);
        b.position.set(lx + Math.cos(ga) * (j === 0 ? 0 : 0.62), lh + 6.3 + (j === 0 ? 0.35 : 0), -(ly + Math.sin(ga) * (j === 0 ? 0 : 0.62)));
        group.add(b);
      }
    }
  }

  // Founders of Irkutsk Monument (Якову Похабову, lower_embank_river_real.png!) on Lower Embankment
  {
    const x = 335, y = 668, h0 = terr.at(x, y);
    const g = new T.Group(); g.position.set(x, h0, -y); g.rotation.y = -0.35;
    const redGran = pbrMat('road_stone', { color: 0x7b4036, repX: 2, repY: 2, normalScale: 0.72, roughness: 0.35, metalness: 0.12, envMapIntensity: 1.3 });
    const bronze = new T.MeshStandardMaterial({ color: 0x3b4036, roughness: 0.34, metalness: 0.82, envMapIntensity: 1.6 });
    const base = new T.Mesh(new T.BoxGeometry(6.8, 0.65, 6.8), redGran); base.position.y = 0.32; g.add(base);
    const ped = new T.Mesh(new T.CylinderGeometry(1.55, 2.25, 5.2, 4), redGran); ped.rotation.y = Math.PI / 4; ped.position.y = 3.2; ped.castShadow = true; g.add(ped);
    const fig = new T.Mesh(makeStatueGeo(4.2, 20), bronze); fig.position.y = 5.8; fig.castShadow = true; g.add(fig);
    const spear = new T.Mesh(new T.CylinderGeometry(0.04, 0.04, 4.9, 6), bronze); spear.position.set(0.75, 8.2, 0.35); g.add(spear);
    group.add(g);
    solids.push([[x - 3.6, y - 3.6], [x + 3.6, y - 3.6], [x + 3.6, y + 3.6], [x - 3.6, y + 3.6]]);
  }
}

// =========================================================================
// MAIN KIROV BUILDER
// =========================================================================
export function buildKirovCity(ctx) {
  const { terr, W, group, sign } = ctx;
  const solids = [];
  const hBank = (W.water_h != null ? W.water_h + 3.6 : terr.at(259, 92));
  const hWater = (W.water_h != null ? W.water_h : hBank - 3.6);

  // 1) Lower Embankment (ornate teal-grey cast-iron balustrade + stone piers + triple-globe lamps!)
  const emb = buildGraniteEmbankment(ctx, W, hBank, hWater, { style: 'iron' });
  solids.push(...emb.solids);

  // 2) Kirov Square landmarks
  buildSeryDom(group, terr.at(230, 357), solids);
  buildAngaraHotel(group, terr.at(348, 94), solids, sign);
  buildChurches(group, terr, solids);
  buildSquareAndMemorials(group, terr, solids);

  const people = [
    [248, 96, 0.2, 'man', 'idleM'],
    [268, 86, -1.8, 'lady', 'talkF'],
    [262, 118, 1.5, 'man', 'phoneM'],
    [325, 658, -0.4, 'lady', 'listenF'],
    [340, 656, 2.2, 'man', 'talkM'],
  ];

  return { solids, beds: [], people, school: null, mast: () => [0, 0, 0] };
}

export function buildKirovSigns(W, terr, sign) {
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
  {
    const h = post(252, 62, 3.6);
    put(sign('СКВЕР ИМ. КИРОВА', { w: 512, h: 128, bg: '#164c8c', fg: '#f4f6f4', font: '700 44px Oswald,Arial,sans-serif', sub: 'ИРКУТСК · ЦЕНТР' }), 2.8, 0.75, 252, h + 3.1, 62, 0.0, 0.14);
  }
  {
    const h = post(195, -52, 4.0);
    put(sign('↓ БУЛЬВАР ГАГАРИНА · АНГАРА', { w: 512, h: 128, bg: '#1a529e', fg: '#ffd452', font: '700 32px Oswald,Arial,sans-serif' }), 3.2, 0.8, 195, h + 3.4, -52, Math.PI, 0.25);
  }
  void W;
  return { group: G, lamps: [], lod() {} };
}
