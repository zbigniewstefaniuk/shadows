/* =====================================================================================
   Shaders. All particle positions are evaluated statelessly per frame (seekable, frame-exact):
   FS_FORM  image particles — transitions in subject space, then the subject transform M(t);
            each particle checks its air speed (motion through the air, wind included) once per
            life cycle and, above its grip, tears off with the momentum it had and flies through
            air resistance, gravity, wind and a fractal curl-noise field.
   FS_EMIT  Particular-style emitters (point / box / sphere / disc / layer / logo, continuous or explode).
   VS_DRAW  every particle = capsule from its previous to its current screen position (real motion blur) + DOF.
   ===================================================================================== */
export const NOISE = `
vec3 mod289(vec3 x){return x-floor(x*(1.0/289.0))*289.0;}
vec4 mod289(vec4 x){return x-floor(x*(1.0/289.0))*289.0;}
vec4 permute(vec4 x){return mod289(((x*34.0)+10.0)*x);}
vec4 taylorInvSqrt(vec4 r){return 1.79284291400159-0.85373472095314*r;}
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
}
vec3 curl(vec3 p,int oct){   // divergence-free fractal flow, soft-limited
  vec3 g1=vec3(0.0),g2=vec3(0.0); float a=1.0,f=1.0;
  for(int o=0;o<4;o++){ if(o>=oct) break; g1+=a*snoiseGrad(p*f).xyz; g2+=a*snoiseGrad(p*f+vec3(19.1,-7.3,31.7)).xyz; a*=0.45; f*=2.03; }
  vec3 c=cross(g1,g2)*0.12; return c*(1.5/(1.0+length(c)));
}`;
/* motion table (rows 0..2 = subject matrix rows, row 3 = wind xyz + world time), air & flight — shared by FORM and EMIT */
export const PHYS = `
uniform sampler2D uMot; uniform int uMotN, uOct, uWMode;
uniform float uAir,uGrav,uNT,uNS,uEvo,uWindAff; uniform vec3 uWind,uWC;
float hh(float n){ return fract(sin(n)*43758.5453123); }
vec4 motRow(int r,float t){ float f=clamp(t*60.0,0.0,float(uMotN)-1.001); int n=int(f); float u=f-float(n); return mix(texelFetch(uMot,ivec2(n,r),0),texelFetch(uMot,ivec2(n+1,r),0),u); }
vec3 motApply(float t,vec3 p){ vec4 a=motRow(0,t),b=motRow(1,t),c=motRow(2,t); return vec3(dot(a.xyz,p)+a.w,dot(b.xyz,p)+b.w,dot(c.xyz,p)+c.w); }
vec3 centreAt(float t){ return vec3(motRow(0,t).w,motRow(1,t).w,motRow(2,t).w); }
vec3 windField(vec3 pw,vec3 wv,vec3 ctr){
  if(uWMode==0) return wv;
  float s=length(wv); vec3 d=pw-ctr; vec2 r=d.xz; float l=max(length(r),0.2); vec2 tg=vec2(-r.y,r.x)/l;
  return s*normalize(vec3(tg.x,0.0,tg.y)+vec3(r.x/l*0.1,(d.y>0.0?1.0:-1.0)*0.38,r.y/l*0.1));
}
vec3 fvel(vec3 q,vec3 v0,float e,float tn){
  float ek=exp(-uAir*e); vec3 w=windField(q,uWind*uWindAff,uWC);
  vec3 v=w+(v0-w)*ek;                                   // air resistance pulls the particle to the speed of the air
  v.y+=uGrav*(uAir>0.01?(1.0-ek)/uAir:e);
  v+=curl(q*uNS+vec3(0.0,0.0,tn*uEvo),uOct)*uNT*(0.35+0.65*(1.0-ek))*(0.5+0.2*length(w));
  return v;
}
vec3 flight(vec3 p0,vec3 v0,float ec,float tw0){   // RK2 through the forces
  float h=ec/5.0; vec3 off=vec3(0.0);
  for(int j=0;j<5;j++){ float e=float(j)*h; vec3 v1=fvel(p0+off,v0,e,tw0+e); vec3 v2=fvel(p0+off+0.5*h*v1,v0,e+0.5*h,tw0+e+0.5*h); off+=h*v2; }
  return off;
}`;
export const VS_TRI = `#version 300 es
out vec2 vUv; void main(){ vec2 p=vec2((gl_VertexID<<1)&2, gl_VertexID&2); vUv=p; gl_Position=vec4(p*2.0-1.0,0.0,1.0); }`;

