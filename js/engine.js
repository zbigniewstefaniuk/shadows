'use strict';
/* =====================================================================================
   WebGL2 engine v2
   1. EVAL  : one fragment per particle computes where it is at a given time (transitions,
              fractal curl-noise flow, and whether the "car" is going fast enough for it to
              fall off — then it streams away on the wind and through the flow field).
              Evaluated at two instants per segment → true per-particle velocity.
   2. DRAW  : every particle is a capsule stretched from its old to its new screen position
              (camera motion included) = real motion blur; width grows with depth of field;
              colour shifts with speed. Additive HDR.
   3. POST  : bloom, Color Vibrance (colourise by luminance + vibrance), filmic tone map, grain.
   ===================================================================================== */
const GLSL_NOISE = `
vec3 mod289(vec3 x){return x-floor(x*(1.0/289.0))*289.0;}
vec4 mod289(vec4 x){return x-floor(x*(1.0/289.0))*289.0;}
vec4 permute(vec4 x){return mod289(((x*34.0)+10.0)*x);}
vec4 taylorInvSqrt(vec4 r){return 1.79284291400159-0.85373472095314*r;}
// 3D simplex noise with analytic gradient (Gustavson / Ashima); returns (gradient, value)
vec4 snoiseGrad(vec3 v){
  const vec2 C=vec2(1.0/6.0,1.0/3.0); const vec4 D=vec4(0.0,0.5,1.0,2.0);
  vec3 i=floor(v+dot(v,C.yyy)); vec3 x0=v-i+dot(i,C.xxx);
  vec3 g=step(x0.yzx,x0.xyz); vec3 l=1.0-g; vec3 i1=min(g.xyz,l.zxy); vec3 i2=max(g.xyz,l.zxy);
  vec3 x1=x0-i1+C.xxx; vec3 x2=x0-i2+C.yyy; vec3 x3=x0-D.yyy;
  i=mod289(i);
  vec4 p=permute(permute(permute(i.z+vec4(0.0,i1.z,i2.z,1.0))+i.y+vec4(0.0,i1.y,i2.y,1.0))+i.x+vec4(0.0,i1.x,i2.x,1.0));
  float n_=0.142857142857; vec3 ns=n_*D.wyz-D.xzx;
  vec4 j=p-49.0*floor(p*ns.z*ns.z); vec4 x_=floor(j*ns.z); vec4 y_=floor(j-7.0*x_);
  vec4 x=x_*ns.x+ns.yyyy; vec4 y=y_*ns.x+ns.yyyy; vec4 h=1.0-abs(x)-abs(y);
  vec4 b0=vec4(x.xy,y.xy); vec4 b1=vec4(x.zw,y.zw); vec4 s0=floor(b0)*2.0+1.0; vec4 s1=floor(b1)*2.0+1.0; vec4 sh=-step(h,vec4(0.0));
  vec4 a0=b0.xzyw+s0.xzyw*sh.xxyy; vec4 a1=b1.xzyw+s1.xzyw*sh.zzww;
  vec3 p0=vec3(a0.xy,h.x); vec3 p1=vec3(a0.zw,h.y); vec3 p2=vec3(a1.xy,h.z); vec3 p3=vec3(a1.zw,h.w);
  vec4 nm=taylorInvSqrt(vec4(dot(p0,p0),dot(p1,p1),dot(p2,p2),dot(p3,p3))); p0*=nm.x; p1*=nm.y; p2*=nm.z; p3*=nm.w;
  vec4 m=max(0.5-vec4(dot(x0,x0),dot(x1,x1),dot(x2,x2),dot(x3,x3)),0.0); vec4 m2=m*m; vec4 m3=m2*m; vec4 m4=m2*m2;
  vec4 pdx=vec4(dot(p0,x0),dot(p1,x1),dot(p2,x2),dot(p3,x3));
  vec3 gr=-8.0*(m3.x*pdx.x*x0+m3.y*pdx.y*x1+m3.z*pdx.z*x2+m3.w*pdx.w*x3)+m4.x*p0+m4.y*p1+m4.z*p2+m4.w*p3;
  return vec4(105.0*gr,105.0*dot(m4,pdx));
}`;
const VS_TRI = `#version 300 es
out vec2 vUv; void main(){ vec2 p=vec2((gl_VertexID<<1)&2, gl_VertexID&2); vUv=p; gl_Position=vec4(p*2.0-1.0,0.0,1.0); }`;
const FS_EVAL = `#version 300 es
precision highp float; precision highp int; precision highp sampler2D;
uniform sampler2D uPA,uCA,uPB,uCB,uVA,uVB,uDet;
uniform float uMix,uStagger,uBurst,uTurb,uSwirl,uLift,uCollapse,uW,uT,uGlow,uRing,uRingR,uGA,uGB,uBg,uMono,uGain;
uniform vec3 uC,uTint,uAcc;
uniform float uThr,uGrip,uLife,uDrag,uWind,uReform,uNS,uNT,uEvo,uHMax,uDetL;
uniform int uOct,uMode,uDetN;
uniform sampler2D uMaskA,uMaskB; uniform vec2 uZsA,uZsB; uniform vec3 uEye; uniform float uDref;
uniform float uMaskOcc;   // 1 = 2.5D mask occlusion (only when depth compositing is off)
layout(location=0) out vec4 oP;   // xyz + (alpha + 4 * flags): flag 1 = rests on the image surface (writes front depth), 2 = can be hidden behind it
layout(location=1) out vec4 oC;
float hh(float n){ return fract(sin(n)*43758.5453123); }
vec3 rotY(vec3 p,float a){ float c=cos(a),s=sin(a); return vec3(c*p.x+s*p.z,p.y,-s*p.x+c*p.z); }
// 2.5D occlusion: how visible a background (clean-plate) particle at rest position q stays past the cut-out subject (mask M tested at its two depth planes)
float occl(vec3 q,sampler2D M,vec2 zs){ float vis=1.0;
  for(int j=0;j<2;j++){ float z=j==0?zs.x:zs.y, dz=q.z-uEye.z; if(abs(dz)<1e-4) continue; float t=(z-uEye.z)/dz; if(t<=0.0||t>=1.0) continue;
    vec2 xy=(uEye.xy+(q.xy-uEye.xy)*t)*uDref/(uDref-z), uv=vec2((xy.x/0.75+1.0)*0.5,(1.0-xy.y)*0.5);
    if(uv.x>0.0&&uv.x<1.0&&uv.y>0.0&&uv.y<1.0) vis=min(vis,1.0-textureLod(M,uv,0.0).r); }
  return vis; }
${GLSL_NOISE}
// divergence-free fractal flow: cross product of two fBm gradient fields (no sinks, no clumping)
vec3 curl(vec3 p,int oct){
  vec3 g1=vec3(0.0),g2=vec3(0.0); float a=1.0,f=1.0;
  for(int o=0;o<4;o++){ if(o>=oct) break; g1+=a*snoiseGrad(p*f).xyz; g2+=a*snoiseGrad(p*f+vec3(19.1,-7.3,31.7)).xyz; a*=0.45; f*=2.03; }
  vec3 c=cross(g1,g2)*0.12; return c*(1.5/(1.0+length(c)));   // soft limit: no particle gets flung across the frame
}
// direction of the slipstream in subject space (the wind the "car" feels)
vec3 windDir(vec3 q){
  if(uMode==0) return vec3(0.0,0.0,-1.0);
  if(uMode==1) return vec3(-1.0,0.0,0.0);
  if(uMode==2) return vec3(1.0,0.0,0.0);
  if(uMode==3) return vec3(0.0,1.0,0.0);
  vec2 r=q.xz; float l=max(length(r),0.2); vec2 tg=vec2(-r.y,r.x)/l;
  return normalize(vec3(tg.x,0.0,tg.y)+vec3(r.x/l*0.1,(q.y>0.0?1.0:-1.0)*0.38,r.y/l*0.1));
}
vec3 vel(vec3 q,float e,float tn){
  float cu=1.0-exp(-uDrag*e);   // a falling particle starts at the car's speed and is caught by the air
  return windDir(q)*uWind*cu+curl(q*uNS+vec3(0.0,0.0,tn*uEvo),uOct)*uNT*(0.35+0.65*cu)*(0.5+0.22*uWind);
}
vec3 flight(vec3 p0,float ec,float tb){   // RK2 through the flow field
  float h=ec/5.0; vec3 off=vec3(0.0);
  for(int j=0;j<5;j++){ float e=float(j)*h; vec3 v1=vel(p0+off,e,tb+e); vec3 v2=vel(p0+off+0.5*h*v1,e+0.5*h,tb+e+0.5*h); off+=h*v2; }
  return off;
}
// a video target stores (u, v) and 2+aspect; its colour comes from the live frame, with a gentle relief from brightness
void unpack(inout vec4 P,inout vec3 c,sampler2D vid){
 if(P.w>9.5){ float asp=P.w-10.0; vec2 uv=P.xy,vu=uv;   // RGB-D stacked video: colour top half, AI depth bottom half
  if(asp>0.75) vu.x=0.5+(uv.x-0.5)*0.75/asp; else vu.y=0.5+(uv.y-0.5)*asp/0.75;
  float y=clamp(vu.y,0.002,0.998)*0.5;
  c=texture(vid,vec2(vu.x,y)).rgb; float d=texture(vid,vec2(vu.x,0.5+y)).r;
  P=vec4((uv.x*2.0-1.0)*0.75,1.0-2.0*uv.y,(d-0.45)*0.6,1.0); }
 else if(P.w>1.5){ float asp=P.w-2.0; vec2 uv=P.xy,vu=uv;   // plain video: depth from luminance
  if(asp>0.75) vu.x=0.5+(uv.x-0.5)*0.75/asp; else vu.y=0.5+(uv.y-0.5)*asp/0.75;
  c=texture(vid,vu).rgb; float l=dot(c,vec3(0.3,0.59,0.11));
  P=vec4((uv.x*2.0-1.0)*0.75,1.0-2.0*uv.y,(l-0.4)*0.3,1.0); } }
void main(){
  ivec2 tc=ivec2(gl_FragCoord.xy); int i=tc.y*1024+tc.x;
  vec4 A=texelFetch(uPA,tc,0),B=texelFetch(uPB,tc,0),CA=texelFetch(uCA,tc,0),CB=texelFetch(uCB,tc,0);
  vec3 ca=CA.rgb,cb=CB.rgb; unpack(A,ca,uVA); unpack(B,cb,uVB);
  float fa=clamp((A.w-0.25)/0.75,0.0,1.0), fb=clamp((B.w-0.25)/0.75,0.0,1.0);
  float va=fa<0.98&&uMaskOcc>0.5?mix(occl(A.xyz,uMaskA,uZsA),1.0,fa):1.0, vb=fb<0.98&&uMaskOcc>0.5?mix(occl(B.xyz,uMaskB,uZsB),1.0,fb):1.0;
  float fi=float(i),r1=hh(fi*0.1031+1.7),r2=hh(fi*0.1173+3.1),r3=hh(fi*0.1379+5.3),r4=hh(fi*0.1559+7.9),r5=hh(fi*0.1733+9.1),r6=hh(fi*0.1913+11.3);
  // fractal noise maps make every transition sweep through the image in organic waves instead of random speckle
  float nA=clamp(0.5+0.9*snoiseGrad(A.xyz*1.1+vec3(3.1,1.7,0.0)).w,0.0,1.0);
  float m=clamp((uMix-clamp(0.8*nA+0.2*r1,0.0,1.0)*uStagger)/max(1.0-uStagger,0.001),0.0,1.0); m=m*m*(3.0-2.0*m);
  float vis=mix(va,vb,m);
  vec3 p=mix(A.xyz,B.xyz,m),col=mix(ca,cb,m); float flag=mix(A.w,B.w,m); vec3 base=p;
  float nB=clamp(0.5+0.9*snoiseGrad(base*0.7+vec3(-5.3,2.9,1.3)).w,0.0,1.0);
  vec3 rd=normalize(p-uC+(vec3(r2,r3,r4)-0.5)*0.9+vec3(0.0,0.0,0.001));
  vec3 rb=normalize(vec3(rd.xy,rd.z*0.35-0.18));   // the burst opens across the frame and into depth, never into the lens
  float bd=uBurst*(0.35+1.65*r4*r4); p+=rb*bd;
  float burstFade=1.0/(1.0+0.9*bd*bd);              // debris loses energy the further it flies: a bright core, fading sparks
  // coherent flow: neighbours move together (the image warps like smoke), only the distance varies per particle
  if(uTurb>0.0005) p+=curl(base*uNS*0.8+vec3(0.0,0.0,uW*uEvo),min(uOct,2))*uTurb*(0.35+1.3*nB*nB+0.15*r2);
  float sw=uSwirl*(0.35+1.1*nB+0.1*r3)/(1.0+0.35*dot(p.xz-uC.xz,p.xz-uC.xz)); p=rotY(p-uC,sw)+uC;
  p.y+=uLift*(0.25+1.2*nA+0.2*r1); p.xz+=(vec2(nB,r3)-0.5)*uLift*0.9;
  p=mix(p,uC+(vec3(r2,r3,r4)-0.5)*0.03,uCollapse*(0.82+0.18*r2));
  float mov=length(p-base);   // how far transitions, flow and bursts have carried it off its place in the image
  bool settled=4.0*m*(1.0-m)<0.3||distance(A.xyz,B.xyz)<0.05;
  float ring=0.0;
  if(r2<0.07&&uRing>0.002){ float a=r1*6.2832,rr=uRingR*(0.9+0.2*r3);
    vec3 rp=uC+vec3(cos(a)*rr,(r4-0.5)*0.02*rr+sin(a)*rr*0.55,sin(a)*rr*0.83);
    p=mix(p,rp,clamp(uRing*1.5,0.0,1.0)); ring=uRing; }
  // ---- speed: once the car goes faster than this particle's grip, it falls off ----
  float alpha=1.0,torn=0.0;
  float expo=1.0+0.3*(smoothstep(0.25,1.2,length(base.xy))-0.5)+0.15*dot(normalize(base-uC+vec3(0.0,0.0,0.0001)),-windDir(base));
  float h=uThr*(1.0+uGrip*(2.0*r5-1.0))/max(expo,0.4);
  if(h<uHMax){
    float lv=h/uHMax*(uDetL-1.0); int l0=int(floor(lv)); float fl=lv-float(l0); int l1=min(l0+1,int(uDetL)-1);
    int n=clamp(int(floor(uT*60.0+0.0001)),0,uDetN-1);
    vec2 d0=texelFetch(uDet,ivec2(n,l0),0).xy,d1=texelFetch(uDet,ivec2(n,l1),0).xy;
    vec2 ud=(d0.x>=0.0&&d1.x>=0.0&&abs(d0.x-d1.x)<0.75)?mix(d0,d1,fl):(fl<0.5?d0:d1);
    if(ud.x>=0.0&&uW>=ud.x){
      torn=1.0;
      float e=uW-ud.x,life=uLife*(0.6+0.8*r6),cyc=floor(e/life),lastC=floor(max(ud.y-ud.x,0.0)/life);
      if(cyc>lastC){ float k=clamp((e-(lastC+1.0)*life)/uReform,0.0,1.0); k=k*k*(3.0-2.0*k); alpha*=k; p+=(1.0-k)*(1.0-k)*rd*0.25; }   // re-materialise
      else { float ec=e-cyc*life; p+=flight(p,ec,uW-ec); if(cyc>0.5) alpha*=smoothstep(0.0,0.15,ec); alpha*=1.0-smoothstep(0.55*life,life,ec); }
    }
  }
  float smul=mix(CA.a,CB.a,m)*4.0, glow=uGlow*(0.6+0.8*r4);
  alpha*=burstFade;
  float dustW=smoothstep(1.6,2.2,smul)*step(0.99,flag); alpha*=mix(1.0,0.18+2.2*pow(r6,6.0),dustW);   // dust: mostly dim with a few bright sparks, not TV static
  vec3 lin=pow(max(col,vec3(0.0)),vec3(2.2)); float l=dot(lin,vec3(0.2126,0.7152,0.0722));
  float red=clamp((col.r-max(col.g,col.b))*2.2,0.0,1.0);
  lin=mix(lin,mix(vec3(l),lin,red),uMono)*uTint*mix(uGA,uGB,m);
  lin=mix(lin,vec3(1.0,0.92,0.86)*max(l,0.25),clamp(glow*0.3,0.0,0.5));
  if(r1>0.95) lin=mix(lin,uAcc*1.4,clamp(glow*0.9,0.0,1.0));
  lin=mix(lin,mix(vec3(1.0,0.95,0.9)*1.1,uAcc*1.2,step(0.6,r3)),ring);
  oC=vec4(lin*mix(uBg,1.0,clamp((flag-0.25)/0.75,0.0,1.0))*vis*uGain*(1.0+1.3*glow*(1.0-0.8*ring)),smul*(1.0+0.7*glow*(1.0-ring))*(0.8+0.4*r3));
  // depth compositing: resting image particles form the front surface; burst sparks and the shockwave ring always glow
  float solid=(settled&&mov<0.05&&torn<0.5&&dustW<0.5&&ring<0.002&&alpha>0.5)?1.0:0.0, tested=(bd<0.05&&ring<0.002)?1.0:0.0;
  oP=vec4(p,clamp(alpha,0.0,3.9)+4.0*(solid+2.0*tested));
}`;
/* shared: project a particle at two instants and emit a capsule between them */
const GLSL_EMIT = `
uniform mat4 uVP1,uVP0; uniform vec2 uRes; uniform float uPx,uFocus,uAper,uMaxLen,uFog;
out vec2 vL; out float vHL; out float vR; out vec3 vCol; out float vD; flat out float vOcc;
float gOcc=1.0;   // 1 = this particle fades when it is behind the front surface (set before emit)
float hh(float n){ return fract(sin(n)*43758.5453123); }
void hide(){ gl_Position=vec4(2.0,2.0,2.0,1.0); vCol=vec3(0.0); vL=vec2(0.0); vHL=0.0; vR=1.0; vD=0.0; vOcc=0.0; }
void emit(vec3 p1,vec3 p0,float rad,vec3 col){
  vec4 c1=uVP1*vec4(p1,1.0),c0=uVP0*vec4(p0,1.0);
  if(c1.w<0.06||c0.w<0.06){ hide(); return; }
  vD=c1.w; vOcc=gOcc;
  vec2 s1=(c1.xy/c1.w*0.5+0.5)*uRes,s0=(c0.xy/c0.w*0.5+0.5)*uRes, dv=s1-s0; float L=length(dv);
  vec2 u=L>0.001?dv/L:vec2(1.0,0.0),n=vec2(-u.y,u.x);
  if(L>uMaxLen){ L=uMaxLen; s0=s1-u*L; }
  float d=c1.w,rb=rad*uPx/d,coc=0.5*uAper*uPx*abs(d-uFocus)/d,r=clamp(rb+coc,0.5,90.0);
  float energy=rb*rb/(r*r+r*L);   // the same light, spread over the blurred capsule
  float fog=mix(1.0,exp(-max(d-uFocus,0.0)*0.45),uFog)*smoothstep(0.25,0.9,d);   // nothing smears across the lens
  vCol=col*energy*fog;
  if(dot(vCol,vec3(1.0))<1e-5){ hide(); return; }
  float sx=(gl_VertexID&1)==0?-1.0:1.0,sy=(gl_VertexID&2)==0?-1.0:1.0;
  vec2 loc=vec2(sx*(0.5*L+r),sy*r),sp=0.5*(s0+s1)+u*loc.x+n*loc.y;
  vL=loc; vHL=0.5*L; vR=r; gl_Position=vec4(sp/uRes*2.0-1.0,0.0,1.0);
}`;
const VS_DRAW = `#version 300 es
precision highp float; precision highp int; precision highp sampler2D;
uniform sampler2D uP1,uP0,uC1; uniform float uSize,uInvDt,uSpdLo,uSpdHi,uSpdAmt,uWt; uniform vec3 uSpdCol;
${GLSL_EMIT}
void main(){
  int i=gl_InstanceID; ivec2 tc=ivec2(i&1023,i>>10);
  vec4 P1=texelFetch(uP1,tc,0),P0=texelFetch(uP0,tc,0),C=texelFetch(uC1,tc,0);
  float f1=floor(P1.w*0.25),f0=floor(P0.w*0.25);   // w = alpha + 4 * flags
  float a=(P1.w-4.0*f1)*step(0.002,P0.w-4.0*f0); if(a<0.002){ hide(); return; }
  gOcc=f1>=2.0?1.0:0.0;
  float spd=length(P1.xyz-P0.xyz)*uInvDt;
  vec3 col=C.rgb; float l=dot(col,vec3(0.2126,0.7152,0.0722));
  float k=smoothstep(uSpdLo,uSpdHi,spd)*uSpdAmt;
  col=mix(col,uSpdCol*(l*1.7+0.05),k);                                            // colour by speed
  col=mix(col,vec3(l*1.4+0.04),smoothstep(uSpdHi*1.6,uSpdHi*4.5,spd)*0.5*uSpdAmt);  // fastest particles burn white-hot
  emit(P1.xyz,P0.xyz,0.5*uSize*C.a,col*a*uWt);
}`;
const VS_STAR = `#version 300 es
precision highp float;
uniform vec3 uR1,uR0,uAcc; uniform float uY1,uY0,uBox,uI,uSR;
${GLSL_EMIT}
vec3 rotY(vec3 p,float a){ float c=cos(a),s=sin(a); return vec3(c*p.x+s*p.z,p.y,-s*p.x+c*p.z); }
vec3 st(vec3 pw,vec3 R,float y){ vec3 r=mod(pw-R+0.5*uBox,uBox)-0.5*uBox; return rotY(r,-y); }
void main(){
  float fi=float(gl_InstanceID); vec3 pw=vec3(hh(fi*0.71+1.0),hh(fi*0.37+2.0),hh(fi*0.53+3.0))*uBox;
  vec3 p1=st(pw,uR1,uY1),p0=st(pw,uR0,uY0);
  if(distance(p1,p0)>uBox*0.3){ hide(); return; }
  float near=smoothstep(1.3,2.6,length(p1*vec3(1.0,0.75,1.0))), b=0.5+hh(fi*0.29+5.0);
  vec3 col=mix(vec3(0.75,0.8,0.95),uAcc,step(0.93,hh(fi*0.83+6.0)))*uI*near;
  emit(p1,p0,uSR*b,col);
}`;
const FS_STREAK = `#version 300 es
precision highp float; precision highp sampler2D; in vec2 vL; in float vHL; in float vR; in vec3 vCol; in float vD; flat in float vOcc; out vec4 o;
uniform sampler2D uFront; uniform vec2 uRes; uniform vec4 uOccP;   // depth compositing: on, depth range, eps, softness
void main(){ float ax=max(abs(vL.x)-vHL,0.0); float d2=(ax*ax+vL.y*vL.y)/(vR*vR); if(d2>1.0) discard;
  float k=1.0;
  if(uOccP.x>0.5&&vOcc>0.5){ float zf=texture(uFront,gl_FragCoord.xy/uRes).r*uOccP.y; k=exp(-max(vD-zf-uOccP.z,0.0)/uOccP.w); if(k<0.003) discard; }   // behind the subject's front surface: fade out
  o=vec4(vCol*exp(-d2*3.2)*k,1.0); }`;
