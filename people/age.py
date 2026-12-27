# new faces and clothes made from the library's own pictures: every head shares one texture layout, so an old man's wrinkles fit a woman's face
import cv2,numpy as np,shutil,os
R='/home/claude/rb/raw/'; rd=lambda n:cv2.imread(R+n,cv2.IMREAD_UNCHANGED)[:,:,:3].astype(np.float32); S=2048
rs=lambda a:cv2.resize(a,(S,S),interpolation=cv2.INTER_AREA if a.shape[0]>S else cv2.INTER_CUBIC)
def clone(a,b):
    for e in('web.json','l1.json','l2.json','body.color.png','body.normal.png','head.color.png','head.normal.png','opacity.color.png'):
        if os.path.exists(R+f'{a}.{e}'): shutil.copy(R+f'{a}.{e}',R+f'{b}.{e}')
mask=np.zeros((S,S),np.float32); cv2.ellipse(mask,(int(.5*S),int(.36*S)),(int(.235*S),int(.27*S)),0,0,360,1,-1); mask=cv2.GaussianBlur(mask,(0,0),S*.028)[...,None]
old=rs(rd('male-adult-03.head.color.png')); oln=rs(rd('male-adult-03.head.normal.png'))
def aged(a,b,k=1.5,hair=.55,skin=(1,1,1)):
    clone(a,b); c=rs(rd(f'{a}.head.color.png')); hf=old-cv2.GaussianBlur(old,(0,0),S*.012); eyes=np.ones((S,S,1),np.float32)
    for x in(.42,.575): q=np.zeros((S,S),np.float32); cv2.ellipse(q,(int(x*S),int(.282*S)),(int(.05*S),int(.028*S)),0,0,360,1,-1); eyes-=cv2.GaussianBlur(q,(0,0),S*.006)[...,None]*.75
    g=c+hf.mean(2,keepdims=True)*k*mask*eyes
    # folds beside the nose and mouth, lines on the forehead, crow's feet
    ln=np.zeros((S,S),np.float32); P=lambda *q:np.int32([[x*S,y*S] for x,y in q])
    for s in(-1,1):
        for q,w in((((.5+s*.035,.335),(.5+s*.062,.375),(.5+s*.074,.42)),7),(((.5+s*.045,.43),(.5+s*.052,.455),(.5+s*.05,.475)),5),(((.5+s*.118,.275),(.5+s*.14,.265)),4),(((.5+s*.118,.284),(.5+s*.145,.286)),4),(((.5+s*.115,.293),(.5+s*.138,.305)),4),(((.5+s*.045,.312),(.5+s*.075,.322),(.5+s*.105,.312)),5)): cv2.polylines(ln,[P(*q)],False,1,w,cv2.LINE_AA)
    for y in(.175,.193,.211): cv2.polylines(ln,[P((.42,y+.004),(.46,y),(.5,y+.003),(.54,y),(.58,y+.004))],False,.7,4,cv2.LINE_AA)
    ln=cv2.GaussianBlur(ln,(0,0),4); g=g*(1-.5*ln[...,None])+12*np.roll(ln,9,0)[...,None]
    hsv=cv2.cvtColor(g.clip(0,255).astype(np.uint8),cv2.COLOR_BGR2HSV).astype(np.float32); hr=1-mask[...,0]; grey=hr*hair*(hsv[...,1]<190); gm=g.mean(2,keepdims=True)
    lips=np.zeros((S,S),np.float32); cv2.ellipse(lips,(int(.5*S),int(.405*S)),(int(.045*S),int(.022*S)),0,0,360,1,-1); lips=cv2.GaussianBlur(lips,(0,0),S*.006)[...,None]; skinm=np.array([118,140,186],np.float32); g=g*(1-lips*.5)+skinm*lips*.5*(gm/150)
    cheeks=np.zeros((S,S),np.float32)
    for x in(.40,.60): cv2.ellipse(cheeks,(int(x*S),int(.35*S)),(int(.045*S),int(.035*S)),0,0,360,1,-1)
    cheeks=cv2.GaussianBlur(cheeks,(0,0),S*.022)[...,None]; g=g*(1-cheeks*np.array([.10,.10,.0],np.float32)); g*=np.array(skin,np.float32)
    cv2.imwrite(R+f'{b}.head.color.png',g.clip(0,255).astype(np.uint8)); n=rs(rd(f'{a}.head.normal.png')); cv2.imwrite(R+f'{b}.head.normal.png',(n*(1-mask*.75)+oln*mask*.75).clip(0,255).astype(np.uint8))
