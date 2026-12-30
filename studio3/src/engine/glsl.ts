import {
  BACKGROUND_FLIGHT_OPACITY,
  BURST_PHOTO_OPACITY,
  COVERAGE_EVENING,
  COVERAGE_HEALING,
  CRUMBLE_TUNING,
  FLIGHT_VIVIDNESS,
  FRONT_DEPTH_KERNEL_RADIUS,
  GOLDEN_ANGLE_RADIANS,
  HIDING_BORDER_SOFTNESS_SHARE,
  LIFE_CURVE_SAMPLES,
  MAX_SHAFTS,
  PICTURE_SHARPENING,
  PLANE_HALF_WIDTH,
  RACK_TUNING,
  STRAND_COLORS,
  TABLE_HZ,
  TARGET_WIDTH,
  TORNADO_TUNING,
  VIDEO_DEPTH_SNAP_STEP,
  VIDEO_DEPTH_SNAP_TEXELS,
  WHIRL_TUNING,
} from '../constants.ts';
import { hexToLinear } from '../model/life-curves.ts';
import { TRANSITION_FX } from '../model/transitions.ts';

const glslColour = (hex: string) =>
  `vec3(${hexToLinear(hex)
    .map(channel => channel.toFixed(4))
    .join(',')})`;

const NOISE = `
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
vec3 curl(vec3 p,int oct){
  vec3 g1=vec3(0.0),g2=vec3(0.0); float a=1.0,f=1.0;
  for(int o=0;o<4;o++){ if(o>=oct) break; g1+=a*snoiseGrad(p*f).xyz; g2+=a*snoiseGrad(p*f+vec3(19.1,-7.3,31.7)).xyz; a*=0.45; f*=2.03; }
  vec3 c=cross(g1,g2)*0.12; return c*(1.5/(1.0+length(c)));
}`;
const GRID = `const int TARGET_W=${TARGET_WIDTH};`;
const PHYS = `
const float TABLE_HZ=float(${TABLE_HZ});
uniform sampler2D uMot; uniform int uMotN, uOct, uWMode;
uniform float uAir,uGrav,uNT,uNS,uEvo,uWindAff;
float hh(float n){ return fract(sin(n)*43758.5453123); }
vec4 motRow(int r,float t){ float f=clamp(t*TABLE_HZ,0.0,float(uMotN)-1.001); int n=int(f); float u=f-float(n); return mix(texelFetch(uMot,ivec2(n,r),0),texelFetch(uMot,ivec2(n+1,r),0),u); }
vec3 motApply(float t,vec3 p){ vec4 a=motRow(0,t),b=motRow(1,t),c=motRow(2,t); return vec3(dot(a.xyz,p)+a.w,dot(b.xyz,p)+b.w,dot(c.xyz,p)+c.w); }
vec3 centreAt(float t){ return vec3(motRow(0,t).w,motRow(1,t).w,motRow(2,t).w); }
vec3 windField(vec3 pw,vec3 wv,vec3 ctr){
  if(uWMode==0) return wv;
  float s=length(wv); vec3 d=pw-ctr; vec2 r=d.xz; float l=max(length(r),0.2); vec2 tg=vec2(-r.y,r.x)/l;
  return s*normalize(vec3(tg.x,0.0,tg.y)+vec3(r.x/l*0.1,(d.y>0.0?1.0:-1.0)*0.38,r.y/l*0.1));
}
vec3 windCentreAt(float t){ return uWMode==0?vec3(0.0):centreAt(t); }
vec3 fvel(vec3 q,vec3 v0,float e,float tn,vec3 wind,vec3 windCentre){
  float ek=exp(-uAir*e); vec3 w=windField(q,wind,windCentre);
  vec3 v=w+(v0-w)*ek;
  v.y+=uGrav*(uAir>0.01?(1.0-ek)/uAir:e);
  if(uNT>0.0) v+=curl(q*uNS+vec3(0.0,0.0,tn*uEvo),uOct)*uNT*(0.35+0.65*(1.0-ek))*(0.5+0.2*length(w));
  return v;
}
vec3 flight(vec3 p0,vec3 v0,float ec,float tw0,float tb){
  float h=ec/5.0; vec3 off=vec3(0.0);
  for(int j=0;j<5;j++){
    float ts=mix(tb,uT,(float(j)+0.5)/5.0); vec3 wind=motRow(3,ts).xyz*uWindAff, windCentre=windCentreAt(ts);
    float e=float(j)*h; vec3 v1=fvel(p0+off,v0,e,tw0+e,wind,windCentre); vec3 v2=fvel(p0+off+0.5*h*v1,v0,e+0.5*h,tw0+e+0.5*h,wind,windCentre); off+=h*v2; }
  return off;
}`;
const VIDEO = `
vec2 mirror01(vec2 x){ return clamp(1.0-abs(1.0-abs(x)),0.0,1.0); }
float panelDepth(sampler2D vid,vec2 at,vec2 band){ return texture(vid,vec2(at.x,clamp(at.y,band.x,band.y))).r; }
float snappedDepth(sampler2D vid,vec2 at,vec2 band){
  vec2 t=${VIDEO_DEPTH_SNAP_TEXELS.toFixed(1)}/vec2(textureSize(vid,0)); float c=panelDepth(vid,at,band);
  float a=panelDepth(vid,at+vec2(t.x,0.0),band), b=panelDepth(vid,at-vec2(t.x,0.0),band), d=panelDepth(vid,at+vec2(0.0,t.y),band), e=panelDepth(vid,at-vec2(0.0,t.y),band);
  float lo=min(min(a,b),min(d,e)), hi=max(max(a,b),max(d,e));
  return hi-lo>${VIDEO_DEPTH_SNAP_STEP.toFixed(3)}?(c-lo<hi-c?lo:hi):c; }
vec3 videoPoint(inout vec4 P,sampler2D vid,float widest,out vec2 vu,out float halfWidth){
  float kind=P.w>19.5?20.0:P.w>9.5?10.0:2.0, asp=P.w-kind; vec2 uv=P.xy; vu=uv; halfWidth=clamp(asp,${PLANE_HALF_WIDTH.toFixed(2)},widest);
  if(asp>halfWidth) vu.x=0.5+(uv.x-0.5)*halfWidth/asp; else vu.y=0.5+(uv.y-0.5)*asp/halfWidth;
  vu=mirror01(vu); vec3 c; float z;
  if(kind>19.5){ float y=clamp(vu.y,0.004,0.996); c=texture(vid,vec2(vu.x,y*0.4)).rgb; z=(snappedDepth(vid,vec2(vu.x,0.4+y*0.4),vec2(0.4016,0.7984))-0.45)*0.6; }
  else if(kind>9.5){ float y=clamp(vu.y,0.004,0.996)*0.5; c=texture(vid,vec2(vu.x,y)).rgb; z=(snappedDepth(vid,vec2(vu.x,0.5+y),vec2(0.502,0.998))-0.45)*0.6; }
  else { c=texture(vid,vu).rgb; z=(dot(c,vec3(0.3,0.59,0.11))-0.4)*0.3; }
  P=vec4((uv.x*2.0-1.0)*halfWidth,1.0-2.0*uv.y,z,1.0);
  return c; }`;
export const VS_TRI = `#version 300 es
out vec2 vUv; void main(){ vec2 p=vec2((gl_VertexID<<1)&2, gl_VertexID&2); vUv=p; gl_Position=vec4(p*2.0-1.0,0.0,1.0); }`;

