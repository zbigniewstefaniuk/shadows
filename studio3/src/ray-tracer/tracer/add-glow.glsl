#version 300 es
precision highp float;
precision highp sampler2D;

uniform sampler2D uColor;
uniform sampler2D uGlow;

layout(location = 0) out vec4 outColor;

void main() {
  ivec2 pixel = ivec2(gl_FragCoord.xy);
  vec4 glow = texelFetch(uGlow, pixel, 0);
  outColor = vec4(texelFetch(uColor, pixel, 0).rgb + glow.rgb / glow.a, 1.0);
}
