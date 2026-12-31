#define HAS_SPOTLIGHT

uniform float uLampX;
uniform float uLampY;

const float LIGHT_THICKNESS = 0.2;
const float WALL_DEPTH = -7.0;
const float GLASS_DEPTH = -8.0;
const float LAMP_DEPTH = -26.0;
const float LAMP_RADIUS = 0.22;

bool insideWindow(vec2 spot) {
  vec2 away = abs(spot - vec2(0.0, WINDOW_MIDDLE)) - WINDOW_HALF;
  return max(away.x, away.y) < 0.0 && betweenPosts(spot.x);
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
  if (meetsBlind(entry, direction, distance, hit)) return;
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
