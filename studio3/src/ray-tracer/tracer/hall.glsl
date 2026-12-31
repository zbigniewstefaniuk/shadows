const int COLUMNS_IN_ROW = 9;
const float COLUMN_GAP = 4.2;
const float FIRST_COLUMN = 2.0;
const float ROW_FROM_MIDDLE = 3.9;
const vec3 COLUMN_LOW = vec3(-0.55, 0.0, -0.55);
const vec3 COLUMN_HIGH = vec3(0.55, 6.0, 0.55);

bool meetsRow(vec3 origin, vec3 direction, float side, float nearest) {
  vec3 first = vec3(side * ROW_FROM_MIDDLE, 0.0, FIRST_COLUMN);
  vec3 last = first - vec3(0.0, 0.0, float(COLUMNS_IN_ROW - 1) * COLUMN_GAP);
  vec2 span = insideBox(origin, direction, last + COLUMN_LOW, first + COLUMN_HIGH);
  return span.x < span.y && span.y > 0.0 && span.x < nearest;
}

void hall(vec3 origin, vec3 direction, inout Hit hit) {
  float nearest = hit.distance;
  bool meetsLeft = meetsRow(origin, direction, -1.0, nearest);
  bool meetsRight = meetsRow(origin, direction, 1.0, nearest);
  for (int i = 0; i < 2 * COLUMNS_IN_ROW; i++) {
    float side = mod(float(i), 2.0) * 2.0 - 1.0;
    if (side < 0.0 ? !meetsLeft : !meetsRight) continue;
    vec3 foot = vec3(side * ROW_FROM_MIDDLE, 0.0, FIRST_COLUMN - floor(float(i) * 0.5) * COLUMN_GAP);
    block(origin, direction, foot + COLUMN_LOW, foot + COLUMN_HIGH, STONE, vec3(0.2), 0.5, hit);
  }
  wall(origin, direction, vec3(0.0, 5.6, 0.0), vec3(0.0, -1.0, 0.0), vec3(0.2), hit);
  wall(origin, direction, vec3(-8.0, 0.0, 0.0), vec3(1.0, 0.0, 0.0), vec3(0.2), hit);
  wall(origin, direction, vec3(8.0, 0.0, 0.0), vec3(-1.0, 0.0, 0.0), vec3(0.2), hit);
  if (hit.distance < nearest) hit.color = concrete(origin + direction * hit.distance, hit.normal);
}

