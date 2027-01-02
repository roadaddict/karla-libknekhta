// Seamless Chunk Streaming & Predictive Neighbor District Prefetch Manager.
// 1) Intra-district 84m spatial chunk streaming (visibility/detail culling)
// 2) Off-thread Web Worker prefetch of adjacent districts + zero-copy 3D horizon skyline mounting
// 3) Seamless drive-through crossing (&seam=1) with live state carry-over and smooth crossfade

import * as T from 'three';
import { districtUrl } from './districts.js';

const CHUNK_SIZE = 84;
const NEAR_DIST = 260;
const MID_DIST = 520;
const PREFETCH_DIST = 420;
const SEAM_DIST = 18;
const SEAM_KEY = 'kl130a-seam-state';

export function readSeamState() {
  try {
    const qs = new URLSearchParams(location.search);
    if (!qs.has('seam')) return null;
    const raw = sessionStorage.getItem(SEAM_KEY);
    if (!raw) return null;
    sessionStorage.removeItem(SEAM_KEY);
    const st = JSON.parse(raw);
    if (!st || Date.now() - (st.ts || 0) > 30000) return null;
    return st;
  } catch {
    return null;
  }
}

export function saveSeamState(state) {
  try {
    sessionStorage.setItem(SEAM_KEY, JSON.stringify({ ...state, ts: Date.now() }));
  } catch { }
}

function gpsOffset(from, to) {
  const cosLat = Math.cos(((from.lat0 + to.lat0) * 0.5) * Math.PI / 180);
  const dx = (to.lon0 - from.lon0) * 111320 * cosLat;
  const dy = (to.lat0 - from.lat0) * 111320;
  return { dx, dy };
}

export class StreamManager {
  constructor({ DISTRICT, DISTRICTS, scene, terr, city, WINTER, TEST }) {
    this.DISTRICT = DISTRICT;
    this.DISTRICTS = DISTRICTS;
    this.scene = scene;
    this.terr = terr;
    this.city = city;
    this.WINTER = WINTER;
    this.TEST = TEST;

    this.chunks = [];
    this.horizonGroup = new T.Group();
    this.horizonGroup.name = 'streamHorizon';
    scene.add(this.horizonGroup);

    this.worker = null;
    this.prefetched = new Set();
    this.loading = new Map();
    this.failed = new Set();
    this.horizonBlds = 0;
    this.horizonMounted = [];
    this.totalBytes = 0;
    this.activeChunks = 0;
    this.crossing = false;
    this.bootT = 0;
    this.lastCheck = -9;

    this._pillEl = document.getElementById('streamstat');
    this._fadeEl = document.getElementById('seamfade');

    this._indexCityChunks();
    this._initWorker();
  }

  _indexCityChunks() {
    if (!this.city?.group) return;
    const tmpBox = new T.Box3();
    for (const obj of this.city.group.children) {
      if (!obj.isMesh || obj.userData?.keep) continue;
      if (!obj.geometry?.boundingSphere) obj.geometry?.computeBoundingSphere();
      const s = obj.geometry?.boundingSphere;
      if (!s) continue;
      // Only manage medium/small localized chunk meshes; leave large district-wide strips alone
      if (s.radius > 260) continue;
      tmpBox.setFromObject(obj);
      const center = tmpBox.getCenter(new T.Vector3());
      const cell = `${Math.floor((center.x + 340) / CHUNK_SIZE)}_${Math.floor((-center.z + 340) / CHUNK_SIZE)}`;
      this.chunks.push({ obj, center, radius: s.radius, cell, tier: 0 });
    }
    this.activeChunks = this.chunks.length;
  }

  _initWorker() {
    try {
      this.worker = new Worker(new URL('./stream.worker.js', import.meta.url), { type: 'module' });
      this.worker.onmessage = (ev) => this._onWorkerMsg(ev.data);
      this.worker.onerror = (err) => {
        console.warn('[stream] worker error', err?.message || err);
        this.worker = null;
      };
    } catch {
      this.worker = null;
    }
  }

  _onWorkerMsg(msg) {
    if (!msg) return;
    if (msg.type === 'progress') {
      this.loading.set(msg.id, msg.pct);
      this._updatePill(`Streaming ${this.DISTRICTS[msg.id]?.shortName || msg.id}… ${msg.pct}%`);
    } else if (msg.type === 'ready') {
      this.loading.delete(msg.id);
      this.prefetched.add(msg.id);
      this.totalBytes += msg.bytes || 0;
      this._mountHorizon(msg);
      this._updatePill(null);
    } else if (msg.type === 'error') {
      this.loading.delete(msg.id);
      this.failed.add(msg.id);
      this._updatePill(null);
    }
  }

