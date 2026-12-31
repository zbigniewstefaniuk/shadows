#version 300 es
precision highp float;
precision highp sampler2D;

uniform sampler2D uColor;
uniform sampler2D uSmaller;
uniform float uSpread;

layout(location = 0) out vec4 outColor;

void main() {
  vec2 uv = gl_FragCoord.xy / vec2(textureSize(uColor, 0));
  vec2 texel = 1.0 / vec2(textureSize(uSmaller, 0));
  vec3 soft = texture(uSmaller, uv).rgb * 4.0;
  soft += texture(uSmaller, uv + texel * vec2(1.0, 0.0)).rgb;
  soft += texture(uSmaller, uv - texel * vec2(1.0, 0.0)).rgb;
  soft += texture(uSmaller, uv + texel * vec2(0.0, 1.0)).rgb;
  soft += texture(uSmaller, uv - texel * vec2(0.0, 1.0)).rgb;
  outColor = vec4(mix(texture(uColor, uv).rgb, soft / 8.0, uSpread), 1.0);
}
