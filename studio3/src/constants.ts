export interface CameraFloatTuning {
  frequenciesHz: readonly number[];
  weights: readonly number[];
  swayRadians: number;
  riseRadians: number;
  breatheShare: number;
  liftUnits: number;
  rollRadians: number;
}

export const CAMERA_FLOAT: CameraFloatTuning = {
  frequenciesHz: [0.071, 0.133, 0.217],
  weights: [1, 0.6, 0.35],
  swayRadians: 0.16,
  riseRadians: 0.05,
  breatheShare: 0.05,
  liftUnits: 0.03,
  rollRadians: 0.012,
};

export const GOLDEN_ANGLE_RADIANS = 2.399963;

export const DEPTH_REFERENCE_DISTANCE = 3.2;

export const LOGO_ASPECT = 1.3223;
