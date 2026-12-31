#define HAS_SKY

uniform float uCage;

const float LIGHT_THICKNESS = 0.4;
const float SHEET_DEPTH = -6.0;
const int COLUMNS = 13;
const int ROWS = 13;
const float GRAIN = 70.0;
const float HORIZON_GLOW = 0.55;
const float TRUSS_HEIGHT = 11.0;
const vec2 NEAR_BEAMS_FADE = vec2(1.5, 5.0);
const float TRUSS_DEPTH = -19.0;

vec3 sky(vec3 direction) {
  return tone(0.55) * HORIZON_GLOW * uCage * uLight * exp(-abs(direction.y) * 9.0);
}

struct Line {
  vec3 from;
  vec3 to;
};

vec2 sheetSize() {
  return CELL * vec2(float(COLUMNS - 1), float(ROWS - 1));
}

float leaving(float delay) {
  return smoothstep(delay, delay + 0.62, uCage);
}

vec3 trussSpot(float head) {
  return vec3(head * 4.4, TRUSS_HEIGHT - 0.45 * abs(head), TRUSS_DEPTH);
}

Line lineAt(int index) {
  vec2 size = sheetSize();
  bool upright = index < COLUMNS;
  float place = float(upright ? index : index - COLUMNS) / float((upright ? COLUMNS : ROWS) - 1);
  float side = place * 2.0 - 1.0;
  float head = floor(side * 2.0 + 0.5);
  float within = (side * 2.0 - head) * 2.0;
  if (upright) {
    vec3 top = vec3(side * 0.5 * size.x, size.y, SHEET_DEPTH);
    vec3 ground = vec3(head * 3.4 + within * 11.0, 0.0, mix(-14.0, -2.6, abs(within)));
    float share = leaving(0.06 + 0.24 * abs(side));
    return Line(mix(top, trussSpot(head), share), mix(top * vec3(1.0, 0.0, 1.0), ground, share));
  }
  vec3 left = vec3(-0.5 * size.x, place * size.y, SHEET_DEPTH);
  vec3 ground = vec3(head * 1.5 + within * 17.0 + 6.0, 0.0, mix(-7.0, 6.0, place));
  float share = leaving(0.30 - 0.24 * place);
  return Line(mix(left, trussSpot(head + 0.5), share), mix(left * vec3(-1.0, 1.0, 1.0), ground, share));
}

float scattered(vec2 point) {
  float patchy = textureLod(uNoise, vec3(point * 0.09, 0.2), 0.0).r;
  return clamp(uCage * 3.0 - 0.9 * patchy + 0.25, 0.0, 1.0);
}

float dust(vec2 point) {
  float share = scattered(point);
  vec3 drift = textureLod(uNoise, vec3(point * 0.21, uTime * 0.05), 0.0).rgb - 0.5;
  vec3 fine = textureLod(uNoise, vec3(point * 1.9, uTime * 0.09), 0.0).rgb - 0.5;
  vec2 source = point - share * share * (drift.xy * 5.0 + fine.xy * 1.2 + vec2(0.0, 0.5));
  vec2 size = sheetSize();
  if (abs(source.x) > 0.5 * size.x || source.y < 0.0 || source.y > size.y) return 0.0;
  vec2 grain = floor(source * GRAIN);
  float kept = step(share * 1.02, hash(grain.x * 0.37 + grain.y * 11.3));
  vec2 cell = floor((source + vec2(0.5 * size.x, 0.0)) / CELL);
  float blink = hash(cell.x * 3.7 + cell.y * 9.1 + floor(uTime * 10.0) * 0.61);
  float shown = mix(1.0, step(0.28, blink) * (0.5 + 1.3 * blink), uFlicker);
  return numberInk(source + vec2(0.5 * size.x, 0.0)) * shown * mix(1.0, kept * 1.8, smoothstep(0.0, 0.15, share));
}

vec3 lasers(vec3 origin, vec3 direction, float limit) {
  vec3 total = vec3(0.0);
  float pixel = pixelAngle();
  float power = mix(0.75, 0.55, smoothstep(0.2, 0.9, uCage)) * uLight;
  float twin = smoothstep(0.45, 0.95, uCage);
  float skipped = mix(NEAR_BEAMS_FADE.x, NEAR_BEAMS_FADE.y, random());
  vec3 from = origin + direction * skipped;
  float beamLimit = limit - skipped;
  for (int index = 0; index < COLUMNS + ROWS; index++) {
    Line line = lineAt(index);
    vec3 along = line.to - line.from;
    float size = length(along);
    bool upright = index < COLUMNS;
    float place = float(upright ? index : index - COLUMNS) / float((upright ? COLUMNS : ROWS) - 1);
    vec3 color = tone(0.0) * power * laserPower(float(index), place);
    total += beamLight(Beam(line.from, along / size, size), color, from, direction, beamLimit, pixel);
    if (twin <= 0.0) continue;
    vec3 mirrored = vec3(-1.0, 1.0, 1.0);
    Beam other = Beam(line.from * mirrored, along * mirrored / size, size);
    total += beamLight(other, color * twin, from, direction, beamLimit, pixel);
  }
  float distance = (SHEET_DEPTH - origin.z) / direction.z;
  if (distance <= 0.0 || distance >= limit || uCage > 0.75) return total;
  return total + tone(0.0) * uLight * 0.55 * dust((origin + direction * distance).xy);
}

void trace(vec3 origin, vec3 direction, inout Hit hit) {
  person(origin, direction, 0.0, hit);
  crowd(origin, direction, uPersonZ - 1.8, mix(-1.4, 0.35, smoothstep(0.25, 0.80, uCage)), hit);
  water(origin, direction, hit);
}

Light pickLight() {
  vec2 u = random2() * 2.0 - 1.0;
  vec3 position = vec3(u.x * 8.0, TRUSS_HEIGHT + u.y * 0.05, TRUSS_DEPTH);
  return Light(position, vec3(0.0, 0.0, 1.0), tone(0.0) * 420.0 * uLight * uCage, 1.6);
}
