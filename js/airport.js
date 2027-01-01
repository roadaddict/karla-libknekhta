// Hand-crafted hyper-realistic Irkutsk Airport (IKT):
// Built directly from calibrated October 2026 Yandex Panoramas + real OSM footprints.
// - Domestic Terminal (ul. Shiryamova 13B): curved reflective blue-silver curtain wall, navy east tower w/ lattice crown & VIP sign, roof "АЭРОПОРТ"
// - International Terminal (ul. Shiryamova 13): cobalt blue Stalinist facade, white pilasters/cornices/arched niches/medallions, sky-blue portico, roof "AIRPORT"
// - Azimut Hotel (ul. Shiryamova 10A) + Annex (10B): sky-blue pier, bowed reflective glass wall, white stair pier, curved east tower, roof "azimut"
// - Domestic Arrivals pavilion, Airport Administration, ATC Tower
// - Airport Square: paved pedestrian plazas, railings, high-mast 6-lamp floodlights, booths & barriers, bus shelter, crosswalks, parked cars, road signs
// - Airfield Apron: yellow taxiway lead-ins, perimeter fence, Lathe-profiled swept-wing A320/B737 airliners (S7, Aeroflot, Angara, IrAero) + airstairs/tugs

import * as T from 'three';
import { WINTER } from './core.js';

export const AIRPORT_HAND = new Set([
  '81548543',   // Domestic Terminal (13B)
  '131684694',  // International Terminal (13)
  '1365537546', // Azimut Hotel (10A)
  '1365537547', // Azimut Annex (10B)
  '1414901460', // Domestic Arrivals pavilion
  '133133951',  // Airport Administration (13A)
]);

// Clean west->east Shiryamova carriageway segments for Airport traffic
export function airportMap(W) {
  W.lanes = W.lanes || {};
  W.lanes.kl = [];
  W.lanes.kn = [];
  W.lanes.main = [
    [-250, 90], [-180, 88], [-125, 86], [-60, 83], [15, 86],
    [85, 92], [150, 100], [225, 105], [300, 118], [380, 132],
  ];
  W.lanes.sv = [
    [-240, 94], [-140, 92], [-40, 88], [50, 92], [140, 104], [240, 110],
  ];
  // Remove random parked cars that overlap hero terminal drop-off lanes
  if (W.cars) {
    W.cars = W.cars.filter(([x, y]) => {
      if (y > 46 && y < 118 && x > -50 && x < 270) return false;
      return true;
    });
  }
  // Keep trees off the terminal apron, plazas & drop-off lanes
  if (W.trees) {
    W.trees = W.trees.filter(([x, y]) => {
      if (x > -60 && x < 275 && y > 44 && y < 122) return false;
      if (x > -135 && x < 315 && y > -155 && y < 22) return false;
      return true;
    });
    // Iconic blue spruces & autumn birches framing Airport Square parking & east side
    W.trees.push(
      [182, 146, 7, 1.08], [196, 152, 7, 1.18], [212, 150, 1, 0.96],
      [142, 142, 7, 0.95], [122, 146, 1, 0.92], [164, 152, 0, 1.02],
      [252, 142, 7, 1.10], [262, 155, 1, 0.98], [-56, 116, 7, 0.92],
      [-72, 116, 1, 0.88], [10, 136, 7, 0.88], [108, 138, 1, 0.90],
      [-105, 114, 1, 0.95], [-140, 112, 7, 0.96],
    );
  }
}

export function airportTerr(terr) {
  const n = terr.n, f = terr.f, x0 = terr.x0, s = terr.s;
  const sample = [];
  for (const [x, y] of [[32, 30], [193, 58], [60, 130], [56, 77], [220, 95], [100, -40]]) {
    sample.push(terr.at(x, y));
  }
  sample.sort((a, b) => a - b);
  const baseH = sample[sample.length >> 1];
  for (let j = 0; j < n; j++) {
    const y = x0 + j * s;
    if (y < -260 || y > 210) continue;
    for (let i = 0; i < n; i++) {
      const x = x0 + i * s;
      if (x < -160 || x > 320) continue;
      const dx = Math.max(0, Math.max(-110 - x, x - 270));
      const dy = Math.max(0, Math.max(-210 - y, y - 145));
      const d = Math.hypot(dx, dy);
      if (d < 45) {
        const w = 1 - Math.max(0, Math.min(1, d / 45));
        const sm = w * w * (3 - 2 * w);
        f[j * n + i] = f[j * n + i] * (1 - sm) + baseH * sm;
      }
    }
  }
  terr.tex.needsUpdate = true;
}

export function airportDeck(terr) {
  void terr;
}

export function airportGarlands(terr) {
  return [
    { tree: [182, 146, 8.2, 2.4] },
    { tree: [196, 152, 8.8, 2.6] },
    { line: [[-12, 50, terr.at(-12, 50) + 9.2], [72, 54, terr.at(72, 54) + 9.2], 0.8, 42] },
    { line: [[148, 78, terr.at(148, 78) + 9.5], [228, 84, terr.at(228, 84) + 9.5], 0.8, 44] },
  ];
}