  _mountHorizon({ id, bldPos, bldCol, waterPos, bldCount }) {
    if (bldPos?.length) {
      const geo = new T.BufferGeometry();
      geo.setAttribute('position', new T.BufferAttribute(bldPos, 3));
      geo.setAttribute('color', new T.BufferAttribute(bldCol, 3));
      geo.computeVertexNormals();
      const mat = new T.MeshStandardMaterial({
        vertexColors: true,
        roughness: 0.88,
        metalness: 0.05,
        emissive: this.WINTER ? 0x1a2638 : 0x000000,
        emissiveIntensity: this.WINTER ? 0.35 : 0,
      });
      const mesh = new T.Mesh(geo, mat);
      mesh.name = `horizon_${id}`;
      mesh.frustumCulled = true;
      this.horizonGroup.add(mesh);
    }
    if (waterPos?.length) {
      const wGeo = new T.BufferGeometry();
      wGeo.setAttribute('position', new T.BufferAttribute(waterPos, 3));
      wGeo.computeVertexNormals();
      const wMat = new T.MeshStandardMaterial({
        color: this.WINTER ? 0x102438 : 0x20587a,
        roughness: 0.25,
        metalness: 0.55,
        side: T.DoubleSide,
      });
      const wMesh = new T.Mesh(wGeo, wMat);
      wMesh.name = `horizon_water_${id}`;
      this.horizonGroup.add(wMesh);
    }
    this.horizonBlds += bldCount || 0;
    if (!this.horizonMounted.includes(id)) this.horizonMounted.push(id);
  }

  _updatePill(text) {
    if (!this._pillEl) return;
    if (!text) {
      this._pillEl.hidden = true;
      return;
    }
    this._pillEl.textContent = text;
    this._pillEl.hidden = false;
  }

  prefetch(targetId) {
    if (!this.worker || !targetId || targetId === this.DISTRICT.id) return;
    if (this.prefetched.has(targetId) || this.loading.has(targetId) || this.failed.has(targetId)) return;
    const target = this.DISTRICTS[targetId];
    if (!target) return;
    const { dx, dy } = gpsOffset(this.DISTRICT, target);
    const dataBaseUrl = new URL(target.dataDir.replace(/\/?$/, '/'), location.href).href;
    this.loading.set(targetId, 0);
    const hBase = this.terr ? this.terr.at(this.DISTRICT.home[0], this.DISTRICT.home[1]) : 17.5;
    this.worker.postMessage({
      type: 'prefetch',
      id: targetId,
      dataDir: dataBaseUrl,
      winter: this.WINTER,
      dx,
      dy,
      hBase,
    });
  }

  update(camPos, S, G, dt) {
    this.bootT += dt;
    // Spatial chunk streaming visibility tier update (~every 0.15s)
    if (G.t - this.lastCheck > 0.15 || this.TEST) {
      this.lastCheck = G.t;
      let active = 0;
      for (const ch of this.chunks) {
        const d = ch.center.distanceTo(camPos) - ch.radius;
        const tier = d <= NEAR_DIST ? 0 : d <= MID_DIST ? 1 : 2;
        if (tier !== ch.tier) {
          ch.tier = tier;
          // Far non-shadow details stay visible up to fog; hide extreme off-edge micro chunks
          ch.obj.visible = tier < 2 || ch.radius > 38;
        }
        if (ch.obj.visible) active++;
      }
      this.activeChunks = active;

      // Predictive prefetch of linked neighbor district (when idle-booted or approaching corridor)
      const portal = this.DISTRICT.portal;
      if (portal) {
        const pd = Math.hypot(portal.x - S.x, portal.y - S.y);
        if (pd < PREFETCH_DIST || this.bootT > 1.5) {
          this.prefetch(portal.to);
        }
        // True seamless drive-through transition when riding across corridor boundary
        if (!this.TEST && !this.crossing && G.run && Math.abs(S.v) > 0.5 && pd < SEAM_DIST) {
          this.triggerSeam(portal.to, S, G);
        }
      }
    }
  }

  triggerSeam(toId, S, G) {
    if (this.crossing || !this.DISTRICTS[toId]) return;
    this.crossing = true;
    saveSeamState({
      from: this.DISTRICT.id,
      veh: window.PICK || S.kind || 'jawa',
      v: S.v,
      h: S.h,
      cash: G.cash,
      hp: G.hp,
      papers: G.papers,
      clock: G.clock,
    });
    if (this._fadeEl) this._fadeEl.classList.add('on');
    const url = districtUrl(toId, this.WINTER ? 'winter' : 'autumn') + '&seam=1';
    setTimeout(() => { location.href = url; }, 190);
  }

  stats() {
    return {
      district: this.DISTRICT.id,
      totalChunks: this.chunks.length,
      activeChunks: this.activeChunks,
      workerActive: Boolean(this.worker),
      prefetched: [...this.prefetched],
      loading: Object.fromEntries(this.loading.entries()),
      horizonMounted: [...this.horizonMounted],
      horizonBlds: this.horizonBlds,
      prefetchedMB: +(this.totalBytes / 1048576).toFixed(2),
    };
  }
}
