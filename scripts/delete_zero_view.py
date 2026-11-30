#!/usr/bin/env python3
"""Delete posts that are at least 7 days old and still have 0 views.

usage: python3 scripts/delete_zero_view.py            # list only (safe default)
       python3 scripts/delete_zero_view.py --delete   # actually delete

Rules (fixed on purpose, not configurable from the command line):
- only media of @news___pick (config.json ig_user_id)
- at least 7 days old AND the `views` insight is exactly 0
  (a post whose views cannot be read is never deleted)
- at most 10 deletions per run
Every deletion is appended to logs/deleted.jsonl (id, date, caption, permalink).
"""
import datetime as dt
import json
import os
import sys
import urllib.error
import urllib.parse
import urllib.request

ROOT = os.path.join(os.path.dirname(__file__), "..")
CONFIG = json.load(open(os.path.join(ROOT, "config.json")))
API = f"https://graph.facebook.com/{CONFIG['graph_version']}"
IG = CONFIG["ig_user_id"]
MIN_DAYS, MAX_DELETE = 7, 10


def req(method, path, **params):
    url = f"{API}/{path}"
    data = urllib.parse.urlencode(params).encode() if params else None
    if method == "GET" and data:
        url, data = url + "?" + data.decode(), None
    try:
        return json.load(urllib.request.urlopen(urllib.request.Request(url, data=data, method=method), timeout=60))
    except urllib.error.HTTPError as e:
        return {"error": e.read().decode()}


def candidates():
    now = dt.datetime.now(dt.timezone.utc)
    out, after = [], None
    while True:
        p = {"fields": "id,timestamp,permalink,caption,media_product_type", "limit": 50}
        if after:
            p["after"] = after
        page = req("GET", f"{IG}/media", **p)
        for m in page.get("data", []):
            age = (now - dt.datetime.strptime(m["timestamp"], "%Y-%m-%dT%H:%M:%S%z")).days
            if age < MIN_DAYS:
                continue
            ins = req("GET", f"{m['id']}/insights", metric="views")
            if "error" in ins:
                continue  # unknown views -> never delete
            if ins["data"][0]["values"][0]["value"] == 0:
                out.append({**m, "age_days": age})
        nxt = page.get("paging", {})
        after = nxt.get("cursors", {}).get("after") if nxt.get("next") else None
        if not after:
            return out


def main():
    do_delete = "--delete" in sys.argv[1:]
    cands = candidates()[:MAX_DELETE]
    if not cands:
        print("삭제 대상 없음 (7일 이상 + 조회 0)")
        return
    os.makedirs(os.path.join(ROOT, "logs"), exist_ok=True)
    for m in cands:
        title = (m.get("caption") or "").split("\n")[0][:40]
        if not do_delete:
            print(f"[대상] {m['age_days']}일 · {title} · {m.get('permalink')}")
            continue
        r = req("DELETE", m["id"])
        ok = r.get("success") is True
        print(f"[{'삭제됨' if ok else '실패'}] {m['age_days']}일 · {title} · {m.get('permalink')} {'' if ok else r}")
        if ok:
            with open(os.path.join(ROOT, "logs", "deleted.jsonl"), "a", encoding="utf-8") as f:
                f.write(json.dumps({"deleted_at": dt.datetime.now().isoformat(), **m}, ensure_ascii=False) + "\n")


if __name__ == "__main__":
    main()
