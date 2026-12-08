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


def call(method, path, soft=False, **params):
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
        msg = f"API error {e.code} on {path}: {e.read().decode()}"
        if soft:
            raise RuntimeError(msg)
        sys.exit(msg)


def wait_ready(cid, label, tries=40, every=3):
    for _ in range(tries):
        st = call("GET", cid, fields="status_code,status")
        code = st.get("status_code")
        if code == "FINISHED":
            return
        if code in ("ERROR", "EXPIRED"):
            sys.exit(f"{label} failed: {st}")
        time.sleep(every)
    sys.exit(f"{label} not ready in time")


def publish_container(cid, label):
    """media_publish with retries while Instagram still answers 'media not ready' (code 9007 / 2207027)."""
    for attempt in range(8):
        try:
            return call("POST", f"{IG}/media_publish", creation_id=cid, soft=True)
        except RuntimeError as e:
            if "2207027" in str(e) or '"code":9007' in str(e):
                print(f"{label}: media not ready yet, retry in 20s ({attempt + 1}/8)", flush=True)
                time.sleep(20)
                continue
            raise
    raise RuntimeError(f"{label}: media still not ready after retries")


def reel_container(d, a, rel, post, to_feed=False):
    """Create (not publish) the reel container for reel.mp4. For carousel posts share_to_feed=false
    keeps the profile grid to one entry per issue; reel-only posts (format "reel") go to the grid."""
    base = f"https://raw.githubusercontent.com/{CONFIG['repo']}/{a.ref}/{rel}"
    extra = {"cover_url": f"{base}/reel_cover.jpg"} if os.path.exists(os.path.join(d, "reel_cover.jpg")) else {}
    rc = call("POST", f"{IG}/media", media_type="REELS", video_url=f"{base}/reel.mp4", caption=post["caption"],
              share_to_feed="true" if to_feed else "false", soft=True, **extra)["id"]
    wait_ready(rc, "reel", tries=60, every=5)
    return rc


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("post_dirs", nargs="+")
    ap.add_argument("--ref", required=True, help="git commit SHA that contains the images")
    ap.add_argument("--gap-min", type=float, default=10, help="minutes between posts")
    ap.add_argument("--dry-run", action="store_true")
    ap.add_argument("--no-story", action="store_true", help="skip the story teaser")
    ap.add_argument("--no-reel", action="store_true", help="skip the reel")
    ap.add_argument("--step-gap-min", type=float, default=3,
                    help="minutes to wait between the post, its story and its reel")
    ap.add_argument("--validate", action="store_true",
                    help="full rehearsal: Instagram downloads every image and builds the carousel and story "
                         "containers, but nothing is published (unpublished containers expire after 24h)")
    a = ap.parse_args()
    failed = []
    for n, d in enumerate(a.post_dirs):
        if n and not (a.dry_run or a.validate):
            print(f"waiting {a.gap_min} min before next post", flush=True)
            time.sleep(a.gap_min * 60)
        try:
            publish_one(d.rstrip("/"), a)
        except SystemExit as e:  # keep going with the other posts, unless Instagram blocked us
            print(f"FAILED {d}: {e}", flush=True)
            failed.append(d)
            if "STOP:" in str(e) or "2207051" in str(e) or '"code":4' in str(e):
                print("Instagram action block / rate limit: stopping the remaining posts", flush=True)
                break
    if failed:
        sys.exit(f"failed: {failed}")


