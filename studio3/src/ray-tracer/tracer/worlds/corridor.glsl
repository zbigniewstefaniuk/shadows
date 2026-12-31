uniform float uDoor;
uniform float uDoorWidth;
uniform float uPillarLights;

const float LIGHT_THICKNESS = 0.4;
const float DOOR_DEPTH = -32.0;
const vec2 DOOR_SIZE = vec2(2.1, 2.3);
const float STRIP_FROM_MIDDLE = 3.30;
const float STRIP_TOP = 5.3;
const float STRIP_RADIUS = 0.022;

vec2 doorSize() {
  return DOOR_SIZE * vec2(uDoorWidth, 1.0);
}

vec3 stripGlow() {
  return tone(0.12) * 3.2 * uPillarLights;
}

vec3 stripFoot(int index) {
  float side = mod(float(index), 2.0) * 2.0 - 1.0;
  return vec3(side * STRIP_FROM_MIDDLE, 0.12, FIRST_COLUMN - floor(float(index) * 0.5) * COLUMN_GAP);
}

void strips(vec3 origin, vec3 direction, inout Hit hit) {
  for (int i = 0; i < 2 * COLUMNS_IN_ROW; i++) {
    vec3 foot = stripFoot(i);
    rod(origin, direction, foot, vec3(foot.x, STRIP_TOP, foot.z), STRIP_RADIUS, stripGlow(), hit);
  }
}

Light stripLight(float share) {
  vec3 foot = stripFoot(min(int(random() * float(2 * COLUMNS_IN_ROW)), 2 * COLUMNS_IN_ROW - 1));
  float size = STRIP_TOP - foot.y;
  Light light = rodLight(foot, vec3(0.0, 1.0, 0.0), size * random(), STRIP_RADIUS);
  light.emission = stripGlow();
  light.area = 2.0 * PI * STRIP_RADIUS * size * float(2 * COLUMNS_IN_ROW) * 2.0 / share;
  return light;
}

vec3 doorGlow(vec2 spot, float level) {
  if (uHasClip > 0.5) return clipLight(vec2(spot.x, 1.0 - spot.y), doorSize().x / DOOR_SIZE.y, level) * 5.0;
  return tone(0.85 * smoothstep(0.10, 1.0, spot.y)) * 3.4 * uLight;
}

void trace(vec3 origin, vec3 direction, inout Hit hit) {
  person(origin, direction, 0.0, hit);
  briefcaseOnFloor(origin, direction, hit);
  if (uPillarLights > 0.0) strips(origin, direction, hit);
  hall(origin, direction, hit);
  water(origin, direction, hit);
  float distance = (DOOR_DEPTH - origin.z) / direction.z;
  if (distance <= 0.0 || distance >= hit.distance) return;
  vec3 point = origin + direction * distance;
  bool lit = abs(point.x) < doorSize().x * uDoor && point.y < 2.0 * DOOR_SIZE.y;
  hit = Hit(distance, vec3(0.0, 0.0, 1.0), STONE, vec3(0.06), 0.5);
  if (!lit) return;
  hit.kind = GLOW;
  hit.color = doorGlow(vec2(point.x / doorSize().x * 0.5 + 0.5, point.y / DOOR_SIZE.y * 0.5), blurLevel);
}

Light pickLight() {
  float stripShare = uPillarLights > 0.0 ? 0.4 : 0.0;
  if (random() < stripShare) return stripLight(stripShare);
  vec2 u = random2();
  vec3 position = vec3((u.x * 2.0 - 1.0) * doorSize().x * uDoor, u.y * 2.0 * DOOR_SIZE.y, DOOR_DEPTH + 0.03);
  vec2 spot = vec2((u.x - 0.5) * uDoor + 0.5, u.y);
  float area = 4.0 * doorSize().x * DOOR_SIZE.y * uDoor / (1.0 - stripShare);
  return Light(position, vec3(0.0, 0.0, 1.0), doorGlow(spot, 5.0) * 8.0, area);
}
