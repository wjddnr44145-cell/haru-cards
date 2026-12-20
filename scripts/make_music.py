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


def epiano(f, dur):  # soft FM electric piano
    n = int(dur * SR)
    t = np.arange(n) / SR
    mod = 1.8 * np.exp(-t * 4) * np.sin(2 * np.pi * f * 1.0 * t)
    s = np.sin(2 * np.pi * f * t + mod) * np.exp(-t * 1.6)
    s += 0.15 * np.sin(2 * np.pi * f * 2 * t) * np.exp(-t * 5)
    return s * env(n, a=0.004, r=0.2)


def marimba(f, dur):
    n = int(dur * SR)
    t = np.arange(n) / SR
    s = np.sin(2 * np.pi * f * t) + 0.35 * np.sin(2 * np.pi * f * 4 * t) * np.exp(-t * 30)
    return s * np.exp(-t * 9) * env(n, a=0.002, r=0.05)


def rim(dur=0.08):
    n = int(dur * SR)
    t = np.arange(n) / SR
    return (np.sin(2 * np.pi * 1700 * t) * 0.5 + np.random.randn(n) * 0.5) * np.exp(-t * 90)


def snap(dur=0.09):
    n = int(dur * SR)
    t = np.arange(n) / SR
    x = np.random.randn(n) * np.exp(-t * 60)
    return np.diff(np.concatenate([[0], x])) * 0.8


def compose2(chords, bpm, style, dur=32.0, seed=0):
    """v2 sound: 'lofi' = swung e-piano chords + soft beat + vinyl hiss,
    'explainer' = bouncy marimba riff + finger snaps + round bass."""
    np.random.seed(seed)
    buf = np.zeros(int(dur * SR) + SR)
    beat_s = 60 / bpm
    bar = beat_s * 4
    t, k = 0.0, 0
    while t < dur:
        ch = chords[k % len(chords)]
        if style == "lofi":
            for j, n_ in enumerate(ch):  # strummed chord, then a swung re-hit
                add(buf, 0.15 * epiano(note(n_), bar * 0.6), t + j * 0.025)
                add(buf, 0.09 * epiano(note(n_ + 12 if j == len(ch) - 1 else n_), beat_s), t + beat_s * 2.66 + j * 0.02)
            add(buf, 0.32 * pluck(note(ch[0] - 24), bar * 0.8, bright=0.1), t)
            for b in range(4):
                if b in (0, 2):
                    add(buf, 0.38 * kick(0.3), t + b * beat_s + (0.0 if b == 0 else beat_s * 0.66 * (k % 2)))
                else:
                    add(buf, 0.22 * rim(), t + b * beat_s)
                add(buf, 0.10 * hat(), t + b * beat_s + beat_s * 0.66)
        else:  # explainer
            riff = [0, 2, 1, 2, 0, 2, 1, 3]
            seq = ch + [ch[0] + 12]
            for s_ in range(8):
                add(buf, 0.17 * marimba(note(seq[riff[s_] % len(seq)] + 12), beat_s * 0.6), t + s_ * beat_s / 2)
            add(buf, 0.12 * pad([note(n_) for n_ in ch], bar + 0.4, cutoff=1200), t)
            add(buf, 0.33 * pluck(note(ch[0] - 12), beat_s * 1.5, bright=0.15), t)
            add(buf, 0.28 * pluck(note(ch[0] - 12), beat_s * 1.0, bright=0.15), t + beat_s * 2.5)
            for b in (1, 3):
                add(buf, 0.30 * snap(), t + b * beat_s)
            for b in range(8):
                add(buf, 0.06 * hat(0.04), t + b * beat_s / 2)
        t += bar
        k += 1
    buf = buf[: int(dur * SR)]
    if style == "lofi":
        buf += np.random.randn(len(buf)) * 0.006  # vinyl hiss
        buf = lowpass(buf, 5000)
    f = int(1.5 * SR)
    buf[:f] *= np.linspace(0, 1, f)
    buf[-f * 2:] *= np.linspace(1, 0, f * 2)
    buf = np.tanh(buf * 1.2)
    return buf / (np.max(np.abs(buf)) + 1e-9) * 0.7


# v2 set (12/20): the reels now carry narration, so the beds are simpler and new in sound.
TRACKS2 = {
    "light_3": ([[60, 64, 67, 71], [57, 60, 64, 67], [62, 65, 69, 72], [55, 59, 62, 65]], 118, "explainer"),  # Cmaj7 Am7 Dm7 G7
    "light_4": ([[65, 69, 72, 76], [64, 67, 71, 74], [62, 65, 69, 72], [67, 71, 74, 77]], 92, "lofi"),        # Fmaj7 Em7 Dm7 G7
    "neutral_3": ([[62, 65, 69, 72], [55, 59, 62, 65], [60, 64, 67, 71], [57, 60, 64, 67]], 86, "lofi"),      # Dm7 G7 Cmaj7 Am7
    "neutral_4": ([[57, 60, 64], [53, 57, 60], [60, 64, 67], [55, 59, 62]], 112, "explainer"),                # Am F C G
    "dark_3": ([[57, 60, 64, 67], [53, 57, 60, 64], [52, 55, 59, 62], [57, 60, 64, 67]], 76, "lofi"),         # Am7 Fmaj7 Em7 Am7
    "dark_4": ([[52, 55, 59], [48, 52, 55], [50, 54, 57], [47, 50, 54]], 96, "explainer"),                    # Em C D Bm
}

