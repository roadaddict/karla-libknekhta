# Locomotion database: CMU walks (starts, stops, turns, veers) on the Rocketbox skeleton, 30 fps, root on the ground under the hips.
from anim import *
from scipy.signal import savgol_filter as sg
from scipy.ndimage import median_filter
FPS=30
SEG=[('91_02',1.6,14.4),('91_29',2.6,18.0),('91_22',2.6,17.4),('91_57',1.5,9.6),('91_04',1.2,17.9),('104_19',.8,7.4),('82_11',.1,5.7),('83_36',1.2,8.7),('83_37',.6,7.8),('81_04',2.2,7.9),('16_17',.1,4.2),('16_19',.1,3.3),('16_27',.1,2.0),('16_29',.1,2.4),('16_11',.1,4.4),('16_13',.1,3.6),('82_12',.1,3.4),('39_01',.1,3.2),('16_21',.1,2.5),('07_12',.15,2.2),('07_01',.1,2.6),('35_01',.1,2.9),('91_10',2.2,14.5),('69_16',.3,8.9),('69_20',.1,4.4),('69_24',.1,3.5)]
def retarget(path,av,t0,t1):
    J,D,ft=bvh(path); ji={j['n']:i for i,j in enumerate(J)}; R0,P0=bvhworld(J,D[0]); RB,PB=rest(av); pa=parents(av); A=[]
    for n in BN:
        k=n.split()[-1]; s=n.split()[1] if len(n.split())>2 else ''
        if k in CH: A.append(align(PB[IX[f'Bip01 {s} {CH[k]}']]-PB[IX[n]],P0[ji[MAP[f'Bip01 {s} {CH[k]}']]]-P0[ji[MAP[n]]]))
        elif k=='Hand': A.append(A[-1])
        else: A.append(np.eye(3))
    a=max(1,int(t0/ft)); b=min(len(D)-1,int(t1/ft)); n=int((b-a)*ft*FPS); fr=np.array([a+i/FPS/ft for i in range(n)]); W=[]
    raw={f:bvhworld(J,D[f]) for f in range(a-2 if a>2 else a,b+2 if b+2<len(D) else b+1)}; lo,hi=min(raw),max(raw)
    leg=lambda p,h,k,f:np.linalg.norm(p[k]-p[h])+np.linalg.norm(p[f]-p[k]); sc=leg(PB,IX['Bip01 L Thigh'],IX['Bip01 L Calf'],IX['Bip01 L Foot'])/leg(P0,ji['LeftUpLeg'],ji['LeftLeg'],ji['LeftFoot'])
    mi=[ji[MAP[x]] for x in BN]; R=np.zeros((n,22,3,3)); H=np.zeros((n,3))
    for i,x in enumerate(fr):
        f=int(x); w=x-f; r0,p0=raw[max(lo,min(hi,f))]; r1,p1=raw[max(lo,min(hi,f+1))]; H[i]=(p0[ji['Hips']]*(1-w)+p1[ji['Hips']]*w)*sc
        ra=r0[mi]; rb=r1[mi]; m=ra*(1-w)+rb*w; u,_,v=np.linalg.svd(m); m=u@v; R[i]=np.einsum('bij,bkj->bik',m,R0[mi])@np.array(A)@RB
    return R,H,RB,PB,pa
