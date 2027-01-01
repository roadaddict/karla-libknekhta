# Static world -> tris.bin (float32 9 pos + 3 albedo), world.json. Three.js axes (x, up, -north).
import argparse, base64, json, os
import numpy as np
from playwright.sync_api import sync_playwright

ap = argparse.ArgumentParser()
ap.add_argument('--url', default='http://127.0.0.1:8080/index.html?district=airport&test=1')
ap.add_argument('--out', default='.')
args = ap.parse_args()
os.makedirs(args.out, exist_ok=True)

with sync_playwright() as p:
    b = p.chromium.launch(args=['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'])
    pg = b.new_page(viewport=dict(width=320, height=200))
    pg.on('pageerror', lambda e: print('ERR', str(e)[:400]))
    pg.add_init_script("window.__TEST=1;window.__Q='medium';window.__DPR=.2;window.__NOBUN=1;")
    pg.goto(args.url)
    pg.wait_for_function('window.READY', timeout=280000)
    n = pg.evaluate("""()=>{const g=window.game,out=[],cnt={};const live=g.live.splice(0);g.cars.update(g.cam.position.clone().set(240,0,-240),0,3000);live.forEach(l=>g.live.push(l));
      const skip=new Set([g.hero.root,g.VEH.jawa.h.root,g.niva.root,g.mob.group,g.air,g.trees.group]);
      const add=(m,name)=>{const G=m.geometry,P=G.attributes.position,I=G.index,mt=Array.isArray(m.material)?m.material[0]:m.material;if(!P||mt.transparent&&!mt.map&&name!=='x')return;if(mt.isShaderMaterial||mt.isLineBasicMaterial||mt.isMeshBasicMaterial||mt.isSpriteMaterial)return;
        const aT=G.attributes.aT,aL=G.attributes.aL,iT=G.attributes.iT,col=G.attributes.color,aP=G.attributes.aP,n=I?I.count:P.count,im=m.isInstancedMesh,K=im?m.count:1,V=m.position.clone(),M=m.matrixWorld.clone(),X=m.matrixWorld.clone();const base=mt.color?[mt.color.r,mt.color.g,mt.color.b]:[1,1,1],tex=mt.map&&!aT?.42:1;let t=0;
        const half=h=>{const s=h>>15?-1:1,e=h>>10&31,f=h&1023;return e?s*2**(e-15)*(1+f/1024):s*2**-14*f/1024};
        for(let k=0;k<K;k++){M.copy(m.matrixWorld);if(im){m.getMatrixAt(k,X);M.multiply(X)}
          for(let i=0;i<n;i+=3){const r=[],c=[0,0,0];let gl=0;for(let j=0;j<3;j++){const v=I?I.getX(i+j):i+j;V.fromBufferAttribute(P,v).applyMatrix4(M);r.push(V.x,V.y,V.z);if(aT){const a=aT.array;for(let q=0;q<3;q++)c[q]+=(a[v*4+q]/255)**2/3;if(aL&&Math.floor(half(aL.array[v*2])/32+.01)===2)gl=1}else if(aP){for(let q=0;q<3;q++)c[q]+=(aP.array[v*4+q]/255)**2*.55/3}else if(col){c[0]+=col.getX(v)/3;c[1]+=col.getY(v)/3;c[2]+=col.getZ(v)/3}else c[0]+=1/3,c[1]+=1/3,c[2]+=1/3}
            if(iT)for(let q=0;q<3;q++)c[q]=iT.array[k*3+q];if(m.instanceColor)for(let q=0;q<3;q++)c[q]*=m.instanceColor.array[k*3+q];
            for(let q=0;q<3;q++)r.push(gl?.03:Math.min(.85,c[q]*base[q]*tex));out.push(...r);t++}}
        cnt[name]=(cnt[name]||0)+t};
      const nm=new Map([[g.city.group,'city'],[g.cars.group,'cars'],[g.lads.group,'lads'],[g.life.group,'life']]);
      const walk=(o,n)=>{if(skip.has(o))return;if(o.isSprite||o.userData.dog)return;n=nm.get(o)||n;if(o.isMesh&&o.geometry){const mn=o.material.name||'';if(['ground','slab','lawn','lot'].includes(mn))return;if(o.geometry.isInstancedBufferGeometry)return;const F=g.city.group.children.includes(o)&&o.material.name==='city'&&!o.castShadow;if(!F&&!(o.parent===g.city.fitG&&!o.visible))add(o,n)}for(const c of o.children)walk(c,n)};
      for(const o of g.scene.children){if(o.isLight||o.type==='Object3D')continue;let bird=0;o.traverse(q=>{if(q.name&&/pigeon|crow/i.test(q.name))bird=1});if(bird||!o.visible)continue;walk(o,o.name||o.material?.name||o.type)}
      window.__T=new Uint8Array(new Float32Array(out).buffer);const tr=[];g.trees.S.forEach((v,i)=>v.all.forEach(t=>tr.push([t.x,t.h,-t.y,t.s,i])));window.__J={tr,sp:g.trees.S.map(v=>({k:v.k,min:v.box.min.toArray(),max:v.box.max.toArray()})),bld:g.W.bld.map(b=>({p:b.p,base:b.base,top:b.top,s:b.s}))};return [window.__T.length,cnt]}""")
    print(n)
    buf = bytearray()
    C = 6000000
    for o in range(0, n[0], C):
        buf += base64.b64decode(pg.evaluate("([o,c])=>{const a=window.__T.subarray(o,o+c);let s='';for(let i=0;i<a.length;i+=32768)s+=String.fromCharCode(...a.subarray(i,i+32768));return btoa(s)}", [o, C]))
    open(os.path.join(args.out, 'tris.bin'), 'wb').write(buf)
    json.dump(pg.evaluate('window.__J'), open(os.path.join(args.out, 'world.json'), 'w'))
    b.close()
t = np.frombuffer(buf, np.float32).reshape(-1, 12)
print(t.shape, t[:, :9].reshape(-1, 3).min(0), t[:, :9].reshape(-1, 3).max(0), t[:, 9:].mean(0), np.isnan(t).sum())
