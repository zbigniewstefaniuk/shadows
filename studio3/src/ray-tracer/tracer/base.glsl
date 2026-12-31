#version 300 es
precision highp float;
precision highp int;
precision highp sampler2D;
precision highp sampler3D;
precision highp sampler2DArray;

uniform sampler3D uNoise;
uniform sampler2D uClip;
uniform sampler2D uLeft;
uniform sampler2D uRight;
uniform sampler2D uLetters;
uniform sampler2DArray uCrowd;
uniform vec2 uResolution;
uniform int uSample;
uniform int uSeed;
uniform float uTime;
uniform float uBeat;
uniform float uClipAspect;
uniform float uLeftAspect;
uniform float uRightAspect;
uniform float uHasClip;
uniform float uLettersAspect;
uniform vec3 uCold;
uniform vec3 uColdDeep;
uniform vec3 uHot;
uniform vec3 uHotDeep;

uniform float uEyeX;
uniform float uEyeY;
uniform float uEyeZ;
uniform float uLookX;
uniform float uLookY;
uniform float uLookZ;
uniform float uLens;
uniform float uFocus;
uniform float uBlur;
uniform float uRoll;
uniform float uHeat;
uniform float uOwnColor;
uniform float uColorShare;
uniform float uLight;
uniform float uFog;
uniform float uWaves;
uniform float uPolish;
uniform float uFlood;
uniform float uKicks;
uniform float uPersonX;
uniform float uPersonZ;
uniform float uTurn;
uniform float uPeople;
uniform float uBriefcase;
uniform float uCaseX;
uniform float uCaseZ;
uniform vec3 uJoints[13];
uniform vec3 uHand;
uniform sampler2D uFigure;
uniform float uFigureStep;
uniform float uFigureFloor;
uniform sampler3D uBody;
uniform sampler2D uOutfit;
uniform vec3 uBodyLow;
uniform vec3 uBodySize;

const float PI = 3.14159265;
const float FAR = 1e9;
const int NOTHING = 0;
const int GLOW = 1;
const int WATER = 2;
const int STONE = 3;
const int CROWD = 4;

struct Hit {
  float distance;
  vec3 normal;
  int kind;
  vec3 color;
  float roughness;
};

struct Light {
  vec3 position;
  vec3 normal;
  vec3 emission;
  float area;
};

uvec4 randomState;
float blurLevel = 0.0;

void scramble() {
  uvec4 v = randomState * 1664525u + 1013904223u;
  v.x += v.y * v.w;
  v.y += v.z * v.x;
  v.z += v.x * v.y;
  v.w += v.y * v.z;
  v ^= v >> 16u;
  v.x += v.y * v.w;
  v.y += v.z * v.x;
  v.z += v.x * v.y;
  v.w += v.y * v.z;
  randomState = v;
}

float random() {
  scramble();
  return float(randomState.x) / 4294967296.0;
}

vec2 random2() {
  scramble();
  return vec2(randomState.xy) / 4294967296.0;
}

vec3 random3() {
  scramble();
  return vec3(randomState.xyz) / 4294967296.0;
}

float hash(float n) {
  return fract(sin(n * 127.1 + 3.7) * 43758.5453);
}

vec3 insideBall() {
  vec3 u = random3();
  float z = 1.0 - 2.0 * u.x;
  float ring = sqrt(max(0.0, 1.0 - z * z));
  float angle = 2.0 * PI * u.y;
  return vec3(ring * cos(angle), ring * sin(angle), z) * pow(u.z, 1.0 / 3.0);
}

vec3 aroundAxis(vec3 axis, vec3 local) {
  vec3 helper = abs(axis.y) < 0.99 ? vec3(0.0, 1.0, 0.0) : vec3(1.0, 0.0, 0.0);
  vec3 side = normalize(cross(axis, helper));
  vec3 other = cross(axis, side);
  return side * local.x + other * local.y + axis * local.z;
}

vec3 tone(float depth) {
  return mix(mix(uCold, uColdDeep, depth), mix(uHot, uHotDeep, depth), uHeat);
}

float lumaOf(vec3 color) {
  return dot(color, vec3(0.30, 0.59, 0.11));
}

