import { clamp, smooth } from '../model/song.ts';
import { HAIR_REACH, STRAND_CORE_SHARE, STRAND_MATTE_RANGE, STRAND_UNMIX_SHARE_MIN } from '../constants.ts';
import { blurTwice, pushPull, rangeFilter } from './image-ops.ts';

export interface HairStrands {
  share: Float32Array;
  z: Float32Array;
  color: Float32Array;
}

export function nearHair(
  hair: Float32Array,
  width: number,
  height: number,
  reach: (radius: number) => number,
): Float32Array {
  const grown = rangeFilter(hair, width, height, reach(HAIR_REACH)).max;
  return blurTwice(grown, width, height, reach(HAIR_REACH / 4)).map(value => smooth(value));
}

export function strandShare(matte: Float32Array, person: Float32Array, hairiness: Float32Array): Float32Array {
  const { none, full } = STRAND_MATTE_RANGE;
  return matte.map((value, k) => {
    const hairShare = smooth((value - none) / (full - none));
    return person[k] + hairiness[k] * (hairShare - person[k]);
  });
}

export function hairStrands(
  share: Float32Array,
  z: Float32Array,
  color: Float32Array,
  plate: Float32Array,
  person: Float32Array,
  width: number,
  height: number,
): HairStrands {
  const core = share.map(value => (value > STRAND_CORE_SHARE ? 1 : 0));
  const coreColor = pushPull(color, core, width, height, 3);
  const unmixed = new Float32Array(color.length);
  for (let k = 0; k < share.length; k++) {
    const trust = clamp(share[k] / STRAND_UNMIX_SHARE_MIN, 0, 1);
    for (let c = 0; c < 3; c++) {
      const behind = plate[4 * k + c];
      const seen = color[3 * k + c];
      const solid = coreColor[3 * k + c];
      const own = behind + (seen - behind) / Math.max(share[k], STRAND_UNMIX_SHARE_MIN);
      unmixed[3 * k + c] = solid + trust * (clamp(own, Math.min(solid, seen), Math.max(solid, seen)) - solid);
    }
  }
  return { share, z: pushPull(z, person, width, height, 1), color: unmixed };
}
