// Ray-traced light for the static street: sky visibility and one-and-more bounces, as a probe volume and a ground map.
#include <embree4/rtcore.h>
#include <math.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <pthread.h>
typedef struct{float x,y,z;}V; static inline V v(float x,float y,float z){V r={x,y,z};return r;} static inline V add(V a,V b){return v(a.x+b.x,a.y+b.y,a.z+b.z);} static inline V mul(V a,float k){return v(a.x*k,a.y*k,a.z*k);} static inline float dot(V a,V b){return a.x*b.x+a.y*b.y+a.z*b.z;} static inline V norm(V a){return mul(a,1/sqrtf(dot(a,a)));} static inline V mulv(V a,V b){return v(a.x*b.x,a.y*b.y,a.z*b.z);}
static RTCScene SC; static float*TR; static int NT; static float*TH; static float*GA; static int GN; static float*ENV; static int EW,EH; static V SUN,ES={7.6f,5.168f,2.812f}; static float SKA[12];
static int NTR; static float*TC; /* cx cy cz rx ry rz sigma */ static int*CI,*CL; 
#define G0 -440.f
#define CS 8.f
#define CN 162
#define N 465
#define K 8
static const float HA=1.6f,HB=.66f; static float hz(int k){return HA*(powf(2,k*HB)-1)+.25f;}
static float*SK,*BO; static unsigned char*OK; static int haveVol; static int RAYS,mode; static float*GM;
static inline float terr(float x,float n){float u=(x+340)/2.5f,w=(n+340)/2.5f;u=u<0?0:u>463.99f?463.99f:u;w=w<0?0:w>463.99f?463.99f:w;int i=u,j=w;float a=u-i,b=w-j;float*F=TH+j*N+i;return a+b<1?F[0]+(F[1]-F[0])*a+(F[N]-F[0])*b:F[N+1]+(F[N]-F[N+1])*(1-a)+(F[1]-F[N+1])*(1-b);}
static inline unsigned rn(unsigned*s){*s^=*s<<13;*s^=*s>>17;*s^=*s<<5;return *s;} static inline float rf(unsigned*s){return (rn(s)>>8)*(1.f/16777216);}
// optical depth through tree crowns, and optionally the depth where a random threshold is crossed
static float crowns(V o,V d,float tmax,float thr,float*th){ float L=sqrtf(d.x*d.x+d.z*d.z),tau=0; *th=-1; float seg=L>1e-4f?CS/L*.999f:tmax; float x=o.x,z=o.z; int last=-1; float tcur=0; int seen[64],ns=0; float hits[64][3]; int nh=0;
  int ix=floorf((o.x-G0)/CS),iz=floorf((o.z-G0)/CS); float dx=d.x>0?1:-1,dz=d.z>0?1:-1,tx=fabsf(d.x)>1e-6f?((ix+(d.x>0))*CS+G0-o.x)/d.x:1e9f,tz=fabsf(d.z)>1e-6f?((iz+(d.z>0))*CS+G0-o.z)/d.z:1e9f,sx=fabsf(d.x)>1e-6f?CS/fabsf(d.x):1e9f,sz=fabsf(d.z)>1e-6f?CS/fabsf(d.z):1e9f;
  if(tmax>160)tmax=160; float top=d.y>1e-3f?(62.f-o.y)/d.y:1e9f; if(top<tmax)tmax=top;
  while(tcur<tmax){ if(ix>=0&&iz>=0&&ix<CN&&iz<CN){int c=iz*CN+ix; for(int q=CI[c];q<CI[c+1];q++){int t=CL[q],sk=0;for(int a=0;a<ns;a++)if(seen[a]==t){sk=1;break;} if(sk||ns>=64)continue; seen[ns++]=t; float*T=TC+t*7; V p=v((o.x-T[0])/T[3],(o.y-T[1])/T[4],(o.z-T[2])/T[5]),e=v(d.x/T[3],d.y/T[4],d.z/T[5]); float A=dot(e,e),B=dot(p,e),C=dot(p,p)-1,D=B*B-A*C; if(D<=0)continue; D=sqrtf(D); float t0=(-B-D)/A,t1=(-B+D)/A; if(t0<0)t0=0; if(t1>tmax)t1=tmax; if(t1<=t0||nh>=64)continue; hits[nh][0]=t0;hits[nh][1]=t1;hits[nh][2]=T[6];nh++; } }
    if(tx<tz){tcur=tx;tx+=sx;ix+=dx;}else{tcur=tz;tz+=sz;iz+=dz;} if(ix<-1||iz<-1||ix>CN||iz>CN)break; }
  for(int a=1;a<nh;a++)for(int b=a;b>0&&hits[b][0]<hits[b-1][0];b--)for(int c=0;c<3;c++){float t=hits[b][c];hits[b][c]=hits[b-1][c];hits[b-1][c]=t;}
  for(int a=0;a<nh;a++){float q=(hits[a][1]-hits[a][0])*hits[a][2]; if(*th<0&&tau+q>thr)*th=hits[a][0]+(thr-tau)/hits[a][2]; tau+=q;} return tau; }
