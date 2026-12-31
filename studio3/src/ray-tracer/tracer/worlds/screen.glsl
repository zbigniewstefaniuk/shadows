uniform float uLasers;
uniform float uDigitsZ;

const float LIGHT_THICKNESS = 0.4;
const vec2 OPENING = vec2(1.10, 2.74);
const float HALL_SHIFT = 16.0;
const int STAGE_SOURCES = 4;
const int STAGE_BEAMS = 5;
const int LAMPS = 14;
const int NUMBERS = 30;
const float SHARP_NUMBERS = 5.0;
const float NUMBERS_BEHIND = 3.3;
const float NUMBERS_BEFORE = 0.7;
const float NUMBER_SCALE = 0.30;

bool isFrozen(vec3 point) {
  return false;
}

bool isSolid(vec2 uv, vec2 seat, bool frozen) {
  return true;
}

vec2 seatOf(vec2 uv, bool frozen) {
  return uv;
}

float shownCloseness(float closeness, vec3 point) {
  return mix(1.0 / RELIEF_EYE.z, closeness, smoothstep(7.5, 1.6, uEyeZ));
}

float firstDepth() {
  return RELIEF_EYE.z * 0.98;
}

vec3 screenGlow(Relief relief, float level) {
  return pictureLight(reliefColor(relief, level), uOwnColor) * 1.5;
}

void floatingNumbers(vec3 origin, vec3 direction, inout Hit hit) {
  for (int i = 0; i < NUMBERS; i++) {
    float seed = float(i);
    float deep = mix(-NUMBERS_BEHIND, NUMBERS_BEFORE, hash(seed * 5.3 + 0.1)) * step(SHARP_NUMBERS, seed);
    float across = (hash(seed * 1.7 + 0.3) * 2.0 - 1.0) * (1.15 - 0.25 * deep);
    vec3 place = vec3(across, 0.55 + hash(seed * 2.9 + 0.7) * 1.7, uDigitsZ + deep);
    float distance = (place.z - origin.z) / direction.z;
    if (distance <= 0.0 || distance >= hit.distance) continue;
    vec2 spot = (origin + direction * distance - place).xy / NUMBER_SCALE + 0.5 * CELL;
    if (spot.x < 0.0 || spot.y < 0.0 || spot.x > CELL.x || spot.y > CELL.y) continue;
    if (numberInk(vec2(seed, 3.0) * CELL + spot) < 0.5) continue;
    hit = Hit(distance, vec3(0.0, 0.0, 1.0), GLOW, tone(0.0) * 1.6 * exp(0.28 * deep) * uLight, 1.0);
  }
}

void trace(vec3 origin, vec3 direction, inout Hit hit) {
  if (uDigitsZ > 0.0) floatingNumbers(origin, direction, hit);
  if (origin.z > 0.0) {
    Hit room = hit;
    hall(origin - vec3(0.0, 0.0, HALL_SHIFT), direction, room);
    water(origin, direction, room);
    float toOpening = -origin.z / direction.z;
    if (direction.z >= 0.0 || room.distance < toOpening) {
      hit = room;
      return;
    }
    vec3 point = origin + direction * toOpening;
    if (abs(point.x) > OPENING.x || point.y > OPENING.y) {
      hit = Hit(toOpening, vec3(0.0, 0.0, 1.0), STONE, concrete(point, vec3(0.0, 0.0, 1.0)), 0.5);
      return;
    }
  }
  Relief relief;
  if (!meetsRelief(origin, direction, hit.distance, relief)) return;
  hit = Hit(relief.distance, vec3(0.0, 0.0, 1.0), GLOW, screenGlow(relief, reliefLevel(relief)), 1.0);
}

vec3 lampLight(vec3 origin, vec3 direction, float limit) {
  vec3 total = vec3(0.0);
  for (int i = 0; i < LAMPS; i++) {
    float seed = float(i);
    float side = float(i % 2) * 2.0 - 1.0;
    vec3 place = vec3(side * (1.35 + hash(seed * 3.1 + 0.2) * 2.2), 0.5 + hash(seed * 1.9 + 0.6) * 2.7, 0.35 + hash(seed * 4.7) * 1.4);
    vec3 toLamp = place - origin;
    float distance = length(toLamp);
    if (distance > limit || dot(toLamp, direction) <= 0.0) continue;
    float away = length(cross(toLamp / distance, direction)) * distance;
    vec3 color = hash(seed * 7.7) < 0.7 ? uHot : uCold;
    total += color * exp(-away * away * 700.0);
  }
  return total * 5.0;
}

vec3 lasers(vec3 origin, vec3 direction, float limit) {
  vec3 total = vec3(0.0);
  if (uLasers <= 0.0) return total;
  float pixel = pixelAngle();
  float beamEnd = 3.0 * smoothstep(2.4, 1.4, uEyeZ);
  if (uDigitsZ > 0.0) total += lampLight(origin, direction, limit) * uLasers;
  for (int index = 0; index < STAGE_SOURCES; index++) {
    float side = float(index / 2) * 2.0 - 1.0;
    float row = float(index % 2);
    vec3 place = vec3(side * (6.5 - 2.6 * row), 5.4 + 1.9 * row, -21.0);
    Source source = aimed(place, vec3(side * (2.1 + 0.5 * row), 1.7 + 1.3 * row, -0.4), side + 0.4);
    for (int beam = 0; beam < STAGE_BEAMS; beam++) {
      float angle = (float(beam) / float(STAGE_BEAMS - 1) * 2.0 - 1.0) * uSpread + uSweep * source.mirror;
      vec3 heading = normalize(source.axis * cos(angle) + source.across * sin(angle));
      Beam beamInside = Beam(place, heading, (beamEnd - place.z) / heading.z);
      float power = laserPower(float(index * STAGE_BEAMS + beam), float(beam) / float(STAGE_BEAMS - 1));
      total += beamLight(beamInside, uHot * 1.5 * uLasers * power, origin, direction, limit, pixel);
    }
  }
  return total;
}

Light pickLight() {
  vec2 uv = random2();
  vec3 position = vec3((uv.x * 2.0 - 1.0) * OPENING.x, (1.0 - uv.y) * OPENING.y, 0.03);
  Relief relief = Relief(uv, position, 1.0, false, false);
  return Light(position, vec3(0.0, 0.0, 1.0), screenGlow(relief, 5.0) * mix(5.0, 90.0, smoothstep(2.0, 6.0, uEyeZ)), 2.0 * OPENING.x * OPENING.y);
}
