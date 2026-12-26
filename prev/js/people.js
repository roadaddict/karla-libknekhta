// People on the pavements: a random walk over the footpath network; the bodies come from humans.js.
import * as T from 'three';

export function buildPeople(W, terr, q, benches, crowd, scenes = []) {
  const rnd = (a, b) => a + Math.random() * (b - a), pick = a => a[Math.random() * a.length | 0], C = crowd.D.clips;
  // network
  const N = W.walk.n, E = W.walk.e.map(e => { const s = [0]; for (let i = 1; i < e[2].length; i++) s.push(s[i - 1] + Math.hypot(e[2][i][0] - e[2][i - 1][0], e[2][i][1] - e[2][i - 1][1])); return { a: e[0], b: e[1], p: e[2], s, L: s[s.length - 1], z: e[3], m: e[2][e[2].length >> 1] }; }).filter(e => e.L > .3), adj = N.map(() => []); E.forEach((e, i) => { adj[e.a].push(i); adj[e.b].push(i); });
  const at = (e, d) => { const s = e.s, p = e.p; let i = 1; while (i < s.length - 1 && s[i] < d) i++; const t = Math.max(0, Math.min(1, (d - s[i - 1]) / (s[i] - s[i - 1] || 1))), dx = p[i][0] - p[i - 1][0], dy = p[i][1] - p[i - 1][1], l = Math.hypot(dx, dy) || 1; return [p[i - 1][0] + dx * t, p[i - 1][1] + dy * t, dx / l, dy / l]; };
  // who walks here: models, their gait, and clothes re-dyed per person
  const MEN = ['p1', 'p2', 'p3', 'p4', 'p5'], WOM = ['w1', 'w2', 'w3', 'w4', 'w5'], bag = {}; let turn = 0; const next = k => { const L = k === 'kid' ? ['c1'] : k === 'man' ? MEN : WOM; bag[k] = (bag[k] ?? Math.random() * 9 | 0) + 1; return L[bag[k] % L.length]; };
  const dye = k => k === 'kid' ? [rnd(-3, 3), rnd(.7, 1.1), rnd(-.4, .3), rnd(.5, 1)] : [Math.random() < .45 ? 0 : rnd(-2.6, 2.6), rnd(.55, 1.1), Math.random() < .6 ? 0 : rnd(-.5, .5), rnd(.5, 1.05)];
  const all = [], n = q.people ?? 60, types = ['man', 'lady', 'kid'], mk = k => { const id = next(k), s = k === 'kid' ? rnd(.90, 1.04) : k === 'lady' ? rnd(.94, 1.0) : rnd(.96, 1.04), walk = C[k === 'kid' ? 'walkC' : k === 'lady' ? 'walkF' : Math.random() < .5 ? 'walkM' : 'walkM2'], o = { k, sc: s, walk, ph: Math.random() * 6, am: 1, v: 0, vm: k === 'kid' ? rnd(1.1, 1.5) : k === 'lady' ? rnd(1.0, 1.35) : rnd(1.1, 1.45), off: rnd(.15, .55), x: 0, y: 0, a: 0, px: 0, py: 0, yaw: 0, zb: 0, wait: 0 }; o.m = crowd.add(id, { s, clip: k === 'lady' ? 'idleF' : 'idleM', clip2: walk, mix: 1, tint: dye(k) }); all.push(o); return o; };
  const place = (o, sx, sy, r0, r1) => { for (let t = 0; t < 60; t++) { const e = pick(E); if (e.z || e.L < 4) continue; const d = Math.hypot(e.m[0] - sx, e.m[1] - sy); if (d < r0 || d > r1 || Math.random() > 1.25 - d / r1) continue; o.e = e; o.d = Math.random() * e.L; o.dir = Math.random() < .5 ? 1 : -1; const p = at(e, o.d); o.x = p[0]; o.y = p[1]; o.a = Math.atan2(p[3] * o.dir, p[2] * o.dir); o.px = o.py = 0; return true; } return false; };
  for (let i = 0; i < n; i++) { const o = mk(types[[0, 1, 0, 1, 1, 2, 0, 1, 0, 1][i % 10]]); place(o, 0, i % 3 ? 20 : 95, 4, i % 3 ? 170 : 60); }
  for (const b of benches) for (const s of b.n === 1 ? [0] : [-.38, .36]) { const o = mk(Math.random() < .6 ? 'lady' : 'man'); o.sit = 1; o.m.clip = C[o.k === 'lady' ? 'sitF' : 'sitM']; o.m.clip2 = null; o.m.mix = 0; o.x = b.x + Math.cos(b.a) * s; o.y = b.y + Math.sin(b.a) * s; o.a = b.f; o.yaw = -s * 1.6; }
  // little groups standing and talking: [x, y, heading, kind, clip]
  for (const [x, y, a, k, clip] of scenes) { const o = mk(k); o.sit = 2; o.x = x; o.y = y; o.a = a; o.m.clip = C[clip]; o.m.clip2 = null; o.m.mix = 0; }
  const say = ['Осторожнее, малец!', 'Эй, потише на дороге!', 'Ой, батюшки!', 'Бутылками гремит-то как!', 'Ух ты, «Ява»!', 'Куда несёшься!']; let lastSay = -9;
  function update(dt, S, G, phase, hud) {
    const vx = Math.cos(S.h) * S.v, vy = Math.sin(S.h) * S.v, sp = Math.abs(S.v); api.crossing.length = 0;
    for (const o of all) {
      const dx = o.x - S.x, dy = o.y - S.y, d = Math.hypot(dx, dy);
      if (o.sit) { const w = d < (o.sit > 1 ? 7 : 14) ? Math.max(-1.1, Math.min(1.1, Math.atan2(Math.sin(Math.atan2(-dy, -dx) - o.a), Math.cos(Math.atan2(-dy, -dx) - o.a)))) : 0; o.yaw += (w - o.yaw) * Math.min(1, dt * 3); continue; }
      if (d > 215 || !o.e) { place(o, S.x, S.y, 70, 190); continue; }
      let want = o.vm; const end = o.dir > 0 ? o.e.L - o.d : o.d;
      if (o.e.z) { api.crossing.push(o); want *= 1.15; }
      else if (end < 1.0) { const nx = o.nx; if (nx && nx.z) { const jn = Math.hypot(nx.m[0] + 7, nx.m[1] - 107) < 32, along = Math.abs(nx.m[1] - 107) > Math.abs(nx.m[0] + 7) * .9 ? 1 : 0, go = jn ? phase === along : d > 16 || sp < 2; if (!go || (d < 11 && sp > 3)) want = 0; } }
      // step aside for the motorcycle
      const ahead = dx * vx + dy * vy > 0 || d < 1.6; if (d < 7 && sp > 1.2 && ahead) { const cx = (dx * -Math.sin(S.h) + dy * Math.cos(S.h)), side = cx >= 0 ? 1 : -1, need = Math.max(0, 1.7 - Math.abs(cx)); if (need > 0) { const k = Math.min(3.2, need * 3) * dt; o.px += -Math.sin(S.h) * side * k; o.py += Math.cos(S.h) * side * k; want = 0; o.hop = .5; if (d < 3.4 && G.t - lastSay > 9) { lastSay = G.t; hud?.toast(pick(say)); } } }
      if (d < .75) { const k = (.75 - d) / (d || 1); o.px += dx * k; o.py += dy * k; S.v *= .72; }
      o.v += (want - o.v) * Math.min(1, dt * 4); o.d += o.v * dt * o.dir; const pl = Math.hypot(o.px, o.py); if (pl > .01 && d > 4) { const k = Math.min(1, dt * .9); o.px -= o.px * k; o.py -= o.py * k; }
      if (o.dir > 0 ? o.d >= o.e.L : o.d <= 0) { const nd = o.dir > 0 ? o.e.b : o.e.a, e = o.nx || o.e; if (e === o.e) o.dir = -o.dir; else { o.dir = e.a === nd ? 1 : -1; o.e = e; } o.d = o.dir > 0 ? 0 : o.e.L; o.nx = null; }
      if (!o.nx) { const nd = o.dir > 0 ? o.e.b : o.e.a, c = adj[nd].map(i => E[i]).filter(e => e !== o.e); o.nx = c.length ? pick(c) : o.e; }
      const p = at(o.e, o.d), r = o.off * (o.e.z ? 1.6 : 1), tx = p[0] + p[3] * o.dir * r + o.px, ty = p[1] - p[2] * o.dir * r + o.py, k = Math.min(1, dt * 5), mx = (tx - o.x) * k, my = (ty - o.y) * k; o.x += mx; o.y += my;
      const mv = Math.hypot(mx, my) / Math.max(dt, .001), ta = mv > .25 ? Math.atan2(my, mx) : d < 6 ? Math.atan2(-dy, -dx) : o.a; let da = ta - o.a; da = Math.atan2(Math.sin(da), Math.cos(da)); o.a += da * Math.min(1, dt * 5); o.am += (Math.min(1, mv / (o.vm * .8)) - o.am) * Math.min(1, dt * 6); o.gait = Math.min(mv, 2.4);
      const lk = d < 9 && sp > 2 ? Math.max(-1, Math.min(1, Math.atan2(Math.sin(Math.atan2(-dy, -dx) - o.a), Math.cos(Math.atan2(-dy, -dx) - o.a)))) : 0; o.yaw += (lk - o.yaw) * Math.min(1, dt * 4);
    }
    for (const o of all) { const m = o.m; m.px3 = o.x; m.pz3 = -o.y; m.py3 = terr.on(o.x, o.y) + (o.sit === 1 ? .02 : 0); m.ry = o.a + Math.PI / 2; m.look = -o.yaw * -1; m.s = o.sc; m.t += dt; if (m.clip2) { m.t2 += dt * (o.gait ?? 1) / (o.walk.stride * o.sc) * o.walk.len; m.mix = Math.min(1, o.am * 1.15); } }
  }
  const api = { limit(f) { all.forEach((o, i) => { o.m.on = o.sit || i < Math.ceil(n * f); }); }, all, crossing: [], update, at, E, place }; return api;
}
