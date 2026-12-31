#define WATER_IS_A_WINDOW

const float LIGHT_THICKNESS = 0.3;
const float STAGE_DISTANCE = 15.0;
const vec2 STAGE_SIZE = vec2(6.4, 3.3);
const float STAGE_BASE = 0.9;
const float CROWD_DISTANCE = 2.4;
const float CROWD_HEIGHT = 0.12;
const vec2 NEAR_BEAMS_FADE = vec2(1.0, 4.5);
const int CLUB_SOURCES = 3;
const int CLUB_BEAMS = 9;

bool inClub = false;

vec3 flipped(vec3 value) {
  return vec3(value.x, -value.y, value.z);
}

float stageDepth() {
  return uPersonZ - STAGE_DISTANCE;
}

vec3 stageGlow(vec2 uv, float level) {
  if (uHasClip < 0.5) return mix(uHot, uHotDeep, uv.y) * uLight;
  vec3 color = textureLod(uClip, cover(vec2(1.0 - uv.x, uv.y), STAGE_SIZE.x / STAGE_SIZE.y, uClipAspect), level).rgb;
  float strength = smoothstep(0.004, 0.55, lumaOf(color));
  vec3 tinted = mix(uHot, uHotDeep, 0.75 * (1.0 - smoothstep(0.0, 0.7, strength)));
  return mix(tinted, hueOf(color) * 0.8, uOwnColor) * strength * uLight * 4.5;
}

void stage(vec3 origin, vec3 direction, inout Hit hit) {
  float distance = (stageDepth() - origin.z) / direction.z;
  if (distance <= 0.002 || distance >= hit.distance) return;
  vec2 spot = (origin + direction * distance).xy - vec2(0.0, STAGE_BASE + STAGE_SIZE.y);
  if (abs(spot.x) > STAGE_SIZE.x || abs(spot.y) > STAGE_SIZE.y) return;
  vec2 uv = vec2(spot.x, -spot.y) / STAGE_SIZE * 0.5 + 0.5;
  hit = Hit(distance, vec3(0.0, 0.0, 1.0), GLOW, stageGlow(uv, blurLevel), 1.0);
}

Source clubSource(int index) {
  float depth = stageDepth();
  if (index == 0) return aimed(vec3(0.0, 9.0, depth), vec3(0.0, 6.6, uPersonZ + 5.0), 0.0);
  float side = index == 1 ? -1.0 : 1.0;
  return aimed(vec3(side * 7.5, 8.2, depth + 1.0), vec3(-side * 5.0, 3.4, uPersonZ + 2.0), side);
}

vec3 lasers(vec3 origin, vec3 direction, float limit) {
  if (origin.y >= 0.0) return vec3(0.0);
  vec3 from = flipped(origin);
  vec3 heading = flipped(direction);
  vec3 total = vec3(0.0);
  float pixel = pixelAngle();
  float skipped = mix(NEAR_BEAMS_FADE.x, NEAR_BEAMS_FADE.y, random());
  from += heading * skipped;
  for (int index = 0; index < CLUB_SOURCES; index++) {
    Source source = clubSource(index);
    for (int beam = 0; beam < CLUB_BEAMS; beam++) {
      float angle = (float(beam) / float(CLUB_BEAMS - 1) * 2.0 - 1.0) * uSpread + uSweep * source.mirror;
      float power = laserPower(float(index * CLUB_BEAMS + beam), float(beam) / float(CLUB_BEAMS - 1));
      total += beamFrom(source, angle, uHot * 1.3 * uLight * power, from, heading, limit - skipped, pixel);
    }
  }
  return total;
}

void trace(vec3 origin, vec3 direction, inout Hit hit) {
  inClub = origin.y < 0.0;
  vec3 from = inClub ? flipped(origin) : origin;
  vec3 heading = inClub ? flipped(direction) : direction;
  person(from, heading, 0.0, hit);
  if (inClub) {
    crowd(from, heading, uPersonZ - CROWD_DISTANCE, CROWD_HEIGHT, hit);
    stage(from, heading, hit);
  } else {
    briefcaseOnFloor(from, heading, hit);
    tubes(from, heading, hit);
  }
  water(from, heading, hit);
  if (inClub) hit.normal = flipped(hit.normal);
}

float passing() {
  return smoothstep(1.2, 0.1, abs(uEyeY));
}

float windowShare(float grazing) {
  return mix(0.24 + 0.76 * grazing, 1.0, passing());
}

float windowBlur() {
  return mix(0.45, 0.04, passing());
}

Light pickLight() {
  if (!inClub) return tubeLight();
  vec2 uv = random2();
  vec2 spot = vec2(uv.x * 2.0 - 1.0, 1.0 - uv.y * 2.0) * STAGE_SIZE;
  vec3 position = flipped(vec3(spot.x, STAGE_BASE + STAGE_SIZE.y + spot.y, stageDepth() + 0.03));
  return Light(position, vec3(0.0, 0.0, 1.0), stageGlow(uv, 5.0) * 4.0, 4.0 * STAGE_SIZE.x * STAGE_SIZE.y);
}
