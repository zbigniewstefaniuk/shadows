import type { Format, FormatPreset, ProjectMeta } from './model/types.ts';
import type { Quality } from './store.ts';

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

export const BREATHE_AMPLITUDE = 0.014;

export const TWINKLE_GAIN = 2.5;

export const VIBRANCE_HOT_HIGHLIGHTS = 0.6;

export const DEFAULT_PALETTE = 40;

export const CAMERA_FULL_MOVE_SECONDS = 8;

export const CAMERA_MAX_TURN_RADIANS = 0.38;

export const CAMERA_MOVE_GAIN = 1.3;

export const CAMERA_SAME_SIDE_RADIANS = 0.08;

export const CAMERA_HANDOVER_SECONDS = 3;

export const CAMERA_FULL_HANDOVER_TRAVEL = 1;

export const CAMERA_AIM_HEIGHT = 0.08;

export const CAMERA_START_AZIMUTH = -0.9;

export const CAMERA_MIN_DISTANCE = 1.4;

export const CAMERA_COVER_HALF_HEIGHT = 0.9;

export const CAMERA_COVER_CURVE = 0.6;

export const TARGET_CAMERA = {
  distance: 3,
  lens: 40,
  elevationRadians: 0.04,
  pullShare: 0.5,
  liftRadians: 0.12,
  bankRadians: 0.25,
  helixTurnRadians: 0.7,
  helixRiseShare: 0.15,
  scatterRiseShare: 0.25,
  scatterTurnRadians: 0.8,
  maxTargetsPerClip: 6,
  placeRange: 40,
  maxZoom: 3,
  maxAngleDegrees: 60,
} as const;

export const PLANE_HALF_WIDTH = 0.75;

export interface SamplePoint {
  x: number;
  y: number;
  z: number;
}

export const MOTION_SAMPLE_POINTS: readonly SamplePoint[] = [
  { x: PLANE_HALF_WIDTH, y: 1, z: 0 },
  { x: -PLANE_HALF_WIDTH, y: 1, z: 0 },
  { x: PLANE_HALF_WIDTH, y: -1, z: 0 },
  { x: -PLANE_HALF_WIDTH, y: -1, z: 0 },
  { x: 0, y: 1, z: 0.3 },
  { x: 1.3, y: 0, z: 0 },
  { x: -1.3, y: 0, z: 0 },
];

export const EMITTER_MIN_LIFE = 0.05;

export const DEPTH_REFERENCE_DISTANCE = 3.2;

