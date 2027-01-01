# winter evening: lamps, snow-covered ground colours, bare crowns
import argparse, json, os, struct
import cv2
import numpy as np

ap = argparse.ArgumentParser()
ap.add_argument('--data', default='data')
ap.add_argument('--work', default='.')
args = ap.parse_args()

G = args.data.rstrip('/') + '/'
WORK = args.work.rstrip('/') + '/'
os.makedirs(WORK, exist_ok=True)

b = open(G + 'winter.bin', 'rb').read()
n = struct.unpack('<I', b[:4])[0]
H = json.loads(b[4:4 + n])
terr = (np.fromfile(G + 'height.bin', np.uint16) / 200).astype(np.float32).reshape(465, 465)

def th(x, y):
    u = min(463.99, max(0, (x + 340) / 2.5))
    w = min(463.99, max(0, (y + 340) / 2.5))
    i, j = int(u), int(w)
    a, c = u - i, w - j
    return (terr[j, i] * (1 - a) + terr[j, i + 1] * a) * (1 - c) + (terr[j + 1, i] * (1 - a) + terr[j + 1, i + 1] * a) * c

C = [[1, .62, .29], [1, .70, .40], [1, .74, .40], [.80, .92, 1]]
L = np.array([[x, th(x, y) + z, -y, r, *C[c], H['PW'][0 if r > 20 else 1] * I] for x, y, z, r, c, I, *_ in H['L']], np.float32)
L.tofile(WORK + 'lamps.f32')

s = cv2.resize(cv2.imread(G + 'snow.webp')[:, :, ::-1], (1024, 1024), interpolation=cv2.INTER_AREA).astype(np.float32) / 255
ln = cv2.resize(cv2.imread(G + 'lane.webp')[:, :, ::-1], (1024, 1024), interpolation=cv2.INTER_AREA).astype(np.float32) / 255
sm = lambda a, b, x: np.clip((x - a) / (b - a), 0, 1)
tr = sm(.3, .7, s[..., 1])[..., None]
wo = s[..., 2:3]
mn = sm(.36, .58, ln[..., 1])[..., None]
g = np.array([.82, .845, .88]) * (1 - tr) + tr * (np.array([.60, .605, .61]) * (1 - sm(.1, .5, wo)) + np.array([.33, .30, .265]) * sm(.1, .5, wo))
g = g * (1 - mn) + mn * np.array([.19, .175, .155])
g.astype(np.float32).tofile(WORK + 'galbn.f32')

sky = np.array([.178, .210, .290], np.float32)
A = sky * np.pi * .5
l = float(A @ [.3, .59, .11])
np.array([*A, l, 0, l, 0, *A, 0, 0], np.float32).tofile(WORK + 'skan.f32')

t = np.fromfile(WORK + 'trees.f32', np.float32).reshape(-1, 7)
if len(t):
    t[:, 6] = np.where(t[:, 6] * t[:, 4] > 2.2, t[:, 6], t[:, 6] * .35)
t.tofile(WORK + 'treesn.f32')
print(len(L), 'lamps', g.mean((0, 1)).round(3), l)
