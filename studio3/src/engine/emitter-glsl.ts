import {
  DEPTH_REFERENCE_DISTANCE,
  EMITTER_BURST_SPREAD_S,
  EMITTER_FLIGHT,
  EMITTER_GAIN,
  EMITTER_OUTLINE_TRIES,
  EMITTER_PICTURE_TRIES,
  EMITTER_STRAND,
  EMITTER_TRAIL_GAIN,
  LIFE_CURVE_SAMPLES,
  PLANE_HALF_WIDTH,
} from '../constants.ts';
import type { ParticleLook } from '../model/types.ts';
import { GRID, MOTION, NOISE, SPLAT, VIDEO } from './glsl.ts';

export const LOOK_CODE: Record<ParticleLook, number> = { soft: 0, glow: 1, ring: 2, star: 3, cloud: 4, shard: 5 };

const HEADER = `#version 300 es
precision highp float; precision highp int; precision highp sampler2D;`;

const DICE = `
uint scramble(uint value){
  uint state=value*747796405u+2891336453u;
  uint word=((state>>((state>>28u)+4u))^state)*277803737u;
  return (word>>22u)^word;
}
float roll(inout uint dice){ dice=scramble(dice); return float(dice>>8u)/16777216.0; }
float either(inout uint dice){ return 2.0*roll(dice)-1.0; }
vec3 onSphere(inout uint dice){
  float height=either(dice), angle=6.2831853*roll(dice), ring=sqrt(max(0.0,1.0-height*height));
  return vec3(ring*cos(angle),height,ring*sin(angle));
}`;

