struct Screen {
  vec3 center;
  float turn;
  vec2 size;
};

vec3 screenNormal(Screen screen) {
  return vec3(sin(screen.turn), 0.0, cos(screen.turn));
}

vec3 screenPoint(Screen screen, vec2 uv) {
  vec3 side = vec3(cos(screen.turn), 0.0, -sin(screen.turn));
  vec2 spot = (uv * 2.0 - 1.0) * screen.size;
  return screen.center + side * spot.x - vec3(0.0, spot.y, 0.0);
}

bool meetsScreen(vec3 origin, vec3 direction, Screen screen, out vec2 uv, inout Hit hit) {
  vec3 normal = screenNormal(screen);
  float distance = dot(screen.center - origin, normal) / dot(direction, normal);
  if (distance <= 0.002 || distance >= hit.distance) return false;
  vec3 offset = origin + direction * distance - screen.center;
  vec2 spot = vec2(dot(offset, vec3(cos(screen.turn), 0.0, -sin(screen.turn))), offset.y);
  vec2 beyond = abs(spot) - screen.size;
  float edge = max(beyond.x, beyond.y);
  if (edge > 0.05) return false;
  uv = vec2(spot.x / screen.size.x, -spot.y / screen.size.y) * 0.5 + 0.5;
  hit = Hit(distance, normal, STONE, vec3(0.012), 0.3);
  return edge <= 0.0 && dot(direction, normal) < 0.0;
}

vec3 screenLight(vec3 color, float value, float heat) {
  float strength = min(1.35 * value / (value + 0.35), 1.0);
  float depth = 0.85 * (1.0 - smoothstep(0.0, 0.65, strength));
  vec3 tinted = mix(mix(uCold, uColdDeep, depth), mix(uHot, uHotDeep, depth), heat);
  float calm = strength / (1.0 + 0.9 * strength * strength);
  return mix(tinted, hueOf(color) * 0.8, uOwnColor) * calm + vec3(0.06) * smoothstep(0.75, 1.0, strength);
}

vec3 sidePicture(bool left, vec2 uv, float shape, float level) {
  vec3 color = left ? textureLod(uLeft, cover(uv, shape, uLeftAspect), level).rgb
                    : textureLod(uRight, cover(uv, shape, uRightAspect), level).rgb;
  return screenLight(color, lumaOf(color), 0.0) * 1.05;
}
