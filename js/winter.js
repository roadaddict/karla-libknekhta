// Winter evening, 27 December, five past six: deep snow, sodium lamps, tracks that stay where you made them.
import * as T from 'three';
import { LITE, U, LP, TERR, NOISE, BK, textureArrays, SKYLINE } from './core.js';

const PER = 204.8, TS = 25.6, TN = 8, TRES = 2048;                       // the track map: ten centimetres a texel, wrapped, filled tile by tile
export const WU = { uFall: { value: 0 }, uSW: { value: null }, uGA: { value: null }, uGN: { value: null }, uTK: { value: null }, uTW: { value: new T.Vector3(0, 0, 90) }, uLN: { value: null }, uRA: { value: null }, uRL: { value: Array.from({ length: 14 }, () => new T.Vector4()) }, uRC: { value: Array.from({ length: 14 }, () => new T.Vector3()) } };
const HD = 'precision highp sampler2D;\n';
export const DEPTH = /* glsl */`uniform sampler2D uSW,uTK; uniform vec3 uTW;
vec2 suv(vec2 e){return (e+340.)/1160.;} // smooth over the half-metre texels, else every drift has facets
float sdep(vec2 e){ vec2 p=suv(e)*2320.-.5,i=floor(p),f=p-i,f2=f*f,f3=f2*f,w0=(1.-3.*f+3.*f2-f3)/6.,w1=(4.-6.*f2+3.*f3)/6.,w3=f3/6.,w2=1.-w0-w1-w3,g0=w0+w1,g1=w2+w3; vec2 a=(i+.5-1.+w1/g0)/2320.,b=(i+.5+1.+w3/g1)/2320.;
  float r=g0.y*(g0.x*textureLod(uSW,a,0.).r+g1.x*textureLod(uSW,vec2(b.x,a.y),0.).r)+g1.y*(g0.x*textureLod(uSW,vec2(a.x,b.y),0.).r+g1.x*textureLod(uSW,b,0.).r); return r*r*2.2; }
float sdl(vec2 e){ float r=textureLod(uSW,suv(e),0.).r; return r*r*2.2; }
vec3 trk(vec2 e){ vec2 d=abs(e-uTW.xy); return textureLod(uTK,e/${PER.toFixed(1)},0.).rgb*step(max(d.x,d.y),uTW.z); }
// frozen lumps in whatever the plough threw up
float clod(vec2 e,float dp){ float a=textureLod(uNoise,e*.21,0.).r-.5,b=textureLod(uNoise,e.yx*.47+.3,0.).g-.5; return smoothstep(.30,.62,dp)*(a*.30+b*.17); }
float press(float dep,vec3 k){ return -min(dep*.80,.24)*k.r+min(.055,.012+dep*.14)*k.g; }`;

export async function loadWinter(terr, tx, gl, renderer, base, size, dir = 'data/') {
  const arr = textureArrays(gl, renderer, base, ['sn_tar', 'sn_slush', 'sn_clod', 'sn_trod', 'sn_fresh'], size); const data = t => { t.colorSpace = T.NoColorSpace; t.flipY = false; t.needsUpdate = true; return t; }, [S, GL, a, bin, LN] = await Promise.all([tx(`${dir}snow.webp`, 0, 0, 1), tx(`${dir}glow.webp`, 0, 0, 1), tx('snow_a.jpg', 0, 1, 4, 1), fetch(`${dir}winter.bin`).then(r => r.arrayBuffer()), tx(`${dir}lane.webp`, 0, 0, 1)]);
  WU.uLN.value = LN; [WU.uGA.value, WU.uGN.value] = await arr; for (const t of [S, GL, LN]) { data(t); t.minFilter = T.LinearFilter; t.generateMipmaps = false; } data(a); WU.uSW.value = S; LP.uSN1.value = a; LP.uLB.value = GL;
  const hl = new Uint32Array(bin, 0, 1)[0], H = JSON.parse(new TextDecoder().decode(new Uint8Array(bin, 4, hl))), n = H.L.length, cs = H.n, gi = new Uint16Array(bin, 4 + hl, cs * cs * 4), sh = new Uint8Array(bin, 4 + hl + gi.length * 2, n * H.S * 2);
  const C = [[1, .62, .29], [1, .70, .40], [1, .74, .40], [.80, .92, 1]], L = new Float32Array(n * 8);
  const near = (t, w) => { t.minFilter = t.magFilter = T.NearestFilter; t.generateMipmaps = false; t.unpackAlignment = 1; t.needsUpdate = true; return t; };
  H.L.forEach(([x, y, z, r, c, I], i) => { const s = r > 20; L.set([x, terr.at(x, y) + z, -y, r], i * 4); L.set([...C[c], H.PW[s ? 0 : 1] * I], (n + i) * 4); });
  { const w = 512, q = new Float32Array(w * (cs + 2) * 4); for (let j = 0; j < cs; j++) for (let i = 0; i < cs * 4; i++) q[j * w * 4 + i] = gi[j * cs * 4 + i]; q.set(L.subarray(0, n * 4), cs * w * 4); q.set(L.subarray(n * 4), (cs + 1) * w * 4); LP.uLG.value = near(new T.DataTexture(q, w, cs + 2, T.RGBAFormat, T.FloatType)); }      // which lamps, and the lamps themselves, in one table: Macs and phones allow sixteen pictures a shader
  LP.uLS.value = near(new T.DataTexture(sh, H.S, n, T.RGFormat));
  // the same snow for the wheels, one metre fine
  const N = 1160, c = new OffscreenCanvas(N, N), x = c.getContext('2d', { willReadFrequently: true }); x.drawImage(S.image, 0, 0, N, N); const d = x.getImageData(0, 0, N, N).data, D = new Float32Array(N * N), P = new Uint8Array(N * N); for (let i = 0; i < D.length; i++) { D[i] = (d[i * 4] / 255) ** 2 * 2.2; P[i] = d[i * 4 + 2]; }
  const depth = (X, Y) => { const u = Math.max(0, Math.min(N - 1.01, X + 339.5)), v = Math.max(0, Math.min(N - 1.01, Y + 339.5)), i = u | 0, j = v | 0, f = u - i, g = v - j, k = j * N + i; return (D[k] * (1 - f) + D[k + 1] * f) * (1 - g) + (D[k + N] * (1 - f) + D[k + N + 1] * f) * g; };
  return { H, depth, bare: (X, Y) => P[Math.max(0, Math.min(N - 1, Y + 340 | 0)) * N + Math.max(0, Math.min(N - 1, X + 340 | 0))] / 255, L: H.L };
}