const PARTICLE_LIFE = `
uniform sampler2D uTable,uPictureP,uPictureC,uPictureV,uPictureMask;
uniform int uTableN,uShape,uDirection,uColorMode,uSlots,uBurst,uBurstGroups,uPart,uPictureKind,uFloor,uStrands;
uniform uint uSeed;
uniform float uT,uStart,uEnd,uBornFrom,uBornTo,uBurstAt,uBurstEvery,uCycle,uRateMax,uLife,uLifeVar,uVelVar,uInherit;
uniform float uHollow,uStep,uFloorY,uBounce,uFeather,uPictureHalf,uSizeVar,uFlicker,uColorVar,uStrandWidth,uStray,uTiltVar;
uniform bool uField,uSkipDust;
uniform vec3 uColor,uFirstColor,uAim;
const int LIFE_SAMPLES=${LIFE_CURVE_SAMPLES};
uniform vec3 uCurves[LIFE_SAMPLES],uOtherStops[LIFE_SAMPLES];
layout(location=0) out vec4 oP; layout(location=1) out vec4 oC;
const float REFERENCE=${DEPTH_REFERENCE_DISTANCE.toFixed(2)};

struct Birth { bool alive; float at; float life; int generation; uint dice; };
struct Spawn { vec3 place; vec3 velocity; vec3 colour; vec4 look; };
struct Strand { bool gathers; uint own; uint root; vec3 fibre; };
mat3 orbitTilt=mat3(1.0);
float strandColour=-1.0;

vec4 row(int index,float t){
  float at=clamp(t*TABLE_HZ,0.0,float(uTableN)-1.001); int n=int(at);
  return mix(texelFetch(uTable,ivec2(n,index),0),texelFetch(uTable,ivec2(n+1,index),0),at-float(n));
}
float worldAt(float t){ return motRow(3,max(t,0.0)).w+min(t,0.0); }

mat3 facing(float t){
  vec3 angle=radians(row(2,t).xyz), c=cos(angle), s=sin(angle);
  return mat3(c.y,0.0,-s.y, 0.0,1.0,0.0, s.y,0.0,c.y)
    *mat3(1.0,0.0,0.0, 0.0,c.x,s.x, 0.0,-s.x,c.x)
    *mat3(c.z,s.z,0.0, -s.z,c.z,0.0, 0.0,0.0,1.0);
}

Birth birthOf(int slot,float time){
  Birth birth; uint own=scramble(uint(slot)+uSeed); float lateness=roll(own);
  if(uBurstGroups>0){
    float burst=uBurstEvery>0.0?floor((time-uBurstAt)/uBurstEvery):(time>=uBurstAt?0.0:-1.0);
    burst-=mod(burst-float(slot/uBurst),float(uBurstGroups));
    birth.generation=int(burst);
    birth.at=uBurstAt+burst*uBurstEvery;
    birth.alive=burst>=0.0&&birth.at<=uEnd;
    birth.at+=lateness*${EMITTER_BURST_SPREAD_S.toFixed(3)};
  } else {
    float phase=(float(slot)+lateness)/float(uSlots)*uCycle, generation=floor((time-phase)/uCycle);
    birth.generation=int(generation);
    birth.at=phase+generation*uCycle;
    birth.alive=birth.at>=uStart&&birth.at<=uEnd;
  }
  birth.dice=scramble(own+uint(birth.generation)*2654435769u);
  birth.life=uLife*(1.0+uLifeVar*either(birth.dice));
  birth.alive=(roll(birth.dice)*uRateMax<row(0,birth.at).w||uBurstGroups>0)&&birth.alive;
  return birth;
}

vec3 curvesAt(float age,out vec3 otherStops){
  float position=clamp(age,0.0,1.0)*float(LIFE_SAMPLES-1); int index=min(int(position),LIFE_SAMPLES-2);
  float blend=position-float(index);
  otherStops=mix(uOtherStops[index],uOtherStops[index+1],blend);
  return mix(uCurves[index],uCurves[index+1],blend);
}

vec3 shapePoint(inout uint dice,vec3 size){
  if(uShape==0) return vec3(0.0);
  if(uShape==1){
    vec3 q=vec3(either(dice),either(dice),either(dice)); float reach=max(max(abs(q.x),abs(q.y)),max(abs(q.z),1e-4));
    return q*pow(mix(uHollow*uHollow*uHollow,1.0,reach*reach*reach),1.0/3.0)/reach*0.5*size;
  }
  if(uShape==2) return onSphere(dice)*pow(mix(uHollow*uHollow*uHollow,1.0,roll(dice)),1.0/3.0)*0.5*size;
  float angle=6.2831853*roll(dice), reach=sqrt(mix(uHollow*uHollow,1.0,roll(dice)));
  return vec3(cos(angle)*reach,either(dice),sin(angle)*reach)*0.5*size;
}

Strand strandOf(Birth birth){
  Strand strand; strand.gathers=false; strand.own=0u; strand.root=0u; strand.fibre=vec3(0.0);
  if(uStrands==0) return strand;
  uint dice=scramble(birth.dice^0x5bd1e995u);
  if(roll(dice)<uStray) return strand;
  strand.gathers=true;
  strand.own=scramble(uint(roll(dice)*float(uStrands))*1597334677u+uSeed);
  uint fibre=scramble(strand.own+uint(roll(dice)*${EMITTER_STRAND.fibres.toFixed(1)})*3812015801u), schedule=strand.own;
  strand.fibre=(onSphere(fibre)*sqrt(roll(fibre))+onSphere(dice)*roll(dice)*${EMITTER_STRAND.softness.toFixed(2)})*uStrandWidth;
  strand.root=scramble(strand.own+uint(int(floor(birth.at/${EMITTER_STRAND.rootSeconds.toFixed(2)}+roll(schedule))))*2654435769u);
  return strand;
}

vec3 orbitPoint(uint own,float at,vec3 size){
  float angle=6.2831853*roll(own)+at*${EMITTER_STRAND.sweepRadians.toFixed(2)}*mix(0.6,1.4,roll(own)), reach=mix(${EMITTER_STRAND.nearestOrbit.toFixed(2)},1.0,roll(own));
  vec2 lean=radians(uTiltVar)*vec2(either(own),either(own)), c=cos(lean), s=sin(lean);
  orbitTilt=mat3(1.0,0.0,0.0, 0.0,c.x,s.x, 0.0,-s.x,c.x)*mat3(c.y,s.y,0.0, -s.y,c.y,0.0, 0.0,0.0,1.0);
  return orbitTilt*(vec3(cos(angle)*reach,either(own),sin(angle)*reach)*0.5*size);
}

bool besideOutline(vec4 point,inout uint dice){
  float angle=6.2831853*roll(dice), reach=${EMITTER_STRAND.outlineReach.toFixed(3)}*roll(dice);
  vec2 onPhoto=point.xy*REFERENCE/(REFERENCE-point.z), at=vec2((onPhoto.x/${PLANE_HALF_WIDTH.toFixed(2)}+1.0)*0.5,(1.0-onPhoto.y)*0.5)+reach*vec2(cos(angle)/${PLANE_HALF_WIDTH.toFixed(2)},sin(angle));
  return any(lessThan(at,vec2(0.0)))||any(greaterThan(at,vec2(1.0)))||textureLod(uPictureMask,at,0.0).r<0.5;
}

bool picturePoint(inout uint dice,float depth,out vec3 rest,out vec3 colour){
  for(int attempt=0;attempt<(uPart==3?${EMITTER_OUTLINE_TRIES}:${EMITTER_PICTURE_TRIES});attempt++){
    int index=int(roll(dice)*float(textureSize(uPictureP,0).x*textureSize(uPictureP,0).y)); float edgeDraw=roll(dice);
    ivec2 at=ivec2(index%TARGET_W,index/TARGET_W);
    vec4 point=texelFetch(uPictureP,at,0), paint=texelFetch(uPictureC,at,0);
    if(uSkipDust&&paint.a*4.0>1.6&&point.w>0.99&&point.w<1.5) continue;
    colour=paint.rgb; float halfWidth=${PLANE_HALF_WIDTH.toFixed(2)}, subject=clamp((point.w-0.25)/0.75,0.0,1.0);
    if(point.w>1.5){ vec2 onFrame; float grow; bool hidden; colour=videoPoint(point,uPictureV,uPictureHalf,onFrame,halfWidth,grow,hidden); subject=smoothstep(-0.02,0.12,point.z); }
    if(uPictureKind>0){
      vec2 inside=vec2(halfWidth,1.0)-abs(uPictureKind==1?point.xy*REFERENCE/(REFERENCE-point.z):point.xy);
      vec2 feather=max(min(vec2(uFeather,uFeather*1.15),vec2(0.105,0.14)),vec2(1e-4));
      if(smoothstep(-feather.x,0.0,inside.x)*smoothstep(-feather.y,0.0,inside.y)<edgeDraw+1e-4) continue;
    }
    bool wanted=uPart==0||(uPart==2)==(subject<0.5);
    if(wanted&&uPart==3&&uPictureKind==1) wanted=besideOutline(point,dice);
    if(!wanted){ if(uPictureKind==2) return false; continue; }
    float z=point.z*depth;
    if(uPictureKind>0) point.xy*=max(REFERENCE-z,0.2)/max(REFERENCE-(uPictureKind==1?point.z:0.0),0.2);
    rest=vec3(point.xy,z); colour=pow(max(colour,vec3(0.0)),vec3(2.2));
    return true;
  }
  return false;
}

vec3 pathSpeed(float t,bool onPicture,vec3 rest){
  const float dt=1.0/30.0;
  vec3 moved=row(0,t).xyz-row(0,t-dt).xyz;
  if(onPicture) moved+=motApply(t,rest)-motApply(t-dt,rest);
  return moved/dt;
}

bool spawn(inout Birth birth,out Spawn born){
  float at=birth.at; vec3 origin=row(0,at).xyz, rest=vec3(0.0), offset=vec3(0.0); vec4 turned=row(2,at); mat3 frame=facing(at);
  bool onPicture=uShape>=4; Strand strand=strandOf(birth); uint rootDice=strand.root, wayDice=strand.root^0x9e3779b9u;
  born.look=row(1,at); born.colour=uColor;
  if(onPicture){
    vec3 painted;
    bool found=strand.gathers?picturePoint(rootDice,row(5,at).w,rest,painted):picturePoint(birth.dice,row(5,at).w,rest,painted);
    if(!found) return false;
    born.place=motApply(at,rest)+origin;
    if(uColorMode==2||uColorMode==3||uColorMode==5) born.colour=painted;
  } else {
    vec3 size=row(3,at).xyz;
    offset=frame*(!strand.gathers?shapePoint(birth.dice,size):uShape==3?orbitPoint(strand.own,at,size):shapePoint(rootDice,size));
    born.place=origin+offset;
  }
  vec3 anyWay=onSphere(birth.dice); if(strand.gathers) anyWay=onSphere(wayDice);
  vec3 direction=anyWay;
  if(uDirection==0) direction=length(offset)<1e-4?anyWay:normalize(offset);
  else if(uDirection==2) direction=frame*uAim;
  else if(uDirection==3){ float angle=6.2831853*roll(birth.dice); direction=frame*vec3(cos(angle),0.0,sin(angle)); }
  else if(uDirection>=4){
    vec3 way=pathSpeed(at,onPicture,rest);
    if(!onPicture) way+=(centreAt(at)-centreAt(at-1.0/30.0))*30.0;
    if(length(way)>1e-3) direction=normalize(way)*(uDirection==5?-1.0:1.0);
  }
  if(uDirection!=1) direction=normalize(mix(direction,anyWay,clamp(turned.w,0.0,1.0))+vec3(0.0,1e-5,0.0));
  born.velocity=direction*born.look.x*(1.0+uVelVar*either(birth.dice))+pathSpeed(at,onPicture,rest)*uInherit;
  if(strand.gathers){
    uint tone=strand.root^0x2545f491u; strandColour=roll(tone);
    born.place+=strand.fibre*${EMITTER_STRAND.rootWidthShare.toFixed(2)};
    born.velocity+=strand.fibre*${(1 - EMITTER_STRAND.rootWidthShare).toFixed(2)}*max(uAir,${EMITTER_STRAND.slowestFan.toFixed(2)});
  }
  return true;
}

vec3 fly(vec3 place,inout vec3 velocity,float from,float to){
  float started=worldAt(from), span=max(worldAt(to)-started,0.0), done=0.0;
  for(int i=0;i<${EMITTER_FLIGHT.maxSteps};i++){
    float left=span-done; if(left<=1e-6) break;
    float dt=min(uStep,left), middle=done+0.5*dt, now=mix(from,to,middle/span);
    vec4 force=row(4,now); float swirl=row(3,now).w;
    vec3 wind=windField(place,motRow(3,now).xyz*uWindAff,windCentreAt(now)), push=vec3(0.0,force.z,0.0), ahead=place+0.5*dt*velocity;
    float keep=exp(-uAir*dt), gain=uAir>0.01?(1.0-keep)/uAir:dt, build=uAir>0.01?(dt-gain)/uAir:0.5*dt*dt;
    vec3 centre=vec3(0.0); float turn=0.0;
    if(uField){
      centre=row(0,now).xyz+row(5,now).xyz+(uShape>=4?centreAt(now):vec3(0.0));
      vec3 toCentre=centre-ahead; float distanceTo=length(toCentre), within=1.0/(1.0+pow(distanceTo/max(force.w,0.01),4.0));
      push+=toCentre/(distanceTo+0.1)*force.x*within;
      turn=force.y*within/(0.3+distanceTo)*dt;
    }
    vec3 next=wind+(velocity-wind)*keep+push*gain, landed=place+wind*dt+(velocity-wind)*gain+push*build;
    if(swirl>0.0) landed+=curl(ahead*uNS+vec3(0.0,0.0,(started+middle)*uEvo),uOct)*swirl*(1.0-0.65*exp(-uAir*middle))*(0.5+0.2*length(wind))*dt;
    if(turn!=0.0){
      vec3 axis=facing(now)*orbitTilt*vec3(0.0,1.0,0.0), arm=landed-centre; float c=cos(turn), s=sin(turn);
      landed=centre+arm*c+cross(axis,arm)*s+axis*dot(axis,arm)*(1.0-c);
      next=next*c+cross(axis,next)*s+axis*dot(axis,next)*(1.0-c);
    }
    if(uFloor>0&&place.y>=uFloorY&&landed.y<uFloorY){
      float share=(place.y-uFloorY)/max(place.y-landed.y,1e-6);
      place=mix(place,landed,share); place.y=uFloorY; done+=dt*max(share,0.02);
      if(uFloor==2||-next.y*uBounce<${EMITTER_FLIGHT.restSpeed.toFixed(3)}){ velocity=vec3(0.0); break; }
      velocity=vec3(next.x,-next.y,next.z)*vec3(sqrt(uBounce),uBounce,sqrt(uBounce));
      continue;
    }
    place=landed; velocity=next; done+=dt;
  }
  return place;
}

vec3 varied(vec3 colour,inout uint dice){
  float angle=either(dice)*uColorVar*1.6, c=cos(angle), s=sin(angle);
  mat3 hue=mat3(0.299,0.299,0.299, 0.587,0.587,0.587, 0.114,0.114,0.114)
    +c*mat3(0.701,-0.299,-0.300, -0.587,0.413,-0.588, -0.114,-0.114,0.886)
    +s*mat3(0.168,-0.328,1.250, 0.330,0.035,-1.050, -0.497,0.292,-0.203);
  return max(hue*colour,vec3(0.0))*(1.0+0.6*uColorVar*either(dice));
}
vec3 colourAt(vec3 born,float age,vec3 curves,vec3 otherStops,inout uint dice){
  float pick=roll(dice); vec3 colour=born; if(strandColour>=0.0) pick=strandColour;
  if(uColorMode>=4) curves=curvesAt(pick,otherStops);
  if(uColorMode==1||uColorMode==4) colour=uFirstColor*curves.z+otherStops;
  else if(uColorMode==3) colour=born*curves.z+otherStops;
  else if(uColorMode==5) colour=mix(born,uFirstColor*curves.z+otherStops,smoothstep(0.0,${EMITTER_STRAND.colourTurnShare.toFixed(2)},age));
  return uColorVar>0.0?varied(colour,dice):colour;
}
float flickering(inout uint dice){
  float pace=roll(dice), phase=roll(dice);
  return uFlicker>0.0?mix(1.0,1.8*pow(0.5+0.5*sin(uT*(12.0+22.0*pace)+6.2831853*phase),3.0),uFlicker):1.0;
}
void show(vec3 place,float opacity,vec3 colour,float size,int generation,bool whole){
  oP=vec4(place,clamp(opacity,0.0,3.9)+4.0*(2.0*float(generation&255)+(whole?1.0:0.0)));
  oC=vec4(colour*${EMITTER_GAIN.toFixed(2)},size);
}`;

