import json,numpy as np
R='/home/claude/rb/raw/'
def qm(q):
    x,y,z,w=np.moveaxis(np.asarray(q,float),-1,0); return np.stack([np.stack([1-2*(y*y+z*z),2*(x*y-z*w),2*(x*z+y*w)],-1),np.stack([2*(x*y+z*w),1-2*(x*x+z*z),2*(y*z-x*w)],-1),np.stack([2*(x*z-y*w),2*(y*z+x*w),1-2*(x*x+y*y)],-1)],-2)
def mq(m):
    from scipy.spatial.transform import Rotation as r; return r.from_matrix(m).as_quat()
def trs(t,q,s):
    M=np.eye(4); M[:3,:3]=qm(q)*np.asarray(s); M[:3,3]=t; return M
class Av:
    def __init__(s,name,lod='web'):
        d=json.load(open(f'{R}{name}.{lod}.json')); s.d=d; s.nm=[n['n'] for n in d['nodes']]; s.par=[n['p'] for n in d['nodes']]; s.jn=d['joints']; s.ibm=np.array(d['ibm']).reshape(-1,4,4).transpose(0,2,1)
        s.t=np.array([n['t'] for n in d['nodes']]); s.q=np.array([n['r'] for n in d['nodes']]); s.s=np.array([n['s'] for n in d['nodes']]); s.ix={n:i for i,n in enumerate(s.nm)}
    def world(s,q=None,t=None):
        q=s.q if q is None else q; t=s.t if t is None else t; W=[]
        for i,p in enumerate(s.par): L=trs(t[i],q[i],s.s[i]); W.append(L if p<0 else W[p]@L)
        return np.array(W)
    def bind(s): # world matrices of joints at bind
        W=s.world(); return {n:W[s.ix[n]] for n in s.jn}
    def skin(s,W):
        S=np.array([W[s.ix[n]]@s.ibm[k] for k,n in enumerate(s.jn)]); out=[]
        for p in s.d['parts']:
            P=np.array(p['P']).reshape(-1,3); N=np.array(p['N']).reshape(-1,3); J=np.array(p['J'],int).reshape(-1,4); w=np.array(p['W'],float).reshape(-1,4); w/=w.sum(1,keepdims=True)
            M=np.einsum('vk,vkij->vij',w,S[J]); out.append((np.einsum('vij,vj->vi',M[:,:3,:3],P)+M[:,:3,3],np.einsum('vij,vj->vi',M[:,:3,:3],N),np.array(p['I']).reshape(-1,3),np.array(p['U']).reshape(-1,2),p['mat'].split('_')[-1]))
        return out
def clip(name,fps=30):
    from scipy.spatial.transform import Rotation as r,Slerp
    d=json.load(open(f'{R}clip.{name}.json')); ch=d['ch']; T=max(c['t'][-1] for c in ch.values()); n=int(T*fps)+1; tt=np.arange(n)/fps; rot={};pos={}
    for k,c in ch.items():
        nn,pa=k.split('|'); t=np.array(c['t'])
        if pa=='rotation':
            v=np.array(c['v']).reshape(-1,4); rot[nn]=np.repeat(v,n,0) if len(t)<2 else Slerp(t,r.from_quat(v))(tt.clip(t[0],t[-1])).as_quat()
        elif pa=='translation':
            v=np.array(c['v']).reshape(-1,3); pos[nn]=np.stack([np.interp(tt,t,v[:,i]) for i in range(3)],1)
    return d,rot,pos,n
