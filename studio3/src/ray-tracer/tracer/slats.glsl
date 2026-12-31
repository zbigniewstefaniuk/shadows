uniform float uSlats;

const float SLAT_WIDTH = 0.30;
const float SLAT_GAP = 0.34;
const float PANE_WIDTH = 4.3;
const float POST_HALF = 0.10;
const float CORD_HALF = 0.014;
const vec2 WINDOW_HALF = vec2(6.45, 3.3);
const float WINDOW_MIDDLE = 3.75;

bool betweenPosts(float across) {
  return abs(fract(across / PANE_WIDTH) - 0.5) * PANE_WIDTH < 0.5 * PANE_WIDTH - POST_HALF;
}

bool onCord(float across) {
  return abs(fract(across / PANE_WIDTH * 3.0) - 0.5) * PANE_WIDTH / 3.0 < CORD_HALF;
}

float slatRise() {
  return (1.0 - uSlats) * 1.25 * SLAT_GAP;
}

bool meetsSlat(vec3 entry, vec3 direction, out float share) {
  float start = entry.y / SLAT_GAP;
  float end = start + (direction.y * SLAT_WIDTH / -direction.z - slatRise()) / SLAT_GAP;
  share = 0.0;
  if (floor(start) == floor(end)) return false;
  share = ((end > start ? ceil(start) : floor(start)) - start) / (end - start);
  return true;
}

bool meetsBlind(vec3 entry, vec3 direction, float distance, inout Hit hit) {
  float share;
  if (meetsSlat(entry, direction, share)) {
    vec3 normal = normalize(vec3(0.0, SLAT_WIDTH, slatRise()));
    if (dot(normal, direction) > 0.0) normal = -normal;
    hit = Hit(distance + share * SLAT_WIDTH / -direction.z, normal, STONE, vec3(0.16), 0.35);
    return true;
  }
  if (!onCord(entry.x)) return false;
  hit = Hit(distance, vec3(0.0, 0.0, 1.0), STONE, vec3(0.02), 0.5);
  return true;
}