const SOURCES = `${HEADER}
${GRID}
${NOISE}
${MOTION}
${VIDEO}
${DICE}
${PARTICLE_LIFE}`;

export const FS_EMITTER = `${SOURCES}
uniform int uSamples; uniform float uTrail,uTaper;
void main(){
  ivec2 at=ivec2(gl_FragCoord.xy); int texel=at.y*TARGET_W+at.x, slot=texel/uSamples;
  if(slot>=uSlots) discard;
  Birth birth=birthOf(slot,uT); float death=birth.at+birth.life;
  if(!birth.alive||birth.at<uBornFrom||birth.at>=uBornTo||uT<birth.at||uT>=death+uTrail) discard;
  Spawn born; if(!spawn(birth,born)) discard;
  float behind=uSamples>1?float(texel%uSamples)/float(uSamples-1):0.0, seen=clamp(uT-behind*uTrail,birth.at,death);
  vec3 velocity=born.velocity, place=fly(born.place,velocity,birth.at,seen), otherStops;
  float age=(seen-birth.at)/birth.life; vec3 curves=curvesAt(age,otherStops);
  float size=born.look.w*curves.x*(1.0+uSizeVar*either(birth.dice))*(1.0-uTaper*behind);
  float opacity=born.look.y*curves.y*flickering(birth.dice)*pow(1.0-behind,1.2);
  show(place,opacity,colourAt(born.colour,age,curves,otherStops,birth.dice)*born.look.z,size,birth.generation,uT<death);
}`;

