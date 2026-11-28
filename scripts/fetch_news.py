#!/usr/bin/env python3
"""Collect today's most-read / most-covered Korean headlines.

Sources
- Naver News "많이 본 뉴스" ranking (rank 1-3 of every press office)
- Google News Korea top-stories RSS

Output: JSON list of candidates on stdout (or --out FILE), each with
title, url, press, sources, and a simple popularity score. Stories that appear
in both sources or across several press offices score higher.
"""
import argparse
import html
import json
import re
import sys
import urllib.request
from collections import defaultdict

UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124 Safari/537.36"
NAVER_URL = "https://news.naver.com/main/ranking/popularDay.naver"
GOOGLE_URL = "https://news.google.com/rss?hl=ko&gl=KR&ceid=KR:ko"


def get(url):
    req = urllib.request.Request(url, headers={"User-Agent": UA})
    with urllib.request.urlopen(req, timeout=20) as r:
        raw = r.read()
        ctype = r.headers.get("Content-Type", "")
    m = re.search(r"charset=([\w-]+)", ctype)
    enc = m.group(1) if m else "utf-8"
    if enc.lower() in ("euc-kr", "ks_c_5601-1987"):
        enc = "cp949"
    return raw.decode(enc, errors="replace")


def naver():
    t = get(NAVER_URL)
    out = []
    for box in re.split(r'<div class="rankingnews_box">', t)[1:]:
        pm = re.search(r'<strong class="rankingnews_name">(.*?)</strong>', box)
        press = html.unescape(pm.group(1)).strip() if pm else ""
        for li in re.findall(r"<li>(.*?)</li>", box, re.S):
            rm = re.search(r'list_ranking_num">(\d+)', li)
            am = re.search(r'<a href="([^"]+)" class="list_title[^"]*"[^>]*>(.*?)</a>', li, re.S)
            if not (rm and am):
                continue
            rank = int(rm.group(1))
            if rank > 3:
                continue
            out.append({
                "title": html.unescape(re.sub(r"<.*?>", "", am.group(2))).strip(),
                "url": am.group(1).split("?")[0],
                "press": press,
                "source": "naver",
                "rank": rank,
            })
    return out


def google():
    t = get(GOOGLE_URL)
    out = []
    for i, item in enumerate(re.findall(r"<item>(.*?)</item>", t, re.S)):
        title = html.unescape(re.search(r"<title>(.*?)</title>", item, re.S).group(1))
        link = re.search(r"<link>(.*?)</link>", item, re.S).group(1).strip()
        press = ""
        if " - " in title:
            title, press = title.rsplit(" - ", 1)
        # number of related articles bundled in the description = how widely covered
        desc = html.unescape(re.search(r"<description>(.*?)</description>", item, re.S).group(1))
        related = len(re.findall(r"<li>", desc))
        out.append({
            "title": title.strip(),
            "url": link,
            "press": press.strip(),
            "source": "google",
            "rank": i + 1,
            "related": related,
        })
    return out


def tokens(s):
    s = re.sub(r"\[.*?\]|[^\w가-힣 ]", " ", s)
    return {w for w in s.split() if len(w) >= 2}


def cluster(items):
    """Group headlines about the same story by word overlap."""
    groups = []
    for it in items:
        tk = tokens(it["title"])
        best = None
        for g in groups:
            inter = len(tk & g["tokens"])
            if inter >= 2 and inter / max(1, min(len(tk), len(g["tokens"]))) >= 0.34:
                best = g
                break
        if best:
            best["items"].append(it)
            best["tokens"] |= tk
        else:
            groups.append({"tokens": set(tk), "items": [it]})
    res = []
    for g in groups:
        srcs = {i["source"] for i in g["items"]}
        press = {i["press"] for i in g["items"]}
        score = 0.0
        for i in g["items"]:
            if i["source"] == "naver":
                score += {1: 3, 2: 2, 3: 1.5}[i["rank"]]
            else:
                score += max(0.5, 4 - i["rank"] * 0.1) + 0.5 * i.get("related", 0)
        score += 3 * (len(srcs) - 1) + 0.5 * (len(press) - 1)
        lead = sorted(g["items"], key=lambda i: (i["source"] != "naver", i["rank"]))[0]
        res.append({
            "title": lead["title"],
            "url": lead["url"],
            "press": lead["press"],
            "score": round(score, 1),
            "sources": sorted(srcs),
            "headlines": [f'{i["title"]} ({i["press"]})' for i in g["items"]][:6],
            "urls": [i["url"] for i in g["items"] if "n.news.naver.com" in i["url"]][:3],
        })
    res.sort(key=lambda r: -r["score"])
    return res


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--out")
    ap.add_argument("--top", type=int, default=30)
    a = ap.parse_args()
    items = []
    for fn in (naver, google):
        try:
            items += fn()
        except Exception as e:  # one source down should not stop the run
            print(f"[warn] {fn.__name__}: {e}", file=sys.stderr)
    if not items:
        sys.exit("no news fetched from any source")
    res = cluster(items)[: a.top]
    data = json.dumps(res, ensure_ascii=False, indent=1)
    if a.out:
        open(a.out, "w", encoding="utf-8").write(data)
    else:
        print(data)


if __name__ == "__main__":
    main()
