import { AIR_RADIUS, MOTION_SAMPLE_POINTS, MPH, TABLE_HZ } from '../constants.ts';
import { cameraInImage, type CameraPose } from './camera.ts';
import { worldTime } from './song.ts';
import type { Vec3 } from './types.ts';

const ROTATION_CELLS = [0, 1, 2, 4, 5, 6, 8, 9, 10] as const;

export interface MotionTable {
  mot: Float32Array;
  speed: Float32Array;
  layerSpeed: Float32Array;
  cameraSpeed: Float32Array;
  airBound: Float32Array;
}

interface MotionSource {
  tableLength: number;
  camAt: (t: number) => CameraPose;
  motionInto: (t: number, camera: CameraPose, into: Float64Array) => void;
  windAt: (t: number) => number;
  windDirection: Vec3;
}

export function buildMotionTable({
  tableLength,
  camAt,
  motionInto,
  windAt,
  windDirection: [windX, windY, windZ],
}: MotionSource): MotionTable {
  const mot = new Float32Array(tableLength * 16);
  const speed = new Float32Array(tableLength);
  const layerSpeed = new Float32Array(tableLength);
  const cameraSpeed = new Float32Array(tableLength);
  const airBound = new Float32Array(tableLength);
  let now = new Float64Array(12);
  let previous = new Float64Array(12);
  let previousEye: Vec3 | null = null;
  for (let n = 0; n < tableLength; n++) {
    const t = n / TABLE_HZ;
    const camera = camAt(t);
    motionInto(t, camera, now);
    const eye = cameraInImage(camera, now);
    if (previousEye) {
      const ex = eye[0] - previousEye[0];
      const ey = eye[1] - previousEye[1];
      const ez = eye[2] - previousEye[2];
      cameraSpeed[n] = Math.sqrt(ex * ex + ey * ey + ez * ez) * TABLE_HZ * MPH;
    }
    previousEye = eye;
    const wind = windAt(t) / MPH;
    const wx = wind * windX;
    const wy = wind * windY;
    const wz = wind * windZ;
    for (let row = 0; row < 3; row++) {
      const cell = 4 * (row * tableLength + n);
      mot[cell] = now[4 * row];
      mot[cell + 1] = now[4 * row + 1];
      mot[cell + 2] = now[4 * row + 2];
      mot[cell + 3] = now[4 * row + 3];
    }
    const air = 4 * (3 * tableLength + n);
    mot[air] = wx;
    mot[air + 1] = wy;
    mot[air + 2] = wz;
    mot[air + 3] = worldTime(t);
    if (n > 0) {
      const xx = now[0] - previous[0];
      const xy = now[1] - previous[1];
      const xz = now[2] - previous[2];
      const yx = now[4] - previous[4];
      const yy = now[5] - previous[5];
      const yz = now[6] - previous[6];
      const zx = now[8] - previous[8];
      const zy = now[9] - previous[9];
      const zz = now[10] - previous[10];
      let fastestInAir = 0;
      let fastest = 0;
      for (const { x, y, z } of MOTION_SAMPLE_POINTS) {
        const ux = (xx * x + xy * y + xz * z + now[3] - previous[3]) * TABLE_HZ;
        const uy = (yx * x + yy * y + yz * z + now[7] - previous[7]) * TABLE_HZ;
        const uz = (zx * x + zy * y + zz * z + now[11] - previous[11]) * TABLE_HZ;
        const vx = ux - wx;
        const vy = uy - wy;
        const vz = uz - wz;
        fastestInAir = Math.max(fastestInAir, vx * vx + vy * vy + vz * vz);
        fastest = Math.max(fastest, ux * ux + uy * uy + uz * uz);
      }
      speed[n] = Math.sqrt(fastestInAir) * MPH;
      layerSpeed[n] = Math.sqrt(fastest) * MPH;
      let turned = 0;
      for (const cell of ROTATION_CELLS) {
        const change = now[cell] - previous[cell];
        turned += change * change;
      }
      const dx = now[3] - previous[3];
      const dy = now[7] - previous[7];
      const dz = now[11] - previous[11];
      const shifted = Math.sqrt(dx * dx + dy * dy + dz * dz);
      airBound[n] = ((Math.sqrt(turned) * AIR_RADIUS + shifted) * TABLE_HZ + Math.abs(wind)) * MPH;
    }
    const spare = previous;
    previous = now;
    now = spare;
  }
  for (const table of [speed, layerSpeed, cameraSpeed, airBound]) table[0] = table[1] || 0;
  return { mot, speed, layerSpeed, cameraSpeed, airBound };
}