static inline int occl(V o,V d,float tf){struct RTCRay r __attribute__((aligned(16)));memset(&r,0,sizeof r);r.org_x=o.x;r.org_y=o.y;r.org_z=o.z;r.dir_x=d.x;r.dir_y=d.y;r.dir_z=d.z;r.tnear=.01f;r.tfar=tf;r.mask=-1;rtcOccluded1(SC,&r,0);return r.tfar<0;}
static float sunv(V p){ if(occl(p,SUN,1500))return 0; float th;return expf(-crowns(p,SUN,1e9f,1e9f,&th)); }
static V sky(V d){ float u=atan2f(d.z,d.x)*.15915494f+.5f,w=.5f-asinf(d.y<-1?-1:d.y>1?1:d.y)*.31830989f; int i=(int)(u*EW)%EW,j=w*EH; if(j>=EH)j=EH-1; float*e=ENV+(j*EW+i)*3; return v(e[0],e[1],e[2]); }
static void smp(V p,float sk[4],float bo[4]){ float x=(p.x+340)/2.5f,y=(-p.z+340)/2.5f,h=p.y-terr(p.x,-p.z); h=h<.25f?0:h-.25f; float k=log2f(h/HA+1)/HB; x=x<0?0:x>N-1.01f?N-1.01f:x;y=y<0?0:y>N-1.01f?N-1.01f:y;k=k>K-1.01f?K-1.01f:k; int i=x,j=y,q=k; float a=x-i,b=y-j,c=k-q; for(int m=0;m<4;m++)sk[m]=bo[m]=0; for(int s=0;s<8;s++){int I=i+(s&1),J=j+(s>>1&1),Q=q+(s>>2);float w=(s&1?a:1-a)*(s&2?b:1-b)*(s&4?c:1-c);int o=((Q*N+J)*N+I)*4;for(int m=0;m<4;m++){sk[m]+=SK[o+m]*w;bo[m]+=BO[o+m]*w;}} }
static V amb(V p,V n){ V E=v(SKA[0]+SKA[7]*n.y,SKA[1]+SKA[8]*n.y,SKA[2]+SKA[9]*n.y); float l=E.x*.3f+E.y*.59f+E.z*.11f; if(!haveVol)return mul(E,.45f); float s[4],b[4]; smp(add(p,mul(n,1.2f)),s,b); float f=fmaxf(0,s[0]+s[1]*n.x+s[2]*n.y+s[3]*n.z)/l; return add(mul(E,f),mul(v(b[0],b[1],b[2]),fmaxf(.3f,1+b[3]*n.y))); }
// light arriving at p from direction d: skyOnly part separate
static V trace(V p,V d,unsigned*s,V*skyL){ struct RTCRayHit r __attribute__((aligned(16)));memset(&r,0,sizeof r);r.ray.org_x=p.x;r.ray.org_y=p.y;r.ray.org_z=p.z;r.ray.dir_x=d.x;r.ray.dir_y=d.y;r.ray.dir_z=d.z;r.ray.tnear=.01f;r.ray.tfar=700;r.ray.mask=-1;r.hit.geomID=-1;r.hit.instID[0]=-1;rtcIntersect1(SC,&r,0);
  float T=r.hit.geomID==(unsigned)-1?1e9f:r.ray.tfar,th; float thr=-logf(fmaxf(1e-6f,rf(s))); crowns(p,d,T,thr,&th); *skyL=v(0,0,0);
  if(th>=0){ V q=add(p,mul(d,th)); float vis=sunv(q); V a=amb(q,v(0,1,0)); V L=add(mul(ES,vis*.38f),mul(a,.75f)); return mulv(L,mul(v(.17f,.135f,.045f),.3183f)); }
  if(T>1e8f){ if(d.y>-.02f)*skyL=sky(v(d.x,fabsf(d.y),d.z)); else *skyL=v(0,0,0); return d.y>-.02f?v(0,0,0):mul(v(.12f,.115f,.09f),.8f); }
  V n=norm(v(r.hit.Ng_x,r.hit.Ng_y,r.hit.Ng_z)); if(dot(n,d)>0)n=mul(n,-1); V q=add(add(p,mul(d,T)),mul(n,.03f)),al; if(r.hit.geomID==1){int i=(q.x+340)/1160*GN,j=(-q.z+340)/1160*GN;i=i<0?0:i>=GN?GN-1:i;j=j<0?0:j>=GN?GN-1:j;float*g=GA+(j*GN+i)*3;al=v(g[0],g[1],g[2]);}else{float*t=TR+r.hit.primID*3;al=v(t[0],t[1],t[2]);}
  float c=dot(n,SUN); V E=amb(q,n); if(c>0)E=add(E,mul(ES,c*sunv(q))); return mulv(E,mul(al,.3183f)); }