def publish_one(d, a):
    post = json.load(open(os.path.join(d, "post.json"), encoding="utf-8"))
    slides = json.load(open(os.path.join(d, "slides.json")))
    if os.path.exists(os.path.join(d, "published.json")):
        sys.exit(f"{d} was already published: {open(os.path.join(d, 'published.json')).read()}")
    rel = os.path.relpath(os.path.abspath(d), os.path.abspath(os.path.join(os.path.dirname(__file__), "..")))
    urls = [f"https://raw.githubusercontent.com/{CONFIG['repo']}/{a.ref}/{rel}/{s}" for s in slides]

    check = urls + [f"https://raw.githubusercontent.com/{CONFIG['repo']}/{a.ref}/{rel}/{f}"
                    for f in ("story.jpg", "reel.mp4", "reel_cover.jpg") if os.path.exists(os.path.join(d, f))]
    for u in check:  # Instagram fails with an unhelpful error if a URL is not reachable
        with urllib.request.urlopen(urllib.request.Request(u, method="HEAD"), timeout=30) as r:
            if r.status != 200:
                sys.exit(f"image not reachable: {u}")
    print(f"{len(check)} files reachable ({len(urls)} cards + story/reel)")
    if post.get("format") == "reel":
        return publish_reel_only(d, a, rel, post)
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
    if a.validate:
        print(f"VALIDATED carousel container {carousel} ({len(children)} slides) — not published", flush=True)
        if os.path.exists(os.path.join(d, "story.jpg")) and not a.no_story:
            story_url = f"https://raw.githubusercontent.com/{CONFIG['repo']}/{a.ref}/{rel}/story.jpg"
            sc = call("POST", f"{IG}/media", media_type="STORIES", image_url=story_url)["id"]
            wait_ready(sc, "story")
            print(f"VALIDATED story container {sc} — not published", flush=True)
        if os.path.exists(os.path.join(d, "reel.mp4")) and not a.no_reel:
            print(f"VALIDATED reel container {reel_container(d, a, rel, post)} — not published", flush=True)
        lim = call("GET", f"{IG}/content_publishing_limit", fields="config,quota_usage")
        print(f"publishing quota: {json.dumps(lim.get('data'))}", flush=True)
        return
    publish_warning = None
    try:
        media_id = publish_container(carousel, "post")["id"]
    except RuntimeError as e:
        # Instagram sometimes answers an error (e.g. 403 code 4 "action blocked") although the
        # post went live. Check the newest post before calling it a failure, so we never re-post.
        latest = call("GET", f"{IG}/media", fields="id,caption", limit=1).get("data", [])
        if latest and (latest[0].get("caption") or "").strip() == post["caption"].strip():
            media_id = latest[0]["id"]
            print(f"publish answered an error but the post is live (continuing): {e}", flush=True)
            publish_warning = str(e)
        else:
            sys.exit(str(e))
        # Observed 4/4 times: carousel media_publish answers 403 code 4 / 2207051 although the
        # carousel goes live, while stories and reels publish cleanly. So once the post is
        # confirmed live we treat it as a warning and carry on with story, reel and next posts.
    link = call("GET", media_id, fields="permalink").get("permalink")
    rec = {"media_id": media_id, "permalink": link, "published_at": time.strftime("%Y-%m-%dT%H:%M:%S%z")}
    if publish_warning:
        rec["publish_warning"] = publish_warning
    print(f"post published {link}", flush=True)

    # First comment from the account itself (post.json "first_comment"): a short question that
    # invites replies. A failed comment never fails the post.
    if post.get("first_comment"):
        try:
            rec["comment_id"] = call("POST", f"{media_id}/comments", message=post["first_comment"], soft=True)["id"]
            print("first comment posted", flush=True)
        except (KeyError, RuntimeError) as e:
            rec["comment_error"] = str(e)
            print(f"first comment FAILED (post is fine): {e}", flush=True)

    # Story teaser for the post (story.jpg from render.cjs). A failed story never fails the post.
    if os.path.exists(os.path.join(d, "story.jpg")) and not a.no_story:
        print(f"waiting {a.step_gap_min} min before the story", flush=True)
        time.sleep(a.step_gap_min * 60)
        try:
            story_url = f"https://raw.githubusercontent.com/{CONFIG['repo']}/{a.ref}/{rel}/story.jpg"
            sc = call("POST", f"{IG}/media", media_type="STORIES", image_url=story_url, soft=True)["id"]
            wait_ready(sc, "story")
            rec["story_id"] = publish_container(sc, "story")["id"]
            print("story published", flush=True)
        except (SystemExit, KeyError, RuntimeError) as e:
            rec["story_error"] = str(e)
            print(f"story FAILED (post is fine): {e}", flush=True)
    # Reel of the same cards (reel.mp4 from render.cjs). A failed reel never fails the post.
    if os.path.exists(os.path.join(d, "reel.mp4")) and not a.no_reel:
        print(f"waiting {a.step_gap_min} min before the reel", flush=True)
        time.sleep(a.step_gap_min * 60)
        try:
            rc = reel_container(d, a, rel, post)
            rec["reel_id"] = publish_container(rc, "reel")["id"]
            rec["reel_permalink"] = call("GET", rec["reel_id"], fields="permalink").get("permalink")
            print(f"reel published {rec['reel_permalink']}", flush=True)
            reel_msg = post.get("reel_comment") or post.get("first_comment")
            if reel_msg:
                try:
                    rec["reel_comment_id"] = call("POST", f"{rec['reel_id']}/comments", message=reel_msg, soft=True)["id"]
                    print("reel comment posted", flush=True)
                except (KeyError, RuntimeError) as ce:
                    rec["reel_comment_error"] = str(ce)
        except (SystemExit, KeyError, RuntimeError) as e:
            rec["reel_error"] = str(e)
            print(f"reel FAILED (post is fine): {e}", flush=True)
    json.dump(rec, open(os.path.join(d, "published.json"), "w"), indent=1)
    print("PUBLISHED", d, json.dumps(rec, ensure_ascii=False), flush=True)


