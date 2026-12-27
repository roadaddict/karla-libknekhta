# Blocks of flats stand on levelled ground: squeeze the slope along each house to at most 1.6 m and blend it out before the streets.
import json,numpy as np
from shapely.geometry import Polygon,LineString,Point,MultiLineString
import shapely
G='/home/claude/game/';W=json.load(open(G+'data/world.json'));H=(np.fromfile('height0.bin',np.uint16)/200).reshape(305,305).astype(float)
ax=-340+2.5*np.arange(305);X,Y=np.meshgrid(ax,ax);P=shapely.points(X.ravel(),Y.ravel())
def th(x,n,T):
    u=np.clip((np.asarray(x)+340)/2.5,0,303.99);w=np.clip((np.asarray(n)+340)/2.5,0,303.99);i=u.astype(int);j=w.astype(int);a=u-i;b=w-j;return (T[j,i]*(1-a)+T[j,i+1]*a)*(1-b)+(T[j+1,i]*(1-a)+T[j+1,i+1]*a)*b
roads=MultiLineString([LineString(r['p']) for r in W['roads'] if r['h'] not in('foot','service') and len(r['p'])>1]); dr=shapely.distance(roads,P).reshape(X.shape)
sm=lambda a,b,x:(lambda t:t*t*(3-2*t))(np.clip((x-a)/(b-a),0,1))
num=np.zeros_like(H);den=np.zeros_like(H);top=np.zeros_like(H);MAX=1.6
def ring(p,d): 
    q=Polygon(p).buffer(d,join_style=2).exterior; s=np.array([q.interpolate(t,normalized=True).coords[0] for t in np.linspace(0,1,60,endpoint=False)]); return s
for b in W['bld']:
    if b['s'] not in('panel4','brick4'): continue
    s=ring(b['p'],1.5); h=th(s[:,0],s[:,1],H); A=np.c_[s,np.ones(len(s))]; k=np.linalg.lstsq(A,h,rcond=None)[0]; f=A@k; rng=np.ptp(f); g=min(1,MAX/max(rng,1e-6)); m=f.mean()
    pl=m+((k[0]*X+k[1]*Y+k[2])-m)*g; d=shapely.distance(Polygon(b['p']),P).reshape(X.shape); w=1-sm(2,24,d); num+=w*w*pl; den+=w*w; top=np.maximum(top,w)
keep=sm(4,15,dr); w=top*keep; N=H*(1-w)+np.where(den>0,num/np.maximum(den,1e-9),H)*w
from scipy.ndimage import gaussian_filter
N=H+gaussian_filter(N-H,1.6); print('max change',np.abs(N-H).max()); np.round(np.clip(N,0,None)*200).astype(np.uint16).tofile(G+'data/height.bin')
for b in W['bld']:
    if b['s'] in('panel4','brick4') and np.hypot(*np.mean(b['p'],0))<170:
        s=ring(b['p'],1.2); a,o=th(s[:,0],s[:,1],N),th(s[:,0],s[:,1],H); print(b['a'],'range before %.2f after %.2f'%(np.ptp(o),np.ptp(a)))
gy,gx=np.gradient(N,2.5); print('steepest slope %',np.round(100*np.percentile(np.hypot(gx,gy),[50,99,100]),1), 'before',np.round(100*np.percentile(np.hypot(*np.gradient(H,2.5)),[50,99,100]),1))

S=np.hypot(gx,gy); O=np.hypot(*np.gradient(H,2.5)); bad=np.argwhere((S>.2)&(O<.15))
print('new steep cells',len(bad),[(int(ax[i]),int(ax[j]),round(S[j,i],2)) for j,i in bad[::max(1,len(bad)//25)]])
