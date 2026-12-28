// Every street stays open: W.gap(x, y) says how far a point lies outside the nearest carriageway (negative = on it). Fences, hedges, trees and boards ask it before they stand anywhere.
export function roadGap(W) {
  const C = 24, G = new Map(), key = (i, j) => i * 4096 + j;
  for (const r of W.roads) { if (r.h === 'foot' || r.h === 'footway' || r.w < 3) continue; for (let i = 1; i < r.p.length; i++) { const a = r.p[i - 1], b = r.p[i], m = 14, s = [a[0], a[1], b[0] - a[0], b[1] - a[1], r.w / 2]; for (let x = Math.floor((Math.min(a[0], b[0]) - m) / C); x <= Math.floor((Math.max(a[0], b[0]) + m) / C); x++) for (let y = Math.floor((Math.min(a[1], b[1]) - m) / C); y <= Math.floor((Math.max(a[1], b[1]) + m) / C); y++) { const k = key(x + 99, y + 99); let c = G.get(k); if (!c) G.set(k, c = []); c.push(s); } } }
  // is somebody parked on the very middle of a drive?
  W.onMid = (x, y, r = 1.9) => { const c = G.get(key(Math.floor(x / C) + 99, Math.floor(y / C) + 99)); if (c) for (const [ax, ay, dx, dy, w] of c) { const t = ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy || 1); if (t < -.02 || t > 1.02) continue; if (Math.hypot(x - ax - dx * t, y - ay - dy * t) < Math.min(r, w)) return true; } return false; };
  W.gap = (x, y) => { let m = 9; const c = G.get(key(Math.floor(x / C) + 99, Math.floor(y / C) + 99)); if (c) for (const [ax, ay, dx, dy, w] of c) { const t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy || 1))), d = Math.hypot(x - ax - dx * t, y - ay - dy * t) - w; if (d < m) m = d; } return m; };
}
// a line cut wherever it would cross a street; short leftovers go too
export function cutLine(W, p, m = .25) {
  const out = []; let run = null; for (let i = 1; i < p.length; i++) { const a = p[i - 1], b = p[i], l = Math.hypot(b[0] - a[0], b[1] - a[1]), n = Math.max(1, Math.ceil(l / .5)); for (let k = i > 1 ? 1 : 0; k <= n; k++) { const t = k / n, q = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]; if (W.gap(q[0], q[1]) < m) { run = null; continue; } if (!run) out.push(run = [q]); else if (k === n) run.push(b); else run.end = q; if (run && k === n) run.end = null; else if (run) run.end = q; } if (run && run.end) { } }
  // close runs that stopped between two corners
  return out.map(r => { if (r.end) r.push(r.end); return r; }).filter(r => r.length > 1 && r.reduce((s, q, i) => i ? s + Math.hypot(q[0] - r[i - 1][0], q[1] - r[i - 1][1]) : 0, 0) > .9);
}
export function openStreets(W) {
  W.fences = W.fences.flatMap(f => { if (!f.p || f.p.length < 2) return [f]; let hit = false; for (let i = 1; i < f.p.length && !hit; i++) { const a = f.p[i - 1], b = f.p[i], n = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / .5); for (let k = 0; k <= n; k++) if (W.gap(a[0] + (b[0] - a[0]) * k / n, a[1] + (b[1] - a[1]) * k / n) < .1) { hit = true; break; } } return hit ? cutLine(W, f.p).map(p => ({ ...f, p })) : [f]; });
}
export const offRoad = (W, L) => L.flatMap(p => p.length === 2 || p.length > 2 && Math.hypot(p[0][0] - p[p.length - 1][0], p[0][1] - p[p.length - 1][1]) > 6 && p.length < 9 ? (() => { const q = p.map(v => [v[0], v[1]]), l = q.reduce((s, v, i) => i ? s + Math.hypot(v[0] - q[i - 1][0], v[1] - q[i - 1][1]) : 0, 0); return l < 1.2 ? [p] : cutLine(W, q, -.1); })() : [p]);
