// Terrain and everything painted on it: cracked wet asphalt, footpaths, leaf-strewn grass, mud, courts, puddles.
import * as T from 'three';
import { U, NOISE, TERR, SUN } from './core.js';

export const GROUND_TEX = ['road_stone', 'asphalt_04', 'forest_leaves_02', 'brown_mud_leaves_01', 'gravel_concrete', 'leaves_forest_ground', 'square_brick_paving', 'road_gator'];
export const MASK = /* glsl */`uniform sampler2D uM1,uM2; vec2 muv(vec2 e){return (e+340.)/1160.;}`;

// Height of the raised pavements over the terrain, rasterised from the slab mesh at 0.4 m.
export function buildLift(terr, pave, lawn, lot) {
  const N = 2900, k = N / 1160, D = new Uint8Array(N * N);
  for (const { v, i: I } of [pave, lawn, lot]) for (let t = 0; t < I.length; t += 3) {
    const a = I[t] * 3, b = I[t + 1] * 3, c = I[t + 2] * 3, ax = (v[a] + 340) * k - .5, ay = (v[a + 1] + 340) * k - .5, bx = (v[b] + 340) * k - .5, by = (v[b + 1] + 340) * k - .5, cx = (v[c] + 340) * k - .5, cy = (v[c + 1] + 340) * k - .5, d = (by - cy) * (ax - cx) + (cx - bx) * (ay - cy); if (Math.abs(d) < 1e-9) continue;
    for (let y = Math.max(0, Math.ceil(Math.min(ay, by, cy) - .01)); y <= Math.min(N - 1, Math.max(ay, by, cy) + .01); y++) for (let x = Math.max(0, Math.ceil(Math.min(ax, bx, cx) - .01)); x <= Math.min(N - 1, Math.max(ax, bx, cx) + .01); x++) { const u = ((by - cy) * (x - cx) + (cx - bx) * (y - cy)) / d, w = ((cy - ay) * (x - cx) + (ax - cx) * (y - cy)) / d; if (u > -.01 && w > -.01 && u + w < 1.01) D[y * N + x] = Math.max(D[y * N + x], (u * v[a + 2] + w * v[b + 2] + (1 - u - w) * v[c + 2]) * 1000 + .5); }
  }
  const g = (x, y) => x < 0 || y < 0 || x >= N || y >= N ? 0 : D[y * N + x];
  terr.lift = (x, y) => { const X = (x + 340) * k - .5, Y = (y + 340) * k - .5, i = Math.floor(X), j = Math.floor(Y), fx = X - i, fy = Y - j; return ((g(i, j) * (1 - fx) + g(i + 1, j) * fx) * (1 - fy) + (g(i, j + 1) * (1 - fx) + g(i + 1, j + 1) * fx) * fy) / 1000; };
  terr.on = (x, y) => terr.at(x, y) + terr.lift(x, y);
  const t = new T.DataTexture(D, N, N, T.RedFormat); t.minFilter = t.magFilter = T.LinearFilter; t.unpackAlignment = 1; t.needsUpdate = true; terr.liftTex = t;
}

