#define HAS_SPOTLIGHT
#define HAS_LASERS

uniform float uSpread;

const float LIGHT_THICKNESS = 0.3;
const float LAMP_HEIGHT = 7.2;
const float LAMP_RADIUS = 0.10;
const float LAMP_BEHIND = 4.2;
const float FLOOR_LIGHT = 330.0;
const int SHAFT_STEPS = 3;
const float SHAFT_REACH = 26.0;
const float SHAFT_DENSITY = 0.038;
const float FAR_STRENGTH = 0.45;
const float TUBES_SHARE = 0.7;
const float SCREEN_VEIL = 0.09;

vec3 lampPlace() {
  return vec3(0.6 * uPersonX, LAMP_HEIGHT, uPersonZ + LAMP_BEHIND);
}

vec3 beamPath() {
  return lampPlace() - vec3(0.6 * uPersonX, 0.0, uLightZ);
}

void trace(vec3 origin, vec3 direction, inout Hit hit) {
  person(origin, direction, 0.0, hit);
  tubes(origin, direction, hit);
  water(origin, direction, hit);
}

vec3 projected(bool left, vec3 origin, vec3 direction, float limit) {
  vec2 uv;
  Hit hit;
  hit.distance = limit;
  if (!meetsScreen(origin, direction, panelAt(left), uv, hit)) return vec3(0.0);
  vec2 edge = smoothstep(vec2(0.0), vec2(0.05), min(uv, 1.0 - uv));
  vec3 veil = tone(0.5) * SCREEN_VEIL * uLight * uScreens;
  return (panelGlow(left, uv, 0.0) + veil) * edge.x * edge.y;
}

vec3 spotlight(vec3 point, out vec3 toLight) {
  vec3 lamp = lampPlace() + vec3(1.0, 0.0, 1.0) * insideBall() * LAMP_RADIUS;
  vec3 offset = lamp - point;
  float square = dot(offset, offset);
  toLight = offset / sqrt(square);
  vec3 path = beamPath();
  float edge = dot(toLight, normalize(path));
  float open = smoothstep(cos(uSpread), cos(uSpread * 0.78), edge);
  if (open <= 0.0) return vec3(0.0);
  Hit blocker;
  blocker.distance = FAR;
  blocker.kind = NOTHING;
  person(point + toLight * 0.02, toLight, 0.0, blocker);
  if (blocker.kind != NOTHING) return vec3(0.0);
  float stronger = mix(1.0, dot(path, path) / (LAMP_HEIGHT * LAMP_HEIGHT), FAR_STRENGTH);
  return tone(0.0) * uLight * FLOOR_LIGHT * stronger * open / max(square, 4.0);
}

vec3 lightShaft(vec3 origin, vec3 direction, float limit) {
  vec3 total = vec3(0.0);
  float reach = min(limit, SHAFT_REACH);
  for (int i = 0; i < SHAFT_STEPS; i++) {
    vec3 point = origin + direction * reach * (float(i) + random()) / float(SHAFT_STEPS);
    vec3 toLight;
    vec3 light = spotlight(point, toLight);
    total += light * scatter(dot(direction, toLight)) * (0.35 + smoke(point));
  }
  return total * SHAFT_DENSITY * reach / float(SHAFT_STEPS);
}

vec3 lasers(vec3 origin, vec3 direction, float limit) {
  vec3 total = lightShaft(origin, direction, limit);
  if (uScreens <= 0.0) return total;
  if (uHasLeft > 0.5) total += projected(true, origin, direction, limit);
  if (uHasRight > 0.5) total += projected(false, origin, direction, limit);
  return total;
}

Light pickLight() {
  Light light;
  float panelShare;
  if (uScreens > 0.0 && pickPanel(1.0 - TUBES_SHARE, light, panelShare)) return light;
  light = tubeLight();
  light.emission /= uScreens > 0.0 ? 1.0 - panelShare : 1.0;
  return light;
}
