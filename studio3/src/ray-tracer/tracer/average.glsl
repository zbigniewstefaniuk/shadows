#version 300 es
precision highp float;
precision highp sampler2D;

uniform sampler2D uColor;
uniform sampler2D uGuide;

layout(location = 0) out vec4 outColor;
layout(location = 1) out vec4 outGuide;

void main() {
  ivec2 pixel = ivec2(gl_FragCoord.xy);
  vec4 sum = texelFetch(uColor, pixel, 0);
  vec4 guide = texelFetch(uGuide, pixel, 0) / sum.a;
  vec3 color = sum.rgb / sum.a;
  float brightness = dot(color, vec3(0.30, 0.59, 0.11));
  float variance = max(guide.a - brightness * brightness, 0.0) / max(sum.a - 1.0, 1.0);
  outColor = vec4(color, min(variance, 100.0));
  outGuide = vec4(guide.xyz, 1.0);
}
