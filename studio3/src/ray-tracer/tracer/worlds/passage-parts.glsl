uniform float uLightZ;
uniform float uScreens;

const float TUBE_REST = 0.42;
const float TUBE_FLARE = 1.5;

float passedPower(float depth) {
  float behind = depth - uLightZ;
  return smoothstep(-0.4, 1.4, behind) * (TUBE_REST + TUBE_FLARE * exp(-0.16 * max(behind, 0.0)));
}

int litPairs(float firstRow, float gap) {
  return max(1, int(ceil((firstRow + 0.4 - uLightZ) / gap)));
}

#define PANEL_POWER uScreens
#define LIT_PAIRS litPairs(FIRST_ROW, ROW_GAP)
#define TUBE_POWER(row, depth) passedPower(depth)