const formShader = (effect: string): string => `#version 300 es
precision highp float; precision highp int; precision highp sampler2D;
uniform sampler2D uPA,uCA,uPB,uCB,uVA,uVB,uMaskA,uMaskB;
uniform float uMix,uStagger,uBurst,uTurb,uSwirl,uLift,uCollapse,uW,uT,uGlow,uRing,uRingR,uGA,uGB,uBg,uMono,uGain,uBell,uDebris;
uniform float uDepth,uOpacity,uSizeVar,uGrip,uGripVar,uTearMax,uInherit,uLife,uLifeVar,uReform,uNST;
uniform vec3 uC,uTint,uAcc; uniform vec2 uZsA,uZsB; uniform vec3 uEye; uniform float uDref;
uniform int uMode; uniform float uLocal,uIgn,uFo,uSeed,uLo,uHand,uCrest,uWave,uCurl,uFz,uDepthOrder; uniform vec4 uSw,uFl; uniform vec2 uSwC;
uniform float uTurbA,uSwirlA,uLiftA,uGlowA,uDustK;
uniform float uPush,uPushSwirl,uPushFade;
uniform float uSpray,uSprayLength,uSprayFrom,uSprayLife;
uniform float uSubjectHold,uBgDissolve,uBgDrift,uGlint,uGlintSharp; uniform vec3 uGlintLight,uGlintColor;
uniform float uBreathe,uTwinkle;
uniform float uFeather; uniform vec2 uEdge,uWidest,uThick;
uniform float uMaskOcc;
uniform vec2 uHasMask;

uniform float uSame,uCalm;
${effect} uniform vec4 uFxP[2],uFlow[3]; uniform vec3 uFxCol; uniform vec2 uOwnColour; uniform float uFxAccent;
const int FX_BEAM=${TRANSITION_FX.beam},FX_GUST=${TRANSITION_FX.gust},FX_TORNADO=${TRANSITION_FX.tornado},FX_CO2=${TRANSITION_FX.co2};
const int FX_PUSH=${TRANSITION_FX.push},FX_SMOKE=${TRANSITION_FX.smoke},FX_INK=${TRANSITION_FX.ink},FX_EMBER=${TRANSITION_FX.filmburn},FX_RACK=${TRANSITION_FX.rack},FX_CRUMBLE=${TRANSITION_FX.crumble},FX_WHIRL=${TRANSITION_FX.whirl};
const int FALL_SAMPLES=${LIFE_CURVE_SAMPLES};
uniform vec3 uFallCurves[FALL_SAMPLES],uFallOtherStops[FALL_SAMPLES],uFallFirstColor;
uniform int uFallColor; uniform float uFallColorShare;

layout(location=0) out vec4 oP; layout(location=1) out vec4 oC;
${GRID}
${NOISE}
${PHYS}
${VIDEO}
vec3 rotY(vec3 p,float a){ float c=cos(a),s=sin(a); return vec3(c*p.x+s*p.z,p.y,-s*p.x+c*p.z); }
float occl(vec3 q,sampler2D M,vec2 zs){ float vis=1.0;
  for(int j=0;j<2;j++){ float z=j==0?zs.x:zs.y, dz=q.z-uEye.z; if(abs(dz)<1e-4) continue; float t=(z-uEye.z)/dz; if(t<=0.0||t>=1.0) continue;
    vec2 xy=(uEye.xy+(q.xy-uEye.xy)*t)*uDref/(uDref-z), uv=vec2((xy.x/0.75+1.0)*0.5,(1.0-xy.y)*0.5);
    if(uv.x>0.0&&uv.x<1.0&&uv.y>0.0&&uv.y<1.0) vis=min(vis,1.0-textureLod(M,uv,0.0).r); }
  return vis; }

const float PUSH_DMAX=0.35;
float pushDec(float q){ float e=q*2.0-1.0; return sign(e)*e*e*PUSH_DMAX; }
vec3 fallCurvesAt(float age,out vec3 otherStops){
  float position=clamp(age,0.0,1.0)*float(FALL_SAMPLES-1); int index=min(int(position),FALL_SAMPLES-2); float blend=position-float(index);
  otherStops=mix(uFallOtherStops[index],uFallOtherStops[index+1],blend);
  return mix(uFallCurves[index],uFallCurves[index+1],blend); }
void unpack(inout vec4 P,inout vec3 c,sampler2D vid,float widest,out vec2 push,out float halfWidth){
 push=vec2(0.0); halfWidth=${PLANE_HALF_WIDTH.toFixed(2)};
 if(P.w<=1.5) return;
 bool pushStack=P.w>19.5; vec2 vu; c=videoPoint(P,vid,widest,vu,halfWidth);
 if(pushStack&&(uPush>0.001||uSpray>0.0)){ float py=0.8+clamp(vu.y,0.01,0.99)*0.2, px=clamp(vu.x,0.004,0.996)*0.5;
  push=vec2(pushDec(texture(vid,vec2(px,py)).r),pushDec(texture(vid,vec2(0.5+px,py)).r)); } }
float airspeedAt(float tb,vec3 rest){ vec3 a=motApply(tb,rest),b=motApply(tb-1.0/30.0,rest); vec3 v=(a-b)*30.0; return length(v-windField(a,motRow(3,tb).xyz,windCentreAt(tb))); }

float bodyK(vec3 q,sampler2D M,float has){
  if(has<0.5) return 1.0;
  float s=(uDref-q.z)/uDref; vec2 uv=vec2((q.x/0.75/s+1.0)*0.5,(1.0-q.y/s)*0.5);
  return smoothstep(0.55,0.95,textureLod(M,uv,0.0).r); }

const float VOL_PARALLAX=0.25;

vec3 relief(vec3 q,float sm,float fl,float r,float body,float kind,float thick){
  float dW=smoothstep(1.6,2.2,sm)*step(0.99,fl), pW=clamp((fl-0.25)/0.75,0.0,1.0);
  float k=mix(uDepth,1.0,dW), z1=q.z*k;
  if(kind>0.5){ float z0=kind<1.5?q.z:0.0; q.xy*=max(uDref-z1,0.2)/max(uDref-z0,0.2); }
  q.z=z1;
  float off=(r-0.5)*thick*(1.0-dW)*(0.35+0.65*pW)*mix(1.0,body,pW);
  vec3 ray=uEye-q; float rz=abs(ray.z)<0.2?(ray.z<0.0?-0.2:0.2):ray.z;
  vec3 dir=mix(ray/rz,vec3(0.0,0.0,1.0),VOL_PARALLAX);
  return q+dir*off; }

float edgeF(vec4 P,float kind,float halfWidth){
  if(kind<0.5) return 1.0;
  vec2 xy=kind<1.5?P.xy*uDref/(uDref-P.z):P.xy, d=vec2(halfWidth,1.0)-abs(xy);
  vec2 f=min(vec2(uFeather,uFeather*1.15),vec2(0.105,0.14));
  if(f.x<=0.0) return kind<1.5?1.0:step(0.0,min(d.x,d.y));
  return smoothstep(-f.x,0.0,d.x)*smoothstep(-f.y,0.0,d.y); }
vec2 onPlane(vec3 q,float z){ float dz=uEye.z-q.z; return abs(dz)<0.05?q.xy:uEye.xy+(q.xy-uEye.xy)*(uEye.z-z)/dz; }
float beamAngle(vec3 q){ vec2 s=onPlane(q,uFxP[1].w); return atan(s.x-uFxP[0].x,uFxP[0].y-s.y); }
float jetGap(vec3 q){ q.xy=onPlane(q,uFxP[1].z); float u=q.x/(1.0+uFxP[0].z*max(q.y-uFxP[1].x,0.0));
  float k=clamp(floor((u-uFxP[0].x)/uFxP[0].y+0.5),0.0,uFxP[0].w-1.0); return abs(u-uFxP[0].x-k*uFxP[0].y)/uFxP[0].y; }
vec3 funnel(vec3 q,float k,float spread,float lift,float sense){
  lift=mix(lift,clamp(0.5*(q.y+1.0),0.0,1.0),${TORNADO_TUNING.photoLayering.toFixed(3)}*(sense>0.0?uOwnColour.x:uOwnColour.y));
  vec2 rel=vec2(q.x-uFxP[0].x,q.z-uFxP[0].y);
  float pull=smoothstep(0.0,0.4,k), ride=mix(uFxP[1].x,uFxP[1].y,sqrt(lift));
  float h=mix(q.y,ride,pull)+0.2*k+uFxP[0].w*smoothstep(0.65,1.0,k)*(0.6+0.8*lift), hn=clamp((h-uFxP[1].x)/(uFxP[1].y-uFxP[1].x),0.0,1.0);
  float rad=mix(length(rel),mix(uFxP[1].z,uFxP[1].w,pow(hn,1.6))*(0.45+1.1*spread*spread),pull);
  float th=atan(rel.y,rel.x)+(spread-0.5)*2.5*pull+sense*uFxP[0].z*k*pull*pull/(rad+0.12);
  return vec3(uFxP[0].x+rad*cos(th),h,uFxP[0].y+rad*sin(th)); }
vec3 pushAxis(){ return normalize(uEye-uC); }
vec3 smokeDrift(vec3 q,float k){ vec3 p=q; float h=uFxP[0].x*k*0.2;
  for(int j=0;j<5;j++) p+=(curl(p*uFxP[0].y+vec3(uSeed*0.37,0.0,uW*0.06),1)+vec3(0.0,uFxP[0].z,0.0))*h;
  return p; }
vec3 flowAt(vec3 p,float tau){
  vec3 swirl=curl(p*uFlow[0].x+vec3(0.0,0.0,tau*uFlow[1].w),2)*uFlow[0].y+curl(p*uFlow[0].z+vec3(11.7,3.1,tau*uFlow[1].w*2.7),1)*uFlow[0].w;
  return swirl*vec3(1.0,1.0,uFlow[1].z)+vec3(uFlow[1].xy,0.0); }
vec3 flowOut(vec3 q,float age,float tau,float drag,float pace,out vec3 vel,out float swirl){
  float h=max(uFlow[2].z,age/8.0), t=0.0; vec3 p=q, v=vec3(0.0); swirl=0.0;
  for(int j=0;j<8;j++){ if(t>=age) break; float dt=min(h,age-t);
    vec3 next=v+(flowAt(p,tau+t)*pace-v)*(1.0-exp(-dt/drag)); swirl=length(cross(v,next))/max(dot(next,next)*h,1e-4); v=next; p+=v*dt; t+=dt; }
  vel=v; return p; }
vec3 flowIn(vec3 q,float remain,float tau,float pace,out vec3 vel){
  float span=abs(remain), dir=sign(remain), h=max(uFlow[2].z,span/8.0), t=0.0; vec3 p=q, u=vec3(0.0);
  for(int j=0;j<8;j++){ if(t>=span) break; float dt=min(h,span-t); u=flowAt(p,tau-dir*t)*pace; p-=dir*u*dt; t+=dt; }
  vel=u; return p; }
float evenRoll(int particle,uint stream){
  uint state=(uint(particle)+stream*2654435769u)*747796405u+2891336453u, word=((state>>((state>>28u)+4u))^state)*277803737u;
  return float(((word>>22u)^word)>>8u)/16777216.0; }
float strandOf(vec3 q,out vec3 root){
  vec3 cell=floor(q*${CRUMBLE_TUNING.strandsPerUnit.toFixed(2)}); float id=dot(cell,vec3(1.0,57.0,113.0))+uSeed;
  root=(cell+vec3(hh(id*0.731+1.3),hh(id*0.817+4.7),hh(id*0.913+8.1)))/${CRUMBLE_TUNING.strandsPerUnit.toFixed(2)};
  return hh(id*0.619+2.9); }
vec3 strandColour(float tone){
  return uFxAccent>0.5?uFxCol:tone<0.35?${glslColour(STRAND_COLORS.gold)}:tone<0.75?${glslColour(STRAND_COLORS.teal)}:${glslColour(STRAND_COLORS.ice)}; }
vec3 whirl(vec3 q,float k,float anchor,vec3 dice){
  float id=floor(dice.x*${WHIRL_TUNING.ribbons.toFixed(1)})+uSeed, slot=pow(dice.y,1.4), fibre=(floor(dice.z*${WHIRL_TUNING.fibres.toFixed(1)})+0.5)/${WHIRL_TUNING.fibres.toFixed(1)}-0.5, stray=fract(dice.z*${WHIRL_TUNING.fibres.toFixed(1)})-0.5;
  vec2 lean=(vec2(hh(id*1.37+2.1),hh(id*2.11+5.7))*2.0-1.0)*${WHIRL_TUNING.lean.toFixed(2)};
  vec3 axis=normalize(vec3(lean.x,1.0,lean.y)), right=normalize(cross(axis,vec3(0.0,0.0,1.0))), ahead=cross(right,axis), arm=q-uC;
  float width=${WHIRL_TUNING.width.toFixed(2)}*(0.2+0.8*slot), spin=uFxP[0].y*(0.75+0.5*hh(id*4.3+7.7)), from=atan(dot(arm,ahead),dot(arm,right));
  float orbit=mix(${WHIRL_TUNING.nearestOrbit.toFixed(2)},${WHIRL_TUNING.farthestOrbit.toFixed(2)},hh(id*3.71+9.3))+(fibre+0.05*stray)*width;
  float meets=6.2831853*hh(id*5.9+3.3)-sign(spin)*slot*${WHIRL_TUNING.arc.toFixed(2)}+spin*anchor, turn=mod(meets-from+3.1415927,6.2831853)-3.1415927;
  float angle=from+(turn+spin*(uMix-anchor))*k, reach=mix(length(vec2(dot(arm,right),dot(arm,ahead))),orbit,k);
  float height=mix(dot(arm,axis),(hh(id*6.7+1.9)-0.5)*${WHIRL_TUNING.heightSpread.toFixed(2)}+0.05*sin(2.0*angle+id)+0.6*fibre*fibre*width+0.05*stray*width,k);
  return uC+(right*cos(angle)+ahead*sin(angle))*reach+axis*height; }
float settle(float x){ const float zeta=0.45, omega=6.5; float wd=omega*sqrt(1.0-zeta*zeta);
  return 1.0-exp(-zeta*omega*x)*(cos(wd*x)+zeta/sqrt(1.0-zeta*zeta)*sin(wd*x)); }
float structureOrder(vec3 q,vec3 c,float backFirst){
  float fractal=0.5*snoiseGrad(q*1.7+vec3(uSeed,0.0,0.0)).w+0.3*snoiseGrad(q*3.9+vec3(0.0,uSeed,4.1)).w+0.2*snoiseGrad(q*8.3+vec3(7.7,uSeed,0.0)).w;
  float depth=clamp((q.z+1.0)/1.6,0.0,1.0), lum=dot(pow(max(c,vec3(0.0)),vec3(2.2)),vec3(0.2126,0.7152,0.0722));
  return clamp(0.5+0.6*fractal+0.3*(mix(1.0-depth,depth,backFirst)-0.5)+0.15*(lum-0.3),0.0,1.0); }
float burnFront(vec3 q){ vec2 s=onPlane(q,0.0); float d=length((s-uFxP[0].xy)*vec2(1.0,0.85))/uFxP[0].z;
  float f=0.55*snoiseGrad(q*2.3+vec3(uSeed,1.3,0.0)).w+0.3*snoiseGrad(q*5.1+vec3(2.7,uSeed,0.0)).w+0.15*snoiseGrad(q*11.0+vec3(0.0,4.4,uSeed)).w;
  return clamp(d+0.28*f,0.0,1.0); }
float fxOutGain(vec3 q){ return uFx==FX_CO2?0.5+1.8*(1.0-smoothstep(0.0,0.35,jetGap(q))):1.0; }
float fxInGain(){ return uFx==FX_GUST?-0.75:uFx==FX_CO2?0.4:1.0; }
float sweepK(vec3 q){
  if(uFx==FX_BEAM) return clamp((beamAngle(q)-uFxP[0].z)/(uFxP[0].w-uFxP[0].z),0.0,1.0);
  if(uFx==FX_CO2) return clamp(0.6*smoothstep(0.0,0.5,jetGap(q))+0.4*clamp((q.y+1.0)*0.5,0.0,1.0),0.0,1.0);
  float ln=0.5+0.5*dot(q.xy,uSw.xy), rd=clamp(length((q.xy-uSwC)*vec2(1.0,0.8))/(1.0+0.6*length(uSwC)),0.0,1.0); if(uSw.z<0.0) rd=1.0-rd;
  return clamp(mix(ln,rd,abs(uSw.z)),0.0,1.0); }
vec3 flowD(vec3 q,float r,float deb){
  vec3 d=uFl.xyz+normalize(q-uC+vec3(0.0,0.0,0.001))*uFo;
  if(uCurl>0.001) d+=curl(q*1.3+vec3(uSeed*0.37,0.0,uW*0.25),1)*0.85*uCurl;
  return d*uFl.w*(0.6+1.4*r)*mix(0.45,1.0,deb)*exp(uFz*q.z*2.0); }
void main(){
  ivec2 tc=ivec2(gl_FragCoord.xy); int i=tc.y*TARGET_W+tc.x;
  bool same=uSame>0.5;
  vec4 A=texelFetch(uPA,tc,0),CA=texelFetch(uCA,tc,0),B,CB;
  vec3 ca=CA.rgb,cb; vec2 puA,puB; float halfA,halfB; unpack(A,ca,uVA,uWidest.x,puA,halfA);
  if(same){ B=A; CB=CA; cb=ca; puB=puA; halfB=halfA; }
  else { B=texelFetch(uPB,tc,0); CB=texelFetch(uCB,tc,0); cb=CB.rgb; unpack(B,cb,uVB,uWidest.y,puB,halfB); }
  float spreadA=sqrt(halfA/${PLANE_HALF_WIDTH.toFixed(2)}),spreadB=sqrt(halfB/${PLANE_HALF_WIDTH.toFixed(2)});
  float fa=clamp((A.w-0.25)/0.75,0.0,1.0),fb=clamp((B.w-0.25)/0.75,0.0,1.0);
  float va=fa<0.98&&uMaskOcc>0.5?mix(occl(A.xyz,uMaskA,uZsA),1.0,fa):1.0, vb=same?va:fb<0.98&&uMaskOcc>0.5?mix(occl(B.xyz,uMaskB,uZsB),1.0,fb):1.0;
  float fi=float(i),r1=hh(fi*0.1031+1.7),r2=hh(fi*0.1173+3.1),r3=hh(fi*0.1379+5.3),r4=hh(fi*0.1559+7.9),r5=hh(fi*0.1733+9.1),r6=hh(fi*0.1913+11.3),r7=hh(fi*0.2087+13.1),r8=hh(fi*0.2269+15.7),r9=hh(fi*0.2441+17.9);

  float smA=CA.a*4.0, smB=CB.a*4.0;
  float bodyA=bodyK(A.xyz,uMaskA,uHasMask.x);
  vec3 qa=relief(A.xyz,smA,A.w,r9,bodyA,uEdge.x,uThick.x), qb=same?qa:relief(B.xyz,smB,B.w,r9,bodyK(B.xyz,uMaskB,uHasMask.y),uEdge.y,uThick.y);

  bool needO=uMode==1||(uMix>0.0&&uMix<1.0), needLift=uLift!=0.0||uLiftA!=0.0;
  float nA=0.5,oA=0.0;
  if(needO||needLift) nA=clamp(0.5+0.9*snoiseGrad(A.xyz*1.1+vec3(3.1,1.7,0.0)).w,0.0,1.0);
  if(needO){
    float nAs=uSeed==0.0?nA:clamp(0.5+0.9*snoiseGrad(A.xyz*1.1+vec3(3.1,1.7,uSeed)).w,0.0,1.0);
    oA=clamp(mix(0.9*nAs+0.1*r1,sweepK(A.xyz),uSw.w),0.0,1.0);
    if(uDepthOrder>0.0) oA=mix(oA,0.3*oA+0.7*clamp((qa.z+1.0)/1.6,0.0,1.0),uDepthOrder);
    if(uFx==FX_INK||uFx==FX_PUSH||uFx==FX_CRUMBLE) oA=mix(oA,structureOrder(qa,ca,1.0),uFx==FX_INK?1.0:uFx==FX_PUSH?0.4:${CRUMBLE_TUNING.raggedness.toFixed(2)});
    else if(uFx==FX_EMBER) oA=burnFront(qa);
    else if(uFx==FX_RACK) oA=${RACK_TUNING.swapFrom.toFixed(3)}+${RACK_TUNING.swapSpread.toFixed(3)}*oA;
    if(uFx==FX_CRUMBLE) oA*=mix(${(1 - CRUMBLE_TUNING.outlineLead).toFixed(2)},1.0,bodyA); }
  float deb=step(r8,uDebris), m, fl, ign, side=1.0, gsel, vis, flag, smul, cr=0.0, flightAge=0.0, flightWeight=0.0, flightColorWeight=0.0, flowSpeed=0.0, flowSwirl=0.0, fxRim=0.0, fxBokeh=0.0, strandTone=0.0, inStrand=0.0;
  vec3 p, col, rest;
  if(uMode==0){
    m=clamp((uMix-oA*uStagger)/max(1.0-uStagger,0.001),0.0,1.0); m=m*m*(3.0-2.0*m);
    fl=4.0*m*(1.0-m); ign=fl*deb; gsel=m; flightAge=0.5*fl; flightWeight=smoothstep(0.0,0.1,fl); flightColorWeight=flightWeight;
    rest=mix(qa,qb,m); p=rest; col=mix(ca,cb,m); vis=mix(va,vb,m); flag=mix(A.w,B.w,m); smul=mix(smA,smB,m);
    if(uFl.w>0.0005&&fl>0.001) p+=flowD(mix(qa,qb,0.5),r4,deb)*fl;
  } else {
    float nBo=clamp(0.5+0.9*snoiseGrad(B.xyz*1.1+vec3(3.1,1.7,uSeed)).w,0.0,1.0);
    float sB=sweepK(B.xyz); if(uFx==FX_CO2) sB=1.0-sB;
    float oB=clamp(mix(0.9*nBo+0.1*r1,sB,uSw.w),0.0,1.0);
    if(uDepthOrder>0.0) oB=mix(oB,0.3*oB+0.7*(1.0-clamp((qb.z+1.0)/1.6,0.0,1.0)),uDepthOrder);
    if(uFx==FX_INK||uFx==FX_PUSH||uFx==FX_CRUMBLE) oB=mix(oB,structureOrder(qb,cb,0.0),uFx==FX_INK?1.0:uFx==FX_PUSH?0.4:${CRUMBLE_TUNING.raggedness.toFixed(2)});
    else if(uFx==FX_EMBER) oB=burnFront(qb);
    else if(uFx==FX_RACK) oB=${RACK_TUNING.swapFrom.toFixed(3)}+${RACK_TUNING.swapSpread.toFixed(3)}*oB;

    bool gathers=(uFx==FX_CRUMBLE||uFx==FX_WHIRL)&&r7<uFxP[0].x;
    if(gathers&&uFx==FX_WHIRL){ oA*=${WHIRL_TUNING.leavesWithin.toFixed(2)}; oB=mix(${WHIRL_TUNING.landsAfter.toFixed(2)},1.0,oB); }
    float Lo=uLo, sO=max(1.0-Lo-uHand-0.02,0.05), aO=oA*sO, mo=clamp((uMix-aO)/Lo,0.0,1.0);
    float aIn=oB*sO+uHand, aG=aO+0.6*Lo; bool onTime=hh(fi*0.2617+19.3)<0.5&&!gathers;
    float aI=onTime?aIn:max(aIn,aG), Li=max(min(Lo,1.0-aI),0.05), mi=clamp((uMix-aI)/Li,0.0,1.0);
    if(mi<=0.0){
      rest=qa; p=qa;
      bool flows=true; float leaves=aO, flown=mo*Lo, drag=0.06, pace=1.0; vec3 root=qa;
      if(uFx==FX_EMBER){ float ember=step(r7,uFxP[0].w); drag=mix(0.3,0.08,ember); pace=mix(0.5,1.2,ember); fxRim=mo>0.0?0.0:smoothstep(aO-uFxP[1].x,aO,uMix); }
      else if(uFx==FX_RACK&&r7<uFxP[0].x&&dot(ca,vec3(0.3,0.59,0.11))>0.45){ leaves=0.05+0.25*r6; flown=max(uMix-leaves,0.0); drag=uFlow[2].w; pace=0.6+0.8*r5; fxBokeh=smoothstep(leaves,leaves+0.12,uMix); }
      else if(uFx==FX_INK){ float stray=step(1.0-uFxP[0].x,r7); drag=mix(0.06,uFlow[2].w*(0.5+1.5*r6),stray); pace=mix(1.0,0.5+1.0*r5,stray); }
      else if(uFx==FX_CRUMBLE){ drag=uFlow[2].w; pace=gathers?0.35+1.3*r5:0.2+0.7*r5; if(gathers) strandTone=strandOf(qa,root); }
      else flows=uFx==FX_PUSH;
      if(flows){ vec3 v; p=flowOut(root,flown*uFlow[2].y,uFlow[2].x+leaves*uFlow[2].y,drag,pace,v,flowSwirl); flowSpeed=length(v); if(uFx==FX_PUSH) p+=pushAxis()*uFxP[0].x*mo*mo; p+=(qa-root)*mix(1.0,${CRUMBLE_TUNING.tightness.toFixed(2)},smoothstep(0.0,0.45,mo)); }
      else if(uFx==FX_TORNADO) p=funnel(qa,mo,r2,r6,1.0);
      else if(uFx==FX_SMOKE) p=smokeDrift(qa,mo);
      else if(uFx!=FX_WHIRL&&mo>0.0&&uFl.w>0.0005) p+=flowD(qa,r4,deb)*(mo*mo)*fxOutGain(qa);
      col=ca; vis=va; flag=A.w; smul=smA; gsel=0.0;
      side=uFx==FX_INK?1.0-smoothstep(0.45,1.0,mo):1.0-smoothstep(0.12,0.7,mo); fl=smoothstep(0.0,0.2,mo); flightAge=mo; flightWeight=smoothstep(0.0,0.1,mo); flightColorWeight=flightWeight;
      if(aI<aG) side*=1.0-smoothstep(max(aI-0.06,0.0),aI,uMix);
      if(fxBokeh>0.0) side=1.0-smoothstep(aI-0.12,aI,uMix);
      if(gathers){ flightWeight=0.0; flightColorWeight=0.0; if(uFx==FX_CRUMBLE){ inStrand=smoothstep(0.0,0.3,mo); side=1.0-smoothstep(0.4,1.0,mo); } else side=1.0; }
      ign=smoothstep(0.0,0.08,mo)*(1.0-smoothstep(0.2,0.6,mo)); cr=smoothstep(0.05,0.55,mo)*side;
    } else {
      float e=1.0-mi; rest=qb; p=qb; if(uFx==FX_CRUMBLE) gathers=r7<uFxP[0].y;
      bool flows=uFx==FX_PUSH||uFx==FX_INK; float left=1.0-mix(settle(mi),1.0,smoothstep(0.85,1.0,mi)), lands=aI+Li, ahead=left*Li, pace=1.0; vec3 root=qb;
      if(uFx==FX_INK) pace=mix(1.0,0.5+1.0*r5,step(1.0-uFxP[0].x,r7));
      else if(uFx==FX_RACK&&r7<uFxP[0].x&&dot(cb,vec3(0.3,0.59,0.11))>0.45){ flows=true; lands=0.75+0.2*r6; ahead=max(lands-uMix,0.0); pace=0.6+0.8*r5; fxBokeh=1.0-smoothstep(lands-0.1,lands,uMix); }
      else if(uFx==FX_CRUMBLE){ flows=true; ahead=e*e*Li; pace=gathers?0.35+1.3*r5:0.2+0.7*r5; if(gathers) strandTone=strandOf(qb,root); }
      if(flows){ vec3 v; p=flowIn(root,ahead*uFlow[2].y,uFlow[2].x+lands*uFlow[2].y,pace,v); flowSpeed=length(v); if(uFx==FX_PUSH){ vec3 core=uC-pushAxis()*uFxP[0].y; p=mix(p,core+(p-core)*0.25,left*left); } p+=(qb-root)*mix(1.0,${CRUMBLE_TUNING.tightness.toFixed(2)},smoothstep(0.05,0.6,e)); }
      else if(uFx==FX_TORNADO) p=funnel(qb,e,r2,r6,-1.0);
      else if(uFx==FX_SMOKE) p=smokeDrift(qb,e);
      else if(uFx!=FX_WHIRL&&e>0.0&&uFl.w>0.0005) p+=flowD(qb,r4,deb)*(e*e)*fxInGain();
      col=cb; vis=vb; flag=B.w; smul=smB; gsel=1.0;
      side=uFx==FX_INK?smoothstep(0.0,0.2,mi):smoothstep(0.05,0.6,mi); fl=1.0-smoothstep(0.7,1.0,mi); flightAge=e; flightColorWeight=smoothstep(0.0,0.1,e);
      if(uFx==FX_INK) col=mix(ca,cb,smoothstep(0.05,0.6,mi));
      if(uFx==FX_RACK) side=smoothstep(0.0,0.15,mi);
      else if(uFx==FX_EMBER) side=smoothstep(0.1,0.8,mi);
      if(gathers){ flightColorWeight=0.0; if(uFx==FX_CRUMBLE){ inStrand=smoothstep(0.0,0.4,e); side=smoothstep(0.0,0.4,mi); } else side=1.0; }
      ign=0.4*smoothstep(0.35,0.6,mi)*(1.0-smoothstep(0.65,1.0,mi)); cr=(1.0-smoothstep(0.1,0.65,mi))*side;
    }

    if(uFx==FX_WHIRL){ float turned=mi<=0.0?smoothstep(0.0,0.6,mo):smoothstep(0.0,0.65,1.0-mi); strandTone=hh(floor(r2*${WHIRL_TUNING.ribbons.toFixed(1)})*7.3+uSeed); p=whirl(rest,gathers?turned:turned*${WHIRL_TUNING.loosePull.toFixed(2)},mi<=0.0?aO:aI+Li,vec3(r2,evenRoll(i,1u),evenRoll(i,2u))); if(gathers) inStrand=turned; }
    if(uFx==FX_RACK){ p+=(uEye-p)*uFxP[0].z*fxBokeh*(0.6+0.4*r4); p=uC+(p-uC)*(1.0+uFxP[0].y); }
    if(uWave>0.0005&&cr>0.001){ p.z+=uWave*cr; p.xy+=normalize(p.xy-uSwC+vec2(0.0001))*uWave*0.25*cr*abs(uSw.z); }
  }
  float dustW=smoothstep(1.6,2.2,smul)*step(0.99,flag), photoW=clamp((flag-0.25)/0.75,0.0,1.0);
  vec3 base=rest;

  vec2 pushSpan=vec2(2.0*mix(halfA,halfB,gsel),-2.0);
  float pushed=0.0;
  { vec2 D=mix(puA,puB,gsel)*pushSpan; float dm=length(D)*uPush;
    if(dm>0.0005&&dustW<0.5){
      float hold=1.0-fl, share=min(dm*5.0,0.45), loose=smoothstep(0.0,0.06,share-r7)*hold;
      pushed=loose;
      vec2 bend=D*uPush*0.1*hold; rest.xy+=bend;
      p.xy+=bend+D*uPush*loose*(0.6+1.8*r4);
      p.z+=dm*(r2-0.3)*1.2*loose;
      if(uPushSwirl>0.001) p+=curl(base*2.2+vec3(0.0,0.0,uW*0.6),1)*dm*uPushSwirl*loose; } }

  float spray=0.0,sprayAge=0.0; vec3 sprayShift=vec3(0.0);
  { vec2 D=mix(puA,puB,gsel)*pushSpan; float motion=length(D);
    if(uSpray>0.0&&motion>uSprayFrom*0.5&&dustW<0.5){
      float drive=smoothstep(uSprayFrom*0.5,uSprayFrom*2.0,motion)*smoothstep(-0.02,0.12,mix(A.z,B.z,gsel));
      spray=smoothstep(0.0,0.05,drive*uSpray-hh(fi*0.4127+31.3))*(1.0-fl);
      if(spray>0.0){
        float cycle=uSprayLife*(0.7+0.6*r6);
        sprayAge=fract(uW/cycle+r5);
        vec2 along=D/motion;
        vec3 travel=vec3(along*(0.5+r4),0.0)+vec3(r2-0.5,r3-0.5-0.5*sprayAge,(r8-0.5)*2.0)*0.35;
        travel+=curl(base*2.5+vec3(0.0,0.0,uW*0.8),1)*0.6;
        sprayShift=travel*uSprayLength*sprayAge; } } }

  float subjectW=mix(uEdge.x,uEdge.y,gsel)>1.5?smoothstep(-0.02,0.12,mix(A.z,B.z,gsel)):photoW;
  float holdK=1.0-0.8*uSubjectHold*subjectW;
  float dissolve=0.0,dissolveAge=0.0; vec3 dissolveShift=vec3(0.0);
  if(uBgDissolve>0.0&&dustW<0.5){
    dissolve=smoothstep(0.0,0.05,uBgDissolve*(1.0-subjectW)-hh(fi*0.6131+51.7))*(1.0-fl)*(1.0-spray);
    if(dissolve>0.0){
      dissolveAge=fract(uW/(3.5*(0.7+0.6*r6))+r9);
      vec3 drift=curl(base*1.2+vec3(0.0,0.0,uW*0.15),1)*0.9+vec3((r2-0.5)*0.3,0.45,(r3-0.5)*0.4);
      dissolveShift=drift*uBgDrift*dissolveAge; } }

  float loc=mix(1.0,fl,uLocal), ampA=mix(0.08,1.0,deb);
  float amp=mix(ampA,mix(0.4,1.0,deb)*fl,uLocal), alpha=uOpacity*side*(1.0-(1.0-deb)*0.85*uBell*(1.0-uLocal));
  vec3 rd=normalize(p-uC+(vec3(r2,r3,r4)-0.5)*0.9+vec3(0.0,0.0,0.001)), rb=normalize(vec3(rd.xy,rd.z*0.35-0.18));
  float bd=uBurst*(0.35+1.65*r4*r4)*amp; p+=rb*bd; float burstFade=1.0/(1.0+0.9*bd*bd);
  float tu=(uTurb*amp+uTurbA*ampA)*holdK, lf=uLift*amp+uLiftA*ampA, swk=uSwirl*amp+uSwirlA*ampA;

  float nB=0.5; if(tu>0.0005||swk!=0.0||lf!=0.0) nB=clamp(0.5+0.9*snoiseGrad(base*0.7+vec3(-5.3,2.9,1.3)).w,0.0,1.0);
  if(tu>0.0005) p+=curl(base*uNST*0.8+vec3(0.0,0.0,uW*uEvo),min(uOct,2))*tu*(0.35+1.3*nB*nB+0.15*r2);
  float sw=swk*(0.35+1.1*nB+0.1*r3)/(1.0+0.35*dot(p.xz-uC.xz,p.xz-uC.xz)); p=rotY(p-uC,sw)+uC;
  p.y+=lf*(0.25+1.2*nA+0.2*r1); p.xz+=(vec2(nB,r3)-0.5)*lf*0.9;
  p=mix(p,uC+(vec3(r2,r3,r4)-0.5)*0.03,uCollapse*(0.82+0.18*r2));
  float mov=length(p-rest);
  bool settled=fl<0.3||distance(qa,qb)<0.05;
  float ring=0.0,torn=0.0; vec3 fallLife=vec3(1.0),fallOther=vec3(0.0);
  if(r2<0.07&&uRing>0.002){ float a=r1*6.2832,rr=uRingR*(0.9+0.2*r3); vec3 rp=uC+vec3(cos(a)*rr,(r4-0.5)*0.02*rr+sin(a)*rr*0.55,sin(a)*rr*0.83); p=mix(p,rp,clamp(uRing*1.5,0.0,1.0)); ring=uRing; }
  if(uBreathe>0.0&&dustW<0.5) p+=curl(rest*1.4+vec3(0.0,0.0,uW*0.11),1)*uBreathe*(1.0-0.55*photoW)*(0.75+0.5*r5)*holdK;

  vec3 pw; float L=max(uLife*(1.0+uLifeVar*(2.0*r6-1.0)),0.001), ph=r5*L, k=floor((uT-ph)/L), tb=ph+k*L, grip=uGrip*(1.0+uGripVar*(2.0*r7-1.0))*(1.0+3.0*uSubjectHold*subjectW);
  bool canTear=uCalm<0.5&&hh(fi*0.3011+21.7)<uTearMax;
  if(canTear&&airspeedAt(tb,rest)>grip){
    torn=1.0; spray=0.0; dissolve=0.0;
    float wb=motRow(3,tb).w, e=max(uW-wb,0.0), age=uT-tb;
    vec3 p0=motApply(tb,p), v0=(p0-motApply(tb-1.0/30.0,p))*30.0*uInherit;
    pw=p0+flight(p0,v0,e,wb,tb); fallLife=fallCurvesAt(age/L,fallOther); alpha*=fallLife.y*(1.0-smoothstep(0.9,1.0,age/L)); smul*=fallLife.x;
  } else {
    pw=motApply(uT,p+sprayShift*spray+dissolveShift*dissolve);
    if(canTear&&airspeedAt(tb-L,rest)>grip){ float a=clamp((uT-tb)/uReform,0.0,1.0); alpha*=a*a*(3.0-2.0*a); }
    if(spray>0.0){
      vec3 sprayOther; vec3 sprayLife=fallCurvesAt(sprayAge,sprayOther);
      alpha*=mix(1.0,sprayLife.y*(1.0-smoothstep(0.9,1.0,sprayAge)),spray); smul*=mix(1.0,sprayLife.x,spray);
      if(spray>0.5){ torn=1.0; fallLife=sprayLife; fallOther=sprayOther; } }
    if(dissolve>0.0){
      vec3 dustOther; vec3 dustLife=fallCurvesAt(dissolveAge,dustOther);
      alpha*=mix(1.0,dustLife.y*(1.0-smoothstep(0.9,1.0,dissolveAge)),dissolve); smul*=mix(1.0,dustLife.x,dissolve);
      if(dissolve>0.5){ torn=1.0; fallLife=dustLife; fallOther=dustOther; } }
  }
  vec3 flightLife=vec3(1.0),flightOther=vec3(0.0);
  flightWeight*=(1.0-dustW)*(1.0-torn); flightColorWeight*=(1.0-dustW)*(1.0-torn);
  if(flightWeight>0.0||flightColorWeight>0.0) flightLife=fallCurvesAt(flightAge,flightOther);
  alpha*=mix(1.0,flightLife.y,flightWeight); smul*=mix(1.0,flightLife.x,flightWeight);
  float glow=(uGlow*loc+uGlowA)*(0.6+0.8*r4);
  alpha*=burstFade*mix(1.0,(0.18+2.2*pow(r6,6.0))*uDustK,dustW);
  alpha*=1.0-uPushFade*pushed*(0.3+0.7*r6); smul*=1.0-0.4*pushed;
  vec3 lin=pow(max(col,vec3(0.0)),vec3(2.2));
  float lifeColorPick=uFallColor>0?step(hh(fi*0.5279+41.1),uFallColorShare):0.0;
  if(torn>0.5) lin=mix(lin,(uFallColor==1?lin:uFallFirstColor)*fallLife.z+fallOther,lifeColorPick);
  else if(flightColorWeight>0.0) lin=mix(lin,(uFallColor==1?lin:uFallFirstColor)*flightLife.z+flightOther,flightColorWeight*lifeColorPick);
  float l=dot(lin,vec3(0.2126,0.7152,0.0722));
  float red=clamp((col.r-max(col.g,col.b))*2.2,0.0,1.0);
  lin=mix(lin,mix(vec3(l),lin,red),uMono)*uTint*mix(uGA,uGB,gsel);
  lin=mix(lin,vec3(1.0,0.92,0.86)*max(l,0.25),clamp(glow*0.3,0.0,0.5));
  if(uTwinkle>0.0) lin*=1.0+uTwinkle*holdK*(1.0-dustW)*step(0.75,r9)*pow(0.5+0.5*sin(uW*(0.8+1.6*r9)+r8*6.2832),12.0);
  if(r1>0.95) lin=mix(lin,uAcc*1.4,clamp(glow*0.9,0.0,1.0));
  lin*=1.0+pushed*(0.5+1.5*r6*r6);
  lin*=1.0+spray*(1.2+2.5*r6*r6); smul*=1.0-0.45*spray;
  if(uGlint>0.0&&dustW<0.5){
    vec3 facet=normalize(vec3(r2-0.5,r3-0.5,0.0)*1.6+vec3(0.0,0.0,1.0)+0.2*vec3(sin(uW*0.7+r5*6.2832),cos(uW*0.9+r6*6.2832),0.0));
    vec3 halfway=uGlintLight+normalize(uEye-rest);
    float spec=pow(max(dot(facet,halfway),0.0)/max(length(halfway),0.0001),uGlintSharp);
    lin+=uGlintColor*spec*uGlint*(0.2+l); }

  float ig=clamp(ign*uIgn,0.0,1.5)*(1.0-dustW);
  if(ig>0.001) lin=mix(lin,mix(uAcc*1.3,vec3(1.0,0.93,0.86),step(0.7,r3)*deb)*(l*1.6+0.02),clamp(ig*0.8,0.0,0.85));
  float crl=clamp(cr*uCrest,0.0,1.5)*(1.0-dustW);
  float own=mix(uOwnColour.x,uOwnColour.y,gsel)*(1.0-dustW); vec3 fxCol=mix(uFxCol,lin/max(l,0.02),own);
  if(crl>0.001) lin=mix(lin,fxCol*(l*1.3+0.04),clamp(crl*0.6,0.0,0.7));
  float fxTint=0.0, fxBoost=0.0, inAir=(1.0-dustW)*smoothstep(0.0,0.3,flightAge), blown=min(uBurst,1.0)*own, vivid=blown;
  float landing=smoothstep(0.0,0.12,flightAge)*(uFx==FX_TORNADO?1.0-smoothstep(0.15,0.4,flightAge):1.0);
  alpha*=mix(1.0,${BURST_PHOTO_OPACITY.toFixed(3)},blown)*mix(1.0,${BACKGROUND_FLIGHT_OPACITY.toFixed(3)},own*float(uFx!=0)*(1.0-subjectW)*landing);
  if(uFx==FX_BEAM){ float off=(beamAngle(rest)-uFxP[1].x)/uFxP[1].y, hit=exp(-off*off)*uFxP[1].z*(1.0-dustW); lin=mix(lin,uFxCol*(l*1.3+0.25),0.85*hit); fxBoost=2.2*hit; vivid=inAir*(1.0-hit)*own; }
  else if(uFx==FX_GUST){ fxTint=0.5*inAir; vivid=inAir*own; alpha*=1.0-0.4*vivid; }
  else if(uFx==FX_TORNADO){ float inFunnel=smoothstep(0.0,mix(0.4,0.15,own),flightAge)*(1.0-dustW); fxTint=0.6*inFunnel; vivid=${TORNADO_TUNING.photoVividness.toFixed(3)}*inFunnel*own; alpha*=mix(1.0,mix(${TORNADO_TUNING.debrisOpacity.toFixed(3)},1.0,deb)*mix(1.0,${TORNADO_TUNING.photoOpacity.toFixed(3)},own),inFunnel); }
  else if(uFx==FX_INK){ float inFlow=(1.0-dustW)*smoothstep(0.0,0.2,flightAge);
    vec3 own=pow(max(mix(ca,cb,gsel),vec3(0.0)),vec3(2.2)); alpha*=mix(1.0,smoothstep(0.015,0.12,dot(own,vec3(0.2126,0.7152,0.0722))),inFlow); smul*=1.0-0.35*inFlow; fxBoost=inFlow*(0.6+1.2*flowSpeed+0.06*min(flowSwirl,12.0));
    lin+=vec3(1.0,0.97,0.94)*step(0.985,r9)*smoothstep(3.0,9.0,flowSwirl)*inFlow*(0.4+l); }
  else if(uFx==FX_EMBER){ float ember=step(r7,uFxP[0].w), released=step(0.001,flightAge)*(1.0-gsel);
    float heat=gsel>0.5?0.0:max(fxRim,released*(1.0-smoothstep(0.0,mix(0.12,0.6,ember),flightAge)));
    vec3 hot=mix(vec3(0.35,0.02,0.01),mix(vec3(1.0,0.22,0.04),vec3(1.0,0.75,0.45),smoothstep(0.8,1.0,heat)),smoothstep(0.1,0.6,heat));
    lin=mix(lin,hot*(0.3+1.0*heat),smoothstep(0.0,0.3,heat)); fxBoost=heat*heat*mix(0.3,2.2,ember); smul*=1.0+0.6*ember*released;
    alpha*=mix(1.0,mix(0.12,1.0,ember),released*smoothstep(0.15,0.5,flightAge));
    if(gsel>0.5) lin=mix(lin,vec3(1.0,0.8,0.6)*(l*2.0+0.1),0.3*smoothstep(0.6,1.0,flightAge)); }
  else if(uFx==FX_PUSH){ lin=mix(lin,fxCol*(l*1.3+0.02),0.55*inAir); vivid=inAir*own; smul*=1.0+0.8*inAir; alpha*=1.0-mix(0.35,0.65,own)*inAir; fxBoost=inAir*0.4*flowSpeed; }
  else if(uFx==FX_RACK){ fxBoost=mix(3.5,1.5,own)*fxBokeh*(1.0-dustW); vivid=fxBokeh*own; smul*=1.0+1.5*fxBokeh; }
  else if(uFx==FX_CRUMBLE){ float gathered=inStrand*(1.0-dustW); lin=mix(lin,strandColour(strandTone)*(l*1.2+0.05),${CRUMBLE_TUNING.tint.toFixed(2)}*gathered); vivid=inAir*own*(1.0-gathered); smul*=mix(1.0,${CRUMBLE_TUNING.size.toFixed(2)},inAir); fxBoost=inAir*(${CRUMBLE_TUNING.lift.toFixed(2)}+${CRUMBLE_TUNING.spark.toFixed(1)}*step(${(1 - CRUMBLE_TUNING.sparkShare).toFixed(3)},r9)); }
  else if(uFx==FX_WHIRL){ float gathered=inStrand*(1.0-dustW); lin=mix(lin,strandColour(strandTone)*(l*0.6+0.35),${WHIRL_TUNING.tint.toFixed(2)}*gathered); vivid=inAir*own*(1.0-gathered); alpha*=mix(1.0,${WHIRL_TUNING.opacity.toFixed(2)}*(1.0-0.75*r4),gathered); smul*=mix(1.0,${WHIRL_TUNING.size.toFixed(2)},gathered); fxBoost=${WHIRL_TUNING.lift.toFixed(2)}*gathered; }
  else if(uFx==FX_CO2){ fxTint=0.8*(1.0-smoothstep(0.0,0.3,jetGap(rest)))*smoothstep(0.0,0.4,flightAge)*(1.0-dustW); fxBoost=0.6*fxTint; vivid=inAir*own; alpha*=1.0-0.4*vivid; }
  if(fxTint>0.001) lin=mix(lin,fxCol*(l*1.3+0.25*(1.0-own)),clamp(fxTint,0.0,0.92));
  if(vivid>0.001) lin=max(mix(vec3(dot(lin,vec3(0.2126,0.7152,0.0722))),lin,1.0+${FLIGHT_VIVIDNESS.toFixed(3)}*vivid),vec3(0.0));
  if(uFx==FX_SMOKE){ float haze=smoothstep(0.0,0.5,flightAge)*(1.0-dustW); lin=mix(lin,vec3(l)*vec3(0.85,0.9,1.0)*0.45,0.8*haze); smul*=1.0+1.6*haze; alpha*=1.0-0.45*haze; }
  lin=mix(lin,mix(vec3(1.0,0.95,0.9)*1.1,uAcc*1.2,step(0.6,r3)),ring);
  float fth=mix(edgeF(A,uEdge.x,halfA),edgeF(B,uEdge.y,halfB),gsel);
  oC=vec4(lin*mix(uBg,1.0,photoW)*vis*uGain*(1.0+1.3*glow*(1.0-0.8*ring))*(1.0+1.8*ig)*(1.0+1.1*crl)*(1.0+fxBoost),
          smul*mix(spreadA,spreadB,gsel)*(1.0+0.7*glow*(1.0-ring))*(1.0-0.3*clamp(ig,0.0,1.0))*(1.0+uSizeVar*(2.0*r3-1.0))*(1.0+0.25*fxBoost));

  float solid=(settled&&mov<0.05&&torn<0.5&&spray<0.05&&dissolve<0.05&&dustW<0.5&&ring<0.002&&alpha>0.5)?1.0:0.0, test=(bd<0.05&&ring<0.002)?(photoW<0.5?2.0:1.0):0.0;
  oP=vec4(pw,clamp(alpha*fth,0.0,3.9)+4.0*(solid+2.0*test));
}`;
export const FS_FORM = formShader(`const int uFx=${TRANSITION_FX.none};`);
export const FS_FORM_EFFECTS = formShader('uniform int uFx;');