export const FS_EMITTER_CHILDREN = `${SOURCES}
uniform int uChildren,uChildMode; uniform float uMaxLife,uChildLife,uChildSpeed,uChildInherit,uChildSize; uniform bool uChildOwnColour;
uniform vec3 uChildStops[LIFE_SAMPLES];
vec3 childColour(float age){ float position=clamp(age,0.0,1.0)*float(LIFE_SAMPLES-1); int index=min(int(position),LIFE_SAMPLES-2); return mix(uChildStops[index],uChildStops[index+1],position-float(index)); }
void main(){
  ivec2 texelAt=ivec2(gl_FragCoord.xy); int texel=texelAt.y*TARGET_W+texelAt.x, parent=texel/uChildren;
  if(parent>=uSlots) discard;
  uint dice=scramble(uint(texel)^0x9e3779b9u);
  float offset=(float(texel%uChildren)+roll(dice))/float(uChildren)*uMaxLife;
  Birth birth=birthOf(parent,uChildMode==1?uT-offset:uT); float at=birth.at+offset;
  if(uChildMode==1){ if(offset>=birth.life) discard; }
  else {
    if(birth.at+birth.life>uT) birth=birthOf(parent,birth.at-${(EMITTER_BURST_SPREAD_S + 0.01).toFixed(3)});
    at=birth.at+birth.life;
  }
  if(!birth.alive||birth.at<uBornFrom||birth.at>=uBornTo||uT<at) discard;
  dice=scramble(dice+uint(birth.generation)*2654435769u);
  float life=uChildLife*(1.0+uLifeVar*either(dice)), age=(uT-at)/life;
  if(age>=1.0) discard;
  Spawn born; if(!spawn(birth,born)) discard;
  vec3 carried=born.velocity, start=fly(born.place,carried,birth.at,at), otherStops, childStops;
  vec3 velocity=onSphere(dice)*uChildSpeed*(1.0+uVelVar*either(dice))+carried*uChildInherit;
  vec3 place=fly(start,velocity,at,uT);
  float parentAge=(at-birth.at)/birth.life; vec3 parentCurves=curvesAt(parentAge,otherStops), curves=curvesAt(age,childStops);
  either(birth.dice); flickering(birth.dice);
  vec3 colour=uChildOwnColour?childColour(age):colourAt(born.colour,parentAge,parentCurves,otherStops,birth.dice);
  if(uChildOwnColour&&uColorVar>0.0) colour=varied(colour,dice);
  float size=born.look.w*uChildSize*curves.x*(1.0+uSizeVar*either(dice));
  show(place,born.look.y*curves.y*flickering(dice),colour*born.look.z,size,birth.generation,true);
}`;

