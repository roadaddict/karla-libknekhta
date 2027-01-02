// Off-main-thread district chunk streaming & prefetch Web Worker.
// Fetches neighbor district assets in controlled batches and builds lightweight
// Transferable Float32Array horizon geometry (buildings + river silhouette)
// shifted into the active district's world coordinate frame using exact GPS deltas.

const CONCURRENCY = 4;

async function fetchWithRetry(url, retries = 2) {
  for (let i = 0; i <= retries; i++) {
    try {
      const r = await fetch(url);
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      return r;
    } catch (e) {
      if (i === retries) throw e;
      await new Promise(res => setTimeout(res, 180 * (i + 1)));
    }
  }
}

async function batchFetch(urls, onProgress) {
  let done = 0;
  let nextIdx = 0;
  const results = new Array(urls.length);

  async function worker() {
    while (nextIdx < urls.length) {
      const idx = nextIdx++;
      const url = urls[idx];
      try {
        const res = await fetchWithRetry(url, 2);
        results[idx] = url.endsWith('.json') ? await res.json() : await res.arrayBuffer();
      } catch {
        results[idx] = null;
      }
      done++;
      onProgress(done / urls.length);
    }
  }

  await Promise.all(Array.from({ length: Math.min(CONCURRENCY, urls.length) }, worker));
  return results;
}

// Lightweight roof/wall prism builder for distant streamed horizon buildings
function buildHorizonGeometry(W, dx, dy, hBase) {
  const bldPos = [];
  const bldCol = [];
  const waterPos = [];

  const pushTri = (arr, ax, ay, az, bx, by, bz, cx, cy, cz) => {
    arr.push(ax, ay, az, bx, by, bz, cx, cy, cz);
  };
  const pushQuad = (arr, ax, ay, az, bx, by, bz, cx, cy, cz, dx_, dy_, dz_) => {
    pushTri(arr, ax, ay, az, bx, by, bz, cx, cy, cz);
    pushTri(arr, ax, ay, az, cx, cy, cz, dx_, dy_, dz_);
  };
  const pushTriCol = (r, g, b, shade) => {
    for (let k = 0; k < 3; k++) bldCol.push(r * shade, g * shade, b * shade);
  };

  let bldCount = 0;
  const blds = W?.bld || [];
  for (let i = 0; i < blds.length; i++) {
    const b = blds[i];
    if (!b.p || b.p.length < 3) continue;
    const h = Math.max(4, Math.min(42, b.h || 12));
    // Deterministic muted architectural tint matching Irkutsk center / airport
    let cr = 0.62, cg = 0.60, cb = 0.56;
    if (b.hand) { cr = 0.72; cg = 0.69; cb = 0.61; }
    else if (b.s === 'brick4' || b.s === 'tower') { cr = 0.56; cg = 0.39; cb = 0.32; }
    else if (b.s === 'panel9') { cr = 0.66; cg = 0.65; cb = 0.62; }
    else if (b.s === 'wood130' || b.s === 'log') { cr = 0.45; cg = 0.35; cb = 0.26; }

    let cx = 0, cy = 0;
    const n = b.p.length;
    for (let k = 0; k < n; k++) {
      const [x0, y0] = b.p[k];
      const [x1, y1] = b.p[(k + 1) % n];
      const wx0 = x0 + dx, wy0 = y0 + dy;
      const wx1 = x1 + dx, wy1 = y1 + dy;
      cx += wx0; cy += wy0;
      // Convert game (x, y) -> Three.js (x, h, -y)
      pushQuad(
        bldPos,
        wx0, hBase, -wy0,
        wx1, hBase, -wy1,
        wx1, hBase + h, -wy1,
        wx0, hBase + h, -wy0,
      );
      const shade = 0.86 + 0.14 * ((k & 1) ? 1 : -0.4);
      pushTriCol(cr, cg, cb, shade);
      pushTriCol(cr, cg, cb, shade);
    }
    cx /= n; cy /= n;
    for (let k = 0; k < n; k++) {
      const [x0, y0] = b.p[k];
      const [x1, y1] = b.p[(k + 1) % n];
      pushTri(
        bldPos,
        cx, hBase + h, -cy,
        x0 + dx, hBase + h, -(y0 + dy),
        x1 + dx, hBase + h, -(y1 + dy),
      );
      pushTriCol(cr, cg, cb, 0.72);
    }
    bldCount++;
  }

  // Streamed river ribbon silhouette from neighbor W.water (fan triangulation for distant skyline)
  const wH = (W?.water_h ?? (hBase - 3.6));
  for (const w of (W?.water || [])) {
    if (!w.p || w.p.length < 3) continue;
    let cx = 0, cy = 0;
    for (const [x, y] of w.p) { cx += x + dx; cy += y + dy; }
    cx /= w.p.length; cy /= w.p.length;
    for (let k = 0; k < w.p.length; k++) {
      const [x0, y0] = w.p[k];
      const [x1, y1] = w.p[(k + 1) % w.p.length];
      pushTri(waterPos, cx, wH, -cy, x0 + dx, wH, -(y0 + dy), x1 + dx, wH, -(y1 + dy));
    }
  }

  return {
    bldPos: new Float32Array(bldPos),
    bldCol: new Float32Array(bldCol),
    waterPos: new Float32Array(waterPos),
    bldCount,
  };
}

self.onmessage = async (ev) => {
  const msg = ev.data;
  if (!msg || msg.type !== 'prefetch') return;
  const { id, dataDir, winter, dx, dy, hBase = 17.5 } = msg;

  const base = new URL(dataDir.endsWith('/') ? dataDir : dataDir + '/', new URL('../', self.location.href)).href;
  const urls = [
    base + 'world.json',
    base + 'height.bin',
    base + 'lawn.bin',
    base + 'lot.bin',
    base + 'm1.webp',
    base + 'm2.webp',
    ...(winter ? [base + 'n2.webp', base + 'n3.webp'] : [base + 'b0.webp', base + 'b1.webp', base + 'b2.webp', base + 'b3.webp']),
  ];

  try {
    const results = await batchFetch(urls, (pct) => {
      self.postMessage({ type: 'progress', id, pct: Math.round(pct * 100) });
    });
    const W = results[0];
    if (!W) {
      self.postMessage({ type: 'error', id, message: 'Missing neighbor world.json' });
      return;
    }
    const geo = buildHorizonGeometry(W, dx, dy, hBase);
    self.postMessage(
      {
        type: 'ready',
        id,
        dx,
        dy,
        bldCount: geo.bldCount,
        bytes: results.reduce((s, r) => s + (r?.byteLength || 0), 0),
        bldPos: geo.bldPos,
        bldCol: geo.bldCol,
        waterPos: geo.waterPos,
      },
      [geo.bldPos.buffer, geo.bldCol.buffer, geo.waterPos.buffer],
    );
  } catch (err) {
    self.postMessage({ type: 'error', id, message: String(err?.message || err) });
  }
};