export const FS_EMIT = `#version 300 es
precision highp float; precision highp int; precision highp sampler2D;
uniform sampler2D uEm,uSrcP,uSrcC,uSrcV; uniform float uSrcWidest;
uniform int uType,uDir,uMode,uColorMode,uOpLife,uSrcN,uEmN;
uniform float uT,uW,uT0,uT1,uTB,uRateMax,uLife,uLifeVar,uSizeVar,uSpread,uDirX,uDirY,uVelVar,uInheritE,uGain,uSeed;
uniform vec3 uSizeXYZ,uColA,uFirstStopColor;
const int LIFE_SAMPLES=${LIFE_CURVE_SAMPLES};
uniform float uSizeCurve[LIFE_SAMPLES],uFirstStopWeight[LIFE_SAMPLES];
uniform vec3 uOtherStops[LIFE_SAMPLES];
layout(location=0) out vec4 oP; layout(location=1) out vec4 oC;
${GRID}
${NOISE}
${PHYS}
${VIDEO}
vec4 emRow(int r,float t){ float f=clamp(t*TABLE_HZ,0.0,float(uEmN)-1.001); int n=int(f); float u=f-float(n); return mix(texelFetch(uEm,ivec2(n,r),0),texelFetch(uEm,ivec2(n+1,r),0),u); }
vec3 sph(float a,float b){ float z=2.0*a-1.0,r=sqrt(max(0.0,1.0-z*z)),ph=6.2831853*b; return vec3(r*cos(ph),z,r*sin(ph)); }
float lifePosition(float age){ return clamp(age,0.0,1.0)*float(LIFE_SAMPLES-1); }
int lifeIndex(float position){ return min(int(position),LIFE_SAMPLES-2); }
float sizeOverLife(float age){ float position=lifePosition(age); int index=lifeIndex(position); return mix(uSizeCurve[index],uSizeCurve[index+1],position-float(index)); }
vec3 colorOverLife(float age,vec3 firstColor){
  float position=lifePosition(age); int index=lifeIndex(position); float blend=position-float(index);
  float firstWeight=mix(uFirstStopWeight[index],uFirstStopWeight[index+1],blend);
  return firstColor*firstWeight+mix(uOtherStops[index],uOtherStops[index+1],blend); }
void main(){
  ivec2 tc=ivec2(gl_FragCoord.xy); int j=tc.y*TARGET_W+tc.x; float fj=float(j)+uSeed;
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
    int idx=int(h3*float(uSrcN-1)); ivec2 st=ivec2(idx%TARGET_W,idx/TARGET_W); vec4 sp=texelFetch(uSrcP,st,0); vec4 sc=texelFetch(uSrcC,st,0);
    if(sc.a*4.0>1.6) return;
    vec3 srcColor=sc.rgb;
    if(sp.w>1.5){ vec2 vu; float halfWidth; srcColor=videoPoint(sp,uSrcV,uSrcWidest,vu,halfWidth); if(abs(sp.x)>halfWidth||abs(sp.y)>1.0) return; }
    src=sp.xyz; birth=motApply(tb,src)+epos; if(uColorMode==2||uColorMode==3) col=pow(srcColor,vec3(2.2));
  }
  vec3 rnd=sph(h6,h7),dir;
  if(uDir==0) dir=(uType==0||length(birth-epos)<1e-4)?rnd:normalize(birth-epos);
  else if(uDir==1) dir=rnd;
  else if(uDir==2){ float p=radians(uDirX),hd=radians(uDirY); dir=vec3(cos(p)*sin(hd),sin(p),cos(p)*cos(hd)); }
  else if(uDir==3){ float a=6.2831853*h6; dir=vec3(cos(a),0.0,sin(a)); }
  else {
    const float dt=1.0/TABLE_HZ;
    vec3 mv=(emRow(0,tb).xyz-emRow(0,tb-dt).xyz)/dt;
    mv+=fromLayer?(motApply(tb,src)-motApply(tb-dt,src))/dt:(centreAt(tb)-centreAt(tb-dt))/dt;
    dir=length(mv)>1e-3?normalize(mv)*(uDir==5?-1.0:1.0):rnd;
  }
  if(uDir!=1) dir=normalize(mix(dir,rnd,clamp(uSpread,0.0,1.0))+vec3(0.0,1e-5,0.0));
  vec3 v0=dir*e1.x*(1.0+uVelVar*(2.0*h8-1.0));
  if(uInheritE>0.0){ vec3 ev=(emRow(0,tb).xyz-emRow(0,tb-1.0/30.0).xyz)*30.0; if(fromLayer) ev+=(motApply(tb,src)-motApply(tb-1.0/30.0,src))*30.0; v0+=ev*uInheritE; }
  float wb=motRow(3,tb).w,e=max(uW-wb,0.0);
  vec3 pw=birth+flight(birth,v0,e,wb,tb);
  float a=clamp(age/life,0.0,1.0);
  float sz=sizeOverLife(a);
  float op=uOpLife==0?(1.0-a):uOpLife==1?smoothstep(0.0,0.12,a)*(1.0-smoothstep(0.6,1.0,a)):1.0;
  if(uColorMode==1) col=colorOverLife(a,uFirstStopColor);
  else if(uColorMode==3) col=colorOverLife(a,col);
  oP=vec4(pw,clamp(op*e1.y,0.0,3.9)); oC=vec4(col*e1.z*uGain,sz*(1.0+uSizeVar*(2.0*h9-1.0)));
}`;

