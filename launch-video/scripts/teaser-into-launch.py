"""Mixes the teaser into the launch film as a DJ would, without a gap: the clip's song is pulled back on its own strong hit for two beats of the launch song,
the launch song is scratched for one beat, and is let go on its first beat.
Usage: python teaser-into-launch.py <clip frames> <launch frames> <clip audio .wav> <launch sound .wav> <boom .wav> <out frames> <out .wav>
Frames are NNN.png at 30 fps, of the launch film only the first 44 are needed; every sound is 48 kHz stereo. Writes the pictures up to LANDED and the whole sound."""
import sys
from concurrent.futures import ThreadPoolExecutor
import numpy as np
import scipy.io.wavfile as wav
from PIL import Image
from glitch import glitch, load, punch

clip, film, a_clip, a_film, a_boom, out, a_out = sys.argv[1:]
FPS, SR, BEAT = 30, 48000, 30 * 60 / 130.42
DROP = 183
STOP, PULL = DROP - BEAT, DROP - 3 * BEAT
LANDED = DROP + 14  # from here on the film is untouched
STROKES = 4


def needle(f):
    """Frame of the clip under the needle."""
    return np.where(f < PULL, f, PULL - 134 * np.clip((f - PULL) / (STOP - PULL), 0, 1) ** 1.6)


def scratch(f):
    """Frame of the launch song under the needle: to and fro on every sixteenth."""
    u = np.clip((f - STOP) / BEAT, 0, 1) * STROKES
    return 2.9 * (1 - np.cos(u * np.pi))


def picture(f):
    if f < STOP:
        speed = float(needle(f + 0.5) - needle(f - 0.5))
        if speed < -2:
            x = np.mean([load(clip, np.clip(round(float(needle(f + k))), 0, 137)) for k in (-0.3, -0.1, 0.1, 0.3)], 0)
        else:
            x = load(clip, np.clip(round(float(needle(f))), 0, 137))
        a = 0 if f < PULL - 3 else 0.5 if f < PULL else 0.45 + 0.35 * min(1, -speed / 10)
        x = glitch(x, a, f, np.clip(speed / 10, -1, 0))
    elif f < DROP:
        stroke = int((f - STOP) / BEAT * STROKES)
        x = load(film, 0 if stroke % 2 else 43)
        speed = float(scratch(f + 0.5) - scratch(f - 0.5))
        x = punch(glitch(x, 0.35 + 0.45 * abs(speed) / 3, f, np.clip(speed / 3, -1, 1) * 1.6), 1 + 0.05 * (stroke + 1))
    else:
        x = punch(load(film, f - DROP), 1 + 0.2 * np.exp(-(f - DROP) / 3) * (1 - (f - DROP) / 14))
        x = glitch(x, {DROP: 0.6, DROP + 1: 0.35, DROP + 2: 0.15}.get(f, 0), f)
    Image.fromarray(np.clip(x, 0, 255).round().astype("u1")).save(f"{out}/{f:03d}.png", compress_level=1)


with ThreadPoolExecutor(4) as pool:
    list(pool.map(picture, range(LANDED)))


def read(p):
    x = wav.read(p)[1].astype(np.float32) / 32768
    return x if x.ndim == 2 else np.stack([x, x], 1)


def play(song, place):
    p = np.clip(place * SR / FPS, 0, len(song) - 2); i = p.astype(int); k = (p - i)[:, None]
    return (song[i] * (1 - k) + song[i + 1] * k) * np.clip(np.abs(np.gradient(p)) / 0.4, 0, 1)[:, None]


first, song, boom = read(a_clip), read(a_film), read(a_boom)
start = round(DROP * SR / FPS)
t = np.arange(start) * FPS / SR
pulled = play(first, needle(t)) * (np.interp(t, [PULL, STOP], [1, 3]) * (t < STOP))[:, None]  # the faster a record is pulled, the quieter it gets: made good here
head = np.tanh(pulled) + play(song[:SR], scratch(t)) * (1.0 * (t >= STOP))[:, None]
ramp = np.minimum(1, np.arange(start) / 5760)
edge = 96
for cut in (round(STOP * SR / FPS), start):  # no click where the records change
    head[cut - edge:cut] *= np.linspace(1, 0, edge)[:, None]
mix = np.concatenate([head * ramp[:, None], song])
mix[start:start + 4800] *= np.linspace(1.9, 1, 4800)[:, None]  # the film's own soft start would weaken the drop
m = min(len(boom), 2 * SR)
mix[start:start + m] += boom[:m] * 0.75
wav.write(a_out, SR, (np.clip(mix, -1.5, 1.5) / 1.5 * 32767).astype(np.int16))
