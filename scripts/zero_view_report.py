#!/usr/bin/env python3
"""List posts that are at least N days old and still have 0 views (read-only).

usage: python3 scripts/zero_view_report.py [--days 7] [--json]

Reads every post of the account with its `views` insight. Prints the ones older
than --days with views == 0. Nothing is changed or deleted here.
"""
import argparse
import datetime as dt
import json
import os
import urllib.error
import urllib.parse
import urllib.request

CONFIG = json.load(open(os.path.join(os.path.dirname(__file__), "..", "config.json")))
API = f"https://graph.facebook.com/{CONFIG['graph_version']}"
IG = CONFIG["ig_user_id"]


def get(path, **params):
    url = f"{API}/{path}?" + urllib.parse.urlencode(params)
    try:
        return json.load(urllib.request.urlopen(url, timeout=60))
    except urllib.error.HTTPError as e:
        return {"error": e.read().decode()}


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--days", type=int, default=7)
    ap.add_argument("--json", action="store_true")
    a = ap.parse_args()
    now = dt.datetime.now(dt.timezone.utc)
    out, after = [], None
    while True:
        params = {"fields": "id,timestamp,media_type,media_product_type,permalink,caption", "limit": 50}
        if after:
            params["after"] = after
        page = get(f"{IG}/media", **params)
        for m in page.get("data", []):
            ts = dt.datetime.strptime(m["timestamp"], "%Y-%m-%dT%H:%M:%S%z")
            age = (now - ts).days
            ins = get(f"{m['id']}/insights", metric="views")
            views = None if "error" in ins else ins["data"][0]["values"][0]["value"]
            out.append({"id": m["id"], "age_days": age, "views": views, "type": m.get("media_product_type"),
                        "permalink": m.get("permalink"), "title": (m.get("caption") or "").split("\n")[0][:40]})
        after = page.get("paging", {}).get("cursors", {}).get("after") if page.get("paging", {}).get("next") else None
        if not after:
            break
    hits = [r for r in out if r["age_days"] >= a.days and r["views"] == 0]
    if a.json:
        print(json.dumps(hits, ensure_ascii=False, indent=1))
    else:
        for r in out:
            flag = "  <-- 삭제 대상" if r in hits else ""
            print(f"{r['age_days']:>3}일  조회 {r['views']!s:>4}  {r['type'] or '':<8} {r['title']}{flag}")
        print(f"\n{a.days}일 이상 지났고 조회 0인 게시물: {len(hits)}개")


if __name__ == "__main__":
    main()