/* depth compositing, pass 1: resting image particles splat round dots into a half-resolution depth buffer = the front surface */
const VS_DEPTH = `#version 300 es
precision highp float; precision highp int; precision highp sampler2D;
uniform sampler2D uP1,uC1; uniform mat4 uVP1; uniform vec2 uRes; uniform float uPx,uSize,uFar;
out vec2 vQ;
void main(){
  int i=gl_InstanceID; ivec2 tc=ivec2(i&1023,i>>10);
  vec4 P=texelFetch(uP1,tc,0),c=uVP1*vec4(P.xyz,1.0);
  if(mod(floor(P.w*0.25),2.0)<0.5||c.w<0.06){ gl_Position=vec4(2.0,2.0,2.0,1.0); vQ=vec2(0.0); return; }
  float r=max(0.5*uSize*texelFetch(uC1,tc,0).a*uPx/c.w*1.25,0.75);   // a touch larger than the particle: a closed surface
  vQ=vec2((gl_VertexID&1)==0?-1.0:1.0,(gl_VertexID&2)==0?-1.0:1.0);
  vec2 s=(c.xy/c.w*0.5+0.5)*uRes+vQ*r;
  gl_Position=vec4(s/uRes*2.0-1.0,clamp(c.w/uFar,0.0,1.0)*2.0-1.0,1.0);   // linear view depth
}`;
const FS_DEPTH = `#version 300 es
precision highp float; in vec2 vQ; void main(){ if(dot(vQ,vQ)>1.0) discard; }`;
/* pass 2: closing (3x3 min, then 3x3 max) fills pinholes between particles without growing the silhouette */
const FS_CLOSE = `#version 300 es
precision highp float; precision highp sampler2D; uniform sampler2D uSrc; uniform float uMax;
void main(){ ivec2 p=ivec2(gl_FragCoord.xy),e=textureSize(uSrc,0)-1; float m=texelFetch(uSrc,p,0).r;
  for(int y=-1;y<=1;y++) for(int x=-1;x<=1;x++){ float v=texelFetch(uSrc,clamp(p+ivec2(x,y),ivec2(0),e),0).r; m=uMax>0.5?max(m,v):min(m,v); }
  gl_FragDepth=m; }`;
