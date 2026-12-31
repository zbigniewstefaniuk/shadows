#ifndef HAS_SKY
vec3 sky(vec3 direction) {
  return vec3(0.0);
}
#endif

#ifndef HAS_LASERS
vec3 lasers(vec3 origin, vec3 direction, float limit) {
  return vec3(0.0);
}
#endif

#ifndef HAS_SPOTLIGHT
vec3 spotlight(vec3 point, out vec3 toLight) {
  toLight = vec3(0.0, 1.0, 0.0);
  return vec3(0.0);
}
#endif

#ifndef FOG_BOUNCES
#define FOG_BOUNCES 3
#endif

const float FOG_FALL = 0.03;
const vec3 BRIGHTEST = vec3(30.0);
const vec2 FILTERED_BLUR = vec2(3.0, 6.0);
const float HALF_SENSOR = 18.0;

float fogAt(vec3 point) {
  vec3 broadSpot = point * vec3(0.030, 0.045, 0.030) + vec3(uTime * 0.010, 0.0, uTime * 0.007);
  float broad = textureLod(uNoise, broadSpot, 0.0).r;
  float fine = textureLod(uNoise, point * 0.11 + vec3(0.0, uTime * 0.018, 0.0), 0.0).g;
  float height = exp(-max(point.y, 0.0) * FOG_FALL) + 0.10;
  return uFog * height * (0.15 + 1.7 * smoothstep(0.30, 0.72, broad * 0.65 + fine * 0.35));
}

float clearness(vec3 start, vec3 direction, float distance) {
  float thickness = 0.0;
  float offset = random();
  for (int i = 0; i < 5; i++) thickness += fogAt(start + direction * distance * (float(i) + offset) / 5.0);
  return exp(-thickness * distance / 5.0);
}

vec3 lightFrom(vec3 point, vec3 normal, vec3 heading, bool inAir) {
  Light light = pickLight();
  vec3 toLight = light.position - point;
  float distance = length(toLight);
  toLight /= distance;
  float leaving = max(dot(light.normal, -toLight), 0.0);
  float arriving = inAir ? scatter(dot(heading, toLight)) : max(dot(normal, toLight), 0.0) / PI;
  if (leaving * arriving <= 0.0) return vec3(0.0);
  Hit blocker;
  blocker.distance = FAR;
  blocker.kind = NOTHING;
  trace(point + toLight * 0.01, toLight, blocker);
  if (blocker.distance < distance - LIGHT_THICKNESS) return vec3(0.0);
  float falloff = light.area / max(distance * distance, 0.6);
  return min(light.emission * arriving * leaving * falloff * clearness(point, toLight, distance), vec3(12.0));
}

float inFocus(float distance) {
  float blurOnLens = 0.5 * uBlur * abs(1.0 / distance - 1.0 / uFocus);
  float blurInPixels = blurOnLens * uLens / HALF_SENSOR * 0.5 * uResolution.x;
  return 1.0 - smoothstep(FILTERED_BLUR.x, FILTERED_BLUR.y, blurInPixels);
}
const float PAINT_EDGE = 1.2;

vec3 firstNormal;
float firstDistance;
vec3 firstGlow;

