#version 300 es
precision highp float;
precision highp sampler2D;

uniform sampler2D uColor;
uniform sampler2D uGuide;
uniform int uSpacing;

layout(location = 0) out vec4 outColor;

const float CURVE = 12.0;
const float STRENGTH = 3.2;
const float WEIGHTS[3] = float[3](0.375, 0.25, 0.0625);

float brightness(vec3 color) {
  return dot(color, vec3(0.30, 0.59, 0.11));
}

void main() {
  ivec2 pixel = ivec2(gl_FragCoord.xy);
  ivec2 last = textureSize(uColor, 0) - 1;
  vec4 center = texelFetch(uColor, pixel, 0);
  vec3 guide = texelFetch(uGuide, pixel, 0).xyz;
  float level = brightness(center.rgb);
  float variance = 0.0;
  for (int y = -1; y <= 1; y++)
    for (int x = -1; x <= 1; x++) {
      float weight = (x == 0 ? 0.5 : 0.25) * (y == 0 ? 0.5 : 0.25);
      variance += weight * texelFetch(uColor, clamp(pixel + ivec2(x, y), ivec2(0), last), 0).a;
    }
  float steepness = CURVE / sqrt(1.0 + CURVE * CURVE * level * level);
  float tolerance = STRENGTH * sqrt(variance) * steepness + 0.006;
  float curved = asinh(CURVE * level);
  vec3 colorSum = vec3(0.0);
  float weightSum = 0.0;
  float varianceSum = 0.0;
  for (int y = -2; y <= 2; y++)
    for (int x = -2; x <= 2; x++) {
      ivec2 spot = clamp(pixel + ivec2(x, y) * uSpacing, ivec2(0), last);
      vec4 other = texelFetch(uColor, spot, 0);
      vec3 otherGuide = texelFetch(uGuide, spot, 0).xyz;
      float weight = WEIGHTS[abs(x)] * WEIGHTS[abs(y)];
      weight *= exp(-abs(asinh(CURVE * brightness(other.rgb)) - curved) / tolerance);
      vec2 normalGap = otherGuide.xy - guide.xy;
      weight *= exp(-dot(normalGap, normalGap) * 24.0);
      weight *= exp(-abs(otherGuide.z - guide.z) / (0.04 * guide.z + 0.05));
      colorSum += other.rgb * weight;
      varianceSum += other.a * weight * weight;
      weightSum += weight;
    }
  if (weightSum < 1e-6) {
    outColor = center;
    return;
  }
  outColor = vec4(colorSum / weightSum, varianceSum / (weightSum * weightSum));
}