vec3 hueOf(vec3 color) {
  vec3 hue = mix(vec3(1.0), color / max(lumaOf(color), 0.004), 0.85);
  return hue * min(1.0, 2.2 / max(hue.r, max(hue.g, hue.b)));
}

vec2 cover(vec2 uv, float shape, float aspect) {
  if (aspect > shape) uv.x = (uv.x - 0.5) * shape / aspect + 0.5;
  else uv.y = (uv.y - 0.45) * aspect / shape + 0.45;
  return uv;
}

vec3 pictureLight(vec3 color, float ownColor) {
  float strength = smoothstep(0.004, 0.55, lumaOf(color) * uLight);
  vec3 tinted = tone(0.75 * (1.0 - smoothstep(0.0, 0.7, strength)));
  return mix(tinted, hueOf(color) * 0.8, ownColor) * strength;
}

vec3 clipLight(vec2 uv, float shape, float level) {
  return pictureLight(textureLod(uClip, cover(uv, shape, uClipAspect), level).rgb, uOwnColor);
}

vec2 insideBox(vec3 origin, vec3 direction, vec3 low, vec3 high) {
  vec3 inverse = 1.0 / direction;
  vec3 a = (low - origin) * inverse;
  vec3 b = (high - origin) * inverse;
  vec3 near = min(a, b);
  vec3 far = max(a, b);
  return vec2(max(max(near.x, near.y), near.z), min(min(far.x, far.y), far.z));
}

void block(vec3 origin, vec3 direction, vec3 low, vec3 high, int kind, vec3 color, float roughness, inout Hit hit) {
  vec2 span = insideBox(origin, direction, low, high);
  if (span.x >= span.y || span.x <= 0.002 || span.x >= hit.distance) return;
  vec3 local = (origin + direction * span.x - (low + high) * 0.5) / ((high - low) * 0.5);
  vec3 size = abs(local);
  float largest = max(size.x, max(size.y, size.z));
  vec3 normal = normalize(sign(local) * step(vec3(largest - 1e-5), size) + vec3(0.0, 0.0, 1e-6));
  hit = Hit(span.x, normal, kind, color, roughness);
}

void rod(vec3 origin, vec3 direction, vec3 start, vec3 end, float radius, vec3 color, inout Hit hit) {
  float size = length(end - start);
  vec3 axis = (end - start) / size;
  vec3 offset = origin - start;
  float along = dot(direction, axis);
  float square = max(1.0 - along * along, 1e-5);
  float distance = (along * dot(axis, offset) - dot(direction, offset)) / square;
  float reach = dot(axis, offset + direction * distance);
  if (reach < 0.0 || reach > size) return;
  vec3 away = offset + direction * distance - axis * reach;
  float inside = radius * radius - dot(away, away);
  if (inside < 0.0) return;
  distance -= sqrt(inside / square);
  if (distance <= 0.002 || distance >= hit.distance) return;
  hit = Hit(distance, normalize(away - direction * sqrt(inside / square)), GLOW, color, 1.0);
}

Light rodLight(vec3 start, vec3 axis, float reach, float radius) {
  float angle = 2.0 * PI * random();
  vec3 normal = aroundAxis(axis, vec3(cos(angle), sin(angle), 0.0));
  return Light(start + axis * reach + normal * radius * 1.3, normal, vec3(0.0), 0.0);
}

void wall(vec3 origin, vec3 direction, vec3 point, vec3 normal, vec3 color, inout Hit hit) {
  float facing = dot(direction, normal);
  float distance = dot(point - origin, normal) / facing;
  if (distance <= 0.002 || distance >= hit.distance) return;
  hit = Hit(distance, facing < 0.0 ? normal : -normal, STONE, color, 0.5);
}

vec3 concrete(vec3 point, vec3 normal) {
  vec2 flat2 = abs(normal.x) > 0.6 ? point.zy : abs(normal.y) > 0.6 ? point.xz : point.xy;
  float grit = textureLod(uNoise, point * 0.13, 0.0).r * 0.45;
  grit += textureLod(uNoise, point * 0.61 + 0.3, 0.0).g * 0.33;
  grit += textureLod(uNoise, point * 2.7 + 0.7, 0.0).b * 0.22;
  vec2 cell = fract(flat2 / vec2(1.25, 2.5));
  vec2 edge = min(cell, 1.0 - cell) * vec2(1.25, 2.5);
  float seam = smoothstep(0.004, 0.016, min(edge.x, edge.y));
  return vec3(0.05 + 0.42 * grit * grit) * mix(0.35, 1.0, seam);
}