export function buildGround(terr, M, arr, q, wallLine, pave, lawn, lot, road, opts = {}) {
  const isAP = opts.district === 'airport';
  const W2 = { pave, lawn, lot }, S = 2.5, n = terr.n, chunks = new T.Group(), cs = 76;
  const mkMat = slab => { const mat = new T.MeshStandardMaterial({ color: 0xffffff, roughness: 1, metalness: 0 }); mat.name = ['ground', 'slab', 'lawn', 'lot'][slab]; if (slab) mat.defines = { ...mat.defines, [['', 'SLAB', 'LAWN', 'LOT'][slab]]: 1 };
  mat.onBeforeCompile = s => {
    Object.assign(s.uniforms, { uGD: { value: arr[0] }, uGN: { value: arr[1] }, uRA: { value: road[0] }, uRB: { value: road[1] }, uM1: { value: M[0] }, uM2: { value: M[1] }, uNoise: U.noise, uRefl: U.refl, uRVP: U.reflVP, uROn: U.reflOn, uTime: U.time, uPm: U.pm });
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vW;\n#ifdef LOT\nattribute float aD;varying float vD;\n#endif').replace('#include <begin_vertex>', '#include <begin_vertex>\nvW=position;\n#ifdef LOT\nvD=aD;\n#endif');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', /* glsl */`#include <common>
      precision highp sampler2DArray; uniform sampler2DArray uGD,uGN; ${NOISE} ${MASK} uniform sampler2D uRefl,uRA,uRB; uniform mat4 uRVP; uniform float uROn,uTime,uPm; varying vec3 vW;
      #ifdef LOT
      varying float vD;
      #endif
      float gPud,gWetR; vec3 gN;
      void lay(float l,vec2 p,out vec3 c,out vec3 n){ c=texture(uGD,vec3(p,l)).rgb; n=texture(uGN,vec3(p,l)).rgb; }
      vec3 nrmc(float l,vec3 c){return c/max(textureLod(uGD,vec3(.5,.5,l),9.).rgb,vec3(.01));}
      mat2 R2=mat2(.829,.559,-.559,.829);
      vec2 rfr(vec2 e){return vec2(dot(e,vec2(.960,.280)),dot(e,vec2(-.280,.960)));}      // x runs with Sovetskaya and Krasnykh Madyar, y with Libknekhta
      // Asphalt from scans: 1.25 m of stone and bitumen close up, 30 m of a real road for marks and dips, 20 m of grown cracks and cut-out repairs.
      // age 0 = relaid, 1 = never touched since it was laid. h comes back in millimetres, so water can find the low places.
      void tarmac(vec2 e,float rr,float age,float track,float fw,vec3 nB,vec3 nC,float keep,out vec3 c,out vec3 n,out float h,out float crk){
        vec2 q=rfr(e); vec3 A=texture(uRA,q/30.,1.3).rgb; float swap=smoothstep(.44,.56,nB.r+(nC.g-.5)*.25); if(swap>0.)A=mix(A,texture(uRA,q.yx/41.3+.37,1.0).rgb,swap);
        vec3 B=texture(uRB,q/20.48).rgb,s,t;
        #ifndef LITE
        float w2=smoothstep(.42,.58,nC.b); if(w2<1.)lay(0.,q*.8,s,n); if(w2>0.){ lay(0.,(R2*q)*.53+.31,c,t); t=vec3(t.rg*R2-(vec2(.5)*R2-vec2(.5)),t.b); if(w2<1.){ s=mix(s,c,w2); n=mix(n,t,w2); } else { s=c; n=t; } }
        #else
        lay(0.,q*.8,s,n);
        #endif
        float sdf=(B.r-.25)*.12, gone=(1.-age)*.034+smoothstep(.60,.38,nB.b+(nC.r-.5)*.4)*.026, aa=max(.0022,fw*.55), nearK=smoothstep(.16,.03,fw);
        float pd=(B.g-.5)*.16, pin=smoothstep(-aa,aa,pd)*keep; sdf+=gone+pin*.05;
        float tone=mix(.142,.182,1.-age)*mix(1.,mix(.50,1.28,smoothstep(.30,.60,B.b)),pin);
        float lum=pow(s.r*2.,mix(1.55,1.95,max(age,pin)))*1.06*pow(A.r*2.,.80); lum*=1.+.55*smoothstep(.60,.80,s.r)*nearK; n.rg=(n.rg-.5)*1.35+.5; vec3 tint=mix(vec3(.97,1.,1.035),vec3(1.10,1.,.86),clamp(.30+(A.b-.5)*1.6+(s.b-.5)*.5+nB.g*.30,0.,1.));
        c=tone*lum*tint*(.88+.24*nB.g); h=(A.g-.5)*46.+(nB.g-.5)*15.+(s.g-.5)*3.;
        // crazed places: a scan of asphalt that has let go of its bed
        float gt=smoothstep(.58,.66,nB.b+(nC.r-.5)*.22+(age-1.)*.35)*(1.-pin); if(gt>.01){ vec3 g,gn; lay(7.,q*.46,g,gn); c=mix(c,tone*.98*g.r*2.*tint*(.82+.30*s.r),gt); n=mix(n,gn,gt*.85); h+=gt*((g.g-.5)*9.-7.); sdf+=gt*.03; }
        c*=1.-.13*track; n.b=mix(n.b,n.b-.09,track); h-=track*3.5*age;
        crk=clamp(.5-sdf/(aa*2.),0.,1.)*nearK; float lip=smoothstep(.034,.0,sdf)*(1.-crk)*nearK; c*=1.+.13*lip;
        #ifndef LITE
        float lp2=smoothstep(.03,.004,sdf)*nearK; if(lp2>0.){ float s2=(texture(uRB,(q+vec2(.013,.006))/20.48).r-.25)*.12+gone+pin*.05+gt*.03; c*=1.+clamp((s2-sdf)*26.,-.22,.22)*lp2; }      // the far lip of a crack catches the sun
        #endif
        c=mix(c,vec3(.026,.023,.019),crk*.88); h-=crk*11.+lip*1.5; c*=1.-.50*keep*smoothstep(.016+aa,.004,abs(pd))*nearK;
      }`)
    .replace('#include <map_fragment>', /* glsl */`
      vec2 e=vec2(vW.x,-vW.z); vec3 m1=texture(uM1,muv(e)).rgb, m2=texture(uM2,muv(e)).rgb;
      vec3 nA=N3(e*.0061), nB=N3(e*.027+.3), nC=N3(e*.11+.7), nD=N3(e*.43);
      float jag=(nD.r-.5)*.34+(nC.g-.5)*.25;
      float road=(m1.r-.5)*8.+jag*.35, side=(m1.g-.5)*8.+jag*.5, grv=(m1.b-.5)*8.+jag*1.6, red=(m2.r-.5)*8.;
      float fw=length(fwidth(e))*.7+.02;
      float kR=smoothstep(-fw,fw,road), kS=smoothstep(-fw,fw,side)*(1.-kR), kG=smoothstep(-.4,.4,grv)*(1.-kR), kC=smoothstep(-fw,fw,red);
      vec3 c,nn,c2,n2; float seam=0.;
      #ifdef SLAB
      float rim2=max(side,0.); kR=0.; kS=1.; kG=0.; kC=0.; road=-3.;
      #endif
      #ifdef LAWN
      kR=0.; kS=0.; road=min(road,-.35);
      #endif
      #ifdef LOT
      kR=1.; kS=0.; kG=0.; kC=0.; road=max(road,.05); float lot=smoothstep(.10,.16,vD+(nD.r-.5)*.34+(nC.g-.5)*.30);
      #endif
      // -- lawn: scanned leaf litter thinning into grass, mud where people cut corners
      // (nothing of this under a road or a pavement: what cannot be seen is not worked out)
      float lum=0.,litter=0.,mud=0.; c=vec3(0.); nn=vec3(.5,.5,1.);
      if(max(kR,kS)<1.){ float tb=smoothstep(.35,.65,nC.b); lay(2.,e*.333,c,nn); if(tb>0.){ lay(2.,R2*e*.21+.3,c2,n2); c=mix(c,c2,tb*.6); nn=mix(nn,n2,tb*.6); }
      lum=dot(c,vec3(.4,.5,.1)); vec3 grass=mix(vec3(.074,.116,.021),vec3(.156,.186,.036),nC.r*.6+nB.r*.4)*(.42+lum*3.6); litter=smoothstep(.34,.92,m2.b+(nC.g-.5)*.55+(nB.g-.5)*.5); c=grass;
      if(litter>.003){ vec3 lc,ln; lay(5.,e*.62,lc,ln); lc=nrmc(5.,lc)*mix(vec3(.105,.066,.022),vec3(.235,.150,.030),smoothstep(.35,.7,nB.r+(nD.g-.5)*.5)); c=mix(grass,lc,litter*.88); nn=mix(nn,ln,litter*.8); }
      mud=clamp(smoothstep(.55,.75,nB.b+(nC.g-.5)*.5+m2.b*.12)*(.35+.65*m2.b)+smoothstep(-1.3,-.1,max(road,side))*.65,0.,1.); if(mud>.003){ lay(3.,e*.62,c2,n2); c=mix(c,c2*vec3(.70,.60,.50),mud*.82*(1.-litter*.55)); nn=mix(nn,n2,mud*.85); } }
      // -- pitch, courts (or PAG-14 concrete airport apron slabs in airport district)
      if(kG>0.){ ${isAP ? `vec2 aq=e/6.0, af=abs(fract(aq)-.5); float aj=smoothstep(.475,.498,max(af.x,af.y)); vec3 apc=vec3(.30,.305,.295)*(.88+.24*fract(sin(dot(floor(aq),vec2(12.989,78.233)))*43758.5)); lay(4.,e*.28,c2,n2); c2=mix(apc,nrmc(4.,c2)*apc*1.12,.55)*(1.-.58*aj); c=mix(c,c2,kG); nn=mix(nn,n2,kG);` : `lay(4.,e*.42,c2,n2); c=mix(c,c2*vec3(1.02,.98,.92),kG); nn=mix(nn,n2,kG);`} }
      if(kC>0.){ lay(1.,e*.5,c2,n2); c=mix(c,c2*vec3(.66,.16,.12)*1.5,kC); nn=mix(nn,mix(n2,vec3(.5,.5,n2.b),.4),kC); }
      // -- footpaths: pale patched asphalt
      float hR=40.,hS=40.,crk=0.,crS=0.;
      if(kS>0.){ tarmac(e+vec2(7.3,3.1),2.,.62+.38*step(.5,nA.b),0.,fw,nB,nC,smoothstep(.50,.56,nA.g),c2,n2,hS,crS); c2=c2*1.32+vec3(.012,.010,.006); hS+=9.; vec3 c3,n3;
        #ifdef SLAB
        ${isAP ? `{ float edge=smoothstep(.62,.0,side)+smoothstep(.9,.0,abs(side-.1))*.4; vec3 c4,n4; lay(3.,e*.55,c4,n4); c2=mix(c2,nrmc(3.,c4)*vec3(.092,.068,.044),clamp(edge*(.25+.95*nC.g),0.,1.)*.45); }` : `{ float tile=smoothstep(.0,.6,min(min(e.x-3.4,43.-e.x),min(e.y-61.,105.5-e.y))); // the forecourt of Europlaza is set in small brick pavers
          if(tile>.01){ vec2 q=mat2(.946,.324,-.324,.946)*e; lay(6.,q*.42,c3,n3); c3=nrmc(6.,c3)*mix(vec3(.170,.128,.108),vec3(.205,.180,.158),smoothstep(.45,.6,nB.r)); c2=mix(c2,c3,tile); n2=mix(n2,n3,tile); }
          float edge=smoothstep(.62,.0,side)+smoothstep(.9,.0,abs(side-.1))*.4; vec3 c4,n4; lay(3.,e*.55,c4,n4); c2=mix(c2,nrmc(3.,c4)*vec3(.092,.068,.044),clamp(edge*(.25+.95*nC.g),0.,1.)*.75); }`}
        #endif
        c=mix(c,c2,kS); nn=mix(nn,n2,kS); }
      #ifndef SLAB
      // -- the concrete skirt every house stands in: a metre of poured slabs, joints, moss in the cracks, broken outer edge
      { float wd=m2.g*6.+(nD.r-.5)*.10+(nC.g-.5)*.16; float kB=smoothstep(1.02+fw*.5,.96-fw*.5,wd)*(1.-kR)*(1.-kS);
        if(kB>.01){ lay(4.,e*.33,c2,n2); c2=mix(vec3(1.),nrmc(4.,c2),.55)*vec3(.235,.222,.200)*(.80+.40*nB.g); vec2 jq=abs(fract(mat2(.946,.324,-.324,.946)*e/2.4)-.5); float jt=smoothstep(.0,.012+fw*.3,min(.5-jq.x,.5-jq.y)); c2*=mix(.45,1.,jt); float ms=smoothstep(.52,.70,nC.b+(1.-jt)*.35+smoothstep(.75,1.,wd)*.25); c2=mix(c2,vec3(.052,.072,.020)*(.6+lum*2.),ms*.8); c2*=mix(.62,1.,smoothstep(.0,.35,wd)); c=mix(c,c2,kB); nn=mix(nn,n2,kB); mud*=1.-kB; litter*=1.-kB*.8; } }
      #endif
      // -- carriageway: cracked scan, repair patches, tyre-polished lanes, dirt along the kerb
      // Libknekhta and Sovetskaya were relaid: smooth, pale and dry in the panoramas. The side streets and yards keep their cracks.
      float relaid=${isAP ? 'kR*0.72' : 'max(1.-smoothstep(5.2,7.4,abs(e.x-(32.5-.3608*e.y-.0000152*e.y*e.y))*.94),1.-smoothstep(8.,10.5,abs(e.y-(106.9+.27*e.x))*.965))*kR'};
      #ifdef LOT
      relaid*=1.-lot;
      #endif
      if(kR>0.){ float rr=max((m1.r-.5)*8.,0.), track=(exp(-SQ((rr-1.65)*2.6))+exp(-SQ((rr-3.25)*2.6)))*(.45+.9*nB.r)*smoothstep(.2,.8,relaid+.55); vec3 c3,n3;
        float age=1.-.88*relaid;
        #ifdef LOT
        age=mix(age,1.,lot);
        #endif
        tarmac(e,rr,age,min(track,1.),fw,nB,nC,smoothstep(.45,.50,nA.g+.07*(1.-relaid)),c2,n2,hR,crk);
        hR+=smoothstep(0.,3.4,rr)*mix(13.,21.,relaid);
        #ifdef LOT
        // -- where the cars stand: laid decades earlier. Coarse stone showing through worn-out bitumen, crazed like old glaze, oil under the engines, sand and weeds along the back
        { vec3 c5,n5; lay(7.,rfr(e)*.37+.2,c3,n3); lay(4.,e*.74,c5,n5); float grit=N3(e*2.7).b,web=smoothstep(.34,.12,c3.g)*smoothstep(.30,.10,c3.r);
          vec3 old=mix(vec3(1.),nrmc(4.,c5),.75)*c3.r*2.*mix(vec3(.150,.145,.134),vec3(.212,.202,.182),smoothstep(.34,.66,nB.g+(nC.r-.5)*.3)); old*=.80+.42*grit;
          float oil=smoothstep(.60,.74,N3(e*.19+.55).r+(grit-.5)*.10)*smoothstep(.35,.9,vD); old*=1.-.55*oil; float sand=smoothstep(.50,.78,nC.g*.55+nB.b*.45+smoothstep(1.2,.1,road)*.28); old=mix(old,vec3(.190,.162,.120)*(.75+.5*grit),sand*.50);
          old=mix(old,vec3(.050,.074,.018),web*smoothstep(.56,.70,nB.r+smoothstep(1.6,.2,road)*.18)*.85);
          float seam=smoothstep(.055,.012,abs(lot-.5)*.5)*step(.02,lot)*step(lot,.98); c2=mix(c2,old,lot); c2*=1.-.55*seam; n2=mix(n2,vec3(mix(n3.rg,n5.rg,.4),min(1.,n3.b+.08)),lot); hR=mix(hR,(c3.g-.5)*10.+(nB.g-.5)*30.+12.,lot); crk*=1.-lot; }
        #endif
        // sand washed to the kerb and left between the wheels, crumbs of soil and leaf at the very edge
        float dust=clamp(smoothstep(1.7,.15,rr)*(.30+.9*nC.g)+(1.-min(track*1.6,1.))*.16*nB.b,0.,1.); if(dust>0.)c2=mix(c2,vec3(.182,.158,.120)*(.72+.56*N3(e*1.7).r),dust*.62);
        float dirt=smoothstep(.75,.0,road)*(.25+.75*nC.g); if(dirt>0.){ lay(3.,e*.5,c3,n3); c2=mix(c2,nrmc(3.,c3)*vec3(.080,.058,.038),dirt*.70); } c2=mix(c2,vec3(.045,.066,.016),crk*smoothstep(.60,.72,nB.r+smoothstep(2.,.2,rr)*.16)*(1.-relaid)*.8);
        c=mix(c,c2,kR); nn=mix(nn,n2,kR); }
      // -- water
      // The rain has stopped an hour ago: crowns and wheel tracks are dry, water stands where the surface really dips, along the kerb and in the cracks.
      float hard=max(kR,kS); float hH=mix(hS,hR,step(kS,kR)), level=(nA.g-.5)*26.+(nA.r-.5)*10.-mix(4.5,13.,relaid);
      #ifdef SLAB
      level-=4.;
      #endif
      #ifdef LOT
      level-=lot*5.;
      #endif
      float wmm=level-hH; gPud=smoothstep(-.2,1.6,wmm)*hard; float damp=max(smoothstep(-11.,-.5,wmm+(nD.g-.5)*4.),max(crk*kR,crS*kS)*.7);
      float low=nB.r*.50+nC.r*.30+nA.g*.30+(nD.b-.5)*.10-dot(c,vec3(.33))*.22, gp=smoothstep(.765,.79,low+mud*.06)*(1.-hard)*(1.-kC); gPud=max(gPud,gp*.9);
      gWetR=damp;
      c*=mix(mix(1.,.86,1.-hard),mix(1.,.50,damp),hard); c=mix(c,c*.62+vec3(.007,.0065,.005),gPud);
      gN=nn; diffuseColor.rgb*=c;`)
    .replace('#include <roughnessmap_fragment>', /* glsl */`float roughnessFactor=nn.b; roughnessFactor=mix(roughnessFactor,mix(clamp(nn.b,.62,.96),.40*(.55+.55*nn.b),damp),hard); roughnessFactor=mix(roughnessFactor,.62,(1.-hard)*.6); roughnessFactor=mix(roughnessFactor,.022,gPud);`)
    .replace('#include <normal_fragment_maps>', /* glsl */`
      { vec2 t=(gN.rg*2.-1.)*mix(1.15,.85,hard*damp); t=mix(t,(N3(e*.35+uTime*.013).rg+N3(e*.62-uTime*.017).gb-1.)*.010,gPud); vec3 wn=normalize(vec3(t.x,1.,-t.y)); vec3 gn=normalize(cross(dFdx(vW),dFdy(vW))); if(gn.y<0.)gn=-gn; wn=normalize(mix(wn+vec3(gn.x,0.,gn.z),vec3(wn.x,1.,wn.z),gPud)); normal=normalize((viewMatrix*vec4(wn,0.)).xyz); }`)
    .replace('#include <lights_fragment_maps>', /* glsl */`#include <lights_fragment_maps>
      #ifdef USE_ENVMAP
      { vec3 V=normalize(vW-cameraPosition); vec3 wn=inverseTransformDirection(normal,viewMatrix); vec3 R=reflect(V,normalize(mix(vec3(0.,1.,0.),wn,mix(.30,1.,gPud)))); R.y=max(R.y,.015);
        vec4 pr=uRVP*vec4(vW+R*(9.+length(vW-cameraPosition)*.8),1.); vec2 ru=pr.xy/pr.w*.5+.5; vec2 ed=smoothstep(vec2(0.),vec2(.05),ru)*smoothstep(vec2(1.),vec2(.95),ru);
        float k=uROn*ed.x*ed.y*step(0.,pr.w); float lod=mix(5.2,3.0,hard*damp)*(1.-gPud); vec3 rc=min(textureLod(uRefl,clamp(ru,.002,.998),lod).rgb,vec3(30.)); if(!(dot(rc,vec3(1.))<1e3))rc=radiance;
        radiance=mix(radiance,rc,k*max(gPud,hard*damp*.95)); radiance*=mix(1.,.30,(1.-uROn)*max(gPud,hard*damp)); }
      #endif`).replace('#include <dithering_fragment>', '#include <dithering_fragment>\nif(uPm>.5)gl_FragColor=vec4(gPud,gWetR,0.,1.);');
  }; mat.defines = { ...mat.defines, BAKEG: '' }; mat.customProgramCacheKey = () => ['ground', 'slab', 'lawn', 'lot'][slab] + (isAP ? '_ap' : ''); return mat; }, mat = mkMat(0);
  const idxCache = {};
  for (let cy = 0; cy < n - 1; cy += cs) for (let cx = 0; cx < n - 1; cx += cs) {
    const w = Math.min(cs, n - 1 - cx), h = Math.min(cs, n - 1 - cy), pos = new Float32Array((w + 1) * (h + 1) * 3), nor = new Float32Array(pos.length); let k = 0;
    for (let j = 0; j <= h; j++) for (let i = 0; i <= w; i++) { const x = terr.x0 + (cx + i) * S, y = terr.x0 + (cy + j) * S; pos[k] = x; pos[k + 1] = terr.at(x, y); pos[k + 2] = -y; const a = terr.at(x + S, y) - terr.at(x - S, y), b = terr.at(x, y + S) - terr.at(x, y - S), l = Math.hypot(a, 2 * S, b); nor[k] = -a / l; nor[k + 1] = 2 * S / l; nor[k + 2] = b / l; k += 3; }
    const key = w + '_' + h; if (!idxCache[key]) { const I = []; for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) { const a = j * (w + 1) + i, b = a + 1, c = a + w + 1, d = c + 1; I.push(a, b, c, b, d, c); } idxCache[key] = new T.BufferAttribute(new Uint16Array(I), 1); }
    const g = new T.BufferGeometry(); g.setAttribute('position', new T.BufferAttribute(pos, 3)); g.setAttribute('normal', new T.BufferAttribute(nor, 3)); g.setIndex(idxCache[key]); g.computeBoundingSphere();
    const m = new T.Mesh(g, mat); m.receiveShadow = true; m.castShadow = false; m.matrixAutoUpdate = false; chunks.add(m);
  }
  for (const [pave, kind] of [[W2.pave, 1], [W2.lawn, 2], [W2.lot, 3]]) {   // pavements: a slab standing above the road, sloping down at every crossing
    const v = pave.v, n = v.length / 3, tile = new Map(), slab = mkMat(kind); for (let t = 0; t < pave.i.length; t += 3) { const a = pave.i[t] * 3, k = ((v[a] + 340) / 255 | 0) * 16 + ((v[a + 1] + 340) / 255 | 0); let q = tile.get(k); if (!q) tile.set(k, q = { m: new Map(), p: [], i: [], d: [] }); for (let j = 0; j < 3; j++) { const s = pave.i[t + j]; let id = q.m.get(s); if (id === undefined) { q.m.set(s, id = q.p.length / 3); const x = v[s * 3], y = v[s * 3 + 1]; q.p.push(x, terr.at(x, y) + v[s * 3 + 2], -y); q.d.push((v[s * 3 + 2] - .012) / .030); } q.i.push(id); } }
    for (const q of tile.values()) { const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(q.p, 3)); if (kind === 3) g.setAttribute('aD', new T.Float32BufferAttribute(q.d, 1)); g.setIndex(q.p.length > 196605 ? new T.Uint32BufferAttribute(q.i, 1) : q.i); g.computeVertexNormals(); g.computeBoundingSphere(); const m = new T.Mesh(g, slab); m.receiveShadow = true; m.matrixAutoUpdate = false; chunks.add(m); }
  }
  if (wallLine) {                                        // turf running back from the top of the painted retaining wall
    const P = [], I = [], n = wallLine.length; wallLine.forEach(([x, y], i) => { const a = wallLine[Math.max(0, i - 1)], b = wallLine[Math.min(n - 1, i + 1)], l = Math.hypot(b[0] - a[0], b[1] - a[1]), nx = -(b[1] - a[1]) / l, ny = (b[0] - a[0]) / l, t = i / (n - 1), H = 1.28 - .55 * Math.max(0, (t - .72) / .28), h0 = terr.at(x, y); for (const [d, k] of [[.05, 0], [1.2, .35], [2.4, .75], [3.9, 1]]) { const X = x + nx * d, Y = y + ny * d, hh = (h0 + H - .03) * (1 - k) + (terr.at(X, Y) + .03) * k; P.push(X, Math.max(hh, terr.at(X, Y) + .015), -Y); } if (i) { const o = i * 4; for (let k = 0; k < 3; k++) I.push(o - 4 + k, o + k, o - 3 + k, o - 3 + k, o + k, o + 1 + k); } });
    const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(P, 3)); g.setIndex(I); g.computeVertexNormals(); if (g.attributes.normal.getY(5) < 0) { for (let i = 0; i < I.length; i += 3) [I[i], I[i + 1]] = [I[i + 1], I[i]]; g.setIndex(I); g.computeVertexNormals(); } const m = new T.Mesh(g, mat); m.receiveShadow = true; chunks.add(m);
  }
  return chunks;
}

