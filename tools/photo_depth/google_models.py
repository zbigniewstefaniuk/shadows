import math

import cv2
import numpy as np


class GoogleModel:
    def __init__(self, file: str) -> None:
        self.network = cv2.dnn.readNetFromTFLite(file)
        self.outputs = self.network.getUnconnectedOutLayersNames()

    def __call__(self, picture: np.ndarray) -> dict[str, np.ndarray]:
        self.network.setInput(picture.astype(np.float32).transpose(2, 0, 1)[None])
        return dict(zip(self.outputs, self.network.forward(self.outputs), strict=True))


class Picture:
    def __init__(self, photo: np.ndarray) -> None:
        self.height, self.width = photo.shape[:2]
        self.levels = [photo]
        while min(self.levels[-1].shape[:2]) > 1:
            height, width = self.levels[-1].shape[:2]
            half = (max(1, width // 2), max(1, height // 2))
            self.levels.append(cv2.resize(self.levels[-1], half, interpolation=cv2.INTER_AREA))

    def crop(self, centre: np.ndarray, side: float, tilt: float, size: int) -> tuple[np.ndarray, np.ndarray]:
        level = self.levels[min(max(0, math.floor(math.log2(side / size))), len(self.levels) - 1)]
        shrink = np.array([level.shape[1] / self.width, level.shape[0] / self.height])
        cosine, sine = np.cos(tilt) * size / side, np.sin(tilt) * size / side
        turn = np.array([[cosine, sine], [-sine, cosine]])
        into_crop = np.column_stack([turn, size / 2 - turn @ centre])
        from_level = np.column_stack([turn / shrink, into_crop[:, 2] + turn @ (0.5 / shrink - 0.5)])
        smooth = cv2.INTER_LINEAR if side > size else cv2.INTER_CUBIC
        return cv2.warpAffine(level, from_level, (size, size), flags=smooth), cv2.invertAffineTransform(into_crop)


def moved(points: np.ndarray, transform: np.ndarray) -> np.ndarray:
    return points @ transform[:, :2].T + transform[:, 2]