const PAIR = `
uniform sampler2D uP1,uP0,uC1; uniform float uSize,uInvDt,uWt,uOccluded; uniform vec2 uSlice; uniform int uStride;
struct Pair { bool shown; vec3 newer; vec3 older; float opacity; vec4 paint; float speed; uint dice; };
Pair pairOf(int instance){
  Pair pair; int texel=instance*uStride; ivec2 at=ivec2(texel%TARGET_W,texel/TARGET_W);
  vec4 newer=texelFetch(uP1,at,0), older=texelFetch(uP0,at,0);
  float newerMark=floor(newer.w*0.25), olderMark=floor(older.w*0.25);
  pair.opacity=newer.w-4.0*newerMark;
  pair.shown=newerMark==olderMark&&mod(newerMark,2.0)>0.5&&pair.opacity>0.002;
  pair.newer=mix(newer.xyz,older.xyz,uSlice.x); pair.older=mix(newer.xyz,older.xyz,uSlice.y);
  pair.paint=texelFetch(uC1,at,0); pair.speed=length(newer.xyz-older.xyz)*uInvDt;
  pair.dice=scramble(uint(instance)*31u+uint(newerMark));
  return pair;
}`;

export const VS_EMITTER_DOT = `${HEADER}
${GRID}
${SPLAT}
${DICE}
${PAIR}
uniform float uSpdLo,uSpdHi;
void main(){
  Pair pair=pairOf(gl_InstanceID); if(!pair.shown){ hide(); return; }
  gOcc=uOccluded;
  emit(pair.newer,pair.older,0.5*uSize*pair.paint.a,pair.paint.rgb*pair.opacity*uWt,smoothstep(uSpdLo,uSpdHi,pair.speed));
}`;