vec3 pathLight(vec3 origin, vec3 direction) {
  vec3 total = vec3(0.0);
  vec3 keep = vec3(1.0);
  bool seesGlow = true;
  int scattered = 0;
  firstNormal = vec3(0.0);
  firstDistance = 200.0;
  firstGlow = vec3(0.0);
  for (int bounce = 0; bounce < 6; bounce++) {
    blurLevel = bounce == 0 ? 0.0 : 1.5;
    Hit hit;
    hit.distance = FAR;
    hit.kind = NOTHING;
    trace(origin, direction, hit);
    if (bounce == 0 && hit.kind != NOTHING) {
      firstNormal = hit.normal;
      if (uBodySize.x > 0.0 && hit.kind == STONE) firstNormal.xy += sqrt(hit.color.rg) * PAINT_EDGE;
      firstDistance = min(hit.distance, 200.0);
    }
    float limit = min(hit.distance, 140.0);
    float sharp = bounce == 0 && hit.kind == GLOW ? inFocus(hit.distance) : 0.0;
    if (sharp > 0.0) firstGlow = hit.color * sharp * clearness(origin, direction, limit);
    float lowest = max(min(origin.y, origin.y + direction.y * limit), 0.0);
    float densest = uFog * (exp(-lowest * FOG_FALL) + 0.10) * 1.85 + 1e-6;
    float travelled = 0.0;
    bool inAir = false;
    for (int i = 0; i < 32; i++) {
      travelled -= log(1.0 - random()) / densest;
      if (travelled >= limit) break;
      if (random() * densest < fogAt(origin + direction * travelled)) {
        inAir = true;
        break;
      }
    }
    if (seesGlow) total += keep * lasers(origin, direction, inAir ? travelled : limit);
    if (!inAir && hit.kind == NOTHING) {
      total += keep * sky(direction);
      break;
    }
    if (!inAir && hit.kind == GLOW) {
      if (seesGlow) total += keep * hit.color * (1.0 - sharp);
      break;
    }
    vec3 point = origin + direction * (inAir ? travelled : hit.distance);
    vec3 normal = dot(hit.normal, direction) > 0.0 && hit.kind != CROWD ? -hit.normal : hit.normal;
    vec3 surface = hit.color;
    vec3 start = point + normal * 0.004;
    if (inAir) {
      surface = vec3(0.94);
      start = point;
      scattered++;
    } else if (hit.kind == CROWD) {
      surface *= 1.5 + 3.0 * hit.roughness;
      start = point + vec3(0.0, 0.02, -0.06);
    }
    vec3 toSpot;
    vec3 spot = spotlight(start, toSpot);
    spot *= inAir ? scatter(dot(direction, toSpot)) : max(dot(normal, toSpot), 0.0);
    total += keep * surface * (lightFrom(start, normal, direction, inAir) + spot);
    if (scattered >= FOG_BOUNCES || (!inAir && hit.kind == CROWD)) break;
    if (inAir) {
      float u = random();
      float ratio = (1.0 - FORWARD * FORWARD) / (1.0 - FORWARD + 2.0 * FORWARD * u);
      float facing = (1.0 + FORWARD * FORWARD - ratio * ratio) / (2.0 * FORWARD);
      float ring = sqrt(max(0.0, 1.0 - facing * facing));
      float angle = 2.0 * PI * random();
      direction = aroundAxis(direction, vec3(ring * cos(angle), ring * sin(angle), facing));
      keep *= surface;
      origin = point;
      seesGlow = false;
      continue;
    }
    float grazing = pow(1.0 - max(dot(normal, -direction), 0.0), 5.0);
#ifdef WATER_IS_A_WINDOW
    if (hit.kind == WATER) {
      vec3 mirrored = reflect(direction, normalize(normal + hit.roughness * windowBlur() * insideBall()));
      float side = sign(normal.y);
      direction = vec3(mirrored.x, -side * max(abs(mirrored.y), 1e-3), mirrored.z);
      origin = vec3(point.x, -side * 0.004, point.z);
      keep *= windowShare(grazing);
      seesGlow = true;
      continue;
    }
#endif
    if (hit.kind == WATER) {
      keep *= 0.035 + 0.965 * grazing;
      direction = reflect(direction, normalize(normal + hit.roughness * insideBall()));
      direction.y = abs(direction.y);
      seesGlow = true;
    } else if (random() < 0.04 + 0.6 * grazing) {
      direction = reflect(direction, normalize(normal + hit.roughness * insideBall()));
      seesGlow = true;
    } else {
      vec2 u = random2();
      float ring = sqrt(u.x);
      float angle = 2.0 * PI * u.y;
      direction = aroundAxis(normal, vec3(ring * cos(angle), ring * sin(angle), sqrt(1.0 - u.x)));
      keep *= surface;
      seesGlow = false;
    }
    if (dot(direction, normal) <= 0.0) break;
    origin = start;
    if (bounce > 1) {
      float chance = clamp(max(keep.x, max(keep.y, keep.z)) * 1.5, 0.05, 1.0);
      if (random() > chance) break;
      keep /= chance;
    }
  }
  return total;
}

layout(location = 0) out vec4 outColor;
layout(location = 1) out vec4 outGuide;
layout(location = 2) out vec4 outGlow;

vec3 usable(vec3 color) {
  if (any(isnan(color)) || any(isinf(color))) return vec3(0.0);
  return min(color, BRIGHTEST);
}

void main() {
  randomState = uvec4(uvec2(gl_FragCoord.xy), uint(uSample), uint(uSeed) + 17u);
  scramble();
  vec3 eye = vec3(uEyeX, uEyeY, uEyeZ);
  vec3 forward = normalize(vec3(uLookX, uLookY, uLookZ) - eye);
  vec3 level = normalize(cross(forward, vec3(0.0, 1.0, 0.0)));
  vec3 upright = cross(level, forward);
  vec3 right = level * cos(uRoll) + upright * sin(uRoll);
  vec3 up = upright * cos(uRoll) - level * sin(uRoll);
  vec2 jitter = random2() + random2() - 1.0;
  vec2 screen = (gl_FragCoord.xy + jitter * 0.75 - 0.5 * uResolution) / (0.5 * uResolution.x) * HALF_SENSOR / uLens;
  vec3 direction = normalize(forward + right * screen.x + up * screen.y);
  float angle = 2.0 * PI * random();
  float radius = sqrt(random()) * uBlur * 0.5;
  vec3 onLens = right * radius * cos(angle) * 0.62 + up * radius * sin(angle);
  vec3 focusPoint = eye + direction * (uFocus / dot(direction, forward));
  vec3 origin = eye + onLens;
  vec3 color = usable(pathLight(origin, normalize(focusPoint - origin)));
  float brightness = dot(color, vec3(0.30, 0.59, 0.11));
  outColor = vec4(color, 1.0);
  outGuide = vec4(firstNormal.xy, firstDistance, brightness * brightness);
  outGlow = vec4(usable(firstGlow), 1.0);
}
