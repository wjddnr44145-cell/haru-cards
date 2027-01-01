#!/usr/bin/env python3
"""Make Korean narration clips for a post's reel (edge-tts, Microsoft neural voices).

usage: python3 scripts/make_voice.py posts/<id> [--voice ko-KR-SunHiNeural] [--rate +12%]

Reads post.json -> reel.voice: a list of 5 short spoken lines, in order
  [0] question + hook (scene 1), [1..3] the three beats, [4] money line (scene 3).
Writes posts/<id>/voice_0.mp3 .. voice_4.mp3. render.cjs picks them up, times the
scenes to the clips and lays the music quietly under the voice.
If reel.voice is missing, nothing is written and the reel stays music-only.
"""
import argparse
import asyncio
import json
import os
import subprocess
import sys


def ensure_edge_tts():
    try:
        import edge_tts  # noqa: F401
    except ImportError:
        subprocess.run([sys.executable, "-m", "pip", "install", "-q", "edge-tts"], check=True)


async def synth(text, voice, rate, out):
    import edge_tts
    proxy = os.environ.get("HTTPS_PROXY") or os.environ.get("https_proxy")  # aiohttp ignores env proxies
    await edge_tts.Communicate(text, voice, rate=rate, proxy=proxy).save(out)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("post_dir")
    ap.add_argument("--voice", default="ko-KR-SunHiNeural")
    ap.add_argument("--rate", default="+20%")  # 12/30: back from +30% (reach collapsed after the change)
    a = ap.parse_args()
    post = json.load(open(os.path.join(a.post_dir, "post.json"), encoding="utf-8"))
    lines = (post.get("reel") or {}).get("voice") or []
    for f in os.listdir(a.post_dir):
        if f.startswith("voice_") and f.endswith(".mp3"):
            os.remove(os.path.join(a.post_dir, f))
    if not lines:
        print("no reel.voice -> music-only reel")
        return
    if len(lines) != 5:
        sys.exit("reel.voice must have 5 lines: [scene1, beat1, beat2, beat3, money]")
    ensure_edge_tts()
    voice = post.get("reel", {}).get("voice_name", a.voice)
    # 1/1: spoken share ask at the very end (shares = 0 on every reel so far).
    # reel.voice_cta overrides; "" turns it off.
    cta = (post.get("reel") or {}).get("voice_cta")
    if cta is None and post.get("share_to"):
        cta = f"{post['share_to']}에게 보내 주세요."
    if cta:
        lines = list(lines) + [cta]
    for i, t in enumerate(lines):
        out = os.path.join(a.post_dir, f"voice_{i}.mp3")
        for attempt in range(3):
            try:
                asyncio.run(synth(t, voice, a.rate, out))
                break
            except Exception as e:  # network hiccup: retry, then fail loudly
                if attempt == 2:
                    sys.exit(f"tts failed: {e}")
        # cut lead/trail silence and squeeze long pauses so the reel stays tight
        tmp = out + ".tmp.mp3"
        subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-i", out, "-af",
                        "silenceremove=start_periods=1:start_threshold=-40dB:stop_periods=-1:stop_duration=0.22:stop_threshold=-40dB",
                        "-b:a", "128k", tmp], check=True)
        os.replace(tmp, out)
        print("wrote", out)


if __name__ == "__main__":
    main()
