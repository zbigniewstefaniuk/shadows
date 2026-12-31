uniform float uDoor;

const float LIGHT_THICKNESS = 0.4;
const float GATE_DEPTH = -3.0;
const float GATE_HEIGHT = 9.0;
const float GATE_HALF = 1.55;

vec3 gateGlow(vec2 spot, float level) {
  if (uHasClip > 0.5) return clipLight(vec2(spot.x, 1.0 - spot.y), 2.0 * GATE_HALF / GATE_HEIGHT, level) * 3.0;
  return tone(smoothstep(0.10, 0.85, spot.y)) * 2.4 * uLight;
}

void trace(vec3 origin, vec3 direction, inout Hit hit) {
  person(origin, direction, 1.80, hit);
  block(origin, direction, vec3(-3.4, 0.0, -0.8), vec3(3.4, 1.80, 0.9), STONE, vec3(0.015), 0.4, hit);
  crowd(origin, direction, 9.6, 1.15, hit);
  water(origin, direction, hit);
  float distance = (GATE_DEPTH - origin.z) / direction.z;
  if (distance <= 0.0 || distance >= hit.distance) return;
  vec3 point = origin + direction * distance;
  if (abs(point.x) > GATE_HALF * uDoor || point.y > GATE_HEIGHT) return;
  vec2 spot = vec2(point.x / GATE_HALF * 0.5 + 0.5, point.y / GATE_HEIGHT);
  hit = Hit(distance, vec3(0.0, 0.0, 1.0), GLOW, gateGlow(spot, blurLevel), 1.0);
}

Light pickLight() {
  vec2 u = random2();
  vec3 position = vec3((u.x * 2.0 - 1.0) * GATE_HALF * uDoor, u.y * GATE_HEIGHT, GATE_DEPTH + 0.03);
  vec3 emission = gateGlow(vec2((u.x - 0.5) * uDoor + 0.5, u.y), 5.0) * 9.0;
  return Light(position, vec3(0.0, 0.0, 1.0), emission, 2.0 * GATE_HALF * GATE_HEIGHT * uDoor);
}
