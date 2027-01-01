# floats -> two 8-slice atlases of rgb + rgb + 2 channels, plus the ground map. Values are quantised for lossless webp.
import argparse, os
import numpy as np
from PIL import Image
from scipy.ndimage import distance_transform_edt, gaussian_filter

ap = argparse.ArgumentParser()
ap.add_argument('--data', default='data')
ap.add_argument('--work', default='.')
args = ap.parse_args()

D = args.data.rstrip('/') + '/'
WORK = args.work.rstrip('/') + '/'
os.makedirs(D, exist_ok=True)

N = 465
sk = np.fromfile(WORK + 'sk.f32', np.float32).reshape(8, N, N, 4)
bo = np.fromfile(WORK + 'bo.f32', np.float32).reshape(8, N, N, 4)
S = 2.6
B = 1.6  # full scale of sky and of bounce
a = np.empty((8, N, N, 8))
a[..., 0] = np.sqrt(np.clip(sk[..., 0] / S, 0, 1))
r = sk[..., 1:4] / np.maximum(sk[..., :1], .02)
a[..., 1:4] = np.clip(r / 3 + .5, 0, 1)  # direction relative to the mean
a[..., 4:7] = np.sqrt(np.clip(bo[..., :3] / B, 0, 1))
a[..., 7] = np.clip(bo[..., 3] / 4 + .5, 0, 1)
print('dir max', np.percentile(abs(r), 99.9), 'clipped bounce', (bo[..., :3] > B).mean())
q = np.round(a * 127) * 2
q[..., [1, 2, 3, 7]] = np.round(a[..., [1, 2, 3, 7]] * 63) * 4
q = np.clip(q, 0, 255).astype(np.uint8)

def at(c):
    o = np.zeros((N * 2, N * 4, 3), np.uint8)
    for k in range(8):
        o[(k // 4) * N:(k // 4 + 1) * N, (k % 4) * N:(k % 4 + 1) * N] = q[k][..., c]
    return o

for n, c in (('b1', [0, 1, 2]), ('b2', [4, 5, 6]), ('b3', [3, 7, 3])):
    Image.fromarray(at(c)).save(D + n + '.webp', lossless=True, method=6, quality=100)

gm_path = WORK + 'gm.f32'
if os.path.exists(gm_path):
    g = np.fromfile(gm_path, np.float32)
    n = int(round(g.size ** .5))
    g = g.reshape(n, n)
    bad = g < 0
    if bad.all():
        f = np.ones_like(g) * 1.5
    else:
        idx = distance_transform_edt(bad, return_distances=False, return_indices=True)
        f = g[tuple(idx)]
        f = np.where(bad, f, gaussian_filter(f, .55))
    G = np.clip(np.sqrt(f / 2.6), 0, 1)
    Image.fromarray(np.round(G * 255).astype(np.uint8)).save(D + 'b0.webp', quality=86, method=6)
print({f: os.path.getsize(D + f) // 1024 for f in ('b0.webp', 'b1.webp', 'b2.webp', 'b3.webp') if os.path.exists(D + f)})
