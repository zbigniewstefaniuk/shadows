uniform float uReach;
uniform float uRows;
uniform float uChase;
uniform float uLean;
uniform float uTwist;
uniform float uBreath;
uniform float uRipple;

const float TUBE_TOP = 6.5;
const float TUBE_RADIUS = 0.045;
const float FIRST_ROW = -1.2;
const float ROW_GAP = 4.0;
const int MOST_TUBES = 20;
const float DARK_TUBE = 0.004;
const float FLOOD_FLARE = 5.0;
const float RIPPLE_LEAN = 0.12;
const float RIPPLE_TURN = 0.07;
const float RIPPLE_SHIMMER = 0.45;

struct Tube {
  vec3 top;
  vec3 down;
};

int tubeCount() {
  return max(1, int(uRows + 0.5) * 2);
}

vec2 turned(vec2 point, float angle) {
  return vec2(point.x * cos(angle) - point.y * sin(angle), point.x * sin(angle) + point.y * cos(angle));
}

Tube tubeAt(int index) {
  float middle = 0.5 * TUBE_TOP;
  if (uRows < 0.5) {
    vec2 up = turned(vec2(0.0, middle), uLean);
    return Tube(vec3(1.66 + up.x, middle + up.y, -3.0), vec3(-2.0 * up, 0.0));
  }
  float side = mod(float(index), 2.0) * 2.0 - 1.0;
  float row = floor(float(index) * 0.5);
  float lean = uLean + uRipple * RIPPLE_LEAN * sin(row * 1.1 - uTime * 2.6);
  float turn = uTwist * row + uRipple * RIPPLE_TURN * sin(row * 0.55 - uTime * 1.5);
  vec2 up = turned(vec2(0.0, middle), lean * side);
  vec2 spot = turned(vec2(side * 2.5, 0.0) + up, turn);
  vec3 top = vec3(spot.x, middle + spot.y, FIRST_ROW - row * ROW_GAP);
  vec3 down = vec3(-2.0 * turned(up, turn), 0.0);
#ifdef STAND_UP
  STAND_UP(top, down, row, side);
#endif
  return Tube(top, down);
}

float tubePower(int index) {
#ifdef TUBE_POWER
  float row = floor(float(index) * 0.5);
  return TUBE_POWER(row, FIRST_ROW - row * ROW_GAP);
#endif
  if (uRows < 0.5) return 1.0;
  float pair = floor(float(index) * 0.5);
  float phase = fract(pair / 6.0 - uTime * 0.6);
  float power = mix(1.0, 0.06 + 1.5 * exp(-6.0 * phase), clamp(uChase, 0.0, 1.0));
  if (uRipple <= 0.0) return power;
  float shimmer = textureLod(uNoise, vec3(pair * 0.37, float(index) * 0.21, uTime * 0.9), 0.0).r * 2.0 - 1.0;
  return power * (1.0 + uRipple * RIPPLE_SHIMMER * shimmer);
}

float breathing(float height) {
  float slow = textureLod(uNoise, vec3(0.31, uTime * 0.11, 0.62), 0.0).r;
  float travelling = textureLod(uNoise, vec3(height * 0.055 - uTime * 0.16, 0.27, uTime * 0.05), 0.0).g;
  return mix(1.0, 0.12 + 2.4 * smoothstep(0.34, 0.68, 0.45 * slow + 0.55 * travelling), uBreath);
}

vec3 tubeGlow(float height) {
  vec3 color = tone(0.55 * smoothstep(0.35, 1.0, height / TUBE_TOP)) * breathing(height);
  return mix(color, vec3(1.0), uFlood) * uLight * (1.0 + FLOOD_FLARE * uFlood * uFlood);
}

void tubes(vec3 origin, vec3 direction, inout Hit hit) {
  for (int i = 0; i < min(tubeCount(), MOST_TUBES); i++) {
    if (tubePower(i) < DARK_TUBE) continue;
    Tube tube = tubeAt(i);
    float before = hit.distance;
    rod(origin, direction, tube.top, tube.top + tube.down * uReach, TUBE_RADIUS, vec3(0.0), hit);
    if (hit.distance < before) hit.color = tubeGlow(origin.y + direction.y * hit.distance) * 10.0 * tubePower(i);
  }
}

Light tubeLight() {
  int count = min(tubeCount(), MOST_TUBES);
#ifdef LIT_PAIRS
  count = min(count, 2 * LIT_PAIRS);
#endif
  int index = min(int(random() * float(count)), count - 1);
  Tube tube = tubeAt(index);
  float size = length(tube.down);
  Light light = rodLight(tube.top, tube.down / size, size * uReach * random(), TUBE_RADIUS);
  light.emission = tubeGlow(light.position.y) * 27.0 * tubePower(index) * step(0.0, light.position.y);
  light.area = size * uReach * 0.08 * PI * 2.0 * float(count);
  return light;
}