static int next; static pthread_mutex_t mu=PTHREAD_MUTEX_INITIALIZER; static float*SK2,*BO2; static int rowsN;
static void*work(void*_){ float*D=malloc(RAYS*12); for(int i=0;i<RAYS;i++){float z=1-(2*i+1.f)/RAYS,r=sqrtf(1-z*z),a=i*2.39996323f;D[i*3]=r*cosf(a);D[i*3+1]=z;D[i*3+2]=r*sinf(a);}
  for(;;){ pthread_mutex_lock(&mu);int j=next++;pthread_mutex_unlock(&mu); if(j>=rowsN)break; unsigned s=j*7919u+12345u;for(int q=0;q<8;q++)rn(&s);
    if(mode==0)for(int k=0;k<K;k++)for(int i=0;i<N;i++){ int o=(k*N+j)*N+i; if(!OK[o])continue; float x=-340+i*2.5f,n=-340+j*2.5f; V p=v(x,terr(x,n)+hz(k),-n); float a=rf(&s)*6.2831853f,ca=cosf(a),sa=sinf(a),t=rf(&s)*2/RAYS; double S0=0,S[3]={0},B[3]={0},By=0,Bl=0;
      for(int q=0;q<RAYS;q++){ float y=D[q*3+1]-t; if(y<-1)y+=2; float rr=sqrtf(fmaxf(0,1-y*y)),r0=sqrtf(fmaxf(1e-9f,1-D[q*3+1]*D[q*3+1])); V d=v((D[q*3]*ca-D[q*3+2]*sa)/r0*rr,y,(D[q*3]*sa+D[q*3+2]*ca)/r0*rr),sl; V L=trace(p,d,&s,&sl); float l=sl.x*.3f+sl.y*.59f+sl.z*.11f; S0+=l;S[0]+=l*d.x;S[1]+=l*d.y;S[2]+=l*d.z; B[0]+=L.x;B[1]+=L.y;B[2]+=L.z; float bl=L.x*.3f+L.y*.59f+L.z*.11f; Bl+=bl; By+=bl*d.y; }
      float w=12.566371f/RAYS; SK2[o*4]=S0*w*.25f; for(int c=0;c<3;c++)SK2[o*4+1+c]=S[c]*w*.5f,BO2[o*4+c]=B[c]*w*.25f; BO2[o*4+3]=Bl>1e-9?2*By/Bl:0; }
    else for(int i=0;i<rowsN;i++){ float x=-340+(i+.5f)*1160/rowsN,n=-340+(j+.5f)*1160/rowsN; if(OK[j*rowsN+i]==0){GM[j*rowsN+i]=-1;continue;} V p=v(x,terr(x,n)+.19f,-n); double E=0; float a=rf(&s)*6.28f; int M=RAYS; for(int q=0;q<M;q++){ float u=(q+rf(&s))/M,r=sqrtf(u),f=a+q*2.39996323f; V d=v(r*cosf(f),sqrtf(1-u),r*sinf(f)); struct RTCRay R __attribute__((aligned(16))); if(occl(p,d,300))continue; float th; float T=expf(-crowns(p,d,300,1e9f,&th)); V L=sky(d); E+=T*(L.x*.3f+L.y*.59f+L.z*.11f); } GM[j*rowsN+i]=E*3.14159265f/M; } }
  return 0;}
