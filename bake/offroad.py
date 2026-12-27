# After geo.py: nothing that stands (lamp posts, squatting lads) may stand on a carriageway; move it to the nearest pavement or grass.
import json,cv2,numpy as np
from matplotlib.path import Path
F='/home/claude/game/data/world.json'; W=json.load(open(F)); m=cv2.imread('/home/claude/game/data/m1.webp'); N=2048; Q=760/N
road=(m[...,2]>127).astype(np.uint8); d=cv2.distanceTransform(1-road,cv2.DIST_L2,5)*Q; B=[Path(np.array(b['p'])[:,:2]) for b in W['bld']]
def free(x,y,mar,keep=(),gap=0):
    j,i=int((y+340)/Q),int((x+340)/Q)
    if not(0<=i<N and 0<=j<N) or d[j,i]<mar: return False
    return not any(b.contains_point((x,y),radius=.0) for b in B) and all(np.hypot(x-a,y-c)>gap for a,c in keep)
def move(x,y,mar,R,**k):
    if free(x,y,mar,**k): return x,y
    for r in np.arange(.25,R,.25):
        c=[(x+r*np.cos(a),y+r*np.sin(a)) for a in np.linspace(0,2*np.pi,32,endpoint=False)]; c=[p for p in c if free(*p,mar,**k)]
        if c: return round(float(c[len(c)//2][0]),2),round(float(c[len(c)//2][1]),2)
    return x,y
T=[(t[0],t[1]) for t in W['trees'] if t[2]!=3]; C=[(c[0],c[1]) for c in W['cars']]
PIN=[((-3.58,84.89),(-4.15,88.55)),((6.15,55.9),(8.3,44.2)),((-31.13,90.98),(-19.4,97.2))]   # posts whose place is known from the panoramas
for r in W['poles']:
    for z in r:
        for a,b in PIN:
            if np.hypot(z[0]-a[0],z[1]-a[1])<2.5: z[0],z[1]=b
    for z in r:
        o=(z[0],z[1]); z[0],z[1]=move(*o,.45,4,keep=T,gap=1.)
        if o!=(z[0],z[1]): print('post',o,'->',z[:2])
for q in W['dele']:
    S=q.get('s') or []
    for s in S:
        if s[3]: continue            # these sit on a bonnet
        o=(s[0],s[1]); K=[(a[0],a[1]) for a in S if a is not s]; n=move(*o,.35,4,keep=K,gap=.85); n=n if np.hypot(n[0]-o[0],n[1]-o[1])<2.8 else move(*S[S.index(s)-1][:2],.35,4,keep=K,gap=1.15); s[0],s[1]=n
        if o!=(s[0],s[1]): print(q['n'],o,'->',s[:2])
json.dump(W,open(F,'w'),ensure_ascii=False,separators=(',',':'))
