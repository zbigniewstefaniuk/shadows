#define HAS_SPOTLIGHT
#define HAS_LASERS

uniform float uLampX;
uniform float uLampY;
uniform float uUnderline;
uniform float uTypedEdge;
uniform float uCursor;
uniform float uCursorBeam;
uniform float uBlink;
uniform float uSlash;
uniform float uGlitch;
uniform float uGather;

const float LIGHT_THICKNESS = 0.4;
const float LAMP_DEPTH = -3.4;
const float WORDS_BASE = 1.35;
const float WIDEST_WORDS = 11.6;
const float TALLEST_WORDS = 1.75;
const float RULE_MARGIN = 0.25;
const float CURSOR_DEPTH = 0.25;
const float CURSOR_RADIUS = 0.035;
const float BEAM_RADIUS = 0.013;
const float BEAM_TOP = 9.0;
const float TUBE_RADIUS = 0.045;
const float TUBE_POWER = 1.7;
const int GRAIN_COUNT = 110;
const float GRAIN_FLIGHT = 0.42;
const float GRAIN_DRIFT = 0.85;
const float BEAM_GATHERED = 0.75;
const float FULL_BEAM_LIGHT = 7.0;
const vec3 SLASH_AXIS = normalize(vec3(1.0, 0.145, 0.0));
const float SLASH_REACH = 17.0;
const float SLASH_DEPTH = 0.35;
const float SLASH_RADIUS = 0.028;
const float SHARD_SIZE = 0.50;
const int SPARK_COUNT = 56;
const float GLITCH_RATE = 11.0;
const float STRIP_HEIGHT = 0.27;
const float THREAD_HEIGHT = 0.05;
const float BLOCK_WIDTH = 1.7;
const float STREAK_WIDTH = 0.62;
const float LINE_STEP = 0.31;

float wordsWidth() {
  return min(WIDEST_WORDS, TALLEST_WORDS * uLettersAspect);
}

float wordsHeight() {
  return wordsWidth() / uLettersAspect;
}

vec3 slashCenter() {
  return vec3(0.0, WORDS_BASE + 0.5 * wordsHeight(), SLASH_DEPTH);
}

vec2 shattered(vec2 point, out float missing) {
  vec2 cell = floor(point / SHARD_SIZE);
  float nearest = FAR;
  float second = FAR;
  float seed = 0.0;
  for (int i = 0; i < 9; i++) {
    vec2 other = cell + vec2(float(i % 3), float(i / 3)) - 1.0;
    float code = other.x * 1.37 + other.y * 17.31;
    vec2 seat = (other + vec2(hash(code), hash(code + 31.0))) * SHARD_SIZE;
    float away = length((point - seat) * vec2(1.0, 0.72));
    second = min(second, max(away, nearest));
    if (away < nearest) {
      nearest = away;
      seed = code;
    }
  }
  vec2 fromSlash = point - slashCenter().xy;
  float above = sign(fromSlash.y - fromSlash.x * SLASH_AXIS.y / SLASH_AXIS.x);
  float burst = 1.0 - exp(-3.2 * uSlash);
  vec2 push = vec2(hash(seed) - 0.5, above * (0.15 + 0.7 * hash(seed + 4.0))) * 0.8 + fromSlash * 0.10;
  float crack = 0.012 + 0.10 * burst - 0.5 * (second - nearest);
  float gone = step(hash(seed + 9.0), 1.15 * uSlash * uSlash);
  missing = max(crack, gone);
  return point - push * burst;
}

float glitchMoment() {
  return floor(uTime * GLITCH_RATE);
}

float stripSeed(vec2 place) {
  float moment = glitchMoment();
  float strip = floor(place.y / STRIP_HEIGHT + hash(moment * 1.7));
  float block = floor(place.x / BLOCK_WIDTH + 5.0 * hash(strip * 3.1 + floor(moment * 0.5)));
  return strip * 13.7 + block * 5.3 + floor(moment * 0.5 + hash(strip)) * 2.9;
}

