"""Torn tape picture, shared by the two teaser endings."""
import numpy as np
from PIL import Image


def load(d, i):
    return np.asarray(Image.open(f"{d}/{int(i):03d}.png").convert("RGB")).astype(np.float32)


def punch(x, z):
    """Comes closer by z."""
    w, h = 1080 / z, 1920 / z
    im = Image.fromarray(np.clip(x, 0, 255).astype("u1"))
    return np.asarray(im.resize((1080, 1920), Image.BICUBIC, box=(540 - w / 2, 960 - h / 2, 540 + w / 2, 960 + h / 2))).astype(np.float32)


def glitch(x, a, f, pull=0.0):
    """Torn lines, split colours and tape noise; a = 0 to 1."""
    if a <= 0:
        return x
    rng = np.random.default_rng(int(f) // 2 * 7 + 3)
    h, w, _ = x.shape
    shift = np.zeros(h)
    for _ in range(int(4 + 12 * a)):
        y, tall = rng.integers(0, h), rng.integers(8, 150)
        shift[y:y + tall] = rng.normal(0, 130 * a)
    shift += pull * 26 * np.sin(np.arange(h) / 150 + f)
    cols, rows = np.arange(w)[None, :], np.arange(h)[:, None]
    split = 20 * a + 5 * abs(pull)
    y = np.stack([x[rows, np.clip(cols - (shift[:, None] + s).astype(int), 0, w - 1), c] for c, s in enumerate((-split, 0, split))], -1)
    y *= (1 - 0.16 * a * (np.arange(h) % 6 < 2))[:, None, None]
    for _ in range(int(round(3 * a))):  # bands of tape noise
        top, tall = rng.integers(0, h - 60), rng.integers(10, 46)
        y[top:top + tall] += 75 * a * (np.repeat(rng.random((tall, w // 12 + 1)), 12, 1)[:, :w, None] > 0.62)
    return y