export const TARGET_WIDTH = 1024;
export const TARGET_HEIGHT = 2048;
export const MAX_PARTICLES = TARGET_WIDTH * TARGET_HEIGHT;
export const BASE_PARTICLES = 1024 * 1024;
export const ZERO_VEC4 = [0, 0, 0, 0];
export const Z_FAR = 64;
export const OCCLUSION_EPSILON = 0.03;
export const TABLE_HZ = 60;
export const AIR_RADIUS = 4;
export const MPH = 20;
export const PHONE_FORMAT: Format = { w: 1080, h: 1920 };
export const FORMAT_PRESETS: Record<string, FormatPreset> = {
  phone: { label: 'Phone', ratio: '9:16', w: 1080, h: 1920, quick: true },
  desktop: { label: 'Desktop', ratio: '16:9', w: 1920, h: 1080, quick: true },
  square: { label: 'Square', ratio: '1:1', w: 1080, h: 1080, quick: true },
  portrait: { label: 'Portrait feed', ratio: '4:5', w: 1080, h: 1350 },
  cinema: { label: 'Cinema', ratio: '2.39:1', w: 2560, h: 1072 },
  phone4k: { label: 'Phone 4K', ratio: '9:16', w: 2160, h: 3840 },
  desktop4k: { label: 'Desktop 4K', ratio: '16:9', w: 3840, h: 2160 },
};
export const FORMAT_MIN = 256;
export const FORMAT_MAX = 4096;
export const PARTICLES_PER_QUALITY: Record<Quality, number> = {
  1: BASE_PARTICLES / 8,
  2: BASE_PARTICLES / 4,
  4: BASE_PARTICLES,
};
export const COMPILE_REST_RATIO = 3;
export const DRAFT_PARTICLES = BASE_PARTICLES / 16;
export const QUICK_CHECK_PARTICLES = BASE_PARTICLES / 4;
export const REFINE_MS = 150;
export const PREVIEW_FRAME_GAP_MS = 12;
export const SIGNS_OF_WORK = ['wheel', 'scroll', 'pointerdown', 'keydown'] as const;
export const SCENE_PROBLEM = 'The 3D scene cannot be drawn';
export const VIDEO_SEEK_TIMEOUT_MS = 4000;
export const VIDEO_SEEK_TOLERANCE = 1 / 240;
export const FORMAT_DESTINATIONS: Record<string, string> = {
  phone: 'Reels, TikTok, Shorts',
  phone4k: 'Reels, TikTok, Shorts',
  desktop: 'YouTube',
  desktop4k: 'YouTube 4K',
  square: 'Instagram feed',
  portrait: 'Instagram feed',
  cinema: 'Cinema screen',
};
export const DEFAULT_ACCENT = '#ff2a3d';
export const DEPTH_JOB_POLL_MS = 2000;
export const SERVER_DATA_FRESH_MS = 2000;
export const STATUS_CLEAR_MS = 5000;
export const NOTICE_MS = 8000;
export const IMPORT_EXTENSIONS = {
  photo: ['jpg', 'jpeg', 'png', 'webp'],
  video: ['mp4', 'mov', 'm4v', 'webm'],
  song: ['wav', 'mp3', 'm4a', 'aac', 'flac', 'aif', 'aiff', 'ogg', 'opus'],
} as const;
export const APP_NAME = 'Particle Studio';
export const STORAGE_PREFIX = `${APP_NAME.toLowerCase().replaceAll(' ', '-')}-`;
export const RECENT_PROJECTS_KEY = `${STORAGE_PREFIX}recent-projects`;
export const RECENT_PROJECTS_MAX = 5;
export const LAYOUT_STORAGE_KEY = `${STORAGE_PREFIX}layout`;
export const PLACE_STORAGE_PREFIX = `${STORAGE_PREFIX}place-`;
export const FIRST_OPENED_AT_S = 30;
export const VERSION_ROW_HEIGHT = 40;
export const PICTURE_USES_SHOWN = 6;
export const SAME_FRAME_S = 0.04;
export const IMPORTED_NAME_LENGTH = 60;
export const BYTES_PER_MB = 1e6;
export const PROJECT_CARD_THUMBS = 4;
export const LEGACY_STORAGE = {
  projectPrefix: 'wyhi-studio3-',
  v2Prefix: 'wyhi-studio2-',
  songSeparator: '@',
  renderKey: 'wyhi-studio3-render',
} as const;
export const LEGACY_FILMS = {
  wyhi: { name: 'Where Your Heart Is', accent: { hex: '#ff2a3d', rgb: [1, 0.07, 0.14] } },
  experts: { name: 'Experts Only', accent: { hex: '#9dff3a', rgb: [0.62, 1, 0.2] } },
} satisfies Record<string, Pick<ProjectMeta, 'name' | 'accent'>>;
export const LEGACY_FILM_SONG_ID = 'wyhi';
export const BROWSER_SAVE_SOURCE = 'browser:';
export const IMPORT_HASH_LENGTH = 16;
export const BROWSER_LABELS = [
  { mark: 'Claude/', label: 'Claude app' },
  { mark: 'Edg/', label: 'Edge' },
  { mark: 'Firefox/', label: 'Firefox' },
  { mark: 'Chrome/', label: 'Chrome' },
  { mark: 'Safari/', label: 'Safari' },
] as const;
export const UNKNOWN_BROWSER_LABEL = 'another browser';
export const UNNAMED_PROJECT = 'Untitled';
export const AUTOSAVE_DELAY_MS = 250;
export const SAVE_RETRY_MS = 5000;
export const KEEPALIVE_MAX_BYTES = 60_000;
export const ANY_REVISION = '*';
export const STALE_REVISION_STATUS = 412;
export const SERVER = {
  projects: '/api/projects',
  media: '/api/media',
  mediaUpload: '/api/media/upload',
  mediaFaults: '/api/media/faults',
  mediaFiles: '/assets/media',
  jobs: '/api/jobs',
  songs: '/api/songs',
  songUpload: '/api/songs/upload',
  frames: '/frames',
  renders: '/api/renders',
} as const;
export const FRAME_UPLOAD = { tries: 5, retryMs: 300, jpegQuality: 0.94, workers: 3 } as const;
export const STILL_JPEG_QUALITY = 0.92;
export const MAX_BEATS_PER_BAR = 12;
export const NO_SONG_ID = '';
export const SAMPLE_PROJECT_NAME = 'Sample';
export const NEUTRAL_SONG = { bpm: 120, beatsPerBar: 4, firstDownbeat: 0, seconds: 64 } as const;
export const PRORES_BYTES_PER_PHONE_FRAME = 0.95e6;
export const RENDER_SETTINGS_KEY = `${STORAGE_PREFIX}render`;
export const HISTORY_LIMIT = 120;
export const HISTORY_COALESCE_MS = 700;

