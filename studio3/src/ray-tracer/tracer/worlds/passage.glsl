#define HAS_SPOTLIGHT
#define HAS_LASERS

uniform float uSpread;

const float LIGHT_THICKNESS = 0.3;
const float LAMP_HEIGHT = 7.6;
const float LAMP_RADIUS = 0.10;
const float LAMP_LEAD = 1.1;
const float FLOOR_LIGHT = 700.0;
const float TUBES_SHARE = 0.7;
const float SCREEN_VEIL = 0.09;

vec3 lampPlace() {
  return vec3(0.6 * uPersonX, LAMP_HEIGHT, uLightZ + LAMP_LEAD);
}

vec3 lampAxis() {
  return normalize(vec3(0.0, LAMP_HEIGHT, LAMP_LEAD));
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

vec3 lasers(vec3 origin, vec3 direction, float limit) {
  if (uScreens <= 0.0) return vec3(0.0);
  return uHasLeft * projected(true, origin, direction, limit) + uHasRight * projected(false, origin, direction, limit);
}

vec3 spotlight(vec3 point, out vec3 toLight) {
  vec3 lamp = lampPlace() + vec3(1.0, 0.0, 1.0) * insideBall() * LAMP_RADIUS;
  vec3 offset = lamp - point;
  float square = dot(offset, offset);
  toLight = offset / sqrt(square);
  float edge = dot(toLight, lampAxis());
  float open = smoothstep(cos(uSpread), cos(uSpread * 0.78), edge);
  if (open <= 0.0) return vec3(0.0);
  Hit blocker;
  blocker.distance = FAR;
  blocker.kind = NOTHING;
  person(point + toLight * 0.02, toLight, 0.0, blocker);
  if (blocker.kind != NOTHING) return vec3(0.0);
  return tone(0.0) * uLight * FLOOR_LIGHT * open / max(square, 4.0);
}

Light pickLight() {
  Light light;
  float panelShare;
  if (uScreens > 0.0 && pickPanel(1.0 - TUBES_SHARE, light, panelShare)) return light;
  light = tubeLight();
  light.emission /= uScreens > 0.0 ? 1.0 - panelShare : 1.0;
  return light;
}