const EMIT = `
uniform mat4 uVP1,uVP0; uniform vec2 uRes; uniform float uPx,uFocus,uAper,uMaxLen,uFog,uSpark,uSegN;
out vec2 vL; out float vHL; out float vR; out vec3 vCol; out float vK;
out float vD; flat out float vOcc; out float vCover; out vec2 vFrontUv;
float gOcc=1.0,gCover=0.0;
void hide(){ gl_Position=vec4(2.0,2.0,2.0,1.0); vCol=vec3(0.0); vL=vec2(0.0); vHL=0.0; vR=1.0; vK=0.0; vD=0.0; vOcc=0.0; vCover=0.0; vFrontUv=vec2(0.0); }
vec2 hidingBorderShift(){ float particle=float(gl_InstanceID),turn=6.2831853*fract(sin(particle*0.0137)*43758.5453),far=sqrt(fract(sin(particle*0.0291+2.0)*24634.6345));
  return ${HIDING_BORDER_SOFTNESS_SHARE.toFixed(6)}*far*vec2(cos(turn)*uRes.y/uRes.x,sin(turn)); }

void emit(vec3 p1,vec3 p0,float rad,vec3 col,float tk){
  vec4 c1=uVP1*vec4(p1,1.0),c0=uVP0*vec4(p0,1.0);
  if(c1.w<0.06||c0.w<0.06){ hide(); return; }
  vD=c1.w; vOcc=gOcc;
  vec2 s1=(c1.xy/c1.w*0.5+0.5)*uRes,s0=(c0.xy/c0.w*0.5+0.5)*uRes,dv=s1-s0; float L=length(dv);
  vec2 u=L>0.001?dv/L:vec2(1.0,0.0),n=vec2(-u.y,u.x);
  if(L>uMaxLen){ L=uMaxLen; s0=s1-u*L; }
  float d=c1.w,rb=rad*uPx/d,coc=0.5*uAper*uPx*abs(d-uFocus)/d;
  float spk=clamp(tk*uSpark,0.0,1.0), Lf=L*max(uSegN,1.0), thin=spk*smoothstep(1.5,10.0,Lf/max(rb,0.3));
  float sharp=rb*(1.0-0.55*thin), r=clamp(sharp+coc,0.5,0.094*uRes.y); sharp=clamp(sharp,0.5,r);
  float energy=rb*rb/(r*r+r*L);
  energy*=1.0-0.45*smoothstep(0.03*uRes.y,0.09*uRes.y,r);
  float fog=mix(1.0,exp(-max(d-uFocus,0.0)*0.45),uFog)*smoothstep(0.25,0.9,d);
  vCol=col*energy*fog; vCover=gCover*energy*fog;
  if(dot(vCol,vec3(1.0))+vCover<1e-5){ hide(); return; }
  float sx=(gl_VertexID&1)==0?-1.0:1.0,sy=(gl_VertexID&2)==0?-1.0:1.0;
  vec2 middle=0.5*(s0+s1),loc=vec2(sx*(0.5*L+r),sy*r),sp=middle+u*loc.x+n*loc.y;
  vFrontUv=(middle+u*sx*(0.5*L+sharp)+n*sy*sharp)/uRes+hidingBorderShift();
  vK=spk*Lf/(Lf+2.0*r+0.001);
  vL=loc; vHL=0.5*L; vR=r; gl_Position=vec4(sp/uRes*2.0-1.0,0.0,1.0);
}`;
export const VS_DRAW = `#version 300 es
precision highp float; precision highp int; precision highp sampler2D;
uniform sampler2D uP1,uP0,uC1; uniform float uSize,uInvDt,uSpdLo,uSpdHi,uSpdAmt,uWt; uniform vec3 uSpdCol;
uniform float uOccMode,uCovers; uniform vec2 uSlice,uJit; uniform vec3 uJitX,uJitY;
${GRID}
${EMIT}
float hh(float n){ return fract(sin(n)*43758.5453123); }
vec3 passShift(float fi,float size,float flags){
  if(uJit.x<=0.0||(flags<4.0&&size>1.9)) return vec3(0.0);
  vec2 jt=(vec2(hh(fi*0.0713+uJit.y*1.37),hh(fi*0.0917+uJit.y*2.11))-0.5)*uJit.x*size;
  return uJitX*jt.x+uJitY*jt.y; }
void main(){
  int i=gl_InstanceID; ivec2 tc=ivec2(i%TARGET_W,i/TARGET_W);
  vec4 P1=texelFetch(uP1,tc,0),P0=texelFetch(uP0,tc,0),C=texelFetch(uC1,tc,0);
  float f1=floor(P1.w*0.25),f0=floor(P0.w*0.25);
  float a=(P1.w-4.0*f1)*step(0.02,P0.w-4.0*f0); if(a<0.002){ hide(); return; }
  gOcc=uOccMode>1.5?0.0:uOccMode>0.5?1.0:floor(f1*0.5);
  gCover=uCovers*a*uWt;
  float spd=length(P1.xyz-P0.xyz)*uInvDt;
  vec3 col=C.rgb; float l=dot(col,vec3(0.2126,0.7152,0.0722)), k=smoothstep(uSpdLo,uSpdHi,spd)*uSpdAmt;
  col=mix(col,uSpdCol*(l*1.7+0.05),k);
  col=mix(col,vec3(l*1.4+0.04),smoothstep(uSpdHi*1.6,uSpdHi*4.5,spd)*0.5*uSpdAmt);
  vec3 shift=passShift(float(i),C.a,f1);
  emit(mix(P1.xyz,P0.xyz,uSlice.x)+shift,mix(P1.xyz,P0.xyz,uSlice.y)+shift,0.5*uSize*C.a,col*a*uWt,smoothstep(uSpdLo,uSpdHi,spd));
}`;
export const FS_STREAK = `#version 300 es
precision highp float; precision highp sampler2D; in vec2 vL; in float vHL; in float vR; in vec3 vCol; in float vK; in float vD; flat in float vOcc; in float vCover; in vec2 vFrontUv; out vec4 o;
uniform sampler2D uFront; uniform vec4 uOccP; uniform float uOccPlate; uniform float uSegI,uSegN;
void main(){ float ax=max(abs(vL.x)-vHL,0.0); float d2=(ax*ax+vL.y*vL.y)/(vR*vR); if(d2>1.0) discard;
  float occ=1.0;
  if(uOccP.x>0.5&&vOcc>0.5){
    float zf=texture(uFront,vFrontUv).r*uOccP.y, eps=vOcc>1.5?uOccPlate:uOccP.z;
    occ=exp(-max(vD-zf-eps,0.0)/uOccP.w); if(occ<0.003) discard; }
  float g=exp(-d2*3.2)*occ;
  vec3 c=vCol*g;
  if(vK>0.001){ float sn=max(uSegN,1.0), u=(sn-uSegI-1.0+clamp((vL.x+vHL+vR)/(2.0*(vHL+vR)),0.0,1.0))/sn;
    c*=mix(1.0,0.3+1.4*u,vK);
    c=mix(c,vec3(max(c.r,max(c.g,c.b)))*vec3(1.0,0.96,0.92),vK*smoothstep(0.55,1.0,u)*0.7); }
  o=vec4(c,vCover*g); }`;
