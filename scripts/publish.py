#!/usr/bin/env python3
"""Publish a rendered post folder to Instagram as a carousel.

usage: python3 scripts/publish.py posts/<id> [posts/<id2> ...] --ref <commit-sha> [--gap-min 10] [--dry-run]

Several post folders are published one after another, --gap-min minutes apart, so
the feed is not flooded with posts at the same minute.

Images must already be pushed to GitHub: Instagram downloads each slide from
https://raw.githubusercontent.com/<repo>/<ref>/<post-dir>/cardNN.jpg
Pass a commit SHA as --ref so the URLs never change underneath Instagram.

No token lives in this repo: in the cloud environment the network proxy adds
the Authorization header for graph.facebook.com. Elsewhere, set IG_TOKEN.
"""
import argparse
import json
import os
import sys
import time
import urllib.error
import urllib.parse
import urllib.request

CONFIG = json.load(open(os.path.join(os.path.dirname(__file__), "..", "config.json")))
API = f"https://graph.facebook.com/{CONFIG['graph_version']}"
IG = CONFIG["ig_user_id"]


def call(method, path, **params):
    if os.environ.get("IG_TOKEN"):
        params["access_token"] = os.environ["IG_TOKEN"]
    data = urllib.parse.urlencode(params).encode()
    url = f"{API}/{path}"
    if method == "GET":
        url += "?" + data.decode()
        data = None
    req = urllib.request.Request(url, data=data, method=method)
    try:
        with urllib.request.urlopen(req, timeout=60) as r:
            return json.load(r)
    except urllib.error.HTTPError as e:
        sys.exit(f"API error {e.code} on {path}: {e.read().decode()}")


def wait_ready(cid, label):
    for _ in range(40):
        st = call("GET", cid, fields="status_code,status")
        code = st.get("status_code")
        if code == "FINISHED":
            return
        if code in ("ERROR", "EXPIRED"):
            sys.exit(f"{label} failed: {st}")
        time.sleep(3)
    sys.exit(f"{label} not ready in time")


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("post_dirs", nargs="+")
    ap.add_argument("--ref", required=True, help="git commit SHA that contains the images")
    ap.add_argument("--gap-min", type=float, default=10, help="minutes between posts")
    ap.add_argument("--dry-run", action="store_true")
    a = ap.parse_args()
    failed = []
    for n, d in enumerate(a.post_dirs):
        if n and not a.dry_run:
            print(f"waiting {a.gap_min} min before next post", flush=True)
            time.sleep(a.gap_min * 60)
        try:
            publish_one(d.rstrip("/"), a)
        except SystemExit as e:  # keep going with the other posts
            print(f"FAILED {d}: {e}", flush=True)
            failed.append(d)
    if failed:
        sys.exit(f"failed: {failed}")


def publish_one(d, a):
    post = json.load(open(os.path.join(d, "post.json"), encoding="utf-8"))
    slides = json.load(open(os.path.join(d, "slides.json")))
    if os.path.exists(os.path.join(d, "published.json")):
        sys.exit(f"{d} was already published: {open(os.path.join(d, 'published.json')).read()}")
    rel = os.path.relpath(os.path.abspath(d), os.path.abspath(os.path.join(os.path.dirname(__file__), "..")))
    urls = [f"https://raw.githubusercontent.com/{CONFIG['repo']}/{a.ref}/{rel}/{s}" for s in slides]

    for u in urls:  # Instagram fails with an unhelpful error if a URL is not reachable
        with urllib.request.urlopen(urllib.request.Request(u, method="HEAD"), timeout=30) as r:
            if r.status != 200:
                sys.exit(f"image not reachable: {u}")
    print(f"{len(urls)} images reachable")
    if a.dry_run:
        print("\n".join(urls))
        print("--- caption ---\n" + post["caption"])
        return

    children = []
    for i, u in enumerate(urls, 1):
        c = call("POST", f"{IG}/media", image_url=u, is_carousel_item="true")["id"]
        wait_ready(c, f"slide {i}")
        children.append(c)
        print(f"slide {i} uploaded")
    carousel = call("POST", f"{IG}/media", media_type="CAROUSEL", children=",".join(children), caption=post["caption"])["id"]
    wait_ready(carousel, "carousel")
    media_id = call("POST", f"{IG}/media_publish", creation_id=carousel)["id"]
    link = call("GET", media_id, fields="permalink").get("permalink")
    rec = {"media_id": media_id, "permalink": link, "published_at": time.strftime("%Y-%m-%dT%H:%M:%S%z")}
    json.dump(rec, open(os.path.join(d, "published.json"), "w"), indent=1)
    print("PUBLISHED", d, json.dumps(rec, ensure_ascii=False), flush=True)


if __name__ == "__main__":
    main()
