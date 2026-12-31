#version 300 es
precision highp float;
precision highp sampler2D;

uniform sampler2D uColor;

layout(location = 0) out vec4 outColor;

void main() {
  vec2 texel = 1.0 / vec2(textureSize(uColor, 0));
  vec2 uv = gl_FragCoord.xy * 2.0 * texel;
  vec3 sum = texture(uColor, uv).rgb * 4.0;
  sum += texture(uColor, uv + texel * vec2(1.0, 1.0)).rgb;
  sum += texture(uColor, uv + texel * vec2(-1.0, 1.0)).rgb;
  sum += texture(uColor, uv + texel * vec2(1.0, -1.0)).rgb;
  sum += texture(uColor, uv + texel * vec2(-1.0, -1.0)).rgb;
  outColor = vec4(min(sum / 8.0, vec3(12.0)), 1.0);
}