aged('business-female-02','granny',1.5); aged('female-adult-11','grannyb',1.45); aged('female-adult-06','shawl',1.5,skin=(1.12,1.06,1.02))
# the coat: dark wool instead of olive cotton
c=rs(rd('female-adult-06.body.color.png')); hsv=cv2.cvtColor(c.clip(0,255).astype(np.uint8),cv2.COLOR_BGR2HSV); ol=((hsv[...,0]>18)&(hsv[...,0]<36)&(hsv[...,1]>60)); ol=cv2.GaussianBlur(cv2.morphologyEx(ol.astype(np.uint8),cv2.MORPH_CLOSE,np.ones((9,9))).astype(np.float32),(0,0),2)[...,None]
r=np.random.default_rng(4); fl=cv2.GaussianBlur(r.normal(0,1,(S,S)).astype(np.float32),(0,0),1.6); fl=fl/fl.std(); g=c.mean(2,keepdims=True)/92; coat=np.array([58,46,74],np.float32)*g**1.35*(1+.10*fl[...,None])
c=c*(1-ol)+coat*ol; cv2.imwrite(R+'shawl.body.color.png',c.clip(0,255).astype(np.uint8))
h=cv2.imread(R+'shawl.head.color.png').astype(np.float32); hs=cv2.cvtColor(h.astype(np.uint8),cv2.COLOR_BGR2HSV); wh=((hs[...,1]<34)&(hs[...,2]>120)).astype(np.float32); wh=cv2.GaussianBlur(wh,(0,0),1.5)[...,None]
Y,X=np.mgrid[0:S,0:S].astype(np.float32); lace=(np.sin(X*.16)*np.sin(Y*.16)); lace=np.where(np.abs(lace)>.72,.80,1.)*(1+.05*fl); h=h*(1-wh)+h*np.array([.80,.84,.88],np.float32)*lace[...,None]*wh; cv2.imwrite(R+'shawl.head.color.png',h.clip(0,255).astype(np.uint8))
# the workman: brown jacket, black boots, bare hands
clone('gardener-male-01','worker'); c=rs(rd('gardener-male-01.body.color.png')); hs=cv2.cvtColor(c.astype(np.uint8),cv2.COLOR_BGR2HSV); y=((hs[...,0]>18)&(hs[...,0]<32)&(hs[...,1]>120)&(hs[...,2]>90)).astype(np.float32); y=cv2.GaussianBlur(cv2.dilate(y,np.ones((5,5))),(0,0),2)[...,None]; gr=np.zeros((S,S),np.float32); gr[int(.795*S):,:int(.235*S)]=1; gr[int(.795*S):,int(.765*S):]=1; gr=gr[...,None]; m=c.mean(2,keepdims=True)
c=c*(1-y)+np.array([26,27,30],np.float32)*(m/120)*y; c=c*(1-gr)+np.array([44,42,44],np.float32)*(m/150)*gr; cv2.imwrite(R+'worker.body.color.png',c.clip(0,255).astype(np.uint8))
o=np.hstack([cv2.resize(cv2.imread(R+f),(512,512)) for f in('granny.head.color.png','grannyb.head.color.png','shawl.head.color.png','shawl.body.color.png','worker.body.color.png')]); cv2.imwrite('t.jpg',o)
