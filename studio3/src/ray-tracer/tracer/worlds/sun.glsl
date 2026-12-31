#define HAS_SKY

uniform float uSunHeight;
uniform float uSunSize;

const float LIGHT_THICKNESS = 0.6;
const float SUN_DEPTH = -70.0;

vec3 sky(vec3 direction) {
  return mix(uColdDeep, uCold, 0.12) * 0.55 * exp(-max(direction.y, 0.0) * 9.0);
}

vec3 sunGlow(float height) {
  return tone(smoothstep(0.95, -0.55, height)) * uLight * mix(2.0, 1.1, smoothstep(0.9, -0.9, height));
}

void trace(vec3 origin, vec3 direction, inout Hit hit) {
  person(origin, direction, 0.0, hit);
  panels(origin, direction, hit);
  water(origin, direction, hit);
  float distance = (SUN_DEPTH - origin.z) / direction.z;
  if (distance <= 0.0 || distance >= hit.distance) return;
  vec2 fromCenter = origin.xy + direction.xy * distance - vec2(0.0, uSunHeight);
  if (length(fromCenter) > uSunSize) return;
  hit = Hit(distance, vec3(0.0, 0.0, 1.0), GLOW, sunGlow(fromCenter.y / uSunSize), 1.0);
}

Light pickLight() {
  Light light;
  float panelShare;
  if (pickPanel(0.35, light, panelShare)) return light;
  float angle = 2.0 * PI * random();
  float radius = sqrt(random()) * uSunSize;
  vec2 fromCenter = vec2(cos(angle), sin(angle)) * radius;
  vec3 position = vec3(fromCenter.x, uSunHeight + fromCenter.y, SUN_DEPTH + 0.03);
  float above = step(0.0, position.y);
  vec3 emission = sunGlow(fromCenter.y / uSunSize) * 5.0 * above;
  return Light(position, vec3(0.0, 0.0, 1.0), emission, PI * uSunSize * uSunSize / (1.0 - panelShare));
}
