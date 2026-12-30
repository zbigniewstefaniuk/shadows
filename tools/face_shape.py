import os
from dataclasses import dataclass

import cv2
import numpy as np

FACE_HOME = r"D:\depth-ai\face"
DETECTOR_FILE = os.path.join(FACE_HOME, "landmarker", "face_detector.tflite")
LANDMARK_FILE = os.path.join(FACE_HOME, "landmarker", "face_landmarks_detector.tflite")
PROPORTIONS_FILE = os.path.join(FACE_HOME, "proportions", "canonical_face_model.obj")

DETECTOR_SIZE = 128
DETECTOR_GRIDS = ((16, 2), (8, 6))
DETECTOR_SCORE_MIN = 0.5
BOX_WIDTH = 2
FIRST_KEYPOINT = 4
KEYPOINTS = 6
LANDMARK_SIZE = 256
FACE_MARGIN = 1.5
FIRST_FACE_MARGIN = 2.0
REFINE_ROUNDS = 3
CONFIDENCE_MIN = 5.0
TILT_MAX = np.radians(60)
FACE_HEIGHT_METRES = (0.1, 0.45)
SEARCH_SHARES = (1.0, 0.6, 0.36, 0.22)
SEARCH_TILTS = np.radians((0, -45, 45))
SEARCH_LIMIT = 12
RIGHT_EYE, LEFT_EYE, NOSE_TIP, FOREHEAD, CHIN = 33, 263, 1, 10, 152

STEADY_SIDE_CM = 3.0
STEADY_TOP_CM = 2.0
FIT_ROUNDS = 12
GRID_SIZE = 320
SHAPE_BLUR_SHARE = 0.025
RIM_SHARE = 0.16
COVERED_SHARE = 0.5


@dataclass
class Face:
    points: np.ndarray
    confidence: float
    side: float
    tilt: float


def detector_centres() -> np.ndarray:
    centres = [
        ((x + 0.5) / cells, (y + 0.5) / cells)
        for cells, repeats in DETECTOR_GRIDS
        for y in range(cells)
        for x in range(cells)
        for _repeat in range(repeats)
    ]
    return np.array(centres, np.float32)


def turned_crop(
    photo: np.ndarray, centre: np.ndarray, side: float, tilt: float, size: int
) -> tuple[np.ndarray, np.ndarray]:
    cosine, sine = np.cos(tilt) * size / side, np.sin(tilt) * size / side
    turn = np.array([[cosine, sine], [-sine, cosine]])
    into_crop = np.column_stack([turn, size / 2 - turn @ centre])
    shrink = cv2.INTER_AREA if side > size else cv2.INTER_CUBIC
    return cv2.warpAffine(photo, into_crop, (size, size), flags=shrink), cv2.invertAffineTransform(into_crop)


def moved(points: np.ndarray, transform: np.ndarray) -> np.ndarray:
    return points @ transform[:, :2].T + transform[:, 2]


def tilt_between(right_eye: np.ndarray, left_eye: np.ndarray) -> float:
    across = left_eye - right_eye
    return float(np.arctan2(across[1], across[0]))


