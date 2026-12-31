#version 300 es
precision highp float;
precision highp int;
precision highp sampler2D;

uniform sampler2D uColor;
uniform sampler2D uBloom;
uniform sampler2D uGuide;
uniform int uFlash;
uniform vec2 uResolution;
uniform int uSeed;
uniform float uExposure;
uniform float uContrast;
uniform float uGlow;
uniform float uGrain;
uniform float uVignette;
uniform float uFlood;
uniform vec3 uColdDeep;

layout(location = 0) out vec4 outColor;

uvec3 scramble(uvec3 v) {
  v = v * 1664525u + 1013904223u;
  v.x += v.y * v.z;
  v.y += v.z * v.x;
  v.z += v.x * v.y;
  v ^= v >> 16u;
  v.x += v.y * v.z;
  v.y += v.z * v.x;
  v.z += v.x * v.y;
  return v;
}

float speck(ivec2 cell, int layer) {
  vec3 u = vec3(scramble(uvec3(cell + 4096, uSeed * 3 + layer))) / 4294967296.0;
  return u.x + u.y + u.z - 1.5;
}

float filmGrain(vec2 spot, float size, int layer) {
  vec2 scaled = spot / size;
  ivec2 cell = ivec2(floor(scaled));
  vec2 inside = smoothstep(0.0, 1.0, fract(scaled));
  float low = mix(speck(cell, layer), speck(cell + ivec2(1, 0), layer), inside.x);
  float high = mix(speck(cell + ivec2(0, 1), layer), speck(cell + ivec2(1, 1), layer), inside.x);
  return mix(low, high, inside.y);
}

vec3 filmCurve(vec3 x) {
  return clamp(x * (2.51 * x + 0.03) / (x * (2.43 * x + 0.59) + 0.14), 0.0, 1.0);
}

float closenessAt(vec2 spot) {
  return 1.0 / (1.0 + 0.14 * texelFetch(uGuide, ivec2(spot), 0).z);
}

vec3 depthMap(vec2 spot) {
  return vec3(smoothstep(0.04, 0.72, closenessAt(spot)) * 0.92);
}

vec3 wireframe(vec2 spot) {
  vec2 mesh = spot / uResolution.x * 84.0 + texelFetch(uGuide, ivec2(spot), 0).xy * 1.3;
  mesh.y += closenessAt(spot) * 16.0;
  vec2 fromLine = 0.5 - abs(fract(mesh) - 0.5);
  float line = smoothstep(0.10, 0.03, min(min(fromLine.x, fromLine.y), abs(fract(mesh.x) - fract(mesh.y)) * 0.7));
  return vec3(0.70, 0.83, 1.0) * line * (0.12 + closenessAt(spot));
}

vec3 negativePoints(vec2 spot) {
  float cell = max(4.0, uResolution.x / 190.0);
  vec2 middle = (floor(spot / cell) + 0.5) * cell;
  vec3 color = texelFetch(uColor, ivec2(middle), 0).rgb;
  float dark = 1.0 - filmCurve(vec3(dot(color, vec3(0.34, 0.54, 0.12)) * 1.6)).r;
  float size = 0.48 * dark * smoothstep(0.05, 0.40, closenessAt(middle));
  float inside = smoothstep(size, size * 0.6, length(spot - middle) / cell);
  return vec3(0.80, 0.88, 1.0) * inside * step(0.05, size) * dark;
}

const vec3 BRIGHTNESS = vec3(0.30, 0.59, 0.11);
const vec3 FLOOD_COLOR = vec3(0.86, 0.93, 1.0);
const float FLOOD_BRIGHTER = 1.4;
const float FLOOD_SPILL = 3.0;
const float FLOOD_VEIL = 0.10;

vec3 flooded(vec3 color, vec3 spill) {
  vec3 bright = mix(color, FLOOD_COLOR * dot(color, BRIGHTNESS), 0.85 * uFlood) * (1.0 + FLOOD_BRIGHTER * uFlood);
  return bright + FLOOD_COLOR * uFlood * (FLOOD_SPILL * dot(spill, BRIGHTNESS) + FLOOD_VEIL * uFlood);
}

void main() {
  vec2 uv = gl_FragCoord.xy / uResolution;
  vec3 color = texelFetch(uColor, ivec2(gl_FragCoord.xy), 0).rgb;
  vec3 spill = texture(uBloom, uv).rgb;
  color = (color * (1.0 - 0.25 * uGlow) + spill * uGlow) * uExposure;
  color = flooded(color, spill);
  color = mix(color, vec3(dot(color, BRIGHTNESS)), 0.018);
  color = max(color - 0.006, 0.0) + uColdDeep * 0.010;
  vec2 fromCenter = (uv - 0.5) * vec2(1.0, uResolution.y / uResolution.x);
  color *= 1.0 - uVignette * smoothstep(0.02, 0.36, dot(fromCenter, fromCenter)) * 1.6;
  vec3 encoded = pow(filmCurve(max(color, 0.0)), vec3(1.0 / 2.2));
  encoded = mix(encoded, encoded * encoded * (3.0 - 2.0 * encoded), uContrast);
  if (uFlash == 1) encoded = depthMap(gl_FragCoord.xy);
  if (uFlash == 2) encoded = wireframe(gl_FragCoord.xy);
  if (uFlash == 3) encoded = negativePoints(gl_FragCoord.xy);
  float scale = uResolution.x / 1280.0;
  float grain = filmGrain(gl_FragCoord.xy, 1.15 * scale, 0) + 0.7 * filmGrain(gl_FragCoord.xy, 2.1 * scale, 1);
  float level = max(encoded.r, max(encoded.g, encoded.b));
  float visible = 0.22 + 1.9 * level * (1.0 - 0.80 * level);
  encoded += grain * uGrain * visible * mix(vec3(1.0), encoded / max(level, 0.02), 0.65);
  outColor = vec4(encoded, 1.0);
}