// =========================================================================
// HELPERS: Sign meshes, 3D rooftop letters, glossy reflective curtain glass
// =========================================================================
function seeded(s) {
  let a = s >>> 0;
  return () => {
    a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Three.js world (x, h, -y): PlaneGeometry default normal is +Z (SOUTH).
// rotation.y = ang        -> faces local -v (SOUTH, e.g. Azimut Hotel facing square)
// rotation.y = PI + ang   -> faces local +v (NORTH, e.g. Terminals facing square)
// rotation.y = ang - PI/2 -> faces local -u (WEST, e.g. Domestic west gable)
function makeSignMesh(group, signFn, text, opts, w, h, x, hh, y, yawY, em = 0, tr = false, dbl = false) {
  const tex = signFn(text, opts);
  const m = new T.MeshStandardMaterial({
    map: tex,
    transparent: tr,
    roughness: 0.42,
    metalness: 0.06,
    emissive: em ? 0xffffff : 0x000000,
    emissiveMap: em ? tex : null,
    emissiveIntensity: em,
    alphaTest: tr ? 0.12 : 0,
    side: dbl ? T.DoubleSide : T.FrontSide,
  });
  m.defines = { ...m.defines, NOSNOW: '' };
  const mesh = new T.Mesh(new T.PlaneGeometry(w, h), m);
  mesh.position.set(x, hh, -y);
  mesh.rotation.y = yawY;
  mesh.castShadow = false;
  mesh.receiveShadow = true;
  group.add(mesh);
  return mesh;
}

// 3D-extruded-feel rooftop cutout letters (front + subtle dark side shadow backplate)
function makeRoofLetters(group, signFn, text, fg, w, h, x, hh, y, yawY, em = 0.25, stroke = 'rgba(235,240,248,0.85)') {
  const tex = signFn('', {
    w: 1024, h: 192, bg: null,
    draw: (c, W, H) => {
      c.clearRect(0, 0, W, H);
      c.font = '800 138px "Oswald","Arial Narrow",Arial,sans-serif';
      c.textAlign = 'center';
      c.textBaseline = 'middle';
      c.lineWidth = 11;
      c.strokeStyle = stroke;
      c.strokeText(text, W / 2, H / 2 + 4);
      c.fillStyle = fg;
      c.fillText(text, W / 2, H / 2 + 4);
    },
  });
  return makeSignMesh(group, () => tex, '', {}, w, h, x, hh, y, yawY, WINTER ? 1.55 : em, true, false);
}

// True glossy architectural curtain-wall glass (replaces broken matte city.js F.GLASS!)
function makeGlassMaterial(opts = {}) {
  const {
    cols = 12,
    rows = 7,
    tintTop = '#7da3be',
    tintMid = '#4c718c',
    tintBot = '#284052',
    mullion = '#b4bec4',
    mullionW = 4,
    seed = 42,
    roughness = 0.08,
    metalness = 0.78,
    envMapIntensity = 1.9,
    darkMode = false,
    repeatX = 1,
    repeatY = 1,
    warmLit = 0.42,
    side = T.FrontSide,
    spandrelRows = true,
  } = opts;

  const CW = 1024, CH = 512;
  const c = document.createElement('canvas');
  c.width = CW; c.height = CH;
  const ctx = c.getContext('2d');
  const rng = seeded(seed);

  // Reflected sky + cloud gradient across the curtain wall
  const grad = ctx.createLinearGradient(0, 0, 0, CH);
  if (darkMode) {
    grad.addColorStop(0, '#2a4358');
    grad.addColorStop(0.5, '#192b3b');
    grad.addColorStop(1, '#0f1a24');
  } else {
    grad.addColorStop(0, tintTop);
    grad.addColorStop(0.42, tintMid);
    grad.addColorStop(1, tintBot);
  }
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, CW, CH);

  // Soft reflected cloud streaks so vertical glass catches realistic sky depth
  for (let i = 0; i < 18; i++) {
    const cx = rng() * CW, cy = rng() * CH * 0.65;
    const rx = 80 + rng() * 200, ry = 18 + rng() * 48;
    const g = ctx.createRadialGradient(cx, cy, 4, cx, cy, rx);
    g.addColorStop(0, darkMode ? 'rgba(130,165,195,0.14)' : 'rgba(235,244,252,0.28)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.save();
    ctx.translate(cx, cy);
    ctx.scale(1, ry / rx);
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.arc(0, 0, rx, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
  }

  // Subtle reflected building silhouette tint (e.g. Azimut Hotel reflected in Domestic Terminal!)
  if (!darkMode && opts.reflectAzimut) {
    ctx.save();
    ctx.globalAlpha = 0.22;
    ctx.fillStyle = '#5ab0e0';
    ctx.fillRect(CW * 0.26, CH * 0.14, CW * 0.16, CH * 0.86);
    ctx.fillStyle = '#d8e8f2';
    ctx.fillRect(CW * 0.31, CH * 0.12, CW * 0.08, CH * 0.88);
    ctx.fillStyle = '#1b4782';
    ctx.fillRect(CW * 0.24, CH * 0.14, CW * 0.025, CH * 0.86);
    ctx.restore();
  }

  // Individual glass pane variation (slight oil-canning & interior blinds)
  const pw = CW / cols, ph = CH / rows;
  const emC = WINTER ? document.createElement('canvas') : null;
  let emCtx = null;
  if (emC) {
    emC.width = CW; emC.height = CH;
    emCtx = emC.getContext('2d');
    emCtx.fillStyle = '#000';
    emCtx.fillRect(0, 0, CW, CH);
  }

  for (let r = 0; r < rows; r++) {
    for (let col = 0; col < cols; col++) {
      const px = col * pw, py = r * ph;
      const v = (rng() - 0.5) * 0.12;
      ctx.fillStyle = v > 0 ? `rgba(220,238,250,${v})` : `rgba(8,20,34,${-v * 1.4})`;
      ctx.fillRect(px, py, pw, ph);
      // Horizontal floor-slab spandrel shadow band near bottom of each row
      if (spandrelRows && r > 0 && r % 2 === 1 && !darkMode) {
        ctx.fillStyle = 'rgba(18,34,48,0.22)';
        ctx.fillRect(px, py + ph * 0.72, pw, ph * 0.28);
      }
      // Subtle diagonal specular glint on occasional panes
      if (rng() > 0.72) {
        const lg = ctx.createLinearGradient(px, py, px + pw, py + ph);
        lg.addColorStop(0, 'rgba(255,255,255,0)');
        lg.addColorStop(0.5, 'rgba(230,244,255,0.14)');
        lg.addColorStop(1, 'rgba(255,255,255,0)');
        ctx.fillStyle = lg;
        ctx.fillRect(px, py, pw, ph);
      }
      // Winter warm/cool interior lighting
      if (emCtx && rng() < warmLit) {
        const cool = rng() > 0.58;
        const br = 0.55 + rng() * 0.45;
        emCtx.fillStyle = cool
          ? `rgba(${Math.round(195 * br)},${Math.round(220 * br)},${Math.round(255 * br)},1)`
          : `rgba(${Math.round(255 * br)},${Math.round(195 * br)},${Math.round(115 * br)},1)`;
        emCtx.fillRect(px + mullionW, py + mullionW, pw - mullionW * 2, ph - mullionW * 2);
      }
    }
  }

  // Crisp aluminum mullions & transoms
  ctx.fillStyle = mullion;
  for (let col = 0; col <= cols; col++) {
    const x = Math.round(col * pw) - Math.floor(mullionW / 2);
    ctx.fillRect(x, 0, mullionW, CH);
  }
  for (let r = 0; r <= rows; r++) {
    const y = Math.round(r * ph) - Math.floor(mullionW / 2);
    ctx.fillRect(0, y, CW, mullionW);
  }
  // Darker hairline inner gasket shadow
  ctx.fillStyle = 'rgba(10,16,22,0.5)';
  for (let col = 0; col < cols; col++) ctx.fillRect(Math.round((col + 1) * pw) - mullionW / 2 - 1, 0, 1, CH);

  const tex = new T.CanvasTexture(c);
  tex.colorSpace = T.SRGBColorSpace;
  tex.anisotropy = 8;
  if (repeatX > 1 || repeatY > 1) {
    tex.wrapS = tex.wrapT = T.RepeatWrapping;
    tex.repeat.set(repeatX, repeatY);
  }
  let emTex = null;
  if (emC) {
    emTex = new T.CanvasTexture(emC);
    emTex.colorSpace = T.SRGBColorSpace;
    if (repeatX > 1 || repeatY > 1) {
      emTex.wrapS = emTex.wrapT = T.RepeatWrapping;
      emTex.repeat.set(repeatX, repeatY);
    }
  }

  const mat = new T.MeshStandardMaterial({
    map: tex,
    roughness: WINTER ? 0.14 : roughness,
    metalness: WINTER ? 0.55 : metalness,
    envMapIntensity,
    emissive: WINTER ? 0xffffff : 0x000000,
    emissiveMap: emTex,
    emissiveIntensity: WINTER ? 0.92 : 0,
    side,
  });
  mat.defines = { ...mat.defines, NOSNOW: '' };
  return mat;
}

// Helper: build a smooth curved ribbon strip mesh in Three.js world space (x, h, -y)
// pts: array of [x, y, h0, h1, u]
function buildRibbonMesh(group, pts, mat, flipWinding = false, castShadow = false) {
  const pos = [];
  const uv = [];
  const idx = [];
  for (let i = 0; i < pts.length; i++) {
    const [x, y, h0, h1, u] = pts[i];
    pos.push(x, h0, -y);
    uv.push(u, 0);
    pos.push(x, h1, -y);
    uv.push(u, 1);
  }
  for (let i = 0; i < pts.length - 1; i++) {
    const a = i * 2, b = a + 1, c = a + 2, d = a + 3;
    if (flipWinding) {
      idx.push(a, b, c, b, d, c);
    } else {
      idx.push(a, c, b, b, c, d);
    }
  }
  const g = new T.BufferGeometry();
  g.setAttribute('position', new T.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new T.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  const m = new T.Mesh(g, mat);
  m.castShadow = castShadow;
  m.receiveShadow = true;
  group.add(m);
  return m;
}

// Tiled concrete/granite pedestrian plaza slab in world coords (x, h, -y)
let _plazaTex = null;
function getPlazaTexture() {
  if (_plazaTex) return _plazaTex;
  const c = document.createElement('canvas');
  c.width = 256; c.height = 256;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#8b8f92';
  ctx.fillRect(0, 0, 256, 256);
  const rng = seeded(909);
  for (let y = 0; y < 8; y++) {
    for (let x = 0; x < 8; x++) {
      const sh = 128 + Math.floor((rng() - 0.5) * 18);
      ctx.fillStyle = `rgb(${sh},${sh + 2},${sh + 4})`;
      ctx.fillRect(x * 32 + 1, y * 32 + 1, 30, 30);
    }
  }
  ctx.strokeStyle = 'rgba(55,60,65,0.45)';
  ctx.lineWidth = 2;
  for (let i = 0; i <= 256; i += 32) {
    ctx.beginPath(); ctx.moveTo(i, 0); ctx.lineTo(i, 256); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(0, i); ctx.lineTo(256, i); ctx.stroke();
  }
  const t = new T.CanvasTexture(c);
  t.colorSpace = T.SRGBColorSpace;
  t.wrapS = t.wrapT = T.RepeatWrapping;
  t.anisotropy = 4;
  _plazaTex = t;
  return t;
}

function buildPlazaSlab(group, cx, cy, w, d, hTop, ang, colorHex, roughness = 0.88) {
  const tex = getPlazaTexture().clone();
  tex.needsUpdate = true;
  tex.repeat.set(Math.max(1, Math.round(w / 5)), Math.max(1, Math.round(d / 5)));
  const mat = new T.MeshStandardMaterial({
    color: colorHex,
    map: tex,
    roughness,
    metalness: 0.04,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -2,
  });
  const m = new T.Mesh(new T.BoxGeometry(w, 0.28, d), mat);
  m.position.set(cx, hTop - 0.10, -cy);
  m.rotation.y = ang;
  m.receiveShadow = true;
  group.add(m);
  return m;
}

// =========================================================================
// 1. DOMESTIC TERMINAL (ул. Ширямова, 13Б) — id 81548543
//    Matches domestic_front_real.png & shiryamova_west_real.png
// =========================================================================
function buildDomesticTerminal(ctx, h0, solids) {
  const { B0, quad, box, rod, lin, L, F, sign, group } = ctx;
  const B = B0(32, 30);

  const navy = lin('#153463');
  const navyDeep = lin('#0e2547');
  const silver = lin('#adb4b9');
  const silverDk = lin('#656d74');
  const roofCol = lin('#666d74');
  const plinth = lin('#545a60');
  const glassDarkFallback = lin('#152432');

  const ang = 0.048;
  const cx = 18, cy = 27;
  const ca = Math.cos(ang), sa = Math.sin(ang);
  const P = (u, v) => [cx + u * ca - v * sa, cy + u * sa + v * ca];

  const U0 = -57, U1 = 49, V0 = -24, V1 = 22;
  const H_BASE = h0;
  const H_CANOPY = h0 + 4.3;
  const H_TOP = h0 + 12.0;

  // Solid base plinth
  box(B, ...P(-4, -1), h0 - 0.8, H_BASE + 0.9, 106, 46, ang, L.GPL, plinth, 2.5);
  // Solid interior backing behind glass so shadows & light stay watertight
  box(B, ...P(-4, -2), H_BASE + 0.9, H_TOP - 0.4, 104, 42, ang, L.COMP, navyDeep, 3.0);

  // Curved reflective curtain-wall materials (true metallic specular glass!)
  const upperGlassMat = makeGlassMaterial({
    cols: 28, rows: 7, tintTop: '#8fb4cd', tintMid: '#5c819b', tintBot: '#2e495e',
    mullion: '#9ea8b0', mullionW: 3, seed: 101, roughness: 0.07, metalness: 0.82,
    envMapIntensity: 2.0, reflectAzimut: true, warmLit: 0.55, side: T.DoubleSide,
  });
  const lowerLobbyMat = makeGlassMaterial({
    cols: 22, rows: 2, darkMode: true, mullion: '#5a6268', mullionW: 4,
    seed: 102, roughness: 0.09, metalness: 0.72, envMapIntensity: 1.5, warmLit: 0.72, side: T.DoubleSide,
  });

  const NSEG = 18;
  const arcV = t => V1 + Math.sin(t * Math.PI) * 3.8;
  const arcH = t => H_TOP + Math.sin(t * Math.PI) * 1.7;
  const upperPts = [];
  const lowerPts = [];

  for (let i = 0; i <= NSEG; i++) {
    const t = i / NSEG;
    const u = U0 + (U1 - U0) * t;
    const v = arcV(t);
    const p = P(u, v + 0.12);
    const hT = arcH(t);
    upperPts.push([p[0], p[1], H_CANOPY + 0.65, hT - 0.72, t]);
    const lp = P(u, v - 0.45); // recessed lobby glass under canopy!
    lowerPts.push([lp[0], lp[1], H_BASE + 0.45, H_CANOPY - 0.05, t]);
  }
  buildRibbonMesh(group, upperPts, upperGlassMat, true, false);
  buildRibbonMesh(group, lowerPts, lowerLobbyMat, true, false);

  // Curved silver fascia, canopy, columns & roof deck
  const metalSilverMat = new T.MeshStandardMaterial({ color: 0xb0b7bc, roughness: 0.34, metalness: 0.65 });
  const fasciaPts = [];
  for (let i = 0; i <= NSEG; i++) {
    const t = i / NSEG, u = U0 + (U1 - U0) * t, v = arcV(t);
    const fp = P(u, v + 0.72);
    fasciaPts.push([fp[0], fp[1], arcH(t) - 0.75, arcH(t) + 0.42, t]);
  }
  buildRibbonMesh(group, fasciaPts, metalSilverMat, true, true);

  for (let i = 0; i < NSEG; i++) {
    const t0 = i / NSEG, t1 = (i + 1) / NSEG;
    const u0 = U0 + (U1 - U0) * t0, u1 = U0 + (U1 - U0) * t1;
    const v0 = arcV(t0), v1 = arcV(t1);
    const p0 = P(u0, v0), p1 = P(u1, v1);
    const hT0 = arcH(t0), hT1 = arcH(t1);

    // Roof deck sloping gently south
    const fp0 = P(u0, v0 + 0.72), fp1 = P(u1, v1 + 0.72);
    const bp0 = P(u0, V0), bp1 = P(u1, V0);
    quad(B, [fp1[0], hT1 + 0.42, fp1[1]], [fp0[0], hT0 + 0.42, fp0[1]], [bp0[0], H_TOP - 0.6, bp0[1]], [bp1[0], H_TOP - 0.6, bp1[1]], L.CORR, roofCol, 3.0);

    // Sleek overhanging silver drop-off canopy projecting 4.6m north
    const co = 4.6;
    const cp0 = P(u0, v0 + co), cp1 = P(u1, v1 + co);
    quad(B, [cp1[0], H_CANOPY, cp1[1]], [cp0[0], H_CANOPY, cp0[1]], [cp0[0], H_CANOPY + 0.62, cp0[1]], [cp1[0], H_CANOPY + 0.62, cp1[1]], L.COMP + F.METAL, silver, 2.2);
    quad(B, [p0[0], H_CANOPY + 0.62, p0[1]], [p1[0], H_CANOPY + 0.62, p1[1]], [cp1[0], H_CANOPY + 0.62, cp1[1]], [cp0[0], H_CANOPY + 0.62, cp0[1]], L.CORR, silverDk, 2.2);
    quad(B, [cp0[0], H_CANOPY, cp0[1]], [cp1[0], H_CANOPY, cp1[1]], [p1[0], H_CANOPY, p1[1]], [p0[0], H_CANOPY, p0[1]], L.COMP, silverDk, 2.2);

    // Slim brushed-silver support columns along canopy curb
    if (i % 2 === 0 || i === NSEG - 1) {
      const colP = P(u0 + 0.4, v0 + co - 0.55);
      box(B, colP[0], colP[1], h0 - 0.05, H_CANOPY + 0.05, 0.46, 0.46, ang, L.COMP, silver, 2.0);
    }
  }

  // West navy-blue composite gable wall ("2 Терминал / Внутренние авиалинии", shiryamova_west_real.png!)
  {
    const wp0 = P(U0, V0), wp1 = P(U0, V1);
    const navyWallMat = new T.MeshStandardMaterial({ color: 0x102d5c, roughness: 0.72, metalness: 0.08 });
    const gW = new T.PlaneGeometry(V1 - V0, H_TOP - h0 + 0.5);
    const mW = new T.Mesh(gW, navyWallMat);
    const wc = P(U0 - 0.08, (V0 + V1) / 2);
    mW.position.set(wc[0], h0 + (H_TOP - h0) / 2, -wc[1]);
    mW.rotation.y = ang - Math.PI / 2;
    mW.castShadow = mW.receiveShadow = true;
    group.add(mW);
    // Keep structural backing inside Buf for GI & shadows
    quad(B, [wp0[0], h0 - 0.5, wp0[1]], [wp1[0], h0 - 0.5, wp1[1]], [wp1[0], H_TOP, wp1[1]], [wp0[0], H_TOP - 0.6, wp0[1]], L.COMP + F.GRID, navy, 2.4);

    // Neat dark recessed square windows on west facade
    for (let row = 0; row < 2; row++) {
      for (let col = 0; col < 5; col++) {
        const vv = V0 + 8 + col * 6.5;
        const hh = h0 + 4.8 + row * 3.1;
        const p = P(U0 - 0.22, vv);
        box(B, p[0], p[1], hh, hh + 1.35, 0.16, 1.45, ang, L.COMP, glassDarkFallback, 1.0);
      }
    }
    // Silver fascia trim on west edge
    box(B, ...P(U0 - 0.3, -1), H_TOP - 0.6, H_TOP + 0.35, 0.72, 46.8, ang, L.COMP + F.METAL, silver, 2.0);
    // White-on-navy sign "2 Терминал / Внутренние авиалинии" facing WEST (ang - PI/2)
    const sp = P(U0 - 0.28, 3.5);
    makeSignMesh(group, sign, '', {
      w: 1024, h: 256, bg: null,
      draw: (c, W, H) => {
        c.clearRect(0, 0, W, H);
        c.fillStyle = '#eef4fb';
        c.font = '800 134px Oswald,Arial,sans-serif';
        c.textAlign = 'left';
        c.fillText('2', 26, 138);
        c.font = '600 32px Arial,sans-serif';
        c.fillText('Терминал', 22, 188);
        c.font = '700 54px Arial,sans-serif';
        c.fillText('Внутренние', 165, 108);
        c.fillText('авиалинии', 165, 168);
      },
    }, 22, 5.5, sp[0], h0 + 9.4, sp[1], ang - Math.PI / 2, WINTER ? 1.0 : 0.08, true);
  }

  // South (airside) facade facing parked aircraft
  {
    const sp0 = P(U0, V0), sp1 = P(U1, V0);
    quad(B, [sp0[0], h0 - 0.5, sp0[1]], [sp1[0], h0 - 0.5, sp1[1]], [sp1[0], H_TOP - 0.6, sp1[1]], [sp0[0], H_TOP - 0.6, sp0[1]], L.COMP + F.GRID, navyDeep, 2.4);
    const airGlassMat = makeGlassMaterial({
      cols: 20, rows: 3, tintTop: '#5e88a6', tintMid: '#375870', tintBot: '#1d3242',
      mullion: '#8e969d', mullionW: 3, seed: 104, warmLit: 0.5, side: T.DoubleSide,
    });
    const gp = P(-4, V0 - 0.14);
    const gm = new T.Mesh(new T.PlaneGeometry(U1 - U0 - 4, 6.2), airGlassMat);
    gm.position.set(gp[0], h0 + 7.2, -gp[1]);
    gm.rotation.y = ang;
    group.add(gm);
    // Boarding gate jet-bridge / canopy stubs
    for (const gu of [-32, -4, 24]) {
      const bp = P(gu, V0 - 3.5);
      box(B, bp[0], bp[1], h0, h0 + 4.6, 8.5, 7.0, ang, L.COMP, silver, 2.4);
      box(B, bp[0], bp[1], h0 + 1.0, h0 + 3.4, 5.0, 7.2, ang, L.COMP, glassDarkFallback, 1.8);
    }
  }

  // TALL NAVY-BLUE CURVED CORNER TOWER (east end — matches domestic_front_real.png left!)
  {
    const tx = 58.0, ty = 6.0;
    const tp = P(tx, ty);
    const H_TWR = h0 + 19.2;
    // Rich dark-navy main core mesh (visible from Domestic & Airport Square views)
    const navyCoreMat = new T.MeshStandardMaterial({ color: 0x183d70, roughness: 0.48, metalness: 0.25 });
    const core = new T.Mesh(new T.BoxGeometry(20.6, H_TWR - h0 + 0.6, 28.6), navyCoreMat);
    core.position.set(tp[0], h0 + (H_TWR - h0) / 2 - 0.1, -tp[1]);
    core.rotation.y = ang;
    core.castShadow = core.receiveShadow = true;
    group.add(core);
    box(B, tp[0], tp[1], h0 - 0.8, H_TWR, 20.2, 28.2, ang, L.COMP + F.GRID, navyDeep, 2.4);

    // Curved glossy silver-blue glass bow wrapping the north/east corner
    const twrGlassMat = makeGlassMaterial({
      cols: 6, rows: 9, tintTop: '#96b9d2', tintMid: '#5f849f', tintBot: '#2f495d',
      mullion: '#a4aeb5', mullionW: 3, seed: 108, roughness: 0.06, metalness: 0.84,
      envMapIntensity: 2.1, warmLit: 0.48, side: T.DoubleSide,
    });
    const RN = 10;
    const twrPts = [];
    const twrCrownPts = [];
    const rx = 10.7, ry = 14.2;
    for (let i = 0; i <= RN; i++) {
      const a = -0.35 + (i / RN) * 2.05;
      const q = P(tx + Math.cos(a) * rx, ty + 3 + Math.sin(a) * ry);
      twrPts.push([q[0], q[1], h0 + 4.1, H_TWR - 0.9, i / RN]);
      const c = P(tx + Math.cos(a) * (rx + 1.05), ty + 3 + Math.sin(a) * (ry + 1.05));
      twrCrownPts.push([c[0], c[1], H_TWR - 0.85, H_TWR + 0.55, i / RN]);
    }
    buildRibbonMesh(group, twrPts, twrGlassMat, true, false);
    buildRibbonMesh(group, twrCrownPts, metalSilverMat, true, true);

    // Open metallic lattice / brise-soleil crown parapet curving around tower top (matches panorama!)
    for (let i = 0; i < RN; i++) {
      const a0 = -0.35 + (i / RN) * 2.05, a1 = -0.35 + ((i + 1) / RN) * 2.05;
      const c0 = P(tx + Math.cos(a0) * (rx + 1.05), ty + 3 + Math.sin(a0) * (ry + 1.05));
      const c1 = P(tx + Math.cos(a1) * (rx + 1.05), ty + 3 + Math.sin(a1) * (ry + 1.05));
      rod(B, [c0[0], H_TWR + 1.25, c0[1]], [c1[0], H_TWR + 1.25, c1[1]], 0.055, L.CORR + F.METAL, silver, 4);
      rod(B, [c0[0], H_TWR + 0.55, c0[1]], [c0[0], H_TWR + 1.25, c0[1]], 0.045, L.CORR + F.METAL, silver, 4);
    }

    // Two neat columns of dark recessed square stair windows on the navy north face
    for (let r = 0; r < 6; r++) {
      for (const du of [-5.8, -1.8]) {
        const wp = P(tx + du, ty + 14.55);
        box(B, wp[0], wp[1], h0 + 5.8 + r * 2.05, h0 + 6.9 + r * 2.05, 1.1, 0.30, ang, L.COMP, glassDarkFallback, 1.0);
      }
    }
    // Tower roof antenna mast
    const mp = P(tx, ty + 8);
    rod(B, [mp[0], H_TWR, mp[1]], [mp[0], H_TWR + 4.8, mp[1]], 0.09, L.CORR + F.METAL, silver, 6);

    // "VIP" bold sign on north-east curved glass mezzanine — facing NORTH (Math.PI + ang)!
    const vp = P(tx + 2.4, ty + 17.6);
    makeRoofLetters(group, sign, 'VIP', '#1a3f88', 5.2, 1.7, vp[0], h0 + 4.9, vp[1], Math.PI + ang + 0.14, 0.25, 'rgba(230,238,248,0.85)');
  }

  // Raised rooftop sign "АЭРОПОРТ" facing NORTH (Math.PI + ang)
  {
    const rp = P(12, V1 + 4.0);
    makeRoofLetters(group, sign, 'АЭРОПОРТ', '#1a3e82', 23.0, 3.8, rp[0], arcH(0.65) + 1.55, rp[1], Math.PI + ang, 0.35);
    // Silver "100" emblem on the curved glass facing NORTH (Math.PI + ang — FIXED!)
    const ep = P(4, V1 + 4.25);
    makeSignMesh(group, sign, '', {
      w: 512, h: 256, bg: null,
      draw: (c, W, H) => {
        c.clearRect(0, 0, W, H);
        c.font = '700 184px Georgia,serif';
        c.textAlign = 'center';
        c.textBaseline = 'middle';
        c.lineWidth = 8;
        c.strokeStyle = 'rgba(235,242,248,0.85)';
        c.strokeText('100', W / 2, H / 2);
        c.fillStyle = 'rgba(205,214,222,0.88)';
        c.fillText('100', W / 2, H / 2);
      },
    }, 9.5, 4.75, ep[0], h0 + 9.6, ep[1], Math.PI + ang, 0.12, true);
  }

  solids.push([P(U0, V0), P(U1 + 19, V0), P(U1 + 19, V1 + 4.5), P(U0, V1 + 4.5)]);
}

// =========================================================================
// 2. INTERNATIONAL TERMINAL (ул. Ширямова, 13) — id 131684694
//    Matches intl_front_real.png & square_looking_west_real.png
// =========================================================================
function buildInternationalTerminal(ctx, h0, solids) {
  const { B0, quad, box, rod, lin, L, F, sign, group } = ctx;
  const B = B0(193, 58);

  const cobalt = lin('#0b509c');
  const cobaltDk = lin('#083c75');
  const skyBlue = lin('#1c82c4');
  const white = lin('#eff1ec');
  const greyRoof = lin('#747a80');

  const ang = 0.052;
  const cx = 190, cy = 54;
  const ca = Math.cos(ang), sa = Math.sin(ang);
  const P = (u, v) => [cx + u * ca - v * sa, cy + u * sa + v * ca];

  const H_MAIN = h0 + 10.6;
  const H_WING = h0 + 9.4;

  // Main rear horizontal Stalinist block
  box(B, ...P(0, -10), h0 - 0.8, H_MAIN, 120, 38, ang, L.PLAST, cobalt, 2.2);
  // Crisp stepped white parapet cornice
  box(B, ...P(0, -10), H_MAIN, H_MAIN + 0.65, 121.8, 39.8, ang, L.PLAST, white, 2.2);
  box(B, ...P(0, -10), H_MAIN + 0.65, H_MAIN + 1.15, 120.8, 38.8, ang, L.PLAST, white, 2.2);
  {
    const a = P(-60, -29), b = P(60, -29), c = P(60, 9), d = P(-60, 9);
    const r0 = P(-48, -10), r1 = P(48, -10);
    quad(B, [a[0], H_MAIN + 1.1, a[1]], [b[0], H_MAIN + 1.1, b[1]], [r1[0], H_MAIN + 3.4, r1[1]], [r0[0], H_MAIN + 3.4, r0[1]], L.CORR, greyRoof, 1.8);
    quad(B, [c[0], H_MAIN + 1.1, c[1]], [d[0], H_MAIN + 1.1, d[1]], [r0[0], H_MAIN + 3.4, r0[1]], [r1[0], H_MAIN + 3.4, r1[1]], L.CORR, greyRoof, 1.8);
    quad(B, [b[0], H_MAIN + 1.1, b[1]], [c[0], H_MAIN + 1.1, c[1]], [r1[0], H_MAIN + 3.4, r1[1]], [r1[0], H_MAIN + 3.4, r1[1]], L.CORR, greyRoof, 1.8);
    quad(B, [d[0], H_MAIN + 1.1, d[1]], [a[0], H_MAIN + 1.1, a[1]], [r0[0], H_MAIN + 3.4, r0[1]], [r0[0], H_MAIN + 3.4, r0[1]], L.CORR, greyRoof, 1.8);
  }

  // Two-story north frontage facing Airport Square
  box(B, ...P(0, 15.5), h0 - 0.8, H_WING, 108, 13.5, ang, L.PLAST, cobalt, 2.2);
  box(B, ...P(0, 15.5), H_WING, H_WING + 0.55, 109.8, 15.2, ang, L.PLAST, white, 2.2);
  box(B, ...P(0, 15.5), H_WING + 0.55, H_WING + 0.92, 110.4, 15.8, ang, L.PLAST, white, 2.2);
  box(B, ...P(0, 15.5), h0 + 5.1, h0 + 5.48, 108.9, 14.3, ang, L.PLAST, white, 2.2);
  box(B, ...P(0, 15.5), H_WING + 0.92, H_WING + 1.35, 108.4, 13.8, ang, L.CORR, greyRoof, 2.0);

  // Two projecting Stalinist side wings (u = -27, +27) — exact match to intl_front_real.png!
  for (const su of [-27, 27]) {
    const wy = 24.5;
    box(B, ...P(su, wy), h0 - 0.8, H_WING + 0.8, 12.8, 8.4, ang, L.PLAST, cobalt, 2.2);
    // 3-step classical white entablature cornice
    box(B, ...P(su, wy), H_WING + 0.8, H_WING + 1.25, 13.6, 9.2, ang, L.PLAST, white, 2.2);
    box(B, ...P(su, wy), H_WING + 1.25, H_WING + 1.65, 14.4, 10.0, ang, L.PLAST, white, 2.2);
    box(B, ...P(su, wy), H_WING + 1.65, H_WING + 2.05, 15.0, 10.6, ang, L.PLAST, white, 2.2);
    // Shallow hipped grey metal roof cap + small roof vent mast
    {
      const a = P(su - 6.6, wy - 4.4), b = P(su + 6.6, wy - 4.4), c = P(su + 6.6, wy + 4.4), d = P(su - 6.6, wy + 4.4);
      const r0 = P(su - 3.6, wy), r1 = P(su + 3.6, wy);
      quad(B, [a[0], H_WING + 2.05, a[1]], [b[0], H_WING + 2.05, b[1]], [r1[0], H_WING + 3.1, r1[1]], [r0[0], H_WING + 3.1, r0[1]], L.CORR, greyRoof, 1.8);
      quad(B, [c[0], H_WING + 2.05, c[1]], [d[0], H_WING + 2.05, d[1]], [r0[0], H_WING + 3.1, r0[1]], [r1[0], H_WING + 3.1, r1[1]], L.CORR, greyRoof, 1.8);
    }
    const vp = P(su, wy);
    rod(B, [vp[0], H_WING + 3.0, vp[1]], [vp[0], H_WING + 4.9, vp[1]], 0.055, L.CORR + F.METAL, greyRoof, 4);

    // Mid-height white horizontal moulding + corner vertical white pilasters
    box(B, ...P(su, wy), h0 + 6.8, h0 + 7.12, 13.4, 9.0, ang, L.PLAST, white, 2.2);
    for (const cu of [-6.25, 6.25]) {
      box(B, ...P(su + cu, wy + 4.18), h0 + 0.0, H_WING + 0.8, 0.55, 0.34, ang, L.PLAST, white, 2.0);
    }

    // Signature white pilasters + arched niche + keystone + two round medallions facing NORTH!
    const fy = wy + 4.24;
    for (const du of [-2.4, 2.4]) {
      box(B, ...P(su + du, fy), h0 + 1.0, h0 + 6.2, 0.92, 0.30, ang, L.PLAST, white, 2.0);
    }
    // Slight recessed darker cobalt niche interior panel
    box(B, ...P(su, fy - 0.08), h0 + 1.2, h0 + 6.2, 3.85, 0.14, ang, L.PLAST, cobaltDk, 2.0);
    for (let k = 0; k < 12; k++) {
      const a0 = Math.PI * k / 12, a1 = Math.PI * (k + 1) / 12;
      const p0 = P(su - Math.cos(a0) * 2.4, fy), p1 = P(su - Math.cos(a1) * 2.4, fy);
      rod(B, [p0[0], h0 + 6.2 + Math.sin(a0) * 2.15, p0[1]], [p1[0], h0 + 6.2 + Math.sin(a1) * 2.15, p1[1]], 0.16, L.PLAST, white, 4);
    }
    box(B, ...P(su, fy + 0.08), h0 + 8.05, h0 + 8.9, 0.72, 0.34, ang, L.PLAST, white, 1.5);
    for (const du of [-4.2, 4.2]) {
      const mp = P(su + du, fy + 0.14);
      makeSignMesh(group, sign, '', {
        w: 128, h: 128, bg: null,
        draw: (c, W, H) => {
          c.clearRect(0, 0, W, H);
          c.strokeStyle = '#f2f4f0';
          c.lineWidth = 15;
          c.beginPath(); c.arc(W / 2, H / 2, 47, 0, 7); c.stroke();
        },
      }, 1.4, 1.4, mp[0], h0 + 7.9, mp[1], Math.PI + ang, 0, true);
    }
  }

  // Glossy dark reflective classical window material with crisp white cross-muntins
  const intlWinMat = makeGlassMaterial({
    cols: 2, rows: 2, tintTop: '#587890', tintMid: '#2e4557', tintBot: '#182632',
    mullion: '#eef1ec', mullionW: 26, seed: 205, roughness: 0.09, metalness: 0.65,
    envMapIntensity: 1.5, warmLit: 0.45, spandrelRows: false,
  });

  // White pilasters between EVERY window bay + framed white classical windows
  for (let i = -14; i <= 14; i++) {
    const u = i * 3.5;
    if (Math.abs(u - 27) < 6.9 || Math.abs(u + 27) < 6.9) continue;
    if (Math.abs(u) < 6.4) continue;
    // White vertical pilaster divider beside bay
    box(B, ...P(u + 1.75, 22.34), h0 + 0.2, H_WING, 0.36, 0.24, ang, L.PLAST, white, 1.8);
    for (const [yB, yH] of [[h0 + 1.4, 2.5], [h0 + 6.0, 2.0]]) {
      const wp = P(u, 22.38);
      // White frame border + sill + header
      box(B, wp[0], wp[1], yB - 0.18, yB + yH + 0.20, 2.15, 0.24, ang, L.PLAST, white, 1.5);
      box(B, ...P(u, 22.52), yB - 0.22, yB - 0.06, 2.38, 0.34, ang, L.PLAST, white, 1.5);
      box(B, ...P(u, 22.52), yB + yH + 0.08, yB + yH + 0.28, 2.42, 0.32, ang, L.PLAST, white, 1.5);
      // Glossy glass pane facing NORTH (Math.PI + ang)
      const gp = P(u, 22.54);
      const gm = new T.Mesh(new T.PlaneGeometry(1.72, yH), intlWinMat);
      gm.position.set(gp[0], yB + yH / 2, -gp[1]);
      gm.rotation.y = Math.PI + ang;
      group.add(gm);
    }
  }

  // Sky-blue projecting central entrance portico ("1 Международный терминал")
  {
    box(B, ...P(0, 24.4), h0 - 0.1, h0 + 4.3, 15.2, 4.8, ang, L.PLAST, cobaltDk, 2.2);
    box(B, ...P(0, 24.8), h0 + 3.6, h0 + 4.75, 16.0, 5.5, ang, L.PLAST, skyBlue, 2.2);
    // Twin pairs of crisp white classical columns
    for (const du of [-6.4, -5.0, 5.0, 6.4]) {
      box(B, ...P(du, 27.1), h0 - 0.1, h0 + 3.7, 0.68, 0.68, ang, L.PLAST, white, 2.0);
    }
    // Recessed dark-glass automatic entrance doors
    const dp = P(0, 26.82);
    const doorMat = makeGlassMaterial({
      cols: 6, rows: 1, darkMode: true, mullion: '#cfd6dc', mullionW: 8,
      seed: 209, roughness: 0.08, metalness: 0.72, warmLit: 0.85,
    });
    const dm = new T.Mesh(new T.PlaneGeometry(8.6, 3.3), doorMat);
    dm.position.set(dp[0], h0 + 1.65, -dp[1]);
    dm.rotation.y = Math.PI + ang;
    group.add(dm);

    // Portico frieze banner facing NORTH (Math.PI + ang — FIXED from Pass 1 mirroring!)
    const sp = P(0, 27.62);
    makeSignMesh(group, sign, '', {
      w: 1024, h: 176, bg: '#1c82c4',
      draw: (c, W, H) => {
        c.fillStyle = '#1c82c4'; c.fillRect(0, 0, W, H);
        // Circular airport emblem on left
        c.strokeStyle = '#ffffff'; c.lineWidth = 7;
        c.beginPath(); c.arc(98, H / 2, 54, 0, 7); c.stroke();
        c.fillStyle = '#ffffff'; c.font = '800 50px Oswald,Arial,sans-serif';
        c.textAlign = 'center'; c.textBaseline = 'middle';
        c.fillText('1', 98, H / 2 + 2);
        // Clean two-line Cyrillic + English title
        c.textAlign = 'left';
        c.font = '700 54px "Oswald","Arial Narrow",Arial,sans-serif';
        c.fillText('МЕЖДУНАРОДНЫЙ ТЕРМИНАЛ', 180, 68);
        c.fillStyle = '#dceeff';
        c.font = '600 34px Arial,sans-serif';
        c.fillText('INTERNATIONAL TERMINAL  ·  ИРКУТСК', 182, 126);
      },
    }, 15.0, 2.1, sp[0], h0 + 4.18, sp[1], Math.PI + ang, WINTER ? 1.15 : 0.16, false);
  }

  // Rooftop "AIRPORT" cutout sign facing NORTH (Math.PI + ang — FIXED from Pass 1 mirroring!)
  {
    const rp = P(0, 22.4);
    makeRoofLetters(group, sign, 'AIRPORT', '#173d82', 19.0, 3.4, rp[0], H_WING + 2.85, rp[1], Math.PI + ang, 0.35);
  }

  solids.push([P(-60, -29), P(60, -29), P(60, 28), P(-60, 28)]);
}

// =========================================================================
// 3. AZIMUT HOTEL (1365537546) & ANNEX (1365537547) — across Shiryamova!
//    Matches azimut_north_real.png left-to-right!
// =========================================================================
function buildAzimutHotel(ctx, h0, solids) {
  const { B0, box, rod, lin, L, F, sign, group } = ctx;
  const B = B0(60, 130);

  const skyPanel = lin('#65b3dc');
  const darkBlue = lin('#193c78');
  const white = lin('#eceef0');
  const glassDk = lin('#1b2934');
  const brick = lin('#5c352a');

  const ang = 0.08;
  const cx = 60.5, cy = 129.0;
  const ca = Math.cos(ang), sa = Math.sin(ang);
  const P = (u, v) => [cx + u * ca - v * sa, cy + u * sa + v * ca];

  const H_TOP = h0 + 27.2;

  // Main hotel structural core (sky-blue composite panels)
  const skyMat = new T.MeshStandardMaterial({ color: 0x65b3dc, roughness: 0.42, metalness: 0.25 });
  const darkBlueMat = new T.MeshStandardMaterial({ color: 0x193c78, roughness: 0.46, metalness: 0.25 });
  const whiteMat = new T.MeshStandardMaterial({ color: 0xeef1f3, roughness: 0.44, metalness: 0.14 });

  const mainMesh = new T.Mesh(new T.BoxGeometry(34.0, H_TOP - h0, 14.5), skyMat);
  const mp0 = P(-1.0, 0);
  mainMesh.position.set(mp0[0], h0 + (H_TOP - h0) / 2, -mp0[1]);
  mainMesh.rotation.y = ang;
  mainMesh.castShadow = mainMesh.receiveShadow = true;
  group.add(mainMesh);
  box(B, ...P(-1, 0), h0 - 0.8, H_TOP, 33.6, 14.1, ang, L.COMP, skyPanel, 2.2);

  // Glossy window grid on NORTH (back) face so aerial views never show a blank wall
  {
    const azNorthGlass = makeGlassMaterial({
      cols: 12, rows: 7, darkMode: false, tintTop: '#6b95b2', tintMid: '#436982', tintBot: '#243c4d',
      mullion: '#a8b2b8', mullionW: 4, seed: 306, roughness: 0.10, metalness: 0.72, warmLit: 0.45,
    });
    const np = P(-1.0, 7.32);
    const nm = new T.Mesh(new T.PlaneGeometry(31.0, H_TOP - h0 - 5.2), azNorthGlass);
    nm.position.set(np[0], h0 + 4.2 + (H_TOP - h0 - 5.2) / 2, -np[1]);
    nm.rotation.y = Math.PI + ang;
    group.add(nm);
  }

  // 1) Far-left (west) vertical dark royal-blue structural edge band
  const westBand = new T.Mesh(new T.BoxGeometry(2.2, H_TOP - h0 + 0.8, 15.2), darkBlueMat);
  const wbp = P(-17.4, 0);
  westBand.position.set(wbp[0], h0 + (H_TOP - h0) / 2 + 0.2, -wbp[1]);
  westBand.rotation.y = ang;
  westBand.castShadow = true;
  group.add(westBand);

  // 2) Left-center sky-blue composite pier (u = -16.2..-11.2) with 1 neat column of 8 dark square windows
  for (let f = 0; f < 8; f++) {
    const wp = P(-13.7, -7.35);
    const wy = h0 + 5.1 + f * 2.65;
    box(B, wp[0], wp[1], wy, wy + 1.35, 1.35, 0.28, ang, L.COMP, glassDk, 1.0);
  }

  // 3) Wide bowed glossy reflective glass curtain wall facing SOUTH (u = -11.2..+11.5)
  const azGlassMat = makeGlassMaterial({
    cols: 11, rows: 8, tintTop: '#8db5cf', tintMid: '#567f9b', tintBot: '#294458',
    mullion: '#b4bcc2', mullionW: 4, seed: 301, roughness: 0.06, metalness: 0.85,
    envMapIntensity: 2.1, warmLit: 0.52, side: T.DoubleSide,
  });
  const bowPts = [];
  const BN = 12;
  for (let i = 0; i <= BN; i++) {
    const t = i / BN;
    const u = -11.2 + 22.7 * t;
    const v = -7.32 - Math.sin(t * Math.PI) * 1.25; // bows south toward Airport Square!
    const p = P(u, v);
    bowPts.push([p[0], p[1], h0 + 4.1, H_TOP - 2.0, t]);
  }
  buildRibbonMesh(group, bowPts, azGlassMat, false, false);

  // 4) Right-center crisp WHITE vertical stair pier (u = +11.5..+14.2) with horizontal stairwell slots
  const stairPier = new T.Mesh(new T.BoxGeometry(2.8, H_TOP - h0 + 1.1, 15.0), whiteMat);
  const spp = P(12.85, -0.3);
  stairPier.position.set(spp[0], h0 + (H_TOP - h0) / 2 + 0.3, -spp[1]);
  stairPier.rotation.y = ang;
  stairPier.castShadow = true;
  group.add(stairPier);
  for (let f = 0; f < 8; f++) {
    const sp = P(12.85, -7.85);
    box(B, sp[0], sp[1], h0 + 5.1 + f * 2.65, h0 + 6.25 + f * 2.65, 1.85, 0.25, ang, L.COMP, glassDk, 1.0);
  }

  // 5) Far-right (east) curved glossy glass corner cylinder + sleek thin curved white roof visor
  const ec = P(15.2, -0.4);
  const RN = 12;
  const cylPts = [];
  const visorPts = [];
  const r = 7.4;
  for (let i = 0; i <= RN; i++) {
    const a = -Math.PI * 0.62 + (i / RN) * Math.PI * 1.25;
    const q = [ec[0] + Math.cos(a) * r, ec[1] + Math.sin(a) * r];
    cylPts.push([q[0], q[1], h0 + 4.0, H_TOP + 1.2, i / RN]);
    const vq = [ec[0] + Math.cos(a) * (r + 1.05), ec[1] + Math.sin(a) * (r + 1.05)];
    visorPts.push([vq[0], vq[1], H_TOP + 1.1, H_TOP + 1.95, i / RN]);
  }
  const azCylMat = makeGlassMaterial({
    cols: 8, rows: 9, tintTop: '#90b8d2', tintMid: '#58829d', tintBot: '#294458',
    mullion: '#e8ecef', mullionW: 3, seed: 302, roughness: 0.06, metalness: 0.85,
    envMapIntensity: 2.15, warmLit: 0.45, side: T.DoubleSide,
  });
  buildRibbonMesh(group, cylPts, azCylMat, true, false);
  buildRibbonMesh(group, visorPts, whiteMat, true, true);
  // Roof cap disk matching the cylinder cleanly (NO giant square box!)
  const cap = new T.Mesh(new T.CylinderGeometry(r + 0.9, r + 0.9, 0.45, 24), whiteMat);
  cap.position.set(ec[0], H_TOP + 1.35, -ec[1]);
  group.add(cap);

  // 6) Rooftop dark-navy crown strip & "azimut" logo facing SOUTH (single-sided, never mirrored behind!)
  {
    const crownStrip = new T.Mesh(new T.BoxGeometry(16.0, 2.0, 0.8), darkBlueMat);
    const csp = P(-9.0, -7.25);
    crownStrip.position.set(csp[0], H_TOP + 0.85, -csp[1]);
    crownStrip.rotation.y = ang;
    group.add(crownStrip);

    const lp = P(-9.0, -7.75);
    makeSignMesh(group, sign, '', {
      w: 512, h: 128, bg: null,
      draw: (c, W, H) => {
        c.clearRect(0, 0, W, H);
        c.fillStyle = '#cf2828';
        c.beginPath(); c.arc(72, 64, 42, 0, 7); c.fill();
        c.strokeStyle = '#ffffff'; c.lineWidth = 7;
        c.beginPath(); c.arc(72, 64, 28, 0.2, 2.9); c.stroke();
        c.beginPath(); c.moveTo(36, 64); c.lineTo(108, 64); c.stroke();
        c.fillStyle = '#182028';
        c.font = '800 94px Arial,sans-serif';
        c.textAlign = 'left';
        c.textBaseline = 'middle';
        c.fillText('azimut', 128, 68);
      },
    }, 17.5, 4.4, lp[0], H_TOP + 2.15, lp[1], ang, WINTER ? 1.25 : 0.16, true, false);
  }

  // 7) Ground-floor dark-glazed lobby & restaurant facade + "РЕСТОРАН авеню" facing SOUTH (yawY = ang — FIXED!)
  {
    const lobMat = makeGlassMaterial({
      cols: 12, rows: 1, darkMode: true, mullion: '#5a646e', mullionW: 4,
      seed: 305, warmLit: 0.85,
    });
    const gp = P(0, -7.42);
    const gm = new T.Mesh(new T.PlaneGeometry(31.0, 3.8), lobMat);
    gm.position.set(gp[0], h0 + 1.9, -gp[1]);
    gm.rotation.y = ang;
    group.add(gm);
    box(B, ...P(1, -8.8), h0 + 3.8, h0 + 4.35, 24, 3.0, ang, L.COMP, white, 2.0);
    const rp = P(1, -10.38);
    makeSignMesh(group, sign, 'РЕСТОРАН  авеню', {
      w: 512, h: 96, bg: '#d8e4ec', fg: '#1e3548', font: '700 44px Arial,sans-serif',
    }, 12.6, 1.3, rp[0], h0 + 4.15, rp[1], ang, WINTER ? 0.9 : 0.05, false, true);
  }

  // 8) Annex building (1365537547) west of Azimut — brown brick side + dark-glass front + skylight gable
  {
    const ap = [29.5, 129.0];
    const annexGlass = makeGlassMaterial({
      cols: 6, rows: 3, darkMode: true, mullion: '#c8ced4', mullionW: 4, seed: 309, warmLit: 0.65,
    });
    box(B, ap[0], ap[1], h0 - 0.8, h0 + 11.0, 22, 15, ang, L.BRICK + F.COURSE, brick, 1.6);
    const am = new T.Mesh(new T.PlaneGeometry(21.4, 7.2), annexGlass);
    am.position.set(ap[0] + Math.sin(ang) * 7.62, h0 + 7.2, -(ap[1] - Math.cos(ang) * 7.62));
    am.rotation.y = ang;
    group.add(am);
    // White upper framing + sloped translucent gable cap
    box(B, ap[0] - 2.5, ap[1] - 7.7, h0 + 11.0, h0 + 13.8, 12, 0.9, ang, L.COMP, white, 2.0);
    box(B, ap[0], ap[1], h0 + 11.0, h0 + 13.2, 22.4, 15.4, ang, L.BRICK + F.COURSE, brick, 1.6);
    // Ground-floor dark retail awning
    box(B, ap[0] + 1, ap[1] - 8.2, h0 + 3.1, h0 + 4.2, 19.5, 1.6, ang, L.COMP, lin('#222426'), 2.0);
    makeSignMesh(group, sign, 'РАБОТАЕМ КРУГЛОСУТОЧНО', {
      w: 512, h: 80, bg: '#1e2226', fg: '#e8eef2', font: '600 32px Oswald,Arial,sans-serif',
    }, 15.0, 1.0, ap[0] + 1, h0 + 3.65, ap[1] - 9.05, ang, WINTER ? 0.95 : 0.1, false, true);
  }

  solids.push([P(-19, -8), P(21, -8), P(21, 8), P(-19, 8)]);
  solids.push([[18, 121], [41, 121], [41, 137], [18, 137]]);
  void rod; void F;
}

// =========================================================================
// 4. DOMESTIC ARRIVALS PAVILION (1414901460) & AIRPORT ADMIN (133133951)
// =========================================================================
function buildSecondaryAirportBuildings(ctx, h0, solids) {
  const { B0, box, lin, L, F, sign, group } = ctx;
  const B = B0(-78, -35);
  const blue = lin('#1c64ad');
  const silver = lin('#bfc4c8');
  const grey = lin('#9da3a8');

  box(B, -76, -36, h0 - 0.8, h0 + 7.2, 84, 38, 0.03, L.COMP + F.GRID, blue, 2.5);
  box(B, -76, -36, h0 + 7.2, h0 + 8.4, 85.4, 39.4, 0.03, L.COMP, silver, 2.4);
  const arrGlass = makeGlassMaterial({
    cols: 16, rows: 1, tintTop: '#6d94b0', tintMid: '#3a5d76', tintBot: '#1d3242',
    mullion: '#a8b0b6', mullionW: 4, seed: 401, warmLit: 0.65,
  });
  const gm = new T.Mesh(new T.PlaneGeometry(76, 4.1), arrGlass);
  gm.position.set(-76, h0 + 3.15, 16.8);
  gm.rotation.y = Math.PI + 0.03;
  group.add(gm);
  makeSignMesh(group, sign, 'ПРИЛЁТ  ·  ARRIVALS', {
    w: 768, h: 128, bg: '#154e8a', fg: '#f4f6f4', font: '700 54px Oswald,Arial,sans-serif',
  }, 16.0, 2.2, -76, h0 + 6.4, -16.2, Math.PI + 0.03, WINTER ? 1.0 : 0.15, false, true);
  solids.push([[-118, -55], [-34, -55], [-34, -17], [-118, -17]]);

  // Airport Administration (133133951)
  box(B0(284, 166), 284, 166, h0 - 0.8, h0 + 12.2, 24, 52, 0.12, L.PLAST, grey, 2.8);
  box(B0(284, 166), 284, 166, h0 + 12.2, h0 + 13.4, 25, 53, 0.12, L.CORR, lin('#3d5a82'), 2.0);
  solids.push([[272, 140], [296, 140], [296, 192], [272, 192]]);
}

// =========================================================================
// 5. ATC CONTROL TOWER (КДП) overlooking the airfield apron
// =========================================================================
function buildATCTower(ctx, h0, solids) {
  const { B0, box, rod, lin, L, F, group } = ctx;
  const x = -22, y = -98;
  const B = B0(x, y);
  const conc = lin('#b9bdc0');
  const blue = lin('#1d5da8');
  const red = lin('#cc2b26');
  const white = lin('#eceee8');

  box(B, x, y, h0 - 0.8, h0 + 21.0, 7.2, 7.2, 0.05, L.PLAST, conc, 3.0);
  box(B, x, y, h0 + 21.0, h0 + 22.8, 8.8, 8.8, 0.05, L.COMP, blue, 2.2);
  // Glazed angled 360° observation cab
  const cabGlass = makeGlassMaterial({
    cols: 8, rows: 1, darkMode: true, mullion: '#222b32', mullionW: 5, seed: 501,
    roughness: 0.05, metalness: 0.85, warmLit: 0.9,
  });
  const cab = new T.Mesh(new T.CylinderGeometry(6.8, 5.4, 4.0, 8), cabGlass);
  cab.position.set(x, h0 + 24.8, -y);
  cab.castShadow = true;
  group.add(cab);
  box(B, x, y, h0 + 26.8, h0 + 27.9, 11.4, 11.4, 0.05, L.COMP, white, 2.0);
  rod(B, [x, h0 + 27.9, y], [x, h0 + 34.5, y], 0.14, L.CORR + F.METAL, red, 6);
  rod(B, [x, h0 + 34.5, y], [x, h0 + 39.5, y], 0.09, L.CORR + F.METAL, white, 6);
  box(B, x + 3.2, y - 3.2, h0 + 27.9, h0 + 30.2, 2.1, 2.1, 0, L.COMP, white, 1.0, 0.6);
  solids.push([[x - 4, y - 4], [x + 4, y - 4], [x + 4, y + 4], [x - 4, y + 4]]);
}

// =========================================================================
// 6. PHOTOREALISTIC PROCEDURAL NARROWBODY AIRLINERS (A320 / B737 / SSJ-100)
//    Lathe fuselage, painted livery canvas, swept tapered wings + sharklets,
//    pylon-mounted turbofans, tapered tail fins, plus airstairs & pushback tug!
// =========================================================================
function makeFuselageTexture(livery) {
  const CW = 1024, CH = 512;
  const c = document.createElement('canvas');
  c.width = CW; c.height = CH;
  const ctx = c.getContext('2d');

  // Lathe UV map: v=0.5 (ctx y=0.5*CH) is TOP crown, v=0/1 (ctx y=0 & CH) is BELLY,
  // v=0.75 (ctx y=0.25*CH) is RIGHT (+Z) side, v=0.25 (ctx y=0.75*CH) is LEFT (-Z) side!
  ctx.fillStyle = livery.fusHex;
  ctx.fillRect(0, 0, CW, CH);

  // Subtle shaded belly ONLY at bottom (ctx y in 0..0.14*CH and 0.86*CH..CH)
  const bellyCol = livery.bellyHex || '#b8c0c8';
  ctx.fillStyle = bellyCol;
  ctx.fillRect(0, 0, CW, CH * 0.14);
  ctx.fillRect(0, CH * 0.86, CW, CH * 0.14);

  // Colored aft tail section paint sweep
  ctx.fillStyle = livery.tailHex;
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(CW * 0.25, 0);
  ctx.lineTo(CW * 0.17, CH * 0.5);
  ctx.lineTo(CW * 0.25, CH);
  ctx.lineTo(0, CH);
  ctx.closePath();
  ctx.fill();

  // Horizontal cheatline stripes ONLY along lower cabin sides (NOT over the top crown!)
  if (livery.stripeHex) {
    ctx.fillStyle = livery.stripeHex;
    ctx.fillRect(CW * 0.14, CH * 0.155, CW * 0.80, CH * 0.042);
    ctx.fillRect(CW * 0.14, CH * 0.803, CW * 0.80, CH * 0.042);
  }

  // Sharp cabin window row on both starboard (0.25*CH) and port (0.75*CH) sides
  for (const [vy, flip] of [[CH * 0.25, 1], [CH * 0.75, -1]]) {
    for (let i = 0; i < 28; i++) {
      const wx = CW * (0.28 + i * 0.0205);
      ctx.fillStyle = '#182430';
      ctx.beginPath();
      ctx.roundRect(wx, vy - 9, 11, 16, 4);
      ctx.fill();
      ctx.fillStyle = 'rgba(205,228,248,0.48)';
      ctx.fillRect(wx + 2, vy - 7, 4, 5);
    }
    // Passenger doors (fore & aft)
    for (const dx of [CW * 0.26, CW * 0.84]) {
      ctx.strokeStyle = 'rgba(40,48,56,0.55)';
      ctx.lineWidth = 3;
      ctx.strokeRect(dx, vy - 20, 17, 40);
    }
    // Clean cockpit wrap-around windshield panels on nose sides (u = 0.88..0.93)
    ctx.fillStyle = '#141e28';
    ctx.fillRect(CW * 0.885, vy - 11, 24, 22);
    ctx.fillRect(CW * 0.910, vy - 9, 18, 18);
    // Bold airline title text above windows
    if (livery.title) {
      ctx.save();
      ctx.fillStyle = livery.titleColor || '#1e3548';
      ctx.font = '800 36px "Oswald","Arial Narrow",Arial,sans-serif';
      ctx.textAlign = 'center';
      ctx.translate(CW * 0.62, vy + (flip > 0 ? 28 : -28));
      if (flip < 0) ctx.scale(1, -1);
      ctx.fillText(livery.title, 0, 12);
      ctx.restore();
    }
  }
  // Subtle cockpit windshield brow bridging top front
  ctx.fillStyle = '#141e28';
  ctx.fillRect(CW * 0.898, CH * 0.43, CW * 0.028, CH * 0.14);

  const tex = new T.CanvasTexture(c);
  tex.colorSpace = T.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

// Pure determinant=+1 swept wing geometry (no negative scale.z!).
// side > 0 maps span +Y -> +Z (right wing); side < 0 maps span +Y -> -Z (left wing).
function makeSweptWingGeo(rootChord, tipChord, span, sweep, thick = 0.34, side = 1) {
  const s = new T.Shape();
  s.moveTo(0, 0);
  s.lineTo(rootChord, 0);
  s.lineTo(rootChord - sweep, span);
  s.lineTo(rootChord - sweep - tipChord, span);
  s.closePath();
  const g = new T.ExtrudeGeometry(s, { depth: thick, bevelEnabled: true, bevelThickness: 0.05, bevelSize: 0.05, bevelSegments: 2 });
  g.rotateX(side > 0 ? Math.PI / 2 : -Math.PI / 2);
  g.translate(0, side > 0 ? thick / 2 : -thick / 2, 0);
  return g;
}

function buildAirliner(group, x, y, h0, yaw, livery) {
  const g = new T.Group();
  g.position.set(x, h0, -y);
  g.rotation.y = yaw;

  const fusTex = makeFuselageTexture(livery);
  const matFus = new T.MeshStandardMaterial({ map: fusTex, roughness: 0.24, metalness: 0.22, envMapIntensity: 1.35 });
  const matWing = new T.MeshStandardMaterial({ color: livery.wing || 0xd6dbe0, roughness: 0.30, metalness: 0.32, envMapIntensity: 1.2 });
  const matTail = new T.MeshStandardMaterial({ color: livery.tail, roughness: 0.26, metalness: 0.16 });
  const matDark = new T.MeshStandardMaterial({ color: 0x181c22, roughness: 0.42, metalness: 0.55 });
  const matChrome = new T.MeshStandardMaterial({ color: 0xd8dde2, roughness: 0.14, metalness: 0.92 });

  const Y_FUS = 3.55;
  const R = 1.98;

  // Lathe-profiled aerodynamic fuselage along +X axis (tail at -18.6m, nose tip at +17.4m)
  const pts = [
    new T.Vector2(0.01, -18.6),
    new T.Vector2(0.45, -18.2),
    new T.Vector2(1.05, -16.0),
    new T.Vector2(1.68, -13.0),
    new T.Vector2(R, -10.5),
    new T.Vector2(R, 10.5),
    new T.Vector2(1.88, 12.6),
    new T.Vector2(1.48, 14.5),
    new T.Vector2(0.92, 16.1),
    new T.Vector2(0.32, 17.1),
    new T.Vector2(0.01, 17.4),
  ];
  const fusGeo = new T.LatheGeometry(pts, 28);
  fusGeo.rotateZ(-Math.PI / 2);
  const posAttr = fusGeo.attributes.position;
  const uvAttr = fusGeo.attributes.uv;
  for (let i = 0; i < posAttr.count; i++) {
    const px = posAttr.getX(i), py = posAttr.getY(i), pz = posAttr.getZ(i);
    const u = Math.max(0, Math.min(1, (px + 18.6) / 36.0));
    const v = (Math.atan2(pz, py) + Math.PI) / (Math.PI * 2);
    uvAttr.setXY(i, u, v);
  }
  const fus = new T.Mesh(fusGeo, matFus);
  fus.position.y = Y_FUS;
  fus.castShadow = fus.receiveShadow = true;
  g.add(fus);

  // Swept tapered wings (+4.5° dihedral, 25° sweepback) + flush upturned sharklets + turbofans
  const wingGeoR = makeSweptWingGeo(6.0, 1.45, 16.5, 6.2, 0.34, 1);
  const wingGeoL = makeSweptWingGeo(6.0, 1.45, 16.5, 6.2, 0.34, -1);
  for (const s of [-1, 1]) {
    const wing = new T.Mesh(s > 0 ? wingGeoR : wingGeoL, matWing);
    wing.position.set(-2.2, Y_FUS - 1.15, s * 1.4);
    wing.rotation.x = -s * 0.075;
    wing.castShadow = wing.receiveShadow = true;
    g.add(wing);

    // Upturned sharklet fused flush to exact wingtip (-3.12, Y_FUS + 0.08, s * 17.85)
    const wlS = new T.Shape();
    wlS.moveTo(0, 0); wlS.lineTo(1.5, 0); wlS.lineTo(0.25, 2.35); wlS.lineTo(-0.55, 2.35); wlS.closePath();
    const wlGeo = new T.ExtrudeGeometry(wlS, { depth: 0.14, bevelEnabled: false });
    wlGeo.translate(-0.75, 0, -0.07);
    const wl = new T.Mesh(wlGeo, matTail);
    wl.position.set(-3.12, Y_FUS + 0.08, s * 17.85);
    wl.rotation.x = -s * 0.18;
    wl.castShadow = true;
    g.add(wl);

    // Engine pylon + turbofan nacelle + chrome inlet lip + dark fan cavity
    const pylon = new T.Mesh(new T.BoxGeometry(3.2, 0.95, 0.34), matWing);
    pylon.position.set(1.6, Y_FUS - 1.55, s * 5.6);
    pylon.rotation.z = 0.08;
    g.add(pylon);

    const eng = new T.Mesh(new T.CylinderGeometry(1.06, 0.92, 4.1, 20), livery.engTail ? matTail : matWing);
    eng.rotation.z = Math.PI / 2;
    eng.position.set(2.35, Y_FUS - 2.12, s * 5.6);
    eng.castShadow = true;
    g.add(eng);

    const lip = new T.Mesh(new T.TorusGeometry(0.98, 0.10, 10, 22), matChrome);
    lip.rotation.y = Math.PI / 2;
    lip.position.set(4.4, Y_FUS - 2.12, s * 5.6);
    g.add(lip);

    const fan = new T.Mesh(new T.CylinderGeometry(0.92, 0.92, 0.25, 18), matDark);
    fan.rotation.z = Math.PI / 2;
    fan.position.set(4.15, Y_FUS - 2.12, s * 5.6);
    g.add(fan);

    const exh = new T.Mesh(new T.CylinderGeometry(0.62, 0.42, 1.35, 16), matDark);
    exh.rotation.z = Math.PI / 2;
    exh.position.set(-0.05, Y_FUS - 2.12, s * 5.6);
    g.add(exh);
  }

  // Swept tapered vertical tail fin
  const finS = new T.Shape();
  finS.moveTo(0, 0);
  finS.lineTo(5.8, 0);
  finS.lineTo(1.2, 7.1);
  finS.lineTo(-1.3, 7.1);
  finS.closePath();
  const finGeo = new T.ExtrudeGeometry(finS, { depth: 0.36, bevelEnabled: true, bevelThickness: 0.05, bevelSize: 0.05, bevelSegments: 2 });
  finGeo.translate(-3.4, 0, -0.18);
  const fin = new T.Mesh(finGeo, matTail);
  fin.position.set(-14.3, Y_FUS + 0.95, 0);
  fin.castShadow = true;
  g.add(fin);

  // Swept tapered horizontal stabilizers (determinant=+1, zero mirroring!)
  const hstabGeoR = makeSweptWingGeo(3.2, 0.95, 6.4, 2.8, 0.18, 1);
  const hstabGeoL = makeSweptWingGeo(3.2, 0.95, 6.4, 2.8, 0.18, -1);
  for (const s of [-1, 1]) {
    const hs = new T.Mesh(s > 0 ? hstabGeoR : hstabGeoL, matWing);
    hs.position.set(-16.2, Y_FUS + 0.48, s * 0.6);
    hs.rotation.x = -s * 0.05;
    hs.castShadow = true;
    g.add(hs);
  }

  // Nose & twin-bogie main landing gear struts + tires
  for (const [gx, gz, gw] of [[12.6, 0, 0.42], [-1.2, -3.6, 0.85], [-1.2, 3.6, 0.85]]) {
    const strut = new T.Mesh(new T.CylinderGeometry(0.14, 0.14, Y_FUS - 0.5, 8), matWing);
    strut.position.set(gx, (Y_FUS - 0.5) / 2, gz);
    g.add(strut);
    for (const dt of gz === 0 ? [-0.22, 0.22] : [-0.46, 0.46]) {
      const tire = new T.Mesh(new T.CylinderGeometry(0.56, 0.56, gw * 0.48, 14), matDark);
      tire.rotation.x = Math.PI / 2;
      tire.position.set(gx, 0.56, gz + dt);
      g.add(tire);
    }
  }

  // Realistic apron GSE: detailed passenger airstairs (трап) & pushback tug
  if (livery.gse) {
    const stWhite = new T.MeshStandardMaterial({ color: 0xdfe4e8, roughness: 0.46, metalness: 0.30 });
    const stBlue = new T.MeshStandardMaterial({ color: 0x1d4e8c, roughness: 0.48, metalness: 0.22 });
    const tugYellow = new T.MeshStandardMaterial({ color: 0xd4a226, roughness: 0.48, metalness: 0.22 });
    const gseGlass = new T.MeshStandardMaterial({ color: 0x182632, roughness: 0.12, metalness: 0.8 });

    // Passenger airstairs leading up to forward starboard door (+Z)
    const sg = new T.Group();
    sg.position.set(7.8, 0, 6.2);
    // White-and-blue chassis truck + cab + dark windshield + 4 wheels
    const chas = new T.Mesh(new T.BoxGeometry(1.9, 0.45, 5.4), stBlue);
    chas.position.set(0, 0.58, 0.8);
    chas.castShadow = true;
    sg.add(chas);
    const sc = new T.Mesh(new T.BoxGeometry(1.85, 1.35, 1.9), stWhite);
    sc.position.set(0, 1.38, 2.35);
    sc.castShadow = true;
    sg.add(sc);
    const swin = new T.Mesh(new T.BoxGeometry(1.65, 0.6, 0.08), gseGlass);
    swin.position.set(0, 1.62, 3.31);
    sg.add(swin);
    for (const wx of [-0.92, 0.92]) {
      for (const wz of [-1.2, 2.2]) {
        const tw = new T.Mesh(new T.CylinderGeometry(0.36, 0.36, 0.24, 10), matDark);
        tw.rotation.z = Math.PI / 2;
        tw.position.set(wx, 0.36, wz);
        sg.add(tw);
      }
    }
    // Sloped stair ramp + side guardrails
    const ramp = new T.Mesh(new T.BoxGeometry(1.45, 0.26, 6.8), stWhite);
    ramp.position.set(0, 2.05, -1.2);
    ramp.rotation.x = 0.42;
    ramp.castShadow = true;
    sg.add(ramp);
    for (const rx of [-0.74, 0.74]) {
      const rail = new T.Mesh(new T.BoxGeometry(0.08, 0.82, 6.8), stBlue);
      rail.position.set(rx, 2.48, -1.2);
      rail.rotation.x = 0.42;
      sg.add(rail);
    }
    g.add(sg);

    // Low-profile yellow pushback tractor ahead of nose gear
    const tg = new T.Group();
    tg.position.set(17.2, 0, 0);
    const tbody = new T.Mesh(new T.BoxGeometry(3.8, 0.85, 2.1), tugYellow);
    tbody.position.set(0, 0.72, 0);
    tbody.castShadow = true;
    tg.add(tbody);
    const tbumper = new T.Mesh(new T.BoxGeometry(3.96, 0.28, 2.18), matDark);
    tbumper.position.set(0, 0.36, 0);
    tg.add(tbumper);
    const tcab = new T.Mesh(new T.BoxGeometry(1.65, 0.85, 1.72), gseGlass);
    tcab.position.set(-0.2, 1.52, 0);
    tg.add(tcab);
    const troof = new T.Mesh(new T.BoxGeometry(1.75, 0.14, 1.82), tugYellow);
    troof.position.set(-0.2, 1.98, 0);
    tg.add(troof);
    for (const wx of [-1.25, 1.25]) {
      for (const wz of [-1.05, 1.05]) {
        const tw = new T.Mesh(new T.CylinderGeometry(0.42, 0.42, 0.28, 12), matDark);
        tw.rotation.x = Math.PI / 2;
        tw.position.set(wx, 0.42, wz);
        tg.add(tw);
      }
    }
    g.add(tg);
    const tugBar = new T.Mesh(new T.CylinderGeometry(0.08, 0.08, 3.6, 6), matDark);
    tugBar.rotation.z = Math.PI / 2;
    tugBar.position.set(14.5, 0.48, 0);
    g.add(tugBar);
  }

  group.add(g);
}

// Crisp static parked cars for Airport Square parking lots & Azimut Hotel frontage
function addParkedCars(group, terr) {
  const palette = [0xe4e8ec, 0xc8cdd2, 0x262d36, 0x8f9aa4, 0x3a5274, 0x7e2524, 0xd8b24c, 0x454e52, 0xeeeeee, 0x2c4238];
  const glassMat = new T.MeshStandardMaterial({ color: 0x1e2c38, roughness: 0.12, metalness: 0.78 });
  const tireMat = new T.MeshStandardMaterial({ color: 0x1a1c1e, roughness: 0.85 });
  const spots = [
    // Parking strip facing International & Domestic Terminals (south side of lot)
    [136, 114, 1.55], [140, 114, 1.55], [144, 114, 1.55], [148, 114, 1.55], [156, 114, 1.55],
    [160, 114, 1.55], [164, 114, 1.55], [172, 115, 1.55], [176, 115, 1.55], [180, 115, 1.55],
    [192, 116, 1.55], [196, 116, 1.55], [204, 117, 1.55], [208, 117, 1.55],
    // Azimut Hotel front parking bays (matches azimut_north_real.png!)
    [44, 116, 0.08], [50, 117, 0.08], [58, 118, 0.08], [64, 118, 0.08], [72, 119, 0.08],
    [82, 119, 1.62], [87, 119, 1.62], [92, 119, 1.62],
  ];
  const rng = seeded(777);
  for (const [cx, cy, yaw] of spots) {
    const col = palette[Math.floor(rng() * palette.length)];
    const bodyMat = new T.MeshStandardMaterial({ color: col, roughness: 0.34, metalness: 0.42 });
    const cg = new T.Group();
    cg.position.set(cx, terr.at(cx, cy), -cy);
    cg.rotation.y = yaw;
    const isSuv = rng() > 0.65;
    const len = isSuv ? 4.35 : 4.15, hLow = 0.62, hCab = isSuv ? 0.68 : 0.56;
    const body = new T.Mesh(new T.BoxGeometry(len, hLow, 1.78), bodyMat);
    body.position.y = 0.34 + hLow / 2;
    body.castShadow = body.receiveShadow = true;
    cg.add(body);
    const cab = new T.Mesh(new T.BoxGeometry(isSuv ? 2.55 : 2.05, hCab, 1.56), glassMat);
    cab.position.set(isSuv ? -0.35 : -0.15, 0.34 + hLow + hCab / 2 - 0.02, 0);
    cg.add(cab);
    const roof = new T.Mesh(new T.BoxGeometry(isSuv ? 2.45 : 1.75, 0.08, 1.52), bodyMat);
    roof.position.set(isSuv ? -0.35 : -0.15, 0.34 + hLow + hCab + 0.01, 0);
    cg.add(roof);
    for (const wx of [-1.28, 1.28]) {
      for (const wz of [-0.88, 0.88]) {
        const w = new T.Mesh(new T.CylinderGeometry(0.32, 0.32, 0.22, 10), tireMat);
        w.rotation.x = Math.PI / 2;
        w.position.set(wx, 0.32, wz);
        cg.add(w);
      }
    }
    group.add(cg);
  }
}

// =========================================================================
// 7. AIRPORT SQUARE STREET FURNITURE, PLAZAS, ROAD MARKINGS & RAILINGS
// =========================================================================
function buildSquareFurniture(ctx, h0, solids) {
  const { B0, box, rod, lin, L, F, sign, group, terr } = ctx;
  const dark = lin('#2d3338');
  const orange = lin('#df6520');
  const white = lin('#eceee8');
  const metal = lin('#7c8288');

  // Paved grey stone pedestrian plazas right in front of International & Domestic Terminals (NO grass touching doors!)
  buildPlazaSlab(group, 190, 81.5, 118, 19.5, h0 + 0.08, 0.052, 0x85888b, 0.88);
  buildPlazaSlab(group, 22, 56.5, 128, 18.0, h0 + 0.08, 0.048, 0x82868a, 0.88);
  buildPlazaSlab(group, 54, 119.5, 76, 8.5, h0 + 0.07, 0.08, 0x7e8286, 0.88);

  // Black wrought-iron pedestrian barrier railings along drop-off curbs
  for (const [x0, y0, x1, y1] of [[135, 90, 178, 92], [198, 93, 245, 95], [-36, 62, 18, 65], [34, 66, 82, 68]]) {
    const B = B0((x0 + x1) / 2, (y0 + y1) / 2);
    rod(B, [x0, h0 + 0.92, y0], [x1, h0 + 0.92, y1], 0.04, L.CORR + F.METAL, dark, 4);
    rod(B, [x0, h0 + 0.45, y0], [x1, h0 + 0.45, y1], 0.03, L.CORR + F.METAL, dark, 4);
    const n = Math.max(2, Math.floor(Math.hypot(x1 - x0, y1 - y0) / 3.0));
    for (let k = 0; k <= n; k++) {
      const t = k / n;
      const rx = x0 + (x1 - x0) * t, ry = y0 + (y1 - y0) * t;
      rod(B, [rx, h0, ry], [rx, h0 + 0.95, ry], 0.035, L.CORR + F.METAL, dark, 4);
    }
  }

  // White asphalt road markings: dashed lanes + zebra pedestrian crosswalks
  const markMat = new T.MeshStandardMaterial({
    color: 0xe6e8e4, roughness: 0.78, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -4,
  });
  const stripe = (ax, ay, bx, by, w = 0.18) => {
    const l = Math.hypot(bx - ax, by - ay);
    const m = new T.Mesh(new T.PlaneGeometry(l, w), markMat);
    m.rotation.x = -Math.PI / 2;
    m.rotation.z = Math.atan2(by - ay, bx - ax);
    m.position.set((ax + bx) / 2, terr.at((ax + bx) / 2, (ay + by) / 2) + 0.04, -(ay + by) / 2);
    group.add(m);
  };
  const spine = [[-160, 88], [-60, 83], [15, 86], [85, 92], [150, 100], [225, 105], [300, 118]];
  for (let i = 0; i < spine.length - 1; i++) {
    const [x0, y0] = spine[i], [x1, y1] = spine[i + 1];
    const l = Math.hypot(x1 - x0, y1 - y0);
    const nd = Math.floor(l / 7);
    for (let k = 0; k < nd; k++) {
      const t0 = k / nd, t1 = (k + 0.48) / nd;
      stripe(x0 + (x1 - x0) * t0, y0 + (y1 - y0) * t0, x0 + (x1 - x0) * t1, y0 + (y1 - y0) * t1, 0.22);
    }
  }
  // Zebra crosswalks in front of Domestic Terminal, International Terminal & Azimut Hotel
  for (const [cx, cy, ang] of [[24, 78, 0.05], [186, 98, 0.06], [60, 103, 0.08]]) {
    for (let k = -4; k <= 4; k++) {
      const ox = Math.cos(ang) * k * 0.85, oy = Math.sin(ang) * k * 0.85;
      stripe(cx + ox - Math.sin(ang) * 2.2, cy + oy + Math.cos(ang) * 2.2, cx + ox + Math.sin(ang) * 2.2, cy + oy - Math.cos(ang) * 2.2, 0.42);
    }
  }

  // Low galvanized steel median guardrail along ul. Shiryamova approach (shiryamova_west_real.png!)
  {
    const gPts = [[-190, 90], [-140, 87], [-95, 84], [-55, 82]];
    for (let i = 0; i < gPts.length - 1; i++) {
      const [x0, y0] = gPts[i], [x1, y1] = gPts[i + 1];
      const B = B0((x0 + x1) / 2, (y0 + y1) / 2);
      const hy = terr.at((x0 + x1) / 2, (y0 + y1) / 2);
      rod(B, [x0, hy + 0.62, y0], [x1, hy + 0.62, y1], 0.09, L.CORR + F.METAL, metal, 4);
      const n = Math.floor(Math.hypot(x1 - x0, y1 - y0) / 3.5);
      for (let k = 0; k <= n; k++) {
        const t = k / n;
        const px = x0 + (x1 - x0) * t, py = y0 + (y1 - y0) * t;
        rod(B, [px, terr.at(px, py), py], [px, terr.at(px, py) + 0.72, py], 0.05, L.CORR + F.METAL, dark, 4);
      }
    }
  }

  // Glass & steel bus/trolleybus shelter on Airport Square
  {
    const sx = 104, sy = 79, sa = 0.06;
    const B = B0(sx, sy);
    box(B, sx, sy, h0 + 2.55, h0 + 2.75, 6.2, 2.2, sa, L.COMP, dark, 1.5);
    for (const dx of [-2.8, 0, 2.8]) {
      box(B, sx + dx * Math.cos(sa), sy + dx * Math.sin(sa) - 0.9, h0, h0 + 2.55, 0.14, 0.14, sa, L.COMP, dark, 1.0);
    }
    const shGlass = makeGlassMaterial({ cols: 3, rows: 1, darkMode: false, mullion: '#2f353b', mullionW: 8, seed: 601, warmLit: 0.25 });
    const sg = new T.Mesh(new T.PlaneGeometry(5.6, 2.3), shGlass);
    sg.position.set(sx, h0 + 1.25, -(sy - 0.9));
    sg.rotation.y = sa;
    group.add(sg);
    box(B, sx, sy - 0.55, h0 + 0.42, h0 + 0.52, 4.2, 0.48, sa, L.PLANK, lin('#725034'), 1.2);
  }

  // Iconic Airport Square high-mast 6-lamp floodlights (moved [218,96]->[248,108] so it frames intl_front cleanly!)
  for (const [mx, my] of [[248, 108], [148, 92], [75, 62], [-2, 62], [186, 134]]) {
    const h = h0;
    const B = B0(mx, my);
    rod(B, [mx, h - 0.2, my], [mx, h + 13.5, my], 0.16, L.CORR + F.METAL, dark, 8);
    const R = 1.35;
    for (let k = 0; k < 6; k++) {
      const a0 = k * Math.PI / 3, a1 = (k + 1) * Math.PI / 3;
      rod(B, [mx + Math.cos(a0) * R, h + 13.2, my + Math.sin(a0) * R], [mx + Math.cos(a1) * R, h + 13.2, my + Math.sin(a1) * R], 0.045, L.CORR + F.METAL, dark, 4);
      rod(B, [mx, h + 13.2, my], [mx + Math.cos(a0) * R, h + 13.2, my + Math.sin(a0) * R], 0.04, L.CORR + F.METAL, dark, 4);
      box(B, mx + Math.cos(a0) * (R + 0.15), my + Math.sin(a0) * (R + 0.15), h + 13.25, h + 13.65, 0.55, 0.35, a0, L.COMP, white, 1.0);
    }
    solids.push([[mx - 0.35, my - 0.35], [mx + 0.35, my - 0.35], [mx + 0.35, my + 0.35], [mx - 0.35, my + 0.35]]);
  }

  // Dark-grey parking control booth + striped orange-white barriers
  for (const [bx, by, a] of [[212, 118, 0.06], [116, 108, 0.05]]) {
    const B = B0(bx, by);
    box(B, bx, by, h0 - 0.1, h0 + 2.55, 3.6, 2.3, a, L.COMP, dark, 1.5);
    box(B, bx, by, h0 + 2.55, h0 + 2.75, 4.0, 2.6, a, L.COMP, lin('#42484d'), 1.5);
    box(B, bx - 3.0, by - 2.0, h0 - 0.1, h0 + 1.05, 0.35, 0.35, a, L.COMP, orange, 1.0);
    rod(B, [bx - 3.0, h0 + 0.9, by - 2.0], [bx - 7.5, h0 + 0.9, by - 2.0], 0.055, L.COMP, white, 4);
    solids.push([[bx - 2, by - 1.3], [bx + 2, by - 1.3], [bx + 2, by + 1.3], [bx - 2, by + 1.3]]);
  }

  // Large dark LED airport information billboard facing SOUTH toward Airport Square (yawY = 0.05)
  {
    const px = 216, py = 123;
    const B = B0(px, py);
    box(B, px, py, h0 - 0.1, h0 + 5.2, 0.9, 0.9, 0.05, L.COMP, metal, 1.5);
    box(B, px, py, h0 + 5.2, h0 + 9.2, 5.6, 0.65, 0.05, L.COMP, dark, 1.5);
    makeSignMesh(group, sign, 'АЭРОПОРТ ИРКУТСК', {
      w: 512, h: 384, bg: '#152538', fg: '#78bfff',
      font: '700 44px Oswald,Arial,sans-serif',
      sub: 'ВЫЛЕТ · ПРИЛЁТ · IKT',
    }, 5.2, 3.6, px, h0 + 7.2, py - 0.36, 0.05, WINTER ? 1.15 : 0.28, false, true);
  }

  // Airside security perimeter fence behind terminals
  const fencePts = [[-135, 2], [-42, 2], [90, 2], [126, 2], [268, 12], [350, 12]];
  for (let i = 1; i < fencePts.length; i++) {
    const [x0, y0] = fencePts[i - 1], [x1, y1] = fencePts[i];
    const B = B0((x0 + x1) / 2, (y0 + y1) / 2);
    rod(B, [x0, h0 + 0.1, y0], [x1, h0 + 0.1, y1], 0.08, L.PLAST, metal, 4);
    rod(B, [x0, h0 + 2.4, y0], [x1, h0 + 2.4, y1], 0.05, L.CORR + F.METAL, metal, 4);
    const l = Math.hypot(x1 - x0, y1 - y0);
    const np = Math.max(1, Math.floor(l / 4));
    for (let k = 0; k <= np; k++) {
      const t = k / np;
      const fx = x0 + (x1 - x0) * t, fy = y0 + (y1 - y0) * t;
      rod(B, [fx, h0 - 0.1, fy], [fx, h0 + 2.8, fy], 0.06, L.CORR + F.METAL, metal, 4);
    }
  }

  // Yellow taxiway lead-in lines on concrete apron
  const yMat = new T.MeshStandardMaterial({ color: 0xe6ad1e, roughness: 0.72, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -3 });
  const taxiLine = (ax, ay, bx, by, w = 0.28) => {
    const l = Math.hypot(bx - ax, by - ay);
    const m = new T.Mesh(new T.PlaneGeometry(l, w), yMat);
    m.rotation.x = -Math.PI / 2;
    m.rotation.z = Math.atan2(by - ay, bx - ax);
    m.position.set((ax + bx) / 2, h0 + 0.03, -(ay + by) / 2);
    group.add(m);
  };
  taxiLine(-120, -110, 320, -110, 0.36);
  for (const sx of [56, 155, 260]) taxiLine(sx, -110, sx, -26, 0.28);

  // Add realistic parked cars around Airport Square & Azimut Hotel
  addParkedCars(group, terr);
}

// =========================================================================
// MAIN AIRPORT BUILDER (called by js/city.js when district.id === 'airport')
// =========================================================================
export function buildAirportCity(ctx) {
  const { terr, group } = ctx;
  const solids = [];
  const h0 = terr.at(32, 30);

  buildDomesticTerminal(ctx, h0, solids);
  buildInternationalTerminal(ctx, h0, solids);
  buildAzimutHotel(ctx, h0, solids);
  buildSecondaryAirportBuildings(ctx, h0, solids);
  buildATCTower(ctx, h0, solids);
  buildSquareFurniture(ctx, h0, solids);

  // Real-livery narrowbody airliners on OSM aircraft stands behind terminals
  buildAirliner(group, 56.6, -52.2, terr.at(56.6, -52.2), 0.06, {
    fusHex: '#e8edf0', bellyHex: '#c6ced4', tailHex: '#006837', tail: 0x006837,
    stripeHex: '#a4d233', title: 'S7 Airlines', titleColor: '#5ea020', engTail: true, gse: true,
  });
  buildAirliner(group, 155.3, -31.4, terr.at(155.3, -31.4), 0.08, {
    fusHex: '#c8d0d6', bellyHex: '#183f82', tailHex: '#164194', tail: 0x164194,
    stripeHex: '#e65824', title: 'AEROFLOT', titleColor: '#164194', gse: true,
  });
  buildAirliner(group, 158.6, -75.0, terr.at(158.6, -75.0), -0.04, {
    fusHex: '#eceff2', bellyHex: '#d0d7de', tailHex: '#1d70b8', tail: 0x1d70b8,
    stripeHex: '#1d70b8', title: 'ANGARA', titleColor: '#1d70b8',
  });
  buildAirliner(group, 59.7, -95.8, terr.at(59.7, -95.8), 0.02, {
    fusHex: '#a4d233', bellyHex: '#8bc53f', tailHex: '#006837', tail: 0x006837,
    stripeHex: '#ffffff', title: 'S7 Airlines', titleColor: '#ffffff', engTail: true,
  });
  buildAirliner(group, 264.2, -23.8, terr.at(264.2, -23.8), -0.08, {
    fusHex: '#ecf0f4', bellyHex: '#cfd6dc', tailHex: '#205295', tail: 0x205295,
    stripeHex: '#e09a1e', title: 'IrAero', titleColor: '#205295',
  });

  const people = [
    [22, 58, 0.2, 'man', 'idleM'],
    [24, 59, -2.5, 'lady', 'talkF'],
    [48, 56, 1.4, 'man', 'phoneM'],
    [186, 84, -1.6, 'man', 'talkM'],
    [188, 84, 1.5, 'lady', 'listenF'],
    [194, 83, -0.5, 'man', 'idleM2'],
  ];

  return { solids, beds: [], people, school: null, mast: () => [0, 0, 0] };
}

export function buildAirportSigns(W, terr, sign) {
  const G = new T.Group();
  const metal = new T.MeshStandardMaterial({ color: 0x9da0a2, roughness: 0.4, metalness: 0.7 });
  const put = (tex, w, h, x, hh, y, a, em = 0) => {
    const m = new T.MeshStandardMaterial({
      map: tex, roughness: 0.7,
      emissive: em ? 0xffffff : 0, emissiveMap: em ? tex : null, emissiveIntensity: em,
      side: T.DoubleSide,
    });
    const e = new T.Mesh(new T.PlaneGeometry(w, h), m);
    e.position.set(x, hh, -y);
    e.rotation.y = a;
    G.add(e);
    return e;
  };
  const post = (x, y, H = 3.4) => {
    const h = terr.on(x, y);
    const p = new T.Mesh(new T.CylinderGeometry(0.045, 0.05, H, 10), metal);
    p.position.set(x, h + H / 2, -y);
    p.castShadow = true;
    G.add(p);
    return h;
  };

  // Blue P parking signs along Airport Square
  const pSign = sign('P', { w: 128, h: 128, bg: '#1854a4', fg: '#f4f6f4', font: '700 88px Arial,sans-serif' });
  for (const [x, y, a] of [[-12, 80, 0], [32, 82, 0], [110, 96, 0], [176, 100, 0]]) {
    const h = post(x, y, 3.0);
    put(pSign, 0.72, 0.72, x, h + 2.65, y, a, 0.05);
  }

  // Russian blue pedestrian crosswalk signs (5.19.1) beside zebra crossings
  const pedTex = sign('', {
    w: 128, h: 128, bg: '#1858a8',
    draw: (c, w, h) => {
      c.fillStyle = '#1858a8'; c.fillRect(0, 0, w, h);
      c.strokeStyle = '#ffffff'; c.lineWidth = 6; c.strokeRect(5, 5, w - 10, h - 10);
      c.fillStyle = '#ffffff';
      c.beginPath(); c.moveTo(64, 18); c.lineTo(108, 104); c.lineTo(20, 104); c.closePath(); c.fill();
      c.fillStyle = '#15181c';
      c.beginPath(); c.arc(64, 48, 8, 0, 7); c.fill();
      c.fillRect(58, 58, 12, 22);
      c.fillRect(42, 92, 44, 6);
    },
  });
  for (const [x, y, a] of [[24, 73, 0], [186, 93, 0], [60, 108, Math.PI]]) {
    const h = post(x, y, 3.1);
    put(pedTex, 0.72, 0.72, x, h + 2.7, y, a, 0.05);
  }

  // Russian speed bump warning sign (visible in bottom-right of azimut_north_real.png!)
  const bumpTex = sign('', {
    w: 128, h: 128, bg: '#1858a8',
    draw: (c, w, h) => {
      c.fillStyle = '#1858a8'; c.fillRect(0, 0, w, h);
      c.strokeStyle = '#ffffff'; c.lineWidth = 6; c.strokeRect(5, 5, w - 10, h - 10);
      c.fillStyle = '#ffffff';
      c.beginPath(); c.moveTo(64, 18); c.lineTo(110, 104); c.lineTo(18, 104); c.closePath(); c.fill();
      c.fillStyle = '#15181c';
      c.beginPath(); c.arc(64, 96, 20, Math.PI, 0); c.fill();
    },
  });
  {
    const h = post(64, 94, 3.0);
    put(bumpTex, 0.76, 0.76, 64, h + 2.6, 94, 0.05, 0.05);
  }

  // Directional blue Russian road sign: ← ЦЕНТР   |   АЭРОПОРТ ИРКУТСК →
  const dirTex = sign('', {
    w: 512, h: 192, bg: '#1652a2',
    draw: (c, w, h) => {
      c.fillStyle = '#1652a2'; c.fillRect(0, 0, w, h);
      c.strokeStyle = '#f2f4f0'; c.lineWidth = 10; c.strokeRect(8, 8, w - 16, h - 16);
      c.fillStyle = '#f2f4f0'; c.font = '700 50px Oswald,Arial,sans-serif'; c.textAlign = 'left';
      c.fillText('←  ЦЕНТР', 34, 72);
      c.fillText('АЭРОПОРТ  →', 34, 146);
    },
  });
  {
    const x = -88, y = 96;
    const h = post(x, y, 4.2);
    put(dirTex, 2.8, 1.05, x, h + 3.5, y, Math.PI * 0.5, 0.12);
  }

  // Portal signpost at west Shiryamova pointing back to Karla Libknekhta 130A
  {
    const px = -240, py = 98;
    const h = post(px + 2, py + 4, 4.0);
    put(sign('← КАРЛА ЛИБКНЕХТА, 130А', {
      w: 512, h: 128, bg: '#1a529e', fg: '#ffd452', font: '700 34px Oswald,Arial,sans-serif',
    }), 3.2, 0.8, px + 2, h + 3.4, py + 4, Math.PI * 0.5, 0.25);
  }

  void W;
  return { group: G, lamps: [], lod() {} };
}
