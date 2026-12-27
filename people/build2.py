from anim import *
import struct,os
OUT='/home/claude/game/'; M=Av('male-adult-10'); F=Av('female-adult-14'); C=Av('male-child-01'); hinge(M); PAR=parents(M)
CLS={'m':M,'f':F,'c':C}
# ------------------------------------------------ clips
clips={}
def add(name,cls,Q,T,fps,stride=0): clips[name]=dict(c=cls,q=np.asarray(Q),t=np.asarray(T),fps=fps,stride=stride); print(name,cls,len(Q))
FING=[f'Bip01 {s} Finger{f}' for s in S for f in(1,2,3,4)]; X26=22+4
_,rf,_,_=clip('m-idle-neutral-01',5)
def curls(av,rot_,f):                      # four fingers as one, two joints a hand: turn away from the relaxed hand, in rest-model axes
    q=av.q.copy(); q0=av.q.copy()
    for n,v in rf.items():
        if 'Finger' in n and n in av.ix: q0[av.ix[n]]=v[3]; q[av.ix[n]]=v[3]
    for n,v in rot_.items():
        if 'Finger' in n and n in av.ix: q[av.ix[n]]=v[min(f,len(v)-1)]
    W0=av.world(q0); W=av.world(q); o=[]
    for s in S:
        A1=[];B1=[]
        for k in(1,2,3,4):
            a,b=av.ix[f'Bip01 {s} Finger{k}'],av.ix[f'Bip01 {s} Finger{k}1']; d=rot(W[a])@rot(W0[a]).T; e=rot(W0[a])@rot(W[a]).T@rot(W[b])@rot(W0[b]).T; A1.append(d); B1.append(e)
        for L in(A1,B1): u,_,v=np.linalg.svd(np.mean(L,0)); o.append(u@v)
    return mq(np.array(o))