export const EMITTER_POOL_MAX = BASE_PARTICLES;
export const EMITTER_BURST_MAX = 250_000;
export const EMITTER_CHILDREN_MAX = 2000;
export const EMITTER_BURST_SPREAD_S = 0.05;
export const EMITTER_FLIGHT = { stepsPerSecond: 12, maxSteps: 48, restSpeed: 0.08 } as const;
export const EMITTER_PICTURE_TRIES = 16;
export const EMITTER_OUTLINE_TRIES = 64;
export const EMITTER_STRANDS_MAX = 400;
export const EMITTER_STRAND = {
  fibres: 9,
  softness: 0.12,
  rootSeconds: 2.4,
  rootWidthShare: 0.15,
  slowestFan: 0.3,
  sweepRadians: 0.35,
  nearestOrbit: 0.6,
  outlineReach: 0.05,
  colourTurnShare: 0.45,
} as const;
export const STRAND_COLORS = { gold: '#f2b36b', ice: '#e4f3ff', teal: '#4fc3cf' } as const;
export const EMITTER_GAIN = 0.5;
export const EMITTER_TRAIL_GAIN = 0.45;
export const EMITTER_SIZE_UNIT = 0.008;
export const EMITTER_TABLE_ROWS = 6;
export const EMITTER_TRAIL_SAMPLES = 32;
export const EMITTER_LOOK_SCALE = { soft: 1, glow: 5, ring: 4, star: 9, cloud: 22, shard: 2.4 } as const;
export const EMITTER_PULSE_DECAY = 0.28;
export const EMITTER_TIME_LIMIT = 1e9;
export const SWAP_SEARCH_STEPS = 14;
export const CONFETTI_COLORS = ['#ffffff', '#ffc843', '#3df2ff', '#ff3df2'] as const;
export const EMITTER_HANDLE_MARGIN = 0.04;
export const EMITTER_LEAD_BARS = 0.25;
export const EMITTER_NEW_BARS = { burst: 2, lasting: 8 } as const;
export const KEPT_WHEN_RESTYLED = [
  'id',
  'name',
  'enabled',
  'start',
  'end',
  'burstAt',
  'posX',
  'posY',
  'posZ',
  'subject',
] as const;
export const EMITTER_FOLLOW = { startMph: 2, fullMph: 40, restPercent: 25 } as const;
export const EMITTER_LEGACY_TRIGGER = { mph: 70, rampMph: 10 } as const;
export const TIMELINE_PADDING = 12;
export const TRACK_HEADER_WIDTH = 188;
export const TIMELINE_LEFT = TRACK_HEADER_WIDTH + TIMELINE_PADDING;
export const LANE_HEIGHT = {
  ruler: 28,
  clips: 92,
  layer: 84,
  newLayer: 26,
  audio: 52,
  ovRow: 28,
  graph: 132,
  air: 108,
  em: 26,
  folded: 30,
};
export const MAX_PX_PER_BAR = 220;
export const CUT_HANDLE = { widestPx: 14, shareOfClip: 0.35 } as const;
export const CLIP_GAP_PX = 1;
export const CLIP_BORDER_PX = 1;
export const TIMELINE_HEIGHT = { initial: 340, min: 200, max: 720 } as const;
export const AIR_TOP = 18;
export const AIR_BOTTOM = 8;
export const AIR_MAX = 120;
export const AIR_PLOT_HEIGHT = LANE_HEIGHT.air - AIR_TOP - AIR_BOTTOM;
export const GRAPH_TOP = 22;
export const GRAPH_BOTTOM = 10;
export const GRAPH_PLOT_HEIGHT = LANE_HEIGHT.graph - GRAPH_TOP - GRAPH_BOTTOM;
export const OVERVIEW_TOP = 26;
export const PEAK_HZ = 200;
export const CURVE_INFLUENCE = 1 / 3;
export const CLIP_GRAPH_SHARE = 0.7;
export const GRAPH_OPEN_HANDLES = 6;
export const SLOPE_PROBE = 1e-4;
export const AIR_TIP_WIDTH = 360;
export const CANVAS_CHUNK_PX = 512;
export const CURVE_STEP_PX = 2;
export const PLAYING_READOUT_HZ = 8;
export const PLASTIC_NUMBER = 1.324717957244746;
export const R2_STEP_U = 1 / PLASTIC_NUMBER;
export const R2_STEP_V = 1 / (PLASTIC_NUMBER * PLASTIC_NUMBER);
export const BASE_SIZE = 64;
export const DUST_SIZE = 150;
export const GEO_PRIOR_SHIFT = 0.5;
export const GEO_PRIOR_FOV_DEGREES = 18;
export const GEO_SUBJECT_Z = 0.15;
export const GEO_FAR = 2.2;
export const GEO_NEAR = 0.45;
export const GEO_SUBJECT_GAIN_MAX = 1.6;
export const MEASURED_THICKNESS_SHARE = 0.1;
export const PERSON_MATTE_CUT = 0.5;
export const HAIR_REACH = 24;
export const STRAND_MATTE_RANGE = { none: 0.05, full: 0.95 } as const;
export const STRAND_CORE_SHARE = 0.95;
export const STRAND_UNMIX_SHARE_MIN = 0.55;
export const STRAND_PICK_SEED = 0.7548;
export const PERSON_SHARE_MIN = 0.005;
export const PERSON_EDGE_BAND = 4;
export const PERSON_ROUND_RADII = [10, 24, 55, 110, 170] as const;
export const PERSON_ROUNDNESS = 0.35;
export const PERSON_FILL_BLUR = 14;
export const PERSON_OUTLINE_BLUR = 16;
export const PERSON_BACKDROP_COVERAGE = 2;
export const BODY_STEP_MIN = 0.06;
export const BODY_STEP_RADIUS = 4;
export const BODY_UNDERLAP_RADIUS = 90;
export const BODY_UNDERLAP_SOURCE_RADIUS = 24;
export const BODY_UNDERLAP_SHADOW = { radius: 36, rimShare: 0.3 };
export const BODY_UNDERLAP_DENSITY = 1;
export const BODY_UNDERLAP_GAP = 0.16;
export const BODY_UNDERLAP_OUTLINE_STEP = 0.9;
export const BODY_UNDERLAP_FADE = 16;
export const BODY_TURN_VIEW = { behind: -0.3, side: 0.82, front: 0.9 };
export const BODY_UNDERLAP_SIDE_LIGHT = 0.06;
export const BODY_UNDERLAP_WEIGHT = 0.975;
export const BODY_RAMP_WEIGHT = 0.9625;
export const BODY_EXTRA_WEIGHT = 0.95;
export const BODY_WEIGHT_TOLERANCE = 0.004;
export const GLYPH_WEIGHT = 1.2;
export const GLYPH_THICKNESS_SHARE = 0.1;
export const GLYPH_TURBULENCE_SHARE = 0.1;
export const GLYPH_WEIGHT_FROM = 1.1;
export const BODY_RAMP = { step: 0.007, reach: 5, fall: 0.07 };
export const BODY_STRETCH_MAX = 4;
export const BODY_WEIGHT = 0.9875;
export const MIRROR_DENSITY = 0.5;
export const MIRROR_LIGHT = 0.7;
export const BODY_EXTRA_VIEW = { turned: 0.76, front: 0.87 };
export const MIRROR_GAP = { from: 0.08, fade: 0.1 } as const;
export const MIRROR_PLANE_PERCENTILE = 0.25;
export const MIRROR_PLANE_SAMPLE_STEP = 7;
export const MIRROR_PICK_SEED = 0.5698;
export const WALL_FADE_DEPTH = 0.3;
export const BODY_INSIDE_RADIUS = 60;
export const BACKDROP_ISLAND_RADIUS = 24;
export const BACKDROP_ISLAND_WEIGHT = 1e-4;
export const PERSON_BACK_SHARE = 2.4;
export const BITMAP_OPTIONS: ImageBitmapOptions = { colorSpaceConversion: 'none', premultiplyAlpha: 'none' };
export const TARGET_WORKER_LIMIT = 4;
export const BUILT_PHOTOS = {
  cachePrefix: 'built-photos ',
  address: '/built-photo/',
  shapeHeader: 'X-Shape',
  keep: 20,
} as const;
export const CDF_GUIDE_STEPS = 256;
export const VIDEO_MIN_SPAN = 0.5;
export const VIDEO_FALLBACK_SECONDS = 8;
export const VIDEO_END_GUARD = 0.05;
export const VIDEO_TRIM_STEP = 0.1;
export const VIDEO_STRIP_FRAMES = 8;
export const DUPLICATE_GAP_BARS = 0.25;
export const CLIP_MIN_BARS = 0.25;
export const MAIN_LANE = 'main';
export const NEW_LAYER_LANE = 'new';
export const LAYER_PHOTO_BARS = 4;
export const SOUND_RATE = 22050;
export const CLIP_SOUND = { height: 34, bottom: 7, inset: 2 } as const;
export const SOUND_CONTOUR = { windowS: 0.8, quietShare: 0.2 } as const;
export const VIDEO_PART = {
  frames: 6,
  frameHeight: 48,
  height: 84,
  nudgesS: [-0.5, -0.1, -0.03, 0.03, 0.1, 0.5],
  leastWindowPx: 10,
} as const;
export const CLIP_SOUND_DRIFT_S = 0.03;
export const CLIP_SOUND_NUDGES_MS = [-100, -10, 10, 100] as const;
export const SOUND_MATCH = {
  decimate: 2,
  frame: 1024,
  hop: 110,
  bands: 20,
  lowestBin: 3,
  minOverlapShare: 0.5,
  heardScore: 0.12,
  goodHereShare: 0.6,
  inSyncS: 0.02,
} as const;
export const LAST_CLIP_KEPT_SHARE = 0.5;
export const CUT_SHIFT_SHARE = 0.4;
export const SAME_BAR = 1e-3;
export const OWN_SETTINGS_SECTION = 'clip-own';
export const SPLICE_EDGE_SHARE = 0.25;
export const SUBJECT_DRAG_TYPE = 'text/x-subject';
export const MEDIA_BOX_DRAG_TYPE = 'text/x-media-box';
export const BLANK_IMAGE = 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7';
export const AUTOSCROLL_EDGE = 48;
export const AUTOSCROLL_MAX_STEP = 22;
export const DRAG_START_DISTANCE = 4;
export const GRAPH_GROW_PAD = 0.08;
export const HANDLE_MIN_INFLUENCE = 0.01;
export const SNAP_REACH_PX = 6;
export const ZOOM_PER_WHEEL_PX = 0.002;
export const ZOOM_WHEEL_LIMIT = 100;
export const PLAYHEAD_PAGE_LEAD = 80;
export const PLAYHEAD_PAGE_EDGE = 60;
export const INSIDE_CLIP_S = 0.01;
export const EMITTER_MIN_BARS = 0.25;
export const CURVE_PICK_PX = 6;
export const GRAPH_ZOOM_STEP = 1.15;
export const NEBULA_SUBJECT = 'nebula';
export const EXPERTS_LOGO_MEDIA_ID = 'experts_only_logo';
export const DEFAULT_ELEMENT_TEXT = 'YOUR TEXT';
export const COMBO_PHOTO = 'p6';
export const COMBO_GRID = 600;
export const COMBO_FOCUS_X = 0.45;
export const COMBO_FOCUS_Y = 0.3;
export const LOGO_PHOTO_BLEED = 1 / 0.883;
export const MASK_GLYPH_MIN_ALPHA = 100;
export const MASK_DARK_MAX = 127;
export const LOGO_SPAN = 2.8;
export const TITLE_SPAN = 1.35;
export const TITLE_DEPTH_JITTER = 0.008;
export const TITLE_LETTER_SPACING_EM = 0.05;
export const LOGO_DEPTH_JITTER = 0.02;
export const GLYPH_BRIGHTNESS = 0.7;
export const GLYPH_SMALLEST_PARTICLE = 14;
export const GLYPH_LARGEST_PARTICLE = 100;
export const PORTRAIT_GRID_WIDTH = 1200;
export const PORTRAIT_GRID_HEIGHT = 1600;
export const DEPTH_LAYERS_TUNED_HEIGHT = 1200;
export const BACKGROUND_DENSITY = 0.25;
export const MARGIN_DENSITY = 0.6 * BACKGROUND_DENSITY;
export const VOLUME_DENSITY = 0.3;
export const DETAIL_DENSITY = 0.6;
export const FEATURE_DENSITY = 6;
export const DETAIL_CEILING_PERCENTILE = 0.98;
export const SILHOUETTE_DETAIL_BAND = 5;
export const SILHOUETTE_DETAIL_WEIGHT = 8;
export const OUTLINE_MASK_CELL = 3;
export const OUTLINE_DEPTH_SHARES = [0.35, 0.65] as const;
export const EDGE_COLOR_SELF_WEIGHT = 0.05;
export const BACKGROUND_LEVEL = { calm: 0.4, loud: 0.55 } as const;
export const DOF_APERTURE = { calm: 0.003, breakdown: 0.006, gap: 0.012 } as const;
export const PORTRAIT_OVERSCAN = 0.2;
export const MARGIN_FADE_START = 0.6;
export const MAX_LAYER_SIZE = 200;
export const MAX_PARTICLE_SIZE = 255;
export const PLATE_PICK_SEED = 7071 / 10000;
export const SHAPE_CANVAS_SIZE = 1024;
export const DUST_MIN_SIZE = 120;
export const LOGO_FIT = 0.5;
export const VIDEO_OVERSCAN = 0.07;
export const VIDEO_PUSH_STACK = 2.5;
export const VIDEO_PLAIN_GAIN = 1.5;
export const VIDEO_KIND = { plain: 2, depth: 10, push: 20, plate: 30 } as const;
export const VIDEO_PLATE = { reach: 0.9, gap: 0.14, share: 0.3 } as const;
export const VIDEO_DEPTH_SNAP_TEXELS = 1.5;
export const VIDEO_DEPTH_SNAP_STEP = 0.08;
export const LIFE_CURVE_SAMPLES = 32;
export const MAX_COLOR_STOPS = 8;
export const MIN_COLOR_STOPS = 2;
export const LIFE_GRAPH_WIDTH = 240;
export const LIFE_GRAPH_HEIGHT = 96;
export const LIFE_GRADIENT_SAMPLES = 24;
export const COLOR_STOP_REMOVE_DRAG_PX = 28;
export const SIZE_SHAPE_MATCH_TOLERANCE = 0.02;
export const PASS_JITTER = 2.5;
export const COVERAGE_EVENING = { weakest: 0.4, strongest: 2.5, denseFrom: 0.3, cellShare: 8 / 1080 } as const;
export const COVERAGE_HEALING = { reachShare: 14 / 1920, taps: 16, centreWeight: 1.2 } as const;
export const HIDING_BORDER_SOFTNESS_SHARE = 6 / 1920;
export const PICTURE_SHARPENING = { amount: 0.7, limit: 0.35, radiusShare: 2 / 1080 } as const;
export const FRONT_SURFACE_ERODE_PAIRS = 1;
export const FRONT_DEPTH_KERNEL_RADIUS = 2;
export const CAMERA_NEAR_FADE = { gone: 0.25, full: 0.9, hidesFrom: 0.45 };
export const SPRAY_MOTION_LOOSEST = 0.002;
export const SPRAY_MOTION_STRICTEST = 0.06;
export const PARTICLE_LIFE_GROUP = 'Particle life · fall-off, spray, transitions';
export const PARTICLE_LIFE_KEYWORDS = 'size opacity colour color over life mix stops gradient curve';
export const DEFAULT_LIFE_COLOR_SHARE = 50;
export const SPRAY_DEFAULT_AMOUNT = 25;
export const SPRAY_DEFAULT_LENGTH = 0.6;
export const SPRAY_DEFAULT_SENSITIVITY = 60;
export const SPRAY_DEFAULT_LIFE = 1.2;
export const SPRAY_SHORTEST_LIFE = 0.3;
export const MAX_SHAFTS = 6;
export const BEAM_TUNING = {
  sourceX: 0.75,
  sourceY: 2.1,
  sourceZ: 0.1,
  halfAngle: 0.045,
  reach: 6,
  lensWidth: 0.015,
  sweepHalfWidth: 0.4,
  sweepHalfHeight: 0.8,
} as const;
export const TORNADO_TUNING = {
  groundY: -1.0,
  topY: 1.3,
  baseRadius: 0.03,
  topRadius: 0.5,
  rise: 1.6,
  spin: 8,
  debrisOpacity: 0.3,
  photoOpacity: 0.2,
  photoLayering: 0.9,
  photoVividness: 2,
} as const;
export const CRUMBLE_TUNING = {
  strandShare: 0.36,
  arrivingStrandShare: 0.16,
  strandsPerUnit: 6,
  tightness: 0.08,
  outlineLead: 0.3,
  raggedness: 0.3,
  driftX: 0.75,
  driftY: 0.14,
  tint: 0.75,
  size: 0.55,
  lift: 0.9,
  sparkShare: 0.03,
  spark: 4,
} as const;
export const WHIRL_TUNING = {
  ribbonShare: 0.34,
  leavesWithin: 0.3,
  landsAfter: 0.7,
  ribbons: 11,
  fibres: 9,
  lean: 0.62,
  nearestOrbit: 0.6,
  farthestOrbit: 1.25,
  heightSpread: 1.5,
  width: 0.34,
  arc: 4.6,
  spin: 5.5,
  loosePull: 0.1,
  opacity: 0.6,
  size: 0.36,
  lift: 1.8,
  tint: 0.85,
} as const;
export const CO2_TUNING = {
  jets: 5,
  spacing: 0.2,
  fan: 0.2,
  baseY: -1.1,
  baseZ: 0.15,
  height: 2.8,
  shotSeconds: 0.3,
} as const;
export const TRANSITION_WHITE = [1, 0.97, 0.94] as const;
export const FLIGHT_VIVIDNESS = 0.8;
export const BURST_PHOTO_OPACITY = 0.35;
export const BACKGROUND_FLIGHT_OPACITY = 0.25;
export interface FlowTuning {
  largeScale: number;
  largeSpeed: number;
  smallScale: number;
  smallSpeed: number;
  drift: readonly [number, number];
  depthShare: number;
  evolve: number;
  stepSeconds: number;
  inertiaSeconds: number;
}
export const RACK_TUNING = {
  defocus: 13,
  focusTravel: 1.4,
  peak: 0.45,
  breath: 0.035,
  bokehShare: 0.004,
  nearLens: 0.5,
  swapFrom: 0.18,
  swapSpread: 0.62,
} as const;
export const RACK_FLOW = {
  largeScale: 0.9,
  largeSpeed: 0.22,
  smallScale: 2.6,
  smallSpeed: 0.06,
  drift: [0, 0.02],
  depthShare: 2.2,
  evolve: 0.1,
  stepSeconds: 0.15,
  inertiaSeconds: 0.4,
} as const satisfies FlowTuning;
export const FILM_BURN_TUNING = {
  originX: 0.45,
  originY: -0.8,
  reach: 2.3,
  power: 0.35,
  emberShare: 0.15,
  rim: 0.03,
} as const;
export const EMBER_FLOW = {
  largeScale: 1.6,
  largeSpeed: 0.45,
  smallScale: 4.5,
  smallSpeed: 0.2,
  drift: [0, 0.38],
  depthShare: 0.6,
  evolve: 0.4,
  stepSeconds: 0.1,
  inertiaSeconds: 0.25,
} as const satisfies FlowTuning;
export const PUSH_TUNING = {
  travel: 2.4,
  coreDepth: 0.9,
} as const;
export const CLOUD_FLOW = {
  largeScale: 0.8,
  largeSpeed: 0.6,
  smallScale: 2.4,
  smallSpeed: 0.18,
  drift: [0, 0],
  depthShare: 0.8,
  evolve: 0.2,
  stepSeconds: 0.12,
  inertiaSeconds: 0.3,
} as const satisfies FlowTuning;
export const CRUMBLE_FLOW = {
  largeScale: 0.9,
  largeSpeed: 0.75,
  smallScale: 2.6,
  smallSpeed: 0.2,
  drift: [0, 0],
  depthShare: 0.5,
  evolve: 0.12,
  stepSeconds: 0.12,
  inertiaSeconds: 0.3,
} as const satisfies FlowTuning;
export const SMOKE_TUNING = {
  travel: 0.7,
  scale: 1.6,
  rise: 0.25,
} as const;
export const INK_FLOW = {
  largeScale: 1.3,
  largeSpeed: 0.75,
  smallScale: 3.8,
  smallSpeed: 0.2,
  drift: [0, 0.03],
  depthShare: 0.3,
  evolve: 0.15,
  stepSeconds: 0.12,
  inertiaSeconds: 0.35,
} as const satisfies FlowTuning;
export const INK_STRAGGLER_SHARE = 0.2;
export const RAY_TRACER = {
  frameRate: 60,
  videoSeekMargin: 0.001,
  shutterSeconds: 1 / 32,
  filmedSamples: 8,
  mediaWaitMs: 10_000,
  sway: { sideways: 0.32, sidewaysPeriod: 8.3, height: 0.12, heightPeriod: 6.1, roll: 1.6, rollPeriod: 9.7 },
  crowd: { width: 512, height: 160, frames: 96, pixelsPerMeter: 146, people: 9, raisedArms: 4, seed: 23 },
  flashSeconds: 2 / 24,
  focusPull: { seconds: 0.22, nearest: 0.4 },
  sameCameraPlace: 0.02,
  figure: { sheets: 3, reach: 0.35, step: 0.0035, floorRows: 8, handHeight: 0.8, palm: 0.04 },
  solidFigure: {
    columns: 208,
    rows: 480,
    slices: 152,
    tilesAcross: 16,
    step: 0.004,
    low: [-0.386, -0.02, -0.3],
    unit: 0.00005,
    surfaceValue: 32768,
  },
  noise: { size: 64, cells: [4, 8, 16, 32], falloff: 0.55, seed: 7 },
  lettering: {
    font: 'bold condensed 400px Bahnschrift, "Arial Narrow", sans-serif',
    height: 400,
    margin: 40,
    spacing: 6,
  },
  bloomLevels: 6,
  bloomSpread: 0.62,
  denoiseSpacings: [1, 2, 4, 8, 16],
  goldenRatioShare: 0.61803398875,
  plasticRatioShare: 0.75487766625,
} as const;
export const RAY_SCENE_GRADE = { exposure: 1, contrast: 0.5 } as const;
export const RAY_SCENE_GRAIN = 0.012;
export const RAY_SCENE_VIDEO = { startStep: 0.05, slowest: 0.1, normal: 1, fastest: 2, speedStep: 0.05 } as const;
export const RAY_SCENE_DEPTH_VIDEO = '_rgbd';
export const RAY_SCENE_DEEP_SHADE = 0.34;
export const RAY_SCENE_ECHO_DELAY = { red: 2 / 24, blue: 4 / 24 } as const;
export const RAY_SCENE_DRAWN_PERSON = 'drawn';
export const RAY_SAMPLES = { draft: 16, final: 48, master: 96 } as const;
export const RAY_SAMPLES_PER_ROUND = 8;
export const SHADER_CHECK_MS = 20;
export const RAY_PREVIEW = {
  playingScale: 0.5,
  playingRoundMs: 14,
  playingSamplesMax: 32,
  samplesPerRound: 4,
  firstStillSamples: 24,
  stillSamples: 96,
  storeName: 'particle-studio-preview',
  frameRate: 30,
  storedLongSide: 1024,
  storedSamples: 16,
  quietRoundMs: 10,
  quietSamplesMax: 8,
  storeAfterMs: 1200,
  storeRestRatio: 1,
  userAwayAfterMs: 20_000,
  storedQuality: 0.86,
  framesAhead: 12,
  loadedFrames: 40,
  clipPictureShortSide: 200,
} as const;
