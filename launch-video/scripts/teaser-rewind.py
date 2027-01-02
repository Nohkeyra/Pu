"""Ending of the teaser: the picture glitches, is pulled back like a record together with its own song, is scratched, and drops into a glimpse of 2027 that fades to black.
Usage: python teaser-rewind.py <clip frames> <tail frames> <clip audio .wav> <song .wav, starting at the drop> <boom .wav> <whoosh .wav> <out frames> <out .wav>
Clip and tail frames are NNN.png at 30 fps, every sound 48 kHz stereo."""
import sys
from concurrent.futures import ThreadPoolExecutor
import numpy as np
import scipy.io.wavfile as wav
from PIL import Image

clip, tail, a_clip, a_song, a_boom, a_whoosh, out, a_out = sys.argv[1:]
FPS, SR, TOTAL = 30, 48000, 210
PULL, STOP, DROP = 143, 159, 172  # the hand takes the record · it holds it and scratches · it lets go
load = lambda d, i: np.asarray(Image.open(f"{d}/{int(i):03d}.png").convert("RGB")).astype(np.float32)


def needle(f):
    """Place in the clip (in frames) under the needle at film frame f."""
    f = np.asarray(f, float)
    back = PULL - 124 * np.clip((f - PULL) / (STOP - PULL), 0, 1) ** 1.55
    u = np.clip((f - STOP) / (DROP - STOP), 0, 1)
    scratch = 5.5 * np.sin(u * np.pi * 6) * np.sin(u * np.pi) ** 0.4
    return np.where(f < PULL, f, back + np.where(f >= STOP, scratch, 0))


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


def picture(f):
    speed = float(needle(f + 0.5) - needle(f - 0.5))
    if f < PULL:
        x = glitch(load(clip, min(f, 137)), 0 if f < 140 else 0.55, f)
    elif f < STOP:
        if speed < -2:  # the frames that pass under one film frame
            x = np.mean([load(clip, np.clip(round(float(needle(f + k))), 0, 137)) for k in (-0.3, -0.1, 0.1, 0.3)], 0)
        else:
            x = load(clip, np.clip(round(float(needle(f))), 0, 137))
        x = glitch(x, 0.45 + 0.35 * min(1, -speed / 12), f, np.clip(speed / 12, -1, 1))
    elif f < DROP:
        seven = f in (163, 164, 167, 168, 170)
        x = load(tail, 43 if seven else 14)
        x = glitch(x, 0.5 if f < 169 else 0.95, f, np.clip(speed / 5, -1, 1) * 1.6)
    else:
        x = load(tail, 43)  # 2027 without its words: only a glimpse, which then sinks slowly into the dark
        z = 1 + 0.16 * np.exp(-(f - DROP) / 3.2) + 0.0016 * (f - DROP)
        im = Image.fromarray(np.clip(x, 0, 255).astype("u1")); w, h = 1080 / z, 1920 / z
        x = np.asarray(im.resize((1080, 1920), Image.BICUBIC, box=(540 - w / 2, 960 - h / 2, 540 + w / 2, 960 + h / 2))).astype(np.float32)
        x = glitch(x, {DROP: 0.7, DROP + 1: 0.45, DROP + 2: 0.2}.get(f, 0), f)
        x = x * (1 - np.clip((f - DROP - 2) / (206 - DROP - 2), 0, 1)) ** 1.25 + np.random.default_rng(f).uniform(-0.5, 0.5, x.shape) * (f < 205)
    Image.fromarray(np.clip(x, 0, 255).round().astype("u1")).save(f"{out}/{f:03d}.png", compress_level=1)


with ThreadPoolExecutor(4) as pool:
    list(pool.map(picture, range(TOTAL)))


def read(p):
    x = wav.read(p)[1].astype(np.float32) / 32768
    return x if x.ndim == 2 else np.stack([x, x], 1)


n = TOTAL * SR // FPS
t = np.arange(n) * FPS / SR
song, mix = read(a_clip), np.zeros((n, 2), np.float32)
p = needle(t) * SR / FPS
v = np.abs(np.gradient(p))
i = np.clip(p.astype(int), 0, len(song) - 2); k = (p - p.astype(int))[:, None]
level = np.where(t < PULL, 1, np.clip(v / 0.5, 0, 1) * np.where(t < STOP, 0.9, 1.15)) * (t < DROP)
level = np.convolve(np.pad(level, 120, "edge"), np.ones(241) / 241, "valid")
mix += (song[i] * (1 - k) + song[i + 1] * k) * level[:, None]


def put(x, frame, gain, fade=0):
    s = int(frame * SR / FPS); m = min(len(x), n - s); y = x[:m] * gain
    if fade:
        y = y * np.clip((m - np.arange(m)) / (fade * SR), 0, 1)[:, None]
    mix[s:s + m] += y


put(read(a_song), DROP, 0.8, 1.15)
put(read(a_boom), DROP - 1, 0.5)
put(read(a_whoosh), DROP - 4, 0.3)
mix[:5760] *= np.linspace(0, 1, 5760)[:, None]
wav.write(a_out, SR, (np.clip(mix, -1.5, 1.5) / 1.5 * 32767).astype(np.int16))