vec2 torn(vec2 place) {
  float seed = stripSeed(place);
  float thread = floor(place.y / THREAD_HEIGHT) + glitchMoment() * 7.7;
  float broken = step(1.0 - 0.95 * uGlitch, hash(seed));
  float loose = step(1.0 - 0.55 * uGlitch, hash(thread * 1.9));
  float shift = broken * (hash(seed + 2.0) - 0.5) * 3.2 * uGlitch;
  shift += loose * (hash(thread * 2.3 + 1.0) - 0.5) * 1.5 * uGlitch;
  vec2 point = vec2(place.x + shift, place.y);
  float streaked = broken * step(1.0 - 0.6 * uGlitch, hash(seed + 7.0));
  float held = (floor(point.x / STREAK_WIDTH) + hash(thread * 3.7)) * STREAK_WIDTH;
  point.x = mix(point.x, held, streaked);
  return point;
}

float lightLine(vec2 place) {
  float middle = WORDS_BASE + 0.5 * wordsHeight();
  float row = floor((place.y - middle) / LINE_STEP);
  float seed = row * 9.1 + glitchMoment() * 3.3;
  float shown = step(1.0 - 0.8 * uGlitch, hash(seed)) * step(abs(row + 0.5), 3.5);
  if (shown < 0.5) return FAR;
  float height = middle + (row + 0.2 + 0.6 * hash(seed + 1.0)) * LINE_STEP;
  float center = (hash(seed + 2.0) - 0.5) * (wordsWidth() + 1.5);
  float reach = 0.3 + 1.9 * hash(seed + 3.0) * uGlitch;
  return max(abs(place.x - center) - reach, abs(place.y - height) - 0.011);
}

float glitchTurn(vec2 place) {
  return step(1.0 - mix(0.55, 0.22, uHeat) * uGlitch, hash(stripSeed(place) + 11.0));
}

float outside(vec2 place) {
  float missing = -1.0;
  vec2 point = uGlitch > 0.0 ? torn(place) : place;
  if (uSlash > 0.0) point = shattered(point, missing);
  float width = wordsWidth();
  float height = wordsHeight();
  vec2 uv = vec2(point.x / width + 0.5, 1.0 - (point.y - WORDS_BASE) / height);
  vec2 inside = clamp(uv, vec2(0.002), vec2(0.998));
  float gap = length((uv - inside) * vec2(width, height));
  float letters = textureLod(uLetters, inside, 0.0).r * width + gap;
  letters = max(max(letters, (uv.x - uTypedEdge) * width), missing);
  float ruleHalf = (0.5 * width - RULE_MARGIN) * uUnderline;
  float across = abs(point.x + 0.5 * width - RULE_MARGIN - ruleHalf) - ruleHalf;
  float down = min(abs(point.y - WORDS_BASE), abs(point.y - WORDS_BASE + 0.12)) - 0.018;
  float opening = min(letters, max(across, down));
  return uGlitch > 0.0 ? min(opening, lightLine(place)) : opening;
}

vec3 spotlight(vec3 point, out vec3 toLight) {
  vec3 lamp = vec3(uLampX, uLampY, LAMP_DEPTH);
  vec3 offset = lamp - point;
  float square = dot(offset, offset);
  toLight = offset / sqrt(square);
  float open = 1.0;
  if (point.z > 0.0) open = smoothstep(0.012, -0.012, outside(mix(point.xy, lamp.xy, point.z / (point.z - lamp.z))));
  return tone(0.0) * uLight * 1700.0 * open / max(square, 9.0);
}

float cursorPower() {
  return uCursor * mix(1.0, step(fract(uBeat), 0.5), step(0.5, uBlink));
}

vec3 cursorFoot() {
  return vec3((uTypedEdge - 0.5) * wordsWidth() + 0.13, WORDS_BASE - 0.05, CURSOR_DEPTH);
}

float gathered() {
  return smoothstep(0.0, BEAM_GATHERED, uGather);
}

float cursorLow() {
  return mix(0.0, cursorFoot().y, gathered());
}

float cursorHigh() {
  return mix(BEAM_TOP, cursorFoot().y + wordsHeight() * 0.92, gathered());
}

float slashPower() {
  return uSlash > 0.0 ? 1.4 * exp(-1.7 * uSlash) : 0.0;
}

float slashTip() {
  return SLASH_REACH * (2.0 * min(1.0, uSlash * 9.0) - 1.0);
}

