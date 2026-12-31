import importlib
import json
import os
import subprocess
import sys
import tempfile

import numpy as np
import torch
import torch.nn.functional as F
import video_plate
from photo_depth.device import DEVICE, free_memory
from photo_depth.settings import DEPTH_HOME

VDA_HOME = os.path.join(DEPTH_HOME, "Video-Depth-Anything")
VDA_WEIGHTS = os.path.join(DEPTH_HOME, "models", "vda", "video_depth_anything_vits.pth")
VDA_CONFIG = {"encoder": "vits", "features": 64, "out_channels": [48, 96, 192, 384]}
VDA_INPUT = 518
VDA_CHUNK = 96
VDA_OVERLAP = 16
VDA_FPS = 30
CUT_THUMB_WIDTH = 64
CUT_THUMB_HEIGHT = 36
CUT_RATIO = 3.0
CUT_FLOOR = 0.5
CUT_REACH = 6
CUT_SPAN = 3
CUT_MIN_SHOT = 8
DEPTH_PERCENTILES = (2, 98)
PANEL_STACK = 2.5
TALLEST_FILE = 4096
LEVEL_SAMPLE_STEP = 7
LUMA = (0.2126, 0.7152, 0.0722)
ENCODE = [
    "-c:v",
    "libx264",
    "-preset",
    "slow",
    "-crf",
    "14",
    "-g",
    "1",
    "-keyint_min",
    "1",
    "-pix_fmt",
    "yuv420p",
    "-movflags",
    "+faststart",
]


def probe(path):
    out = subprocess.run(
        [
            "ffprobe",
            "-v",
            "error",
            "-select_streams",
            "v:0",
            "-show_entries",
            "stream=width,height,r_frame_rate",
            "-of",
            "json",
            path,
        ],
        capture_output=True,
        text=True,
        check=True,
    ).stdout
    stream = json.loads(out)["streams"][0]
    return int(stream["width"]), int(stream["height"]), stream["r_frame_rate"]


def decode(path, width, height, pixel_format="rgb24", channels=3):
    size = width * height * channels
    process = subprocess.Popen(
        [
            "ffmpeg",
            "-v",
            "error",
            "-i",
            path,
            "-map",
            "0:v:0",
            "-fps_mode",
            "passthrough",
            "-vf",
            f"scale={width}:{height}:flags=area",
            "-f",
            "rawvideo",
            "-pix_fmt",
            pixel_format,
            "-",
        ],
        stdout=subprocess.PIPE,
    )
    try:
        while True:
            chunk = process.stdout.read(size)
            if len(chunk) < size:
                break
            yield np.frombuffer(chunk, np.uint8).reshape((height, width, channels) if channels > 1 else (height, width))
    finally:
        process.stdout.close()
        process.wait()


def shot_ranges(path):
    luma = np.stack(list(decode(path, CUT_THUMB_WIDTH, CUT_THUMB_HEIGHT, "gray", 1))).astype(np.float32) / 255
    if not len(luma):
        raise ValueError("no frames decoded from " + path)
    shape = (luma - luma.mean(axis=(1, 2), keepdims=True)) / (luma.std(axis=(1, 2), keepdims=True) + 0.02)
    step = np.abs(shape[1:] - shape[:-1]).mean(axis=(1, 2))
    starts = [0]
    for t in range(len(step)):
        around = np.concatenate([step[max(0, t - CUT_REACH) : t], step[t + 1 : t + 1 + CUT_REACH]])
        bar = max(CUT_FLOOR, CUT_RATIO * (float(np.median(around)) if around.size else 0.0))
        if step[t] <= bar or t + 1 - starts[-1] < CUT_MIN_SHOT:
            continue
        before = range(max(0, t - CUT_SPAN + 1), t + 1)
        after = range(t + 1, min(len(shape), t + 1 + CUT_SPAN))
        if min(float(np.abs(shape[j] - shape[i]).mean()) for i in before for j in after) > bar:
            starts.append(t + 1)
    return list(zip(starts, [*starts[1:], len(shape)], strict=True))


