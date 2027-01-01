"""Writes public/sfx/chalk.wav and wipe.wav: chalk on a board and a duster, made from filtered noise."""
import os
import numpy as np
import scipy.signal as sg
import wave

RATE = 48000
rng = np.random.default_rng(5)
out = os.path.join(os.path.dirname(__file__), "..", "public", "sfx")
os.makedirs(out, exist_ok=True)


def noise(seconds, low, high):
    return sg.sosfilt(sg.butter(3, [low, high], "band", fs=RATE, output="sos"), rng.normal(size=int(seconds * RATE)))


def save(name, y, peak):
    y = (y / np.abs(y).max() * peak * 32767).astype("<i2")
    with wave.open(os.path.join(out, name), "wb") as f:
        f.setnchannels(1); f.setsampwidth(2); f.setframerate(RATE); f.writeframes(y.tobytes())


n = int(0.3 * RATE)
t = np.arange(n) / RATE
stick = 0.55 + 0.45 * np.sign(np.sin(2 * np.pi * (85 * t + 1.5 * np.sin(2 * np.pi * 9 * t))))  # stick and slip
stroke = np.minimum(1, t / 0.008) * np.minimum(1, (0.3 - t) / 0.05)
save("chalk.wav", (noise(0.3, 1800, 7500) * stick + 0.35 * noise(0.3, 500, 1400)) * stroke, 0.8)
t = np.arange(int(0.32 * RATE)) / RATE
save("wipe.wav", noise(0.32, 350, 3200) * np.sin(np.pi * t / 0.32) ** 1.5, 0.7)
