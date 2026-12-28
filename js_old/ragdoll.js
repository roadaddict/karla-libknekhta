// A body that falls. Eighteen joints as particles, solved with position-based dynamics in many small substeps (cheaper and stiffer than many iterations):
// bones keep their length, the trunk is braced like a box, knees and elbows bend one way only, hips and shoulders have limits, the ground grips.
// It is an active ragdoll: it starts from the walking pose and its speed, puts the hands out while falling, holds the head, goes limp only at the end, then gets up through a crouch.
const J = [0, 3, 4, 5, 7, 8, 9, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21], TOP = 22, N = 23, H = 1 / 240, G = 9.81;
const RAD = new Float32Array(N).fill(.05); for (const [i, r] of [[0, .115], [3, .125], [4, .07], [5, .09], [22, .07], [7, .07], [11, .07], [9, .035], [13, .035], [14, .10], [18, .10], [15, .06], [19, .06], [16, .06], [20, .06], [17, .03], [21, .03]]) RAD[i] = r;
const IM = new Float32Array(N).fill(0); for (const i of [...J, TOP]) IM[i] = 1; for (const [i, w] of [[0, .22], [3, .20], [4, .5], [5, .45], [22, .6], [14, .35], [18, .35], [7, .5], [11, .5], [9, 1.6], [13, 1.6], [17, 1.8], [21, 1.8]]) IM[i] = w;   // inverse masses: heavy trunk, light hands and feet
const BONE = [[0, 3], [3, 4], [4, 5], [5, 22], [4, 22, .6], [3, 5, .5], [3, 7], [3, 11], [7, 11], [4, 7], [4, 11], [0, 14], [0, 18], [14, 18], [3, 14, .35], [3, 18, .35], [7, 14, .12], [11, 18, .12], [7, 18, .12], [11, 14, .12], [7, 8], [8, 9], [11, 12], [12, 13], [14, 15], [15, 16], [16, 17], [15, 17, .25], [18, 19], [19, 20], [20, 21], [19, 21, .25]];
const APART = [[7, 9, .19], [11, 13, .19], [14, 16, .34], [18, 20, .34], [15, 19, .13], [16, 20, .12], [9, 0, .20], [13, 0, .20], [8, 3, .20], [12, 3, .20], [22, 7, .20], [22, 11, .20], [5, 0, .44], [15, 3, .30], [19, 3, .30], [9, 13, .08]];
const qm = (a, b) => [a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1], a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0], a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3], a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2]], qc = a => [-a[0], -a[1], -a[2], a[3]], qn = a => { const l = 1 / (Math.hypot(...a) || 1); return a.map(v => v * l); };
const qv = (q, v) => { const [a, b, c, d] = q, [x, y, z] = v, ux = 2 * (b * z - c * y), uy = 2 * (c * x - a * z), uz = 2 * (a * y - b * x); return [x + d * ux + b * uz - c * uy, y + d * uy + c * ux - a * uz, z + d * uz + a * uy - b * ux]; };
const cr = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], dt3 = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], nz = a => { const l = Math.hypot(...a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
export const arc = (a, b) => { a = nz(a); b = nz(b); const d = dt3(a, b); if (d < -.9995) { const x = nz(Math.abs(a[0]) < .8 ? cr(a, [1, 0, 0]) : cr(a, [0, 1, 0])); return [x[0], x[1], x[2], 0]; } const c = cr(a, b); return qn([c[0], c[1], c[2], 1 + d]); };
const sl = (a, b, t) => { let d = a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3]; const s = d < 0 ? -1 : 1; d *= s; if (d > .9995) return qn(a.map((v, i) => v + (b[i] * s - v) * t)); const o = Math.acos(d), k = 1 / Math.sin(o), u = Math.sin((1 - t) * o) * k, w = Math.sin(t * o) * k * s; return a.map((v, i) => v * u + b[i] * w); };
const basis = (up, left) => { const y = nz(up), z = nz(cr(left, y)), x = cr(y, z), t = x[0] + y[1] + z[2]; if (t > 0) { const s = Math.sqrt(t + 1) * 2; return [(y[2] - z[1]) / s, (z[0] - x[2]) / s, (x[1] - y[0]) / s, s / 4]; } if (x[0] > y[1] && x[0] > z[2]) { const s = Math.sqrt(1 + x[0] - y[1] - z[2]) * 2; return [s / 4, (y[0] + x[1]) / s, (z[0] + x[2]) / s, (y[2] - z[1]) / s]; } if (y[1] > z[2]) { const s = Math.sqrt(1 + y[1] - x[0] - z[2]) * 2; return [(y[0] + x[1]) / s, s / 4, (z[1] + y[2]) / s, (z[0] - x[2]) / s]; } const s = Math.sqrt(1 + z[2] - x[0] - y[1]) * 2; return [(z[0] + x[2]) / s, (z[1] + y[2]) / s, s / 4, (x[1] - y[0]) / s]; };
const smooth = t => { t = Math.max(0, Math.min(1, t)); return t * t * (3 - 2 * t); };

export class Ragdoll {
  // hit = velocity of what struck him, at = its height; walk = his own velocity
  constructor(hit, walk, scale, ground, wall) { Object.assign(this, { hit, walk, s: scale, ground, wall, t: 0, acc: 0, calm: 0, state: 'wait', up: 0 }); this.x = new Float64Array(N * 3); this.o = new Float64Array(N * 3); }
  start(Q, P) {
    const s = this.s, x = this.x; this.Q0 = []; for (let b = 0; b < 22; b++) this.Q0.push([Q[b * 4], Q[b * 4 + 1], Q[b * 4 + 2], Q[b * 4 + 3]]); for (let i = 0; i < 66; i++) x[i] = P[i]; for (let k = 0; k < 3; k++) x[66 + k] = P[15 + k] + (P[15 + k] - P[12 + k]) * .5 + (k === 1 ? .17 * s : 0);
    this.x0 = Float64Array.from(x); const d = (a, b) => Math.hypot(x[a * 3] - x[b * 3], x[a * 3 + 1] - x[b * 3 + 1], x[a * 3 + 2] - x[b * 3 + 2]); this.rest = BONE.map(([a, b]) => d(a, b)); this.far = APART.map(([, , v]) => v * s);
    const base = Math.min(x[49], x[61]), [vx, vz] = this.hit, sp = Math.hypot(vx, vz), side = (Math.random() - .5) * .5;
    for (const i of [...J, TOP]) { const h = (x[i * 3 + 1] - base) / s, k = h < .75 ? .74 : h < 1.1 ? .72 : h < 1.45 ? .62 : .54, u = Math.min(1.9, .35 + sp * .12) * (h < 1.1 ? 1 : .65), v = [this.walk[0] + (vx - vz * side) * k, u, this.walk[1] + (vz + vx * side) * k]; for (let c = 0; c < 3; c++) this.o[i * 3 + c] = x[i * 3 + c] - v[c] * H; }
    this.state = 'fall';
  }
  frame() { const x = this.x, g = i => [x[i * 3], x[i * 3 + 1], x[i * 3 + 2]], u = (a, b) => { const p = g(a), q = g(b); return [p[0] - q[0], p[1] - q[1], p[2] - q[2]]; }; return { g, u, pl: nz(u(14, 18)), pu: nz(u(3, 0)), cl: nz(u(7, 11)), cu: nz(u(4, 3)) }; }
  step(dt, push) {
    this.t += dt; if (this.state === 'up') { this.up += dt; return; } if (this.state !== 'fall') return;
    this.acc = Math.min(.05, this.acc + dt); const x = this.x, o = this.o; let E = 0;
    while (this.acc >= H) {
      this.acc -= H; const f = this.frame(), tone = Math.max(0, 1 - this.t / 1.1), pf = cr(f.pl, f.pu), cf = cr(f.cl, f.cu); E = 0;
      for (const i of [...J, TOP]) { const a = i * 3; for (let c = 0; c < 3; c++) { let v = (x[a + c] - o[a + c]) * (1 - .35 * H); o[a + c] = x[a + c]; if (c === 1) v -= G * H * H; x[a + c] += v; E += v * v; } }
      if (tone > 0) {                                     // hands go out towards the ground he is falling to, the head is held off it
        const vx = (x[9] - o[9]) / H, vz = (x[11] - o[11]) / H, l = Math.hypot(vx, vz) + .4, k = 34 * tone * H * H; for (const [i, sd] of [[9, 1], [13, -1]]) { const a = i * 3; for (let c = 0; c < 3; c++) { const T = x[9 + c] + [vx / l * .42, -.34, vz / l * .42][c] * this.s + f.cl[c] * .20 * sd; x[a + c] += Math.max(-1, Math.min(1, (T - x[a + c]) * 3)) * k; } }
        for (let c = 0; c < 3; c++) x[66 + c] += (c === 1 ? 1 : 0) * 9 * tone * H * H; }
      const pull = (a, b, L, kf, only) => { const p = a * 3, q = b * 3, dx = x[q] - x[p], dy = x[q + 1] - x[p + 1], dz = x[q + 2] - x[p + 2], d = Math.hypot(dx, dy, dz) || 1e-6; if (only && d >= L) return; const w = IM[a] + IM[b], k = (d - L) / d / w * kf; x[p] += dx * k * IM[a]; x[p + 1] += dy * k * IM[a]; x[p + 2] += dz * k * IM[a]; x[q] -= dx * k * IM[b]; x[q + 1] -= dy * k * IM[b]; x[q + 2] -= dz * k * IM[b]; };
      for (let it = 0; it < 2; it++) { BONE.forEach(([a, b, k], i) => pull(a, b, this.rest[i], k ?? 1)); APART.forEach(([a, b], i) => pull(a, b, this.far[i], .6, 1)); }
      const hinge = (a, m, b, n, lim) => { let d = 0; for (let c = 0; c < 3; c++) d += (x[m * 3 + c] - (x[a * 3 + c] + x[b * 3 + c]) / 2) * n[c]; if (d >= lim) return; const e = (lim - d) * .35; for (let c = 0; c < 3; c++) { x[m * 3 + c] += n[c] * e; x[a * 3 + c] -= n[c] * e * .3; x[b * 3 + c] -= n[c] * e * .5; } };
      hinge(14, 15, 16, pf, .005); hinge(18, 19, 20, pf, .005); const cb = cf.map(v => -v); hinge(7, 8, 9, cb, -.03); hinge(11, 12, 13, cb, -.03);
      for (const [h, k] of [[14, 15], [18, 19]]) { let d = 0; for (let c = 0; c < 3; c++) d += (x[k * 3 + c] - x[h * 3 + c]) * pf[c]; const lim = -.22 * this.s; if (d < lim) for (let c = 0; c < 3; c++) x[k * 3 + c] += pf[c] * (lim - d) * .4; }   // a thigh goes back only so far
      // limbs lose speed against each other, not in the air: flesh, not rope
      for (const [a, b] of [[7, 8], [8, 9], [11, 12], [12, 13], [14, 15], [15, 16], [18, 19], [19, 20], [3, 0], [5, 3], [22, 5], [16, 17], [20, 21]]) for (let c = 0; c < 3; c++) { const p = a * 3 + c, q = b * 3 + c, dv = ((x[q] - o[q]) - (x[p] - o[p])) * .018, w = IM[a] + IM[b]; o[p] -= dv * IM[a] / w; o[q] += dv * IM[b] / w; }
      for (const i of [...J, TOP]) { const a = i * 3; push?.(x, a); if ((i === 0 || i === 3 || i === 5) && this.wall(x[a], x[a + 2])) { x[a] = o[a]; x[a + 2] = o[a + 2]; }
        const g = this.ground(x[a], x[a + 2]) + RAD[i] * this.s, dp = g - x[a + 1]; if (dp > 0) { x[a + 1] = g; o[a + 1] = g + (o[a + 1] - g) * .02; const vx = x[a] - o[a], vz = x[a + 2] - o[a + 2], v = Math.hypot(vx, vz), m = Math.min(v, .75 * dp + .00009); if (v > 1e-9) { x[a] -= vx / v * m; x[a + 2] -= vz / v * m; } } }
    }
    const v = Math.sqrt(E / N) / H; if (v < .28 || this.t > 4.2) this.calm += dt; else this.calm = 0; if (this.calm > .55 && this.t > 1.3) this.rise();
  }
  rise() { const f = this.frame(), h = f.u(5, 0), fw = cr(f.pl, f.pu), face = fw[1] < 0 ? 1 : -1; this.state = 'up'; this.up = 0; const l = Math.hypot(h[0], h[2]) || 1; this.root = [this.x[0], this.x[2]]; this.dir = Math.atan2(h[0] / l * face, h[2] / l * face); this.prone = face > 0; }   // on his face he rises over his hands, on his back he sits up towards his feet
  // world rotations of all bones from the particles
  solve() {
    const f = this.frame(), y = this.x0, q0 = this.Q0, r = (a, b) => [y[a * 3] - y[b * 3], y[a * 3 + 1] - y[b * 3 + 1], y[a * 3 + 2] - y[b * 3 + 2]], D = [], hip = qm(basis(f.pu, f.pl), qc(basis(r(3, 0), r(14, 18)))), ch = qm(basis(f.cu, f.cl), qc(basis(r(4, 3), r(7, 11)))), sw = (p, a, b) => qm(arc(qv(p, r(b, a)), f.u(b, a)), p);
    D[0] = D[1] = hip; D[2] = sl(hip, ch, .5); D[3] = D[6] = D[10] = ch; D[4] = sw(ch, 4, 5); D[5] = sw(D[4], 5, 22); D[7] = sw(ch, 7, 8); D[8] = sw(D[7], 8, 9); D[9] = D[8]; D[11] = sw(ch, 11, 12); D[12] = sw(D[11], 12, 13); D[13] = D[12]; D[14] = sw(hip, 14, 15); D[15] = sw(D[14], 15, 16); D[16] = D[17] = sw(D[15], 16, 17); D[18] = sw(hip, 18, 19); D[19] = sw(D[18], 19, 20); D[20] = D[21] = sw(D[19], 20, 21); return D.map((d, i) => qn(qm(d, q0[i])));
  }
  // called with the animated pose in Q,P; leaves the fallen (or rising) one there
  apply(Q, P, par, fk) {
    if (this.state === 'wait') { this.start(Q, P); return; } const R = this.R && this.state === 'up' ? this.R : this.solve(); if (this.state === 'up') this.R = R; const put = (b, q) => { Q[b * 4] = q[0]; Q[b * 4 + 1] = q[1]; Q[b * 4 + 2] = q[2]; Q[b * 4 + 3] = q[3]; };
    if (this.state === 'fall') { for (let b = 0; b < 22; b++) put(b, R[b]); P[0] = this.x[0]; P[1] = this.x[1]; P[2] = this.x[2]; fk(); return; }
    const A = []; for (let b = 0; b < 22; b++) A.push([Q[b * 4], Q[b * 4 + 1], Q[b * 4 + 2], Q[b * 4 + 3]]); const T = this.up / 1.35, W = [], late = b => b === 0 ? .12 : b >= 6 ? 0 : .16, dur = b => b >= 6 && b < 14 ? .46 : .78;
    for (let b = 0; b < 22; b++) { const w = smooth((T - late(b)) / dur(b)), p = par[b]; W[b] = p < 0 ? sl(R[0], A[0], w) : qm(W[p], sl(qm(qc(R[p]), R[b]), qm(qc(A[p]), A[b]), w)); put(b, qn(W[b])); }
    const w = smooth((T - .08) / .85), tx = P[0], ty = P[1], tz = P[2]; P[0] = this.x[0] + (tx - this.x[0]) * w; P[2] = this.x[2] + (tz - this.x[2]) * w; P[1] = this.x[1] + (ty - this.x[1]) * w; fk(); let up = 0; for (const b of [9, 13, 15, 16, 17, 19, 20, 21, 5]) up = Math.max(up, this.ground(P[b * 3], P[b * 3 + 2]) + RAD[b] * .7 * this.s - P[b * 3 + 1]); if (up > 0) { up *= 1 - smooth((T - .8) / .2); for (let b = 0; b < 22; b++) P[b * 3 + 1] += up; }
  }
  get done() { return this.state === 'up' && this.up >= 1.35; }
}
