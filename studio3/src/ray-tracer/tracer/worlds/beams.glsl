#define FOG_BOUNCES 1

uniform float uSources;
uniform float uChase;
uniform float uHotBeams;
uniform float uHotSides;
uniform float uBigCross;

const float LIGHT_THICKNESS = 0.4;
const int MIDDLE_BEAMS = 17;
const int SIDE_BEAMS = 9;
const float SIDE_STRENGTH = 0.5;
const float CROSS_RADIUS = 0.11;

Source sourceAt(int index) {
  if (index == 0) return Source(vec3(0.0, 5.4, -40.0), vec3(0.0, -0.022, 1.0), vec3(1.0, 0.0, 0.0), 1.0);
  if (index == 1) return aimed(vec3(-13.0, 10.5, -27.0), vec3(5.0, 3.4, -4.0), 1.0);
  if (index == 2) return aimed(vec3(14.5, 2.4, -30.0), vec3(-7.0, 7.5, -5.0), -1.15);
  if (index == 3) return aimed(vec3(11.0, 13.0, -34.0), vec3(-6.0, 3.6, -5.0), -0.8);
  if (index == 4) return aimed(vec3(-9.5, 1.2, -21.0), vec3(7.0, 8.2, -6.0), 1.3);
  return aimed(vec3(4.0, 14.0, -25.0), vec3(-3.5, 3.0, -6.0), 0.5);
}

int sourceCount() {
  return int(uSources + 0.5);
}

float sourcePower(int index) {
  float turn = fract(uBeat / uSources - float(index) * 0.382);
  return mix(1.0, 0.10 + 1.7 * exp(-3.5 * turn), clamp(uChase, 0.0, 1.0));
}

vec3 beamColor(int source, int beam) {
  float reds = source == 0 ? uHotBeams : float(SIDE_BEAMS) * step(float(source), uHotSides + 0.5);
  float place = source == 0 ? mod(float(beam) * 7.0 + 3.0, float(MIDDLE_BEAMS)) : float(beam);
  float hot = step(place, reds - 0.5);
  return mix(tone(0.0), uHot * 1.6, hot * (1.0 - uHeat));
}

vec3 lasers(vec3 origin, vec3 direction, float limit) {
  vec3 total = vec3(0.0);
  float pixel = pixelAngle();
  for (int index = 0; index < sourceCount(); index++) {
    Source source = sourceAt(index);
    float power = sourcePower(index);
    int beams = index == 0 ? MIDDLE_BEAMS : SIDE_BEAMS;
    float spread = index == 0 ? uSpread : uSpread * 0.8;
    float strength = (index == 0 ? 1.0 : SIDE_STRENGTH) * mix(1.0, 0.6, float(sourceCount() - 1) / 5.0);
    float swing = swingOf(source);
    vec3 sheet = index == 0 ? tone(0.35) : 0.7 * beamColor(index, 0);
    total += fan(source, swing, sheet * uLight * power * strength, origin, direction, limit);
    for (int beam = 0; beam < beams; beam++) {
      float share = float(beam) / float(beams - 1) * 2.0 - 1.0;
      float angle = share * spread + swing;
      float shown = laserPower(float(index * MIDDLE_BEAMS + beam), 0.5 + 0.5 * share);
      vec3 color = beamColor(index, beam) * uLight * power * strength * shown;
      total += beamFrom(source, angle, color, origin, direction, limit, pixel);
    }
  }
  return total;
}

vec3 crossTop(float side) {
  return vec3(side * 6.0 + 0.4, 9.2 + side * 0.5, -6.5);
}

vec3 crossBottom(float side) {
  return vec3(-side * 3.6 + 0.4, 0.0, -6.5);
}

void trace(vec3 origin, vec3 direction, inout Hit hit) {
  person(origin, direction, 0.90, hit);
  crowd(origin, direction, -1.6, 1.30, hit);
  if (uBigCross > 0.0) {
    vec3 color = mix(tone(0.0), vec3(1.0), 0.45) * 5.0 * uLight * uBigCross;
    rod(origin, direction, crossTop(-1.0), crossBottom(-1.0), CROSS_RADIUS, color, hit);
    rod(origin, direction, crossTop(1.0), crossBottom(1.0), CROSS_RADIUS, color, hit);
  }
  water(origin, direction, hit);
}

Light pickLight() {
  float crossShare = uBigCross > 0.0 ? 0.5 : 0.0;
  if (random() < crossShare) {
    float side = random() < 0.5 ? -1.0 : 1.0;
    vec3 top = crossTop(side);
    vec3 down = crossBottom(side) - top;
    float size = length(down);
    Light light = rodLight(top, down / size, size * random(), CROSS_RADIUS);
    light.emission = tone(0.0) * 5.0 * uLight * uBigCross;
    light.area = 2.0 * PI * CROSS_RADIUS * size * 2.0 / crossShare;
    return light;
  }
  vec2 u = random2() * 2.0 - 1.0;
  vec3 position = vec3(u.x * 9.0, 5.0 + u.y * 0.05, -46.0);
  return Light(position, vec3(0.0, 0.0, 1.0), tone(0.0) * 70.0 * uLight, 1.8 / (1.0 - crossShare));
}
