void hall(vec3 origin, vec3 direction, inout Hit hit) {
  float nearest = hit.distance;
  for (int i = 0; i < 18; i++) {
    float side = mod(float(i), 2.0) * 2.0 - 1.0;
    vec3 foot = vec3(side * 3.9, 0.0, 2.0 - floor(float(i) * 0.5) * 4.2);
    block(origin, direction, foot - vec3(0.55, 0.0, 0.55), foot + vec3(0.55, 6.0, 0.55), STONE, vec3(0.2), 0.5, hit);
  }
  wall(origin, direction, vec3(0.0, 5.6, 0.0), vec3(0.0, -1.0, 0.0), vec3(0.2), hit);
  wall(origin, direction, vec3(-8.0, 0.0, 0.0), vec3(1.0, 0.0, 0.0), vec3(0.2), hit);
  wall(origin, direction, vec3(8.0, 0.0, 0.0), vec3(-1.0, 0.0, 0.0), vec3(0.2), hit);
  if (hit.distance < nearest) hit.color = concrete(origin + direction * hit.distance, hit.normal);
}

