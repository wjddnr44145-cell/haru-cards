#!/usr/bin/env python3
"""Print the plain-text body of a Naver News article (n.news.naver.com/article/...)."""
import html
import re
import sys
import urllib.request

UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/124 Safari/537.36"


def fetch(url):
    req = urllib.request.Request(url, headers={"User-Agent": UA})
    t = urllib.request.urlopen(req, timeout=20).read().decode("utf-8", errors="replace")
    title = re.search(r'<h2[^>]*id="title_area"[^>]*>(.*?)</h2>', t, re.S)
    body = re.search(r'<article[^>]*id="dic_area"[^>]*>(.*?)</article>', t, re.S)
    date = re.search(r'data-date-time="([^"]+)"', t)
    clean = lambda s: html.unescape(re.sub(r"<br\s*/?>", "\n", re.sub(r"<(?!br)[^>]+>", "", s or ""))).strip()
    out = []
    if title:
        out.append("# " + clean(title.group(1)))
    if date:
        out.append("(" + date.group(1) + ")")
    if body:
        b = re.sub(r"<(script|style|em class=\"img_desc\")[^>]*>.*?</\1>", "", body.group(1), flags=re.S)
        out.append(re.sub(r"\n\s*\n+", "\n", clean(b)))
    return "\n".join(out)


if __name__ == "__main__":
    for u in sys.argv[1:]:
        print(fetch(u)[:4000])
        print("\n" + "-" * 40)