export const VS_DEPTH = `#version 300 es
precision highp float; precision highp int; precision highp sampler2D;
uniform sampler2D uP1,uP0,uC1; uniform mat4 uVP1; uniform vec2 uRes; uniform float uPx,uSize,uFar;
out vec2 vQ;
${GRID}
void main(){
  int i=gl_InstanceID; ivec2 tc=ivec2(i%TARGET_W,i/TARGET_W);
  vec4 P=texelFetch(uP1,tc,0),c=uVP1*vec4(mix(P.xyz,texelFetch(uP0,tc,0).xyz,0.5),1.0);
  if(mod(floor(P.w*0.25),2.0)<0.5||c.w<0.06){ gl_Position=vec4(2.0,2.0,2.0,1.0); vQ=vec2(0.0); return; }
  float r=max(0.5*uSize*texelFetch(uC1,tc,0).a*uPx/c.w*1.25,0.75);
  vQ=vec2((gl_VertexID&1)==0?-1.0:1.0,(gl_VertexID&2)==0?-1.0:1.0);
  vec2 s=(c.xy/c.w*0.5+0.5)*uRes+vQ*r;
  gl_Position=vec4(s/uRes*2.0-1.0,clamp(c.w/uFar,0.0,1.0)*2.0-1.0,1.0);
}`;
export const FS_DEPTH = `#version 300 es
precision highp float; in vec2 vQ; void main(){ if(dot(vQ,vQ)>1.0) discard; }`;
export const FS_CLOSE = `#version 300 es
precision highp float; precision highp sampler2D; uniform sampler2D uSrc; uniform float uMax;
const int R=${FRONT_DEPTH_KERNEL_RADIUS};
void main(){ ivec2 p=ivec2(gl_FragCoord.xy),e=textureSize(uSrc,0)-1; float m=texelFetch(uSrc,p,0).r;
  for(int y=-R;y<=R;y++) for(int x=-R;x<=R;x++){ if(x*x+y*y>R*R+R) continue; float v=texelFetch(uSrc,clamp(p+ivec2(x,y),ivec2(0),e),0).r; m=uMax>0.5?max(m,v):min(m,v); }
  gl_FragDepth=m; }`;
