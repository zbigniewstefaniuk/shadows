import os

import numpy as np
import torch  # noqa: F401 - onnxruntime needs torch's CUDA DLLs loaded first
import onnxruntime as ort
from huggingface_hub import hf_hub_download
from PIL import Image

PROVIDERS = ["CUDAExecutionProvider", "CPUExecutionProvider"]
CUTOUT_REPO = "onnx-community/BiRefNet-ONNX"
CUTOUT_FILE = "onnx/model_fp16.onnx"
CUTOUT_SIZE = (1024, 1024)
CHANNEL_MEAN = (0.485, 0.456, 0.406)
CHANNEL_DEVIATION = (0.229, 0.224, 0.225)
ORT_ERRORS_ONLY = 3

ort.set_default_logger_severity(ORT_ERRORS_ONLY)


def open_session(repo: str, file: str) -> ort.InferenceSession:
    options = ort.SessionOptions()
    options.log_severity_level = ORT_ERRORS_ONLY
    return ort.InferenceSession(hf_hub_download(repo, file), sess_options=options, providers=PROVIDERS)


class Cutout:
    def __init__(self) -> None:
        self.session = open_session(CUTOUT_REPO, CUTOUT_FILE)

    def __call__(self, photo: Image.Image) -> np.ndarray:
        pixels = np.asarray(photo.resize(CUTOUT_SIZE, Image.BICUBIC), np.float32) / 255.0
        normalised = ((pixels - CHANNEL_MEAN) / CHANNEL_DEVIATION).astype(np.float32).transpose(2, 0, 1)[None]
        output = self.session.run(None, {self.session.get_inputs()[0].name: normalised})[0][0, 0].astype(np.float32)
        if output.min() < 0 or output.max() > 1:
            output = 1 / (1 + np.exp(-output))
        return np.asarray(Image.fromarray(output).resize(photo.size, Image.BILINEAR), np.float32).clip(0, 1)


def bake(photo: Image.Image, cutout: Cutout, out_dir: str, photo_id: str) -> dict:
    alpha = cutout(photo)
    Image.fromarray((alpha * 255).round().astype(np.uint8)).save(os.path.join(out_dir, photo_id + "_person.png"))
    return {"ok": True, "share": round(float(alpha.mean()), 3)}
