#version 300 es
precision highp float;
precision highp sampler2D;

uniform sampler2D uClip;
uniform sampler2D uLeft;
uniform sampler2D uRight;
uniform float uEcho;
uniform vec2 uResolution;
uniform float uClipAspect;
uniform float uZoom;
uniform float uPanX;
uniform float uPanY;
uniform float uTilt;
uniform float uOrbit;
uniform float uArc;
uniform float uLayers;
uniform float uHeat;
uniform float uLight;
uniform float uShadows;
uniform float uDetail;
uniform float uOwnColor;
uniform vec3 uCold;
uniform vec3 uColdDeep;
uniform vec3 uHot;
uniform vec3 uHotDeep;

layout(location = 0) out vec4 outColor;
layout(location = 1) out vec4 outGuide;
layout(location = 2) out vec4 outGlow;

const float PARALLAX = 0.18;
const float PIVOT = 0.85;
const float BEHIND_GAP = 0.12;
const float EDGE_GROWTH = 0.0035;
const int DEPTH_STEPS = 32;
const float LIFTED = 0.9;
const float SOFT_TOE = 0.8;

vec3 smoothSample(vec2 uv, vec2 corner, vec2 size) {
  vec2 whole = vec2(textureSize(uClip, 0));
  vec2 margin = 1.0 / whole;
  vec2 low = corner + margin;
  vec2 high = corner + size - margin;
  vec2 spot = clamp(corner + uv * size, low, high) * whole - 0.5;
  vec2 inside = fract(spot);
  vec2 first = inside * (inside * (-inside + 3.0) - 3.0) + 1.0;
  vec2 last = inside * inside * inside;
  vec2 second = 3.0 * inside * inside * inside - 6.0 * inside * inside + 4.0;
  vec2 third = 6.0 - first - last - second;
  vec2 leftWeight = first + second;
  vec2 rightWeight = third + last;
  vec2 left = clamp((spot - inside - 0.5 + second / leftWeight) / whole, low, high);
  vec2 right = clamp((spot - inside + 1.5 + last / rightWeight) / whole, low, high);
  vec3 bottom = mix(textureLod(uClip, right, 0.0).rgb, textureLod(uClip, vec2(left.x, right.y), 0.0).rgb, leftWeight.x / 6.0);
  vec3 top = mix(textureLod(uClip, vec2(right.x, left.y), 0.0).rgb, textureLod(uClip, left, 0.0).rgb, leftWeight.x / 6.0);
  return mix(bottom, top, leftWeight.y / 6.0);
}

float depthOf(sampler2D picture, vec2 uv, vec2 corner, vec2 size) {
  vec2 margin = 1.5 / vec2(textureSize(picture, 0));
  float light = textureLod(picture, clamp(corner + uv * size, corner + margin, corner + size - margin), 0.0).r;
  return light <= 0.0031308 ? light * 12.92 : 1.055 * pow(light, 1.0 / 2.4) - 0.055;
}

float depthSample(vec2 uv, vec2 corner, vec2 size) {
  return depthOf(uClip, uv, corner, size);
}

vec3 pictureAt(vec2 uv) {
  return smoothSample(uv, vec2(0.0), vec2(1.0, 1.0 / uLayers));
}

float depthAt(vec2 uv) {
  vec2 corner = vec2(0.0, 1.0 / uLayers);
  vec2 size = vec2(1.0, 1.0 / uLayers);
  vec2 across = vec2(EDGE_GROWTH, 0.0);
  vec2 down = vec2(0.0, EDGE_GROWTH * uClipAspect);
  float sides = max(depthSample(uv - across, corner, size), depthSample(uv + across, corner, size));
  float ends = max(depthSample(uv - down, corner, size), depthSample(uv + down, corner, size));
  return max(depthSample(uv, corner, size), max(sides, ends));
}

vec3 backgroundAt(vec2 uv, vec2 shift) {
  vec2 size = vec2(0.5, 0.5 / uLayers);
  vec2 corner = vec2(0.0, 2.0 / uLayers);
  vec2 spot = uv;
  for (int i = 0; i < 3; i++) spot = uv + shift * (depthSample(spot, corner + vec2(0.5, 0.0), size) - PIVOT);
  return smoothSample(spot, corner, size);
}

