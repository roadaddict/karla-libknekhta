// Shared scanned PBR texture & sculpted LatheGeometry helper for Irkutsk landmarks.
// Reuses Poly Haven / ambientCG diffuse+normal map pairs already bundled in tex/.
// Every MeshStandardMaterial returned here automatically inherits core.js Embree GI,
// shadows, and winter snow-on-top shaders.

import * as T from 'three';

const loader = new T.TextureLoader();
const baseTexCache = new Map();
const repTexCache = new Map();
const MAX_CONCURRENT = 6;
let inFlight = 0;
const texQueue = [];
let readyWaiters = [];

export function whenPbrReady() {
  if (inFlight === 0 && texQueue.length === 0) return Promise.resolve();
  return new Promise(res => readyWaiters.push(res));
}

function flushWaiters() {
  if (inFlight === 0 && texQueue.length === 0 && readyWaiters.length > 0) {
    const ws = readyWaiters;
    readyWaiters = [];
    for (const r of ws) r();
  }
}

function pumpQueue() {
  while (inFlight < MAX_CONCURRENT && texQueue.length > 0) {
    const job = texQueue.shift();
    inFlight++;
    loader.load(
      job.path,
      (loaded) => {
        job.tex.image = loaded.image;
        job.tex.needsUpdate = true;
        inFlight--;
        pumpQueue();
        flushWaiters();
      },
      undefined,
      () => {
        inFlight--;
        pumpQueue();
        flushWaiters();
      },
    );
  }
  flushWaiters();
}

export function loadTex(path, srgb = true, repX = 1, repY = 1) {
  const key = `${path}|${srgb ? 1 : 0}|${repX}|${repY}`;
  if (repTexCache.has(key)) return repTexCache.get(key);

  let base = baseTexCache.get(path);
  if (!base) {
    base = new T.Texture();
    base.wrapS = base.wrapT = T.RepeatWrapping;
    base.anisotropy = 8;
    base.colorSpace = srgb ? T.SRGBColorSpace : T.NoColorSpace;
    baseTexCache.set(path, base);
    texQueue.push({ path, tex: base });
    pumpQueue();
  }

  let tex = base;
  if (repX !== 1 || repY !== 1) {
    tex = base.clone();
    tex.wrapS = tex.wrapT = T.RepeatWrapping;
    tex.anisotropy = 8;
    tex.colorSpace = srgb ? T.SRGBColorSpace : T.NoColorSpace;
    tex.repeat.set(repX, repY);
    tex.needsUpdate = true;
    // Ensure cloned texture updates once base image finishes loading
    if (!base.image) {
      const check = () => {
        if (base.image) { tex.image = base.image; tex.needsUpdate = true; }
        else setTimeout(check, 60);
      };
      setTimeout(check, 60);
    }
  }
  repTexCache.set(key, tex);
  return tex;
}

export function pbrMat(texBase, opts = {}) {
  const repX = opts.repX ?? opts.rep ?? 1;
  const repY = opts.repY ?? opts.rep ?? 1;
  const ns = opts.normalScale ?? 0.65;
  const params = {
    color: opts.color ?? 0xffffff,
    roughness: opts.roughness ?? 0.78,
    metalness: opts.metalness ?? 0.0,
    envMapIntensity: opts.envMapIntensity ?? 1.0,
  };
  if (opts.side != null) params.side = opts.side;
  if (opts.emissive != null) params.emissive = opts.emissive;
  if (opts.emissiveIntensity != null) params.emissiveIntensity = opts.emissiveIntensity;
  if (opts.map) {
    params.map = opts.map;
  } else if (!opts.noDiff && texBase) {
    params.map = loadTex(`tex/${texBase}_d.jpg`, true, repX, repY);
  }
  if (!opts.noNorm && texBase) {
    params.normalMap = loadTex(`tex/${texBase}_n.jpg`, false, repX, repY);
    params.normalScale = new T.Vector2(ns, ns);
  }
  const m = new T.MeshStandardMaterial(params);
  if (opts.nosnow) m.defines = { ...m.defines, NOSNOW: '' };
  return m;
}

// Authentic Russian Orthodox bulbous onion dome profile (narrow drum neck -> full belly -> ogee tip)
export function makeOnionDomeGeo(radius = 2.0, height = 3.2, segs = 24) {
  const pts = [
    [0.0, 0.0],
    [0.62, 0.0],
    [0.64, 0.08],
    [0.78, 0.16],
    [0.95, 0.28],
    [1.00, 0.40],
    [0.94, 0.52],
    [0.74, 0.64],
    [0.44, 0.76],
    [0.20, 0.87],
    [0.07, 0.95],
    [0.0, 1.0],
  ].map(([rx, hy]) => new T.Vector2(rx * radius, hy * height));
  return new T.LatheGeometry(pts, segs);
}

// Classical stone urn for gatehouse pillars and promenade balustrades
export function makeUrnGeo(scale = 1.0, segs = 16) {
  const pts = [
    [0.0, 0.0],
    [0.28, 0.0],
    [0.26, 0.08],
    [0.14, 0.16],
    [0.12, 0.28],
    [0.26, 0.40],
    [0.36, 0.56],
    [0.34, 0.70],
    [0.22, 0.80],
    [0.28, 0.88],
    [0.24, 0.94],
    [0.0, 0.96],
  ].map(([rx, hy]) => new T.Vector2(rx * scale, hy * scale));
  return new T.LatheGeometry(pts, segs);
}

// Sculpted bronze standing monument figure (plinth base -> greatcoat skirt -> torso -> shoulders -> head)
export function makeStatueGeo(height = 3.6, segs = 18) {
  const pts = [
    [0.0, 0.0],
    [0.34, 0.0],
    [0.32, 0.06],
    [0.25, 0.14],
    [0.26, 0.34],
    [0.22, 0.50],
    [0.18, 0.58],
    [0.23, 0.69],
    [0.24, 0.77],
    [0.17, 0.81],
    [0.09, 0.84],
    [0.08, 0.88],
    [0.12, 0.92],
    [0.10, 0.97],
    [0.04, 0.995],
    [0.0, 1.0],
  ].map(([rx, hy]) => new T.Vector2(rx * height, hy * height));
  return new T.LatheGeometry(pts, segs);
}
