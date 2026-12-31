uniform float uCut;

const float LIGHT_THICKNESS = 0.4;
const vec3 CUT_SOURCE = RELIEF_EYE + vec3(-1.9, 1.1, -0.2);
const float CUT_START = -0.80;
const float CUT_END = 0.95;
const float CUT_LEAN = 0.20;
const float GRAINS_ACROSS = 190.0;
const float LINE_WIDTH = 0.03;
const float AFTERGLOW = 1.6;
const float FROZEN_LIFT = 1.4;

vec3 cutNormal() {
  float angle = mix(CUT_START, CUT_END, uCut);
  return normalize(vec3(cos(angle), CUT_LEAN, sin(angle)));
}

float cutSide(vec3 point) {
  return dot(point - CUT_SOURCE, cutNormal());
}

float firstDepth() {
  return 0.8;
}

float shownCloseness(float closeness, vec3 point) {
  return closeness;
}

bool isFrozen(vec3 point) {
  return cutSide(point) > 0.0;
}

vec2 grains() {
  return vec2(GRAINS_ACROSS, GRAINS_ACROSS / uClipAspect);
}

vec2 seatOf(vec2 uv, bool frozen) {
  return frozen ? (floor(uv * grains()) + 0.5) / grains() : uv;
}

bool isSolid(vec2 uv, vec2 seat, bool frozen) {
  return !frozen || length((uv - seat) * grains()) < 0.33;
}

vec3 cutLine(vec3 point, float distance) {
  float away = abs(cutSide(point)) / (LINE_WIDTH * (0.6 + 0.12 * distance));
  return uHot * 16.0 * exp(-away * away) * step(0.001, uCut) * step(uCut, 0.999);
}

void trace(vec3 origin, vec3 direction, inout Hit hit) {
  Relief relief;
  if (!meetsRelief(origin, direction, hit.distance, relief)) return;
  vec3 color = reliefColor(relief, reliefLevel(relief));
  vec3 seen = relief.frozen ? pictureLight(color * FROZEN_LIFT, 0.0) * 2.2 : pictureLight(color, uOwnColor) * 1.2;
  float fresh = relief.frozen ? 0.0 : exp(cutSide(relief.point) * 2.0) * step(uCut, 0.999);
  seen = seen * (1.0 + AFTERGLOW * fresh) + cutLine(relief.point, relief.distance);
  hit = Hit(relief.distance, vec3(0.0, 0.0, 1.0), GLOW, seen, 1.0);
}

vec3 lasers(vec3 origin, vec3 direction, float limit) {
  if (uCut <= 0.0 || uCut >= 1.0) return vec3(0.0);
  vec3 normal = cutNormal();
  float facing = dot(direction, normal);
  float distance = dot(CUT_SOURCE - origin, normal) / facing;
  if (distance <= 0.0 || distance >= limit) return vec3(0.0);
  vec3 point = origin + direction * distance;
  float away = length(point - CUT_SOURCE);
  return uHot * 0.010 * (0.5 + veil(point)) / max(abs(facing), 0.12) / (1.0 + 0.10 * away);
}

Light pickLight() {
  return Light(vec3(0.0, 30.0, 0.0), vec3(0.0, -1.0, 0.0), vec3(0.0), 0.0);
}
