# night volume: lamplight and skylight thrown about by snow and walls (five bounces) into two 8-slice atlases
import numpy as np
from PIL import Image
N=465; bo=np.fromfile('bon.f32',np.float32).reshape(8,N,N,4); B=2.4
from scipy.ndimage import median_filter
l=bo[...,:3].sum(-1); m=np.stack([median_filter(l[k],3) for k in range(8)]); f_=np.minimum(1,1.7*m/np.maximum(l,1e-4)); bo[...,:3]*=f_[...,None]; print('fireflies',(f_<1).mean())
a=np.empty((8,N,N,4)); a[...,:3]=np.sqrt(np.clip(bo[...,:3]/B,0,1)); a[...,3]=np.clip(bo[...,3]/4+.5,0,1)
print('pct',[np.percentile(bo[...,c],[5,50,95,99.5,100]).round(3).tolist() for c in range(4)])
q=np.round(a*255); q[...,3]=np.round(a[...,3]*63)*4; q=np.clip(q,0,255).astype(np.uint8); D='/home/claude/game/data/'
b3=np.asarray(Image.open(D+'b3.webp').convert('RGB'))
def at(k3): 
    o=np.zeros((N*2,N*4)+k3.shape[3:],np.uint8)
    for k in range(8): o[(k//4)*N:(k//4+1)*N,(k%4)*N:(k%4+1)*N]=k3[k]
    return o
c=at(q); Image.fromarray(c[...,:3]).save(D+'n2.webp',quality=90,method=6); n3=np.dstack([b3[...,0],c[...,3],b3[...,0]]); Image.fromarray(n3).save(D+'n3.webp',lossless=True,method=6)
import os; print({f:os.path.getsize(D+f)//1024 for f in('b2.webp','b3.webp','n2.webp','n3.webp')})
f=lambda k:Image.fromarray((np.clip(bo[k,::-1,:,:3]/1.2,0,1)**.45*255).astype(np.uint8)).resize((900,900)); im=Image.new('RGB',(1800,900)); im.paste(f(1),(0,0)); im.paste(f(4),(900,0)); im.save('/tmp/n.jpg',quality=85)