void trace(vec3 origin, vec3 direction, inout Hit hit) {
  if (uPersonZ > 0.0) person(origin, direction, 0.0, hit);
  water(origin, direction, hit);
  float front = -origin.z / direction.z;
  if (front > 0.0 && front < hit.distance) {
    vec3 point = origin + direction * front;
    if (outside(point.xy) > 0.0) {
      vec3 normal = vec3(0.0, 0.0, direction.z < 0.0 ? 1.0 : -1.0);
      hit = Hit(front, normal, STONE, concrete(point + vec3(0.0, 0.0, 3.0), vec3(0.0, 0.0, 1.0)), 0.5);
    }
  }
  float power = cursorPower();
  if (power > 0.0) {
    vec3 foot = cursorFoot();
    vec3 color = mix(tone(0.0), vec3(1.0), 0.25 * (1.0 - uHeat)) * power * mix(6.0, 2.6, uHeat);
    color *= mix(TUBE_POWER, 1.0, gathered());
    vec3 low = vec3(foot.x, cursorLow(), foot.z);
    rod(origin, direction, low, vec3(foot.x, cursorHigh(), foot.z), mix(TUBE_RADIUS, CURSOR_RADIUS, gathered()), color, hit);
    if (uCursorBeam > 0.0) {
      vec3 ground = vec3(foot.x, 0.0, foot.z);
      rod(origin, direction, ground, vec3(foot.x, BEAM_TOP, foot.z), BEAM_RADIUS, color * uCursorBeam, hit);
    }
  }
  if (uSlash > 0.0) {
    vec3 start = slashCenter() - SLASH_AXIS * SLASH_REACH;
    vec3 color = mix(uHot, vec3(1.0), 0.10) * 8.0 * slashPower();
    rod(origin, direction, start, slashCenter() + SLASH_AXIS * slashTip(), SLASH_RADIUS, color, hit);
  }
  float back = (LAMP_DEPTH - 0.8 - origin.z) / direction.z;
  if (back <= 0.0 || back >= hit.distance) return;
  vec3 point = origin + direction * back;
  float away = length(point.xy - vec2(uLampX, uLampY));
  float depth = 0.35 * smoothstep(1.0, 7.0, away);
  vec3 color = tone(depth);
  if (uGlitch > 0.0) {
    vec3 other = mix(mix(uHot, uHotDeep, depth), mix(uCold, uColdDeep, depth), uHeat);
    color = mix(color, other, glitchTurn((origin + direction * front).xy));
  }
  color *= uLight * (2.4 + 3.0 * exp(-away * away * 0.12));
  hit = Hit(back, vec3(0.0, 0.0, 1.0), GLOW, color, 1.0);
}

vec3 spark(int index, vec3 origin, vec3 direction, float limit, float pixel) {
  float seed = float(index);
  vec3 heading = normalize(vec3(hash(seed) - 0.5, hash(seed + 60.0) - 0.42, 0.45 * hash(seed + 120.0)));
  float speed = 3.0 + 11.0 * hash(seed + 180.0) * hash(seed + 240.0);
  vec3 birth = slashCenter() + SLASH_AXIS * (hash(seed + 300.0) - 0.5) * 5.0;
  float late = uSlash;
  float early = max(0.0, uSlash - 0.05 - 0.05 * hash(seed + 360.0));
  vec3 head = birth + heading * speed * (1.0 - exp(-2.2 * late)) * 0.6 - vec3(0.0, 1.6 * late * late, 0.0);
  vec3 tail = birth + heading * speed * (1.0 - exp(-2.2 * early)) * 0.6 - vec3(0.0, 1.6 * early * early, 0.0);
  vec3 path = head - tail;
  float size = max(length(path), 1e-3);
  vec3 axis = path / size;
  vec3 offset = origin - tail;
  float along = dot(direction, axis);
  float square = max(1.0 - along * along, 1e-4);
  float reach = clamp((dot(axis, offset) - along * dot(direction, offset)) / square, 0.0, size);
  vec3 toPath = tail + axis * reach - origin;
  float distance = dot(toPath, direction);
  if (distance <= 0.0 || distance >= limit) return vec3(0.0);
  float width = max(0.012, pixel * distance * 0.8);
  float away = length(toPath - direction * distance) / width;
  if (away > 4.0) return vec3(0.0);
  float life = max(0.0, 1.0 - uSlash * (0.75 + 0.9 * hash(seed + 420.0)));
  vec3 color = mix(uHot, mix(uCold, vec3(1.0), 0.5), step(0.82, hash(seed + 480.0)));
  return color * exp(-away * away) * life * (0.25 + 0.75 * reach / size) * 22.0 * 0.012 / width;
}

