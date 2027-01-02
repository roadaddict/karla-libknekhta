// Shared River Angara animated GLSL water shader + pixel-perfect Irkutsk granite/concrete embankment builder.
// Calibrated directly from September 2026 / October 2021 Yandex Panoramas:
//   - style: 'concrete' (Gagarina Blvd): continuous white bevelled parapet wall, curved lookouts,
//     45° sloped precast concrete slab revetment plunging into deep cobalt Angara, two-tone geometric pavers,
//     wooden-topped planter benches, and sleek modern curved lamp poles.
//   - style: 'iron' (Lower Embankment): vertical coursed granite retaining wall, ornate dark teal-grey
//     cast-iron balustrade between stone piers, vintage double-globe black lampposts, and classic benches.

import * as T from 'three';
import { U, SUN, WINTER, HAZE_COOL, HAZE_WARM } from './core.js';
import { pbrMat, loadTex } from './pbr.js';

function seeded(s) {
  let a = s >>> 0;
  return () => {
    a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// =========================================================================
// 1. ANIMATED RIVER ANGARA WATER SHADER (Autumn sparkle + Winter steam!)
// =========================================================================
export function buildAngaraWater(W, terr, scene) {
  if (!W.water || !W.water.length || W.water_h == null) return { group: new T.Group(), update() {} };

  const G = new T.Group();
  const hW = W.water_h;

  // Build triangulated water surface geometry from all OSM river polygons (respecting island holes!)
  const pos = [];
  const uv = [];
  const depth = [];
  const idx = [];
  let vOff = 0;

  for (const wp of W.water) {
    if (!wp.p || wp.p.length < 3) continue;
    const contour = wp.p.map(([x, y]) => new T.Vector2(x, y));
    const holes = (wp.holes || [])
      .filter(hr => hr && hr.length >= 3)
      .map(hr => hr.map(([x, y]) => new T.Vector2(x, y)));

    let tris;
    try {
      tris = T.ShapeUtils.triangulateShape(contour, holes);
    } catch {
      continue;
    }
    const verts = [...contour];
    for (const h of holes) verts.push(...h);
    for (const v of verts) {
      // Map world (x, y) -> Three.js (x, hW, -y)
      pos.push(v.x, hW, -v.y);
      uv.push(v.x * 0.04, v.y * 0.04);
      const bed = terr ? terr.at(v.x, v.y) : hW - 3.5;
      depth.push(Math.max(0, Math.min(5.0, hW - bed)));
    }
    for (const [a, b, c] of tris) {
      // Ensure upward (+Y) normal in (x, hW, -y)
      idx.push(vOff + a, vOff + b, vOff + c);
    }
    vOff += verts.length;
  }

  if (pos.length === 0) return { group: G, update() {} };

  const geo = new T.BufferGeometry();
  geo.setAttribute('position', new T.Float32BufferAttribute(pos, 3));
  geo.setAttribute('uv', new T.Float32BufferAttribute(uv, 2));
  geo.setAttribute('aDepth', new T.Float32BufferAttribute(depth, 1));
  geo.setIndex(idx);
  geo.computeVertexNormals();

  const fogDensity = scene.fog ? scene.fog.density : (WINTER ? 0.0027 : 0.0019);

  const waterMat = new T.ShaderMaterial({
    uniforms: {
      uTime: U.time,
      uNoise: U.noise,
      uRefl: U.refl,
      uReflVP: U.reflVP,
      uReflOn: U.reflOn,
      uSun: { value: SUN.clone().normalize() },
      uWinter: { value: WINTER ? 1.0 : 0.0 },
      uFogDensity: { value: fogDensity },
    },
    side: T.DoubleSide,
    vertexShader: /* glsl */`
      attribute float aDepth;
      uniform float uTime;
      uniform mat4 uReflVP;
      varying vec3 vW;
      varying vec2 vUV;
      varying float vDepth;
      varying vec4 vReflPos;
      void main() {
        vec3 p = position;
        float shoreAtten = smoothstep(0.0, 1.2, aDepth);
        // Gentle real-world Angara swell ripples flowing south -> north
        float w1 = sin(p.x * 0.14 + p.z * 0.22 + uTime * 1.15) * 0.048 * shoreAtten;
        float w2 = sin(p.x * 0.31 - p.z * 0.18 + uTime * 1.65) * 0.026 * shoreAtten;
        p.y += w1 + w2;
        vec4 wp = modelMatrix * vec4(p, 1.0);
        vW = wp.xyz;
        vUV = uv;
        vDepth = aDepth;
        vReflPos = uReflVP * wp;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: /* glsl */`
      uniform float uTime, uWinter, uFogDensity, uReflOn;
      uniform sampler2D uNoise, uRefl;
      uniform vec3 uSun;
      varying vec3 vW;
      varying vec2 vUV;
      varying float vDepth;
      varying vec4 vReflPos;

      vec3 rippleN(vec2 p, float t) {
        // 5 multi-scale scrolling octaves flowing north along the Angara (+z is south, -z is north)
        vec2 f1 = vec2(0.04, 0.22) * t;
        vec2 f2 = vec2(-0.07, 0.18) * t;
        vec2 n1 = texture2D(uNoise, p * 0.028 + f1 * 0.65).rg * 2.0 - 1.0;
        vec2 n2 = texture2D(uNoise, p * 0.072 + f2 + vec2(0.37, 0.19)).rg * 2.0 - 1.0;
        vec2 n3 = texture2D(uNoise, p * 0.19 + f1 * 1.35 + vec2(0.71, 0.53)).rg * 2.0 - 1.0;
        vec2 n4 = texture2D(uNoise, p * 0.44 - f2 * 1.15 + vec2(0.13, 0.87)).rg * 2.0 - 1.0;
        vec2 n5 = texture2D(uNoise, p * 0.96 + vec2(0.28, 0.41) * t + vec2(0.55, 0.23)).rg * 2.0 - 1.0;
        vec2 g = n1 * 0.15 + n2 * 0.13 + n3 * 0.095 + n4 * 0.055 + n5 * 0.032;
        return normalize(vec3(g.x, 1.0, g.y));
      }

      void main() {
        vec3 toCam = cameraPosition - vW;
        float dist = length(toCam);
        vec3 V = toCam / max(dist, 0.001);
        vec3 N = rippleN(vW.xz, uTime * 0.48);
        float NoV = max(dot(N, V), 0.02);
        // Schlick Fresnel (water IOR ~1.333 => F0 ~0.02)
        float fres = clamp(0.025 + 0.975 * pow(1.0 - NoV, 4.4), 0.0, 0.95);

        vec3 R = reflect(-V, N);
        float ry = clamp(R.y, 0.0, 1.0);
        float shallow = 1.0 - smoothstep(0.0, 2.2, vDepth);

        // Crystal-clear Baikal emerald-turquoise shallows -> rich vivid cobalt-sapphire mid-channel
        vec3 shallowDay = vec3(0.032, 0.255, 0.365);
        vec3 deepDay = mix(vec3(0.018, 0.115, 0.295), vec3(0.045, 0.235, 0.490), clamp(NoV * 1.25, 0.0, 1.0));
        vec3 baseDay = mix(deepDay, shallowDay, shallow * 0.68);
        vec3 skyDay = mix(vec3(0.28, 0.56, 0.86), vec3(0.08, 0.34, 0.82), pow(ry, 0.52));
        float sunDot = max(dot(R, uSun), 0.0);
        float sunSpec = pow(sunDot, 220.0) * 5.2 + pow(sunDot, 28.0) * 0.38;
        vec3 dayRefl = skyDay;

        // Winter evening: icy dark sapphire reflecting blue-hour sky + crisp sodium/amber glitter columns
        vec3 deepWin = mix(vec3(0.012, 0.036, 0.075), vec3(0.024, 0.072, 0.110), shallow * 0.55);
        vec3 skyWin = mix(vec3(0.09, 0.125, 0.21), vec3(0.025, 0.045, 0.095), pow(ry, 0.5));
        float g1 = pow(max(dot(N, normalize(vec3(-0.32, 0.46, 0.22))), 0.0), 42.0) * 0.45;
        float g2 = pow(max(dot(N, normalize(vec3(0.28, 0.52, -0.18))), 0.0), 58.0) * 0.32;
        vec3 winRefl = skyWin;

        // Blend live planar reflection render target when available
        if (uReflOn > 0.5 && vReflPos.w > 0.1) {
          vec2 ruv = vReflPos.xy / vReflPos.w * 0.5 + 0.5;
          ruv += N.xz * (0.045 + 0.03 * (1.0 - NoV));
          if (ruv.x > 0.01 && ruv.x < 0.99 && ruv.y > 0.01 && ruv.y < 0.99) {
            float edge = smoothstep(0.01, 0.08, min(min(ruv.x, 1.0 - ruv.x), min(ruv.y, 1.0 - ruv.y)));
            vec3 pr = texture2D(uRefl, ruv).rgb;
            dayRefl = mix(skyDay, pr * 0.85, edge * 0.46);
            winRefl = mix(skyWin, pr * 0.82, edge * 0.62);
          }
        }

        vec3 dayCol = mix(baseDay, dayRefl, fres * 0.72) + vec3(1.0, 0.80, 0.48) * sunSpec;
        vec3 winCol = mix(deepWin, winRefl, fres * 0.88) + vec3(1.0, 0.64, 0.26) * (g1 + g2);
        vec3 col = mix(dayCol, winCol, uWinter);

        // Crisp animated whitecap micro-crests & gentle shore-lap foam where water meets revetment
        float nearFade = 1.0 - smoothstep(25.0, 290.0, dist);
        float crest = smoothstep(0.70, 0.95, N.x * 1.9 + N.z * 1.5 + 0.48) * nearFade;
        float lap = (1.0 - smoothstep(0.0, 0.58, vDepth)) * (0.5 + 0.5 * sin(vDepth * 14.0 - uTime * 2.4 + vW.z * 0.25)) * nearFade;
        vec3 foamC = mix(vec3(0.80, 0.90, 0.96), vec3(0.42, 0.50, 0.62), uWinter);
        col = mix(col, foamC, clamp(crest * 0.14 + lap * 0.34, 0.0, 0.55));

        // Linear HDR atmospheric haze matching core.js sky & distant buildings
        vec3 vDir = -V;
        float mu = max(dot(vDir, uSun), 0.0);
        vec3 hzDay = ${HAZE_COOL} + ${HAZE_WARM} * (pow(mu, 3.0) * 0.40 + pow(mu, 40.0) * 0.8);
        vec3 hzWin = vec3(0.048, 0.056, 0.080) + vec3(0.044, 0.028, 0.016) * exp(-max(vDir.y, 0.0) * 5.0);
        vec3 hz = mix(hzDay, hzWin, uWinter);
        float fogF = 1.0 - exp(-pow(dist * uFogDensity, 2.0));
        col = mix(col, hz, clamp(fogF, 0.0, 1.0));

        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });

  const waterMesh = new T.Mesh(geo, waterMat);
  waterMesh.renderOrder = 2;
  G.add(waterMesh);

  // Authentic Irkutsk winter phenomenon: icy river steam rising off the unfrozen Angara at -20°C!
  const puffs = [];
  if (WINTER && W.embankment && W.embankment.length > 2) {
    const c = document.createElement('canvas');
    c.width = c.height = 128;
    const ctx = c.getContext('2d');
    const rg = ctx.createRadialGradient(64, 64, 2, 64, 64, 60);
    rg.addColorStop(0, 'rgba(205,222,240,0.20)');
    rg.addColorStop(0.45, 'rgba(190,212,232,0.08)');
    rg.addColorStop(1, 'rgba(190,212,232,0)');
    ctx.fillStyle = rg;
    ctx.fillRect(0, 0, 128, 128);
    const tex = new T.CanvasTexture(c);
    const rng = seeded(888);
    const emb = W.embankment;
    const inRing = (px, py, ring) => {
      let ins = false;
      for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
        const xi = ring[i][0], yi = ring[i][1], xj = ring[j][0], yj = ring[j][1];
        if (((yi > py) !== (yj > py)) && (px < (xj - xi) * (py - yi) / ((yj - yi) || 1e-9) + xi)) ins = !ins;
      }
      return ins;
    };
    const inWater = (px, py) => W.water.some(w => w.p?.length >= 3 && inRing(px, py, w.p) && !(w.holes || []).some(h => inRing(px, py, h)));
    for (let i = 0; i < 110; i++) {
      const idxP = Math.floor(rng() * (emb.length - 1));
      const [ax, ay] = emb[idxP];
      const [bx, by] = emb[idxP + 1];
      const dx = bx - ax, dy = by - ay, dl = Math.hypot(dx, dy) || 1;
      let nx = -dy / dl, ny = dx / dl;
      const t = rng();
      const sx = ax + dx * t;
      const sy = ay + dy * t;
      if (!inWater(sx + nx * 10, sy + ny * 10)) { nx = -nx; ny = -ny; }
      if (!inWater(sx + nx * 10, sy + ny * 10)) continue;
      const outD = 18 + rng() * 145;
      let px = sx + nx * outD;
      let py = sy + ny * outD;
      if (!inWater(px, py)) { px = sx + nx * 22; py = sy + ny * 22; }
      const mat = new T.SpriteMaterial({ map: tex, transparent: true, depthWrite: false, opacity: 0.42 + rng() * 0.30 });
      const sp = new T.Sprite(mat);
      const sc = 18 + rng() * 34;
      // Lift well above half sprite height so soft gradient never clips the flat water plane
      const baseH = hW + sc * 0.30 + 0.8 + rng() * 2.2;
      sp.position.set(px, baseH, -py);
      sp.scale.set(sc * 1.75, sc * 0.50, 1);
      G.add(sp);
      puffs.push({ sp, px, py, baseH, spd: 0.35 + rng() * 0.45, ph: rng() * 6.28 });
    }
  }

  void terr;
  return {
    group: G,
    update(dt, time) {
      void dt;
      for (const pf of puffs) {
        pf.sp.position.y = pf.baseH + Math.sin(time * pf.spd + pf.ph) * 0.8;
        pf.sp.position.z = -(pf.py + ((time * 1.4 * pf.spd + pf.ph * 8) % 38) - 19);
      }
    },
  };
}

// =========================================================================
// 2. PROCEDURAL TEXTURES FOR GAGARINA BLVD & LOWER EMBANKMENT
// =========================================================================
function makePromenadePaverTex() {
  // Exact two-tone geometric grey/charcoal paver pattern seen in embank_mid_north_real.png!
  const c = document.createElement('canvas');
  c.width = 512; c.height = 512;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#9ea1a3';
  ctx.fillRect(0, 0, 512, 512);
  const rng = seeded(404);
  for (let row = 0; row < 16; row++) {
    const band = row % 6;
    const isDark = band === 1 || band === 4;
    const isMid = band === 2;
    for (let col = 0; col < 8; col++) {
      const base = isDark ? 92 : isMid ? 132 : 162;
      const v = Math.floor((rng() - 0.5) * 18);
      ctx.fillStyle = `rgb(${base + v},${base + v + 1},${base + v + 3})`;
      ctx.fillRect(col * 64 + 1, row * 32 + 1, 62, 30);
    }
  }
  ctx.strokeStyle = 'rgba(42,46,50,0.45)';
  ctx.lineWidth = 2;
  for (let y = 0; y <= 512; y += 32) {
    ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(512, y); ctx.stroke();
  }
  for (let x = 0; x <= 512; x += 64) {
    ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, 512); ctx.stroke();
  }
  const t = new T.CanvasTexture(c);
  t.colorSpace = T.SRGBColorSpace;
  t.wrapS = t.wrapT = T.RepeatWrapping;
  t.anisotropy = 8;
  return t;
}

function makeRevetmentSlabTex() {
  // Precast sloped grey concrete slab panels plunging into the Angara!
  const c = document.createElement('canvas');
  c.width = 512; c.height = 512;
  const ctx = c.getContext('2d');
  const rng = seeded(505);
  ctx.fillStyle = '#9aa0a2';
  ctx.fillRect(0, 0, 512, 512);
  // 4 horizontal rows x 4 columns of large concrete revetment slabs
  for (let r = 0; r < 4; r++) {
    for (let col = 0; col < 4; col++) {
      const sh = 148 + Math.floor((rng() - 0.5) * 26);
      ctx.fillStyle = `rgb(${sh + 4},${sh + 2},${sh - 4})`;
      ctx.fillRect(col * 128 + 3, r * 128 + 3, 122, 122);
      // Subtle weathering / rain streaks
      const g = ctx.createLinearGradient(0, r * 128, 0, (r + 1) * 128);
      g.addColorStop(0, 'rgba(255,255,255,0.08)');
      g.addColorStop(0.7, 'rgba(0,0,0,0)');
      g.addColorStop(1, 'rgba(40,42,38,0.22)');
      ctx.fillStyle = g;
      ctx.fillRect(col * 128 + 3, r * 128 + 3, 122, 122);
    }
  }
  // Crisp expansion joints
  ctx.strokeStyle = 'rgba(35,38,40,0.72)';
  ctx.lineWidth = 5;
  for (let i = 0; i <= 512; i += 128) {
    ctx.beginPath(); ctx.moveTo(i, 0); ctx.lineTo(i, 512); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(0, i); ctx.lineTo(512, i); ctx.stroke();
  }
  // Dark damp/moss waterline band at bottom of slab (v=0 -> ctx y near 512!)
  const wg = ctx.createLinearGradient(0, 390, 0, 512);
  wg.addColorStop(0, WINTER ? 'rgba(215,228,240,0)' : 'rgba(26,38,34,0)');
  wg.addColorStop(1, WINTER ? 'rgba(220,232,245,0.88)' : 'rgba(22,36,34,0.78)');
  ctx.fillStyle = wg;
  ctx.fillRect(0, 390, 512, 122);

  const t = new T.CanvasTexture(c);
  t.colorSpace = T.SRGBColorSpace;
  t.wrapS = T.RepeatWrapping;
  t.wrapT = T.ClampToEdgeWrapping;
  t.anisotropy = 8;
  return t;
}

function makeIronRailingTex() {
  // Authentic ornate dark teal-grey cast-iron balustrade seen on Lower Embankment!
  const c = document.createElement('canvas');
  c.width = 512; c.height = 192;
  const ctx = c.getContext('2d');
  ctx.clearRect(0, 0, 512, 192);
  ctx.fillStyle = '#2c4146';
  ctx.strokeStyle = '#2c4146';
  // Top & bottom heavy rails
  ctx.fillRect(0, 12, 512, 14);
  ctx.fillRect(0, 166, 512, 16);
  ctx.fillRect(0, 40, 512, 6);
  ctx.fillRect(0, 146, 512, 6);
  // Repeating vertical pickets + circular ring motifs
  for (let i = 0; i < 8; i++) {
    const cx = 32 + i * 64;
    ctx.fillRect(cx - 4, 24, 8, 144);
    ctx.lineWidth = 6;
    ctx.beginPath(); ctx.arc(cx, 93, 21, 0, Math.PI * 2); ctx.stroke();
    ctx.beginPath(); ctx.arc(cx + 32, 93, 14, 0, Math.PI * 2); ctx.stroke();
    ctx.fillRect(cx + 30, 40, 4, 108);
  }
  const t = new T.CanvasTexture(c);
  t.colorSpace = T.SRGBColorSpace;
  t.wrapS = T.RepeatWrapping;
  t.wrapT = T.ClampToEdgeWrapping;
  t.anisotropy = 4;
  return t;
}

// =========================================================================
// 3. RESAMPLE SHORELINE SPLINE & BUILD CONTINUOUS RIBBON STRIPS
// =========================================================================
function resamplePolyline(pts, step = 4.0) {
  if (!pts || pts.length < 2) return [];
  const out = [pts[0]];
  let acc = 0;
  for (let i = 1; i < pts.length; i++) {
    let [ax, ay] = pts[i - 1];
    const [bx, by] = pts[i];
    let l = Math.hypot(bx - ax, by - ay);
    while (acc + l >= step) {
      const t = (step - acc) / l;
      ax += (bx - ax) * t;
      ay += (by - ay) * t;
      out.push([ax, ay]);
      l = Math.hypot(bx - ax, by - ay);
      acc = 0;
    }
    acc += l;
  }
  if (Math.hypot(pts[pts.length - 1][0] - out[out.length - 1][0], pts[pts.length - 1][1] - out[out.length - 1][1]) > 0.8) {
    out.push(pts[pts.length - 1]);
  }
  return out;
}

// Smooth gentle 3-tap moving average so polygon corners become graceful curves
function smoothPolyline(pts, passes = 2) {
  let cur = pts;
  for (let k = 0; k < passes; k++) {
    const next = [cur[0]];
    for (let i = 1; i < cur.length - 1; i++) {
      next.push([
        cur[i - 1][0] * 0.25 + cur[i][0] * 0.5 + cur[i + 1][0] * 0.25,
        cur[i - 1][1] * 0.25 + cur[i][1] * 0.5 + cur[i + 1][1] * 0.25,
      ]);
    }
    next.push(cur[cur.length - 1]);
    cur = next;
  }
  return cur;
}

// Strip ribbon connecting array A to array B in Three.js world (x, h, -y)
function buildQuadStrip(group, A, B, mat, flip = false, castShadow = false) {
  const n = Math.min(A.length, B.length);
  if (n < 2) return null;
  const pos = [];
  const uv = [];
  const idx = [];
  for (let i = 0; i < n; i++) {
    const [ax, ay, ah, au] = A[i];
    const [bx, by, bh, bu] = B[i];
    pos.push(ax, ah, -ay); uv.push(au, 1);
    pos.push(bx, bh, -by); uv.push(bu, 0);
  }
  for (let i = 0; i < n - 1; i++) {
    const a = i * 2, b = a + 1, c = a + 2, d = a + 3;
    if (flip) idx.push(a, c, b, b, c, d);
    else idx.push(a, b, c, b, d, c);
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

export function buildGraniteEmbankment(ctx, W, hBank, hWater, opts = {}) {
  const { group, B0, box, rod, lin, L, F } = ctx;
  const style = opts.style || 'concrete'; // 'concrete' = Gagarina Blvd, 'iron' = Lower Embankment
  const raw = opts.polyline || W.embankment;
  if (!raw || raw.length < 2) return { solids: [] };

  const pts = smoothPolyline(resamplePolyline(raw, 4.5), 3);
  const solids = [];

  // Precompute inland unit normals (pointing away from river water)
  const norms = [];
  const sArr = [0];
  for (let i = 0; i < pts.length; i++) {
    if (i > 0) sArr.push(sArr[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
    const a = pts[Math.max(0, i - 1)];
    const b = pts[Math.min(pts.length - 1, i + 1)];
    const dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy) || 1;
    // Candidate right-hand normal when walking south -> north points EAST (inland)
    let nx = dy / l, ny = -dx / l;
    // Verify via terrain height (land is higher than carved riverbed!)
    const hPlus = ctx.terr.at(pts[i][0] + nx * 10, pts[i][1] + ny * 10);
    const hMinus = ctx.terr.at(pts[i][0] - nx * 10, pts[i][1] - ny * 10);
    if (hMinus > hPlus + 0.5) { nx = -nx; ny = -ny; }
    norms.push([nx, ny]);
  }

  const paverTex = makePromenadePaverTex();
  const revetTex = makeRevetmentSlabTex();
  const promMat = pbrMat('square_brick_paving', {
    map: paverTex, noDiff: true, rep: 1, normalScale: 0.72,
    roughness: 0.80, metalness: 0.05, side: T.DoubleSide,
  });
  promMat.polygonOffset = true; promMat.polygonOffsetFactor = -1; promMat.polygonOffsetUnits = -2;
  const whiteWallMat = pbrMat('concrete_wall_006', {
    color: 0xffffff, repX: 1.5, repY: 0.6, normalScale: 0.35,
    roughness: 0.56, metalness: 0.04, side: T.DoubleSide,
    emissive: WINTER ? 0x101318 : 0x262a2e, emissiveIntensity: WINTER ? 0.45 : 0.75,
  });
  const capMat = pbrMat('concrete_wall_006', {
    color: 0xffffff, repX: 1.6, repY: 0.4, normalScale: 0.30,
    roughness: 0.48, metalness: 0.06, side: T.DoubleSide,
    emissive: WINTER ? 0x14181e : 0x2e3236, emissiveIntensity: WINTER ? 0.50 : 0.80,
  });
  const revetMat = pbrMat('concrete_wall_008', {
    map: revetTex, noDiff: true, repX: 1.4, repY: 0.8, normalScale: 0.85,
    roughness: 0.78, metalness: 0.06, side: T.DoubleSide,
  });
  const wetRevetMat = pbrMat('concrete_wall_008', {
    color: 0x4b5357, repX: 1.4, repY: 0.4, normalScale: 0.90,
    roughness: 0.20, metalness: 0.14, envMapIntensity: 1.5, side: T.DoubleSide, nosnow: true,
  });
  const darkMetal = new T.MeshStandardMaterial({ color: 0x22282d, roughness: 0.36, metalness: 0.80, envMapIntensity: 1.4 });
  const woodMat = pbrMat('brown_planks_03', {
    color: 0xc28a56, repX: 2.0, repY: 1.0, normalScale: 0.85, roughness: 0.74,
  });
  const lampGlow = new T.MeshStandardMaterial({
    color: WINTER ? 0xfff0cc : 0xeef3f7,
    emissive: WINTER ? 0xffbb55 : 0x000000,
    emissiveIntensity: WINTER ? 2.8 : 0,
    roughness: 0.20,
  });

  const deckW = style === 'concrete' ? 9.6 : 8.4;
  const wallH = style === 'concrete' ? 1.06 : 1.08;
  const wallTh = 0.44;
  const revetOut = style === 'concrete' ? 4.8 : 0.4; // 45° sloped precast concrete slabs on Gagarina!
  const dH = hBank + (WINTER ? 0.36 : 0.14);

  const deckIn = [], deckOut = [], revTop = [], revBot = [], wetTop = [], wetBot = [];
  const parInB = [], parInT = [], parOutB = [], parOutT = [];
  const capIn = [], capOut = [];

  for (let i = 0; i < pts.length; i++) {
    const [x, y] = pts[i];
    const [nx, ny] = norms[i];
    const u = sArr[i] * 0.14;
    // Push parapet slightly inland (1.5m) of raw shoreline edge so river bank stays crisp
    const px = x + nx * 1.4, py = y + ny * 1.4;
    const ix = px + nx * deckW, iy = py + ny * deckW;

    deckIn.push([ix, iy, dH, u]);
    deckOut.push([px, py, dH, u]);

    // Retaining wall / sloped precast concrete revetment plunging into the Angara
    const rx0 = px - nx * (wallTh * 0.5), ry0 = py - ny * (wallTh * 0.5);
    const rx1 = rx0 - nx * revetOut, ry1 = ry0 - ny * revetOut;
    const zTop = dH + 0.04, zBot = hWater - 0.55;
    revTop.push([rx0, ry0, zTop, u * 0.8]);
    revBot.push([rx1, ry1, zBot, u * 0.8]);
    // Dark glossy wet waterline splash strip (bottom 0.85m above water)
    const wtFrac = Math.min(0.45, Math.max(0.18, (hWater + 0.85 - zBot) / Math.max(0.5, zTop - zBot)));
    wetTop.push([rx1 + (rx0 - rx1) * wtFrac - nx * 0.04, ry1 + (ry0 - ry1) * wtFrac - ny * 0.04, zBot + (zTop - zBot) * wtFrac, u * 0.8]);
    wetBot.push([rx1 - nx * 0.04, ry1 - ny * 0.04, zBot, u * 0.8]);

    if (style === 'concrete') {
      parInB.push([px + nx * (wallTh * 0.5), py + ny * (wallTh * 0.5), dH, u]);
      parInT.push([px + nx * (wallTh * 0.5), py + ny * (wallTh * 0.5), dH + wallH, u]);
      parOutB.push([px - nx * (wallTh * 0.5), py - ny * (wallTh * 0.5), dH - 0.04, u]);
      parOutT.push([px - nx * (wallTh * 0.5), py - ny * (wallTh * 0.5), dH + wallH, u]);
      capIn.push([px + nx * (wallTh * 0.5 + 0.08), py + ny * (wallTh * 0.5 + 0.08), dH + wallH + 0.09, u]);
      capOut.push([px - nx * (wallTh * 0.5 + 0.08), py - ny * (wallTh * 0.5 + 0.08), dH + wallH + 0.09, u]);
    }
    solids.push([px, py]);
  }

  buildQuadStrip(group, deckIn, deckOut, promMat, false, false);
  buildQuadStrip(group, revTop, revBot, revetMat, false, false);
  buildQuadStrip(group, wetTop, wetBot, wetRevetMat, false, false);

  if (style === 'concrete') {
    // Gagarina Blvd iconic continuous crisp white concrete parapet wall!
    buildQuadStrip(group, parInB, parInT, whiteWallMat, true, true);
    buildQuadStrip(group, parOutB, parOutT, whiteWallMat, false, true);
    buildQuadStrip(group, capIn, capOut, capMat, false, true);
  } else {
    // Lower Embankment ornate teal-grey cast-iron balustrade between stone piers!
    const ironTex = makeIronRailingTex();
    const ironMat = new T.MeshStandardMaterial({
      map: ironTex, alphaTest: 0.25, transparent: true,
      roughness: 0.36, metalness: 0.78, envMapIntensity: 1.4, side: T.DoubleSide,
    });
    const rBot = [], rTop = [];
    for (let i = 0; i < pts.length; i++) {
      const [x, y] = pts[i], [nx, ny] = norms[i];
      const px = x + nx * 1.4, py = y + ny * 1.4;
      rBot.push([px, py, hBank + 0.24, sArr[i] * 0.35]);
      rTop.push([px, py, hBank + 1.18, sArr[i] * 0.35]);
    }
    buildQuadStrip(group, rBot, rTop, ironMat, false, false);
    const pierMat = pbrMat('concrete_wall_007', {
      color: 0xa68d7e, repX: 1, repY: 1, normalScale: 0.85, roughness: 0.72,
    });
    for (let s = 2; s < sArr[sArr.length - 1]; s += 11.0) {
      let i = 1;
      while (i < sArr.length - 1 && sArr[i] < s) i++;
      const [x, y] = pts[i], [nx, ny] = norms[i];
      const px = x + nx * 1.4, py = y + ny * 1.4;
      const pier = new T.Mesh(new T.BoxGeometry(0.56, 1.18, 0.56), pierMat);
      pier.position.set(px, hBank + 0.65, -py);
      pier.rotation.y = Math.atan2(ny, nx);
      pier.castShadow = true;
      group.add(pier);
    }
  }

  // Embankment street furniture: benches + vintage/modern lampposts every ~18-24m
  let nextLamp = 8, nextBench = 14;
  for (let i = 1; i < pts.length - 1; i++) {
    const s = sArr[i];
    const [x, y] = pts[i], [nx, ny] = norms[i];
    const yaw = Math.atan2(ny, nx);
    // Keep benches & lamps on inland side of promenade facing the Angara River!
    if (s >= nextLamp) {
      nextLamp += style === 'concrete' ? 24 : 18;
      const lx = x + nx * (1.4 + deckW - 1.3), ly = y + ny * (1.4 + deckW - 1.3);
      const poleH = style === 'concrete' ? 5.2 : 4.4;
      const pole = new T.Mesh(new T.CylinderGeometry(0.06, 0.11, poleH, 8), darkMetal);
      pole.position.set(lx, hBank + 0.10 + poleH / 2, -ly);
      pole.castShadow = true;
      group.add(pole);
      if (style === 'concrete') {
        // Modern arched single-head luminaire overhanging promenade
        const arm = new T.Mesh(new T.BoxGeometry(1.15, 0.08, 0.08), darkMetal);
        arm.position.set(lx - nx * 0.52, hBank + 0.10 + poleH, -(ly - ny * 0.52));
        arm.rotation.y = yaw;
        group.add(arm);
        const head = new T.Mesh(new T.BoxGeometry(0.45, 0.12, 0.24), lampGlow);
        head.position.set(lx - nx * 1.0, hBank + 0.10 + poleH - 0.06, -(ly - ny * 1.0));
        head.rotation.y = yaw;
        group.add(head);
      } else {
        // Ornate classic Irkutsk triple-globe black cast-iron lamppost!
        for (const off of [-0.48, 0, 0.48]) {
          const tx = -ny * off, ty = nx * off;
          const globe = new T.Mesh(new T.SphereGeometry(0.20, 10, 8), lampGlow);
          globe.position.set(lx + tx, hBank + 0.10 + poleH + (off === 0 ? 0.34 : 0.12), -(ly + ty));
          group.add(globe);
        }
      }
    }
    if (s >= nextBench) {
      nextBench += 18;
      const bx = x + nx * (1.4 + deckW - 1.6), by = y + ny * (1.4 + deckW - 1.6);
      const seat = new T.Mesh(new T.BoxGeometry(0.56, 0.08, 2.2), woodMat);
      seat.position.set(bx, hBank + 0.55, -by);
      seat.rotation.y = yaw;
      seat.castShadow = true;
      group.add(seat);
      const back = new T.Mesh(new T.BoxGeometry(0.08, 0.48, 2.2), woodMat);
      back.position.set(bx + nx * 0.24, hBank + 0.85, -(by + ny * 0.24));
      back.rotation.y = yaw;
      group.add(back);
      for (const sgn of [-0.85, 0.85]) {
        const leg = new T.Mesh(new T.BoxGeometry(0.52, 0.46, 0.12), darkMetal);
        leg.position.set(bx - ny * sgn, hBank + 0.32, -(by + nx * sgn));
        leg.rotation.y = yaw;
        group.add(leg);
      }
    }
  }

  void B0; void box; void rod; void lin; void L; void F;
  // Convert solid polyline into collision strips (pairs) for game.js solid grid
  const solidPolys = [];
  for (let i = 1; i < solids.length; i++) {
    solidPolys.push([solids[i - 1], solids[i]]);
  }
  return { solids: solidPolys, pts, norms, sArr };
}