// ---- what snow looks like, for the blanket near the rider and for the bare terrain far away.
// Main streets are what the photographs show: wet dark asphalt worn free in wheel tracks, brown slush between them, packed snow only along the kerb.
const LOOK = /* glsl */`
  gX=dFdx(e); gY=dFdy(e); far=length(vW-cameraPosition); float nk=1.-smoothstep(18.,60.,far); vec3 nB=N3(e*.027+.3), nC=N3(e*.11+.7), nD=N3(e*.43);
  #ifdef LITE
  vec3 nE=nD.brg; gK=nB.b*9.;
  #else
  vec3 nE=N3(e*1.9+.2); gK=N3(e*.13+.15).b*9.;
  #endif
  vec3 S=texture(uSW,suv(e)).rgb; float dep=S.r*S.r*2.2, tr=S.g, wo=S.b; vec3 tk=trk(e);
  float sl=smoothstep(.34,.62,dep);
  vec3 tc=vec3(.6),tn=vec3(0.,0.,.5), fc=vec3(.84,.86,.89),fn=vec3(0.,0.,.5), cc=vec3(.42),cn=vec3(0.,0.,.5), hc=vec3(.2),hn=vec3(0.,0.,.5);
  vec3 LM=texture(uLN,suv(e)).rgb; float mn=smoothstep(.36,.58,LM.g+(nD.g-.5)*.16), jn=smoothstep(.93,.74,LM.g)*smoothstep(1.2,2.6,LM.b*10.2);
  if((tr>.12&&mn<.99)||tk.r>.02) SC(e,.47,3.,tc,tn);
  if(tr<.88) SC(e,.41,4.,fc,fn);
  if(sl>.01||(mn>.01&&LM.b*10.2<2.2)||(wo>.05&&mn<.99)) SC(e+7.3,.44,2.,cc,cn);
  vec3 cs=mix(vec3(.42,.408,.392),cc,.42);
  float ice=smoothstep(.75,.95,wo)*(1.-smoothstep(.05,.3,tr)); wo*=1.-ice; float tv=clamp(tc.g*.8,0.,1.);
  float jag=(nD.r-.5)*.16+(tn.z-.5)*.22*nk; tr=smoothstep(.25,.75,tr+jag);
  vec3 fresh=fc*(.95+.12*(nB.r-.5)), pack=tc*mix(vec3(1.12,1.14,1.17),vec3(.90,.88,.86),smoothstep(.35,.7,nB.g));
  float w=clamp(wo+jag*.55*step(.02,wo),0.,1.); vec3 dirt=mix(tc*mix(vec3(.74,.70,.65),vec3(.56,.51,.455),smoothstep(.3,.7,nC.b)),cs*vec3(.80,.74,.66),smoothstep(.35,.75,w+(cn.z-.5)*.5));
  vec3 road=mix(pack,dirt,smoothstep(.10,.34,w)*.85); float wet=0., bare=0., rough0=mix(.66,.50,smoothstep(.2,.5,w)); vec2 an=vec2(0.);
  if(mn>.01){
    float la=(LM.r*255.-128.)/10., la1=(texture(uLN,suv(e+vec2(1.4,0.))).r*255.-128.)/10., la2=(texture(uLN,suv(e+vec2(0.,1.4))).r*255.-128.)/10.; vec2 gd=vec2(la1-la,la2-la); gd=abs(gd.x)+abs(gd.y)>4.?vec2(0.,1.):normalize(gd+1e-4);
    gd=normalize(mix(gd,vec2(.29,-.957)*sign(dot(gd,vec2(.29,-.957))+1e-4),step(.5,jn))); float al=dot(e,vec2(-gd.y,gd.x)), kb=LM.b*10.2, hw=abs(la)+kb; vec3 nA2=N3(vec2(al*.031,la*.09)); vec3 s1=N3(vec2(la*.62,al*mix(.022,.08,step(.5,jn)))), s2=${LITE ? 's1.gbr' : 'N3(vec2(la*1.6+.4,al*mix(.20,.6,step(.5,jn))))'}; float a=abs(la+(s1.b-.5)*.9);
    SC(e,.5,1.,hc,hn);
    float lc=hw>6.4?(a<3.5?1.75:5.15):2.5, x=abs(a-lc), rt=exp(-SQ((x-.80)/.42)), mid=smoothstep(1.15,1.75,x), cen=smoothstep(.45,.10,x);
    // tyres wear the ice off in the tracks; the crust gives way first where it is thin, so its own relief draws the ragged edge
    float b=.47+mix((.44*rt-.24*mid-.09*cen)*(.30+1.5*smoothstep(.25,.75,nA2.b)),.20,jn)+(s1.r-.5)*.30+(s2.g-.5)*.16+(nB.g-.5)*.60+(nC.r-.5)*.46+(nD.b-.5)*.26+(nE.r-.5)*.12-(hn.z-.42)*.62*nk-.95*smoothstep(1.75,.35,kb+(nC.g-.5)*1.3)+tk.b*.45; bare=smoothstep(.38,.62,b)*mn; float film=smoothstep(.02,.34,b);
    vec3 R=texture(uRA,vec2(al,la)/30.).rgb, K=vec3(.4,nA2.r,nA2.g); vec3 ac=vec3(.1),at=vec3(0.,0.,.5); if(bare>.01){ vec2 x0=gX,y0=gY,ad=vec2(-gd.y,gd.x); gX=vec2(dot(x0,ad),dot(x0,gd)); gY=vec2(dot(y0,ad),dot(y0,gd)); SC(vec2(al,la),.8,0.,ac,at); gX=x0; gY=y0; } at.xy=vec2(-gd.y,gd.x)*at.x+gd*at.y;
    wet=clamp(.40+rt*.42+(s1.g-.5)*.40+(nC.b-.5)*.9+(nB.b-.5)*.6+smoothstep(.52,.36,R.g)*.35,0.,1.)*bare;
    vec3 tar=ac*1.12*pow(R.r*2.,1.2)*mix(1.,mix(.7,1.2,smoothstep(.3,.6,K.b)),smoothstep(.49,.51,K.g)); tar=mix(tar,hc*vec3(.95,.97,1.),(1.-wet)*smoothstep(.40,.66,nC.g*.6+hn.z*.4)*.60); tar*=mix(1.,.46,wet);
    float dash=hw>6.4?max(step(abs(abs(la)-.18),.06),step(abs(abs(la)-3.5),.06)*step(fract(al/9.),.34)):step(abs(la),.06)*step(fract(al/9.),.34); tar=mix(tar,vec3(.52,.52,.50)*(1.-.45*wet)*(.55+4.5*ac.g),dash*(1.-jn)*nk*smoothstep(.42,.62,nE.b*.7+at.z*.3+.06)*.8);
    vec3 sls=hc*mix(vec3(.92,.89,.85),vec3(1.30,1.26,1.20),smoothstep(.35,.75,nC.r)); float kr=smoothstep(1.7,.5,kb+(nC.g-.5)*1.1)*(1.-bare); vec3 crust=mix(cs*vec3(.78,.73,.66),sls,film);
    crust=mix(crust,cs*(.8+.4*nE.g)*vec3(.63,.59,.53),kr); crust*=mix(1.,.72,smoothstep(.24,.50,b)*(1.-bare)); vec3 mr=mix(crust,tar,bare); road=mix(road,mr,mn); rough0=mix(rough0,mix(.58-.12*film,mix(.70,.24+.26*at.z,wet),bare),mn); an=mix(mix(hn.xy*1.2,cn.xy*.6,kr),at.xy*(1.-.6*wet),bare);
  }
  vec3 c=mix(fresh,road,tr); float edge=smoothstep(.12,.45,tr)*smoothstep(.95,.6,tr); c=mix(c,c*vec3(.90,.885,.865),edge*.4*smoothstep(.45,.6,nB.b));
  // soot settles on the banks beside the road, the lumps in them keep their clean broken faces
  float hot=0.; if(sl>0.)hot=smoothstep(.02,.30,LM.g*2.+(nC.r-.5)*.1${LITE ? '' : '*0.+texture(uLN,suv(e+(nC.rg-.5)*3.)).g-LM.g'}); if(sl>0.)c=mix(c,mix(cs*vec3(1.55,1.58,1.62),cs*vec3(1.02,.97,.90),hot),sl*mix(.45,.90,hot)*smoothstep(.30,.56,nC.g*.55+nD.b*.25+cn.z*.2));
  c=mix(c,c*vec3(.76,.79,.84)*(.72+.45*tv),tk.r*(1.-tr*.55)*.85); c*=1.+.07*tk.g; c=mix(c,c*vec3(.72,.71,.70),tk.b*tr*(1.-bare)*.75);
  float rough=mix(.88,rough0,tr); rough=mix(rough,.52,tk.r*.7*(1.-bare)); rough=mix(rough,.36,tk.b*tr*(1.-bare)*.6);
  if(ice>0.){ float sc=smoothstep(.60,.64,N3(e*vec2(.9,.13)).r)*.5+smoothstep(.62,.66,N3(e.yx*vec2(.8,.11)+.4).g)*.5; vec3 icec=mix(vec3(.30,.36,.40),vec3(.52,.57,.61),clamp(sc*.8+smoothstep(.5,.8,nC.r)*.6,0.,1.)); c=mix(c,icec,ice); rough=mix(rough,.13+.25*sc,ice); }
  float slick=tr*(1.-mn)*smoothstep(.56,.70,nC.g+(nD.g-.5)*.3+(wo>.12?.07:0.))*step(.02,wo+.03); rough=mix(rough,.24,slick*.8); c=mix(c,c*vec3(.72,.75,.79),slick*.65);
  // relief: drifts from the map, crust and trampling from scans, prints from the track map
  ${LITE ? 'float q=.8,sd0=dep; vec2 g=vec2(sdl(e+vec2(q,0.))-sd0,sdl(e+vec2(0.,q))-sd0)/q; g*=.9;' : 'float q=.62; vec2 g=vec2(sdl(e+vec2(q,0.))-sdl(e-vec2(q,0.)),sdl(e+vec2(0.,q))-sdl(e-vec2(0.,q)))/(2.*q); g*=.9;'}
  #ifndef LITE
  if(sl>.01){ float t=.16; g+=vec2(clod(e+vec2(t,0.),dep)-clod(e-vec2(t,0.),dep),clod(e+vec2(0.,t),dep)-clod(e-vec2(0.,t),dep))/(2.*t)*mix(.5,1.,nk); }
  #endif
  #ifdef LITE
  if(nk>.35&&max(tk.r,max(tk.g,tk.b))+trk(e+.09).r>.004){ float t=.08; vec3 a=trk(e+vec2(t,0.)),u=trk(e+vec2(0.,t)); float p0=press(dep,tk)-.016*tk.b*(1.-bare); g+=smoothstep(.35,.7,nk)*vec2(press(dep,a)-.016*a.b*(1.-bare)-p0,press(dep,u)-.016*u.b*(1.-bare)-p0)/t; }
  #else
  if(nk>.35){ float t=.055; vec3 a=trk(e+vec2(t,0.)),b=trk(e-vec2(t,0.)),u=trk(e+vec2(0.,t)),v=trk(e-vec2(0.,t)); g+=smoothstep(.35,.7,nk)*vec2(press(dep,a)-press(dep,b)-.016*(a.b-b.b)*(1.-bare),press(dep,u)-press(dep,v)-.016*(u.b-v.b)*(1.-bare))/(2.*t)*1.0; }
  #endif
  vec2 rn=mix(mix(tn.xy,cn.xy,smoothstep(.35,.75,w)),an,mn), mn2=mix(fn.xy,rn,tr); mn2=mix(mn2,tn.xy*.9,tk.r*.7)*(1.-.92*ice)*(1.-.7*slick); mn2=mix(mn2,cn.xy*.95,sl*(.45+.55*hot));
  // what the mip levels average away comes back as roughness, so nothing far off glints like plastic
  rough=clamp(rough+(1.-nk)*.10*(1.-wet),0.,1.); wGv=mix(.5,hn.z,mn);
  vec3 wn=normalize(vec3(-g.x-uSlope.x+mn2.x*1.05,1.,g.y+uSlope.y-mn2.y*1.05));`;