vec3 seenFromOrbit(vec2 uv) {
  vec2 shift = vec2(sin(uOrbit), uArc * uClipAspect) * PARALLAX;
  if (uLayers < 2.0 || dot(shift, shift) < 1e-10) return pictureAt(uv);
  float above = 1.0;
  vec2 open = uv + shift * (1.0 - PIVOT);
  for (int i = 1; i <= DEPTH_STEPS; i++) {
    float height = 1.0 - float(i) / float(DEPTH_STEPS);
    vec2 spot = uv + shift * (height - PIVOT);
    float depth = depthAt(spot);
    if (depth >= height) {
      if (depth - height > BEHIND_GAP) return uLayers > 2.0 ? backgroundAt(uv, shift) : pictureAt(open);
      float share = clamp((above - depth) / max(above - height, 1e-4), 0.0, 1.0);
      return pictureAt(uv + shift * (mix(above, height, share) - PIVOT));
    }
    above = height;
    open = spot;
  }
  return pictureAt(uv - shift * PIVOT);
}

float someoneAt(sampler2D picture, vec2 uv) {
  float here = depthOf(picture, uv, vec2(0.0, 1.0 / uLayers), vec2(1.0, 1.0 / uLayers));
  float behind = depthOf(picture, uv, vec2(0.5, 2.0 / uLayers), vec2(0.5, 0.5 / uLayers));
  return here - behind;
}

vec3 trailOf(sampler2D picture, vec2 uv, vec3 light) {
  vec3 color = textureLod(picture, vec2(uv.x, uv.y / uLayers), 0.0).rgb;
  float someone = smoothstep(0.05, 0.16, someoneAt(picture, uv));
  return light * someone * (0.05 + 1.25 * smoothstep(0.03, 0.75, dot(color, vec3(0.34, 0.54, 0.12))));
}

vec3 withEcho(vec3 color, vec2 uv) {
  float open = 1.0 - smoothstep(0.08, 0.22, someoneAt(uClip, uv));
  vec3 trails = trailOf(uLeft, uv, uHot) + 0.8 * trailOf(uRight, uv, uCold);
  return color + trails * open * uEcho;
}

void main() {
  vec2 screen = gl_FragCoord.xy / uResolution - 0.5;
  float shape = uResolution.x / uResolution.y;
  screen.x *= shape;
  screen = mat2(cos(uTilt), -sin(uTilt), sin(uTilt), cos(uTilt)) * screen;
  screen /= shape * uZoom;
  vec2 uv = vec2(screen.x + uPanX, uPanY - screen.y * uClipAspect);
  vec3 source = seenFromOrbit(uv);
  float luma = dot(source, vec3(0.34, 0.54, 0.12));
  float value = max(luma - uShadows, 0.0) * uLight;
  value = mix(value * smoothstep(0.0, 0.22, value), LIFTED * pow(value, SOFT_TOE), uDetail);
  float strength = value / (value + 0.62) * 1.45;
  vec3 cold = mix(uColdDeep, uCold, smoothstep(0.0, 0.55, strength));
  vec3 hot = mix(uHotDeep, uHot, smoothstep(0.0, 0.55, strength));
  vec3 tinted = mix(cold, hot, uHeat) * strength * 1.35 + vec3(0.55) * smoothstep(0.60, 1.5, strength);
  vec3 hue = mix(vec3(1.0), source / max(luma, 0.004), 0.85);
  hue *= min(1.0, 2.2 / max(hue.r, max(hue.g, hue.b)));
  vec3 own = hue * strength / (1.0 + 0.45 * strength) + vec3(0.12) * smoothstep(0.80, 1.8, strength);
  vec3 color = mix(tinted, own, uOwnColor);
  if (uEcho > 0.0 && uLayers > 2.0) color = withEcho(color, uv);
  outColor = vec4(color, 1.0);
  float brightness = dot(color, vec3(0.30, 0.59, 0.11));
  outGuide = vec4(0.0, 0.0, 1.0, brightness * brightness);
  outGlow = vec4(0.0, 0.0, 0.0, 1.0);
}
