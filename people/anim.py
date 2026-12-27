import sys; sys.path.insert(0,'/home/claude/rb'); from lib import *; from view import *
from scipy.spatial.transform import Rotation as Ro
S='L R'.split()
BN=['Bip01 Pelvis','Bip01 Spine','Bip01 Spine1','Bip01 Spine2','Bip01 Neck','Bip01 Head']+[f'Bip01 {s} {b}' for s in S for b in('Clavicle','UpperArm','Forearm','Hand')]+[f'Bip01 {s} {b}' for s in S for b in('Thigh','Calf','Foot','Toe0')]
IX={n:i for i,n in enumerate(BN)}
def parents(av):
    P=[]
    for n in BN:
        p=av.par[av.ix[n]]
        while p>=0 and av.nm[p] not in IX: p=av.par[p]
        P.append(IX[av.nm[p]] if p>=0 else -1)
    return P
def rot(M): u,_,v=np.linalg.svd(M[:3,:3]); return u@v
def rest(av):                              # world rotations and joint positions at bind, metres
    B=av.bind(); return np.array([rot(B[n]) for n in BN]),np.array([B[n][:3,3] for n in BN])
def offsets(av):                           # local rest translation of every kept bone in its kept parent
    R,P=rest(av); pa=parents(av); return np.array([P[i] if p<0 else R[p].T@(P[i]-P[p]) for i,p in enumerate(pa)])
def fk(Rl,root,off,pa):                    # local rotations -> world
    R=[];P=[]
    for i,p in enumerate(pa):
        if p<0: R.append(Rl[i]); P.append(root)
        else: R.append(R[p]@Rl[i]); P.append(P[p]+R[p]@off[i])
    return np.array(R),np.array(P)
def tolocal(Rw,pa): return np.array([Rw[i] if p<0 else Rw[p].T@Rw[i] for i,p in enumerate(pa)])
def world_of(av,rot_,pos,f):               # kept-bone world rotations of a library clip
    W=pose2(av,rot_,pos,f); return np.array([rot(W[av.ix[n]]) for n in BN]),W[av.ix[BN[0]]][:3,3]
def pose2(av,r,pos,f):
    q=av.q.copy(); t=av.t.copy()
    for n,v in r.items():
        if n in av.ix: q[av.ix[n]]=v[min(f,len(v)-1)]
    for n in('Bip01 Pelvis',):
        if n in pos: t[av.ix[n]]=pos[n][min(f,len(pos[n])-1)]
    return av.world(q,t)