static void run(){ next=0; pthread_t t[4]; for(int i=0;i<4;i++)pthread_create(t+i,0,work,0); for(int i=0;i<4;i++)pthread_join(t[i],0); }
static void*rd(const char*f,long*n){FILE*h=fopen(f,"rb");if(!h){perror(f);exit(1);}fseek(h,0,2);*n=ftell(h);rewind(h);void*p=malloc(*n);if(fread(p,1,*n,h)!=*n)exit(2);fclose(h);return p;}
static void wr(const char*f,void*p,long n){FILE*h=fopen(f,"wb");fwrite(p,1,n,h);fclose(h);}
int main(int c,char**a){ RAYS=atoi(a[1]); int it=atoi(a[2]),gn=atoi(a[3]),gr=atoi(a[4]); long n; float*t=rd("tris.bin",&n); NT=n/48; TH=rd("terr.f32",&n); GA=rd("galb.f32",&n); GN=sqrt(n/12); ENV=rd("env.f32",&n); EW=1024;EH=512; TC=rd("trees.f32",&n); NTR=n/28; float*sk=rd("ska.f32",&n); memcpy(SKA,sk,40); SUN=v(cosf(.868f)*cosf(.227f),sinf(.227f),sinf(.868f)*cosf(.227f));
  RTCDevice dv=rtcNewDevice(0); SC=rtcNewScene(dv); rtcSetSceneBuildQuality(SC,RTC_BUILD_QUALITY_MEDIUM); RTCGeometry g=rtcNewGeometry(dv,RTC_GEOMETRY_TYPE_TRIANGLE); float*vb=rtcSetNewGeometryBuffer(g,RTC_BUFFER_TYPE_VERTEX,0,RTC_FORMAT_FLOAT3,12,NT*3L); unsigned*ib=rtcSetNewGeometryBuffer(g,RTC_BUFFER_TYPE_INDEX,0,RTC_FORMAT_UINT3,12,NT); TR=malloc(NT*12L); for(long i=0;i<NT;i++){memcpy(vb+i*9,t+i*12,36);memcpy(TR+i*3,t+i*12+9,12);for(int k=0;k<3;k++)ib[i*3+k]=i*3+k;} free(t); rtcCommitGeometry(g); rtcAttachGeometryByID(SC,g,0);
  g=rtcNewGeometry(dv,RTC_GEOMETRY_TYPE_TRIANGLE); vb=rtcSetNewGeometryBuffer(g,RTC_BUFFER_TYPE_VERTEX,0,RTC_FORMAT_FLOAT3,12,N*N); ib=rtcSetNewGeometryBuffer(g,RTC_BUFFER_TYPE_INDEX,0,RTC_FORMAT_UINT3,12,(N-1)*(N-1)*2); for(int j=0;j<N;j++)for(int i=0;i<N;i++){float*p=vb+(j*N+i)*3;p[0]=-340+i*2.5f;p[1]=TH[j*N+i];p[2]=340-j*2.5f;} for(int j=0;j<N-1;j++)for(int i=0;i<N-1;i++){unsigned*q=ib+(j*(N-1)+i)*6,o=j*N+i;q[0]=o;q[1]=o+1;q[2]=o+N;q[3]=o+1;q[4]=o+N+1;q[5]=o+N;} rtcCommitGeometry(g); rtcAttachGeometryByID(SC,g,1); rtcCommitScene(SC); printf("scene ok %d err %d\n",NT,rtcGetDeviceError(dv));
  CI=calloc(CN*CN+1,4); for(int pass=0;pass<2;pass++){ if(pass){int s=0;for(int i=0;i<=CN*CN;i++){int q=CI[i];CI[i]=s;s+=q;}CL=malloc(s*4+4);} int*fill=pass?calloc(CN*CN,4):0; for(int k=0;k<NTR;k++){float*T=TC+k*7;for(int z=floorf((T[2]-T[5]-G0)/CS);z<=floorf((T[2]+T[5]-G0)/CS);z++)for(int x=floorf((T[0]-T[3]-G0)/CS);x<=floorf((T[0]+T[3]-G0)/CS);x++)if(x>=0&&z>=0&&x<CN&&z<CN){int q=z*CN+x;if(pass)CL[CI[q]+fill[q]++]=k;else CI[q]++;}} }
  long M=(long)N*N*K; OK=rd("ok3.u8",&n); SK=calloc(M*4,4);BO=calloc(M*4,4);SK2=calloc(M*4,4);BO2=calloc(M*4,4); rowsN=N; int*near=malloc(M*4);
  for(int i=0;i<it;i++){ mode=0; run(); unsigned char*f=malloc(M),*f2=malloc(M); long bad=0; for(long o=0;o<M;o++){f[o]=OK[o]&&SK2[o*4]>.004f;bad+=OK[o]&&!f[o];} printf("closed-in probes %ld\n",bad); for(int e=0;e<40;e++){int ch=0;memcpy(f2,f,M);for(int k=0;k<K;k++)for(int y=0;y<N;y++)for(int x=0;x<N;x++){long o=(k*(long)N+y)*N+x;if(f[o])continue;float S[4]={0},B[4]={0},w=0;for(int dy=-1;dy<2;dy++)for(int dx=-1;dx<2;dx++){int X=x+dx,Y=y+dy;if(X<0||Y<0||X>=N||Y>=N)continue;long q=(k*(long)N+Y)*N+X;if(!f[q])continue;float ww=dx&&dy?.7f:1;w+=ww;for(int m=0;m<4;m++)S[m]+=SK2[q*4+m]*ww,B[m]+=BO2[q*4+m]*ww;}if(w>0){ch=1;f2[o]=1;for(int m=0;m<4;m++)SK2[o*4+m]=S[m]/w,BO2[o*4+m]=B[m]/w;}}unsigned char*t_=f;f=f2;f2=t_;if(!ch)break;} memcpy(SK,SK2,M*16);memcpy(BO,BO2,M*16);haveVol=1; printf("bounce %d done\n",i+1);fflush(stdout); }
  wr("sk.f32",SK,M*16);wr("bo.f32",BO,M*16); if(gn){OK=rd("ok2.u8",&n);mode=1;rowsN=gn;RAYS=gr;GM=malloc(gn*(long)gn*4);run();wr("gm.f32",GM,gn*(long)gn*4);} return 0; }