def build(av):
    off=offsets(av); out=[]; 
    for name,t0,t1 in SEG:
        R,H,RB,PB,pa=retarget(f'mot/{name}.bvh',av,t0,t1); n=len(R)
        # world positions of the feet
        P=np.zeros((n,22,3)); P[:,0]=H
        for b in range(1,22): P[:,b]=P[:,pa[b]]+np.einsum('nij,j->ni',R[:,pa[b]],off[b])
        toe=[IX['Bip01 L Toe0'],IX['Bip01 R Toe0']]; ank=[IX['Bip01 L Foot'],IX['Bip01 R Foot']]
        g=np.percentile(P[:,toe,1].min(1),12)-PB[toe[0],1]; P[:,:,1]-=g; H=P[:,0].copy()
        fw=np.einsum('nij,j->ni',R[:,0],RB[0].T@np.array([0,0,1.])); yaw=np.unwrap(np.arctan2(fw[:,0],fw[:,2])); w1=min(31,(n-1)//2*2-1); w2=min(21,w1); ry=sg(yaw,w1,2) ; rx=sg(H[:,0],w2,2); rz=sg(H[:,2],w2,2)
        v=np.gradient(P,axis=0)*FPS; con=np.zeros((n,2),bool)
        for k in(0,1):
            t=toe[k]; sp=np.linalg.norm(v[:,t][:,[0,2]],axis=1); hh=P[:,t,1]-np.percentile(P[:,t,1],6); con[:,k]=median_filter(((sp<.5)&(hh<.04)).astype(np.uint8),5)>0
        c,s=np.cos(-ry),np.sin(-ry); Yi=np.zeros((n,3,3)); Yi[:,0,0]=c;Yi[:,0,2]=s;Yi[:,1,1]=1;Yi[:,2,0]=-s;Yi[:,2,2]=c
        loc=R.copy()
        for b in range(1,22): loc[:,b]=np.einsum('nji,njk->nik',R[:,pa[b]],R[:,b])
        loc[:,0]=Yi@R[:,0]; root=np.column_stack([rx,ry,rz]); ht=np.einsum('nij,nj->ni',Yi,H-np.column_stack([rx,0*rx,rz])); L=lambda q:np.einsum('nij,nj->ni',Yi,q)
        q=mq(loc.reshape(-1,3,3)).reshape(n,22,4); 
        for b in range(22):
            for i in range(1,n):
                if (q[i,b]*q[i-1,b]).sum()<0: q[i,b]*=-1
        base=np.column_stack([rx,0*rx,rz]); fp=[L(P[:,a]-base) for a in ank]; fv=[L(v[:,a]) for a in ank]; hv=L(v[:,0])
        dr=np.zeros((n,3)); d=np.diff(np.column_stack([rx,0*rx,rz]),axis=0); dr[:-1,[0,2]]=np.einsum('nij,nj->ni',Yi[:-1],d)[:,[0,2]]; dr[:-1,1]=np.diff(ry); dr[-1]=dr[-2]
        X=[]
        for h in(10,20,30):
            j=np.minimum(np.arange(n)+h,n-1); X.append(L(base[j]-base)[:,[0,2]]); da=ry[j]-ry; X.append(np.column_stack([np.sin(da),np.cos(da)]))
        F=np.column_stack([fp[0],fp[1],fv[0],fv[1],hv[:,[0,2]],X[0],X[2],X[4],X[1],X[3],X[5]])   # 3+3+3+3+2 | 2+2+2 | 2+2+2 = 26
        out.append(dict(n=name,q=q,t=ht,d=dr,F=F,c=con)); sp=np.hypot(dr[:,0],dr[:,2])*FPS; print(name,n,'speed %.2f..%.2f'%(np.percentile(sp,5),np.percentile(sp,95)),'contact',con.mean(0).round(2),'turn/s',np.degrees(np.abs(dr[:,1]).max()*FPS).round(),'hip h',ht[:,1].mean().round(3))
    return out
if __name__=='__main__':
    import pickle; M=Av('male-adult-10'); o=build(M); pickle.dump(o,open('loco.pkl','wb')); print(sum(len(x['q']) for x in o),'frames')
    # mirror: rest frames of left and right differ by a fixed turn; check it is the same for every pair
    RB,PB=rest(M); S=np.diag([-1,1,1.]); sw=[IX[(n.replace(' L ',' R ') if ' L ' in n else n.replace(' R ',' L '))] for n in BN]; E=[RB[sw[b]].T@S@RB[b]@S for b in range(22)]; print([np.round(mq(e),3).tolist() for e in E][:14])