export function buildMarkings(terr, marks, M, road) {          // worn thermoplastic: dashes and the white-and-yellow zebras
  const pos = [], uv = [], col = [];
  for (const [x, y, a, l, w, t] of marks) { const c = Math.cos(a), s = Math.sin(a), ns = Math.max(1, Math.ceil(l / 1.2)); for (let i = 0; i < ns; i++) { const u0 = -l / 2 + l * i / ns, u1 = -l / 2 + l * (i + 1) / ns, P = (u, v) => { const X = x + u * c - v * s, Y = y + u * s + v * c; pos.push(X, terr.at(X, Y) + .012, -Y); uv.push(X, Y); if (t) col.push(.86, .50, .05); else col.push(.60, .59, .55); }; P(u0, -w / 2); P(u1, -w / 2); P(u1, w / 2); P(u0, -w / 2); P(u1, w / 2); P(u0, w / 2); } }
  const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new T.Float32BufferAttribute(uv, 2)); g.setAttribute('color', new T.Float32BufferAttribute(col, 3)); g.setAttribute('normal', new T.Float32BufferAttribute(pos.map((_, i) => i % 3 === 1 ? 1 : 0), 3));
  const m = new T.MeshStandardMaterial({ vertexColors: true, roughness: .62, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4 });
  m.onBeforeCompile = s => { s.uniforms.uNoise = U.noise; s.uniforms.uRA = { value: road[0] }; s.uniforms.uRB = { value: road[1] }; s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vE;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvE=uv;'); s.vertexShader = 'attribute vec2 uv0;\n'.slice(0, 0) + s.vertexShader; s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\n${NOISE} uniform sampler2D uRA,uRB; varying vec2 vE;`).replace('#include <map_fragment>', `vec3 w=N3(vE*.9),w2=N3(vE*.13),w3=N3(vE*3.1);diffuseColor.rgb*=.55+.35*w.r;vec2 q=vec2(dot(vE,vec2(.960,.280)),dot(vE,vec2(-.280,.960)));float ra=texture(uRA,q/30.).r,ck=texture(uRB,q/20.48).r;diffuseColor.rgb*=.62+ra*.76;diffuseColor.a=smoothstep(.36,.47,w.g*.42+w2.r*.45+(w3.r-.5)*.40+(N3(vE*13.).g-.5)*.34+(ra-.5)*1.25)*smoothstep(.22,.32,ck+.09)*.86;`); };
  const me = new T.Mesh(g, m); me.receiveShadow = true; me.renderOrder = 1; return me;
}

