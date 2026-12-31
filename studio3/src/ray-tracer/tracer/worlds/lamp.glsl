#define HAS_SPOTLIGHT

uniform float uSpread;
uniform float uLampX;

const float LIGHT_THICKNESS = 0.2;
const float LAMP_HEIGHT = 9.0;
const float LAMP_RADIUS = 0.16;
const float FLOOR_LIGHT = 1500.0;

vec3 lampPlace() {
  return vec3(uPersonX + uLampX, LAMP_HEIGHT, uPersonZ - 0.35);
}

vec3 lampAxis() {
  return normalize(lampPlace() - vec3(uPersonX, 0.0, uPersonZ - 0.15));
}

void trace(vec3 origin, vec3 direction, inout Hit hit) {
  person(origin, direction, 0.0, hit);
  panels(origin, direction, hit);
  water(origin, direction, hit);
  float distance = (LAMP_HEIGHT - origin.y) / direction.y;
  if (distance <= 0.0 || distance >= hit.distance) return;
  if (length((origin + direction * distance - lampPlace()).xz) > LAMP_RADIUS) return;
  hit = Hit(distance, vec3(0.0, -1.0, 0.0), GLOW, tone(0.0) * uLight * 14.0, 1.0);
}

vec3 spotlight(vec3 point, out vec3 toLight) {
  vec3 lamp = lampPlace() + vec3(1.0, 0.0, 1.0) * insideBall() * LAMP_RADIUS;
  vec3 offset = lamp - point;
  float square = dot(offset, offset);
  toLight = offset / sqrt(square);
  float edge = dot(toLight, lampAxis());
  float open = smoothstep(cos(uSpread), cos(uSpread * 0.82), edge);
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
  if (pickPanel(1.0, light, panelShare)) return light;
  return Light(lampPlace(), vec3(0.0, -1.0, 0.0), vec3(0.0), 0.0);
}