def publish_reel_only(d, a, rel, post):
    """format "reel": the 10-second motion reel is the post (shown on the grid), then the story.
    No carousel. The reel failing is a failed post."""
    if not os.path.exists(os.path.join(d, "reel.mp4")):
        sys.exit(f"{d}: format reel but no reel.mp4")
    if a.dry_run:
        print("--- caption ---\n" + post["caption"])
        return
    if a.validate:
        print(f"VALIDATED reel container {reel_container(d, a, rel, post, to_feed=True)} — not published", flush=True)
        return
    try:
        rc = reel_container(d, a, rel, post, to_feed=True)
        media_id = publish_container(rc, "reel")["id"]
    except RuntimeError as e:
        latest = call("GET", f"{IG}/media", fields="id,caption,media_product_type", limit=1).get("data", [])
        if latest and (latest[0].get("caption") or "").strip() == post["caption"].strip():
            media_id = latest[0]["id"]
            print(f"reel publish answered an error but the reel is live (continuing): {e}", flush=True)
        else:
            sys.exit(str(e))
    link = call("GET", media_id, fields="permalink").get("permalink")
    rec = {"format": "reel", "media_id": media_id, "reel_id": media_id, "permalink": link, "reel_permalink": link,
           "published_at": time.strftime("%Y-%m-%dT%H:%M:%S%z")}
    print(f"reel published {link}", flush=True)
    msg = post.get("reel_comment") or post.get("first_comment")
    if msg:
        try:
            rec["comment_id"] = call("POST", f"{media_id}/comments", message=msg, soft=True)["id"]
            print("first comment posted", flush=True)
        except (KeyError, RuntimeError) as e:
            rec["comment_error"] = str(e)
    if os.path.exists(os.path.join(d, "story.jpg")) and not a.no_story:
        print(f"waiting {a.step_gap_min} min before the story", flush=True)
        time.sleep(a.step_gap_min * 60)
        try:
            story_url = f"https://raw.githubusercontent.com/{CONFIG['repo']}/{a.ref}/{rel}/story.jpg"
            sc = call("POST", f"{IG}/media", media_type="STORIES", image_url=story_url, soft=True)["id"]
            wait_ready(sc, "story")
            rec["story_id"] = publish_container(sc, "story")["id"]
            print("story published", flush=True)
        except (SystemExit, KeyError, RuntimeError) as e:
            rec["story_error"] = str(e)
            print(f"story FAILED (reel is fine): {e}", flush=True)
    json.dump(rec, open(os.path.join(d, "published.json"), "w"), indent=1)
    print("PUBLISHED", d, json.dumps(rec, ensure_ascii=False), flush=True)


if __name__ == "__main__":
    main()
