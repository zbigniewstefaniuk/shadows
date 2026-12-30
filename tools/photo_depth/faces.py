import math
from collections.abc import Iterator
from dataclasses import dataclass

import numpy as np

from .google_models import GoogleModel, Picture, moved
from .settings import (
    FACE_CONFIDENCE_MIN,
    FACE_DETECTOR,
    FACE_DETECTOR_GRIDS,
    FACE_DETECTOR_KEYPOINTS,
    FACE_DETECTOR_SIZE,
    FACE_HEIGHT_METRES,
    FACE_LANDMARK_SIZE,
    FACE_LANDMARKS,
    FACE_LEAN_PER_CONFIDENCE,
    FACE_MARGIN,
    FACE_PROPORTIONS,
    FACE_REFINE_ROUNDS,
    FACE_SCORE_MIN,
    FACE_SEARCH_LIMIT,
    FACE_SEARCH_SHARES,
    FACE_SEARCH_TILTS,
    FACE_START_TURNS,
    FACE_TURN_MAX,
    FIRST_FACE_MARGIN,
    STEADY_SIDE_CM,
    STEADY_TOP_CM,
)
from .surface_fit import MeasuredShape, fitted_surface, sampled

BOX_WIDTH, FIRST_KEYPOINT = 2, 4
RIGHT_EYE, LEFT_EYE, NOSE_TIP, FOREHEAD, CHIN = 33, 263, 1, 10, 152


@dataclass
class Face:
    points: np.ndarray
    confidence: float
    side: float
    tilt: float

    @property
    def eye_tilt(self) -> float:
        return tilt_between(self.points[RIGHT_EYE, :2], self.points[LEFT_EYE, :2])

    @property
    def turn(self) -> float:
        across = self.points[LEFT_EYE] - self.points[RIGHT_EYE]
        return float(np.arctan2(abs(across[2]), np.hypot(across[0], across[1])))

    @property
    def certainty(self) -> float:
        lean = (self.eye_tilt - self.tilt + math.pi) % (2 * math.pi) - math.pi
        return self.confidence - abs(lean) / FACE_LEAN_PER_CONFIDENCE


@dataclass
class Candidate:
    score: float
    keypoints: np.ndarray
    width: float

    @property
    def centre(self) -> np.ndarray:
        return self.keypoints[:4].mean(axis=0)


def detector_centres() -> np.ndarray:
    centres = [
        ((x + 0.5) / cells, (y + 0.5) / cells)
        for cells, repeats in FACE_DETECTOR_GRIDS
        for y in range(cells)
        for x in range(cells)
        for _repeat in range(repeats)
    ]
    return np.array(centres, np.float32)


def tilt_between(right_eye: np.ndarray, left_eye: np.ndarray) -> float:
    across = left_eye - right_eye
    return float(np.arctan2(across[1], across[0]))


def middles(length: int, side: float) -> np.ndarray:
    return np.arange(side / 2, length - side / 2 + 1, side / 2) if side < length else np.array([length / 2])