export const FS_DOWN = `#version 300 es
precision highp float; uniform sampler2D uT; uniform vec2 uTx; uniform float uThr,uKaris; in vec2 vUv; out vec4 o;
float kw(vec3 c){ return 1.0/(1.0+max(c.r,max(c.g,c.b))*uKaris); }
vec4 tap(vec2 uv){ return min(texture(uT,uv),vec4(65000.0)); }
void main(){ vec4 a=tap(vUv),b=tap(vUv+uTx*vec2(-1,-1)),c=tap(vUv+uTx*vec2(1,-1)),d=tap(vUv+uTx*vec2(-1,1)),e=tap(vUv+uTx*vec2(1,1));
  float wa=4.0*kw(a.rgb),wb=kw(b.rgb),wc=kw(c.rgb),wd=kw(d.rgb),we=kw(e.rgb); vec3 s=(a.rgb*wa+b.rgb*wb+c.rgb*wc+d.rgb*wd+e.rgb*we)/(wa+wb+wc+wd+we);
  if(uThr>0.0){ float br=max(s.r,max(s.g,s.b)),kn=0.5*uThr,sf=clamp(br-uThr+kn,0.0,2.0*kn); sf=sf*sf/(4.0*kn+1e-4); s*=max(sf,br-uThr)/max(br,1e-4); }
  o=vec4(s,(4.0*a.a+b.a+c.a+d.a+e.a)/8.0); }`;
