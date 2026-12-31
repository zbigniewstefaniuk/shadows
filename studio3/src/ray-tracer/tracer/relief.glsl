uniform float uLayers;

const vec3 RELIEF_EYE = vec3(0.0, 1.27, 2.6);
const float RELIEF_VIEW = 0.565;
const float NEAREST = 3.0;
const float FARTHEST = 40.0;
const float SKIN = 0.035;
const float STEP_GROWTH = 1.5;
const float EDGE_FADE = 0.06;
const float BEHIND_SHADE = 0.35;
const int RELIEF_STEPS = 60;

struct Relief {
  vec2 uv;
  vec3 point;
  float distance;
  bool behind;
  bool frozen;
};

float firstDepth();
float shownCloseness(float closeness, vec3 point);
bool isFrozen(vec3 point);
vec2 seatOf(vec2 uv, bool frozen);
bool isSolid(vec2 uv, vec2 seat, bool frozen);

vec2 pictureSpot(vec3 fromEye) {
  vec2 spot = fromEye.xy / (-fromEye.z * RELIEF_VIEW);
  return vec2(spot.x / uClipAspect, -spot.y) * 0.5 + 0.5;
}

vec2 folded(vec2 uv) {
  return 1.0 - abs(1.0 - mod(uv, 2.0));
}

vec4 layerSample(vec2 uv, vec2 corner, vec2 size, float level, bool frozen) {
  vec2 margin = 1.5 * exp2(level) / vec2(textureSize(uClip, 0));
  vec2 spot = clamp(corner + folded(uv) * size, corner + margin, corner + size - margin);
  return frozen ? textureLod(uLeft, spot, level) : textureLod(uClip, spot, level);
}

float closenessFrom(float light) {
  float shade = light <= 0.0031308 ? light * 12.92 : 1.055 * pow(light, 1.0 / 2.4) - 0.055;
  return mix(1.0 / FARTHEST, 1.0 / NEAREST, shade);
}

float closenessAt(vec2 uv, bool frozen) {
  return closenessFrom(layerSample(uv, vec2(0.0, 1.0 / uLayers), vec2(1.0, 1.0 / uLayers), 0.0, frozen).r);
}

float closenessBehind(vec2 uv, bool frozen) {
  vec2 size = vec2(0.5, 0.5 / uLayers);
  return closenessFrom(layerSample(uv, vec2(0.5, 2.0 / uLayers), size, 0.0, frozen).r);
}

float insidePicture(vec2 uv) {
  vec2 beyond = max(abs(uv - 0.5) - 0.5, 0.0);
  return 1.0 - smoothstep(0.0, EDGE_FADE, max(beyond.x, beyond.y));
}

vec3 reliefColor(Relief relief, float level) {
  vec2 soft = (random2() - 0.5) * 1.2 / vec2(textureSize(uClip, 0)) * vec2(1.0, uLayers);
  vec2 uv = relief.uv + soft;
  float shown = insidePicture(uv);
  if (relief.behind) {
    vec2 size = vec2(0.5, 0.5 / uLayers);
    return layerSample(uv, vec2(0.0, 2.0 / uLayers), size, level, relief.frozen).rgb * shown * BEHIND_SHADE;
  }
  return layerSample(uv, vec2(0.0), vec2(1.0, 1.0 / uLayers), level, relief.frozen).rgb * shown;
}

float reliefLevel(Relief relief) {
  float rows = float(textureSize(uClip, 0).y) / uLayers;
  float footprint = pixelAngle() * relief.distance / (2.0 * RELIEF_VIEW * -(relief.point - RELIEF_EYE).z);
  return clamp(log2(footprint * rows), 0.0, 5.0);
}

bool meetsRelief(vec3 origin, vec3 direction, float limit, out Relief relief) {
  if (direction.z > -0.03) return false;
  vec3 start = origin - RELIEF_EYE;
  float first = 1.0 / max(-start.z, firstDepth());
  float last = 1.0 / (FARTHEST * 1.1);
  float stride = (first - last) / float(RELIEF_STEPS);
  float offset = random();
  float formerGap = -1.0;
  float formerDistance = 0.0;
  relief.behind = false;
  for (int i = 0; i < RELIEF_STEPS; i++) {
    float closeness = first - stride * (float(i) + offset);
    float distance = (1.0 / closeness + start.z) / -direction.z;
    if (distance >= limit) return false;
    vec3 fromEye = start + direction * distance;
    relief.uv = pictureSpot(fromEye);
    relief.point = origin + direction * distance;
    relief.distance = distance;
    relief.frozen = isFrozen(relief.point);
    vec2 seat = seatOf(relief.uv, relief.frozen);
    float gap = shownCloseness(closenessAt(seat, relief.frozen), relief.point) - closeness;
    bool solid = isSolid(relief.uv, seat, relief.frozen);
    if (gap >= 0.0 && gap < SKIN + stride * STEP_GROWTH && solid) {
      float share = formerGap < 0.0 ? formerGap / (formerGap - gap) : 1.0;
      relief.distance = mix(formerDistance, distance, share);
      relief.point = origin + direction * relief.distance;
      relief.uv = pictureSpot(relief.point - RELIEF_EYE);
      return true;
    }
    if (gap >= 0.0 && uLayers > 2.0 && solid) {
      relief.behind = shownCloseness(closenessBehind(seat, relief.frozen), relief.point) >= closeness;
      if (relief.behind) return true;
    }
    formerGap = gap;
    formerDistance = distance;
  }
  return isSolid(relief.uv, seatOf(relief.uv, relief.frozen), relief.frozen);
}
