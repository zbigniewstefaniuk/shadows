#define HAS_SPOTLIGHT

uniform float uSlats;
uniform float uLampX;
uniform float uLampY;

const float LIGHT_THICKNESS = 0.2;
const float WALL_DEPTH = -7.0;
const float GLASS_DEPTH = -8.0;
const float SLAT_WIDTH = 0.30;
const float SLAT_GAP = 0.34;
const float PANE_WIDTH = 4.3;
const float POST_HALF = 0.10;
const float CORD_HALF = 0.014;
const float LAMP_DEPTH = -26.0;
const float LAMP_RADIUS = 0.22;
const vec2 WINDOW_HALF = vec2(6.45, 3.3);
const float WINDOW_MIDDLE = 3.75;

bool insideWindow(vec2 spot) {
  vec2 away = abs(spot - vec2(0.0, WINDOW_MIDDLE)) - WINDOW_HALF;
  return max(away.x, away.y) < 0.0 && abs(fract(spot.x / PANE_WIDTH) - 0.5) * PANE_WIDTH < 0.5 * PANE_WIDTH - POST_HALF;
}

bool onCord(float across) {
  return abs(fract(across / PANE_WIDTH * 3.0) - 0.5) * PANE_WIDTH / 3.0 < CORD_HALF;
}

float slatRise() {
  return (1.0 - uSlats) * 1.25 * SLAT_GAP;
}

bool meetsSlat(vec3 entry, vec3 direction, out float share) {
  float start = entry.y / SLAT_GAP;
  float end = start + (direction.y * SLAT_WIDTH / -direction.z - slatRise()) / SLAT_GAP;
  share = 0.0;
  if (floor(start) == floor(end)) return false;
  share = ((end > start ? ceil(start) : floor(start)) - start) / (end - start);
  return true;
}

vec3 glassGlow(vec2 spot) {
  float height = (spot.y - WINDOW_MIDDLE) / WINDOW_HALF.y;
  float away = length((spot - vec2(uLampX * 0.45, uLampY * 0.75)) * vec2(0.28, 0.42));
  return tone(0.35 + 0.35 * smoothstep(-0.8, 0.9, height)) * uLight * (0.10 + 1.15 * exp(-away * away));
}

void window(vec3 origin, vec3 direction, inout Hit hit) {
  float distance = (WALL_DEPTH - origin.z) / direction.z;
  if (distance <= 0.002 || distance >= hit.distance) return;
  vec3 entry = origin + direction * distance;
  vec3 facing = vec3(0.0, 0.0, direction.z < 0.0 ? 1.0 : -1.0);
  if (direction.z >= 0.0 || !insideWindow(entry.xy)) {
    hit = Hit(distance, facing, STONE, concrete(entry, facing) * 0.35, 0.5);
    return;
  }
  float share;
  if (meetsSlat(entry, direction, share)) {
    vec3 normal = normalize(vec3(0.0, SLAT_WIDTH, slatRise()));
    if (dot(normal, direction) > 0.0) normal = -normal;
    hit = Hit(distance + share * SLAT_WIDTH / -direction.z, normal, STONE, vec3(0.16), 0.35);
    return;
  }
  if (onCord(entry.x)) {
    hit = Hit(distance, facing, STONE, vec3(0.02), 0.5);
    return;
  }
  float far = (GLASS_DEPTH - origin.z) / direction.z;
  hit = Hit(far, vec3(0.0, 0.0, 1.0), GLOW, glassGlow((origin + direction * far).xy), 1.0);
}

void trace(vec3 origin, vec3 direction, inout Hit hit) {
  person(origin, direction, 0.0, hit);
  panels(origin, direction, hit);
  water(origin, direction, hit);
  window(origin, direction, hit);
}

vec3 spotlight(vec3 point, out vec3 toLight) {
  vec3 lamp = vec3(uLampX * 2.6, 2.0 + uLampY * 1.9, LAMP_DEPTH) + insideBall() * LAMP_RADIUS;
  toLight = normalize(lamp - point);
  if (point.z <= WALL_DEPTH) return vec3(0.0);
  Hit blocker;
  blocker.distance = FAR;
  blocker.kind = NOTHING;
  trace(point + toLight * 0.01, toLight, blocker);
  if (blocker.kind != GLOW || blocker.normal.z < 0.999) return vec3(0.0);
  return tone(0.05) * uLight * 11.0;
}

Light pickLight() {
  Light light;
  float panelShare;
  if (pickPanel(0.3, light, panelShare)) return light;
  vec2 spot = (random2() * 2.0 - 1.0) * WINDOW_HALF + vec2(0.0, WINDOW_MIDDLE);
  float area = 4.0 * WINDOW_HALF.x * WINDOW_HALF.y / (1.0 - panelShare);
  return Light(vec3(spot, GLASS_DEPTH + 0.03), vec3(0.0, 0.0, 1.0), glassGlow(spot) * 0.9, area);
}