float limb(vec3 point, vec3 start, vec3 end, float startRadius, float endRadius) {
  vec3 fromStart = point - start;
  vec3 along = end - start;
  float share = clamp(dot(fromStart, along) / dot(along, along), 0.0, 1.0);
  return length(fromStart - along * share) - mix(startRadius, endRadius, share);
}

float blend(float a, float b, float softness) {
  float overlap = max(softness - abs(a - b), 0.0) / softness;
  return min(a, b) - overlap * overlap * softness * 0.25;
}

float drawnBody(vec3 point) {
  vec3 hips = uJoints[0];
  vec3 chest = uJoints[1];
  vec3 slim = vec3(1.0, 1.0, 1.42);
  vec3 flattened = point * slim;
  float torso = limb(flattened, (hips + vec3(0.0, -0.06, 0.0)) * slim, chest * slim, 0.158, 0.160);
  vec3 collar = chest + vec3(0.0, 0.185, 0.0);
  float left = limb(flattened, collar * slim, uJoints[2] * slim, 0.066, 0.064);
  float right = limb(flattened, collar * slim, uJoints[3] * slim, 0.066, 0.064);
  float coat = blend(torso, min(left, right), 0.17) * 0.78;
  float head = (length((point - uJoints[12]) * vec3(1.20, 0.92, 0.98)) - 0.112) * 0.84;
  float neck = limb(point, chest + vec3(0.0, 0.10, 0.0), uJoints[12] - vec3(0.0, 0.06, 0.02), 0.064, 0.050);
  float limbs = FAR;
  for (int side = 0; side < 2; side++) {
    vec3 hip = hips + vec3(float(side) * 0.19 - 0.095, -0.02, 0.0);
    vec3 knee = uJoints[8 + side];
    vec3 ankle = uJoints[10 + side];
    float upperLeg = limb(point, hip, knee, 0.098, 0.072);
    float lowerLeg = limb(point, knee, ankle, 0.074, 0.060);
    float foot = limb(point, ankle - vec3(0.0, 0.03, 0.0), ankle + vec3(0.0, -0.045, 0.16), 0.052, 0.038);
    float upperArm = limb(point, uJoints[2 + side], uJoints[4 + side], 0.066, 0.052);
    float lowerArm = limb(point, uJoints[4 + side], uJoints[6 + side], 0.053, 0.034);
    limbs = min(limbs, min(blend(min(upperLeg, lowerLeg), foot, 0.04), min(upperArm, lowerArm)));
  }
  return blend(blend(coat, limbs, 0.05), blend(neck, head, 0.04), 0.05);
}

float cutBody(vec3 point) {
  vec2 size = vec2(textureSize(uFigure, 0));
  vec2 spot = vec2(0.5 * size.x, size.y - uFigureFloor) + vec2(point.x, -point.y) / uFigureStep;
  vec3 shape = textureLod(uFigure, spot / size, 0.0).rgb;
  float thickness = point.z > 0.0 ? shape.g : shape.b;
  return max(shape.r, (abs(point.z) - thickness) * 0.55);
}

float solidBody(vec3 point) {
  return textureLod(uBody, (point - uBodyLow) / uBodySize, 0.0).r;
}

vec3 outfit(vec3 point) {
  vec3 place = (point - uBodyLow) / uBodySize;
  vec2 spot = place.xy * vec2(0.5, 1.0);
  vec4 behind = textureLod(uOutfit, spot, 0.0);
  vec4 before = textureLod(uOutfit, spot + vec2(0.5, 0.0), 0.0);
  vec3 cloth = abs(behind.a - place.z) < abs(before.a - place.z) ? behind.rgb : before.rgb;
  return mix(vec3(dot(cloth, vec3(0.30, 0.59, 0.11))), cloth, uColorShare);
}

