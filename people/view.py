import sys; sys.path.insert(0,'/home/claude/rb'); from lib import *
import cv2
def draw(parts,az=30,size=(420,560),c=(0,.8,0),sc=280,tex=None):
    a=np.radians(az); Rm=np.array([[np.cos(a),0,-np.sin(a)],[0,1,0],[np.sin(a),0,np.cos(a)]]); im=np.full((size[1],size[0],3),225,np.uint8); T=[]
    for P,N,I,U,m in parts:
        q=(P-np.array(c))@Rm.T; n=N@Rm.T; col={'body':(150,130,110),'head':(140,165,205)}.get(m,(60,60,70)); tx=tex.get(m) if tex else None
        for t in I:
            z=q[t,2].mean(); nn=np.cross(q[t[1]]-q[t[0]],q[t[2]]-q[t[0]]); l=np.linalg.norm(nn)
            if l<1e-12 or nn[2]<0: continue
            s=.35+.65*max(0,(nn/l)@np.array([.4,.5,.77])); cc=col
            if tx is not None: uv=U[t].mean(0)%1; cc=tx[int(uv[1]*(tx.shape[0]-1)),int(uv[0]*(tx.shape[1]-1)),:3]
            T.append((z,np.int32(np.stack([size[0]/2+q[t,0]*sc,size[1]/2-q[t,1]*sc],1)),tuple(int(v*s) for v in cc)))
    for z,p,col in sorted(T,key=lambda x:x[0]): cv2.fillConvexPoly(im,p,col,cv2.LINE_AA)
    return im
def texs(n,s=512): 
    import glob,os; return {os.path.basename(f).split('.')[1]:cv2.resize(cv2.imread(f)[:,:,:3],(s,s),interpolation=cv2.INTER_AREA) for f in glob.glob(f'{R}{n}.*.color.png')}
def pose(av,rot,pos,f):
    q=av.q.copy(); t=av.t.copy()
    for n,v in rot.items():
        if n in av.ix: q[av.ix[n]]=v[min(f,len(v)-1)]
    for n,v in pos.items():
        if n in av.ix and n in('Bip01',): t[av.ix[n]]=v[min(f,len(v)-1)]
    return av.world(q,t)
if __name__=='__main__':
    A=Av('male-adult-10'); X=texs('male-adult-10'); d,rot,pos,n=clip('m-crouch-idle'); print(n,list(pos)[:5],{k:v[0].round(3) for k,v in list(pos.items())[:3]}, A.t[A.ix['Bip01']],A.q[A.ix['Bip01']],A.s[:3])
    ims=[draw(A.skin(A.world()),25,tex=X)]+[draw(A.skin(pose(A,rot,pos,0)),az,tex=X) for az in(0,40,90)]
    B=Av('male-child-01'); ims.append(draw(B.skin(B.world()),25,tex=texs('male-child-01')))
    cv2.imwrite('/home/claude/rb/v.jpg',np.hstack(ims))