const FS_DOWN = `#version 300 es
precision highp float; uniform sampler2D uT; uniform vec2 uTx; uniform float uThr; in vec2 vUv; out vec4 o;
void main(){ vec3 c=texture(uT,vUv).rgb*4.0+texture(uT,vUv+uTx*vec2(-1,-1)).rgb+texture(uT,vUv+uTx*vec2(1,-1)).rgb+texture(uT,vUv+uTx*vec2(-1,1)).rgb+texture(uT,vUv+uTx*vec2(1,1)).rgb; c/=8.0;
  if(uThr>0.0){ float b=max(c.r,max(c.g,c.b)); c*=max(b-uThr,0.0)/max(b,0.0001); } o=vec4(c,1.0); }`;
const FS_UP = `#version 300 es
precision highp float; uniform sampler2D uT; uniform vec2 uTx; in vec2 vUv; out vec4 o;
void main(){ vec2 t=uTx; vec3 c=texture(uT,vUv+vec2(-2.0*t.x,0.0)).rgb+texture(uT,vUv+vec2(2.0*t.x,0.0)).rgb+texture(uT,vUv+vec2(0.0,-2.0*t.y)).rgb+texture(uT,vUv+vec2(0.0,2.0*t.y)).rgb;
  c+=(texture(uT,vUv+vec2(-t.x,t.y)).rgb+texture(uT,vUv+vec2(t.x,t.y)).rgb+texture(uT,vUv+vec2(-t.x,-t.y)).rgb+texture(uT,vUv+vec2(t.x,-t.y)).rgb)*2.0; o=vec4(c/12.0,1.0); }`;