def libclip(name,av,t0,t1,fps=15):         # looped, 1 s crossfade
    d,r,pos,n=clip(name,fps); a=int(t0*fps); b=min(int(t1*fps),n-1); L=b-a; F=min(fps,L//3); pa=parents(av); Q=[];T=[]
    for f in range(a,b): Rw,p=world_of(av,r,pos,f); Q.append(mq(tolocal(Rw,pa))); T.append(p)
    return loop(np.array(Q),np.array(T),F)
def loop(Q,T,F):
    n=len(Q)-F; Q=Q.copy(); 
    for i in range(F):
        w=(i+1)/(F+1); w=w*w*(3-2*w); a=Q[n+i]; b=Q[i]; s=np.sign((a*b).sum(-1,keepdims=True)); s[s==0]=1; q=a*(1-w)*s+b*w; Q[i]=q/np.linalg.norm(q,axis=-1,keepdims=True); T[i]=T[n+i]*(1-w)+T[i]*w
    return Q[:n],T[:n]
# ---- CMU walk -> Bip01
def bvh(path):
    s=open(path).read(); h,m=s.split('MOTION'); L=h.split('\n'); st=[];J=[];cur=None
    for l in L:
        w=l.split()
        if not w: continue
        if w[0] in('ROOT','JOINT'): J.append(dict(n=w[1],p=st[-1] if st else -1,o=None,c=[])); cur=len(J)-1
        elif w[0]=='End': cur=-2
        elif w[0]=='{': st.append(cur)
        elif w[0]=='}': st.pop()
        elif w[0]=='OFFSET' and st[-1]>=0: J[st[-1]]['o']=np.array(list(map(float,w[1:])))
        elif w[0]=='CHANNELS': J[st[-1]]['c']=w[2:]
    r=[l for l in m.strip().split('\n')]; D=np.array([list(map(float,l.split())) for l in r[2:] if l.strip()]); ft=float(r[1].split(':')[1]); return J,D,ft
def bvhworld(J,row):
    k=0;R=[];P=[]
    for j in J:
        t=np.array(j['o'],float).copy(); m=np.eye(3)
        for c in j['c']:
            v=row[k]; k+=1
            if c.endswith('position'): t['XYZ'.index(c[0])]=v
            else: m=m@Ro.from_euler(c[0].lower(),v,degrees=True).as_matrix()
        if j['p']<0: R.append(m);P.append(t)
        else: R.append(R[j['p']]@m);P.append(P[j['p']]+R[j['p']]@t)
    return np.array(R),np.array(P)
MAP={'Bip01 Pelvis':'Hips','Bip01 Spine':'LowerBack','Bip01 Spine1':'Spine','Bip01 Spine2':'Spine1','Bip01 Neck':'Neck1','Bip01 Head':'Head'}
for s,l in(('L','Left'),('R','Right')): MAP.update({f'Bip01 {s} Clavicle':l+'Shoulder',f'Bip01 {s} UpperArm':l+'Arm',f'Bip01 {s} Forearm':l+'ForeArm',f'Bip01 {s} Hand':l+'Hand',f'Bip01 {s} Thigh':l+'UpLeg',f'Bip01 {s} Calf':l+'Leg',f'Bip01 {s} Foot':l+'Foot',f'Bip01 {s} Toe0':l+'ToeBase'})
CH={'UpperArm':'Forearm','Forearm':'Hand','Thigh':'Calf','Calf':'Foot'}
def align(a,b): a=a/np.linalg.norm(a);b=b/np.linalg.norm(b);v=np.cross(a,b);s=np.linalg.norm(v);c=a@b; return np.eye(3) if s<1e-8 else Ro.from_rotvec(v/s*np.arctan2(s,c)).as_matrix()
def walk(path,av,fps=30,arm=1.):
    J,D,ft=bvh(path); ji={j['n']:i for i,j in enumerate(J)}; R0,P0=bvhworld(J,D[0]); RB,PB=rest(av); pa=parents(av); A=[]
    for n in BN:                           # bring the bind limb onto the reference limb first
        k=n.split()[-1]; s=n.split()[1] if len(n.split())>2 else ''
        if k in CH: a=PB[IX[f'Bip01 {s} {CH[k]}']]-PB[IX[n]]; m=MAP[n]; b=P0[ji[MAP[f'Bip01 {s} {CH[k]}']]]-P0[ji[m]]; A.append(align(a,b))
        elif k=='Hand': A.append(A[-1])
        else: A.append(np.eye(3))
    fr=[bvhworld(J,D[f]) for f in range(1,len(D))]; P=np.array([p for _,p in fr]); RW=np.array([r for r,_ in fr]); hip=P[:,ji['Hips']]; lf=P[:,ji['LeftFoot']]
    d=hip[-1]-hip[0]; d[1]=0; d/=np.linalg.norm(d); yaw=np.arctan2(d[0],d[2]); Y=Ro.from_euler('y',-yaw).as_matrix()
    rel=((lf-hip)*d).sum(1); from scipy.signal import find_peaks; pk,_=find_peaks(rel,distance=int(.7/ft)); print(path.split('/')[-1],'strikes',pk*ft,len(D)*ft); a,b=pk[len(pk)//2-1 if len(pk)>2 else 0],pk[len(pk)//2 if len(pk)>2 else 1]
    leg=lambda p,h,k,f:np.linalg.norm(p[k]-p[h])+np.linalg.norm(p[f]-p[k]); sc=leg(PB,IX['Bip01 L Thigh'],IX['Bip01 L Calf'],IX['Bip01 L Foot'])/leg(P0,ji['LeftUpLeg'],ji['LeftLeg'],ji['LeftFoot'])
    n=int(round((b-a)*ft*fps)); F=6; Q=[];T=[]; g=min(P[a:b,ji['LeftFoot'],1].min(),P[a:b,ji['RightFoot'],1].min()); stride=np.linalg.norm((hip[b]-hip[a])[[0,2]])*sc
    for i in range(n+F):
        x=a+i/n*(b-a); f=min(int(x),len(fr)-1); w=x-int(x); g2=min(f+1,len(fr)-1); Rw=[]
        for q,nm in enumerate(BN):
            m=ji[MAP[nm]]; ra=RW[f,m];rb=RW[g2,m]; r=ra@Ro.from_rotvec(Ro.from_matrix(ra.T@rb).as_rotvec()*w).as_matrix(); r=Y@r@R0[m].T
            if arm!=1 and nm.split()[-1] in('UpperArm','Forearm','Hand'): r=r
            Rw.append(r@A[q]@RB[q])
        Q.append(mq(tolocal(np.array(Rw),pa))); h=hip[f]*(1-w)+hip[g2]*w; base=hip[a]+(hip[b]-hip[a])*i/n; t=Y@(h-base); t[1]=(h[1]-g); T.append(t*sc)
    T=np.array(T); q,t=loop(np.array(Q),T,F)
    # put the soles on the floor for this body
    off=offsets(av); lo=min(min(fk(qm(q[i]),t[i],off,pa)[1][[IX['Bip01 L Toe0'],IX['Bip01 R Toe0']],1]) for i in range(len(q))); t[:,1]-=lo-PB[IX['Bip01 L Toe0'],1]; print('stride',round(stride,3),'m, period',round((b-a)*ft,2),'s, frames',len(q)); return q,t,stride
def frame(d,z): d=d/np.linalg.norm(d); z=z-d*(z@d); z/=np.linalg.norm(z); return np.stack([d,np.cross(z,d),z],1)
def ik(a,c,l1,l2,pole):                    # middle joint
    v=c-a; D=np.linalg.norm(v); D=min(D,(l1+l2)*.9995); u=v/np.linalg.norm(v); x=(l1*l1-l2*l2+D*D)/(2*D); h=np.sqrt(max(l1*l1-x*x,0)); p=pole-u*(pole@u); return a+u*x+p/np.linalg.norm(p)*h
def limb(Rw,P,up,lo,en,off,target,pole,av,RB):   # two-bone reach in world space, hinge axis kept from the bind pose
    i,j,k=IX[up],IX[lo],IX[en]; a=P[i]; l1,l2=np.linalg.norm(off[j]),np.linalg.norm(off[k]); m=ik(a,target,l1,l2,pole); c=a+0; sgn=1 if (RB[i][:,2]@np.array([1,0,0]))>0 else -1
    z=np.cross(m-a,target-m); z/=np.linalg.norm(z); z=z*HS[up.split()[-1]]; Rw[i]=frame(m-a,z); Rw[j]=frame(target-m,z); P[j]=m; P[k]=target
HS={}
def hinge(av):
    # which way local z points when the joint bends the natural way
    RB,PB=rest(av); 
    for u,l,e in(('Thigh','Calf','Foot'),('UpperArm','Forearm','Hand')):
        z=RB[IX[f'Bip01 L {u}']][:,2]; HS[u]=1
        d,r,pos,n=clip('m-crouch-idle',5); W,_=world_of(av,r,pos,2); i,j,k=[IX[f'Bip01 L {q}'] for q in(u,l,e)]; P=pose2(av,r,pos,2); p=[P[av.ix[BN[q]]][:3,3] for q in(i,j,k)]; c=np.cross(p[1]-p[0],p[2]-p[1]); HS[u]=float(np.sign(c@W[i][:,2]))
    print('hinge',HS)
