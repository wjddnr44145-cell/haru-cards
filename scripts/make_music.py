#!/usr/bin/env python3
"""Compose short royalty-free background loops for the reels (made from scratch, no samples).

usage: python3 scripts/make_music.py        # writes assets/music/<name>.mp3

Moods:
  light_*   : major key, bright plucks + soft beat (benefits, tips, good news)
  dark_*    : minor key, slow pads + low pulse (accidents, hacking, warnings)
  neutral_* : minor-7th, clean arpeggio + light beat (economy, IT, information)
Each track is ~32 s, gently faded, mastered quietly so it sits under the cards.
"""
import os
import subprocess
import wave

import numpy as np

SR = 44100
OUT = os.path.join(os.path.dirname(__file__), "..", "assets", "music")


def note(n):  # MIDI -> Hz
    return 440.0 * 2 ** ((n - 69) / 12)


def env(length, a=0.01, r=0.3):
    t = np.arange(length) / SR
    e = np.minimum(1, t / max(a, 1e-4))
    rel = int(r * SR)
    if rel < length:
        e[-rel:] *= np.linspace(1, 0, rel)
    return e


def lowpass(x, cutoff):
    # simple one-pole low-pass, applied twice
    a = np.exp(-2 * np.pi * cutoff / SR)
    for _ in range(2):
        y = np.empty_like(x)
        acc = 0.0
        for i in range(len(x)):
            acc = (1 - a) * x[i] + a * acc
            y[i] = acc
        x = y
    return x


def pad(freqs, dur, cutoff=1800, detune=0.004):
    n = int(dur * SR)
    t = np.arange(n) / SR
    s = np.zeros(n)
    for f in freqs:
        for d in (-detune, 0, detune):
            ph = np.random.rand() * 2 * np.pi
            s += 2 * ((t * f * (1 + d) + ph / (2 * np.pi)) % 1) - 1  # saw
    s = lowpass(s / (len(freqs) * 3), cutoff)
    return s * env(n, a=0.6, r=0.8)


def pluck(f, dur, bright=1.0):
    n = int(dur * SR)
    t = np.arange(n) / SR
    s = np.sin(2 * np.pi * f * t) + 0.5 * bright * np.sin(4 * np.pi * f * t) + 0.25 * bright * np.sin(6 * np.pi * f * t)
    return s * np.exp(-t * 6) * env(n, a=0.003, r=0.05)


def kick(dur=0.35):
    n = int(dur * SR)
    t = np.arange(n) / SR
    f = 50 + 90 * np.exp(-t * 30)
    return np.sin(2 * np.pi * np.cumsum(f) / SR) * np.exp(-t * 9)


def hat(dur=0.06):
    n = int(dur * SR)
    t = np.arange(n) / SR
    return np.random.randn(n) * np.exp(-t * 70) * 0.35


def add(buf, x, at):
    i = int(at * SR)
    j = min(len(buf), i + len(x))
    if i < len(buf):
        buf[i:j] += x[: j - i]


def compose(chords, bpm, arp=True, beat=True, pad_cut=1800, bright=1.0, bass=True, dur=32.0, seed=0):
    np.random.seed(seed)
    buf = np.zeros(int(dur * SR) + SR)
    beat_s = 60 / bpm
    bar = beat_s * 4
    t, k = 0.0, 0
    while t < dur:
        ch = chords[k % len(chords)]
        add(buf, 0.22 * pad([note(n) for n in ch], bar + 0.6, cutoff=pad_cut), t)
        if bass:
            add(buf, 0.35 * pluck(note(ch[0] - 12), bar * 0.9, bright=0.2), t)
        if arp:
            seq = ch + [ch[1] + 12, ch[2] + 12]
            for s in range(8):
                add(buf, 0.16 * pluck(note(seq[s % len(seq)] + 12), beat_s * 0.9, bright), t + s * beat_s / 2)
        if beat:
            for b in range(4):
                if b in (0, 2):
                    add(buf, 0.45 * kick(), t + b * beat_s)
                add(buf, 0.18 * hat(), t + b * beat_s + beat_s / 2)
        t += bar
        k += 1
    buf = buf[: int(dur * SR)]
    # fade in/out and master
    f = int(1.5 * SR)
    buf[:f] *= np.linspace(0, 1, f)
    buf[-f * 2:] *= np.linspace(1, 0, f * 2)
    buf = np.tanh(buf * 1.2)
    buf = buf / (np.max(np.abs(buf)) + 1e-9) * 0.7
    return buf


TRACKS = {
    # name: (chords as MIDI notes, bpm, options)
    "light_1": ([[60, 64, 67], [67, 71, 74], [69, 72, 76], [65, 69, 72]], 104, dict(bright=1.0)),               # C G Am F
    "light_2": ([[62, 66, 69], [69, 73, 76], [71, 74, 78], [67, 71, 74]], 112, dict(bright=1.2, pad_cut=2400)),  # D A Bm G
    "dark_1": ([[57, 60, 64], [53, 57, 60], [55, 59, 62], [52, 55, 59]], 72, dict(arp=False, beat=False, pad_cut=900)),  # Am F G Em
    "dark_2": ([[50, 53, 57], [46, 50, 53], [48, 51, 55], [45, 49, 52]], 80, dict(arp=True, beat=False, pad_cut=1100, bright=0.4)),
    "neutral_1": ([[57, 60, 64, 67], [53, 57, 60, 64], [48, 52, 55, 59], [55, 59, 62, 65]], 96, dict(bright=0.7)),  # Am7 Fmaj7 Cmaj7 G7
    "neutral_2": ([[52, 55, 59, 62], [48, 52, 55, 59], [55, 59, 62, 66], [50, 54, 57, 60]], 100, dict(bright=0.8, pad_cut=1500)),
}


def main():
    os.makedirs(OUT, exist_ok=True)
    for i, (name, (chords, bpm, opt)) in enumerate(TRACKS.items()):
        x = compose(chords, bpm, seed=i, **opt)
        stereo = np.stack([x, np.roll(x, 300)], axis=1)
        wav = os.path.join(OUT, name + ".wav")
        with wave.open(wav, "wb") as w:
            w.setnchannels(2)
            w.setsampwidth(2)
            w.setframerate(SR)
            w.writeframes((stereo * 32767).astype("<i2").tobytes())
        mp3 = os.path.join(OUT, name + ".mp3")
        subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-i", wav, "-b:a", "160k", mp3], check=True)
        os.remove(wav)
        print("wrote", mp3)


if __name__ == "__main__":
    main()
