uniform float uDoor;

const float LIGHT_THICKNESS = 0.4;
const float DOOR_DEPTH = -32.0;
const vec2 DOOR_SIZE = vec2(2.1, 2.3);

vec3 doorGlow(vec2 spot, float level) {
  if (uHasClip > 0.5) return clipLight(vec2(spot.x, 1.0 - spot.y), DOOR_SIZE.x / DOOR_SIZE.y, level) * 5.0;
  return tone(0.85 * smoothstep(0.10, 1.0, spot.y)) * 3.4 * uLight;
}

void trace(vec3 origin, vec3 direction, inout Hit hit) {
  person(origin, direction, 0.0, hit);
  briefcaseOnFloor(origin, direction, hit);
  hall(origin, direction, hit);
  water(origin, direction, hit);
  float distance = (DOOR_DEPTH - origin.z) / direction.z;
  if (distance <= 0.0 || distance >= hit.distance) return;
  vec3 point = origin + direction * distance;
  bool lit = abs(point.x) < DOOR_SIZE.x * uDoor && point.y < 2.0 * DOOR_SIZE.y;
  hit = Hit(distance, vec3(0.0, 0.0, 1.0), STONE, vec3(0.06), 0.5);
  if (!lit) return;
  hit.kind = GLOW;
  hit.color = doorGlow(vec2(point.x / DOOR_SIZE.x * 0.5 + 0.5, point.y / DOOR_SIZE.y * 0.5), blurLevel);
}

Light pickLight() {
  vec2 u = random2();
  vec3 position = vec3((u.x * 2.0 - 1.0) * DOOR_SIZE.x * uDoor, u.y * 2.0 * DOOR_SIZE.y, DOOR_DEPTH + 0.03);
  vec2 spot = vec2((u.x - 0.5) * uDoor + 0.5, u.y);
  return Light(position, vec3(0.0, 0.0, 1.0), doorGlow(spot, 5.0) * 8.0, 4.0 * DOOR_SIZE.x * DOOR_SIZE.y * uDoor);
}