export const FS_FORM = `#version 300 es
precision highp float; precision highp int; precision highp sampler2D;
uniform sampler2D uPA,uCA,uPB,uCB,uVA,uVB,uMaskA,uMaskB;
uniform float uMix,uStagger,uBurst,uTurb,uSwirl,uLift,uCollapse,uW,uT,uGlow,uRing,uRingR,uGA,uGB,uBg,uMono,uGain,uBell,uDebris;
uniform float uDepth,uThick,uOpacity,uSizeVar,uGrip,uGripVar,uInherit,uLife,uLifeVar,uReform,uTurbT,uNST;
uniform vec3 uC,uTint,uAcc; uniform vec2 uZsA,uZsB; uniform vec3 uEye; uniform float uDref;
uniform int uMode; uniform float uLocal,uIgn,uFo,uSeed,uLo,uHand,uCrest,uWave,uCurl,uFz; uniform vec4 uSw,uFl; uniform vec2 uSwC;   // transition style (see main)
uniform vec2 uJit;   // supersampling: x = particle spacing at size byte 64 (0 = off), y = pass seed
uniform float uTurbA,uSwirlA,uLiftA,uGlowA,uDustK;   // ambient forces: always on, in and out of transitions (never gated by uLocal)
uniform float uPush,uPushSwirl,uPushFade;   // motion push (video clips with a push panel): strength, swirl, fade of thrown particles
uniform float uFeather; uniform vec2 uEdge;   // edge feather width; per target 0 = shape, 1 = photo (ray-corrected), 2 = video
uniform float uMaskOcc;   // 1 = 2.5D mask occlusion (only when depth compositing is off)
uniform vec2 uHasMask;   // x / y: target A / B has a subject mask (photos with a cut-out subject)
/* exact shortcuts set per evaluation by the engine (the output is the same, the work is not):
   uSame 1 = A and B are the same target (no transition): B is A, computed once.
   uCalm 1 = the air-speed bound over every particle's current and previous life cycle is under the lowest grip, so no
             particle can be torn off: skip the per-particle air-speed tests. */
uniform float uSame,uCalm;
// oP.w = alpha + 4 * (solid + 2 * test): solid = rests on the image surface (writes the front depth),
// test = can be hidden behind it (0 never, 1 as subject volume, 2 as background plate)
layout(location=0) out vec4 oP; layout(location=1) out vec4 oC;
${NOISE}
${PHYS}
vec3 rotY(vec3 p,float a){ float c=cos(a),s=sin(a); return vec3(c*p.x+s*p.z,p.y,-s*p.x+c*p.z); }
float occl(vec3 q,sampler2D M,vec2 zs){ float vis=1.0;
  for(int j=0;j<2;j++){ float z=j==0?zs.x:zs.y, dz=q.z-uEye.z; if(abs(dz)<1e-4) continue; float t=(z-uEye.z)/dz; if(t<=0.0||t>=1.0) continue;
    vec2 xy=(uEye.xy+(q.xy-uEye.xy)*t)*uDref/(uDref-z), uv=vec2((xy.x/0.75+1.0)*0.5,(1.0-xy.y)*0.5);
    if(uv.x>0.0&&uv.x<1.0&&uv.y>0.0&&uv.y<1.0) vis=min(vis,1.0-textureLod(M,uv,0.0).r); }
  return vis; }
// video (u, v) runs a little past 0..1 (overscan): real frame content where the crop left some, mirrored beyond the frame
vec2 mirror01(vec2 x){ return clamp(1.0-abs(1.0-abs(x)),0.0,1.0); }
/* Motion push (tools/make_flow.py): the clip's own motion, above a speed threshold, as a displacement field D (uv units)
   advected with the content and relaxing back (water drag). Stored sqrt-encoded around grey 0.5, full scale PUSH_DMAX. */
const float PUSH_DMAX=0.35;
float pushDec(float q){ float e=q*2.0-1.0; return sign(e)*e*e*PUSH_DMAX; }
void unpack(inout vec4 P,inout vec3 c,sampler2D vid,out vec2 push){
 push=vec2(0.0);
 if(P.w>19.5){ float asp=P.w-20.0; vec2 uv=P.xy,vu=uv;   // RGB-D + push: colour (0.4 of the height), depth (0.4), push Dx|Dy (0.2)
  if(asp>0.75) vu.x=0.5+(uv.x-0.5)*0.75/asp; else vu.y=0.5+(uv.y-0.5)*asp/0.75;
  vu=mirror01(vu); float y=clamp(vu.y,0.003,0.997);
  c=texture(vid,vec2(vu.x,y*0.4)).rgb; float d=texture(vid,vec2(vu.x,0.4+y*0.4)).r;
  float py=0.8+clamp(y,0.01,0.99)*0.2, px=clamp(vu.x,0.004,0.996)*0.5;
  if(uPush>0.001) push=vec2(pushDec(texture(vid,vec2(px,py)).r),pushDec(texture(vid,vec2(0.5+px,py)).r));   // only read when used
  P=vec4((uv.x*2.0-1.0)*0.75,1.0-2.0*uv.y,(d-0.45)*0.6,1.0); }
 else if(P.w>9.5){ float asp=P.w-10.0; vec2 uv=P.xy,vu=uv;   // RGB-D stacked video: colour top half, AI depth bottom half
  if(asp>0.75) vu.x=0.5+(uv.x-0.5)*0.75/asp; else vu.y=0.5+(uv.y-0.5)*asp/0.75;
  vu=mirror01(vu); float y=clamp(vu.y,0.002,0.998)*0.5;
  c=texture(vid,vec2(vu.x,y)).rgb; float d=texture(vid,vec2(vu.x,0.5+y)).r;
  P=vec4((uv.x*2.0-1.0)*0.75,1.0-2.0*uv.y,(d-0.45)*0.6,1.0); }
 else if(P.w>1.5){ float asp=P.w-2.0; vec2 uv=P.xy,vu=uv;   // plain video: depth from luminance
  if(asp>0.75) vu.x=0.5+(uv.x-0.5)*0.75/asp; else vu.y=0.5+(uv.y-0.5)*asp/0.75;
  c=texture(vid,mirror01(vu)).rgb; float l=dot(c,vec3(0.3,0.59,0.11));
  P=vec4((uv.x*2.0-1.0)*0.75,1.0-2.0*uv.y,(l-0.4)*0.3,1.0); } }
float airspeedAt(float tb,vec3 rest){ vec3 a=motApply(tb,rest),b=motApply(tb-1.0/30.0,rest); vec3 v=(a-b)*30.0; return length(v-windField(a,motRow(3,tb).xyz,centreAt(tb))); }
/* 1 inside the subject, 0 on its outline (soft 1/3-res mask at the particle's rest position). Volume thickness tapers
   to nothing at the silhouette: scattering outline particles through depth spreads them sideways on screen, so arms and
   fists frayed into dark fuzz. Targets without a subject mask keep their full volume. */
float bodyK(vec3 q,sampler2D M,float has){
  if(has<0.5) return 1.0;
  float s=(uDref-q.z)/uDref; vec2 uv=vec2((q.x/0.75/s+1.0)*0.5,(1.0-q.y/s)*0.5);
  return smoothstep(0.55,0.95,textureLod(M,uv,0.0).r); }
/* AI-depth relief + volume thickness of one target. The volume scatter runs mostly along the camera's line of sight
   (uEye is the camera in the target's space): a particle moved along its view ray stays on the same pixel, so close
   and wide cameras (fly-in) no longer smear the image, while the depth spread that drives focus blur and the solid
   compositing is unchanged. A quarter stays along z, so orbits still show some parallax volume. */
const float VOL_PARALLAX=0.25;
/* Depth relief k scales z ray-correctly: each particle slides along its reference-camera ray (from (0,0,uDref)), so the
   front view stays pixel-exact at any depth and only orbits and spins show the extra depth. Photos are baked
   ray-corrected for k = 1 (xy already holds (D-z)/D); videos are flat in xy. Shapes (kind 0) scale z only. */
vec3 relief(vec3 q,float sm,float fl,float r,float body,float kind){
  float dW=smoothstep(1.6,2.2,sm)*step(0.99,fl), pW=clamp((fl-0.25)/0.75,0.0,1.0);
  float k=mix(uDepth,1.0,dW), z1=q.z*k;
  if(kind>0.5){ float z0=kind<1.5?q.z:0.0; q.xy*=max(uDref-z1,0.2)/max(uDref-z0,0.2); }
  q.z=z1;
  float off=(r-0.5)*uThick*(1.0-dW)*(0.35+0.65*pW)*mix(1.0,body,pW);
  vec3 ray=uEye-q; float rz=abs(ray.z)<0.2?(ray.z<0.0?-0.2:0.2):ray.z;   // grazing views: cap the sideways slope
  vec3 dir=mix(ray/rz,vec3(0.0,0.0,1.0),VOL_PARALLAX);   // z component 1: the depth change is exactly off
  return q+dir*off; }
/* Photos and videos end softly (light only: depth still writes). The fade runs OUTSIDE the image, across its overscan margin
   (photos 8%, videos 7%: mirrored content), so the picture keeps full brightness right up to its border. It used to fade
   inward over uFeather units (0.24 = 16% of the width per side), which darkened every edge and rounded the corners black. */
float edgeF(vec4 P,float kind){
  if(kind<0.5) return 1.0;
  vec2 xy=kind<1.5?P.xy*uDref/(uDref-P.z):P.xy, d=vec2(0.75,1.0)-abs(xy);   // photos: undo the ray-correct scaling; d<0 = margin
  vec2 f=min(vec2(uFeather,uFeather*1.15),vec2(0.105,0.14));   // fade width, kept inside the overscan margin
  if(f.x<=0.0) return kind<1.5?1.0:step(0.0,min(d.x,d.y));   // no feather: photos keep their baked margin fade, videos a hard edge
  return smoothstep(-f.x,0.0,d.x)*smoothstep(-f.y,0.0,d.y); }
float sweepK(vec3 q){   // wavefront order: linear along uSw.xy, radial from uSwC when |uSw.z|=1 (negative = edges first)
  float ln=0.5+0.5*dot(q.xy,uSw.xy), rd=clamp(length((q.xy-uSwC)*vec2(1.0,0.8))/(1.0+0.6*length(uSwC)),0.0,1.0); if(uSw.z<0.0) rd=1.0-rd;
  return clamp(mix(ln,rd,abs(uSw.z)),0.0,1.0); }
vec3 flowD(vec3 q,float r,float deb){   // where the transition flow carries a particle: a bias, out/in from the core, coherent curl
  vec3 d=uFl.xyz+normalize(q-uC+vec3(0.0,0.0,0.001))*uFo;
  if(uCurl>0.001) d+=curl(q*1.3+vec3(uSeed*0.37,0.0,uW*0.25),1)*0.85*uCurl;
  return d*uFl.w*(0.6+1.4*r)*mix(0.45,1.0,deb)*exp(uFz*q.z*2.0); }   // uFz: near layers travel further, deep ones less (parallax), none stand still
void main(){
  ivec2 tc=ivec2(gl_FragCoord.xy); int i=tc.y*1024+tc.x;
  bool same=uSame>0.5;
  vec4 A=texelFetch(uPA,tc,0),CA=texelFetch(uCA,tc,0),B,CB;
  vec3 ca=CA.rgb,cb; vec2 puA,puB; unpack(A,ca,uVA,puA);
  if(same){ B=A; CB=CA; cb=ca; puB=puA; }
  else { B=texelFetch(uPB,tc,0); CB=texelFetch(uCB,tc,0); cb=CB.rgb; unpack(B,cb,uVB,puB); }
  float fa=clamp((A.w-0.25)/0.75,0.0,1.0),fb=clamp((B.w-0.25)/0.75,0.0,1.0);
  float va=fa<0.98&&uMaskOcc>0.5?mix(occl(A.xyz,uMaskA,uZsA),1.0,fa):1.0, vb=same?va:fb<0.98&&uMaskOcc>0.5?mix(occl(B.xyz,uMaskB,uZsB),1.0,fb):1.0;
  float fi=float(i),r1=hh(fi*0.1031+1.7),r2=hh(fi*0.1173+3.1),r3=hh(fi*0.1379+5.3),r4=hh(fi*0.1559+7.9),r5=hh(fi*0.1733+9.1),r6=hh(fi*0.1913+11.3),r7=hh(fi*0.2087+13.1),r8=hh(fi*0.2269+15.7),r9=hh(fi*0.2441+17.9);
  /* ---- transitions ----
     uMode 0 = morph: every particle travels from its place in A to its place in B on an arc (shapes rearranging).
     uMode 1 = burn off / condense: A ignites along a sweeping wavefront and blows away on the flow, B condenses
               out of the same flow and settles; two photos never smear into one another.
     uLocal 1 = the transition forces (turbulence, swirl, lift, glow) act only on particles that are in flight. */
  float smA=CA.a*4.0, smB=CB.a*4.0;
  vec3 qa=relief(A.xyz,smA,A.w,r9,bodyK(A.xyz,uMaskA,uHasMask.x),uEdge.x), qb=same?qa:relief(B.xyz,smB,B.w,r9,bodyK(B.xyz,uMaskB,uHasMask.y),uEdge.y);
  if(uJit.x>0.0){   // each render pass samples the surface at other points: the dot pattern (grain) averages out
    vec2 jt=(vec2(hh(fi*0.0713+uJit.y*1.37),hh(fi*0.0917+uJit.y*2.11))-0.5)*uJit.x;
    if(smoothstep(1.6,2.2,smA)*step(0.99,A.w)<0.5) qa.xy+=jt*smA;
    if(same) qb=qa; else if(smoothstep(1.6,2.2,smB)*step(0.99,B.w)<0.5) qb.xy+=jt*smB; }
  /* the burn order oA matters only inside a transition (a morph at mix 0 or 1 rests at m = 0 or 1 whatever oA is),
     nA only there and for lift: outside transitions without lift both noise lookups are skipped */
  bool needO=uMode==1||(uMix>0.0&&uMix<1.0), needLift=uLift!=0.0||uLiftA!=0.0;
  float nA=0.5,oA=0.0;
  if(needO||needLift) nA=clamp(0.5+0.9*snoiseGrad(A.xyz*1.1+vec3(3.1,1.7,0.0)).w,0.0,1.0);   // drives lift: never reseeded (no jump at a cut)
  if(needO){
    float nAs=uSeed==0.0?nA:clamp(0.5+0.9*snoiseGrad(A.xyz*1.1+vec3(3.1,1.7,uSeed)).w,0.0,1.0);   // burn order: each cut its own pattern
    oA=clamp(mix(0.9*nAs+0.1*r1,sweepK(A.xyz),uSw.w),0.0,1.0); }
  float deb=step(r8,uDebris), m, fl, ign, side=1.0, gsel, vis, flag, smul, cr=0.0;   // cr: on the wavefront crest
  vec3 p, col, rest;
  if(uMode==0){
    m=clamp((uMix-oA*uStagger)/max(1.0-uStagger,0.001),0.0,1.0); m=m*m*(3.0-2.0*m);
    fl=4.0*m*(1.0-m); ign=fl*deb; gsel=m;
    rest=mix(qa,qb,m); p=rest; col=mix(ca,cb,m); vis=mix(va,vb,m); flag=mix(A.w,B.w,m); smul=mix(smA,smB,m);
    if(uFl.w>0.0005&&fl>0.001) p+=flowD(mix(qa,qb,0.5),r4,deb)*fl;
  } else {
    float nBo=clamp(0.5+0.9*snoiseGrad(B.xyz*1.1+vec3(3.1,1.7,uSeed)).w,0.0,1.0);
    float oB=clamp(mix(0.9*nBo+0.1*r1,sweepK(B.xyz),uSw.w),0.0,1.0);
    /* uLo = one particle's flight (share of the transition), uHand = lag of B behind the front. The front crosses the
       whole transition. A particle is needed in A until the front passes its A spot and in B once it passes its B spot;
       when those overlap, half of the particles serve B on time (fading out of A just before), half finish in A first,
       so neither image goes black around the front. */
    float Lo=uLo, sO=max(1.0-Lo-uHand-0.02,0.05), aO=oA*sO, mo=clamp((uMix-aO)/Lo,0.0,1.0);
    float aIn=oB*sO+uHand, aG=aO+0.6*Lo; bool onTime=hh(fi*0.2617+19.3)<0.5;
    float aI=onTime?aIn:max(aIn,aG), Li=max(min(Lo,1.0-aI),0.05), mi=clamp((uMix-aI)/Li,0.0,1.0);
    if(mi<=0.0){   // leaving A: ignites, accelerates away on the flow, burns out
      rest=qa; p=qa; if(mo>0.0&&uFl.w>0.0005) p+=flowD(qa,r4,deb)*(mo*mo);
      col=ca; vis=va; flag=A.w; smul=smA; gsel=0.0;
      side=1.0-smoothstep(0.12,0.7,mo); fl=smoothstep(0.0,0.2,mo);
      if(aI<aG) side*=1.0-smoothstep(max(aI-0.06,0.0),aI,uMix);   // released early to B: fade out of A just before
      ign=smoothstep(0.0,0.08,mo)*(1.0-smoothstep(0.2,0.6,mo)); cr=smoothstep(0.05,0.55,mo)*side;
    } else {       // condensing into B: decelerates into place
      float e=1.0-mi; rest=qb; p=qb; if(e>0.0&&uFl.w>0.0005) p+=flowD(qb,r4,deb)*(e*e);
      col=cb; vis=vb; flag=B.w; smul=smB; gsel=1.0;
      side=smoothstep(0.05,0.6,mi); fl=1.0-smoothstep(0.7,1.0,mi);
      ign=0.4*smoothstep(0.35,0.6,mi)*(1.0-smoothstep(0.65,1.0,mi)); cr=(1.0-smoothstep(0.1,0.65,mi))*side;
    }
    // the crest: a soft swell of light and relief riding the wavefront (light sweep, ripple)
    if(uWave>0.0005&&cr>0.001){ p.z+=uWave*cr; p.xy+=normalize(p.xy-uSwC+vec2(0.0001))*uWave*0.25*cr*abs(uSw.z); }
  }
  float dustW=smoothstep(1.6,2.2,smul)*step(0.99,flag), photoW=clamp((flag-0.25)/0.75,0.0,1.0);
  vec3 base=rest;
  /* motion push: where the footage itself moves fast, a LOOSE SHARE of its particles is thrown along the motion, swirls,
     thins out and settles back, while the rest of the surface holds (it only bends a little), so the picture sheds
     particles instead of tearing open. The share grows with the push (at most 45%); r7 = grip, r4 = reach, r2 = depth splash.
     (First cut displaced every particle in a moving area: arms and sky tore into dark streaky holes.) */
  float pushed=0.0;
  { vec2 D=mix(puA,puB,gsel)*vec2(1.5,-2.0); float dm=length(D)*uPush;
    if(dm>0.0005&&dustW<0.5){
      float hold=1.0-fl, share=min(dm*5.0,0.45), loose=smoothstep(0.0,0.06,share-r7)*hold;   // transitions own particles in flight
      pushed=loose;
      vec2 bend=D*uPush*0.1*hold; rest.xy+=bend;   // the surface bends 10% (still the surface: it stays solid, not "moved")
      p.xy+=bend+D*uPush*loose*(0.6+1.8*r4);        // loose particles fly 0.6-2.4x the push
      p.z+=dm*(r2-0.3)*1.2*loose;
      if(uPushSwirl>0.001) p+=curl(base*2.2+vec3(0.0,0.0,uW*0.6),1)*dm*uPushSwirl*loose; } }
  // a share of particles fly as debris; the rest move quietly. Global transitions dim the quiet ones a little.
  float loc=mix(1.0,fl,uLocal), ampA=mix(0.08,1.0,deb);   // ampA: ambient forces, identical to every non-transition frame
  float amp=mix(ampA,mix(0.4,1.0,deb)*fl,uLocal), alpha=uOpacity*side*(1.0-(1.0-deb)*0.85*uBell*(1.0-uLocal));
  vec3 rd=normalize(p-uC+(vec3(r2,r3,r4)-0.5)*0.9+vec3(0.0,0.0,0.001)), rb=normalize(vec3(rd.xy,rd.z*0.35-0.18));
  float bd=uBurst*(0.35+1.65*r4*r4)*amp; p+=rb*bd; float burstFade=1.0/(1.0+0.9*bd*bd);
  float tu=uTurb*amp+uTurbA*ampA, lf=uLift*amp+uLiftA*ampA, swk=uSwirl*amp+uSwirlA*ampA;
  // nB shapes turbulence, swirl and lift: looked up only when one of them acts
  float nB=0.5; if(tu>0.0005||swk!=0.0||lf!=0.0) nB=clamp(0.5+0.9*snoiseGrad(base*0.7+vec3(-5.3,2.9,1.3)).w,0.0,1.0);
  if(tu>0.0005) p+=curl(base*uNST*0.8+vec3(0.0,0.0,uW*uEvo),min(uOct,2))*tu*(0.35+1.3*nB*nB+0.15*r2);
  float sw=swk*(0.35+1.1*nB+0.1*r3)/(1.0+0.35*dot(p.xz-uC.xz,p.xz-uC.xz)); p=rotY(p-uC,sw)+uC;
  p.y+=lf*(0.25+1.2*nA+0.2*r1); p.xz+=(vec2(nB,r3)-0.5)*lf*0.9;
  p=mix(p,uC+(vec3(r2,r3,r4)-0.5)*0.03,uCollapse*(0.82+0.18*r2));
  float mov=length(p-rest);   // how far transitions, flow and bursts have carried it off its place in the image
  bool settled=fl<0.3||distance(qa,qb)<0.05;
  float ring=0.0,torn=0.0;
  if(r2<0.07&&uRing>0.002){ float a=r1*6.2832,rr=uRingR*(0.9+0.2*r3); vec3 rp=uC+vec3(cos(a)*rr,(r4-0.5)*0.02*rr+sin(a)*rr*0.55,sin(a)*rr*0.83); p=mix(p,rp,clamp(uRing*1.5,0.0,1.0)); ring=uRing; }
  // ---- physics: once per life cycle, does the air speed this particle feels beat its grip? ----
  vec3 pw; float L=uLife*(1.0+uLifeVar*(2.0*r6-1.0)), ph=r5*L, k=floor((uT-ph)/L), tb=ph+k*L, grip=uGrip*(1.0+uGripVar*(2.0*r7-1.0));
  if(uCalm<0.5&&airspeedAt(tb,rest)>grip){
    torn=1.0;
    float wb=motRow(3,tb).w, e=max(uW-wb,0.0), age=uT-tb;
    vec3 p0=motApply(tb,p), v0=(p0-motApply(tb-1.0/30.0,p))*30.0*uInherit;   // it keeps the momentum it had
    pw=p0+flight(p0,v0,e,wb); alpha*=1.0-smoothstep(0.55*L,L,age);
  } else {
    pw=motApply(uT,p);
    if(uCalm<0.5&&airspeedAt(tb-L,rest)>grip){ float a=clamp((uT-tb)/uReform,0.0,1.0); alpha*=a*a*(3.0-2.0*a); }   // re-materialise after a flight
  }
  float glow=(uGlow*loc+uGlowA)*(0.6+0.8*r4);
  alpha*=burstFade*mix(1.0,(0.18+2.2*pow(r6,6.0))*uDustK,dustW);   // uDustK: dust brightness (dark opening)
  alpha*=1.0-uPushFade*pushed*(0.3+0.7*r6); smul*=1.0-0.4*pushed;   // thrown particles thin out and shrink as they fly
  vec3 lin=pow(max(col,vec3(0.0)),vec3(2.2)); float l=dot(lin,vec3(0.2126,0.7152,0.0722));
  float red=clamp((col.r-max(col.g,col.b))*2.2,0.0,1.0);
  lin=mix(lin,mix(vec3(l),lin,red),uMono)*uTint*mix(uGA,uGB,gsel);
  lin=mix(lin,vec3(1.0,0.92,0.86)*max(l,0.25),clamp(glow*0.3,0.0,0.5));
  if(r1>0.95) lin=mix(lin,uAcc*1.4,clamp(glow*0.9,0.0,1.0));
  lin*=1.0+pushed*(0.5+1.5*r6*r6);   // thrown particles glint (smaller, brighter specks: light per particle stays about the same)
  // ignition: the particle flares as it tears off (accent or white-hot ember), then cools as it flies
  float ig=clamp(ign*uIgn,0.0,1.5)*(1.0-dustW);
  if(ig>0.001) lin=mix(lin,mix(uAcc*1.3,vec3(1.0,0.93,0.86),step(0.7,r3)*deb)*(l*1.6+0.02),clamp(ig*0.8,0.0,0.85));
  float crl=clamp(cr*uCrest,0.0,1.5)*(1.0-dustW);
  if(crl>0.001) lin=mix(lin,vec3(1.0,0.97,0.94)*(l*1.3+0.04),clamp(crl*0.6,0.0,0.7));
  lin=mix(lin,mix(vec3(1.0,0.95,0.9)*1.1,uAcc*1.2,step(0.6,r3)),ring);
  float fth=mix(edgeF(A,uEdge.x),edgeF(B,uEdge.y),gsel);
  oC=vec4(lin*fth*mix(uBg,1.0,photoW)*vis*uGain*(1.0+1.3*glow*(1.0-0.8*ring))*(1.0+1.8*ig)*(1.0+1.1*crl),
          smul*(1.0+0.7*glow*(1.0-ring))*(1.0-0.3*clamp(ig,0.0,1.0))*(1.0+uSizeVar*(2.0*r3-1.0)));
  // depth compositing: resting image particles form the front surface; burst sparks and the shockwave ring always glow
  // hidden-behind test: 1 = subject (tolerance covers its whole volume), 2 = background plate (spread thinner: tighter tolerance)
  float solid=(settled&&mov<0.05&&torn<0.5&&dustW<0.5&&ring<0.002&&alpha>0.5)?1.0:0.0, test=(bd<0.05&&ring<0.002)?(photoW<0.5?2.0:1.0):0.0;
  oP=vec4(pw,clamp(alpha,0.0,3.9)+4.0*(solid+2.0*test));
}`;