float gatherAt(float height) {
  vec3 foot = cursorFoot();
  float high = foot.y + wordsHeight() * 0.92;
  float share = height > high ? (BEAM_TOP - height) / (BEAM_TOP - high) : height / foot.y;
  return BEAM_GATHERED * (0.5 - sin(asin(1.0 - 2.0 * clamp(share, 0.0, 1.0)) / 3.0));
}

vec3 grain(int index, vec3 origin, vec3 direction, float limit, float pixel) {
  float seed = float(index) + 700.0;
  vec3 foot = cursorFoot();
  float home = (hash(seed) < 0.3 ? foot.y : BEAM_TOP * 0.62) * hash(seed + 60.0);
  float loose = gatherAt(home);
  float age = (uGather - loose) / min(GRAIN_FLIGHT * (0.6 + 0.8 * hash(seed + 120.0)), 1.0 - loose);
  if (age <= 0.0 || age >= 1.0) return vec3(0.0);
  float goal = foot.y + wordsHeight() * 0.92 * hash(seed + 180.0);
  float angle = 2.0 * PI * hash(seed + 240.0) + 2.4 * age;
  float away = GRAIN_DRIFT * (0.25 + hash(seed + 300.0)) * sin(PI * sqrt(age));
  float fall = age * age * (3.0 - 2.0 * age);
  vec3 place = vec3(foot.x + cos(angle) * away, mix(home, goal, fall), foot.z + 0.6 * abs(sin(angle)) * away);
  vec3 toGrain = place - origin;
  float distance = dot(toGrain, direction);
  if (distance <= 0.0 || distance >= limit) return vec3(0.0);
  float width = max(0.010, pixel * distance * 0.8);
  float off = length(toGrain - direction * distance) / width;
  if (off > 4.0) return vec3(0.0);
  float life = smoothstep(0.0, 0.12, age) * (0.35 + 0.65 * age);
  return mix(tone(0.0), vec3(1.0), 0.3) * exp(-off * off) * life * cursorPower() * 9.0 * 0.010 / width;
}

vec3 grains(vec3 origin, vec3 direction, float limit, float pixel) {
  vec3 total = vec3(0.0);
  for (int index = 0; index < GRAIN_COUNT; index++) total += grain(index, origin, direction, limit, pixel);
  return total;
}

vec3 lasers(vec3 origin, vec3 direction, float limit) {
  float pixel = 36.0 / (uLens * uResolution.x);
  if (uGather > 0.0 && uGather < 1.0) return grains(origin, direction, limit, pixel);
  if (uSlash <= 0.0) return vec3(0.0);
  vec3 total = vec3(0.0);
  for (int index = 0; index < SPARK_COUNT; index++) total += spark(index, origin, direction, limit, pixel);
  return total;
}

Light pickLight() {
  if (uSlash > 0.0) {
    float reach = (random() * 2.0 - 1.0) * 6.0;
    Light light = rodLight(slashCenter(), SLASH_AXIS, reach, SLASH_RADIUS);
    light.emission = uHot * 60.0 * slashPower() * step(reach, slashTip()) * exp(-0.22 * reach * reach);
    light.area = 5.0;
    return light;
  }
  vec3 foot = cursorFoot();
  bool onBeam = random() < 0.5 && uCursorBeam > 0.0;
  float size = onBeam ? BEAM_TOP : mix(BEAM_TOP, wordsHeight(), gathered());
  vec3 start = onBeam ? vec3(foot.x, 0.0, foot.z) : vec3(foot.x, cursorLow(), foot.z);
  Light light = rodLight(start, vec3(0.0, 1.0, 0.0), size * random(), CURSOR_RADIUS);
  light.emission = tone(0.0) * cursorPower() * (onBeam ? 5.0 * uCursorBeam : 4.0 * mix(FULL_BEAM_LIGHT, 1.8, gathered()));
  light.area = 0.5 * size;
  return light;
}
