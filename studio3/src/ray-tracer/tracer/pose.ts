type Point = readonly [number, number, number];

const HIP_HEIGHT = 0.95;
const UPPER_LEG = 0.45;
const LOWER_LEG = 0.43;
const UPPER_ARM = 0.29;
const LOWER_ARM = 0.27;
const KNEE_BEND = 0.05;
const ELBOW_BEND = 0.3;
const SIDES = [-1, 1] as const;

function along(start: Point, direction: Point, length: number): Point {
  const size = Math.hypot(...direction);
  const [x, y, z] = direction;
  return [start[0] + (x / size) * length, start[1] + (y / size) * length, start[2] + (z / size) * length];
}

function between(low: Point, high: Point, share: number): Point {
  const sideways = 1 - Math.abs(2 * share - 1);
  const mixed = (index: 0 | 1 | 2) => low[index] + (high[index] - low[index]) * share;
  return [mixed(0) + Math.sign(high[0]) * sideways, mixed(1), mixed(2) + 0.25 * sideways];
}

const HAND_JOINT = 7;

export function handJoint(joints: readonly number[]): readonly number[] {
  return joints.slice(HAND_JOINT * 3, HAND_JOINT * 3 + 3);
}

export function poseJoints(armsUp: number): readonly number[] {
  const hips: Point = [0, HIP_HEIGHT, 0];
  const chest: Point = [0, HIP_HEIGHT + 0.34, 0];
  const head: Point = [0, HIP_HEIGHT + 0.72, 0.03];
  const legs = SIDES.map(side => {
    const knee = along([side * 0.095, HIP_HEIGHT, 0], [side * 0.03, -1, 0], UPPER_LEG);
    const ankle = along(knee, [side * 0.02, -Math.cos(KNEE_BEND), -Math.sin(KNEE_BEND)], LOWER_LEG);
    return { knee, ankle };
  });
  const arms = SIDES.map(side => {
    const shoulder: Point = [side * (0.172 - 0.015 * armsUp), HIP_HEIGHT + 0.452 + 0.06 * armsUp, 0];
    const upper = between([side * 0.2, -1, 0], [side * 0.8, 0.62, 0.1], armsUp);
    const hanging: Point = [side * 0.04, -Math.cos(ELBOW_BEND), Math.sin(ELBOW_BEND)];
    const elbow = along(shoulder, upper, UPPER_ARM);
    return { shoulder, elbow, hand: along(elbow, between(hanging, [side * 0.36, 0.95, 0.04], armsUp), LOWER_ARM) };
  });
  return [
    hips,
    chest,
    ...arms.map(arm => arm.shoulder),
    ...arms.map(arm => arm.elbow),
    ...arms.map(arm => arm.hand),
    ...legs.map(leg => leg.knee),
    ...legs.map(leg => leg.ankle),
    head,
  ].flat();
}