class FaceFinder:
    def __init__(self) -> None:
        self.detector = GoogleModel(FACE_DETECTOR)
        self.landmarker = GoogleModel(FACE_LANDMARKS)
        self.centres = detector_centres()

    def candidates(self, picture: Picture, centre: np.ndarray, side: float, tilt: float) -> list[Candidate]:
        crop, back = picture.crop(centre, side, tilt, FACE_DETECTOR_SIZE)
        output = self.detector(crop / 127.5 - 1)
        score = 1 / (1 + np.exp(-output["classificators"][0, :, 0].clip(-50, 50)))
        boxes = output["regressors"][0] / FACE_DETECTOR_SIZE
        keypoints = boxes[:, FIRST_KEYPOINT:].reshape(-1, FACE_DETECTOR_KEYPOINTS, 2) + self.centres[:, None]
        return [
            Candidate(
                float(score[k]), moved(keypoints[k] * FACE_DETECTOR_SIZE, back), float(boxes[k, BOX_WIDTH]) * side
            )
            for k in np.flatnonzero(score > FACE_SCORE_MIN)
        ]

    def landmarks(self, picture: Picture, centre: np.ndarray, side: float, tilt: float) -> Face:
        crop, back = picture.crop(centre, side, tilt, FACE_LANDMARK_SIZE)
        output = self.landmarker(crop / 255)
        points = output["Identity"].reshape(-1, 3)
        flat = moved(points[:, :2], back)
        depth = points[:, 2:] * side / FACE_LANDMARK_SIZE
        return Face(np.concatenate([flat, depth], axis=1), float(output["Identity_1"].ravel()[0]), side, tilt)

    def looks(self, picture: Picture, centre: np.ndarray, side: float, tilt: float) -> Iterator[Face]:
        face = self.landmarks(picture, centre, side, tilt)
        yield face
        for _round in range(FACE_REFINE_ROUNDS):
            tilt = face.eye_tilt
            turn = np.array([[np.cos(tilt), np.sin(tilt)], [-np.sin(tilt), np.cos(tilt)]])
            upright = face.points[:, :2] @ turn.T
            low, high = upright.min(axis=0), upright.max(axis=0)
            face = self.landmarks(picture, (low + high) / 2 @ turn, float((high - low).max()) * FACE_MARGIN, tilt)
            yield face

    def best_look(self, picture: Picture, place: Candidate) -> Face:
        tilt = tilt_between(place.keypoints[0], place.keypoints[1])
        looks = (
            face
            for turn in FACE_START_TURNS
            for face in self.looks(picture, place.centre, place.width * FIRST_FACE_MARGIN, tilt + turn)
        )
        return max(looks, key=lambda face: face.certainty)

    def places(self, picture: Picture) -> list[Candidate]:
        height, width = picture.height, picture.width
        found = [
            candidate
            for side in (max(height, width) * share for share in FACE_SEARCH_SHARES)
            for x in middles(width, side)
            for y in middles(height, side)
            for tilt in FACE_SEARCH_TILTS
            for candidate in self.candidates(picture, np.array([x, y]), side, tilt)
        ]
        places: list[Candidate] = []
        for one in sorted(found, key=lambda candidate: -candidate.score):
            if all(np.hypot(*(one.centre - other.centre)) > max(one.width, other.width) / 2 for other in places):
                places.append(one)
        return places[:FACE_SEARCH_LIMIT]

    def __call__(self, picture: Picture) -> list[Face]:
        faces: list[Face] = []
        for place in self.places(picture):
            face = self.best_look(picture, place)
            nose = face.points[NOSE_TIP, :2]
            fresh = all(np.hypot(*(nose - other.points[NOSE_TIP, :2])) > other.side / 4 for other in faces)
            if fresh and face.confidence > FACE_CONFIDENCE_MIN:
                faces.append(face)
        return faces


def load_proportions() -> tuple[np.ndarray, np.ndarray]:
    with open(FACE_PROPORTIONS, encoding="utf-8") as file:
        lines = [line.split() for line in file]
    corners = np.array([line[1:4] for line in lines if line and line[0] == "v"], np.float64)
    triangles = [[int(corner.split("/")[0]) - 1 for corner in line[1:4]] for line in lines if line and line[0] == "f"]
    return corners, np.array(triangles)


def with_measured_faces(metres: np.ndarray, focal_pixels: float, faces: list[Face], subject: np.ndarray) -> np.ndarray:
    proportions, triangles = load_proportions()
    steady = (np.abs(proportions[:, 0]) > STEADY_SIDE_CM) | (proportions[:, 1] > STEADY_TOP_CM)
    shaped = metres
    for face in faces:
        long_side = np.hypot(*(face.points[FOREHEAD, :2] - face.points[CHIN, :2]))
        face_height = long_side * float(np.median(sampled(metres, face.points))) / focal_pixels
        if face.turn < FACE_TURN_MAX and FACE_HEIGHT_METRES[0] < face_height < FACE_HEIGHT_METRES[1]:
            centre = face.points[:, :2].mean(axis=0)
            points = face.points[: len(proportions)]
            shape = MeasuredShape(points, triangles, steady, centre, face.side, face.side / FACE_MARGIN)
            shaped = fitted_surface(shaped, subject, shape, focal_pixels)
    return shaped