export const FS_UP = `#version 300 es
precision highp float; uniform sampler2D uT; uniform vec2 uTx; uniform float uK; in vec2 vUv; out vec4 o;
void main(){ vec2 t=uTx; vec3 c=texture(uT,vUv+vec2(-2.0*t.x,0.0)).rgb+texture(uT,vUv+vec2(2.0*t.x,0.0)).rgb+texture(uT,vUv+vec2(0.0,-2.0*t.y)).rgb+texture(uT,vUv+vec2(0.0,2.0*t.y)).rgb;
  c+=(texture(uT,vUv+vec2(-t.x,t.y)).rgb+texture(uT,vUv+vec2(t.x,t.y)).rgb+texture(uT,vUv+vec2(-t.x,-t.y)).rgb+texture(uT,vUv+vec2(t.x,-t.y)).rgb)*2.0; o=vec4(c/12.0*uK,0.0); }`;
const healingTaps = Array.from({ length: COVERAGE_HEALING.taps }, (_, tap) => {
  const turn = tap * GOLDEN_ANGLE_RADIANS;
  const distance = Math.sqrt((tap + 0.5) / COVERAGE_HEALING.taps);
  const place = [distance * Math.cos(turn), distance * Math.sin(turn), COVERAGE_HEALING.centreWeight - distance];
  return `vec3(${place.map(value => value.toFixed(5)).join()})`;
}).join();