class FaceFinder:
    def __init__(self) -> None:
        self.detector = cv2.dnn.readNetFromTFLite(DETECTOR_FILE)
        self.landmarker = cv2.dnn.readNetFromTFLite(LANDMARK_FILE)
        self.centres = detector_centres()

    def run(self, network: cv2.dnn.Net, picture: np.ndarray) -> dict[str, np.ndarray]:
        names = network.getUnconnectedOutLayersNames()
        network.setInput(picture.astype(np.float32).transpose(2, 0, 1)[None])
        return dict(zip(names, network.forward(names), strict=True))

    def candidates(
        self, photo: np.ndarray, centre: np.ndarray, side: float, tilt: float
    ) -> list[tuple[float, np.ndarray, float]]:
        crop, back = turned_crop(photo, centre, side, tilt, DETECTOR_SIZE)
        output = self.run(self.detector, crop / 127.5 - 1)
        score = 1 / (1 + np.exp(-output["classificators"][0, :, 0].clip(-50, 50)))
        boxes = output["regressors"][0] / DETECTOR_SIZE
        return [
            (
                float(score[k]),
                moved((boxes[k, FIRST_KEYPOINT:].reshape(KEYPOINTS, 2) + self.centres[k]) * DETECTOR_SIZE, back),
                float(boxes[k, BOX_WIDTH]) * side,
            )
            for k in np.flatnonzero(score > DETECTOR_SCORE_MIN)
        ]

    def landmarks(self, photo: np.ndarray, centre: np.ndarray, side: float, tilt: float) -> Face:
        crop, back = turned_crop(photo, centre, side, tilt, LANDMARK_SIZE)
        output = self.run(self.landmarker, crop / 255)
        points = output["Identity"].reshape(-1, 3)
        flat = moved(points[:, :2], back)
        depth = points[:, 2:] * side / LANDMARK_SIZE
        return Face(np.concatenate([flat, depth], axis=1), float(output["Identity_1"].ravel()[0]), side, tilt)

    def refined(self, photo: np.ndarray, centre: np.ndarray, side: float, tilt: float) -> Face:
        face = self.landmarks(photo, centre, side, tilt)
        for _round in range(REFINE_ROUNDS):
            flat = face.points[:, :2]
            tilt = tilt_between(flat[RIGHT_EYE], flat[LEFT_EYE])
            turn = np.array([[np.cos(tilt), np.sin(tilt)], [-np.sin(tilt), np.cos(tilt)]])
            upright = flat @ turn.T
            low, high = upright.min(axis=0), upright.max(axis=0)
            face = self.landmarks(photo, (low + high) / 2 @ turn, float((high - low).max()) * FACE_MARGIN, tilt)
        return face

    def __call__(self, photo: np.ndarray) -> list[Face]:
        height, width = photo.shape[:2]
        found = []
        for share in SEARCH_SHARES:
            side = max(height, width) * share
            columns = np.arange(side / 2, width - side / 2 + 1, side / 2) if side < width else [width / 2]
            rows = np.arange(side / 2, height - side / 2 + 1, side / 2) if side < height else [height / 2]
            for x in columns:
                for y in rows:
                    for tilt in SEARCH_TILTS:
                        found += self.candidates(photo, np.array([x, y]), side, tilt)
        found.sort(key=lambda candidate: -candidate[0])
        places: list[tuple[np.ndarray, float, float]] = []
        for _score, keypoints, box_width in found:
            centre = keypoints[:4].mean(axis=0)
            if all(np.hypot(*(centre - other)) > max(box_width, size) / 2 for other, size, _tilt in places):
                places.append((centre, box_width, tilt_between(keypoints[0], keypoints[1])))
        faces: list[Face] = []
        for centre, box_width, tilt in places[:SEARCH_LIMIT]:
            face = self.refined(photo, centre, box_width * FIRST_FACE_MARGIN, tilt)
            nose = face.points[NOSE_TIP, :2]
            fresh = all(np.hypot(*(nose - other.points[NOSE_TIP, :2])) > other.side / 4 for other in faces)
            if fresh and face.confidence > CONFIDENCE_MIN and abs(face.tilt) < TILT_MAX:
                faces.append(face)
        return faces


def load_proportions() -> tuple[np.ndarray, np.ndarray]:
    with open(PROPORTIONS_FILE, encoding="utf-8") as file:
        lines = [line.split() for line in file]
    corners = np.array([line[1:4] for line in lines if line and line[0] == "v"], np.float64)
    triangles = [[int(corner.split("/")[0]) - 1 for corner in line[1:4]] for line in lines if line and line[0] == "f"]
    return corners, np.array(triangles)


def sampled(values: np.ndarray, points: np.ndarray) -> np.ndarray:
    columns, rows = (points[:, axis].astype(np.float32)[None] for axis in (0, 1))
    return cv2.remap(values.astype(np.float32), columns, rows, cv2.INTER_LINEAR, borderMode=cv2.BORDER_REPLICATE)[0]


def drawn_mesh(corners: np.ndarray, values: np.ndarray, triangles: np.ndarray, size: int) -> np.ndarray:
    nearest = np.full((size, size), np.inf)
    for triangle in triangles:
        a, b, c = corners[triangle]
        area = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])
        left, top = np.floor(np.minimum(np.minimum(a, b), c)).astype(int).clip(0, size)
        right, bottom = np.ceil(np.maximum(np.maximum(a, b), c)).astype(int).clip(-1, size - 1) + 1
        if abs(area) < 1e-9 or left >= right or top >= bottom:
            continue
        x, y = np.meshgrid(np.arange(left, right), np.arange(top, bottom))
        second = ((x - a[0]) * (c[1] - a[1]) - (y - a[1]) * (c[0] - a[0])) / area
        third = ((b[0] - a[0]) * (y - a[1]) - (b[1] - a[1]) * (x - a[0])) / area
        inside = (second >= -1e-6) & (third >= -1e-6) & (second + third <= 1 + 1e-6)
        first_value, second_value, third_value = values[triangle]
        depth = first_value + second * (second_value - first_value) + third * (third_value - first_value)
        window = nearest[top:bottom, left:right]
        window[inside] = np.minimum(window[inside], depth[inside])
    return nearest


