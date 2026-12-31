uniform float uLightZ;
uniform float uScreens;
uniform float uStand;

const float TUBE_REST = 0.42;
const float TUBE_FLARE = 1.5;
const float STAND_DELAY = 0.16;
const float LAST_PILLAR = 5.0;

float passedPower(float depth) {
  float behind = depth - uLightZ;
  return smoothstep(-0.4, 1.4, behind) * (TUBE_REST + TUBE_FLARE * exp(-0.16 * max(behind, 0.0)));
}

int litPairs(float firstRow, float gap) {
  return max(1, int(ceil((firstRow + 0.4 - uLightZ) / gap)));
}

float standing(float row) {
  float share = clamp(uStand * (1.0 + STAND_DELAY * LAST_PILLAR) - min(row, LAST_PILLAR) * STAND_DELAY, 0.0, 1.0);
  return share * share * (3.0 - 2.0 * share);
}

float behindTheDoor(float row) {
  return row > LAST_PILLAR ? 1.0 - standing(row) : 1.0;
}

void standUp(inout vec3 top, inout vec3 down, float row, float side, float firstRow) {
  float share = standing(row);
  vec3 pillar = vec3(side * STRIP_FROM_MIDDLE, STRIP_TOP, firstRow - row * COLUMN_GAP);
  vec3 foot = mix(top + down, vec3(pillar.x, STRIP_FOOT, pillar.z), share);
  top = mix(top, pillar, share);
  down = foot - top;
}

#define PANEL_POWER uScreens
#define LIT_PAIRS litPairs(FIRST_ROW, ROW_GAP)
#define TUBE_POWER(row, depth) (passedPower(depth) * behindTheDoor(row))
#define STAND_UP(top, down, row, side) standUp(top, down, row, side, FIRST_ROW)