float body(vec3 point) {
  float figure = FAR;
  if (uBodySize.x > 0.0) figure = solidBody(point);
  else if (uFigureStep > 0.0) figure = cutBody(point);
  else figure = drawnBody(point);
  if (uBriefcase < 0.5 || uBriefcase > 1.5) return figure;
  vec3 fromCase = abs(point - uHand + vec3(0.0, 0.25, 0.0)) - vec3(0.045, 0.15, 0.21);
  return min(figure, length(max(fromCase, 0.0)) + min(max(fromCase.x, max(fromCase.y, fromCase.z)), 0.0) - 0.012);
}

void person(vec3 origin, vec3 direction, float height, inout Hit hit) {
  float turnCos = cos(uTurn);
  float turnSin = sin(uTurn);
  mat3 turn = mat3(turnCos, 0.0, turnSin, 0.0, 1.0, 0.0, -turnSin, 0.0, turnCos);
  vec3 start = turn * (origin - vec3(uPersonX, height, uPersonZ));
  vec3 heading = turn * direction;
  bool isSolid = uBodySize.x > 0.0;
  vec3 low = isSolid ? uBodyLow : vec3(-0.70, 0.0, -0.62);
  vec3 high = isSolid ? uBodyLow + uBodySize : vec3(0.70, 2.25, 0.62);
  vec2 span = insideBox(start, heading, low, high);
  float travelled = max(span.x, 0.0);
  float end = min(span.y, hit.distance);
  float gap = travelled < end ? 1.0 : 0.0;
  for (int i = 0; i < 44 && gap > 0.003 && travelled < end; i++) {
    gap = body(start + heading * travelled);
    travelled += gap * 0.92;
  }
  if (travelled >= end || gap > 0.02) return;
  vec3 point = start + heading * travelled;
  vec3 slope = vec3(0.0);
  for (int i = 0; i < 4; i++) {
    vec3 corner = vec3(((i + 3) >> 1) & 1, (i >> 1) & 1, i & 1) * 2.0 - 1.0;
    slope += corner * body(point + corner * 0.005);
  }
  hit = Hit(travelled, normalize(slope) * turn, STONE, vec3(0.10), 0.42);
  if (!isSolid || solidBody(point) > 0.02) return;
  hit.color = outfit(point);
  hit.roughness = 0.62;
}

void briefcaseOnFloor(vec3 origin, vec3 direction, inout Hit hit) {
  if (uBriefcase < 1.5) return;
  vec3 foot = vec3(uCaseX, 0.0, uCaseZ);
  vec3 leather = vec3(0.10);
  block(origin, direction, foot + vec3(-0.24, 0.0, -0.06), foot + vec3(0.24, 0.34, 0.06), STONE, leather, 0.3, hit);
  block(origin, direction, foot + vec3(-0.08, 0.41, -0.015), foot + vec3(0.08, 0.435, 0.015), STONE, leather, 0.3, hit);
  block(origin, direction, foot + vec3(-0.08, 0.34, -0.015), foot + vec3(-0.06, 0.42, 0.015), STONE, leather, 0.3, hit);
  block(origin, direction, foot + vec3(0.06, 0.34, -0.015), foot + vec3(0.08, 0.42, 0.015), STONE, leather, 0.3, hit);
}

struct Wave {
  float tilt;
  float front;
};

Wave kickWave(float away) {
  Wave wave = Wave(0.0, 0.0);
  for (int i = 0; i < 4; i++) {
    float beats = fract(uBeat) + float(i);
    float behind = away - 2.6 * beats - 0.25;
    float front = exp(-behind * behind * 3.2 - beats * 0.5);
    wave.tilt += sin(behind * 8.0) * front;
    wave.front += front;
  }
  wave.tilt *= uKicks * 0.30 / (1.0 + 0.10 * away);
  wave.front = min(wave.front * uKicks, 1.0);
  return wave;
}