def face_distances(face: Face, metres: np.ndarray, focal_pixels: float, steady: np.ndarray) -> np.ndarray:
    points = face.points[: len(steady)]
    measured = sampled(metres, points)
    middle = float(np.median(measured[steady]))
    shape = middle * points[:, 2] / focal_pixels
    offsets = (points[:, :2] - points[:, :2].mean(axis=0)) / face.side
    columns = np.column_stack([np.ones(len(points)), offsets])
    error = measured - shape
    weight = np.ones(int(steady.sum()))
    plane = np.zeros(3)
    for _round in range(FIT_ROUNDS):
        plane = np.linalg.lstsq(columns[steady] * weight[:, None], error[steady] * weight, rcond=None)[0]
        miss = np.abs(columns[steady] @ plane - error[steady])
        weight = 1 / np.sqrt(np.maximum(miss, np.median(miss) / 2 + 1e-9))
    return shape + columns @ plane


def fitted_face(
    metres: np.ndarray, subject: np.ndarray, face: Face, focal_pixels: float, steady: np.ndarray, triangles: np.ndarray
) -> np.ndarray:
    height, width = metres.shape
    distances = face_distances(face, metres, focal_pixels, steady)
    corner = face.points[:, :2].mean(axis=0) - face.side / 2
    scale = GRID_SIZE / face.side
    into_grid = np.array([[scale, 0, -scale * corner[0]], [0, scale, -scale * corner[1]]])
    on_grid = (GRID_SIZE, GRID_SIZE)
    current = cv2.warpAffine(
        metres.astype(np.float32), into_grid, on_grid, flags=cv2.INTER_AREA, borderMode=cv2.BORDER_REPLICATE
    )
    body = cv2.warpAffine(subject.astype(np.uint8), into_grid, on_grid, flags=cv2.INTER_NEAREST)
    mesh = drawn_mesh(moved(face.points[: len(steady), :2], into_grid), distances, triangles, GRID_SIZE)
    on_face = np.isfinite(mesh)
    change = np.where(on_face, mesh, current) - current
    face_metres = GRID_SIZE / FACE_MARGIN / scale * float(np.median(distances)) / focal_pixels
    seen = (on_face & (np.abs(change) < COVERED_SHARE * face_metres)).astype(np.float32)
    blur = SHAPE_BLUR_SHARE * GRID_SIZE
    spread = cv2.GaussianBlur(seen, (0, 0), blur)
    smooth_change = cv2.GaussianBlur((change * seen).astype(np.float32), (0, 0), blur) / np.maximum(spread, 1e-3)
    inland = cv2.distanceTransform((on_face | (body == 0)).astype(np.uint8), cv2.DIST_L2, 5)
    share = (inland / (RIM_SHARE * GRID_SIZE / FACE_MARGIN)).clip(0, 1)
    share = share * share * (3 - 2 * share) * on_face * spread.clip(0, 1)
    faded_change = smooth_change * share.astype(np.float32)
    onto_photo = cv2.INTER_LINEAR | cv2.WARP_INVERSE_MAP
    return metres + cv2.warpAffine(faded_change, into_grid, (width, height), flags=onto_photo)


def shape_faces(metres: np.ndarray, focal_pixels: float, photo: np.ndarray, subject: np.ndarray) -> np.ndarray:
    proportions, triangles = load_proportions()
    steady = (np.abs(proportions[:, 0]) > STEADY_SIDE_CM) | (proportions[:, 1] > STEADY_TOP_CM)
    shaped = metres
    for face in FaceFinder()(photo):
        long_side = np.hypot(*(face.points[FOREHEAD, :2] - face.points[CHIN, :2]))
        face_height = long_side * float(np.median(sampled(metres, face.points))) / focal_pixels
        if FACE_HEIGHT_METRES[0] < face_height < FACE_HEIGHT_METRES[1]:
            shaped = fitted_face(shaped, subject, face, focal_pixels, steady, triangles)
    return shaped