const FS_COMP = `#version 300 es
precision highp float; uniform sampler2D uH,uB; uniform float uBI,uEx,uGrain,uT,uFade,uFlash,uAsp,uCVB,uVib,uHot; uniform vec2 uCore; uniform vec3 uAcc,uCV; in vec2 vUv; out vec4 o;
const vec3 LW=vec3(0.2126,0.7152,0.0722);
vec3 aces(vec3 x){ return clamp((x*(2.51*x+0.03))/(x*(2.43*x+0.59)+0.14),0.0,1.0); }
float h(vec2 p){ return fract(sin(dot(p,vec2(12.9898,78.233))+uT)*43758.5453); }
void main(){ vec2 d=vUv-0.5; vec3 c=texture(uH,vUv).rgb+texture(uB,vUv).rgb*uBI;
  vec2 q=(vUv-uCore)*vec2(uAsp,1.0);
  c+=uFlash*(vec3(1.0,0.95,0.9)*exp(-dot(q,q)*90.0)*1.8+mix(vec3(1.0,0.9,0.85),uAcc,0.35)*exp(-q.y*q.y*40000.0)*exp(-abs(q.x)*2.6)*0.9);
  // Color Vibrance: colourise by luminance (blacks stay black, highlights burn towards white), then boost muted colours most
  float l=dot(c,LW); vec3 tcv=uCV*(l/max(dot(uCV,LW),0.04))*smoothstep(0.002,0.06,l); tcv=mix(tcv,vec3(l),smoothstep(0.7,3.5,l)*uHot); c=mix(c,tcv,uCVB);
  c+=vec3(0.006,0.006,0.008)*smoothstep(0.9,0.0,length(d*vec2(1.0,0.7)));
  l=dot(c,LW); float mx=max(c.r,max(c.g,c.b)),mn=min(c.r,min(c.g,c.b)),sat=(mx-mn)/max(mx,1e-4);
  c=max(vec3(l)+(c-vec3(l))*(1.0+uVib*(1.0-sat)),0.0);
  c=aces(c*uEx); c=pow(c,vec3(1.0/2.2)); c*=mix(0.74,1.0,smoothstep(0.9,0.25,length(d*vec2(0.95,0.7)))); c+=(h(gl_FragCoord.xy)-0.5)*uGrain; o=vec4(c*uFade,1.0); }`;