def lib2(name,av,t0,t1,fps=15,lp=True):
    d,r,pos,n=clip(name,fps); a=int(t0*fps); b=min(int(t1*fps),n-1); L=b-a; pa=parents(av); Q=[];T_=[]
    for f in range(a,b): Rw,p=world_of(av,r,pos,f); Q.append(np.vstack([mq(tolocal(Rw,pa)),curls(av,r,f)])); T_.append(p)
    Q=np.array(Q)
    return loop(Q,np.array(T_),min(fps,L//3)) if lp else (Q,np.array(T_))
LOOPS='idleM m m-idle-neutral-01 .5 8|idleM2 m m-idle-neutral-03 2 11|idleM3 m m-idle-neutral-05 3 12|idleM4 m m-idle-waiting-01 4 14|idleM5 m m-idle-neutral-09 2 10|talkM m m-gestic-talk-neutral-01 .5 9|talkM2 m m-gestic-talk-relaxed-01 3 12|listenM m m-gestic-listen-neutral-01 2 10|listenM2 m m-gestic-listen-relaxed-01 4 12|phoneM m m-cell-phone-talk-01 1 9|textM m m-cell-phone-textmessage 5 12|drinkM m m-drink-drinking 0 14|beerM m m-drink-idle 2 9|sitM m m-sit-chair-breathe-01 .3 6|sitM2 m m-sit-chair-idle-relaxed-01 3 12|sitM3 m m-sit-chair-idle-neutral-01 4 12|idleF f f-idle-neutral-02 .5 8|idleF2 f f-idle-neutral-05 3 12|idleF3 f f-idle-waiting-01 4 14|idleF4 f f-idle-move-leg-01 0 10|bagF f f-hold-bag-idle-01 2 10|bagtalkF f f-hold-bag-talk 3 12|talkF f f-gestic-talk-relaxed-01 .5 9|talkF2 f f-gestic-talk-neutral-01 3 12|listenF f f-gestic-listen-neutral-01 2 10|textF f f-cell-phone-textmessage 4 11|sitF f f-sit-chair-idle-neutral-01 .5 8|sitF2 f f-sit-chair-idle-relaxed-01 4 13'
ONCE='lookM m m-idle-look-around-01|look2M m m-idle-look-around-02|scratchM m m-idle-scratch-head-01|faceM m m-idle-touch-face-01|legM m m-idle-shake-leg-01|coughM m m-idle-cough-01|dustM m m-idle-dust-01|stretchM m m-idle-stretch-arms-01|shrugM m m-gestic-shrug-01|waveM m m-wave-01|lookF f f-idle-look-around-01|hairF f f-idle-touch-hair-01|coughF f f-idle-cough-01|shrugF f f-gestic-shrug-01|waveF f f-wave-01|sitlookM m m-sit-chair-idle-look-around|sitlookF f f-sit-chair-idle-look-around|sithairF f f-sit-chair-idle-touch-hair'
for n,p,c in(('walkM','07_01','m'),('walkM2','35_01','m'),('walkF','35_01','f'),('walkC','35_01','c')): q,t,s_=walk(f'mot/{p}.bvh',CLS[c]); add(n,c,np.concatenate([q,np.tile([0,0,0,1.],(len(q),4,1))],1),t,30,s_)
for l in LOOPS.split('|'): n,c,k,a,b=l.split(); q,t=lib2(k,CLS[c],float(a),float(b)); add(n,c,q,t,15)
for l in ONCE.split('|'): n,c,k=l.split(); q,t=lib2(k,CLS[c],0,9,lp=False); add(n,c,q,t,15,-1)
for n,k in(('angryM','m-gestic-talk-excited-01'),('angryF','f-gestic-talk-excited-01')): c=n[-1].lower(); q,t=lib2(k,CLS[c],1,4.6,lp=False); add(n,c,q,t,15,-1)
RB,PB=rest(M); off=offsets(M); I=IX
def legs(Rw,P,sp=.185,az=.10,yaw=16,ay=None):
    ay=PB[I['Bip01 L Foot'],1] if ay is None else ay
    for s,g in(('L',1),('R',-1)):
        if Rw is None: continue
        limb(Rw,P,f'Bip01 {s} Thigh',f'Bip01 {s} Calf',f'Bip01 {s} Foot',off,np.array([g*sp,ay,az]),np.array([g*.42,.25,1.]),M,RB); Y=Ro.from_euler('y',g*yaw,degrees=True).as_matrix(); Rw[I[f'Bip01 {s} Foot']]=Y@RB[I[f'Bip01 {s} Foot']]; Rw[I[f'Bip01 {s} Toe0']]=Y@RB[I[f'Bip01 {s} Toe0']]
def reach(Rw,P,s,tgt,pole,hand):
    limb(Rw,P,f'Bip01 {s} UpperArm',f'Bip01 {s} Forearm',f'Bip01 {s} Hand',off,np.array(tgt),np.array(pole),M,RB); fo=Rw[I[f'Bip01 {s} Forearm']]; rel=RB[I[f'Bip01 {s} Forearm']].T@RB[I[f'Bip01 {s} Hand']]; Rw[I[f'Bip01 {s} Hand']]=fo@Ro.from_euler('xyz',hand,degrees=True).as_matrix()@rel
d,r,pos,n=clip('m-crouch-idle',15); Q=[];T=[];keep=None
for f in range(0,min(n,90)):
    Rw,p=world_of(M,r,pos,f); Rw0=Rw.copy(); root=np.array([p[0]*.3,.325+(p[1]-.36)*.0,-.235]); 
    loc=tolocal(Rw,PAR); Rw,P=fk(loc,root,off,PAR)
    # settle the back a little rounder and level the hips
    fixy=Ro.from_euler('y',-np.degrees(np.arctan2(Rw0[0][0,2],Rw0[0][2,2])) if 0 else 0,degrees=True).as_matrix()
    legs(Rw,P); reach(Rw,P,'L',(.115,.505,.335),(.75,-.1,.25),(0,0,-28)); reach(Rw,P,'R',(-.105,.490,.345),(-.75,-.1,.25),(0,0,-28)); Q.append(np.vstack([mq(tolocal(Rw,PAR)),curls(M,r,f)])); T.append(root)
    if f==0: keep=(Rw.copy(),P.copy(),root)
q,t=loop(np.array(Q),np.array(T),15); add('squat','m',q,t,15)
d,r,pos,n=clip('m-crouch-gestic',15); Q=[];T=[]
for f in range(0,min(n,150)):
    Rw,p=world_of(M,r,pos,f); root=np.array([p[0]*.3,.325,-.235]); loc=tolocal(Rw,PAR); Rw,P=fk(loc,root,off,PAR); legs(Rw,P); Q.append(np.vstack([mq(tolocal(Rw,PAR)),curls(M,r,f)])); T.append(root)
q,t=loop(np.array(Q),np.array(T),15); add('squatTalk','m',q,t,15)
for name,tgt,pole,h in(('catch',(-.27,1.22,.30),(-.8,-.2,-.4),(0,0,12)),('seed',(-.045,.80,.30),(-.8,-.5,.2),(0,0,-50))):
    Rw,P,root=keep[0].copy(),keep[1].copy(),keep[2]; reach(Rw,P,'R',tgt,pole,h); add(name,'m',[np.vstack([mq(tolocal(Rw,PAR)),np.tile([0,0,0,1.],(4,1))])],[root],1)
# ------------------------------------------------ meshes: fingers relaxed, faces rigid, 22 bones
def keepjoint(av,i):
    while i>=0 and av.nm[i] not in IX: i=av.par[i]
    return IX[av.nm[i]] if i>=0 else 0
def ell(c,r,seg,rg,y0=-1,tilt=0):
    P=[];N=[];T=[]; ct,st=np.cos(tilt),np.sin(tilt)
    for i in range(rg+1):
        e=np.arcsin(y0+(1-y0)*i/rg)
        for k in range(seg+1):
            t=k/seg*2*np.pi; u,v,w=np.cos(t)*np.cos(e),np.sin(e),np.sin(t)*np.cos(e); f=lambda a:(a[0],a[1]*ct-a[2]*st,a[1]*st+a[2]*ct); P.append(np.array(f((u*r[0],v*r[1],w*r[2])))+c); n=np.array(f((u/r[0],v/r[1],w/r[2]))); N.append(n/np.linalg.norm(n))
    for i in range(rg):
        for k in range(seg): p=i*(seg+1)+k; q=p+seg+1; T+=[(p,q,p+1),(p+1,q,q+1)]
    return np.array(P),np.array(N),np.array(T)
def cap(V,k):                              # an eight-piece flat cap that sits down on this very head
    cr=V[:,1].max(); b=V[(V[:,1]>cr-.105)&(V[:,1]<cr-.055)]; zc=(b[:,2].max()+b[:,2].min())/2; rx=np.abs(b[:,0]).max()+.013; rz=(b[:,2].max()-b[:,2].min())/2+.012; sg=int(26*k); L=[ell(np.array([0,cr-.034,zc-.004]),(rx*1.06,.035,rz*1.06),sg,int(9*k),-.05,.05),ell(np.array([0,cr-.034,zc-.004]),(rx*1.05,.058,rz*1.05),sg,int(6*k),-.98,.05),ell(np.array([0,cr-.083,zc+rz*.86]),(rx*.80,.008,.058),int(16*k),5,-1,.30),ell(np.array([0,cr+.001,zc-.004]),(.010,.005,.010),7,4)]; q=L[1]; p=q[0]; y=p[:,1]; f=np.clip((cr-.034-y)/.058,0,1); p[:,0]*=1-.05*f; p[:,2]=(p[:,2]-zc)*(1-.05*f)+zc; h=np.maximum(np.hypot(p[:,0]/(rx*.985),(p[:,2]-zc)/(rz*.985)),1e-6); s_=np.where((f>.05)&(h<1),1/h,1); p[:,0]*=s_; p[:,2]=(p[:,2]-zc)*s_+zc; P=[];N=[];T=[];o=0
    for p,n,t in L: P.append(p);N.append(n);T.append(t+o);o+=len(p)
    return np.vstack(P),np.vstack(N),np.vstack(T)

XB=['FAL','FBL','FAR','FBR','JAW','LID','EYL','EYR']; XP=[9,22,13,24,5,5,5,5]
def keep2(av,i,full):                      # which of the 30 bones owns this joint
    n=av.nm[i]
    if full:
        w=n.split()
        if len(w)>2 and w[2].startswith('Finger') and w[2][6]!='0': return (22 if w[1]=='L' else 24)+(len(w[2])>7)
        k=w[1] if len(w)>1 else ''
        if k in('MJaw','LMouthBottom','RMouthBottom','MBottomLip','MTongue'): return 26
        if k in('LEyeBlinkTop','REyeBlinkTop'): return 27
        if k=='LEye': return 28
        if k=='REye': return 29
    return keepjoint(av,i)
def mesh(av,lod,cls):                      # skinned to the class rest pose, so every body and head shares its joints exactly
    a=Av(av,lod); q=a.q.copy(); K=CLS[cls]
    for n,v in rf.items():
        if 'Finger' in n and n in a.ix: q[a.ix[n]]=v[3]
    W=a.world(q); RK,PK=rest(K); D=np.tile(np.eye(4),(30,1,1))
    for b,n in enumerate(BN): R_=RK[b]@rot(W[a.ix[n]]).T; D[b,:3,:3]=R_; D[b,:3,3]=PK[b]-R_@W[a.ix[n]][:3,3]
    for x in range(8): D[22+x]=D[{0:9,1:9,2:13,3:13}.get(x,5)]
    full=lod=='web'; jm=np.array([keep2(a,a.ix[n],full) for n in a.jn]); out={}
    piv=lambda ns:np.mean([(D[keep2(a,a.ix[n],True)]@np.r_[W[a.ix[n]][:3,3],1])[:3] for n in ns],0)
    pv=[piv([f'Bip01 L Finger{i}' for i in(1,2,3,4)]),piv([f'Bip01 L Finger{i}1' for i in(1,2,3,4)]),piv([f'Bip01 R Finger{i}' for i in(1,2,3,4)]),piv([f'Bip01 R Finger{i}1' for i in(1,2,3,4)]),piv(['Bip01 MJaw']),piv(['Bip01 LEye','Bip01 REye']),piv(['Bip01 LEye']),piv(['Bip01 REye'])]
    for (P,N,Tr,U,m),p in zip(a.skin(W),a.d['parts']):
        J=jm[np.array(p['J'],int).reshape(-1,4)]; w=np.array(p['W'],float).reshape(-1,4); w=w/w.sum(1,keepdims=True); acc=np.zeros((len(P),30)); np.add.at(acc,(np.repeat(np.arange(len(P)),4),J.ravel()),w.ravel()); o=np.argsort(-acc,1)[:,:4]; WW=np.take_along_axis(acc,o,1); WW/=WW.sum(1,keepdims=True)
        MM=np.einsum('vk,vkij->vij',WW,D[o]); P=np.einsum('vij,vj->vi',MM[:,:3,:3],P)+MM[:,:3,3]; N=np.einsum('vij,vj->vi',MM[:,:3,:3],N); N=N/np.linalg.norm(N,axis=1,keepdims=True); out[m]=[P,N,U%1.0001,Tr,o,WW]
    out['pv']=np.array(pv); return out
def tor(c,R,r,seg,rs_,squash=1.):
    P=[];N=[];T=[]
    for i in range(seg+1):
        a=i/seg*2*np.pi; w=1+.13*np.sin(a*5+.7)+.07*np.sin(a*9)
        for k in range(rs_+1):
            b=k/rs_*2*np.pi; n=np.array([np.cos(a)*np.cos(b),np.sin(b),np.sin(a)*np.cos(b)]); P.append(np.array(c)+np.array([np.cos(a)*(R[0]+r*w*np.cos(b)),r*w*squash*np.sin(b),np.sin(a)*(R[1]+r*w*np.cos(b))])); N.append(n)
    for i in range(seg):
        for k in range(rs_): p=i*(rs_+1)+k; q=p+rs_+1; T+=[(p,p+1,q),(p+1,q+1,q)]
    return np.array(P),np.array(N),np.array(T)
def skull(V): cr=V[:,1].max(); b=V[(V[:,1]>cr-.105)&(V[:,1]<cr-.055)]; return cr,(b[:,2].max()+b[:,2].min())/2,np.abs(b[:,0]).max(),(b[:,2].max()-b[:,2].min())/2
def join(L):
    P=[];N=[];T=[];o=0
    for p,n,t in L: P.append(p);N.append(n);T.append(t+o);o+=len(p)
    return np.vstack(P),np.vstack(N),np.vstack(T)
def beanie(V,k):                           # a plain knitted hat with a turned-up edge
    cr,zc,rx,rz=skull(V); sg=int(24*k); y0=cr-.098; return join([ell(np.array([0,y0,zc]),(rx+.011,.115,rz+.011),sg,int(9*k),0,.10),ell(np.array([0,y0+.012,zc]),(rx+.017,.030,rz+.017),sg,int(6*k),-.95,.10)])
def beret(V,k):                            # a fluffy mohair beret, pulled a little to one side
    cr,zc,rx,rz=skull(V); sg=int(24*k); y0=cr-.052; p,n,t=ell(np.array([.006,y0+.026,zc-.012]),(rx*1.30,.070,rz*1.20),sg,int(10*k),-1,.16); q=ell(np.array([0,y0-.012,zc]),(rx+.012,.030,rz+.012),sg,int(5*k),-.95,.12); w=1+.035*np.sin(np.arctan2(p[:,2]-zc,p[:,0])*4+1); p[:,0]*=w; return join([(p,n,t),q])
def neckring(V,k):                         # a knitted scarf wound round the neck
    cr=V[:,1].max(); y=cr-.262; b=V[np.abs(V[:,1]-y)<.03]; zc=(b[:,2].max()+b[:,2].min())/2 if len(b) else 0.; rx=np.percentile(np.abs(b[:,0]),88) if len(b) else .06; rz=(b[:,2].max()-b[:,2].min())/2 if len(b) else .06; rx=min(rx,.075); rz=min(rz,.075); a=tor((0,y-.004,zc),(rx+.012,rz+.012),.030,int(22*k),int(9*k),1.15); c=tor((0,y-.040,zc+.004),(rx+.026,rz+.024),.028,int(22*k),int(9*k),1.05); return join([a,c])
def scarf(H,k):                            # a printed headscarf: a shell over the skull with a smooth edge round the face, tied under the chin
    V=H['head'][0]; c=np.array([0,V[:,1].max()-.115,np.percentile(V[:,2],50)-.004]); d=V-c; r=np.linalg.norm(d,axis=1); u=d/r[:,None]; ns,nr=int(34*k),int(15*k); G=np.zeros((nr+1,ns+1,3))
    for j in range(ns+1):
        f=2*np.pi*j/ns; sx,sy=np.sin(f),np.cos(f); a0=np.radians(1/np.sqrt((sx/57)**2+(sy/(37 if sy>0 else 66))**2))
        for i in range(nr+1):
            a=a0+(np.radians(178)-a0)*(i/nr)**.92; q=np.array([np.sin(a)*sx,np.sin(a)*sy,np.cos(a)]); cs=u@q; w=np.exp(-(1-cs)/.010); m=cs>.988; e2=np.degrees(np.arcsin(np.clip(q[1],-1,1)))
            R_=(w*r).sum()/max(w.sum(),1e-9) if w.sum()>1e-6 else .10; R_=max(R_,r[m].max() if m.any() else 0)+(.006 if i==0 else .011)
            if e2<-34: R_=min(R_,.120+.0004*(-34-e2)+.030*max(0,-q[2])*min(1,(-34-e2)/25))
            G[i,j]=c+q*R_
    for _ in range(3): g=G.copy(); g[1:-1,:-1]=(G[1:-1,:-1]*2+G[:-2,:-1]+G[2:,:-1]+np.roll(G[1:-1,:-1],1,1)+np.roll(G[1:-1,:-1],-1,1))/6; g[0,:-1]=(G[0,:-1]*2+np.roll(G[0,:-1],1,0)+np.roll(G[0,:-1],-1,0))/4; g[:,-1]=g[:,0]; G=g
    P=G.reshape(-1,3); U=np.array([[p[0]*2.6+.5,p[1]*2.6] if abs(p[2]-c[2])>.05 else [p[2]*2.6+.5,p[1]*2.6] for p in P]); U=np.array([[j/ns*2.,.1+i/nr*1.3] for i in range(nr+1) for j in range(ns+1)]); T=[]
    for i in range(nr):
        for j in range(ns): a,b,c1,d1=i*(ns+1)+j,i*(ns+1)+j+1,(i+1)*(ns+1)+j,(i+1)*(ns+1)+j+1; T+=[(a,c1,b),(b,c1,d1)]
    P=list(P);U=list(U); chin=G[0,ns//2]+np.array([0,-.004,.004])
    for g_ in(-1,1):                       # the two ends
        o=len(P); L=[chin+[g_*.004,0,.006],chin+[g_*.024,-.030,.016],chin+[g_*.040,-.078,.012]]
        for q,wd in zip(L,(.008,.019,.004)): P+=[q+[-wd,0,0],q+[wd,.004,.004]]; U+=[[.1,.1],[.3,.1]]
        for i in(0,1): a=o+i*2; T+=[(a,a+2,a+1),(a+1,a+2,a+3)]
    k0=len(P); p,n,t=ell(chin+[0,0,.008],(.015,.013,.011),8,5); P=np.vstack([np.array(P),p]); U=np.vstack([np.array(U),np.full((len(p),2),.2)]); T=np.vstack([np.array(T),t+k0]); N=np.zeros_like(P); fn=np.cross(P[T[:,1]]-P[T[:,0]],P[T[:,2]]-P[T[:,0]])
    if (fn[:k0//2]*(P[T[:k0//2,0]]-c)).sum()<0: T=T[:,::-1]; fn=-fn
    for q in range(3): np.add.at(N,T[:,q],fn)
    g=np.arange(nr+1)*(ns+1); q=N[g]+N[g+ns]; N[g]=q; N[g+ns]=q; N[nr*(ns+1):(nr+1)*(ns+1)]=N[nr*(ns+1):(nr+1)*(ns+1)].sum(0)
    N=N/np.maximum(np.linalg.norm(N,axis=1,keepdims=True),1e-12); return P,N,U,T

# ------------------------------------------------ who is who: id, body, head, extra, kind
WHO=[('l1','male-adult-10','male-adult-10','cap','m'),('l2','male-adult-10','male-adult-20','','m'),('l3','male-adult-17','male-adult-17','','m'),('l4','male-adult-10','male-adult-16','beanie','m'),('l5','male-adult-17','male-adult-11','','m'),
 ('p1','male-adult-20','male-adult-20','beanie','m'),('p2','male-adult-13','male-adult-13','','m'),('p3','worker','male-adult-10','beanie+ring','m'),('p4','male-adult-07','male-adult-07','','m'),('p5','male-adult-05','male-adult-05','cap','m'),('p6','male-adult-14','male-adult-14','','m'),('p7','business-male-02','business-male-02','','m'),('p8','worker','male-adult-05','cap+ring','m'),('d1','business-male-04','business-male-04','cap','m'),('d2','male-adult-03','male-adult-03','cap','m'),
 ('w1','female-adult-14','female-adult-14','beret','f'),('w2','female-adult-15','female-adult-15','','f'),('w3','female-adult-05','female-adult-05','','f'),('w4','business-female-02','business-female-02','beret+ring','f'),('w5','female-adult-09','female-adult-11','ring','f'),('w6','female-adult-09','female-adult-09','beret','f'),('w7','female-adult-11','female-adult-11','','f'),
 ('g1','shawl','granny','sh1','f'),('g2','shawl','granny','sh2','f'),('g3','shawl','shawl','sh3','f'),('g4','shawl','grannyb','sh4','f'),('c1','male-child-01','male-child-01','','c'),('c2','female-child-01','female-child-01','','c')]
EX=['cap','beanie','beret','ring','sh1','sh2','sh3','sh4']          # one sheet of four per person: hats with a scarf, or headscarves with a scarf
if os.environ.get('ONLY'): WHO=[w for w in WHO if w[0] in os.environ['ONLY'].split(',')]
uq=lambda L:list(dict.fromkeys(L)); BOD=uq(b for _,b,_,_,_ in WHO); HED=uq(h for _,_,h,_,_ in WHO); CLSN={b:c for _,b,_,_,c in WHO}; OPA=[h for h in HED if os.path.exists(f'{R}{h}.opacity.color.png') and not h.startswith('granny')]; _w=cv2.cvtColor(cv2.imread(R+'female-adult-06.head.color.png')[:,:,:3],cv2.COLOR_BGR2HSV); SHW=cv2.erode(((_w[...,1]<40)&(_w[...,2]>110)).astype(np.uint8),np.ones((3,3)))>0; SHV=_w[...,2]; SLOT=OPA+[None]*(-len(OPA)%4)+EX
rd=lambda n,m,k:cv2.imread(f'{R}{n}.{m}.{k}.png',cv2.IMREAD_UNCHANGED)
def rs(im,w,h): return cv2.resize(im,(w,h),interpolation=cv2.INTER_AREA)
def b3(im): return im[:,:,:3] if im.ndim==3 else cv2.cvtColor(im,cv2.COLOR_GRAY2BGR)
def raster(U,T,vals,S,thr=None):           # paint per-vertex values into the texture
    o=np.zeros((S,S)+vals.shape[1:],np.float32); m=np.zeros((S,S),np.uint8)
    for t in T:
        u=U[t]*S; lo=np.floor(u.min(0)).astype(int)-1; hi=np.ceil(u.max(0)).astype(int)+2; lo=lo.clip(0,S-1); hi=hi.clip(1,S); X,Y=np.meshgrid(np.arange(lo[0],hi[0])+.5,np.arange(lo[1],hi[1])+.5); d=(u[1,1]-u[2,1])*(u[0,0]-u[2,0])+(u[2,0]-u[1,0])*(u[0,1]-u[2,1])
        if abs(d)<1e-9: continue
        a=((u[1,1]-u[2,1])*(X-u[2,0])+(u[2,0]-u[1,0])*(Y-u[2,1]))/d; b=((u[2,1]-u[0,1])*(X-u[2,0])+(u[0,0]-u[2,0])*(Y-u[2,1]))/d; c=1-a-b; k=(a>-.02)&(b>-.02)&(c>-.02); v=a[...,None]*vals[t[0]]+b[...,None]*vals[t[1]]+c[...,None]*vals[t[2]]; o[lo[1]:hi[1],lo[0]:hi[0]][k]=v[k]; m[lo[1]:hi[1],lo[0]:hi[0]][k]=1
    return o,m

def bodytex(b,lad):
    mb=mesh(b,'web',CLSN[b]); P,N,U,T,J,WW=mb['body']; S=1024; hands=np.isin(J,[9,13,4,5,22,23,24,25])
    col=rs(b3(rd(b,'body','color')),S,S).astype(np.float32); info,cov=raster(U,T,np.column_stack([P,N[:,0],(hands*WW).sum(1)]),S)
    if lad:
        x,y,z,nx=info[...,0],info[...,1],info[...,2],info[...,3]; zz=np.interp(y,[.08,.5,.95],[-.052,-.02,.004]); g=(np.abs(nx)>.45)&(y<.93)&(y>.13)&(cov>0)
        for o in(-.017,.017): w=np.clip(1.6-np.abs(z-zz-o)/.0042,0,1)*g; col=col*(1-w[...,None]*.92)+np.array([222,226,228],np.float32)*w[...,None]*.92*(.55+.45*np.clip(col.mean(-1,keepdims=True)/38,0,1))
    c8=col.clip(0,255).astype(np.uint8); hsv=cv2.cvtColor(c8,cv2.COLOR_BGR2HSV).astype(int); H,Sa,V=hsv[...,0],hsv[...,1],hsv[...,2]; skin=((H<18)|(H>172))&(Sa>45)&(Sa<175)&(V>95) if not lad else np.zeros_like(H,bool); skin=cv2.morphologyEx(skin.astype(np.uint8),cv2.MORPH_OPEN,np.ones((5,5)))>0; no=skin&(b in('shawl','female-adult-04','female-adult-05','female-adult-15','female-adult-11','female-adult-09','male-adult-07','male-adult-20'))|(info[...,4]>.35)
    top=info[...,1]>(.95 if CLSN[b]!='c' else .72); shoe=info[...,1]<.10; m=np.where(top,255,200); m=np.where(shoe|no,150,m); m=np.where(cov>0,m,cv2.dilate(m.astype(np.uint8)*(cov>0).astype(np.uint8),np.ones((9,9)))); return np.dstack([c8,np.maximum(m,150).astype(np.uint8)])
def tweed():
    r=np.random.default_rng(3); X,Y=np.meshgrid(range(512),range(512)); t=np.full((512,512,3),(44,50,54),np.float32)*(.8+.35*(((X+Y)//6)%2)+.25*cv2.resize(r.random((256,256)),(512,512)))[...,None]; t[::44]*=.72; t[:,::44]*=.72; return np.dstack([t.clip(0,255).astype(np.uint8),np.full((512,512),255,np.uint8)])
def cloth(t):                              # printed cloth takes the painted folds of the white shawl it replaces
    f=cv2.resize(SHV,(512,512),interpolation=cv2.INTER_AREA).astype(np.float32); f=np.where(f>60,f/228.,1.)**1.6; t=t.copy(); t[...,:3]=(t[...,:3]*f[...,None]).clip(0,255); return t
def lace():
    X,Y=np.meshgrid(range(512),range(512)); a=np.sin(X*np.pi/11)*np.sin(Y*np.pi/11); k=np.where(np.abs(a)>.62,.74,1.)*(.94+.06*np.sin((X+Y)*.8)); return np.dstack([(np.array([196,206,214],np.float32)*k[...,None]).astype(np.uint8),np.full((512,512),255,np.uint8)])
def knit(a,b):                              # stocking stitch with stripes along the hat
    X,Y=np.meshgrid(range(512),range(512)); r=np.random.default_rng(8); rib=.62+.38*np.abs(np.sin(X*np.pi/9))**.7; st=.86+.14*np.sin(Y*np.pi/5+np.abs(((X/9)%1)-.5)*6); k=((Y//42)%4==1)[...,None]; c=np.where(k,np.array(b,np.float32),np.array(a,np.float32)); t=c*(rib*st)[...,None]*1.25+r.normal(0,4,(512,512,1)); return np.dstack([t.clip(0,255).astype(np.uint8),np.full((512,512),255,np.uint8)])
def mohair(a):
    r=np.random.default_rng(12); im=np.full((512,512,3),a,np.uint8)
    for _ in range(9000): x,y=r.integers(0,512,2); an=r.random()*6.28; l=6+r.random()*16; k=.6+r.random()*1.1; cv2.line(im,(int(x),int(y)),(int(x+np.cos(an)*l),int(y+np.sin(an)*l)),tuple(int(min(255,v*k)) for v in a),1,cv2.LINE_AA)
    return np.dstack([cv2.GaussianBlur(im,(0,0),.7),np.full((512,512),255,np.uint8)])
def floral(base,seed):
    r=np.random.default_rng(seed); im=np.full((512,512,3),base,np.uint8); wrap=lambda f:[f(dx,dy) for dx in(-512,0,512) for dy in(-512,0,512)]
    for _ in range(26):
        x,y=r.integers(0,512,2); R_=int(r.integers(20,46)); red=[(38,30,176),(70,60,210),(60,120,226),(190,170,235)][r.integers(0,4)]; a0=r.random()*6
        for i in range(5): a=a0+i*1.257; wrap(lambda dx,dy:cv2.ellipse(im,(int(x+dx+np.cos(a)*R_*1.25),int(y+dy+np.sin(a)*R_*1.25)),(int(R_*.6),int(R_*.24)),np.degrees(a),0,360,(52,104,46),-1,cv2.LINE_AA))
        for i in range(7): a=a0+i*.9; wrap(lambda dx,dy:cv2.circle(im,(int(x+dx+np.cos(a)*R_*.5),int(y+dy+np.sin(a)*R_*.5)),int(R_*.46),tuple(int(c*(.8+.06*i)) for c in red),-1,cv2.LINE_AA))
        wrap(lambda dx,dy:cv2.circle(im,(int(x+dx),int(y+dy)),int(R_*.3),tuple(int(c*.6) for c in red),-1,cv2.LINE_AA)); wrap(lambda dx,dy:cv2.circle(im,(int(x+dx),int(y+dy)),int(R_*.12),(90,200,235),-1,cv2.LINE_AA))
    n=r.normal(0,5,(512,512,1)); return np.dstack([(im+n).clip(0,255).astype(np.uint8),np.full((512,512),255,np.uint8)])
def assemble(w,lod):
    k,b,h,ex,c=w; ex=ex.split('+') if ex else []; B=mesh(b,lod,c); H=B if h==b else mesh(h,lod,c); L=[]; pv=np.vstack([B['pv'][:4],H['pv'][4:]])
    def put(p,flag,slot=None):
        P,N,U,T,J,WW=p; u=U.copy(); fl=np.full(len(P),flag)
        if slot is not None: s=SLOT.index(slot); u=u.clip(.002,.998) if slot in OPA else u; o=np.array([s%2,s//2%2])*.5; u=(u%1.0001)*.492+.004+o if slot not in OPA else u*.5+o
        L.append([P,N,u,T,J,WW,fl])
    put(B['body'],0); hd=(H if b!='shawl' else B)['head']; pv=np.vstack([B['pv'][:4],(H if b!='shawl' else B)['pv'][4:]])
    if b=='shawl':                         # the big shawl is cut off the head and gets a cloth of its own; face pictures share one layout, so any aged face fits
        q=hd[2][hd[3]].mean(1); px=SHW[(q[:,1]%1*(SHW.shape[0]-1)).astype(int),(q[:,0]%1*(SHW.shape[1]-1)).astype(int)]; cl=lambda t:[np.asarray(hd[i])[np.unique(t)] for i in(0,1,2)]+[np.searchsorted(np.unique(t),t)]+[np.asarray(hd[i])[np.unique(t)] for i in(4,5)]
        put(cl(hd[3][px]),3,ex[0]); put(B['opacity'],1,'shawl'); hd=cl(hd[3][~px])
    ew=np.where(np.isin(hd[4],[28,29]),hd[5],0).sum(1); put(hd,4); L[-1][6]=np.where(ew>.6,2,4)
    if b!='shawl' and 'opacity' in H and not any(x.startswith('scarf') for x in ex) and not('beanie' in ex and h=='male-adult-10'): put(H['opacity'],1,h)
    if 'cap' in ex:
        V=hd[0]; top=np.array([0,0,V[V[:,1]>V[:,1].max()-.10][:,2].mean()]); P,N,T=cap(V,{'web':1,'l1':.75,'l2':.5}[lod]); U=np.column_stack([(P[:,0]-top[0])*3+.5,(P[:,2]-top[2])*3+.5]).clip(0,1); J=np.zeros((len(P),4),int); J[:,0]=5; WW=np.zeros((len(P),4)); WW[:,0]=1; put([P,N,U,T,J,WW],3,'cap')
    for sc in [x for x in ex if x.startswith('scarf')]:
        P,N,U,T=scarf(H,{'web':1,'l1':.8,'l2':.55}[lod]); J=np.zeros((len(P),4),int); J[:,0]=5; J[:,1]=4; WW=np.zeros((len(P),4)); y0=hd[0][:,1].max()-.24; f=np.clip((y0-P[:,1])/.07,0,1)*.7; WW[:,0]=1-f; WW[:,1]=f; put([P,N,(U*.999)%1. if 0 else U/np.array([2.,1.42]),T,J,WW],3,sc)
    for x,f in(('beanie',beanie),('beret',beret),('ring',neckring),('ring2',neckring)):
        if x not in ex: continue
        P,N,T=f(hd[0],{'web':1,'l1':.75,'l2':.5}[lod]); fn=np.cross(P[T[:,1]]-P[T[:,0]],P[T[:,2]]-P[T[:,0]]); 
        if (fn*N[T[:,0]]).sum()<0: T=T[:,::-1]
        zc=P[:,2].mean(); U=np.column_stack([np.arctan2(P[:,2]-zc,P[:,0])/6.2832+.5,((P[:,1]-P[:,1].min())/max(np.ptp(P[:,1]),1e-6))*.9+.05]); J=np.zeros((len(P),4),int); J[:,0]=5 if not x.startswith('ring') else 4; WW=np.zeros((len(P),4)); WW[:,0]=1; put([P,N,U,T,J,WW],3,x)
    o=0
    for q in L: q[3]=np.asarray(q[3])+o; o+=len(q[0])
    return [np.concatenate([q[i] for q in L]) for i in range(7)],pv
def pack(m):
    P,N,U,T,J,WW,fl=m; n=len(P); a=np.zeros((n,24),np.uint8); a[:,0:6]=(P*8000).round().clip(-32767,32767).astype('<i2').view(np.uint8).reshape(-1,6); a[:,6]=fl; a[:,8:11]=(N*127).round().astype(np.int8).view(np.uint8); a[:,12:16]=(U*65535).round().clip(0,65535).astype('<u2').view(np.uint8).reshape(-1,4); a[:,16:20]=J; w=(WW*255).round().astype(int); w[:,0]+=255-w.sum(1); a[:,20:24]=w; return a.tobytes(),T.astype('<u2').tobytes(),n,T.size
import pickle,gzip
hdr=dict(bones=BN,par=PAR,cls={k:dict(off=offsets(a).round(5).tolist(),rb=mq(rest(a)[0]).round(6).tolist(),pb=rest(a)[1].round(5).tolist()) for k,a in CLS.items()},clips={},who=[],nb=len(BOD),nh=len(HED),no=(len(SLOT)+3)//4); blob=b''; hi=b''
for k,c in clips.items():
    q=np.asarray(c['q']); q=q*np.where(q[...,3:]<0,-1,1); a=(q[...,:3]*32767).round().astype('<i2').tobytes(); a+=b'\0'*(-len(a)%4); hdr['clips'][k]=dict(c=c['c'],n=len(q),fps=c['fps'],stride=round(float(c['stride']),3),o=len(blob),t=np.round(c['t'],4).ravel().tolist()); blob+=a
D=pickle.load(open('loco.pkl','rb')); q=np.concatenate([d['q'] for d in D]); q=q*np.where(q[...,3:]<0,-1,1); F=np.concatenate([d['F'] for d in D]); t=np.concatenate([d['t'] for d in D]); dr=np.concatenate([d['d'] for d in D]); con=np.concatenate([d['c'] for d in D]); n=len(q)
a=(q[...,:3]*32767).round().astype('<i2').tobytes(); b_=np.column_stack([(t*8000).round(),(dr*np.array([1,1,1])*200000).round().clip(-32767,32767)]).astype('<i2').tobytes(); f_=(F*6000).round().clip(-32767,32767).astype('<i2').tobytes(); cb=(con[:,0]+2*con[:,1]).astype(np.uint8).tobytes(); a+=b'\0'*(-len(a)%4)
hdr['loco']=dict(n=n,o=len(blob),seg=[len(d['q']) for d in D],nm=[d['n'] for d in D]); blob+=a+b_+f_+cb; blob+=b'\0'*(-len(blob)%4); print('clips',len(clips),'blob',len(blob))
for i,w in enumerate(WHO):
    k,b,h,ex,c=w; e=dict(id=k,c=c,l=[],b=BOD.index(b),h=HED.index(h)); ex=ex.split('+') if ex else []; sl=SLOT.index('shawl') if b=='shawl' else SLOT.index(h) if h in OPA else -1; e['o']=sl//4 if sl>=0 else 0; e['x']=SLOT.index(ex[0])//4 if ex else 0; assert len({SLOT.index(x)//4 for x in ex})<2
    for lod in('web','l1','l2'):
        m,pv=assemble(w,lod); v,ix,nv,ni=pack(m); y=v+ix; y+=b'\0'*(-len(y)%4)
        if lod=='web': e['pv']=pv.round(4).ravel().tolist(); e['l'].append([len(hi),nv,ni]); hi+=y
        else: e['l'].append([len(blob),nv,ni]); blob+=y
    hdr['who'].append(e); print(k,e['l'],e['b'],e['h'],e['o'],e['x'])
from PIL import Image
def save(A,name,sizes):
    im=Image.fromarray(cv2.cvtColor(A,cv2.COLOR_BGRA2RGBA))
    for s,d,q_ in sizes: (im if im.size[0]==s else im.resize((s,s),Image.BOX)).save(f'{OUT}ppl/{d}{name}.webp',quality=q_,alpha_quality=80,exact=True,method=4)
for f in os.listdir(OUT+'ppl'):
    if not f.startswith('boy') and f!='s': os.remove(OUT+'ppl/'+f)
for f in os.listdir(OUT+'ppl/s'):
    if not f.startswith('boy'): os.remove(OUT+'ppl/s/'+f)
ZN=lambda im,s:Image.fromarray(cv2.cvtColor(cv2.resize(b3(im),(s,s),interpolation=cv2.INTER_AREA),cv2.COLOR_BGR2RGB))
for i,b in enumerate(BOD): save(bodytex(b,b=='male-adult-10'),f'b{i}',((1024,'',82),(512,'s/',80))); [ZN(rd(b,'body','normal'),s).save(f'{OUT}ppl/{d}b{i}_n.webp',quality=84,method=4) for s,d in((512,''),(256,'s/'))]; print('body',i,b)
for i,h in enumerate(HED):
    A=rs(b3(rd(h,'head','color')),1024,1024); save(np.dstack([A,np.full(A.shape[:2],255,np.uint8)]),f'h{i}',((1024,'',84),(512,'s/',84))); [ZN(rd(h,'head','normal'),s).save(f'{OUT}ppl/{d}h{i}_n.webp',quality=86,method=4) for s,d in((512,''),(256,'s/'))]
for i in range(hdr['no']):
    A=np.zeros((1024,1024,4),np.uint8)
    for j,x in enumerate(SLOT[i*4:i*4+4]):
        if x is None: continue
        if x in OPA: o=rd(x,'opacity','color'); o=rs(cv2.cvtColor(o,cv2.COLOR_BGR2BGRA) if o.shape[2]==3 else o,512,512)
        else: o={'cap':tweed,'scarf':lambda:floral((36,26,104),5),'scarf2':lambda:floral((96,58,30),9),'beanie':lambda:knit((30,28,27),(30,28,27)),'beret':lambda:mohair((84,68,104)),'ring':lambda:knit((58,56,60),(40,36,96)),'sh1':lambda:cloth(floral((36,26,104),5)),'sh2':lambda:cloth(floral((78,46,26),9)),'sh3':lambda:cloth(lace()),'sh4':lambda:cloth(floral((40,62,34),21))}[x]()
        A[j//2*512:j//2*512+512,j%2*512:j%2*512+512]=o
    save(A,f'o{i}',((1024,'',84),(512,'s/',82)))
j=json.dumps(hdr,separators=(',',':')).encode(); j+=b' '*(-(len(j)+4)%4); z=lambda n_,d:(open(OUT+'ppl/'+n_,'wb').write(gzip.compress(d,9)),print(n_,len(d),os.path.getsize(OUT+'ppl/'+n_)))
z('ppl.gz.bin',struct.pack('<I',len(j))+j+blob); z('ppl_h.gz.bin',hi)
# the finished pictures travel in two bundles (one per quality)
import re
def bundle(d,out):
    f=sorted(x for x in os.listdir(d) if re.match(r'^[bho]\d+(_n)?\.webp$',x)); h={};b=b''
    for x in f: y=open(d+x,'rb').read(); h[x[:-5]]=[len(b),len(y)]; b+=y; os.remove(d+x)
    j=json.dumps(h,separators=(',',':')).encode(); open(out,'wb').write(struct.pack('<I',len(j))+j+b)
bundle(OUT+'ppl/',OUT+'ppl/skins.bin'); bundle(OUT+'ppl/s/',OUT+'ppl/skins_s.bin')