export const FS_COMP = `#version 300 es
precision highp float; uniform sampler2D uH,uB,uCoverage; uniform float uBI,uEx,uGrain,uT,uFade,uFlash,uAsp,uCVB,uVib,uHot,uCA; uniform vec2 uCore; uniform vec3 uAcc,uCV; in vec2 vUv; out vec4 o;
uniform float uPal,uSplit; uniform vec3 uLook;
const int MAX_SHAFTS=${MAX_SHAFTS};
uniform int uShaftN; uniform vec4 uShaftAB[MAX_SHAFTS],uShaftW[MAX_SHAFTS]; uniform vec3 uShaftCol; uniform float uRays,uVeil,uClock; uniform vec4 uLeak;
const vec3 LW=vec3(0.2126,0.7152,0.0722);
float vn(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.0-2.0*f); const vec2 K=vec2(127.1,311.7);
  vec4 n=fract(sin(vec4(dot(i,K),dot(i+vec2(1.0,0.0),K),dot(i+vec2(0.0,1.0),K),dot(i+vec2(1.0,1.0),K)))*43758.5453);
  return mix(mix(n.x,n.y,f.x),mix(n.z,n.w,f.x),f.y); }
float fbm(vec2 p){ return 0.5*vn(p)+0.3*vn(p*2.07+vec2(5.2,1.3))+0.2*vn(p*4.13+vec2(1.7,9.2)); }
vec3 stageLight(vec2 uv){
  vec2 p=uv*vec2(uAsp,1.0); float sum=0.0;
  for(int k=0;k<MAX_SHAFTS;k++){ if(k>=uShaftN) break;
    vec4 ends=uShaftAB[k],shape=uShaftW[k];
    vec2 a=ends.xy*vec2(uAsp,1.0),ab=ends.zw*vec2(uAsp,1.0)-a; float len=max(length(ab),1e-4); vec2 dir=ab/len;
    float along=dot(p-a,dir)/len, across=dot(p-a,vec2(-dir.y,dir.x));
    if(along<=0.0||along>1.2) continue;
    float lane=float(k)*7.31;
    float billow=shape.w*(fbm(vec2(along*9.0-uClock*4.0,lane+across*20.0))-0.5)*2.0;
    float edge=across/max(mix(shape.x,shape.y,clamp(along,0.0,1.0))*(1.0+1.4*billow),1e-4);
    float rays=mix(1.0,0.25+1.5*vn(vec2(atan(across,along*len)*260.0,lane+uClock*0.6)),uRays);
    float haze=0.25+1.5*fbm(p*vec2(4.0,3.0)+vec2(uClock*0.12+lane,-uClock*(0.3+1.2*shape.w)));
    float gas=fbm(vec2(across*14.0/max(shape.y,0.05),along*7.0-uClock*5.0)+lane);
    float plume=smoothstep(1.0,0.2,abs(edge)*(0.7+0.8*gas))*(0.35+1.3*gas*gas)+0.6*exp(-edge*edge*9.0);
    float profile=mix(exp(-edge*edge*7.0)+0.3*exp(-edge*edge*1.1),plume*(1.0-0.65*clamp(along,0.0,1.0)),shape.w);
    sum+=shape.z*profile*rays*haze*smoothstep(0.0,0.03,along)*(1.0-smoothstep(0.7,1.2,along)); }
  float fog=uVeil*fbm(p*vec2(2.2,3.0)+vec2(0.0,-uClock*0.5))*smoothstep(0.8,0.0,uv.y);
  return uShaftCol*(sum+fog); }
vec3 filmLeak(vec2 uv){
  float d=0.5-dot(uv-0.5,normalize(uLeak.xy))+(fbm(uv*vec2(2.5,1.6)+vec2(uClock*0.15,uClock*0.07))-0.5)*0.35;
  float leak=exp(-max(d,0.0)/max(uLeak.z*0.35,1e-3));
  vec3 col=mix(vec3(0.9,0.12,0.03),vec3(1.0,0.5,0.12),smoothstep(0.1,0.5,leak));
  return mix(col,vec3(1.0,0.88,0.7),smoothstep(0.55,0.95,leak))*leak*uLeak.w; }
vec3 aces(vec3 x){ return clamp((x*(2.51*x+0.03))/(x*(2.43*x+0.59)+0.14),0.0,1.0); }
float h(vec2 p){ return fract(sin(dot(p,vec2(12.9898,78.233))+uT)*43758.5453); }
const vec3 HEALING_TAPS[${COVERAGE_HEALING.taps}]=vec3[](${healingTaps});
vec3 colorNearby(vec2 uv){
  vec2 reach=${COVERAGE_HEALING.reachShare.toFixed(6)}*vec2(1.0/uAsp,1.0); vec4 sum=vec4(0.0);
  for(int k=0;k<${COVERAGE_HEALING.taps};k++) sum+=texture(uH,uv+reach*HEALING_TAPS[k].xy)*HEALING_TAPS[k].z;
  return sum.rgb/max(sum.a,1e-4); }
vec3 evened(vec2 uv){
  vec4 s=texture(uH,uv); float around=texture(uCoverage,uv).a,strongest=${COVERAGE_EVENING.strongest.toFixed(2)};
  float evening=clamp(around/max(s.a,1e-4),${COVERAGE_EVENING.weakest.toFixed(2)},strongest);
  float dense=smoothstep(0.0,${COVERAGE_EVENING.denseFrom.toFixed(2)},around),missing=(around-strongest*s.a)*dense;
  vec3 lit=s.rgb*mix(1.0,evening,dense);
  return missing>0.0?lit+missing*colorNearby(uv):lit; }
float sharpening(vec2 uv){
  vec2 size=vec2(textureSize(uH,0)),reach=vec2(${PICTURE_SHARPENING.radiusShare.toFixed(6)}*size.y)/size;
  vec3 near=(evened(uv+vec2(reach.x,0.0))+evened(uv-vec2(reach.x,0.0))+evened(uv+vec2(0.0,reach.y))+evened(uv-vec2(0.0,reach.y)))*0.25;
  float here=dot(evened(uv),LW),nearby=dot(near,LW),limit=${PICTURE_SHARPENING.limit.toFixed(2)};
  return 1.0+clamp(${PICTURE_SHARPENING.amount.toFixed(2)}*(here-nearby)/max(max(here,nearby),0.02),-limit,limit); }
vec2 hueV(vec3 c){ return vec2(c.r-0.5*(c.g+c.b),0.866*(c.g-c.b)); }
void main(){ vec2 d=vUv-0.5;
  float ca=uCA*(1.0+1.5*uFlash);
  vec3 c=ca>1e-5?vec3(evened(vUv-d*ca).r,evened(vUv).g,evened(vUv+d*ca).b):evened(vUv);
  c*=sharpening(vUv);
  c+=texture(uB,vUv).rgb*uBI;
  if(uShaftN>0||uVeil>0.0) c+=stageLight(vUv);
  vec2 q=(vUv-uCore)*vec2(uAsp,1.0); float q2=dot(q,q);
  c+=uFlash*(vec3(1.0,0.96,0.92)*(exp(-q2*320.0)*2.6+exp(-q2*22.0)*0.22)+mix(vec3(1.0,0.92,0.88),uAcc,0.4)*exp(-q.y*q.y*90000.0)*exp(-abs(q.x)*1.7)*1.2);

  if(uPal>0.001||uSplit>0.001){
    float lg=dot(c,LW); vec3 ch=c-vec3(lg);
    vec2 hp=hueV(c), ha=hueV(uAcc); float cl=length(ch), sat=cl/max(lg+cl,1e-4), cd=dot(hp,ha)/max(length(hp)*length(ha),1e-5);

    float keep=smoothstep(0.9703,0.9945,cd)*smoothstep(0.06,0.3,sat);
    c=mix(c,vec3(lg)+ch*mix(0.1,1.0,keep),uPal)*mix(vec3(1.0),uLook,uPal);
    float sh=1.0-smoothstep(0.0,0.3,lg), hi=smoothstep(0.35,1.6,lg);
    c*=mix(vec3(1.0),vec3(0.84,0.92,1.14),sh*uSplit)*mix(vec3(1.0),vec3(1.05,1.0,0.93),hi*uSplit);
  }
  float l=dot(c,LW); vec3 tcv=uCV*(l/max(dot(uCV,LW),0.04))*smoothstep(0.002,0.06,l); tcv=mix(tcv,vec3(l),smoothstep(0.7,3.5,l)*uHot); c=mix(c,tcv,uCVB);
  c+=vec3(0.004,0.004,0.0055)*smoothstep(0.9,0.0,length(d*vec2(1.0,0.7)));
  l=dot(c,LW); float mx=max(c.r,max(c.g,c.b)),mn=min(c.r,min(c.g,c.b)),sat=(mx-mn)/max(mx,1e-4);
  c=max(vec3(l)+(c-vec3(l))*(1.0+uVib*(1.0-sat)),0.0);
  if(uLeak.w>0.0){ vec3 lk=filmLeak(vUv)*(0.7+0.45*vn(vec2(uClock*11.0,2.3))+0.25*vn(vec2(uClock*3.1,7.9))); c=c*(1.0+2.2*dot(lk,LW))+lk*1.6; }
  c=aces(c*uEx); c=pow(c,vec3(1.0/2.2)); c=max(c-0.008,0.0)*1.008;
  c*=mix(0.74,1.0,smoothstep(0.9,0.25,length(d*vec2(0.95,0.7)))); c+=(h(gl_FragCoord.xy)-0.5)*uGrain; o=vec4(c*uFade,1.0); }`;
