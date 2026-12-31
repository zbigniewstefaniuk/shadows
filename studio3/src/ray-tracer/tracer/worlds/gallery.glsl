#define FOG_BOUNCES 1

uniform float uRing;

const float LIGHT_THICKNESS = 0.2;
const float SIGN_HALF = 0.035;
const float SIGN_LENGTH = 23.88;
const vec3 SIGN_CENTER = vec3(0.50, 3.92, -2.4);
const int SIGN_EDGES = 8;
const int SCREEN_COUNT = 5;

vec2 signCorner(int index) {
  if (index == 1) return vec2(-1.28, -3.02);
  if (index == 2) return vec2(-3.98, 0.00);
  if (index == 3) return vec2(-1.28, 3.02);
  if (index == 4) return vec2(0.00, 1.59);
  if (index == 5) return vec2(1.28, 3.02);
  if (index == 6) return vec2(3.98, 0.00);
  if (index == 7) return vec2(1.28, -3.02);
  return vec2(0.00, -1.59);
}

vec2 signSpot(float share) {
  float left = share * SIGN_LENGTH;
  vec2 from = signCorner(0);
  for (int edge = 0; edge < SIGN_EDGES; edge++) {
    vec2 along = signCorner(edge + 1) - from;
    float size = length(along);
    if (left <= size) return from + along * left / size;
    left -= size;
    from += along;
  }
  return from;
}

bool onSign(vec2 spot) {
  float left = uRing * SIGN_LENGTH;
  vec2 from = signCorner(0);
  for (int edge = 0; edge < SIGN_EDGES && left > 0.0; edge++) {
    vec2 along = signCorner(edge + 1) - from;
    float size = length(along);
    float drawn = min(1.0, left / size);
    float share = clamp(dot(spot - from, along) / (size * size), 0.0, drawn);
    if (length(spot - from - along * share) < SIGN_HALF) return true;
    left -= size;
    from += along;
  }
  return false;
}

Screen screenAt(int index) {
  if (index == 0) return Screen(vec3(0.55, 2.65, -2.0), 0.0, vec2(1.45, 2.60));
  if (index == 1) return Screen(vec3(-3.45, 1.85, -1.3), 0.16, vec2(1.35, 1.80));
  if (index == 2) return Screen(vec3(4.10, 1.65, -1.5), -0.16, vec2(1.15, 1.62));
  if (index == 3) return Screen(vec3(-5.95, 1.65, -3.0), 0.34, vec2(0.95, 1.62));
  return Screen(vec3(6.30, 1.50, -3.2), -0.34, vec2(0.80, 1.45));
}

float dust(vec2 spot, float seed) {
  float cloud = textureLod(uNoise, vec3(spot * vec2(0.16, 0.13), seed + uTime * 0.012), 0.0).r;
  float thread = textureLod(uNoise, vec3(spot * 0.45 + cloud, seed - uTime * 0.02), 0.0).g;
  float amount = smoothstep(0.50, 0.75, cloud * 0.6 + thread * 0.5);
  float grain = hash(floor(spot.x * 95.0) * 1.31 + floor(spot.y * 95.0) * 57.17 + seed);
  return amount * (0.25 + 0.6 * grain * grain);
}

vec3 screenGlow(int index, vec2 uv, float level) {
  vec2 size = screenAt(index).size;
  float shape = size.x / size.y;
  if (index == 0) {
    vec3 color = textureLod(uClip, cover(uv, shape, uClipAspect), level).rgb;
    return screenLight(color, max(lumaOf(color), 0.8 * color.r), uHeat) * 1.3;
  }
  if (index < 3) return sidePicture(index == 1, uv, shape, level);
  if (level > 3.0) return uCold * 0.10;
  return uCold * dust(uv * size * 2.0, float(index)) * 0.9;
}

void screens(vec3 origin, vec3 direction, inout Hit hit) {
  for (int i = 0; i < SCREEN_COUNT; i++) {
    vec2 uv;
    if (!meetsScreen(origin, direction, screenAt(i), uv, hit)) continue;
    hit.kind = GLOW;
    hit.color = screenGlow(i, uv, blurLevel) * uLight;
  }
}

void trace(vec3 origin, vec3 direction, inout Hit hit) {
  person(origin, direction, 0.0, hit);
  screens(origin, direction, hit);
  block(origin, direction, vec3(-40.0, -1.0, -8.0), vec3(40.0, 24.0, -7.0), STONE, vec3(0.16), 0.7, hit);
  water(origin, direction, hit);
  float distance = (SIGN_CENTER.z - origin.z) / direction.z;
  if (distance <= 0.002 || distance >= hit.distance) return;
  if (!onSign((origin + direction * distance - SIGN_CENTER).xy)) return;
  hit = Hit(distance, vec3(0.0, 0.0, 1.0), GLOW, tone(0.0) * 11.0 * uLight, 1.0);
}

Light pickLight() {
  if (random() < 0.5) {
    vec2 spot = signSpot(random() * uRing);
    vec3 position = SIGN_CENTER + vec3(spot, 0.04);
    vec3 normal = normalize(vec3(-normalize(spot), random() < 0.5 ? 0.8 : -0.8));
    float area = SIGN_LENGTH * uRing * 2.0 * SIGN_HALF * 4.0;
    return Light(position, normal, tone(0.0) * 26.0 * uLight * step(0.0, position.y), area);
  }
  int index = min(int(random() * 3.0), 2);
  Screen screen = screenAt(index);
  vec2 uv = random2();
  vec3 normal = screenNormal(screen);
  vec3 position = screenPoint(screen, uv) + normal * 0.03;
  vec3 emission = screenGlow(index, uv, 5.0) * 1.6 * uLight;
  return Light(position, normal, emission, 4.0 * screen.size.x * screen.size.y * 6.0);
}