function Engine(canvas) {
  const gl = canvas.getContext('webgl2', { antialias: false, preserveDrawingBuffer: true, alpha: false, powerPreference: 'high-performance' });
  if (!gl) throw new Error('This browser has no WebGL2.'); if (!gl.getExtension('EXT_color_buffer_float')) throw new Error('Float render targets are not supported.');
  gl.bindVertexArray(gl.createVertexArray());
  const prog = (vs, fs, name) => {
    const sh = (t, s) => { const o = gl.createShader(t); gl.shaderSource(o, s); gl.compileShader(o); if (!gl.getShaderParameter(o, gl.COMPILE_STATUS)) throw new Error(name + ': ' + gl.getShaderInfoLog(o)); return o; };
    const p = gl.createProgram(); gl.attachShader(p, sh(gl.VERTEX_SHADER, vs)); gl.attachShader(p, sh(gl.FRAGMENT_SHADER, fs)); gl.linkProgram(p); if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(name + ': ' + gl.getProgramInfoLog(p));
    const u = {}; return { p, u: n => (n in u ? u[n] : (u[n] = gl.getUniformLocation(p, n))) };
  };
  const P = { ev: prog(VS_TRI, FS_EVAL, 'eval'), dr: prog(VS_DRAW, FS_STREAK, 'draw'), st: prog(VS_STAR, FS_STREAK, 'stars'), down: prog(VS_TRI, FS_DOWN, 'down'), up: prog(VS_TRI, FS_UP, 'up'), comp: prog(VS_TRI, FS_COMP, 'comp'),
    zp: prog(VS_DEPTH, FS_DEPTH, 'front depth'), zc: prog(VS_TRI, FS_CLOSE, 'front depth closing') };
  const mkTex = (w, h, ifmt, fmt, type, data, filt) => { const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t); gl.texImage2D(gl.TEXTURE_2D, 0, ifmt, w, h, 0, fmt, type, data);
    [[gl.TEXTURE_MIN_FILTER, filt], [gl.TEXTURE_MAG_FILTER, filt], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]].forEach(([k, v]) => gl.texParameteri(gl.TEXTURE_2D, k, v)); return t; };
  const rt = (w, h) => { const t = mkTex(w, h, gl.RGBA16F, gl.RGBA, gl.HALF_FLOAT, null, gl.LINEAR), f = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, f); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0); gl.bindFramebuffer(gl.FRAMEBUFFER, null); return { t, f, w, h }; };
  const evalSet = () => {
    const p = mkTex(TW, TH, gl.RGBA32F, gl.RGBA, gl.FLOAT, null, gl.NEAREST), c = mkTex(TW, TH, gl.RGBA16F, gl.RGBA, gl.HALF_FLOAT, null, gl.NEAREST), f = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, f); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, p, 0); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT1, gl.TEXTURE_2D, c, 0);
    gl.drawBuffers([gl.COLOR_ATTACHMENT0, gl.COLOR_ATTACHMENT1]);
    if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) throw new Error('particle buffers are not supported on this GPU');
    gl.bindFramebuffer(gl.FRAMEBUFFER, null); return { p, c, f };
  };
  const ES = [evalSet(), evalSet()];
  const dummy = mkTex(1, 1, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([128, 128, 128, 255]), gl.LINEAR);
  gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
  const zeroMask = mkTex(1, 1, gl.R8, gl.RED, gl.UNSIGNED_BYTE, new Uint8Array([0]), gl.LINEAR);
  let W = 0, H = 0, hdr, chain = [], det = null, detStamp = null, detInfo = { N: 1, L: 1, HMAX: 1 };
  /* depth compositing: the front surface of the image particles, at half resolution (ping-pong for the closing filter) */
  const ZFAR = 64, OCC_EPS = .03;
  const depthRT = (w, h) => { const t = mkTex(w, h, gl.DEPTH_COMPONENT24, gl.DEPTH_COMPONENT, gl.UNSIGNED_INT, null, gl.NEAREST), f = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, f); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, t, 0); gl.drawBuffers([gl.NONE]); gl.readBuffer(gl.NONE);
    if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) throw new Error('depth buffers are not supported on this GPU');
    gl.bindFramebuffer(gl.FRAMEBUFFER, null); return { t, f, w, h }; };
  let zA = null, zB = null;
  const solidAmt = () => { const s = EDIT.fx.solid; return typeof s === 'number' ? s / 100 : 1; };
  /* front surface for one instant: eval set `cur` seen by camera c1 → zA */
  const frontDepth = (cur, c1, count) => {
    gl.bindFramebuffer(gl.FRAMEBUFFER, zA.f); gl.viewport(0, 0, zA.w, zA.h); gl.disable(gl.BLEND);
    gl.enable(gl.DEPTH_TEST); gl.depthMask(true); gl.depthFunc(gl.LESS); gl.clearDepth(1); gl.clear(gl.DEPTH_BUFFER_BIT);
    let pr = use(P.zp);
    bindT(pr, 'uP1', ES[cur].p, 0); bindT(pr, 'uC1', ES[cur].c, 1);
    gl.uniformMatrix4fv(pr.u('uVP1'), false, c1.VP); gl.uniform2f(pr.u('uRes'), zA.w, zA.h);
    f1(pr, [['uPx', c1.pxs * zA.h / H], ['uSize', 1.6 * Math.sqrt(3 / count) * EDIT.fx.size], ['uFar', ZFAR]]);
    gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, count);
    gl.depthFunc(gl.ALWAYS); pr = use(P.zc);   // closing: fill pinholes (min), then restore the silhouette (max)
    for (const [src, dst, mx] of [[zA, zB, 0], [zB, zA, 1]]) { gl.bindFramebuffer(gl.FRAMEBUFFER, dst.f); bindT(pr, 'uSrc', src.t, 0); gl.uniform1f(pr.u('uMax'), mx); gl.drawArrays(gl.TRIANGLES, 0, 3); }
    gl.depthFunc(gl.LESS); gl.disable(gl.DEPTH_TEST);
  };
  const occUniforms = (pr, on) => { bindT(pr, 'uFront', zA.t, 3); gl.uniform4f(pr.u('uOccP'), on ? 1 : 0, ZFAR, OCC_EPS, .05 / Math.max(solidAmt(), .05)); };
  const use = pr => { gl.useProgram(pr.p); return pr; }, bindT = (pr, n, t, u) => { gl.activeTexture(gl.TEXTURE0 + u); gl.bindTexture(gl.TEXTURE_2D, t); gl.uniform1i(pr.u(n), u); };
  const f1 = (pr, list) => list.forEach(([k, v]) => gl.uniform1f(pr.u(k), v));
  const camUniforms = (pr, c1, c0) => {
    gl.uniformMatrix4fv(pr.u('uVP1'), false, c1.VP); gl.uniformMatrix4fv(pr.u('uVP0'), false, c0.VP); gl.uniform2f(pr.u('uRes'), W, H);
    f1(pr, [['uPx', c1.pxs], ['uFocus', c1.dist - .2 + EDIT.fx.focus], ['uMaxLen', .3 * H], ['uFog', EDIT.fx.fog]]);
  };
  const E = {
    gl, get size() { return [W, H]; },
    setSize(w, h) { if (w === W && h === H) return; W = w; H = h; canvas.width = w; canvas.height = h; hdr = rt(w, h); chain = []; let cw = w, ch = h; for (let k = 0; k < 6; k++) { cw = Math.max(1, cw >> 1); ch = Math.max(1, ch >> 1); chain.push(rt(cw, ch)); }
      for (const z of [zA, zB]) if (z) { gl.deleteTexture(z.t); gl.deleteFramebuffer(z.f); }
      zA = depthRT(Math.max(1, w >> 1), Math.max(1, h >> 1)); zB = depthRT(zA.w, zA.h); },
    upload(T) {
      const g = { g: T.gain, video: T.video, p: mkTex(TW, TH, gl.RGBA32F, gl.RGBA, gl.FLOAT, T.pos, gl.NEAREST), c: mkTex(TW, TH, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, T.col, gl.NEAREST),
        mask: T.mask ? mkTex(T.maskW, T.maskH, gl.R8, gl.RED, gl.UNSIGNED_BYTE, T.mask, gl.LINEAR) : zeroMask, zs: T.zs || [0, 0] };
      if (g.video && !g.video.tex) g.video.tex = mkTex(1, 1, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([0, 0, 0, 255]), gl.LINEAR); return g;
    },
    free(g) { if (g) { gl.deleteTexture(g.p); gl.deleteTexture(g.c); if (g.mask && g.mask !== zeroMask) gl.deleteTexture(g.mask); } },
    updateVideo(g) { if (!g || !g.video || g.video.el.readyState < 2) return; gl.bindTexture(gl.TEXTURE_2D, g.video.tex); gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, g.video.el); },
    setDetach(D) {
      if (!D || D.stamp === detStamp) return; if (det) gl.deleteTexture(det);
      det = mkTex(D.N, D.L, gl.RG32F, gl.RG, gl.FLOAT, D.data, gl.NEAREST); detStamp = D.stamp; detInfo = D;
    },
    clear() { gl.bindFramebuffer(gl.FRAMEBUFFER, hdr.f); gl.viewport(0, 0, W, H); gl.clearColor(0, 0, 0, 1); gl.clear(gl.COLOR_BUFFER_BIT); },
    /* where every particle is at time S (state from stateAt) → eval set `slot` */
    evalAt(slot, S, A, B, count, t) {
      const fx = EDIT.fx, set = ES[slot], rows = Math.ceil(count / TW), pr = use(P.ev);
      gl.bindFramebuffer(gl.FRAMEBUFFER, set.f); gl.viewport(0, 0, TW, rows); gl.disable(gl.BLEND);
      bindT(pr, 'uPA', A.p, 0); bindT(pr, 'uCA', A.c, 1); bindT(pr, 'uPB', B.p, 2); bindT(pr, 'uCB', B.c, 3);
      bindT(pr, 'uVA', A.video ? A.video.tex : dummy, 4); bindT(pr, 'uVB', B.video ? B.video.tex : dummy, 5); bindT(pr, 'uDet', det || dummy, 6);
      bindT(pr, 'uMaskA', A.mask || zeroMask, 7); bindT(pr, 'uMaskB', B.mask || zeroMask, 8);
      const za = A.zs || [0, 0], zb = B.zs || [0, 0], [, el, dist, ty, , , rel] = camAt(t), ce = Math.cos(el);
      gl.uniform2f(pr.u('uZsA'), za[0], za[1]); gl.uniform2f(pr.u('uZsB'), zb[0], zb[1]); gl.uniform1f(pr.u('uDref'), typeof DREF === 'number' ? DREF : 3.2);
      gl.uniform1f(pr.u('uMaskOcc'), solidAmt() > 0 ? 0 : 1);   // depth compositing replaces the 2.5D mask occlusion
      gl.uniform3f(pr.u('uEye'), dist * Math.sin(rel) * ce, ty + dist * Math.sin(el), dist * Math.cos(rel) * ce);
      f1(pr, [['uMix', S.mix], ['uStagger', S.stagger], ['uBurst', S.burst], ['uTurb', S.turb * fx.turb], ['uSwirl', S.swirl], ['uLift', S.lift], ['uCollapse', S.collapse], ['uW', S.w], ['uT', t],
        ['uGlow', S.glow], ['uRing', S.ring], ['uRingR', S.ringR], ['uGA', A.g], ['uGB', B.g], ['uBg', S.bg], ['uMono', S.mono], ['uGain', 1.5],
        ['uThr', fx.thr], ['uGrip', fx.grip / 100], ['uLife', fx.life], ['uDrag', fx.drag], ['uWind', S.speed * MPH * fx.reach], ['uReform', fx.reform],
        ['uNS', fx.nscale], ['uNT', fx.turb], ['uEvo', fx.evo], ['uHMax', detInfo.HMAX], ['uDetL', detInfo.L]]);
      gl.uniform1i(pr.u('uOct'), fx.oct | 0); gl.uniform1i(pr.u('uMode'), ['back', 'left', 'right', 'up', 'vortex'].indexOf(fx.wind)); gl.uniform1i(pr.u('uDetN'), detInfo.N);
      gl.uniform3f(pr.u('uC'), 0, .1, .12); gl.uniform3f(pr.u('uTint'), ...S.tint); gl.uniform3f(pr.u('uAcc'), ...VARIANT[EDIT.variant].accent);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    },
    /* draw one motion-blur segment: particles from eval set `prev` (older) to `cur` (newer) */
    drawSeg(cur, prev, c1, c0, S, count, wt, dt) {
      const fx = EDIT.fx, solid = solidAmt() > 0;
      if (solid) frontDepth(cur, c1, count);
      gl.bindFramebuffer(gl.FRAMEBUFFER, hdr.f); gl.viewport(0, 0, W, H); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE);
      let pr = use(P.st); camUniforms(pr, c1, c0); occUniforms(pr, solid);
      gl.uniform3fv(pr.u('uR1'), c1.rig); gl.uniform3fv(pr.u('uR0'), c0.rig); gl.uniform3f(pr.u('uAcc'), ...VARIANT[EDIT.variant].accent);
      // particle size is a pure coverage/smoothness control: total light per particle stays constant (÷ size²)
      const lightNorm = 1 / (fx.size * fx.size);
      f1(pr, [['uY1', c1.yaw], ['uY0', c0.yaw], ['uBox', 26], ['uI', .85 * wt * lightNorm], ['uSR', .003 * fx.size], ['uAper', S.aper * fx.dof]]);
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, 16000);
      pr = use(P.dr); camUniforms(pr, c1, c0); occUniforms(pr, solid);
      bindT(pr, 'uP1', ES[cur].p, 0); bindT(pr, 'uP0', ES[prev].p, 1); bindT(pr, 'uC1', ES[cur].c, 2);
      const sc = hexLin(fx.spdcol);
      gl.uniform3f(pr.u('uSpdCol'), sc[0], sc[1], sc[2]);
      f1(pr, [['uSize', 1.6 * Math.sqrt(3 / count) * fx.size], ['uInvDt', dt > 1e-6 ? 1 / dt : 0], ['uSpdLo', fx.spdlo], ['uSpdHi', Math.max(fx.spdhi, fx.spdlo + .05)], ['uSpdAmt', fx.spdamt / 100], ['uWt', wt * lightNorm], ['uAper', S.aper * fx.dof]]);
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, count); gl.disable(gl.BLEND);
    },
    finish(t, fade, flash, core, S) {
      const fx = EDIT.fx; let src = hdr, pr = use(P.down);
      chain.forEach((d, k) => { gl.bindFramebuffer(gl.FRAMEBUFFER, d.f); gl.viewport(0, 0, d.w, d.h); bindT(pr, 'uT', src.t, 0); gl.uniform2f(pr.u('uTx'), .5 / src.w, .5 / src.h); gl.uniform1f(pr.u('uThr'), k === 0 ? .95 : 0); gl.drawArrays(gl.TRIANGLES, 0, 3); src = d; });
      pr = use(P.up); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE);
      for (let k = chain.length - 1; k > 0; k--) { const s = chain[k], d = chain[k - 1]; gl.bindFramebuffer(gl.FRAMEBUFFER, d.f); gl.viewport(0, 0, d.w, d.h); bindT(pr, 'uT', s.t, 0); gl.uniform2f(pr.u('uTx'), .5 / s.w, .5 / s.h); gl.drawArrays(gl.TRIANGLES, 0, 3); }
      gl.disable(gl.BLEND); gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, W, H);
      pr = use(P.comp); bindT(pr, 'uH', hdr.t, 0); bindT(pr, 'uB', chain[0].t, 1);
      const cv = hexLin(fx.cvcol), blend = clamp(fx.cvblend / 100 + .85 * S.cv, 0, 1);
      f1(pr, [['uBI', .3 * fx.bloom], ['uEx', 1.12], ['uGrain', .012], ['uT', Math.floor(t * 60) * .731], ['uFade', fade], ['uFlash', flash], ['uAsp', W / H], ['uCVB', blend], ['uVib', fx.vib / 100], ['uHot', fx.hot]]);
      gl.uniform2f(pr.u('uCore'), core[0], core[1]); gl.uniform3f(pr.u('uAcc'), ...VARIANT[EDIT.variant].accent); gl.uniform3f(pr.u('uCV'), cv[0], cv[1], cv[2]); gl.drawArrays(gl.TRIANGLES, 0, 3);
    },
    sync() { const b = new Uint8Array(4); gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, b); },
  };
  return E;
}
function persp(f, a, n, fa) { const t = 1 / Math.tan(f / 2), nf = 1 / (n - fa); return new Float32Array([t / a, 0, 0, 0, 0, t, 0, 0, 0, 0, (fa + n) * nf, -1, 0, 0, 2 * fa * n * nf, 0]); }
function lookAt(e, c, u) {
  let zx = e[0] - c[0], zy = e[1] - c[1], zz = e[2] - c[2], l = Math.hypot(zx, zy, zz); zx /= l; zy /= l; zz /= l;
  let xx = u[1] * zz - u[2] * zy, xy = u[2] * zx - u[0] * zz, xz = u[0] * zy - u[1] * zx; l = Math.hypot(xx, xy, xz); xx /= l; xy /= l; xz /= l; const yx = zy * xz - zz * xy, yy = zz * xx - zx * xz, yz = zx * xy - zy * xx;
  return new Float32Array([xx, yx, zx, 0, xy, yy, zy, 0, xz, yz, zz, 0, -(xx * e[0] + xy * e[1] + xz * e[2]), -(yx * e[0] + yy * e[1] + yz * e[2]), -(zx * e[0] + zy * e[1] + zz * e[2]), 1]);
}
function mul4(a, b) { const o = new Float32Array(16); for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) { let s = 0; for (let k = 0; k < 4; k++) s += a[k * 4 + r] * b[c * 4 + k]; o[c * 4 + r] = s; } return o; }
/* camera in subject space at song time t (the subject is the "car"; the world/stars turn and stream around it) */
function camMats(t, W, H) {
  const [az, el, dist, ty, roll, fov, rel] = camAt(t), ce = Math.cos(el);
  const eye = [dist * Math.sin(rel) * ce, ty + dist * Math.sin(el), dist * Math.cos(rel) * ce];
  const V = lookAt(eye, [0, ty, 0], [Math.sin(roll) * Math.cos(rel), Math.cos(roll), -Math.sin(roll) * Math.sin(rel)]), Pm = persp(fov * Math.PI / 180, W / H, .03, 80);
  return { VP: mul4(Pm, V), pxs: H / (2 * Math.tan(fov * Math.PI / 360)), dist, yaw: az - rel, rig: new Float32Array(rigAt(t)) };
}