const VIEW = `
uniform mat4 uVP1,uVP0; uniform vec2 uRes; uniform float uPx,uFocus,uAper,uFog;
vec2 pixelOf(vec4 clip){ return (clip.xy/clip.w*0.5+0.5)*uRes; }
float blurOf(float distanceTo){ return 0.5*uAper*uPx*abs(distanceTo-uFocus)/distanceTo; }
float hazeOf(float distanceTo){ return mix(1.0,exp(-max(distanceTo-uFocus,0.0)*0.45),uFog)*smoothstep(0.25,0.9,distanceTo); }
const vec4 NOWHERE=vec4(2.0,2.0,2.0,1.0);`;

const FRONT = `
uniform sampler2D uFront; uniform vec4 uOccP; uniform vec2 uRes; uniform float uOccluded;
float inFrontOfPicture(float distanceTo){
  if(uOccP.x<0.5||uOccluded<0.5) return 1.0;
  return exp(-max(distanceTo-texture(uFront,gl_FragCoord.xy/uRes).r*uOccP.y-uOccP.z,0.0)/uOccP.w);
}
uniform bool uSolid; uniform float uWt;
vec4 blended(vec3 colour,float cover){
  if(!uSolid) return vec4(colour*cover*uWt,0.0);
  float hidden=1.0-pow(1.0-clamp(cover,0.0,0.999),uWt);
  return vec4(colour*hidden,hidden);
}`;