def sdpa_attention(self, x, attn_bias=None):
    batch, tokens, channels = x.shape
    qkv = self.qkv(x).reshape(batch, tokens, 3, self.num_heads, channels // self.num_heads).permute(2, 0, 3, 1, 4)
    out = F.scaled_dot_product_attention(qkv[0], qkv[1], qkv[2]).transpose(1, 2).reshape(batch, tokens, channels)
    return self.proj_drop(self.proj(out))


class VideoDepth:
    def __init__(self):
        if DEVICE == "cpu":
            raise RuntimeError("Video Depth Anything needs a graphics card")
        os.environ.setdefault("TQDM_DISABLE", "1")
        sys.path.insert(0, VDA_HOME)
        attention = importlib.import_module("video_depth_anything.dinov2_layers.attention")
        video_depth = importlib.import_module("video_depth_anything.video_depth")
        attention.Attention.forward = sdpa_attention
        attention.MemEffAttention.forward = sdpa_attention
        model = video_depth.VideoDepthAnything(**VDA_CONFIG)
        model.load_state_dict(torch.load(VDA_WEIGHTS, map_location="cpu"), strict=True)
        self.model = model.to(DEVICE).eval()

    def __call__(self, batch):
        return self.model.infer_video_depth(np.stack(batch), VDA_FPS, input_size=VDA_INPUT, device=DEVICE)[0]

    def release(self):
        del self.model
        free_memory()


def working_size(width, height):
    scale = VDA_INPUT / min(width, height)
    return max(2, round(width * scale / 2) * 2), max(2, round(height * scale / 2) * 2)


def depth_pass(net, path, ranges, work_width, work_height, store):
    stream = decode(path, work_width, work_height)
    for first, last in ranges:
        tail_frames = []
        tail_depth = None
        position = first
        while position < last:
            chunk = [next(stream) for _ in range(min(VDA_CHUNK, last - position))]
            depth = net(tail_frames + chunk)
            if tail_depth is not None:
                overlap = depth[: len(tail_frames)].ravel()[::LEVEL_SAMPLE_STEP]
                scale, shift = np.polyfit(
                    overlap.astype(np.float64), tail_depth.ravel()[::LEVEL_SAMPLE_STEP].astype(np.float64), 1
                )
                depth = depth * scale + shift
            fresh = depth[len(tail_frames) :]
            store[position : position + len(chunk)] = fresh
            keep = min(VDA_OVERLAP, len(chunk))
            tail_frames = chunk[-keep:]
            tail_depth = fresh[-keep:]
            position += len(chunk)


def shot_levels(store, ranges):
    levels = []
    for first, last in ranges:
        sample = store[first : last : max(1, (last - first) // 24)].astype(np.float32).ravel()[::LEVEL_SAMPLE_STEP]
        low, high = np.percentile(sample, DEPTH_PERCENTILES)
        levels += [(float(low), float(max(high, low + 1e-6)))] * (last - first)
    return levels


def panel_size(width, height):
    scale = min(1.0, TALLEST_FILE / PANEL_STACK / height)
    return round(width * scale) // 4 * 4, round(height * scale) // 4 * 4


def pixels(image):
    return (image.clamp(0, 1) * 255).round().to(torch.uint8).permute(1, 2, 0).cpu().numpy()


def frame_panels(frame, depth):
    height, width = frame.shape[:2]
    colour = torch.from_numpy(frame.copy()).to(DEVICE).permute(2, 0, 1).float() / 255
    layers = video_plate.layered(depth)
    plate = video_plate.hidden_background(colour, layers, (height // 2, width // 2))
    front = F.interpolate(layers[None, None], size=(height, width), mode="bilinear", align_corners=False)[0]
    behind = torch.cat([plate[:3], plate[3:].expand(3, -1, -1)], 2)
    return np.concatenate([frame, pixels(front.expand(3, -1, -1)), pixels(behind)])


def encode_pass(path, out, width, height, rate, store, levels):
    encoder = subprocess.Popen(
        [
            "ffmpeg",
            "-v",
            "error",
            "-y",
            "-f",
            "rawvideo",
            "-pix_fmt",
            "rgb24",
            "-s",
            f"{width}x{round(PANEL_STACK * height)}",
            "-r",
            rate,
            "-i",
            "-",
            *ENCODE,
            out,
        ],
        stdin=subprocess.PIPE,
    )
    weights = torch.tensor(LUMA, device=DEVICE).view(1, 3, 1, 1)
    lit_samples = []
    count = 0
    with torch.no_grad():
        for index, frame in enumerate(decode(path, width, height)):
            low, high = levels[index]
            depth = ((torch.from_numpy(store[index].astype(np.float32)).to(DEVICE) - low) / (high - low)).clamp(0, 1)
            encoder.stdin.write(frame_panels(frame, depth).tobytes())
            if index % 4 == 0:
                colour = torch.from_numpy(frame[::4, ::4].copy()).to(DEVICE).permute(2, 0, 1).float() / 255
                lit_samples.append(((colour**2.2) * weights[0]).sum(dim=0).flatten().cpu().numpy())
            count += 1
    encoder.stdin.close()
    if encoder.wait() != 0:
        raise RuntimeError("ffmpeg could not encode " + out)
    lit = np.sort(np.concatenate(lit_samples))
    return count, float(lit[int(0.6 * lit.size) :].mean())


def bake(src, out_dir, pid):
    width, height, rate = probe(src)
    ranges = shot_ranges(src)
    count = ranges[-1][1]
    width, height = panel_size(width, height)
    work_width, work_height = working_size(width, height)
    with tempfile.TemporaryDirectory() as scratch:
        store = np.lib.format.open_memmap(
            os.path.join(scratch, "depth.npy"), mode="w+", dtype=np.float16, shape=(count, work_height, work_width)
        )
        net = VideoDepth()
        depth_pass(net, src, ranges, work_width, work_height, store)
        net.release()
        out = os.path.join(out_dir, pid + "_rgbd.mp4")
        frames, lit = encode_pass(src, out, width, height, rate, store, shot_levels(store, ranges))
        del store
    if frames != count:
        raise ValueError(f"decoded {count} frames for depth but {frames} for colour")
    meta = {
        "gain": round(float(np.clip(0.2 / max(0.02, lit), 0.55, 2.4)), 3),
        "fps": rate,
        "frames": frames,
        "w": width,
        "h": height,
        "shots": len(ranges),
        "stack": PANEL_STACK,
        "plate": True,
        "depth": "video-depth-anything-small",
    }
    with open(os.path.join(out_dir, pid + "_rgbd.json"), "w", encoding="utf-8") as handle:
        json.dump(meta, handle)
    return out, meta
