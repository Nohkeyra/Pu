"""Averages the drawings of scripts/motion-blur.mjs, in linear light, into one video and takes the sound from the sharp render.
Usage: python motion-blur.py <work folder> <sharp render.mp4> <out.mp4>   (numpy, pillow)"""
import json, subprocess, sys
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
import numpy as np
from PIL import Image

work, sharp, out = Path(sys.argv[1]), sys.argv[2], sys.argv[3]
groups = json.loads((work / "groups.json").read_text())
files = sorted((work / "frames").glob("*.jpeg"), key=lambda p: int(p.stem))
assert len(files) == sum(groups), (len(files), sum(groups))
LINEAR = ((np.arange(256) / 255) ** 2.2).astype(np.float32)
BACK = np.round(255 * (np.arange(65536) / 65535) ** (1 / 2.2)).astype(np.uint8)


def frame(part):
    if len(part) == 1:
        return np.asarray(Image.open(part[0]).convert("RGB")).tobytes()
    light = sum(LINEAR[np.asarray(Image.open(p).convert("RGB"))] for p in part) / len(part)
    return BACK[np.round(light * 65535).astype(np.int32)].tobytes()


parts, i = [], 0
for n in groups:
    parts.append(files[i:i + n]); i += n
video = subprocess.Popen(["ffmpeg", "-v", "error", "-y", "-f", "rawvideo", "-pix_fmt", "rgb24", "-s", "1080x1920", "-r", "30", "-i", "-", "-i", sharp,
                          "-map", "0:v", "-map", "1:a", "-vf", "scale=out_color_matrix=bt709:out_range=tv,format=yuv420p", "-c:v", "libx264", "-preset", "medium", "-crf", "15",
                          "-color_primaries", "bt709", "-color_trc", "bt709", "-colorspace", "bt709", "-color_range", "tv", "-c:a", "copy", "-shortest", out], stdin=subprocess.PIPE)
with ThreadPoolExecutor(4) as pool:
    for start in range(0, len(parts), 16):
        for data in pool.map(frame, parts[start:start + 16]):
            video.stdin.write(data)
video.stdin.close()
sys.exit(video.wait())