// Grass tufts and fallen leaves wrap around the camera so there is always detail underfoot.
export function buildScatter(terr, M, q, leafTex) {
  const G = new T.Group(), mk = (geo, count, span, kind, mat) => {
    count = Math.round(count * .548); const g = new T.InstancedBufferGeometry(); g.index = geo.index; for (const k in geo.attributes) g.setAttribute(k, geo.attributes[k]); g.instanceCount = count;
    const r = new Float32Array(count * 4); for (let i = 0; i < r.length; i++) r[i] = Math.random(); g.setAttribute('aR', new T.InstancedBufferAttribute(r, 4));
    mat.onBeforeCompile = s => { Object.assign(s.uniforms, { uTerr: { value: terr.tex }, uLift: { value: terr.liftTex }, uM1: { value: M[0] }, uM2: { value: M[1] }, uCam: U.cam, uFwd: U.fwd, uTime: U.time, uNoise: U.noise });
      s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\nattribute vec4 aR;uniform vec2 uFwd;uniform vec3 uCam;uniform float uTime;varying float vK;varying vec3 vT;uniform sampler2D uLift;${TERR}${MASK}${NOISE}`)
        .replace('#include <begin_vertex>', /* glsl */`
          vec2 cE=vec2(uCam.x,-uCam.z); vec2 cC=cE+uFwd*${(span * .26).toFixed(2)},bp=aR.xy*${(span * .74).toFixed(2)}; vec2 e=cC+mod(bp-cC,${(span * .74).toFixed(2)})-${(span * .37).toFixed(2)}; vec2 eg=abs(e-cC)/${(span * .37).toFixed(2)};
          vec3 k1=textureLod(uM1,muv(e),0.).rgb,k2=textureLod(uM2,muv(e),0.).rgb; float rd=(k1.r-.5)*8.,sd=(k1.g-.5)*8.,gr=max((k1.b-.5)*8.,(k2.r-.5)*8.); float nz=textureLod(uNoise,e*.027+.3,0.).b,nz2=textureLod(uNoise,e*.11,0.).g; float far=max(length(e-cE)/${(span / 2).toFixed(1)},.72+.28*smoothstep(.86,1.,max(eg.x,eg.y)));
          float yaw=aR.z*6.283,cy=cos(yaw),sy=sin(yaw); vec3 transformed; vK=aR.w;
          ${kind === 'grass' ? `float ok=step(max(max(rd,sd),gr),-.12)*step(nz+(nz2-.5)*.5,.64)*step(k2.b*.95,aR.w+.12)*smoothstep(0.,.2,k2.g*6.);
            float sc=ok*(.55+aR.w*.9)*(1.-smoothstep(.75,1.,far)); vec3 lp=vec3(position.x*cy-position.z*sy,position.y,position.x*sy+position.z*cy); lp.xz+=position.y*position.y*7.*vec2(aR.z-.5,aR.w-.5)*.35+position.y*.10*sin(uTime*1.6+e.x*.6+e.y*.4); transformed=lp*sc*vec3(1.,.62+.7*aR.z,1.);`
          : `float edge=max(smoothstep(1.4,.05,abs(rd-.35)),smoothstep(.75,.05,abs(sd-.25))*.9); float dn=smoothstep(.25,.9,k2.b)*1.05+edge*.32; float ok=step(aR.w,dn*(.35+nz2*.9)); ok*=step(gr,0.)*.5+.5; float sc=ok*(.6+.8*aR.z)*(1.-smoothstep(.8,1.,far)); vec3 lp=vec3(position.x*cy-position.z*sy,position.y+abs(position.x)*(aR.w-.2)*.5,position.x*sy+position.z*cy); transformed=lp*sc; transformed.y+=.012;`}
          vT=vec3(e,aR.z); transformed+=vec3(e.x,terr(e)+textureLod(uLift,(e+340.)/1160.,0.).r*.255,-e.y); if(sc<.02)transformed=vec3(0.,-1000.,0.);`);
      if (kind === 'grass') { s.vertexShader = s.vertexShader.replace('#include <beginnormal_vertex>', 'vec3 objectNormal=normalize(vec3(0.,1.,0.)+normal*.35);'); }
      s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vK;varying vec3 vT;').replace('#include <normal_fragment_begin>', 'float faceDirection=1.;vec3 normal=normalize(vNormal);vec3 nonPerturbedNormal=normal;')
        .replace('#include <lights_physical_fragment>', '#include <lights_physical_fragment>\nmaterial.specularF90=.25;').replace('#include <lights_fragment_end>', `#include <lights_fragment_end>\n{float bl=pow(max(dot(-geometryViewDir,directLight.direction),0.),3.);reflectedLight.directDiffuse+=gSun*gShadow*diffuseColor.rgb*(${kind === 'grass' ? '.10+.55' : '.04+.22'}*bl);}`)
        .replace('#include <color_fragment>', kind === 'grass' ? `#include <color_fragment>\ndiffuseColor.rgb=mix(vec3(.052,.080,.013),mix(vec3(.158,.228,.036),vec3(.30,.25,.075),vK*vK),vUv.y)*(.8+.5*vT.z);` : `#include <color_fragment>\ndiffuseColor.rgb*=mix(vec3(1.15,.95,.42),vec3(.66,.42,.24),vK*vK)*(.7+.6*vT.z);`); };
    mat.customProgramCacheKey = () => 'scatter' + kind; const m = new T.Mesh(g, mat); m.frustumCulled = false; m.receiveShadow = true; G.add(m); return m; };
  const NB = q.blades ?? 14, bw = .0055 * Math.sqrt(14 / NB); const P = [], UV = [], N = [], I = []; for (let b = 0; b < NB; b++) { const a = b / NB * 6.283 + Math.random(), r = .02 + Math.random() * .13, h = .055 + Math.random() * .085, w = bw, ln = .03 + Math.random() * .05, cx = Math.cos(a) * r, cz = Math.sin(a) * r, dx = -Math.sin(a) * w, dz = Math.cos(a) * w, o = P.length / 3; P.push(cx - dx, 0, cz - dz, cx + dx, 0, cz + dz, cx - dx * .7 + Math.cos(a) * ln * .35, h * .6, cz - dz * .7 + Math.sin(a) * ln * .35, cx + dx * .7 + Math.cos(a) * ln * .35, h * .6, cz + dz * .7 + Math.sin(a) * ln * .35, cx + Math.cos(a) * ln, h, cz + Math.sin(a) * ln); UV.push(0, 0, 1, 0, 0, .6, 1, .6, .5, 1); for (let k = 0; k < 5; k++) N.push(Math.cos(a), .2, Math.sin(a)); I.push(o, o + 1, o + 2, o + 1, o + 3, o + 2, o + 2, o + 3, o + 4); }
  const gg = new T.BufferGeometry(); gg.setAttribute('position', new T.Float32BufferAttribute(P, 3)); gg.setAttribute('uv', new T.Float32BufferAttribute(UV, 2)); gg.setAttribute('normal', new T.Float32BufferAttribute(N, 3)); gg.setIndex(I);
  const gm = new T.MeshStandardMaterial({ side: T.DoubleSide, roughness: .55 }); gm.defines = { USE_UV: '', BAKEG: '' }; const grass = mk(gg, q.grass, q.grassSpan, 'grass', gm);
  const lg = new T.PlaneGeometry(.105, .09, 2, 1); lg.rotateX(-Math.PI / 2); const lm = new T.MeshStandardMaterial({ map: leafTex, alphaTest: .45, side: T.DoubleSide, roughness: .38 }); const leaves = mk(lg, q.leaves, 44, 'leaf', lm);
  return { group: G, grass, leaves };
}