export const VS_EMITTER_SPRITE = `${HEADER}
${GRID}
${DICE}
${PAIR}
${VIEW}
uniform float uT,uTumble,uScale; uniform int uLook;
out vec2 vAt; out float vDistance,vHeight; flat out vec3 vColour; flat out float vCover,vSharp,vSeed,vLit; flat out vec2 vLight;
void main(){
  Pair pair=pairOf(gl_InstanceID);
  vec4 near=uVP1*vec4(pair.newer,1.0), far=uVP0*vec4(pair.older,1.0);
  vAt=vec2(0.0); vDistance=near.w; vColour=pair.paint.rgb; vCover=0.0; vSharp=1.0; vSeed=0.0; vLit=1.0; vHeight=0.0; vLight=vec2(0.0); gl_Position=NOWHERE;
  if(!pair.shown||near.w<0.06||far.w<0.06) return;
  float own=0.5*uSize*uScale*pair.paint.a*uPx/near.w, radius=clamp(own+blurOf(near.w),0.7,0.6*uRes.y);
  vec2 head=pixelOf(near), way=head-pixelOf(far); float travel=min(length(way),0.3*uRes.y);
  vec2 along=travel>0.01?normalize(way):vec2(1.0,0.0);
  vCover=pair.opacity*own*own/(radius*radius+radius*travel*0.64)*hazeOf(near.w);
  if(vCover<0.0008) return;
  vSharp=clamp(own/radius,0.0,1.0); vSeed=roll(pair.dice)*61.0;
  vec2 corner=vec2((gl_VertexID&1)==0?-1.0:1.0,(gl_VertexID&2)==0?-1.0:1.0);
  float turn=6.2831853*roll(pair.dice)+uT*uTumble*either(pair.dice);
  vec2 offset=corner*radius; vHeight=corner.y;
  if(uLook==${LOOK_CODE.shard}){
    vec3 axis=onSphere(pair.dice); float c=cos(turn*1.7+vSeed), s=sin(turn*1.7+vSeed);
    vec3 right=vec3(1.0,0.0,0.0)*c+cross(axis,vec3(1.0,0.0,0.0))*s+axis*axis.x*(1.0-c), up=vec3(0.0,1.0,0.0)*c+cross(axis,vec3(0.0,1.0,0.0))*s+axis*axis.y*(1.0-c);
    vec3 normal=cross(right,up); float glint=pow(abs(dot(normal,normalize(vec3(0.3,0.5,0.8)))),18.0);
    vLit=0.35+0.65*abs(normal.z)+2.2*glint;
    offset=(right.xy*corner.x+up.xy*corner.y*0.62)*radius; vAt=corner;
  } else {
    float c=cos(turn), s=sin(turn); mat2 turned=mat2(c,-s,s,c);
    vAt=turned*corner; vLight=turned*vec2(-0.09,0.24);
  }
  vec2 middle=head-0.5*travel*along; float stretch=dot(offset,along)*(0.5*travel/max(radius,1.0));
  gl_Position=vec4((middle+offset+along*stretch)/uRes*2.0-1.0,0.0,1.0);
}`;

export const FS_EMITTER_SPRITE = `${HEADER}
in vec2 vAt; in float vDistance,vHeight; flat in vec3 vColour; flat in float vCover,vSharp,vSeed,vLit; flat in vec2 vLight; out vec4 o;
uniform int uLook; uniform float uT;
${FRONT}
float hashAt(vec2 p){ vec3 q=fract(vec3(p.xyx)*0.1031); q+=dot(q,q.yzx+33.33); return fract((q.x+q.y)*q.z); }
float smoothNoise(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.0-2.0*f);
  return mix(mix(hashAt(i),hashAt(i+vec2(1.0,0.0)),f.x),mix(hashAt(i+vec2(0.0,1.0)),hashAt(i+vec2(1.0,1.0)),f.x),f.y); }
float billow(vec2 p){ return 0.52*smoothNoise(p)+0.28*smoothNoise(p*2.1+7.3)+0.14*smoothNoise(p*4.3+3.1)+0.06*smoothNoise(p*8.9+1.7); }
void main(){
  float reach=length(vAt), mask=0.0, lit=vLit;
  if(uLook==${LOOK_CODE.soft}) mask=exp(-reach*reach*3.2)*step(reach,1.0);
  else if(uLook==${LOOK_CODE.glow}) mask=(exp(-reach*reach*60.0)*1.6+exp(-reach*5.0)*0.35)*smoothstep(1.0,0.55,reach);
  else if(uLook==${LOOK_CODE.ring}) mask=(0.22+0.78*smoothstep(0.62,0.9,reach))*smoothstep(1.0,0.93,reach);
  else if(uLook==${LOOK_CODE.star}){
    vec2 ray=abs(vAt); float spikes=0.014/(ray.x+0.014)*exp(-ray.y*3.4)+0.014/(ray.y+0.014)*exp(-ray.x*3.4);
    mask=(spikes+exp(-reach*reach*90.0)*1.4)*smoothstep(1.0,0.5,reach);
  } else if(uLook==${LOOK_CODE.cloud}){
    float body=smoothstep(1.0,0.1,reach); if(body<0.08) discard;
    vec2 at=vAt*1.9+vSeed; at+=0.8*vec2(smoothNoise(at+5.2),smoothNoise(at+9.7))+vec2(0.0,-uT*0.07);
    float dense=billow(at);
    mask=smoothstep(0.12,0.72,dense*1.25*body); mask*=mask;
    lit=0.62+0.28*vHeight+2.6*clamp(dense-billow(at+vLight),-0.25,0.4);
  } else { vec2 side=smoothstep(vec2(1.0),vec2(0.9),abs(vAt)); mask=side.x*side.y; }
  float blurred=smoothstep(1.0,0.86,reach)*0.62;
  mask=mix(blurred,mask,smoothstep(0.25,0.8,vSharp));
  float cover=mask*vCover*inFrontOfPicture(vDistance);
  if(cover<0.0005) discard;
  o=blended(vColour*lit,cover);
}`;