const PARS = `${NOISE} ${DEPTH} uniform vec4 uOA[12],uOB[12]; float under(vec3 p){ float s=1.; for(int i=0;i<OCN;i++){ vec3 c=p-uOA[i].xyz; if(dot(c,c)>12.)continue; float k=uOB[i].w,q=uOA[i].w; vec2 o=vec2(k*c.x-q*c.z,q*c.x+k*c.z)/(uOB[i].xz+vec2(.16)); float h=max(uOA[i].y-uOB[i].y-p.y,0.); s*=mix(1.,smoothstep(.35,1.18,length(o)),.78*exp(-h*2.2)); } return s; } uniform sampler2D uLN,uRA; uniform highp sampler2DArray uGA,uGN; vec2 gX,gY; float gK,far,wGv;
// a scan laid twice, shifted and mirrored, swapped where a slow noise says so and along the scan's own relief: no square repeats
${LITE ? 'void SC(vec2 p,float s,float l,out vec3 c,out vec3 n){ c=texture(uGA,vec3(p*s,l)).rgb; n=texture(uGN,vec3(p*s,l)).rgb; n.xy=n.xy*2.-1.; }\nvoid SC0' : 'void SC'}(vec2 p,float s,float l,out vec3 c,out vec3 n){ vec2 u=p*s,dx=gX*s,dy=gY*s; float i=floor(gK),f=gK-i; vec2 oa=sin(vec2(3.1,7.3)*i),ob=sin(vec2(3.1,7.3)*(i+1.)); c=vec3(0.); n=vec3(0.); vec3 c2=c,n2=n; bool A=f<.72,B=f>.28;
  if(A){ c=textureGrad(uGA,vec3(u+oa,l),dx,dy).rgb; n=textureGrad(uGN,vec3(u+oa,l),dx,dy).rgb; } if(B){ c2=textureGrad(uGA,vec3(u+ob,l),dx,dy).rgb; n2=textureGrad(uGN,vec3(u+ob,l),dx,dy).rgb; }
  float w=A&&B?smoothstep(.36,.64,f+(n2.z-n.z)*.16*(1.-abs(f*2.-1.))):B?1.:0.; c=mix(c,c2,w); n=mix(n,n2,w); n.xy=n.xy*2.-1.; }
 uniform vec4 uRL[14]; uniform vec3 uRC[14]; varying vec3 vW; vec2 uSlope; float wWet; float wGr=1.; float wRough; vec3 wN; float wSpk,wRk=0.; uniform sampler2D uRefl; uniform mat4 uRVP; uniform float uROn;\n`;