TRACKS = {
    # name: (chords as MIDI notes, bpm, options)
    "light_1": ([[60, 64, 67], [67, 71, 74], [69, 72, 76], [65, 69, 72]], 104, dict(bright=1.0)),               # C G Am F
    "light_2": ([[62, 66, 69], [69, 73, 76], [71, 74, 78], [67, 71, 74]], 112, dict(bright=1.2, pad_cut=2400)),  # D A Bm G
    "dark_1": ([[57, 60, 64], [53, 57, 60], [55, 59, 62], [52, 55, 59]], 72, dict(arp=False, beat=False, pad_cut=900)),  # Am F G Em
    "dark_2": ([[50, 53, 57], [46, 50, 53], [48, 51, 55], [45, 49, 52]], 80, dict(arp=True, beat=False, pad_cut=1100, bright=0.4)),
    "neutral_1": ([[57, 60, 64, 67], [53, 57, 60, 64], [48, 52, 55, 59], [55, 59, 62, 65]], 96, dict(bright=0.7)),  # Am7 Fmaj7 Cmaj7 G7
    "neutral_2": ([[52, 55, 59, 62], [48, 52, 55, 59], [55, 59, 62, 66], [50, 54, 57, 60]], 100, dict(bright=0.8, pad_cut=1500)),
}


PROGS = {  # roman-ish progressions as semitone roots + chord quality (M=maj7, m=min7, D=dom7, t=triad)
    "major": [[(0, "M"), (9, "m"), (2, "m"), (7, "D")], [(0, "t"), (7, "t"), (9, "m"), (5, "M")],
              [(5, "M"), (4, "m"), (2, "m"), (7, "D")], [(0, "M"), (5, "M"), (2, "m"), (7, "t")],
              [(0, "t"), (4, "m"), (5, "M"), (7, "D")], [(9, "m"), (5, "M"), (0, "t"), (7, "t")]],
    "minor": [[(0, "m"), (8, "M"), (3, "M"), (10, "t")], [(0, "m"), (5, "m"), (8, "M"), (7, "t")],
              [(0, "m"), (10, "t"), (8, "M"), (7, "D")], [(0, "m"), (3, "M"), (5, "m"), (0, "m")]],
}
QUAL = {"M": [0, 4, 7, 11], "m": [0, 3, 7, 10], "D": [0, 4, 7, 10], "t": [0, 4, 7]}


def post_track(post_dir):
    """A fresh bed for one post: key, progression, tempo and style come from the post id,
    so every reel gets its own music (12/20 user request)."""
    import hashlib
    import json
    post = json.load(open(os.path.join(post_dir, "post.json"), encoding="utf-8"))
    if post.get("music") == "none":
        print("music: none (voice only)")
        return None
    pid = os.path.basename(os.path.normpath(post_dir))
    rng = np.random.RandomState(int(hashlib.md5(pid.encode()).hexdigest()[:8], 16))
    mood = post.get("mood", "neutral")
    scale = "minor" if mood == "dark" else "major" if mood == "light" else ["major", "minor"][rng.randint(2)]
    prog = PROGS[scale][rng.randint(len(PROGS[scale]))]
    root = 55 + rng.randint(9)  # G3..D#4
    chords = []
    for r, q in prog:
        notes = [root + r + i for i in QUAL[q]]
        while notes[0] > 62:
            notes = [n - 12 for n in notes]
        chords.append(notes)
    style = ["lofi", "explainer"][rng.randint(2)]
    bpm = int(rng.randint(80, 96) if style == "lofi" else rng.randint(104, 124))
    if mood == "dark":
        bpm -= 10
    x = compose2(chords, bpm, style, dur=40.0, seed=rng.randint(10000))
    out = os.path.join(post_dir, "music.mp3")
    write_mp3(x, out)
    print(f"music: {style} {scale} root={root} bpm={bpm} -> {out}")
    return out


def write_mp3(x, mp3):
    stereo = np.stack([x, np.roll(x, 300)], axis=1)
    wav = mp3[:-4] + ".wav"
    with wave.open(wav, "wb") as w:
        w.setnchannels(2)
        w.setsampwidth(2)
        w.setframerate(SR)
        w.writeframes((stereo * 32767).astype("<i2").tobytes())
    subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-i", wav, "-b:a", "160k", mp3], check=True)
    os.remove(wav)


def main():
    import sys
    if "--post" in sys.argv:
        post_track(sys.argv[sys.argv.index("--post") + 1])
        return
    # v1 tracks live in assets/music/old (kept for re-renders); the picker only reads v2.
    import sys
    os.makedirs(OUT, exist_ok=True)
    if "--v1" in sys.argv:
        jobs = [(n, lambda c=c, b=b, o=o, i=i: compose(c, b, seed=i, **o)) for i, (n, (c, b, o)) in enumerate(TRACKS.items())]
    else:
        jobs = [(n, lambda c=c, b=b, st=st, i=i: compose2(c, b, st, seed=10 + i)) for i, (n, (c, b, st)) in enumerate(TRACKS2.items())]
    for name, fn in jobs:
        x = fn()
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
