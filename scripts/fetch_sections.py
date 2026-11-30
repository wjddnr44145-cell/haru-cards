#!/usr/bin/env python3
"""Top issues per news category from Naver News section headlines.

usage: python3 scripts/fetch_sections.py [--out work/sections.json] [--top 6]

For each category (politics, economy, society, world, IT) this lists the section's
headline story clusters with:
  related  – number of articles in Naver's cluster (how big the issue is)
  cluster_time – when Naver opened the cluster (KST, "YYYY-MM-DD HH:MM"),
                 i.e. roughly when the issue broke
plus title, lede, press, url. Sorted by `related`, biggest first.
"""
import argparse
import html
import json
import re
import sys
import urllib.request

UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/124 Safari/537.36"
SECTIONS = {
    "politics": ("정치", 100),
    "economy": ("경제", 101),
    "society": ("사회", 102),
    "world": ("세계", 104),
    "tech": ("IT·과학", 105),
    "life": ("생활·문화", 103),
}


def get(url):
    req = urllib.request.Request(url, headers={"User-Agent": UA})
    return urllib.request.urlopen(req, timeout=20).read().decode("utf-8", "replace")


def clean(s):
    return html.unescape(re.sub(r"<[^>]+>", "", s or "")).strip()


def section(code):
    t = get(f"https://news.naver.com/section/{code}")
    out = []
    for li in re.findall(r'<li class="sa_item _SECTION_HEADLINE">(.*?)</li>', t, re.S):
        a = re.search(r'<a href="([^"]+)" class="sa_text_title[^"]*"[^>]*>\s*<strong class="sa_text_strong">(.*?)</strong>', li, re.S)
        if not a:
            continue
        num = re.search(r'sa_text_cluster_num">(\d+)', li)
        cid = re.search(r"cluster_id&quot;:&quot;c_(\d{12})", li)
        ct = cid.group(1) if cid else ""
        out.append({
            "title": clean(a.group(2)),
            "url": a.group(1).replace("/mnews/article/", "/article/"),
            "press": clean((re.search(r'sa_text_press">(.*?)</div>', li) or [None, ""])[1]),
            "lede": clean((re.search(r'sa_text_lede">(.*?)</div>', li, re.S) or [None, ""])[1])[:160],
            "related": int(num.group(1)) if num else 1,
            "cluster_time": f"{ct[:4]}-{ct[4:6]}-{ct[6:8]} {ct[8:10]}:{ct[10:12]}" if ct else "",
        })
    out.sort(key=lambda x: -x["related"])
    return out


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--out")
    ap.add_argument("--top", type=int, default=6)
    a = ap.parse_args()
    res = {}
    for key, (name, code) in SECTIONS.items():
        try:
            res[key] = {"name": name, "issues": section(code)[: a.top]}
        except Exception as e:
            print(f"[warn] {name}: {e}", file=sys.stderr)
    if not res:
        sys.exit("no sections fetched")
    data = json.dumps(res, ensure_ascii=False, indent=1)
    if a.out:
        open(a.out, "w", encoding="utf-8").write(data)
    else:
        print(data)


if __name__ == "__main__":
    main()
