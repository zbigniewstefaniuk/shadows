#define HAS_LASERS

uniform float uSpread;
uniform float uSweep;
uniform float uCross;
uniform float uFlicker;
uniform float uSwing;

const float LONGEST_BEAM = 78.0;

struct Source {
  vec3 place;
  vec3 axis;
  vec3 across;
  float mirror;
};

Source aimed(vec3 place, vec3 target, float lean) {
  vec3 axis = normalize(target - place);
  vec3 level = normalize(cross(axis, vec3(0.0, 1.0, 0.0)));
  vec3 across = level * cos(uCross * lean) + cross(level, axis) * sin(uCross * lean);
  return Source(place, axis, across, sign(lean));
}

float veil(vec3 point) {
  vec3 bend = textureLod(uNoise, point * 0.055 + vec3(uTime * 0.010, 0.0, -uTime * 0.016), 0.0).rgb;
  vec3 bent = point + (bend - 0.5) * 5.0;
  float middle = textureLod(uNoise, bent * 0.13 + vec3(0.0, uTime * 0.018, uTime * 0.02), 0.0).g;
  float fine = textureLod(uNoise, bent * 0.42 - vec3(uTime * 0.03, 0.0, 0.0), 0.0).b;
  float amount = smoothstep(0.38, 0.68, bend.r * 0.34 + middle * 0.38 + fine * 0.28);
  return 0.03 + 1.7 * amount * amount * amount;
}

float laserPower(float seed, float place) {
  if (uFlicker <= 0.0) return 1.0;
  float slot = uBeat * 2.0;
  float moment = floor(slot);
  float age = fract(uBeat);
  float pattern = floor(hash(moment * 1.7 + 0.3) * 4.0);
  float lit = step(hash(seed * 3.1 + moment * 0.7), 0.50);
  if (pattern == 1.0) lit = step(mod(seed + moment, 3.0), 0.5);
  if (pattern == 2.0) lit = step(abs(abs(place * 2.0 - 1.0) - (slot - moment)), 0.38);
  if (pattern == 3.0) lit = step(mod(floor(seed * 0.5) + moment, 2.0), 0.5);
  float shimmer = 0.45 + 0.75 * step(0.30, hash(seed * 7.7 + floor(uTime * 12.0) * 0.37));
  float power = 0.06 + lit * shimmer * (1.0 + 1.0 * exp(-2.2 * age));
  return mix(1.0, power, uFlicker);
}

vec3 fan(Source source, float swing, vec3 color, vec3 origin, vec3 direction, float limit) {
  vec3 normal = cross(source.across, source.axis);
  float facing = dot(direction, normal);
  float distance = dot(source.place - origin, normal) / facing;
  if (distance <= 0.0 || distance >= limit) return vec3(0.0);
  vec3 fromSource = origin + direction * distance - source.place;
  float away = length(fromSource);
  float angle = atan(dot(fromSource, source.across), dot(fromSource, source.axis));
  float widest = uSpread * 1.45;
  if (away > 70.0 || abs(angle) > widest) return vec3(0.0);
  float comb = 0.10 + 3.2 * pow(0.5 + 0.5 * cos((angle - swing * 0.5) * 58.0), 20.0);
  float edge = smoothstep(widest, widest - 0.02, abs(angle)) * smoothstep(70.0, 42.0, away);
  float strength = comb * veil(origin + direction * distance) * scatter(-dot(direction, fromSource / away));
  return color * strength * edge * 1.7 / max(abs(facing), 0.10) / (1.0 + 0.05 * away);
}

float swingOf(Source source) {
  float phase = source.place.x * 0.37 + source.place.y * 0.21;
  return uSweep * source.mirror + uSwing * (sin(PI * 0.5 * uBeat + phase) + 0.35 * sin(PI * 1.25 * uBeat + phase * 2.3));
}

struct Beam {
  vec3 place;
  vec3 heading;
  float size;
};

vec3 beamLight(Beam laser, vec3 color, vec3 origin, vec3 direction, float limit, float pixel) {
  vec3 beam = laser.heading;
  vec3 offset = origin - laser.place;
  float along = dot(direction, beam);
  float square = max(1.0 - along * along, 2e-4);
  float beamOffset = dot(beam, offset);
  float viewOffset = dot(direction, offset);
  float distance = (along * beamOffset - viewOffset) / square;
  float reach = (beamOffset - along * viewOffset) / square;
  if (distance < 0.0 || distance > limit || reach < 0.0 || reach > laser.size) return vec3(0.0);
  float width = max(0.017 * (1.0 + 0.03 * reach), pixel * distance * 0.8);
  float away = length(offset + direction * distance - beam * reach) / width;
  if (away > 6.0) return vec3(0.0);
  float shape = exp(-away * away) + 0.022 * exp(-0.7 * away);
  float strength = shape * 0.017 / width * min(1.0 / sqrt(square), 6.0) * scatter(-along);
  float haze = 0.22 + 1.5 * smoke(origin + direction * distance);
  return color * strength * haze * exp(-reach * 0.012) * 62.0;
}

vec3 beamFrom(Source source, float angle, vec3 color, vec3 origin, vec3 direction, float limit, float pixel) {
  vec3 heading = normalize(source.axis * cos(angle) + source.across * sin(angle));
  return beamLight(Beam(source.place, heading, LONGEST_BEAM), color, origin, direction, limit, pixel);
}

float pixelAngle() {
  return 36.0 / (uLens * uResolution.x);
}
