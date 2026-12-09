#!/usr/bin/env python3
"""Self-review: pull Instagram insights for our recent posts and print a compact report.

usage: python3 scripts/review.py [--days 7] [--save]

For every posts/<id>/published.json from the last N days it reads the reel/carousel insights
(views, reach, likes, comments, saves, shares, average reel watch time) and joins them with
post.json fields (cover title, reel hook/question, format, share_to, table) so patterns are visible.
--save appends one snapshot line per post to logs/insights.jsonl (kept in git) for later comparison.
Read-only on Instagram: it never posts or deletes anything.
"""
import argparse, datetime, glob, json, os, sys

sys.path.insert(0, os.path.dirname(__file__))
from publish import call  # noqa: E402

ROOT = os.path.join(os.path.dirname(__file__), "..")
METRICS = "views,reach,likes,comments,saved,shares,total_interactions"


def insights(mid, reel):
    out = {}
    met = METRICS + (",ig_reels_avg_watch_time" if reel else "")
    r = call("GET", f"{mid}/insights", soft=True, metric=met)
    if not isinstance(r, dict) or "data" not in r:  # e.g. not enough viewers yet
        r = call("GET", f"{mid}/insights", soft=True, metric=METRICS)
    for d in (r or {}).get("data", []):
        v = d["values"][0]["value"] if d.get("values") else d.get("total_value", {}).get("value")
        out[d["name"]] = v
    if "ig_reels_avg_watch_time" in out and out["ig_reels_avg_watch_time"] is not None:
        out["avg_watch_s"] = round(out.pop("ig_reels_avg_watch_time") / 1000, 1)
    return out


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--days", type=int, default=7)
    ap.add_argument("--save", action="store_true")
    a = ap.parse_args()
    cut = (datetime.datetime.utcnow() + datetime.timedelta(hours=9) - datetime.timedelta(days=a.days)).strftime("%Y%m%d")
    rows = []
    for pub in sorted(glob.glob(os.path.join(ROOT, "posts", "*", "published.json"))):
        pid = os.path.basename(os.path.dirname(pub))
        if pid[:8] < cut:
            continue
        p = json.load(open(pub))
        post = json.load(open(os.path.join(os.path.dirname(pub), "post.json")))
        reel = p.get("format") == "reel"
        mid = p.get("media_id")
        if not mid:
            continue
        m = insights(mid, reel)
        if not reel and p.get("reel_id"):
            rm = insights(p["reel_id"], True)
            m.update({f"reel_{k}": v for k, v in rm.items()})
        rows.append({
            "id": pid, "format": p.get("format", "carousel"), "at": p.get("published_at"),
            "title": post.get("cover", {}).get("title", "").replace("\n", " "),
            "question": (post.get("reel") or {}).get("question", ""),
            "hook": (post.get("reel") or {}).get("hook", "").replace("\n", " "),
            "share_to": post.get("share_to", ""), "table": any("table" in i for i in post.get("items", [])),
            "cover_photo": bool(post.get("cover", {}).get("bg") or post.get("cover", {}).get("photo")),
            **m,
        })
    keys = ["views", "reach", "likes", "comments", "saved", "shares", "avg_watch_s"]
    def cell(r, k):  # carousel posts: "feed/reel"
        a, b = r.get(k), r.get("reel_" + k)
        return f"{a if a is not None else '-'}/{b}" if b is not None and r["format"] != "reel" else str(a if a is not None else b if b is not None else "-")
    print("id | fmt | " + " | ".join(keys) + " | title   (carousel rows: feed/reel)")
    for r in rows:
        print(f"{r['id']} | {r['format'][:4]} | " + " | ".join(cell(r, k) for k in keys) + f" | {r['title'][:30]}")
    if rows:
        def avg(k):
            v = [(r.get(k) or 0) + (r.get("reel_" + k) or 0) if k != "avg_watch_s" else r.get(k, r.get("reel_" + k)) for r in rows]
            v = [x for x in v if isinstance(x, (int, float))]
            return round(sum(v) / len(v), 1) if v else "-"
        print("AVG (feed+reel) | " + " | ".join(f"{k}={avg(k)}" for k in keys))
    if a.save and rows:
        os.makedirs(os.path.join(ROOT, "logs"), exist_ok=True)
        now = datetime.datetime.utcnow().strftime("%Y-%m-%dT%H:%MZ")
        with open(os.path.join(ROOT, "logs", "insights.jsonl"), "a") as f:
            for r in rows:
                f.write(json.dumps({"snap": now, **r}, ensure_ascii=False) + "\n")


if __name__ == "__main__":
    main()
