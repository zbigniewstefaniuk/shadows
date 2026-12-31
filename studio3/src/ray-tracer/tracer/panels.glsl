uniform float uHasLeft;
uniform float uHasRight;
uniform float uPictureSize;

#ifndef PANEL_POWER
#define PANEL_POWER 1.0
#endif

Screen panelAt(bool left) {
  vec3 person = vec3(uPersonX, 0.0, uPersonZ);
  float larger = uPictureSize - 1.0;
  if (left) return Screen(person + vec3(-2.75 - 0.95 * larger, 0.15 + 1.70 * uPictureSize, -1.4 - 0.9 * larger), 0.40, vec2(1.10, 1.70) * uPictureSize);
  return Screen(person + vec3(2.95 + 0.80 * larger, 0.15 + 1.45 * uPictureSize, -2.6 - 0.6 * larger), -0.32, vec2(0.95, 1.45) * uPictureSize);
}

vec3 panelGlow(bool left, vec2 uv, float level) {
  vec2 size = panelAt(left).size;
  return sidePicture(left, uv, size.x / size.y, level) * uLight * PANEL_POWER;
}

void panel(bool left, vec3 origin, vec3 direction, inout Hit hit) {
  vec2 uv;
  if (!meetsScreen(origin, direction, panelAt(left), uv, hit)) return;
  hit.kind = GLOW;
  hit.color = panelGlow(left, uv, blurLevel);
}

Light panelLight(bool left, float share) {
  Screen screen = panelAt(left);
  vec2 uv = random2();
  vec3 normal = screenNormal(screen);
  float area = 4.0 * screen.size.x * screen.size.y / share;
  return Light(screenPoint(screen, uv) + normal * 0.03, normal, panelGlow(left, uv, 5.0) * 1.6, area);
}

void panels(vec3 origin, vec3 direction, inout Hit hit) {
  if (uHasLeft > 0.5) panel(true, origin, direction, hit);
  if (uHasRight > 0.5) panel(false, origin, direction, hit);
}

bool pickPanel(float wanted, out Light light, out float share) {
  float count = uHasLeft + uHasRight;
  share = count > 0.5 ? wanted : 0.0;
  if (random() >= share) return false;
  bool left = uHasRight < 0.5 || (uHasLeft > 0.5 && random() < 0.5);
  light = panelLight(left, share / count);
  return true;
}