const SPARK = /* glsl */`
  // frost glitter: a few grains in a thousand happen to face you
  float wS=${LITE ? '0.' : 'wSpk'}; if(wS>0.){ vec3 V=normalize(cameraPosition-vW); vec2 cq=vec2(vW.x,-vW.z)*150.; vec2 id=floor(cq); vec3 h=fract(sin(vec3(dot(id,vec2(127.1,311.7)),dot(id,vec2(269.5,183.3)),dot(id,vec2(419.2,371.9))))*43758.5453); vec3 gN=normalize(vec3(h.x-.5,.75,h.y-.5)); vec3 Hh=normalize((vec4(directLight.direction,0.)*viewMatrix).xyz+V); float s=smoothstep(.9965,.9995,dot(gN,Hh))*step(.55,h.z)*smoothstep(.5,.2,length(fract(cq)-.5)); reflectedLight.directSpecular+=directLight.color*s*wS*1.7; }
  // wet asphalt mirrors every lamp and tail light down the street as a long streak
  if(wWet>.10){ vec3 V=normalize(cameraPosition-vW),nW=normalize(mix(vec3(0.,1.,0.),wN,mix(.75,.35,wWet))); float a=wRough*wRough,a2=max(a*a,.0016),D=0.; vec3 R=vec3(0.); for(int i=0;i<RLN;i++){ if(uRL[i].w<=0.)continue; vec3 l=uRL[i].xyz-vW; float d2=dot(l,l); vec3 Lq=l/sqrt(d2),Hq=normalize(Lq+V); float nh=max(dot(nW,Hq),0.),k=nh*nh*(a2-1.)+1.,lh=max(dot(Lq,Hq),.04); D=a2/(3.1416*k*k)/(4.*lh*lh*(a+.5)); R+=uRC[i]*(uRL[i].w*max(dot(nW,Lq),0.)*D*(.03+.97*pow(1.-lh,5.))/(d2+2.)); } reflectedLight.directSpecular=reflectedLight.directSpecular*(1.-.8*wWet)+min(mix(vec3(dot(R,vec3(.33))),R,.82)*.42,vec3(4.))*smoothstep(.10,.30,wWet)*wWet*(.55+.45*wGr); }
  // and the street itself: lit windows, signs, cars and house fronts, drawn once more from below the road and smeared by its roughness
  if(uROn>0.&&wWet>.12&&far<95.){ vec3 V=(vW-cameraPosition)/far,R=reflect(V,normalize(mix(vec3(0.,1.,0.),wN,.20))); R.y=max(R.y,.02); vec4 pr=uRVP*vec4(vW+R*(9.+far*.8),1.); vec2 ru=pr.xy/pr.w*.5+.5,ed=smoothstep(vec2(0.),vec2(.06),ru)*smoothstep(vec2(1.),vec2(.94),ru);
    float jn1=fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715)))),sp=(.010+.11*wRough*wRough)*(.75+.5*jn1); vec3 rc=vec3(0.); ${LITE ? 'for(int i=0;i<2;i++){ float q=float(i)*2.4-1.2; rc+=min(textureLod(uRefl,clamp(ru+vec2(0.,q*sp),.003,.997),1.8+3.2*wRough).rgb,vec3(2.2))*.5; }' : 'for(int i=0;i<5;i++){ float q=float(i)-1.6; rc+=min(textureLod(uRefl,clamp(ru+vec2(0.,q*sp),.003,.997),1.2+3.2*wRough).rgb,vec3(2.2))*(i==1||i==2?.27:.153); }'} if(!(dot(rc,vec3(1.))<1e3))rc=vec3(0.);
    float k=uROn*ed.x*ed.y*step(0.,pr.w)*smoothstep(95.,60.,far)*smoothstep(.12,.42,wWet)*(.45+.55*wWet)*(.5+.5*wGr); reflectedLight.directSpecular+=rc*(.035+.965*pow(1.-max(-V.y,0.),5.))*k*2.1; wRk=k; }`;
