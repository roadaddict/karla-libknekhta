import numpy as np,json,cv2
from PIL import Image,ImageDraw
W=json.load(open('world.json')); G='/home/claude/game/'
terr=(np.fromfile(G+'data/height.bin',np.uint16)/200).astype(np.float32); terr.tofile('terr.f32'); TH=terr.reshape(305,305)
def th(x,n):
    u=np.clip((np.asarray(x)+340)/2.5,0,303.99);w=np.clip((np.asarray(n)+340)/2.5,0,303.99);i=u.astype(int);j=w.astype(int);a=u-i;b=w-j;return (TH[j,i]*(1-a)+TH[j,i+1]*a)*(1-b)+(TH[j+1,i]*(1-a)+TH[j+1,i+1]*a)*b
# sky
e=cv2.imread(G+'tex/env.hdr',-1)[:,:,::-1].astype(np.float32)*3.6; e=np.minimum(e,14); e.tofile('env.f32'); H,Wd=512,1024
el=(.5-(np.arange(H)+.5)/H)*np.pi; az=((np.arange(Wd)+.5)/Wd-.5)*2*np.pi; dw=np.cos(el)[:,None]*(np.pi/H)*(2*np.pi/Wd)*np.ones((1,Wd)); D=np.stack([np.cos(el)[:,None]*np.cos(az)[None],np.sin(el)[:,None]*np.ones((1,Wd)),np.cos(el)[:,None]*np.sin(az)[None]],-1); m=(el>0)[:,None]*dw
A=(e*m[...,None]).sum((0,1))*.25; B=(e*(m*D[...,1])[...,None]).sum((0,1))*.5; lum=(e*[.3,.59,.11]).sum(-1); s0=(lum*m).sum()*.25; s=[(lum*m*D[...,k]).sum()*.5 for k in range(3)]
np.array([*A,s0,*s,*B,0,0],np.float32).tofile('ska.f32'); print('sky A',A,'B',B,'lum',s0,s)
# ground colour under the bounce
m1=np.asarray(Image.open(G+'data/m1.webp').resize((1024,1024),Image.BILINEAR)).astype(np.float32)/255; m2=np.asarray(Image.open(G+'data/m2.webp').resize((1024,1024),Image.BILINEAR)).astype(np.float32)/255   # row 0 = south (flipY false)
sm=lambda a,b,x:np.clip((x-a)/(b-a),0,1); R=sm(-.2,.2,(m1[...,0]-.5)*8)[...,None]; S=sm(-.2,.2,(m1[...,1]-.5)*8)[...,None]; C=sm(-.2,.2,(m2[...,0]-.5)*8)[...,None]; V=sm(-.3,.3,(m1[...,2]-.5)*8)[...,None]; sh=m2[...,2:3]
g=np.array([.115,.140,.042])*(1-sh*.7)+np.array([.135,.088,.030])*sh*.7; g=g*(1-V)+np.array([.17,.15,.115])*V; g=g*(1-C)+np.array([.21,.10,.07])*C; g=g*(1-S)+np.array([.175,.155,.128])*S; g=g*(1-R)+np.array([.185,.170,.145])*R; g.astype(np.float32).tofile('galb.f32'); Image.fromarray((np.sqrt(np.clip(g,0,1))*255).astype(np.uint8)[::-1]).save('galb.png')
# crowns
SG=dict(maple=.26,birch=.17,elm=.20,bush=.5,larch=.16,rowan=.34,apple=.38,spruce=.40,cedar=.30,lilac=.6); T=[];tr=[]
for x,h,z,s,i in W['tr']:
    q=W['sp'][i];mn,mx=q['min'],q['max']; y0=max(mn[1],.3 if q['k'] in('bush','lilac') else 1.6); r=max(mx[0]-mn[0],mx[2]-mn[2])/2*.88; T.append([x,h+(y0+mx[1])/2*s,z,r*s,(mx[1]-y0)/2*s,r*s,SG.get(q['k'],SG['maple'])/s])
    if q['k'] not in('bush','lilac'):
        rr=.17*s; p=[(x+rr*np.cos(a),z+rr*np.sin(a)) for a in np.arange(5)*2*np.pi/5]
        for a in range(5): u,v=p[a],p[(a+1)%5]; tr+=[[u[0],h-.3,u[1],v[0],h-.3,v[1],v[0],h+3.5,v[1],.11,.09,.07],[u[0],h-.3,u[1],v[0],h+3.5,v[1],u[0],h+3.5,u[1],.11,.09,.07]]
np.array(T,np.float32).tofile('trees.f32'); t=np.fromfile('tris.bin',np.float32) if not __import__('os').path.exists('tris0.bin') else np.fromfile('tris0.bin',np.float32); t.tofile('tris0.bin'); np.concatenate([t,np.array(tr,np.float32).ravel()]).tofile('tris.bin')
# where probes and ground texels are inside houses
HA,HB=1.6,.66; hz=[HA*(2**(k*HB)-1)+.25 for k in range(8)]; print('layers',np.round(hz,1))
GW=json.load(open(G+'data/world.json'))['bld']
def mask(n,S,_=0):
    im=np.full((n*4,n*4),-1e6,np.float32); q=lambda p:np.round((np.array(p,float)+340)/S*n*4*16).astype(np.int32)
    for b,g in zip(W['bld'],GW):
        m=np.zeros_like(im,np.uint8); cv2.fillPoly(m,[q(b['p'])]+[q(h) for h in g.get('ho') or []],1,shift=4); im[m>0]=np.maximum(im[m>0],b['top'])
    return im
c=mask(305,762.5,0); c=np.asarray(c); idx=np.arange(305)*4; roof=c[np.ix_(idx,idx)]
ok=np.stack([(roof<TH+h) for h in hz]).astype(np.uint8); ok.tofile('ok3.u8'); print('inside',1-ok.mean((1,2)))
n=1520; c=mask(n,760,0)[2::4,2::4]; (c<-1e5).astype(np.uint8).tofile('ok2.u8')
