const float LIGHT_THICKNESS = 0.3;

void trace(vec3 origin, vec3 direction, inout Hit hit) {
  person(origin, direction, 0.0, hit);
  briefcaseOnFloor(origin, direction, hit);
  tubes(origin, direction, hit);
  water(origin, direction, hit);
}

Light pickLight() {
  return tubeLight();
}