let q_rl = 9, q_oc = 12; export const setStreaks = (n, m) => { q_rl = n; q_oc = m; };
function snowMat(name, extra) {
  const m = new T.MeshStandardMaterial({ color: 0xffffff, roughness: 1, metalness: 0 }); m.name = name; m.defines = { ...m.defines, BAKEG: '', NOSNOW: '', RLN: q_rl, OCN: q_oc };
  m.onBeforeCompile = s => { Object.assign(s.uniforms, WU, { uNoise: U.noise, uRefl: U.refl, uRVP: U.reflVP, uROn: U.reflOn }); extra?.(s);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\n' + PARS).replace('#include <map_fragment>', `vec2 e=vec2(vW.x,-vW.z); { vec3 gn=normalize(cross(dFdx(vW),dFdy(vW))); if(gn.y<0.)gn=-gn; uSlope=vec2(0.); } ${LOOK} c*=under(vW); wN=wn; wRough=rough; wGr=smoothstep(.25,.75,wGv); wWet=max(max(wet,bare*.25)*tr,max(ice*.8,slick*.55)); wSpk=(1.-tr)*(1.-smoothstep(5.,13.,far))+.35*tr*(1.-bare)*(1.-smoothstep(4.,8.,far)); diffuseColor.rgb*=c;`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor=wRough;').replace('#include <normal_fragment_maps>', 'normal=normalize((viewMatrix*vec4(wN,0.)).xyz);').replace('#include <lights_fragment_end>', '#include <lights_fragment_end>\n' + SPARK); };
  m.customProgramCacheKey = () => name; return m;
}
export const farSnow = () => snowMat('snowfar', s => { s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vW;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvW=position;'); });

// Three nested grids that travel with the rider: 15 cm, 60 cm and 2.4 m between points. They carry the drifts, the banks and the ruts as real shape.
export function buildBlanket(terr, q) {
  const G = new T.Group(), mk = (cell, hole, M) => {
    const g = new T.BufferGeometry(), P = new Float32Array((M + 1) ** 2 * 3), I = []; for (let j = 0, k = 0; j <= M; j++) for (let i = 0; i <= M; i++) { P[k++] = (i - M / 2) * cell; P[k++] = 0; P[k++] = (j - M / 2) * cell; } const h = hole / cell; for (let j = 0; j < M; j++) for (let i = 0; i < M; i++) { if (hole && Math.max(Math.abs(i + .5 - M / 2), Math.abs(j + .5 - M / 2)) < h) continue; const a = j * (M + 1) + i, b = a + 1, c = a + M + 1, d = c + 1; I.push(a, b, d, a, d, c); }
    g.setAttribute('position', new T.BufferAttribute(P, 3)); g.setIndex(I); for (let i = 0; i < I.length; i += 3) { }
    const uo = { value: new T.Vector2() }, uC = { value: new T.Vector4(hole || 1e4, cell * 3, hole ? .05 * Math.max(1, Math.min(4, cell / .6)) : 0, cell > 3 ? .4 : 1) }, m = snowMat('blanket', s => { Object.assign(s.uniforms, { uTerr: { value: terr.tex }, uLift: { value: terr.liftTex }, uO: uo, uC });
      s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\nvarying vec3 vW; uniform vec2 uO; uniform vec4 uC; uniform sampler2D uLift,uNoise; ${TERR}${DEPTH}`).replace('#include <beginnormal_vertex>', 'vec3 objectNormal=vec3(0.,1.,0.);').replace('#include <begin_vertex>', /* glsl */`
        vec2 e=uO+position.xz; float dp=sdep(e)*uC.w; vec3 k=trk(e); float y=terr(e)+textureLod(uLift,(e+340.)/1160.,0.).r*.255+dp+clod(e,dp)+press(dp,k)+.004; if(uC.z>0.){ vec2 d=abs(position.xz); y-=uC.z*smoothstep(uC.x+uC.y,uC.x,max(d.x,d.y)); } vec3 transformed=vec3(e.x,y,-e.y); vW=transformed;`); });
    m.side = T.DoubleSide; const o = new T.Mesh(g, m); o.frustumCulled = false; o.receiveShadow = false; o.matrixAutoUpdate = false; o.renderOrder = -2; o.userData = { uo, cell, keep: 1, half: M * cell / 2 - 7 }; G.add(o); return o; };
  // near cells of 24 cm: smaller ones cover so few dots each that a Mac shades every dot twice or three times; the prints live in the shading
  // and farther out they grow with the distance, for the same reason: a row of cells should never be thinner than a dot or two
  const L = []; { let r = 0; for (const [c, R] of [[.24, 14.4], [.6, 24], [1.2, 48], [2.4, 76.8], [4.8, 192]]) { L.push(mk(c, r ? r - Math.max(1.8, c * 2) : 0, Math.round(2 * R / c))); r = R; } }
  G.userData.keep = 1; G.move = (x, y, fx, fy) => { const cx = x + fx * 7.92, cy = y + fy * 7.92; for (const o of L) { const s = 4.8; o.userData.uo.value.set(Math.round(cx / s) * s, Math.round(cy / s) * s); } }; G.L = L; return G;
}

// ---- tracks: every print and wheel mark is remembered in its tile and drawn again when you come back
export function buildTracks(renderer, H) {
  const rt = new T.WebGLRenderTarget(TRES, TRES, { format: T.RGBAFormat, type: T.UnsignedByteType, depthBuffer: false, magFilter: T.LinearFilter, minFilter: T.LinearFilter, wrapS: T.RepeatWrapping, wrapT: T.RepeatWrapping, generateMipmaps: false }); WU.uTK.value = rt.texture;
  const MAX = 3000, g = new T.InstancedBufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3)); g.setIndex([0, 1, 2, 0, 2, 3]); const buf = new Float32Array(MAX * 6), ib = new T.InstancedInterleavedBuffer(buf, 6).setUsage(T.DynamicDrawUsage); g.setAttribute('aP', new T.InterleavedBufferAttribute(ib, 3, 0)); g.setAttribute('aS', new T.InterleavedBufferAttribute(ib, 3, 3));
  const m = new T.RawShaderMaterial({ glslVersion: T.GLSL3, uniforms: { o: { value: new T.Vector2() } }, depthTest: false, depthWrite: false, transparent: true, blending: T.CustomBlending, blendEquation: T.MaxEquation, blendSrc: T.OneFactor, blendDst: T.OneFactor, side: T.DoubleSide,
    vertexShader: `in vec3 position,aP,aS;uniform vec2 o;out vec2 v;flat out vec3 s;void main(){float w=aS.y*1.7,l=aS.x+(aS.z>1.5?aS.y*.7:0.);v=position.xy*vec2(l/aS.x,1.7);s=aS;vec2 p=position.xy*vec2(l,w)*.5;float c=cos(aP.z),q=sin(aP.z);vec2 e=aP.xy+vec2(c*p.x-q*p.y,q*p.x+c*p.y);gl_Position=vec4((e-o)/${TS.toFixed(1)}*2.-1.,0.,1.);}`,
    fragmentShader: `precision highp float;in vec2 v;flat in vec3 s;out vec4 c;void main(){float r,b;if(s.z>1.5){vec2 q=v;float w=mix(.62,1.,smoothstep(-.35,.45,q.x));w*=1.-.25*smoothstep(-.5,-1.,q.x);float d=length(vec2(q.x,q.y/w));r=smoothstep(1.08,.80,d);b=smoothstep(.85,1.1,d)*smoothstep(1.6,1.15,d);}else{float a=abs(v.y),e=1.;r=smoothstep(1.05,.78,a)*(.80+.20*step(.5,fract(v.x*s.x*.5/.09+a*.5)));b=smoothstep(.9,1.1,a)*smoothstep(1.65,1.2,a);}r*=min(s.z>1.5?1.:s.z,1.);if(s.z<0.){c=vec4(0.,0.,smoothstep(1.02,.62,abs(v.y))*(.82+.18*step(.5,fract(v.x*s.x*.5/.07+abs(v.y)*.5))),1.);}else c=vec4(r,b*.9,0.,1.);}` });
  const me = new T.Mesh(g, m); me.frustumCulled = false; const sc = new T.Scene(), cam = new T.Camera(); sc.add(me); sc.matrixWorldAutoUpdate = false;
  const key = (i, j) => i * 4096 + j, tiles = new Map(), add = (x, y, a, l, w, k) => { const r = (l + w) * .7; let out = null; for (let j = Math.floor((y - r) / TS); j <= Math.floor((y + r) / TS); j++) for (let i = Math.floor((x - r) / TS); i <= Math.floor((x + r) / TS); i++) { const q = key(i + 64, j + 64); let t = tiles.get(q); if (!t) tiles.set(q, t = []); if (t.length > MAX * 6 * 4) t.splice(0, 6 * 600); t.push(x, y, a, l, w, k); (out ||= []).push([i, j]); } return out; };
  const T0 = []; let fadeT = 0; const fm = new T.Mesh(new T.PlaneGeometry(2, 2), new T.RawShaderMaterial({ glslVersion: T.GLSL3, depthTest: false, depthWrite: false, transparent: true, blending: T.CustomBlending, blendEquation: T.ReverseSubtractEquation, blendSrc: T.OneFactor, blendDst: T.OneFactor, blendSrcAlpha: T.ZeroFactor, vertexShader: 'in vec3 position;void main(){gl_Position=vec4(position.xy,0.,1.);}', fragmentShader: 'precision highp float;out vec4 c;void main(){c=vec4(0.,0.,1./255.,0.);}' })), fs = new T.Scene(); fm.frustumCulled = false; fs.add(fm); let sd = 5; const R = () => (sd = sd * 16807 % 2147483647) / 2147483647; for (const t of H.trails) for (let i = 0; i + 2 < t.length; i += 3) { const s = i % 2 ? 1 : -1, a = t[i + 2]; add(t[i] - Math.sin(a) * s * .10, t[i + 1] + Math.cos(a) * s * .10, a + s * -.12, .30, .125, 2); }
  const live = new Map(), q = new Map(); let cx = 1e9, cy = 1e9; const vp = new T.Vector4(), sci = new T.Vector4();
  const draw = (i, j, A, from, wipe) => { const u = ((i % TN) + TN) % TN * (TRES / TN), v = ((j % TN) + TN) % TN * (TRES / TN), z = TRES / TN; rt.viewport.set(u, v, z, z); rt.scissor.set(u, v, z, z); rt.scissorTest = true; renderer.setRenderTarget(rt); if (wipe) renderer.clear(true, false, false); m.uniforms.o.value.set(i * TS, j * TS); for (let o = from; o < A.length; o += MAX * 6) { const n = Math.min(MAX * 6, A.length - o); buf.set(A.slice(o, o + n)); ib.clearUpdateRanges(); ib.addUpdateRange(0, n); ib.needsUpdate = true; g.instanceCount = n / 6; renderer.render(sc, cam); } };
  return { rt, soft(x, y, a, l, w) { const r = (l + w) * .7; for (let j = Math.floor((y - r) / TS); j <= Math.floor((y + r) / TS); j++) for (let i = Math.floor((x - r) / TS); i <= Math.floor((x + r) / TS); i++) { const h = key(i + 64, j + 64); if (!live.has(h)) continue; const s = q.get(h); if (!s) q.set(h, { i, j, A: [x, y, a, l, w, -1] }); else s.A.push(x, y, a, l, w, -1); } },   // marks of the traffic: drawn once, gone in two minutes
    fade(dt) { if ((fadeT += dt) < .48) return; fadeT = 0; const prev = renderer.getRenderTarget(), ac = renderer.autoClear; renderer.autoClear = false; rt.viewport.set(0, 0, TRES, TRES); rt.scissorTest = false; renderer.setRenderTarget(rt); renderer.render(fs, cam); renderer.setRenderTarget(prev); renderer.autoClear = ac; },
    add(x, y, a, l, w, k) { const o = add(x, y, a, l, w, k); for (const [i, j] of o) { const h = key(i + 64, j + 64), s = q.get(h); if (!s) q.set(h, { i, j, A: [x, y, a, l, w, k] }); else s.A.push(x, y, a, l, w, k); } },
    update(x, y) { const ac = renderer.autoClear, cc = renderer.getClearColor(new T.Color()), ca = renderer.getClearAlpha(), prev = renderer.getRenderTarget(); renderer.autoClear = false; renderer.setClearColor(0, 0); const i0 = Math.round(x / TS) - 4, j0 = Math.round(y / TS) - 4; let k = 0;
      if (i0 !== cx || j0 !== cy) { cx = i0; cy = j0; for (const [h, t] of live) if (t[0] < i0 || t[1] < j0 || t[0] >= i0 + TN || t[1] >= j0 + TN) live.delete(h); for (let j = j0; j < j0 + TN; j++) for (let i = i0; i < i0 + TN; i++) { const h = key(i + 64, j + 64); if (live.has(h)) continue; live.set(h, [i, j]); q.delete(h); draw(i, j, tiles.get(h) || [], 0, true); k++; } WU.uTW.value.set((i0 + 4) * TS, (j0 + 4) * TS, 4 * TS - .3); }
      for (const [h, s] of q) if (live.has(h)) { draw(s.i, s.j, s.A, 0, false); k++; } q.clear(); renderer.autoClear = ac; renderer.setClearColor(cc, ca); renderer.setRenderTarget(prev); return k; } };
}

// ---- sky: the last blue of the day over the river, orange murk of the city, first stars
export const SKY = /* glsl */`varying vec3 d;uniform float t,uFall;uniform sampler2D n;
float h1(vec3 p){return fract(sin(dot(p,vec3(12.9898,78.233,37.719)))*43758.5453);}
${SKYLINE}
void main(){ vec3 v=normalize(d); float y=max(v.y,0.),az=dot(normalize(v.xz+1e-5),normalize(vec2(-.72,.69)));
  vec3 c=mix(vec3(.036,.066,.150),vec3(.0045,.0095,.032),pow(y,.45)); c+=vec3(.16,.070,.045)*exp(-y*9.)*smoothstep(-.3,1.,az)*.55; c+=vec3(.060,.034,.018)*exp(-y*6.5);
  vec2 q=v.xz/(y+.16); float cl=texture2D(n,q*.045+t*.0004).r*.6+texture2D(n,q*.11-t*.0006).g*.4; c=mix(c,vec3(.034,.034,.045)+vec3(.05,.030,.018)*exp(-y*4.),smoothstep(.50-.30*uFall,.72-.22*uFall,cl)*(.75+.2*min(uFall,1.))*smoothstep(.02,.2,y));
  vec3 g=floor(v*260.); float s=h1(g),f=length(fract(v*260.)-.5); c+=vec3(.75,.85,1.)*step(.9968,s)*smoothstep(.40,.05,f)*(.25+.75*fract(s*917.))*(.7+.3*sin(t*3.+s*900.))*smoothstep(.12,.45,y)*(1.-smoothstep(.45-.35*uFall,.62-.30*uFall,cl))*.55;
  vec3 m=normalize(vec3(.42,.52,-.74)); float mu=dot(v,m); c+=vec3(.95,.93,.85)*smoothstep(.99990,.99994,mu)*1.6*smoothstep(-.2,.6,dot(normalize(v-m*mu),normalize(vec3(-.8,.1,.3)))*.8+.35)+vec3(.05,.055,.07)*pow(max(mu,0.),260.);
  { vec3 k=skyline(v); if(k.x>0.){ vec3 far=vec3(.060,.056,.074)+vec3(.055,.030,.020)*smoothstep(-.3,1.,az),w=slh(floor(v.y*900.))>.35?vec3(1.,.62,.26):vec3(.72,.82,1.); vec3 s=mix(far,vec3(.013,.015,.024),.30+.24*k.z); s=mix(s,vec3(.075,.082,.115)*.8,smoothstep(.006,-.004,v.y)); c=mix(c,s+w*k.y*(.20+.16*k.z),k.x); } }
  gl_FragColor=vec4(c,1.); }`;
export function nightEnv() {                              // for paint, chrome and window panes
  const w = 128, h = 64, d = new Float32Array(w * h * 4); for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) { const y = Math.sin((.5 - (j + .5) / h) * Math.PI) * -1, a = (i + .5) / w * 6.283, k = (j * w + i) * 4, u = Math.max(0, y), low = Math.exp(-Math.abs(y) * 7); let r = .03 * (1 - u) + .005, g = .05 * (1 - u) + .010, b = .11 * (1 - u) + .034; r += .10 * low; g += .058 * low; b += .030 * low; if (y < 0) { r = .040; g = .044; b = .060; } const l = Math.max(0, Math.cos(a * 7)) ** 24 * Math.exp(-(((y - .16) / .05) ** 2)); r += l * 3.4; g += l * 1.9; b += l * .7; d.set([r, g, b, 1], k); }
  const t = new T.DataTexture(d, w, h, T.RGBAFormat, T.FloatType); t.mapping = T.EquirectangularReflectionMapping; t.colorSpace = T.LinearSRGBColorSpace; t.minFilter = t.magFilter = T.LinearFilter; t.needsUpdate = true; return t;
}

// ---- glow round every lamp, frost in the air, pillars of light above the street
export function buildHalos(L, terr, extra = []) {
  const all = [...L.map(([x, y, z, r, c, I]) => [x, terr.at(x, y) + z - (r > 20 ? .12 : .0), -y, r > 20 ? 1 : .34, c]), ...extra], n = all.length, g = new T.InstancedBufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0, -1, -1, 1, 1, -1, 1, 1, 1, 1, -1, 1, 1], 3)); g.setIndex([0, 1, 2, 0, 2, 3, 4, 5, 6, 4, 6, 7]);
  g.setAttribute('aP', new T.InstancedBufferAttribute(new Float32Array(all.flatMap(a => [a[0], a[1], a[2], a[3]])), 4)); const C = [[1, .50, .15], [1, .58, .24], [1, .70, .34], [.72, .88, 1], [1, .22, .12], [.2, .5, 1], [.3, 1, .4]]; g.setAttribute('aC', new T.InstancedBufferAttribute(new Float32Array(all.flatMap(a => C[a[4]])), 3)); g.instanceCount = n;
  const m = new T.ShaderMaterial({ transparent: true, depthWrite: false, blending: T.AdditiveBlending, uniforms: { t: U.time }, vertexShader: `attribute vec4 aP;attribute vec3 aC;varying vec2 q;varying vec3 c;varying float k,z,s;void main(){vec4 v=viewMatrix*vec4(aP.xyz,1.);float D=-v.z;s=aP.w;k=position.z;vec2 p=position.xy;q=p;c=aC;z=exp(-D*.0042);if(k<.5){float r=mix(2.6,3.6,clamp(D/160.,0.,1.))*s;v.xy+=p*r;v.xyz*=1.-min(.6,D*.04)/max(D,.1);}else{v.xy+=vec2(p.x*.55,(p.y*.5+.5)*13.+.2);if(s<.9)v=vec4(0.,0.,2.,1.);}gl_Position=projectionMatrix*v;}`,
    fragmentShader: `varying vec2 q;varying vec3 c;varying float k,z,s;uniform float t;void main(){float a;if(k<.5){float r=length(q);a=exp(-r*r*700.)*9.+exp(-r*r*46.)*1.25+pow(max(1.-r,0.),2.4)*.13;}else{float u=q.y*.5+.5;a=exp(-q.x*q.x*9.)*pow(max(1.-u,0.),1.7)*.030*smoothstep(1.,.7,abs(q.x));}gl_FragColor=vec4(c*a*z,1.);}` });
  const o = new T.Mesh(g, m); o.frustumCulled = false; o.renderOrder = 6; o.userData.keep = 1; return o;
}
// Snowfall: every flake is a small quad drawn out along the way it moved during a fiftieth of a second, lit by the real lamps and headlamps round it.
// A third fall close by, the rest fill the street, where only those passing a light are seen
export function buildFlakes(n) {
  const g = new T.InstancedBufferGeometry(), p = new Float32Array(n * 4); for (let i = 0; i < p.length; i++) p[i] = Math.random(); g.setAttribute('position', new T.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3)); g.setIndex([0, 1, 2, 0, 2, 3]); g.setAttribute('aP', new T.InstancedBufferAttribute(p, 4)); g.instanceCount = n;
  const m = new T.ShaderMaterial({ transparent: true, depthWrite: false, side: T.DoubleSide, uniforms: { t: U.time, px: { value: 900 }, uLB: LP.uLB, hp: { value: LP.uHL.value[0] }, hd: { value: LP.uHD.value[0] }, uRL: WU.uRL, uRC: WU.uRC, cv: { value: new T.Vector3() }, w: { value: new T.Vector4(0, 0, 0, .5) } }, vertexShader: /* glsl */`
uniform float t,px;uniform sampler2D uLB;uniform vec4 hp,hd,uRL[14],w;uniform vec3 uRC[14],cv;attribute vec4 aP;varying vec4 c;varying vec2 q;
void main(){ float r=aP.w,r2=fract(r*57.31+aP.x*13.7); gl_Position=vec4(2.,2.,2.,1.); q=position.xy; c=vec4(0.); if(r2>w.w)return;
  float nr=step(fract(r*17.3),.42); vec3 B=mix(vec3(54.,15.,54.),vec3(19.,9.,19.),nr),ctr=cameraPosition-normalize(vec3(viewMatrix[0][2],0.,viewMatrix[2][2])+1e-4)*mix(19.,7.,nr)+vec3(0.,mix(3.,1.,nr),0.); float fall=.85+.75*r;
  vec3 a=vec3(r*40.,r*31.,r*23.)+t*vec3(1.3+r,1.,1.1+r2), sw=vec3(sin(a.x),0.,cos(a.z))*.28; vec3 p=aP.xyz*B+vec3(w.x,-t*fall,w.y)+sw; p=mod(p-ctr,B)-B*.5; vec3 W=p+ctr,ed=smoothstep(.5,.40,abs(p)/B); float D=length(W-cameraPosition);
  vec3 v=vec3(w.z+cos(a.x)*.36,-fall,.2-sin(a.z)*.31)-cv; vec4 v0=viewMatrix*vec4(W,1.),v1=viewMatrix*vec4(W+v*.012,1.); if(v0.z>-.35||v1.z>-.3)return;
  vec4 c0=projectionMatrix*v0; vec2 K=vec2(projectionMatrix[0][0],projectionMatrix[1][1]),a0=v0.xy/-v0.z,a1=v1.xy/-v1.z,d=a1-a0; float len=length(d); vec2 u=len>1e-5?d/len:vec2(0.,1.);
  float f=1.4/px,R=(.0055+.0065*r*r)/-v0.z,rr=max(R,f*.62); q=vec2(position.x,position.y); vec2 o=vec2(-u.y,u.x)*position.x*rr+u*position.y*(rr+len*.5); 
  c0.xy+=(o+d*.5)*K*c0.w; gl_Position=c0;
  float al=min(1.,R/rr*1.25)*rr/(rr+len*.5)*1.5; al*=smoothstep(.35,1.4,D)*ed.x*ed.y*ed.z*mix(smoothstep(4.,8.,D),1.,nr); al*=smoothstep(0.,.12,w.w-r2+.02);
  vec3 l=texture2D(uLB,(vec2(W.x,-W.z)+340.)/1160.).rgb,V=(W-cameraPosition)/D,s=vec3(.15,.18,.25)+l*l.g*1.6; for(int i=0;i<9;i++){ if(uRL[i].w<=0.)continue; vec3 L=uRL[i].xyz-W; float d2=dot(L,L),fw=max(dot(L/sqrt(d2),V),0.); s+=uRC[i]*(uRL[i].w*.20*(1.+3.*fw*fw*fw*fw)/(d2+1.6)); }
  vec3 h=W-hp.xyz; float hl=length(h); if(hp.w>0.)s+=vec3(1.,.86,.62)*smoothstep(.80,.97,dot(h/hl,hd.xyz))*90./(hl*hl+8.); c=vec4(min(s,vec3(3.2)),clamp(al,0.,.9)); }`,
    fragmentShader: 'varying vec4 c;varying vec2 q;void main(){float a=c.a*smoothstep(1.,.2,length(vec2(q.x,q.y*abs(q.y))));if(a<.004)discard;gl_FragColor=vec4(c.rgb,a);}' });
  const o = new T.Mesh(g, m), L = new T.Vector3(); let last = null, wx = 0, wy = 0; o.frustumCulled = false; o.renderOrder = 7; o.userData.keep = 1; const fix = new URLSearchParams(location.search).get('snow'); o.on = true;
  // it comes and goes: a few flakes, a few minutes of light snow, hardly ever more; the wind gusts sideways
  o.step = (dt, cam) => { const t = U.time.value, W = m.uniforms.w.value, k = window.__SNOW ?? (fix === null ? .34 + .20 * Math.sin(t * .021 + 1.1) + .12 * Math.sin(t * .057) : +fix), g = .35 + .45 * Math.sin(t * .13) + .3 * Math.sin(t * .41 + 2); W.w += ((o.on ? k : 0) - W.w) * (last && window.__SNOW === undefined ? Math.min(1, dt * .4) : 1); W.z = g; wx += g * dt; wy += .2 * dt; W.x = wx; W.y = wy; const v = m.uniforms.cv.value; if (last && dt > 0) { L.copy(cam).sub(last).divideScalar(dt); if (L.length() > 60) L.set(0, 0, 0); v.lerp(L, Math.min(1, dt * 12)); } (last ||= new T.Vector3()).copy(cam); o.visible = W.w > .01; WU.uFall.value = W.w; };
  return o;
}
// bare steel posts for the lamps that had none
export function buildPosts(terr, H) { const g = new T.CylinderGeometry(.055, .085, 7.2, 7); g.translate(0, 3.4, 0); const m = new T.InstancedMesh(g, new T.MeshStandardMaterial({ color: 0x5d625f, roughness: .7 }), H.posts.length), M = new T.Matrix4(); H.posts.forEach(([x, y], i) => m.setMatrixAt(i, M.makeTranslation(x, terr.at(x, y), -y))); m.frustumCulled = false; return m; }
// ---- strings of coloured bulbs: over the crossing, in shop windows, on the New Year tree
export function buildGarlands(terr, list) {
  const P = [], C = [], col = [[1, .16, .08], [1, .62, .10], [.12, 1, .25], [.15, .45, 1], [1, .25, .75]]; let i = 0; const put = (x, z, y, k) => { P.push(x, z, -y); C.push(...(k === undefined ? col[i % 5] : k), i++ * .37 % 6.28); };
  for (const o of list) { if (o.tree) { const [x, y, h, r] = o.tree, z = terr.on(x, y); for (let k = 0; k < 190; k++) { const u = k / 190, a = k * 1.05, q = r * (1 - u) * (.92 + .1 * Math.sin(k * 5.1)); put(x + Math.cos(a) * q, z + .7 + u * (h - .8), y + Math.sin(a) * q); } } else { const [a, b, sag, n, k] = o.line; for (let j = 0; j <= n; j++) { const t = j / n; put(a[0] + (b[0] - a[0]) * t, a[2] + (b[2] - a[2]) * t - 4 * sag * t * (1 - t), a[1] + (b[1] - a[1]) * t, k); } } }
  const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(P, 3)); g.setAttribute('aC', new T.Float32BufferAttribute(C, 4)); const m = new T.ShaderMaterial({ transparent: true, depthWrite: false, blending: T.AdditiveBlending, uniforms: { t: U.time, px: { value: 900 } }, vertexShader: 'attribute vec4 aC;uniform float t,px;varying vec3 c;varying float b;void main(){vec4 v=viewMatrix*vec4(position,1.);gl_Position=projectionMatrix*v;b=.35+.65*smoothstep(-.2,.6,sin(t*2.2+aC.w*4.));c=aC.rgb;float s=.34*px/max(-v.z,1.);gl_PointSize=clamp(s,2.5,60.);b*=min(1.,s/2.5+.2)*exp(v.z*.004);}', fragmentShader: 'varying vec3 c;varying float b;void main(){float r=length(gl_PointCoord-.5)*2.;gl_FragColor=vec4(c*b*(exp(-r*r*60.)*9.+pow(max(1.-r,0.),2.5)*.35),1.);}' });
  const o = new T.Points(g, m); o.frustumCulled = false; o.renderOrder = 6; return o;
}
// ---- headlamps and tail lamps of whatever is driving about
export function buildCarLights(types, terr, max = 10) {
  const box = { tram: { f: 7.60, r: -7.57, w: 1.08, hf: 1.11, hr: 1.35 } }, dim = k => box[k] ||= (() => { const b = new T.Box3(), t = types[k]; for (const o of t?.im || []) for (const m of o.meshes) { const g = m.geometry; if (!g.attributes.normal || m.userData.flat) continue; g.computeBoundingBox(); if (g.boundingBox.max.y > .5) b.union(g.boundingBox); } if (b.isEmpty()) b.set(new T.Vector3(-2.2, 0, -.85), new T.Vector3(2.2, 1.45, .85)); const h = b.max.y; return { f: b.max.x, r: b.min.x, w: Math.min(b.max.z, .95), hf: Math.min(.70, h * .455), hr: Math.min(.86, h * .56) }; })();
  const n = max * 5 + 6, g = new T.BufferGeometry(), P = new Float32Array(n * 3).fill(-999), D = new Float32Array(n * 4); g.setAttribute('position', new T.BufferAttribute(P, 3).setUsage(T.DynamicDrawUsage)); g.setAttribute('aD', new T.BufferAttribute(D, 4).setUsage(T.DynamicDrawUsage));
  // two parts in one sprite: a small hard lamp glass and the glare the wet lens of an eye or camera adds. The glare only comes when the lamp looks at you
  const m = new T.ShaderMaterial({ transparent: true, depthWrite: false, blending: T.AdditiveBlending, uniforms: { px: { value: 900 } }, vertexShader: 'attribute vec4 aD;uniform float px;varying vec3 c;varying float b,hd,k;void main(){vec4 v=viewMatrix*vec4(position,1.);float D=max(-v.z,.1);vec3 q=normalize(cameraPosition-position);float f=dot(q,aD.xyz);hd=aD.w;b=hd>1.5?1.:smoothstep(-.02,.22,f);k=hd>1.5?0.:hd>.5?.05+1.1*pow(max(f,0.),14.):.10+.45*max(f,0.)*(1.+hd*-3.);c=hd>1.5?vec3(.30,.40,.25)*(hd-1.):hd>.5?vec3(1.,.86,.62):hd<-.5?vec3(1.,.06,.03)*2.6:vec3(1.,.05,.025);v.xyz*=1.-(hd>1.5?0.:min(.16,D*.02))/D;gl_Position=projectionMatrix*v;float s=(hd>.5?1.5:.95)*px/D;gl_PointSize=clamp(s,3.,300.);b*=exp(-D*.004);}', fragmentShader: 'varying vec3 c;varying float b,hd,k;void main(){float r=length(gl_PointCoord-.5)*2.;if(r>1.)discard;float R=hd>.5?.115:.13;float core=smoothstep(R,R*.62,r)*(hd>.5?7.:3.2),gl=exp(-r*r*24.)*k*2.4+pow(1.-r,3.)*k*.40;if(hd>1.5){gl_FragColor=vec4(c*exp(-r*r*5.)*b*(1.-r),1.);return;}gl_FragColor=vec4(c*(core+gl)*b,1.);}' });
  const o = new T.Points(g, m); o.frustumCulled = false; o.renderOrder = 6; o.userData.keep = 1; o.dim = dim; o.near = [];
  o.set = (live, cam, me) => { P.fill(-999); let k = 0; const L = live.map(c => [c, Math.hypot(c.x - cam.x, c.y + cam.z)]).filter(e => e[1] < 220).sort((a, b) => a[1] - b[1]).slice(0, max); o.near = L; for (const [c] of L) { const d = dim(c.k), x = Math.cos(c.a), y = Math.sin(c.a), sp = Math.sin(c.p || 0), br = c.lv !== undefined && c.v < c.lv - .02 || c.v < .3; c.lv = c.v; c.br = br ? 1 : Math.max(0, (c.br || 0) - .1); for (const [f, s] of [[1, 1], [1, -1], [0, 1], [0, -1]]) { const u = f ? d.f - .05 : d.r + .03, w = s * d.w * .74, z = c.h + (f ? d.hf : d.hr) + sp * u; P.set([c.x + x * u - y * w, z, -(c.y + y * u + x * w)], k * 3); const e = f ? 1 : -1; D.set([x * e, 0, -y * e, f ? 1 : c.br > .3 ? -1 : 0], k * 4); k++; } const u = d.f - (c.k === 'paz' || c.k === 'gazel' || c.k === 'uaz' ? .75 : 1.75); P.set([c.x + x * u, c.h + d.hr + .10 + sp * u, -(c.y + y * u)], k * 3); D.set([1, 0, 0, c.k === 'tram' ? 1.51 : c.k === 'paz' ? 3.4 : 2], k * 4); k++; } if (me) for (const q of me) { P.set(q.slice(0, 3), k * 3); D.set(q.slice(3), k * 4); k++; }
    g.attributes.position.needsUpdate = g.attributes.aD.needsUpdate = true; for (let i = 1; i < 4; i++) { const c = L[i - 1]?.[0], a = LP.uHL.value[i], d = LP.uHD.value[i]; if (!c || L[i - 1][1] > 90) { a.w = 0; continue; } const x = Math.cos(c.a), y = Math.sin(c.a), q = dim(c.k); a.set(c.x + x * q.f, c.h + q.hf, -(c.y + y * q.f), 150); d.set(x * .994, -.085, -y * .994, q.w * .74); } }; return o;
}
// The strongest lamps in sight, and the lights of the cars, for the streaks on wet asphalt
export function buildStreaks(L, terr) { const V = L.map(([x, y, z, r, c, I]) => ({ x, y, z: terr.at(x, y) + z, s: r > 20 ? 360 * I : 44 * I, c: [[1, .55, .20], [1, .62, .30], [1, .70, .34], [.76, .90, 1]][c] })); return (cam, f, near) => { const E = []; for (const v of V) { const dx = v.x - cam.x, dy = v.y + cam.z, d = Math.hypot(dx, dy); if (d > 170 || dx * f.x + dy * f.y < -14) continue; E.push([v.s / (d + 12), v]); } E.sort((a, b) => b[0] - a[0]); const P = WU.uRL.value, C = WU.uRC.value, n = q_rl; let k = 0; for (const [c, d] of near.slice(0, 3)) { if (d > 120) break; const x = Math.cos(c.a), y = Math.sin(c.a), to = (cam.x - c.x) * x + (-cam.z - c.y) * y; const F = c.tram ? 7.5 : 2.1; P[k].set(c.x + x * (to > 0 ? F : -F), c.h + .7, -(c.y + y * (to > 0 ? F : -F)), to > 0 ? 90 : c.br > .3 ? 16 : 6); C[k++].set(1, to > 0 ? .82 : .05, to > 0 ? .55 : .03); } for (const [, v] of E) { if (k >= n) break; P[k].set(v.x, v.z, -v.y, v.s); C[k++].set(...v.c); } while (k < 14) P[k++].w = 0; }; }