void water(vec3 origin, vec3 direction, inout Hit hit) {
  if (direction.y >= 0.0) return;
  float distance = -origin.y / direction.y;
  if (distance <= 0.0 || distance >= hit.distance) return;
  vec3 point = origin + direction * distance;
  float calm = clamp(1.0 - distance / 90.0, 0.12, 1.0);
  vec3 drift = vec3(point.x * 0.55, uTime * 0.10, point.z * 0.55);
  vec2 slope = (textureLod(uNoise, drift * 0.23, 0.0).rg - 0.5) * 0.050;
  slope += (textureLod(uNoise, drift * 0.90 + 0.3, 0.0).rg - 0.5) * 0.022;
  float worn = smoothstep(0.50, 0.62, textureLod(uNoise, vec3(point.xz * 0.035, 0.37), 0.0).r) * (1.0 - uPolish);
  slope *= mix(uWaves, max(uWaves, 1.6), worn);
  vec2 fromPerson = point.xz - vec2(uPersonX, uPersonZ);
  float away = length(fromPerson) + 1e-3;
  float ring = sin(away * 15.0 - uTime * 8.0) * exp(-away * 1.1) * 0.010;
  slope += fromPerson / away * ring;
  Wave wave = Wave(0.0, 0.0);
  if (uKicks > 0.0) wave = kickWave(away);
  slope += fromPerson / away * wave.tilt;
  vec3 normal = normalize(vec3(slope.x * calm, 1.0, slope.y * calm));
  hit = Hit(distance, normal, WATER, vec3(0.018, 0.020, 0.024), mix(0.010, 0.17, worn * (1.0 - 0.8 * wave.front)));
}

vec2 crowdShape(float across, float up, float row, float copy, float level) {
  float place = across / 3.5 + hash(row) * 9.0 + 0.5 * copy;
  float cell = floor(place);
  float inside = place - cell;
  float character = hash(cell * 1.7 + row * 13.0 + copy * 5.0);
  if (hash(cell + row * 31.0 + copy * 77.0) > 0.5) inside = 1.0 - inside;
  float frames = float(textureSize(uCrowd, 0).z);
  float moment = mod(uTime * 24.0 + character * 331.0, 2.0 * frames - 2.0);
  float layer = moment < frames ? moment : 2.0 * frames - 2.0 - moment;
  vec2 uv = vec2(inside, 1.0 - up * (0.86 + 0.28 * character));
  float solid = textureLod(uCrowd, vec3(uv, floor(layer)), level).r;
  float rim = textureLod(uCrowd, vec3(uv.x, max(uv.y - 0.045, 0.0), floor(layer)), 2.0).r;
  return vec2(solid, rim);
}

void crowd(vec3 origin, vec3 direction, float nearest, float height, inout Hit hit) {
  for (int i = 0; i < 12; i++) {
    float row = float(i);
    if (row >= uPeople) break;
    float depth = nearest - row * 1.05 - row * row * 0.05;
    float distance = (depth - origin.z) / direction.z;
    if (distance <= 0.05 || distance >= hit.distance) continue;
    vec3 point = origin + direction * distance;
    float hop = 0.13 * abs(sin(PI * uBeat + hash(row) * 0.8)) * (0.4 + hash(row + 5.0));
    float up = (point.y - height - hop - 0.16 * (hash(row + 2.0) - 0.5)) / 1.06;
    if (up > 1.0 || point.y < 0.0) continue;
    vec2 shape = vec2(1.0);
    float level = clamp(log2(distance * 5200.0 / (uLens * uResolution.x)), 0.0, 3.5);
    if (up > 0.0) {
      shape = crowdShape(point.x, up, row, 0.0, level);
      vec2 other = crowdShape(point.x, up, row, 1.0, level);
      if (other.x > shape.x) shape = other;
    }
    if (shape.x < 0.5) continue;
    float edge = smoothstep(0.80, 0.10, shape.y) * 0.75;
    vec3 normal = normalize(vec3(0.0, 0.25 + 0.9 * edge, 0.25 - 1.1 * edge));
    hit = Hit(distance, normal, CROWD, vec3(mix(0.002, 0.030, 0.17 * edge * edge)), edge);
  }
}

float smoke(vec3 point) {
  float broad = textureLod(uNoise, point * 0.050 + vec3(0.0, -uTime * 0.012, uTime * 0.008), 0.0).r;
  vec3 fineSpot = point * vec3(0.19, 0.23, 0.19) + vec3(uTime * 0.02, -uTime * 0.03, 0.0);
  return smoothstep(0.32, 0.74, broad * 0.6 + textureLod(uNoise, fineSpot, 0.0).g * 0.4);
}

const float FORWARD = 0.45;

float scatter(float facing) {
  return (1.0 - FORWARD * FORWARD) / (4.0 * PI * pow(1.0 + FORWARD * FORWARD - 2.0 * FORWARD * facing, 1.5));
}
