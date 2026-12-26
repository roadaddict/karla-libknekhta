// Real people: scanned-look models on a 22-bone skeleton, motion-captured clips, posed on the CPU once per frame and drawn in batches.
// Models and standing clips: Microsoft Rocketbox (MIT). Walks: CMU motion capture. Bone matrices of everyone in view go into one float texture.
import * as T from 'three';
import { img, NOISE, U } from './core.js';

const NB = 22, ROW = NB * 3, HEAD = 5, RUA = 11, RCL = 10, RFO = 12, RHA = 13;
const SKIN = /* glsl */`
attribute vec4 aJ,aW; attribute vec2 aUv; attribute float aF; attribute vec4 iT; attribute vec2 iR; uniform highp sampler2D uPose; varying vec3 vU; varying vec4 vTint; varying float vF;
mat4 bone(float j){ int x=int(j+.5)*3,y=int(iR.x+.5); vec4 a=texelFetch(uPose,ivec2(x,y),0),b=texelFetch(uPose,ivec2(x+1,y),0),c=texelFetch(uPose,ivec2(x+2,y),0); return mat4(a.x,b.x,c.x,0.,a.y,b.y,c.y,0.,a.z,b.z,c.z,0.,a.w,b.w,c.w,1.); }
mat4 skin(){ mat4 m=bone(aJ.x)*aW.x+bone(aJ.y)*aW.y; if(aW.z>.004)m+=bone(aJ.z)*aW.z+bone(aJ.w)*aW.w; return m; }`;
export async function loadHumans(q, dir) {
  const full = q.ppl === 2, small = q.ppl !== 2, [buf, buh] = await Promise.all([fetch('ppl/ppl.bin').then(r => r.arrayBuffer()), full ? fetch('ppl/ppl_h.bin').then(r => r.arrayBuffer()) : null]);
  const hl = new DataView(buf).getUint32(0, true), H = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 4, hl))), off = 4 + hl, tw = small ? 768 : 1536, th = small ? 512 : 1024, L = H.who.length;
  const arr = (w, h, srgb) => { const t = new T.DataArrayTexture(new Uint8Array(w * h * L * 4), w, h, L); if (srgb) t.colorSpace = T.SRGBColorSpace; t.generateMipmaps = true; t.minFilter = T.LinearMipmapLinearFilter; t.magFilter = T.LinearFilter; t.anisotropy = small ? 2 : 6; return t; };
  const col = arr(tw, th, true), nrm = q.ppl ? arr(768, 512, false) : null, cv = new OffscreenCanvas(tw, th), cx = cv.getContext('2d', { willReadFrequently: true });
  const pour = async (t, url, w, h, i) => { const im = await img(url); if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h; } cx.clearRect(0, 0, w, h); cx.drawImage(im, 0, 0, w, h); t.image.data.set(cx.getImageData(0, 0, w, h).data, i * w * h * 4); im.close(); };
  for (let i = 0; i < L; i++) await pour(col, `ppl/${small ? 's/' : ''}${H.who[i].id}.webp`, tw, th, i); if (nrm) for (let i = 0; i < L; i++) await pour(nrm, `ppl/${H.who[i].id}_n.webp`, 768, 512, i); col.needsUpdate = true; if (nrm) nrm.needsUpdate = true;
  for (const t of [col, nrm]) if (t) t.onUpdate = () => { t.image.data = null; t.onUpdate = null; };
  const clips = {}; for (const k in H.clips) { const c = H.clips[k], s = new Int16Array(buf, off + c.o, c.n * NB * 4), f = new Float32Array(s.length); for (let i = 0; i < f.length; i++) f[i] = s[i] / 32767; clips[k] = { q: f, t: Float32Array.from(c.t), n: c.n, fps: c.fps, len: c.n / c.fps, stride: c.stride, c: c.c }; }
  const cls = {}; for (const k in H.cls) { const c = H.cls[k]; cls[k] = { off: Float32Array.from(c.off.flat()), ib: Float32Array.from(c.rb.flatMap(q => [-q[0], -q[1], -q[2], q[3]])), pb: Float32Array.from(c.pb.flat()) }; }
  const geo = (b, o, nv, ni) => { const g = new T.BufferGeometry(), s = new T.InterleavedBuffer(new Int16Array(b, o, nv * 12), 12), P = new Float32Array(nv * 3), n8 = new Int8Array(b, o, nv * 24), u8 = new Uint8Array(b, o, nv * 24), u16 = new Uint16Array(b, o, nv * 12), N = new Int8Array(nv * 4), UV = new Uint16Array(nv * 2), J = new Uint8Array(nv * 4), W = new Uint8Array(nv * 4), F = new Uint8Array(nv);
    for (let i = 0; i < nv; i++) { for (let k = 0; k < 3; k++) { P[i * 3 + k] = s.array[i * 12 + k] / 8000; N[i * 4 + k] = n8[i * 24 + 8 + k]; } F[i] = u8[i * 24 + 6]; UV[i * 2] = u16[i * 12 + 6]; UV[i * 2 + 1] = u16[i * 12 + 7]; for (let k = 0; k < 4; k++) { J[i * 4 + k] = u8[i * 24 + 16 + k]; W[i * 4 + k] = u8[i * 24 + 20 + k]; } }
    g.setAttribute('position', new T.BufferAttribute(P, 3)); g.setAttribute('normal', new T.BufferAttribute(N, 4, true)); g.setAttribute('aUv', new T.BufferAttribute(UV, 2, true)); g.setAttribute('aJ', new T.BufferAttribute(J, 4)); g.setAttribute('aW', new T.BufferAttribute(W, 4, true)); g.setAttribute('aF', new T.BufferAttribute(F, 1)); g.setIndex(new T.BufferAttribute(new Uint16Array(b, o + nv * 24, ni), 1)); return g; };
  const who = H.who.map(w => ({ id: w.id, c: w.c, g: [full ? geo(buh, ...w.l[0]) : null, geo(buf, off + w.l[1][0], w.l[1][1], w.l[1][2]), geo(buf, off + w.l[2][0], w.l[2][1], w.l[2][2])] }));
  return { clips, cls, who, col, nrm, par: H.par, L };
}
export function crowd(D, q, max = 128) {
  const group = new T.Group(), data = new Float32Array(ROW * max * 4), tex = new T.DataTexture(data, ROW, max, T.RGBAFormat, T.FloatType); tex.minFilter = tex.magFilter = T.NearestFilter; tex.generateMipmaps = false; const all = [], ups = { value: tex };
  const mat = new T.MeshStandardMaterial({ roughness: .8 }); mat.defines = { ...(D.nrm ? { NMAP: '' } : {}) }; mat.onBeforeCompile = s => {
    s.uniforms.uPose = ups; s.uniforms.uCol = { value: D.col }; if (D.nrm) s.uniforms.uNrm = { value: D.nrm };
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\n' + SKIN).replace('#include <beginnormal_vertex>', 'mat4 sk=skin();vec3 objectNormal=normalize(mat3(sk)*normal);vU=vec3(aUv,iR.y);vF=aF;vTint=iT;').replace('#include <begin_vertex>', 'vec3 transformed=(sk*vec4(position,1.)).xyz;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
      uniform lowp sampler2DArray uCol; varying vec3 vU; varying vec4 vTint; varying float vF; float skinK;
      #ifdef NMAP
      uniform lowp sampler2DArray uNrm;
      #endif
      vec3 hueR(vec3 c,float a){ const vec3 k=vec3(.57735); float co=cos(a); return c*co+cross(k,c)*sin(a)+k*dot(k,c)*(1.-co); }`)
      .replace('#include <map_fragment>', `vec4 tx=texture(uCol,vU); if(vF>.5){ if(tx.a<.42)discard; skinK=0.; } else { float top=smoothstep(.83,.9,tx.a),bot=smoothstep(.45,.55,tx.a)*(1.-top); vec3 c=tx.rgb;
        c=mix(c,max(hueR(c,vTint.x),0.)*vTint.y,top); c=mix(c,max(hueR(c,vTint.z),0.)*vTint.w,bot); tx.rgb=c; skinK=(1.-top-bot)*smoothstep(.02,.10,tx.r-tx.b)*smoothstep(.10,.26,tx.r); } diffuseColor.rgb*=tx.rgb;`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor=mix(.86,.52,skinK);')
      .replace('#include <normal_fragment_maps>', `#ifdef NMAP
        if(vF<.5){ vec3 nt=texture(uNrm,vU).xyz*2.-1.; nt.xy*=1.15; vec3 q0=dFdx(vViewPosition),q1=dFdy(vViewPosition); vec2 s0=dFdx(vU.xy),s1=dFdy(vU.xy); vec3 q1p=cross(q1,normal),q0p=cross(normal,q0); vec3 tg=q1p*s0.x+q0p*s1.x,bt=q1p*s0.y+q0p*s1.y; float dt=max(dot(tg,tg),dot(bt,bt)); float sc=dt==0.?0.:inversesqrt(dt); normal=normalize(-tg*(nt.x*sc)+bt*(nt.y*sc)+normal*nt.z); }
        #endif`)
      .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
        { float nl=dot(geometryNormal,directLight.direction); float wr=max((nl+.42)/1.42,0.)-max(nl,0.); reflectedLight.directDiffuse+=gSun*gShadow*diffuseColor.rgb*wr*mix(vec3(.10),vec3(.46,.16,.09),skinK);   // light bleeds through skin a little
          float rim=pow(1.-max(dot(geometryNormal,geometryViewDir),0.),4.); reflectedLight.directDiffuse+=gSun*gShadow*diffuseColor.rgb*rim*.35*max(dot(-geometryViewDir,directLight.direction)*.5+.5,0.); }`);
  }; mat.customProgramCacheKey = () => 'human' + (D.nrm ? 1 : 0);
  const dep = new T.MeshDepthMaterial({ depthPacking: T.RGBADepthPacking }); dep.onBeforeCompile = s => { s.uniforms.uPose = ups; s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\n' + SKIN).replace('#include <begin_vertex>', 'vec3 transformed=(skin()*vec4(position,1.)).xyz;if(aF>.5)transformed=vec3(0.,-900.,0.);'); }; dep.customProgramCacheKey = () => 'humanD';
  const sets = D.who.map((w, wi) => w.g.map(g0 => { if (!g0) return null; const cap = 40, g = new T.InstancedBufferGeometry(); for (const k in g0.attributes) g.setAttribute(k, g0.attributes[k]); g.setIndex(g0.index); const R = new T.InstancedBufferAttribute(new Float32Array(cap * 2), 2), C = new T.InstancedBufferAttribute(new Float32Array(cap * 4), 4); g.setAttribute('iR', R); g.setAttribute('iT', C); g.instanceCount = 0; const m = new T.Mesh(g, mat); m.customDepthMaterial = dep; m.frustumCulled = false; m.castShadow = m.receiveShadow = true; m.visible = false; group.add(m); return { m, g, R, C, n: 0, cap }; }));
  const Q = new Float32Array(NB * 4), P = new Float32Array(NB * 3), l = new Float32Array(4), par = D.par;
  // blend = second clip and its weight; arm = [pose clip, weight] for the throwing arm; look = extra turn of the head
  function pose(o, row) {
    const c = D.cls[D.who[o.w].c], A = o.clip, B = o.clip2, w = B ? o.mix : 0, fa = o.t * A.fps % A.n, a0 = Math.floor(fa) * NB * 4, a1 = (Math.floor(fa) + 1) % A.n * NB * 4, xa = fa % 1, fb = B ? o.t2 * B.fps % B.n : 0, b0 = Math.floor(fb) * NB * 4, b1 = B ? (Math.floor(fb) + 1) % B.n * NB * 4 : 0, xb = fb % 1, s = o.s, ry = o.ry, sy = Math.sin(ry / 2), cy = Math.cos(ry / 2);
    const i0 = Math.floor(fa) * 3, i1 = (Math.floor(fa) + 1) % A.n * 3, j0 = Math.floor(fb) * 3; let tx = A.t[i0] * (1 - xa) + A.t[i1] * xa, ty = A.t[i0 + 1] * (1 - xa) + A.t[i1 + 1] * xa, tz = A.t[i0 + 2] * (1 - xa) + A.t[i1 + 2] * xa; if (w) { tx += (B.t[j0] - tx) * w; ty += (B.t[j0 + 1] - ty) * w; tz += (B.t[j0 + 2] - tz) * w; }
    { const f = c.pb[1] / D.cls[A.c].pb[1]; tx *= f; ty *= f; tz *= f; } if (o.lie) { const t = ty; ty = tz; tz = -t; }
    const S = Math.sin(ry), K = Math.cos(ry), base = row * ROW * 4;
    for (let b = 0; b < NB; b++) {
      const k = b * 4; let x = 0, y = 0, z = 0, v = 0; { const p = a0 + k, r = a1 + k, d = A.q[p] * A.q[r] + A.q[p + 1] * A.q[r + 1] + A.q[p + 2] * A.q[r + 2] + A.q[p + 3] * A.q[r + 3] < 0 ? -xa : xa, e = 1 - xa; x = A.q[p] * e + A.q[r] * d; y = A.q[p + 1] * e + A.q[r + 1] * d; z = A.q[p + 2] * e + A.q[r + 2] * d; v = A.q[p + 3] * e + A.q[r + 3] * d; }
      if (w) { const p = b0 + k, d = x * B.q[p] + y * B.q[p + 1] + z * B.q[p + 2] + v * B.q[p + 3] < 0 ? -w : w, e = 1 - w; x = x * e + B.q[p] * d; y = y * e + B.q[p + 1] * d; z = z * e + B.q[p + 2] * d; v = v * e + B.q[p + 3] * d; }
      if (o.arms && b >= RCL && b <= RHA) for (const [cl, u] of o.arms) if (u > .001) { const d = x * cl.q[k] + y * cl.q[k + 1] + z * cl.q[k + 2] + v * cl.q[k + 3] < 0 ? -u : u, e = 1 - u; x = x * e + cl.q[k] * d; y = y * e + cl.q[k + 1] * d; z = z * e + cl.q[k + 2] * d; v = v * e + cl.q[k + 3] * d; }
      const n = 1 / Math.hypot(x, y, z, v); x *= n; y *= n; z *= n; v *= n; const p = par[b]; if (p < 0 && o.lie) { const k = Math.SQRT1_2, a = x, f = y, g = z, h = v; x = k * (a - h); y = k * (f + g); z = k * (g - f); v = k * (h + a); } let X, Y, Z, V;
      if (p < 0) { X = cy * x + sy * z; Y = cy * y + sy * v; Z = cy * z - sy * x; V = cy * v - sy * y; P[0] = o.px3 + s * (K * tx + S * tz); P[1] = o.py3 + s * ty; P[2] = o.pz3 + s * (-S * tx + K * tz); }
      else { const i = p * 4, a = Q[i], f = Q[i + 1], g = Q[i + 2], h = Q[i + 3]; X = h * x + a * v + f * z - g * y; Y = h * y - a * z + f * v + g * x; Z = h * z + a * y - f * x + g * v; V = h * v - a * x - f * y - g * z; const ox = c.off[b * 3] * s, oy = c.off[b * 3 + 1] * s, oz = c.off[b * 3 + 2] * s, ux = 2 * (f * oz - g * oy), uy = 2 * (g * ox - a * oz), uz = 2 * (a * oy - f * ox); P[b * 3] = P[p * 3] + ox + h * ux + f * uz - g * uy; P[b * 3 + 1] = P[p * 3 + 1] + oy + h * uy + g * ux - a * uz; P[b * 3 + 2] = P[p * 3 + 2] + oz + h * uz + a * uy - f * ux; }
      if (b === HEAD && o.look) { const h2 = Math.sin(o.look / 2), h1 = Math.cos(o.look / 2), a = X, f = Y, g = Z, h = V; X = h1 * a + h2 * g; Y = h1 * f + h2 * h; Z = h1 * g - h2 * a; V = h1 * h - h2 * f; }
      Q[k] = X; Q[k + 1] = Y; Q[k + 2] = Z; Q[k + 3] = V;
      const a = c.ib[k], f = c.ib[k + 1], g = c.ib[k + 2], h = c.ib[k + 3], qx = V * a + X * h + Y * g - Z * f, qy = V * f - X * g + Y * h + Z * a, qz = V * g + X * f - Y * a + Z * h, qw = V * h - X * a - Y * f - Z * g, m00 = (1 - 2 * (qy * qy + qz * qz)) * s, m01 = 2 * (qx * qy - qz * qw) * s, m02 = 2 * (qx * qz + qy * qw) * s, m10 = 2 * (qx * qy + qz * qw) * s, m11 = (1 - 2 * (qx * qx + qz * qz)) * s, m12 = 2 * (qy * qz - qx * qw) * s, m20 = 2 * (qx * qz - qy * qw) * s, m21 = 2 * (qy * qz + qx * qw) * s, m22 = (1 - 2 * (qx * qx + qy * qy)) * s, bx = c.pb[b * 3], by = c.pb[b * 3 + 1], bz = c.pb[b * 3 + 2], t = base + b * 12;
      data[t] = m00; data[t + 1] = m01; data[t + 2] = m02; data[t + 3] = P[b * 3] - (m00 * bx + m01 * by + m02 * bz); data[t + 4] = m10; data[t + 5] = m11; data[t + 6] = m12; data[t + 7] = P[b * 3 + 1] - (m10 * bx + m11 * by + m12 * bz); data[t + 8] = m20; data[t + 9] = m21; data[t + 10] = m22; data[t + 11] = P[b * 3 + 2] - (m20 * bx + m21 * by + m22 * bz);
    }
    if (o.hand) { const i = RHA * 3, k = RHA * 4; o.hand.position.set(P[i], P[i + 1], P[i + 2]); o.hand.quaternion.set(Q[k], Q[k + 1], Q[k + 2], Q[k + 3]); }
  }
  let order = null; for (const s of sets) for (const e of s) if (e) { e.m.onBeforeShadow = () => { e.g.instanceCount = e.ns; }; e.m.onAfterShadow = () => { e.g.instanceCount = e.n; }; }
  const hue = q.ppl === 2 ? [9, 30] : q.ppl === 1 ? [0, 17] : [0, 8];
  return { group, all, D, mirror(on) { for (const s of sets) for (const e of s) if (e) { e.g.instanceCount = on ? e.nm : e.n; e.m.visible = e.g.instanceCount > 0; } },
    add(id, o) { const w = D.who.findIndex(e => e.id === id); const a = { w, s: 1, ry: 0, px3: 0, py3: 0, pz3: 0, t: Math.random() * 9, t2: Math.random() * 9, mix: 0, look: 0, tint: [0, 1, 0, 1], on: true, ...o }; if (typeof a.clip === 'string') a.clip = D.clips[a.clip]; if (typeof a.clip2 === 'string') a.clip2 = D.clips[a.clip2]; all.push(a); return a; },
    update(cam, dir, far) { let r = 0; for (const s of sets) for (const e of s) if (e) e.n = e.ns = e.nm = 0; for (const o of all) o.dd = o.on ? Math.hypot(o.px3 - cam.x, o.pz3 - cam.z) : 1e9; order ||= all.slice(); if (order.length !== all.length) order = all.slice(); order.sort((a, b) => a.dd - b.dd);
      for (const o of order) { o.seen = false; if (!o.on || r >= max) continue; const dx = o.px3 - cam.x, dz = o.pz3 - cam.z, d = o.dd; if (d > far || (d > 9 && dx * dir.x + dz * dir.z < d * .3)) continue; const lv = d < hue[0] ? 0 : d < hue[1] ? 1 : 2, e = sets[o.w][lv] || sets[o.w][1]; if (e.n >= e.cap) continue; pose(o, r); e.R.setXY(e.n, r, o.w); e.C.setXYZW(e.n, ...o.tint); e.n++; if (d < 42) e.ns = e.n; if (d < 26) e.nm = e.n; r++; o.seen = true; }
      tex.needsUpdate = r > 0; for (const s of sets) for (const e of s) if (e) { e.g.instanceCount = e.n; e.m.visible = e.n > 0; if (e.n) e.R.needsUpdate = e.C.needsUpdate = true; } } };
}
