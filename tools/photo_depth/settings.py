import math
import os

DEPTH_HOME = os.environ.get("DEPTH_HOME", r"D:\depth-ai")
MODEL_CACHE = os.path.join(DEPTH_HOME, "hf")

CUTOUT_REPO = "onnx-community/BiRefNet-ONNX"
CUTOUT_FILE = "onnx/model_fp16.onnx"
CUTOUT_CACHE = os.path.join(MODEL_CACHE, "hub", "models--" + CUTOUT_REPO.replace("/", "--"))
CUTOUT_SIZE = (1024, 1024)
CUTOUT_PROVIDERS = ("CUDAExecutionProvider", "CPUExecutionProvider")
CHANNEL_MEAN = (0.485, 0.456, 0.406)
CHANNEL_DEVIATION = (0.229, 0.224, 0.225)
ORT_ERRORS_ONLY = 3
SUBJECT_ALPHA = 0.5
SUBJECT_SHARE_MIN = 0.02

DISTANCE_HOME = os.path.join(DEPTH_HOME, "moge3")
DISTANCE_MODEL = os.path.join(DISTANCE_HOME, "model.pt")
DISTANCE_CODE = tuple(os.path.join(DISTANCE_HOME, "code", folder) for folder in ("MoGe", "utils3d-moge"))
DISTANCE_TOKENS = 3600
DISTANCE_REFINE_STEPS = 3
NEAREST_METRES = 0.05
FARTHEST_METRES = 1000.0
LENS_FIT_ROUNDS = 60
LENS_FIT_TOLERANCE = 1e-6
LENS_FIT_DAMPING_MAX = 1e8

RELIEF_MODEL = "depth-anything/Depth-Anything-V2-Large-hf"
RELIEF_SHORT_SIDE = 1036
RELIEF_SIDE_STEP = 14
RELIEF_FIT_SAMPLES = 20000
ROBUST_FIT_ROUNDS = 12
FORM_WAVELENGTH_SHARE = 0.8
FINE_WAVELENGTH_SHARE = 0.015
SURFACE_STEP_LIMIT_SHARE = 8.64
FACING_MIN = 0.08

LABEL_MODEL = os.path.join(DEPTH_HOME, "labels", "selfie_multiclass_256x256.tflite")
LABEL_SIZE = 256
LABEL_HAIR = 1
LABEL_MARGIN = 1.1

FACE_HOME = os.path.join(DEPTH_HOME, "face")
FACE_DETECTOR = os.path.join(FACE_HOME, "landmarker", "face_detector.tflite")
FACE_LANDMARKS = os.path.join(FACE_HOME, "landmarker", "face_landmarks_detector.tflite")
FACE_PROPORTIONS = os.path.join(FACE_HOME, "proportions", "canonical_face_model.obj")
FACE_DETECTOR_SIZE = 128
FACE_DETECTOR_GRIDS = ((16, 2), (8, 6))
FACE_DETECTOR_KEYPOINTS = 6
FACE_SCORE_MIN = 0.7
FACE_LANDMARK_SIZE = 256
FACE_MARGIN = 1.5
FIRST_FACE_MARGIN = 1.6
FACE_REFINE_ROUNDS = 3
FACE_CONFIDENCE_MIN = 3.0
FACE_LEAN_PER_CONFIDENCE = math.radians(5)
FACE_HEIGHT_METRES = (0.1, 0.45)
FACE_TURN_MAX = math.radians(35)
FACE_SEARCH_SHARES = (1.0, 0.6, 0.36, 0.22)
FACE_SEARCH_TILTS = tuple(math.radians(degrees) for degrees in (0, -45, 45))
FACE_SEARCH_LIMIT = 12
FACE_START_TURNS = tuple(math.radians(degrees) for degrees in (0, -15, 15, -30, 30))
FEATURE_SOFTNESS_SHARE = 0.012
STEADY_SIDE_CM = 3.0
STEADY_TOP_CM = 2.0

FIT_GRID_SIZE = 320
FIT_BLUR_SHARE = 0.025
FIT_RIM_SHARE = 0.16
COVERED_SHARE = 0.5

INVERSE_DEPTH_PERCENTILES = (0.1, 99.9)
PACKED_MAX = 65535