export const FS_EMIT = `#version 300 es
precision highp float; precision highp int; precision highp sampler2D;
uniform sampler2D uEm,uSrcP,uSrcC;
uniform int uType,uDir,uMode,uColorMode,uSizeLife,uOpLife,uSrcN,uEmN;
uniform float uT,uW,uT0,uT1,uTB,uRateMax,uLife,uLifeVar,uSizeVar,uSpread,uDirX,uDirY,uVelVar,uInheritE,uGain,uSeed;
uniform vec3 uSizeXYZ,uColA,uColB,uColC;
uniform int uColStops,uColEase,uSzEase; uniform float uColMid,uSzMid; uniform vec3 uSzR;   // life ramps: colour A→(C)→B, size birth/middle/death
layout(location=0) out vec4 oP; layout(location=1) out vec4 oC;
${NOISE}
${PHYS}
vec4 emRow(int r,float t){ float f=clamp(t*60.0,0.0,float(uEmN)-1.001); int n=int(f); float u=f-float(n); return mix(texelFetch(uEm,ivec2(n,r),0),texelFetch(uEm,ivec2(n+1,r),0),u); }
vec3 sph(float a,float b){ float z=2.0*a-1.0,r=sqrt(max(0.0,1.0-z*z)),ph=6.2831853*b; return vec3(r*cos(ph),z,r*sin(ph)); }
float lifeEase(float a,int k){ return k==1?a*a*(3.0-2.0*a):k==2?a*a:k==3?1.0-(1.0-a)*(1.0-a):a; }   // linear / smooth / in / out
// position of age a between three stops (middle at m): 0..1 inside the active segment, eased per segment
vec2 seg3(float a,float m,int k){ m=clamp(m,0.01,0.99); return a<m?vec2(0.0,lifeEase(a/m,k)):vec2(1.0,lifeEase((a-m)/(1.0-m),k)); }
void main(){
  ivec2 tc=ivec2(gl_FragCoord.xy); int j=tc.y*1024+tc.x; float fj=float(j)+uSeed;
  float Pm=uLife*(1.0+uLifeVar),tb,k=0.0;
  if(uMode==1){ tb=uTB+hh(fj*0.37+1.3)*0.05; } else { float ph=hh(fj*0.71+2.1)*Pm; k=floor((uT-ph)/Pm); tb=ph+k*Pm; }
  float s=fj*1.6180339+k*7.13;
  float h1=hh(s*0.113+0.7),h2=hh(s*0.171+1.9),h3=hh(s*0.229+3.1),h4=hh(s*0.293+4.3),h5=hh(s*0.347+5.9),h6=hh(s*0.419+6.7),h7=hh(s*0.487+8.3),h8=hh(s*0.557+9.1),h9=hh(s*0.613+10.7);
  float life=uLife*(1.0+uLifeVar*(2.0*h1-1.0)), age=uT-tb;
  vec4 e0=emRow(0,tb),e1=emRow(1,tb);
  bool alive=age>=0.0&&age<life&&tb>=uT0&&tb<=uT1&&(uMode==1||h2<e0.w/uRateMax);
  oP=vec4(0.0); oC=vec4(0.0);
  if(!alive) return;
  vec3 epos=e0.xyz,birth=epos,col=uColA,src=vec3(0.0); bool fromLayer=uType>=4;
  if(uType==1) birth=epos+(vec3(h3,h4,h5)-0.5)*uSizeXYZ;
  else if(uType==2) birth=epos+sph(h3,h4)*pow(h5,1.0/3.0)*0.5*uSizeXYZ;
  else if(uType==3){ float a=6.2831853*h3; birth=epos+vec3(cos(a)*0.5*uSizeXYZ.x,(h4-0.5)*uSizeXYZ.y,sin(a)*0.5*uSizeXYZ.z); }
  else if(fromLayer){
    int idx=int(h3*float(uSrcN-1)); ivec2 st=ivec2(idx&1023,idx>>10); vec4 sp=texelFetch(uSrcP,st,0); vec4 sc=texelFetch(uSrcC,st,0);
    if(sc.a*4.0>1.6||sp.w>1.5) return;                     // skip dust / video placeholders
    src=sp.xyz; birth=motApply(tb,src)+epos; if(uColorMode==2||uColorMode==3) col=pow(sc.rgb,vec3(2.2));
  }
  vec3 rnd=sph(h6,h7),dir;
  if(uDir==0) dir=(uType==0||length(birth-epos)<1e-4)?rnd:normalize(birth-epos);
  else if(uDir==1) dir=rnd;
  else if(uDir==2){ float p=radians(uDirX),hd=radians(uDirY); dir=vec3(cos(p)*sin(hd),sin(p),cos(p)*cos(hd)); }
  else if(uDir==3){ float a=6.2831853*h6; dir=vec3(cos(a),0.0,sin(a)); }
  else {   // 4 along / 5 against the layer's motion where the particle is born (spins fling tangentially)
    const float dt=1.0/60.0;
    vec3 mv=(emRow(0,tb).xyz-emRow(0,tb-dt).xyz)/dt;
    mv+=fromLayer?(motApply(tb,src)-motApply(tb-dt,src))/dt:(centreAt(tb)-centreAt(tb-dt))/dt;
    dir=length(mv)>1e-3?normalize(mv)*(uDir==5?-1.0:1.0):rnd;
  }
  if(uDir!=1) dir=normalize(mix(dir,rnd,clamp(uSpread,0.0,1.0))+vec3(0.0,1e-5,0.0));
  vec3 v0=dir*e1.x*(1.0+uVelVar*(2.0*h8-1.0));
  if(uInheritE>0.0){ vec3 ev=(emRow(0,tb).xyz-emRow(0,tb-1.0/30.0).xyz)*30.0; if(fromLayer) ev+=(motApply(tb,src)-motApply(tb-1.0/30.0,src))*30.0; v0+=ev*uInheritE; }
  float wb=motRow(3,tb).w,e=max(uW-wb,0.0);
  vec3 pw=birth+flight(birth,v0,e,wb);
  float a=clamp(age/life,0.0,1.0);
  float sz=uSizeLife==0?1.0:uSizeLife==1?(0.3+0.7*a):uSizeLife==2?(1.0-0.85*a):uSizeLife==3?sqrt(max(sin(3.14159*a),0.0)):1.0;
  if(uSizeLife==4){ vec2 q=seg3(a,uSzMid,uSzEase); sz=q.x<0.5?mix(uSzR.x,uSzR.y,q.y):mix(uSzR.y,uSzR.z,q.y); }
  float op=uOpLife==0?(1.0-a):uOpLife==1?smoothstep(0.0,0.12,a)*(1.0-smoothstep(0.6,1.0,a)):1.0;
  if(uColorMode==1||uColorMode==3){   // ramp (3 = starts from the layer's own colour)
    vec3 c0=uColorMode==3?col:uColA;
    if(uColStops==3){ vec2 q=seg3(a,uColMid,uColEase); col=q.x<0.5?mix(c0,uColC,q.y):mix(uColC,uColB,q.y); }
    else col=mix(c0,uColB,lifeEase(a,uColEase));
  }
  oP=vec4(pw,op*e1.y); oC=vec4(col*e1.z*uGain,sz*(1.0+uSizeVar*(2.0*h9-1.0)));
}`;

