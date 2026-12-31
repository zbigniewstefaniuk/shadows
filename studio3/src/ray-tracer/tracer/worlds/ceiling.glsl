uniform float uChase;
uniform float uSteady;

const float LIGHT_THICKNESS = 0.3;
const float CEILING = 3.55;
const float BAR_GAP = 1.5;
const float BAR_DEPTH = 0.09;
const float BAR_HALF = 7.0;
const float BAR_START = 8.0;
const float BAR_COUNT = 26.0;

float barPower(float index) {
  return mix(0.10 + pow(0.5 + 0.5 * sin(index * 0.62 + 0.6 + uTime * uChase), 5.0), 0.42, uSteady);
}

vec3 barGlow(float across, float index) {
  return tone(0.8 * smoothstep(0.1, 1.0, abs(across) / BAR_HALF)) * barPower(index) * uLight;
}

void trace(vec3 origin, vec3 direction, inout Hit hit) {
  person(origin, direction, uPeople > 0.5 ? 0.75 : 0.0, hit);
  crowd(origin, direction, 5.6, 0.95, hit);
  water(origin, direction, hit);
  float distance = (CEILING - origin.y) / direction.y;
  if (distance <= 0.0 || distance >= hit.distance) return;
  vec3 point = origin + direction * distance;
  float index = floor((BAR_START - point.z) / BAR_GAP);
  float inside = BAR_START - point.z - index * BAR_GAP;
  bool lit = abs(point.x) < BAR_HALF && inside < BAR_DEPTH && index >= 0.0 && index < BAR_COUNT;
  hit = Hit(distance, vec3(0.0, -1.0, 0.0), STONE, vec3(0.02), 0.5);
  if (!lit) return;
  hit.kind = GLOW;
  hit.color = barGlow(point.x, index) * 14.0;
}

Light pickLight() {
  float index = floor(random() * BAR_COUNT);
  float across = (random() * 2.0 - 1.0) * BAR_HALF;
  vec3 position = vec3(across, CEILING - 0.02, BAR_START - index * BAR_GAP - 0.5 * BAR_DEPTH);
  float area = 2.0 * BAR_HALF * BAR_DEPTH * BAR_COUNT;
  return Light(position, vec3(0.0, -1.0, 0.0), barGlow(across, index) * 70.0, area);
}