export const VS_EMITTER_TRAIL = `${HEADER}
${GRID}
${VIEW}
uniform sampler2D uP1,uC1; uniform float uSize; uniform int uSamples;
out float vAcross,vAlong,vRadius,vDistance; flat out float vLength; out vec4 vPaint;
void main(){
  int links=uSamples-1, texel=(gl_InstanceID/links)*uSamples+gl_InstanceID%links;
  ivec2 at=ivec2(texel%TARGET_W,texel/TARGET_W), next=ivec2((texel+1)%TARGET_W,(texel+1)/TARGET_W);
  vec4 a=texelFetch(uP1,at,0), b=texelFetch(uP1,next,0), paintA=texelFetch(uC1,at,0), paintB=texelFetch(uC1,next,0);
  vec4 clipA=uVP1*vec4(a.xyz,1.0), clipB=uVP1*vec4(b.xyz,1.0);
  vAcross=0.0; vAlong=0.0; vRadius=1.0; vDistance=clipA.w; vLength=0.0; vPaint=vec4(0.0); gl_Position=NOWHERE;
  if(a.w<=0.0||b.w<=0.0||clipA.w<0.06||clipB.w<0.06||distance(a.xyz,b.xyz)<1e-5) return;
  float ownA=0.5*uSize*paintA.a*uPx/clipA.w, ownB=0.5*uSize*paintB.a*uPx/clipB.w;
  float wideA=clamp(ownA+blurOf(clipA.w),0.8,0.1*uRes.y), wideB=clamp(ownB+blurOf(clipB.w),0.8,0.1*uRes.y);
  vec2 from=pixelOf(clipA), to=pixelOf(clipB), way=to-from; float span=length(way);
  vec2 along=span>0.001?way/span:vec2(1.0,0.0), across=vec2(-along.y,along.x);
  bool atEnd=(gl_VertexID&1)==1; vAcross=(gl_VertexID&2)==0?-1.0:1.0;
  float radius=atEnd?wideB:wideA, own=atEnd?ownB:ownA; vec4 end=atEnd?clipB:clipA;
  vRadius=radius; vLength=span; vAlong=atEnd?span+radius:-radius; vDistance=end.w;
  vPaint=vec4(atEnd?paintB.rgb:paintA.rgb,mod(atEnd?b.w:a.w,4.0)*${EMITTER_TRAIL_GAIN.toFixed(2)}*min(own/radius,1.0)*hazeOf(end.w));
  gl_Position=vec4(((atEnd?to:from)+along*(atEnd?radius:-radius)+across*vAcross*radius)/uRes*2.0-1.0,0.0,1.0);
}`;

export const FS_EMITTER_TRAIL = `${HEADER}
in float vAcross,vAlong,vRadius,vDistance; flat in float vLength; in vec4 vPaint; out vec4 o;
${FRONT}
float passed(float x){ return 0.5+0.5*tanh(clamp(2.15*x/vRadius,-8.0,8.0)); }
void main(){
  float cover=vPaint.a*exp(-3.2*vAcross*vAcross)*(passed(vAlong)-passed(vAlong-vLength))*inFrontOfPicture(vDistance);
  if(cover<0.0005) discard;
  o=blended(vPaint.rgb,cover);
}`;
