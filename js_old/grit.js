// What the wheels throw up: clods of mud, torn grass, slush, powder snow, drops and mist. One draw call; every bit flies its own arc on the graphics chip
// (thrown, slowed by the air, pulled down, lying where it fell), lit by the sun and its shadows by day and by the real lamps, headlamp and tail light at night.
import * as T from 'three';
import { U, LP, SUN, WINTER } from './core.js';
import { SH } from './shadow.js';
import { WU } from './winter.js';
export const CLOD = 0, DROP = 1, MIST = 2, BLADE = 3;
export function buildGrit(n, sun) {
  const q = new T.InstancedBufferGeometry(), A = {}; q.setAttribute('position', new T.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3)); q.setIndex([0, 1, 2, 0, 2, 3]); q.instanceCount = n;
  for (const k of ['aP', 'aV', 'aK', 'aC']) { A[k] = new T.InstancedBufferAttribute(new Float32Array(n * 4), 4); A[k].setUsage(T.DynamicDrawUsage); q.setAttribute(k, A[k]); } A.aP.array.fill(-99);
  const lamps = WINTER ? `uniform vec4 uRL[14],hp,hd; uniform vec3 uRC[14]; uniform sampler2D uLB;
vec3 light(vec3 W,float sc){ vec3 l=texture2D(uLB,(vec2(W.x,-W.z)+340.)/1160.).rgb,V=normalize(W-cameraPosition),s=vec3(.16,.19,.27)+l*l*2.2; for(int i=0;i<9;i++){ if(uRL[i].w<=0.)continue; vec3 L=uRL[i].xyz-W; float d2=dot(L,L),f=max(dot(L/sqrt(d2),V),0.); s+=uRC[i]*(uRL[i].w*.12*(1.+sc*1.2*f*f*f*f)/(d2+1.6)); }
  vec3 h=W-hp.xyz; float hl=length(h); if(hp.w>0.)s+=vec3(1.,.86,.62)*smoothstep(.80,.97,dot(h/hl,hd.xyz))*60./(hl*hl+8.); vec3 r=W-tl.xyz; s+=vec3(1.,.05,.03)*tl.w*.30/(dot(r,r)+.35); return min(s,vec3(2.2)); }`
    : `uniform highp sampler2DShadow uSN; uniform mat4 sm;
vec3 light(vec3 W,float sc){ vec4 c=sm*vec4(W,1.); vec3 u=c.xyz/c.w; float s=all(greaterThan(u.xy,vec2(.01)))&&all(lessThan(u.xy,vec2(.99)))?texture(uSN,vec3(u.xy,u.z-.0006)):1.; float f=max(dot(normalize(W-cameraPosition),vec3(${SUN.toArray().map(v => v.toFixed(4))})),0.); return vec3(.86,.94,1.06)+vec3(1.45,1.0,.56)*s*(.75+sc*2.6*f*f*f*f*f*f); }`;
  const m = new T.ShaderMaterial({ transparent: true, depthWrite: false, side: T.DoubleSide, uniforms: { t: U.time, px: { value: 900 }, tl: { value: new T.Vector4() }, uNoise: U.noise, ...(WINTER ? { uRL: WU.uRL, uRC: WU.uRC, uLB: LP.uLB, hp: { value: LP.uHL.value[0] }, hd: { value: LP.uHD.value[0] } } : { uSN: SH.uSN, sm: { value: sun.shadow.matrix } }) },
    vertexShader: /* glsl */`uniform float t,px; uniform vec4 tl; attribute vec4 aP,aV,aK,aC; varying vec4 c; varying vec2 q; varying vec3 z; ${lamps}
void main(){ float a=t-aP.w,L=aV.w,K=aK.x,sd=aK.z; q=position.xy; c=vec4(0.); z=vec3(K,sd,0.); gl_Position=vec4(2.,2.,2.,1.); if(a<0.||a>=L)return;
  float k=K<.5?.55:K<1.5?1.1:K<2.5?2.6:2.2, g=K<2.5&&K>1.5?${WINTER ? '.55' : '.25'}:K>2.5?6.:9.8, h=max(aP.y-aK.w,.0), tf=(aV.y+sqrt(aV.y*aV.y+2.*g*h))/g, b=K<1.5||K>2.5?min(a,tf):a; bool down=K!=2.&&a>tf; if(down&&K>.5&&K<1.5)return;
  float e=(1.-exp(-k*b))/k; vec3 p=aP.xyz+aV.xyz*e; p.y-=g/k*(b-e); vec3 v=aV.xyz*exp(-k*b); v.y-=g*e; if(down){ p.y=aK.w+aK.y*.35; v=vec3(0.); }
  float D=length(p-cameraPosition),s=aK.y,al=aC.a,f=a/L; if(K>1.5&&K<2.5){ s*=1.+${WINTER ? '5.5' : '4.5'}*sqrt(f); al*=(1.-f)*(1.-f)*smoothstep(0.,.05,f)*smoothstep(.7,2.2,D); } else { al*=smoothstep(1.,.75,f)*smoothstep(.25,.6,D); }
  vec4 vp=viewMatrix*vec4(p,1.); if(vp.z>-.15)return; float mn=1.1*-vp.z/px,S=max(s,mn); al*=K==2.?1.:min(1.,s/S*1.25); vec2 vv=(viewMatrix*vec4(v,0.)).xy*(K>.5&&K<1.5?.020:.007); if(K==2.)vv=vec2(0.); float len=length(vv); vec2 u=len>1e-4?vv/len:vec2(0.,1.);
  float an=sd*6.283+(K==2.?a*(sd-.5)*1.4:down?tf*9.*(sd-.5):b*(sd-.5)*(K>2.5?26.:18.)); vec2 r=vec2(cos(an),sin(an)),o=position.xy*S*(K>2.5?vec2(.28,1.5)*(vec2(1.,.35+.65*abs(sin(b*13.+sd*9.)))):K>.5&&K<1.5?vec2(.8,1.):vec2(1.)); if(K<.5||K>1.5)o=vec2(o.x*r.x-o.y*r.y,o.x*r.y+o.y*r.x); else o=vec2(-u.y,u.x)*o.x+u*o.y; o+=u*dot(position.xy,vec2(0.,1.))*len*(K<1.5&&K>.5?1.:.6);
  vp.xy+=o; gl_Position=projectionMatrix*vp; z.z=r.y; c=vec4(aC.rgb*light(p,K<.5||K>2.5?0.:1.),clamp(al,0.,1.)); }`,
    fragmentShader: /* glsl */`uniform sampler2D uNoise; varying vec4 c; varying vec2 q; varying vec3 z; void main(){ float r=length(q),a; vec3 k=c.rgb; if(z.x<.5){ float n=atan(q.y,q.x)+z.y*40.; float e=.80+.09*sin(n*2.+z.y*17.)+.07*sin(n*3.)+.04*sin(n*5.+z.y*9.); a=smoothstep(e,e-.20,r); k*=.42+.85*smoothstep(-.8,.9,q.y*z.z+q.x*.5)+1.1*(texture2D(uNoise,q*.16+z.y*7.).g-.5); }
  else if(z.x<1.5){ a=smoothstep(1.,.15,r)*.85; k*=1.+1.6*smoothstep(.45,.0,length(q-vec2(-.15,.25))); } else if(z.x<2.5){ vec3 n=texture2D(uNoise,q*.085+z.y*5.3).rgb; a=pow(max(1.-r,0.),1.35)*smoothstep(.18,.78,n.r*.6+n.g*.55-r*.12); } else { a=smoothstep(1.,.7,abs(q.x))*smoothstep(1.,.8,abs(q.y)); }
  a*=c.a; if(a<.006)discard; gl_FragColor=vec4(k,a); }` });
  const o = new T.Mesh(q, m); o.frustumCulled = false; o.renderOrder = 6; o.userData.keep = 1; let i = 0, dirty = 0; const P = A.aP.array, V = A.aV.array, K = A.aK.array, C = A.aC.array;
  // x, z in metres of the scene, y up; g = height of the ground under it
  o.throw = (k, x, y, z, vx, vy, vz, life, size, g, col, al) => { const j = i * 4; P[j] = x; P[j + 1] = y; P[j + 2] = z; P[j + 3] = U.time.value; V[j] = vx; V[j + 1] = vy; V[j + 2] = vz; V[j + 3] = life; K[j] = k; K[j + 1] = size; K[j + 2] = Math.random(); K[j + 3] = g; const u = .75 + Math.random() * .5; C[j] = col[0] * u; C[j + 1] = col[1] * u; C[j + 2] = col[2] * u; C[j + 3] = al; i = (i + 1) % n; dirty++; };
  o.flush = (px, tail, w) => { m.uniforms.px.value = px; m.uniforms.tl.value.set(tail.x, tail.y, tail.z, w); if (dirty) { const m0 = Math.min(dirty, n), s0 = (i - m0 + n) % n, e = Math.min(m0, n - s0); for (const k in A) { A[k].clearUpdateRanges(); A[k].addUpdateRange(s0 * 4, e * 4); if (e < m0) A[k].addUpdateRange(0, (m0 - e) * 4); A[k].needsUpdate = true; } dirty = 0; } };
  return o;
}
// The standing water, looked up once from the ground's own shader, so a wheel knows when it runs through a puddle
export function puddleMap(renderer, scene, ground, N) {
  const cam = new T.OrthographicCamera(-580, 580, 580, -580, 1, 900), rt = new T.WebGLRenderTarget(N, N, { depthBuffer: true, generateMipmaps: false, minFilter: T.NearestFilter, magFilter: T.NearestFilter }), old = renderer.getRenderTarget(), LAY = 9; cam.position.set(240, 500, -240); cam.up.set(0, 0, -1); cam.lookAt(240, 0, -240); cam.updateMatrixWorld(); cam.layers.set(LAY); const on = [];
  ground.traverse(m => { m.layers.enable(LAY); on.push(m); }); scene.traverse(l => { if (l.isLight) { l.layers.enable(LAY); on.push(l); } }); U.pm.value = 1; const a = renderer.shadowMap.autoUpdate; renderer.shadowMap.autoUpdate = false; const cc = renderer.getClearAlpha(); renderer.setClearAlpha(0); renderer.setRenderTarget(rt); renderer.clear(); renderer.render(scene, cam); const d = new Uint8Array(N * N * 4); renderer.readRenderTargetPixels(rt, 0, 0, N, N, d); U.pm.value = 0; renderer.setRenderTarget(old); renderer.setClearAlpha(cc); renderer.shadowMap.autoUpdate = a; on.forEach(m => m.layers.disable(LAY)); rt.dispose();
  const w = new Uint8Array(N * N), dm = new Uint8Array(N * N); for (let i = 0; i < w.length; i++) { w[i] = d[i * 4]; dm[i] = d[i * 4 + 1]; } const at = (b, x, y) => { const i = (x + 340) / 1160 * N | 0, j = (y + 340) / 1160 * N | 0; return i < 0 || j < 0 || i >= N || j >= N ? 0 : b[j * N + i] / 255; }; return { water: (x, y) => at(w, x, y), damp: (x, y) => at(dm, x, y), d: w, N };
}