const EMIT = `
uniform mat4 uVP1,uVP0; uniform vec2 uRes; uniform float uPx,uFocus,uAper,uMaxLen,uFog,uBokeh,uSpark,uSegN;   // uSegN: streak segments per frame (passes x sub)
out vec2 vL; out float vHL; out float vR; out vec3 vCol; out vec3 vK;   // vK: taper, bokeh, hot head
out float vD; flat out float vOcc;   // view depth, and how it fades behind the front surface (0 never, 1 subject, 2 plate)
float gOcc=1.0;   // set before emit()
void hide(){ gl_Position=vec4(2.0,2.0,2.0,1.0); vCol=vec3(0.0); vL=vec2(0.0); vHL=0.0; vR=1.0; vK=vec3(0.0); vD=0.0; vOcc=0.0; }
/* tk = how much the particle reads as a spark (its own speed, not the camera's): a streak many times longer
   than it is wide thins into a filament with a white-hot head and a fading tail. Light is conserved. */
void emit(vec3 p1,vec3 p0,float rad,vec3 col,float tk){
  vec4 c1=uVP1*vec4(p1,1.0),c0=uVP0*vec4(p0,1.0);
  if(c1.w<0.06||c0.w<0.06){ hide(); return; }
  vD=c1.w; vOcc=gOcc;
  vec2 s1=(c1.xy/c1.w*0.5+0.5)*uRes,s0=(c0.xy/c0.w*0.5+0.5)*uRes,dv=s1-s0; float L=length(dv);
  vec2 u=L>0.001?dv/L:vec2(1.0,0.0),n=vec2(-u.y,u.x);
  if(L>uMaxLen){ L=uMaxLen; s0=s1-u*L; }
  float d=c1.w,rb=rad*uPx/d,coc=0.5*uAper*uPx*abs(d-uFocus)/d;
  float spk=clamp(tk*uSpark,0.0,1.0), Lf=L*max(uSegN,1.0), thin=spk*smoothstep(1.5,10.0,Lf/max(rb,0.3));   // judged on the whole exposure
  float r=clamp(rb*(1.0-0.55*thin)+coc,0.5,0.094*uRes.y);   // CoC cap scales with the frame: draft and final match
  float energy=rb*rb/(r*r+r*L);
  energy*=1.0-0.45*smoothstep(0.03*uRes.y,0.09*uRes.y,r);   // discs right at the lens stay a veil, not a wall
  float fog=mix(1.0,exp(-max(d-uFocus,0.0)*0.45),uFog)*smoothstep(0.25,0.9,d);
  vCol=col*energy*fog;
  if(dot(vCol,vec3(1.0))<1e-5){ hide(); return; }
  float sx=(gl_VertexID&1)==0?-1.0:1.0,sy=(gl_VertexID&2)==0?-1.0:1.0;
  vec2 loc=vec2(sx*(0.5*L+r),sy*r),sp=0.5*(s0+s1)+u*loc.x+n*loc.y;
  float tp=spk*Lf/(Lf+2.0*r+0.001);
  vK=vec3(tp,uBokeh*smoothstep(2.5,9.0,coc)*clamp(coc/max(rb,0.01)-1.0,0.0,1.0),tp);
  vL=loc; vHL=0.5*L; vR=r; gl_Position=vec4(sp/uRes*2.0-1.0,0.0,1.0);
}`;
export const VS_DRAW = `#version 300 es
precision highp float; precision highp int; precision highp sampler2D;
uniform sampler2D uP1,uP0,uC1; uniform float uSize,uInvDt,uSpdLo,uSpdHi,uSpdAmt,uWt; uniform vec3 uSpdCol;
uniform float uOccMode;   // 0 = per-particle flags (image particles), 1 = all fade behind the subject, 2 = none (bursts)
${EMIT}
void main(){
  int i=gl_InstanceID; ivec2 tc=ivec2(i&1023,i>>10);
  vec4 P1=texelFetch(uP1,tc,0),P0=texelFetch(uP0,tc,0),C=texelFetch(uC1,tc,0);
  float f1=floor(P1.w*0.25),f0=floor(P0.w*0.25);   // w = alpha + 4 * flags
  float a=(P1.w-4.0*f1)*step(0.002,P0.w-4.0*f0); if(a<0.002){ hide(); return; }
  gOcc=uOccMode>1.5?0.0:uOccMode>0.5?1.0:floor(f1*0.5);
  float spd=length(P1.xyz-P0.xyz)*uInvDt;
  vec3 col=C.rgb; float l=dot(col,vec3(0.2126,0.7152,0.0722)), k=smoothstep(uSpdLo,uSpdHi,spd)*uSpdAmt;
  col=mix(col,uSpdCol*(l*1.7+0.05),k);
  col=mix(col,vec3(l*1.4+0.04),smoothstep(uSpdHi*1.6,uSpdHi*4.5,spd)*0.5*uSpdAmt);
  emit(P1.xyz,P0.xyz,0.5*uSize*C.a,col*a*uWt,smoothstep(uSpdLo,uSpdHi,spd));
}`;
export const VS_STAR = `#version 300 es
precision highp float;
uniform vec3 uR1,uR0,uAcc,uWC; uniform float uBox,uI,uSR;
${EMIT}
float hh(float n){ return fract(sin(n)*43758.5453123); }
vec3 st(vec3 pw,vec3 R){ return mod(pw-R+0.5*uBox,uBox)-0.5*uBox; }
void main(){
  float fi=float(gl_InstanceID); vec3 pw=vec3(hh(fi*0.71+1.0),hh(fi*0.37+2.0),hh(fi*0.53+3.0))*uBox;
  vec3 p1=st(pw,uR1),p0=st(pw,uR0);
  if(distance(p1,p0)>uBox*0.3){ hide(); return; }
  float near=smoothstep(1.3,2.6,length((p1-uWC)*vec3(1.0,0.75,1.0))),b=0.5+hh(fi*0.29+5.0);
  vec3 col=mix(vec3(0.75,0.8,0.95),uAcc,step(0.93,hh(fi*0.83+6.0)))*uI*near;
  emit(p1,p0,uSR*b,col,0.0);
}`;
export const FS_STREAK = `#version 300 es
precision highp float; precision highp sampler2D; in vec2 vL; in float vHL; in float vR; in vec3 vCol; in vec3 vK; in float vD; flat in float vOcc; out vec4 o;
uniform sampler2D uFront; uniform vec2 uRes; uniform vec4 uOccP; uniform float uOccPlate; uniform float uSegI,uSegN;   // depth compositing: on, depth range, tolerance (subject), softness; tolerance (plate)
void main(){ float ax=max(abs(vL.x)-vHL,0.0); float d2=(ax*ax+vL.y*vL.y)/(vR*vR); if(d2>1.0) discard;
  float occ=1.0;
  if(uOccP.x>0.5&&vOcc>0.5){   // behind the subject's front surface: fade out
    float zf=texture(uFront,gl_FragCoord.xy/uRes).r*uOccP.y, eps=vOcc>1.5?uOccPlate:uOccP.z;
    occ=exp(-max(vD-zf-eps,0.0)/uOccP.w); if(occ<0.003) discard; }
  float g=exp(-d2*3.2);
  if(vK.y>0.001){ float rr=sqrt(d2); g=mix(g,0.26*(1.0-smoothstep(0.84,1.0,rr))*(1.0+0.65*smoothstep(0.5,0.93,rr)),vK.y); }   // lens bokeh: flat body, bright rim, same light
  g*=occ;   // bokeh fades behind the subject too
  vec3 c=vCol*g;
  if(vK.x>0.001){ float sn=max(uSegN,1.0), u=(sn-uSegI-1.0+clamp((vL.x+vHL+vR)/(2.0*(vHL+vR)),0.0,1.0))/sn;   // along the whole exposure: 0 = tail, 1 = head
    c*=mix(1.0,0.3+1.4*u,vK.x);
    c=mix(c,vec3(max(c.r,max(c.g,c.b)))*vec3(1.0,0.96,0.92),vK.z*smoothstep(0.55,1.0,u)*0.7); }
  o=vec4(c,1.0); }`;
