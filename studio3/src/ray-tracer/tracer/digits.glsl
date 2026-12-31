uniform float uLetterEnds[11];

const vec2 CELL = vec2(1.70, 0.62);
const vec2 DIGIT = vec2(0.150, 0.27);
const float CENTS_GAP = 0.07;
const float ATLAS_MARGIN = 40.0;
const float STEADY_NUMBERS = 0.45;
const float FAST_DIGITS = 2.0;

float digitInk(int digit, vec2 spot) {
  if (spot.y < 0.0 || spot.y > 1.0) return 0.0;
  vec2 size = vec2(textureSize(uLetters, 0));
  float start = uLetterEnds[digit];
  float end = uLetterEnds[digit + 1];
  float across = 0.5 * (start + end) + (spot.x - 0.5) * (uLetterEnds[1] - uLetterEnds[0]);
  if (across < start || across > end) return 0.0;
  float down = (ATLAS_MARGIN + spot.y * (size.y - 2.0 * ATLAS_MARGIN)) / size.y;
  return smoothstep(2.5, -2.5, textureLod(uLetters, vec2(across, down), 0.0).r * size.x);
}

float numberInk(vec2 point) {
  vec2 cell = floor(point / CELL);
  vec2 inside = point - cell * CELL;
  float code = cell.x * 7.31 + cell.y * 3.17;
  if (hash(code + 2.0) < 0.16) return 0.0;
  float digits = 4.0 + floor(hash(code) * 4.0);
  float fromRight = CELL.x - 0.16 - inside.x;
  float cents = step(2.0 * DIGIT.x, fromRight);
  float dot2 = length(vec2(fromRight - 2.0 * DIGIT.x - 0.035, inside.y - 0.19)) < 0.022 ? 1.0 : 0.0;
  if (cents > 0.5 && fromRight < 2.0 * DIGIT.x + CENTS_GAP) return dot2;
  fromRight -= cents * CENTS_GAP;
  float index = floor(fromRight / DIGIT.x);
  if (fromRight < 0.0 || index >= digits) return dot2;
  vec2 spot = vec2(1.0 - fract(fromRight / DIGIT.x), 1.0 - (inside.y - 0.17) / DIGIT.y);
  float pace = index < FAST_DIGITS ? 2.0 : 0.5;
  float tick = floor(uBeat * pace + hash(code + index) * 2.0);
  int digit = int(hash(code * 1.3 + index * 5.0 + tick * step(STEADY_NUMBERS, hash(code + 9.0))) * 10.0);
  return max(dot2, digitInk(digit, spot));
}
