// Motion matching: every few frames the walker looks through five minutes of real walking (CMU motion capture: starts, stops, turns, veers, quick side steps)
// for the moment that best continues his pose and leads where he wants to go. Left and right are mirrored on the fly.
const DIM = 26, W = [.8, .8, .8, .8, .8, .8, .7, .7, .7, .7, .7, .7, 1, 1, 1.5, 1.5, 1.5, 1.5, 1.5, 1.5, 1.1, 1.1, 1.1, 1.1, 1.1, 1.1];
export function motionDB(buf, off, H) {
  const n = H.n, q = new Int16Array(buf, off, n * 66); let p = off + n * 132; p += -p & 3; const td = new Int16Array(buf, p, n * 6); p += n * 12; const f0 = new Int16Array(buf, p, n * DIM); p += n * DIM * 2; const con = new Uint8Array(buf, p, n);
  const F = new Float32Array(n * DIM), G = [[0, 6], [6, 12], [12, 14], [14, 20], [20, 26]], K = new Float32Array(DIM); for (const [a, b] of G) { let m = new Float64Array(DIM), v = 0; for (let i = 0; i < n; i++) for (let k = a; k < b; k++) m[k] += f0[i * DIM + k] / 6000 / n; for (let i = 0; i < n; i++) for (let k = a; k < b; k++) v += (f0[i * DIM + k] / 6000 - m[k]) ** 2; const s = Math.sqrt(v / n / (b - a)); for (let k = a; k < b; k++) K[k] = W[k] / s; }
  for (let i = 0; i < n; i++) for (let k = 0; k < DIM; k++) F[i * DIM + k] = f0[i * DIM + k] / 6000 * K[k];
  const end = new Int32Array(n), ok = new Uint8Array(n), sty = new Uint8Array(n); { let a = 0; let g = 0; for (const L of H.seg) { const st = H.st?.[g++] ?? 0, tail = st === 7 ? 12 : 24; for (let i = a; i < a + L; i++) { end[i] = a + L - 2; ok[i] = i < a + L - tail ? 1 : 0; sty[i] = st; } a += L; } }
  const spd = i => Math.hypot(td[i * 6 + 3], td[i * 6 + 5]) / 200000 * 30; let still = 0, sb = 9; for (let i = 0; i < n; i++) if (ok[i] && sty[i] === 0) { let s = spd(i); for (let k = 0; k < 12; k++) s += Math.abs(f0[i * DIM + 6 + k % 6]) / 6000 * .1; if (s < sb) { sb = s; still = i; } }
  const Q = new Float32Array(DIM), SWAP = [3, 4, 5, 0, 1, 2, 9, 10, 11, 6, 7, 8]; let evals = 0;
  // everyone has a gait of his own (1, 2 men, 3 women, 4 old people, 5 swaggering lads, 6 children): his own takes come first, neutral ones (0) help with turns and
  // stops, other people's are a last resort; 7 is jumping aside
  const PEN = Array.from({ length: 8 }, (_, s) => Float32Array.from({ length: 8 }, (_, k) => k === 7 ? 40 : k === s ? 0 : k === 0 ? (s === 4 ? 2.2 : .9) : s === 4 || k === 4 ? 7 : s < 3 && k < 3 ? 1.6 : 4)); PEN[7].set([2, 2, 2, 2.5, 6, 3, 2.5, 0]);
  // pose part of the query is the frame on show, the path part comes from the walker; the mirror image is matched by mirroring the question
  function find(cur, mir, T, wPose = 1, style = 1, past = null) {
    const pen = PEN[style];
    let best = 1e9, bi = -1, bm = 0; const b = cur * DIM;
    for (let m = 0; m < 2; m++) {
      const sx = m ? -1 : 1; if (m === mir) for (let k = 0; k < 14; k++) Q[k] = F[b + k]; else { for (let k = 0; k < 12; k++) Q[k] = F[b + SWAP[k]] * (k % 3 === 0 ? -1 : 1); Q[12] = -F[b + 12]; Q[13] = F[b + 13]; }
      for (let k = 0; k < 6; k++) { Q[14 + k] = T[k] * K[14 + k] * (k & 1 ? 1 : sx); Q[20 + k] = T[6 + k] * K[20 + k] * (k & 1 ? 1 : sx); }
      for (let i = 0; i < n; i++) { if (!ok[i]) continue; const a = i * DIM; let c = pen[sty[i]]; if (c >= best) continue; for (let k = 14; k < DIM; k++) { const d = F[a + k] - Q[k]; c += d * d; } if (c >= best) continue; let e = 0; for (let k = 0; k < 14; k++) { const d = F[a + k] - Q[k]; e += d * d; } c += e * wPose; if (c < best && past) for (let k = 0; k < past.length; k++) if (Math.abs(past[k] - i) < 14) { c += 2.4 - .28 * k; break; } if (c < best) { best = c; bi = i; bm = m; } }
    } evals++; return [bi, bm, best];
  }
  function cost(i, m, T, style = 1) { const a = i * DIM, sx = m ? -1 : 1; let c = PEN[style][sty[i]]; for (let k = 0; k < 6; k++) { const d = F[a + 14 + k] - T[k] * K[14 + k] * (k & 1 ? 1 : sx), e = F[a + 20 + k] - T[6 + k] * K[20 + k] * (k & 1 ? 1 : sx); c += d * d + e * e; } return c; }
  return { n, sty, still, end, spd, find, cost, get evals() { return evals; }, contact: (f, m) => { const c = con[f]; return m ? (c & 1) << 1 | c >> 1 : c; },
    // where the root goes from this frame to the next: sideways, ahead, turn
    root(f, m, o) { const i = f * 6, s = m ? -1 : 1; o[0] = td[i + 3] / 200000 * s; o[1] = td[i + 5] / 200000; o[2] = td[i + 4] / 200000 * s; },
    hip(f, x, m, o) { const i = f * 6, j = Math.min(f + 1, end[f] + 1) * 6; o[0] = (td[i] * (1 - x) + td[j] * x) / 8000 * (m ? -1 : 1); o[1] = (td[i + 1] * (1 - x) + td[j + 1] * x) / 8000; o[2] = (td[i + 2] * (1 - x) + td[j + 2] * x) / 8000; },
    // local rotation of bone b (counted for the un-mirrored body) into out at k
    pose(f, x, m, sw, par, out) { const g = Math.min(f + 1, end[f] + 1); for (let b = 0; b < 22; b++) { const s = m ? sw[b] : b, i = (f * 22 + s) * 3, j = (g * 22 + s) * 3, ax = q[i] / 32767, ay = q[i + 1] / 32767, az = q[i + 2] / 32767, aw = Math.sqrt(Math.max(0, 1 - ax * ax - ay * ay - az * az)), bx = q[j] / 32767, by = q[j + 1] / 32767, bz = q[j + 2] / 32767, bw = Math.sqrt(Math.max(0, 1 - bx * bx - by * by - bz * bz)), t = ax * bx + ay * by + az * bz + aw * bw < 0 ? -x : x, e = 1 - x; let X = ax * e + bx * t, Y = ay * e + by * t, Z = az * e + bz * t, V = aw * e + bw * t; const r = 1 / Math.hypot(X, Y, Z, V); X *= r; Y *= r; Z *= r; V *= r;
      if (m) { if (par[b] < 0) { const a = X, c = -Y, d = -Z, w = V; X = d; Y = -w; Z = -a; V = c; } else { X = -X; Y = -Y; } } const k = b * 4; out[k] = X; out[k + 1] = Y; out[k + 2] = Z; out[k + 3] = V; } } };
}