/* depth compositing, pass 1: resting image particles splat round dots into a half-resolution depth buffer = the front surface */
export const VS_DEPTH = `#version 300 es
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
export const FS_DEPTH = `#version 300 es
precision highp float; in vec2 vQ; void main(){ if(dot(vQ,vQ)>1.0) discard; }`;
/* pass 2: closing (3x3 min, then 3x3 max) fills pinholes between particles without growing the silhouette */
export const FS_CLOSE = `#version 300 es
precision highp float; precision highp sampler2D; uniform sampler2D uSrc; uniform float uMax;
void main(){ ivec2 p=ivec2(gl_FragCoord.xy),e=textureSize(uSrc,0)-1; float m=texelFetch(uSrc,p,0).r;
  for(int y=-1;y<=1;y++) for(int x=-1;x<=1;x++){ float v=texelFetch(uSrc,clamp(p+ivec2(x,y),ivec2(0),e),0).r; m=uMax>0.5?max(m,v):min(m,v); }
  gl_FragDepth=m; }`;
/* bloom: the first down-sample is Karis-weighted (a lone hot particle can't flicker the glow frame to frame)
   and soft-knee thresholded; the up-sample weights each coarser level by uK (glow spread: tight core ↔ wide haze) */
export const FS_DOWN = `#version 300 es
precision highp float; uniform sampler2D uT; uniform vec2 uTx; uniform float uThr,uKaris; in vec2 vUv; out vec4 o;
float kw(vec3 c){ return 1.0/(1.0+max(c.r,max(c.g,c.b))*uKaris); }
void main(){ vec3 a=texture(uT,vUv).rgb,b=texture(uT,vUv+uTx*vec2(-1,-1)).rgb,c=texture(uT,vUv+uTx*vec2(1,-1)).rgb,d=texture(uT,vUv+uTx*vec2(-1,1)).rgb,e=texture(uT,vUv+uTx*vec2(1,1)).rgb;
  float wa=4.0*kw(a),wb=kw(b),wc=kw(c),wd=kw(d),we=kw(e); vec3 s=(a*wa+b*wb+c*wc+d*wd+e*we)/(wa+wb+wc+wd+we);
  if(uThr>0.0){ float br=max(s.r,max(s.g,s.b)),kn=0.5*uThr,sf=clamp(br-uThr+kn,0.0,2.0*kn); sf=sf*sf/(4.0*kn+1e-4); s*=max(sf,br-uThr)/max(br,1e-4); }
  o=vec4(s,1.0); }`;
export const FS_UP = `#version 300 es
precision highp float; uniform sampler2D uT; uniform vec2 uTx; uniform float uK; in vec2 vUv; out vec4 o;
void main(){ vec2 t=uTx; vec3 c=texture(uT,vUv+vec2(-2.0*t.x,0.0)).rgb+texture(uT,vUv+vec2(2.0*t.x,0.0)).rgb+texture(uT,vUv+vec2(0.0,-2.0*t.y)).rgb+texture(uT,vUv+vec2(0.0,2.0*t.y)).rgb;
  c+=(texture(uT,vUv+vec2(-t.x,t.y)).rgb+texture(uT,vUv+vec2(t.x,t.y)).rgb+texture(uT,vUv+vec2(-t.x,-t.y)).rgb+texture(uT,vUv+vec2(t.x,-t.y)).rgb)*2.0; o=vec4(c/12.0*uK,1.0); }`;
/* anamorphic streak: a long horizontal exponential blur of only small hot points: the source is high-passed against the 1/16-res
   mean, so sparks and flash cores streak but text strokes and big bright areas do not (quarter resolution;
   the kernel is a fixed share of the frame width, so draft and 1080p look the same) */
export const FS_ANA = `#version 300 es
precision highp float; uniform sampler2D uT,uL; uniform float uStep,uThr; in vec2 vUv; out vec4 o;
void main(){ vec3 s=vec3(0.0); float ws=0.0;
  for(int k=-32;k<=32;k++){ float x=float(k),w=exp(-abs(x)*0.085); vec2 sp=vec2(vUv.x+x*uStep,vUv.y); vec3 c=max(texture(uT,sp).rgb-2.0*texture(uL,sp).rgb,0.0); float b=max(c.r,max(c.g,c.b)); s+=c*(max(b-uThr,0.0)/max(b,1e-4))*w; ws+=w; }
  o=vec4(s/ws,1.0); }`;
export const FS_COMP = `#version 300 es
precision highp float; uniform sampler2D uH,uB,uA; uniform float uBI,uEx,uGrain,uT,uFade,uFlash,uAsp,uCVB,uVib,uHot,uAna,uCA; uniform vec2 uCore; uniform vec3 uAcc,uCV; in vec2 vUv; out vec4 o;
uniform float uPal,uSplit; uniform vec3 uLook;   // film grade: palette pull, split tone, the clip's look tint (luminance 1)
const vec3 LW=vec3(0.2126,0.7152,0.0722);
vec3 aces(vec3 x){ return clamp((x*(2.51*x+0.03))/(x*(2.43*x+0.59)+0.14),0.0,1.0); }
float h(vec2 p){ return fract(sin(dot(p,vec2(12.9898,78.233))+uT)*43758.5453); }
vec2 hueV(vec3 c){ return vec2(c.r-0.5*(c.g+c.b),0.866*(c.g-c.b)); }   // opponent chroma plane: its angle is the hue
void main(){ vec2 d=vUv-0.5;
  float ca=uCA*(1.0+1.5*uFlash);   // lateral chromatic aberration: red spreads out, blue in, toward the frame edge
  vec3 c=ca>1e-5?vec3(texture(uH,vUv-d*ca).r,texture(uH,vUv).g,texture(uH,vUv+d*ca).b):texture(uH,vUv).rgb;
  c+=texture(uB,vUv).rgb*uBI+texture(uA,vUv).rgb*uAna*mix(vec3(1.0,0.97,1.0),uAcc,0.3);
  vec2 q=(vUv-uCore)*vec2(uAsp,1.0); float q2=dot(q,q);
  c+=uFlash*(vec3(1.0,0.96,0.92)*(exp(-q2*320.0)*2.6+exp(-q2*22.0)*0.22)+mix(vec3(1.0,0.92,0.88),uAcc,0.4)*exp(-q.y*q.y*90000.0)*exp(-abs(q.x)*1.7)*1.2);
  /* film grade: every clip into one palette (obsidian / white / accent). Hues close to the accent keep their colour,
     everything else falls toward luminance (so a purple or teal video no longer breaks the palette); shadows lean
     cool and deep, highlights warm. The clip's look tint goes back on top, so warm / cool clips stay recognisable. */
  if(uPal>0.001||uSplit>0.001){
    float lg=dot(c,LW); vec3 ch=c-vec3(lg);
    vec2 hp=hueV(c), ha=hueV(uAcc); float cl=length(ch), sat=cl/max(lg+cl,1e-4), cd=dot(hp,ha)/max(length(hp)*length(ha),1e-5);
    // within ±6° of the accent hue keeps its colour, beyond ±14° goes neutral: crimson and pink stay, red-orange
    // stage light (~12° off) and skin (~19°) do not
    float keep=smoothstep(0.9703,0.9945,cd)*smoothstep(0.06,0.3,sat);
    c=mix(c,vec3(lg)+ch*mix(0.1,1.0,keep),uPal)*mix(vec3(1.0),uLook,uPal);
    float sh=1.0-smoothstep(0.0,0.3,lg), hi=smoothstep(0.35,1.6,lg);
    c*=mix(vec3(1.0),vec3(0.84,0.92,1.14),sh*uSplit)*mix(vec3(1.0),vec3(1.05,1.0,0.93),hi*uSplit);
  }
  float l=dot(c,LW); vec3 tcv=uCV*(l/max(dot(uCV,LW),0.04))*smoothstep(0.002,0.06,l); tcv=mix(tcv,vec3(l),smoothstep(0.7,3.5,l)*uHot); c=mix(c,tcv,uCVB);
  c+=vec3(0.004,0.004,0.0055)*smoothstep(0.9,0.0,length(d*vec2(1.0,0.7)));
  l=dot(c,LW); float mx=max(c.r,max(c.g,c.b)),mn=min(c.r,min(c.g,c.b)),sat=(mx-mn)/max(mx,1e-4);
  c=max(vec3(l)+(c-vec3(l))*(1.0+uVib*(1.0-sat)),0.0);
  c=aces(c*uEx); c=pow(c,vec3(1.0/2.2)); c=max(c-0.008,0.0)*1.008;   // a touch deeper blacks
  c*=mix(0.74,1.0,smoothstep(0.9,0.25,length(d*vec2(0.95,0.7)))); c+=(h(gl_FragCoord.xy)-0.5)*uGrain; o=vec4(c*uFade,1.0); }`;
