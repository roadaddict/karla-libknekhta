# Blocks of flats stand on levelled ground: squeeze the slope along each house to at most 1.6 m and blend it out before the streets.
import argparse, json
import numpy as np
import shapely
from scipy.ndimage import gaussian_filter
from shapely.geometry import LineString, MultiLineString, Polygon

ap = argparse.ArgumentParser()
ap.add_argument('--data', default='data')
ap.add_argument('--in-height', default=None)
args = ap.parse_args()

G = args.data.rstrip('/') + '/'
N = 465
W = json.load(open(G + 'world.json'))
in_h = args.in_height or (G + 'height.bin')
H = (np.fromfile(in_h, np.uint16) / 200).reshape(N, N).astype(float)
ax = -340 + 2.5 * np.arange(N)
X, Y = np.meshgrid(ax, ax)
P = shapely.points(X.ravel(), Y.ravel())

def th(x, n, T):
    u = np.clip((np.asarray(x) + 340) / 2.5, 0, N - 1.01)
    w = np.clip((np.asarray(n) + 340) / 2.5, 0, N - 1.01)
    i = u.astype(int)
    j = w.astype(int)
    a = u - i
    b = w - j
    return (T[j, i] * (1 - a) + T[j, i + 1] * a) * (1 - b) + (T[j + 1, i] * (1 - a) + T[j + 1, i + 1] * a) * b

road_lines = [LineString(r['p']) for r in W['roads'] if r['h'] not in ('foot', 'service') and len(r['p']) > 1]
dr = shapely.distance(MultiLineString(road_lines), P).reshape(X.shape) if road_lines else np.full(X.shape, 50.0)
sm = lambda a, b, x: (lambda t: t * t * (3 - 2 * t))(np.clip((x - a) / (b - a), 0, 1))
num = np.zeros_like(H)
den = np.zeros_like(H)
top = np.zeros_like(H)
MAX = 1.6

def ring(p, d):
    q = Polygon(p).buffer(d, join_style=2).exterior
    return np.array([q.interpolate(t, normalized=True).coords[0] for t in np.linspace(0, 1, 60, endpoint=False)])

for b in W['bld']:
    if b['s'] not in ('panel4', 'brick4', 'panel9'):
        continue
    if len(b['p']) < 3:
        continue
    try:
        s = ring(b['p'], 1.5)
    except Exception:
        continue
    h = th(s[:, 0], s[:, 1], H)
    A = np.c_[s, np.ones(len(s))]
    k = np.linalg.lstsq(A, h, rcond=None)[0]
    f = A @ k
    rng = np.ptp(f)
    g = min(1, MAX / max(rng, 1e-6))
    m = f.mean()
    pl = m + ((k[0] * X + k[1] * Y + k[2]) - m) * g
    d = shapely.distance(Polygon(b['p']), P).reshape(X.shape)
    w = 1 - sm(2, 24, d)
    num += w * w * pl
    den += w * w
    top = np.maximum(top, w)

keep = sm(4, 15, dr)
w = top * keep
N_h = H * (1 - w) + np.where(den > 0, num / np.maximum(den, 1e-9), H) * w
N_h = H + gaussian_filter(N_h - H, 1.6)
print('max change', round(float(np.abs(N_h - H).max()), 3))
np.round(np.clip(N_h, 0, None) * 200).astype(np.uint16).tofile(G + 'height.bin')
