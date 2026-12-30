import numpy as np

from .settings import ROBUST_FIT_ROUNDS


def robust_fit(columns: np.ndarray, target: np.ndarray) -> np.ndarray:
    weight = np.ones(len(target))
    solution = np.zeros(columns.shape[1])
    for _round in range(ROBUST_FIT_ROUNDS):
        solution = np.linalg.lstsq(columns * weight[:, None], target * weight, rcond=None)[0]
        miss = np.abs(columns @ solution - target)
        weight = 1 / np.sqrt(np.maximum(miss, np.median(miss) / 2 + 1e-9))
    return solution
