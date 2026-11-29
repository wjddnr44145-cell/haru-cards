#!/usr/bin/env python3
"""Find a freely licensed photo of a person in the news via Wikidata + Wikimedia Commons.

usage: python3 scripts/fetch_photo.py "젠슨 황" posts/<id>/photo1.jpg [--any] [--qid Q305177]

1. Search Wikidata for the name (Korean, then English) and take its image (P18).
   Only people (P31=Q5) are accepted unless --any is given (companies, buildings).
   Pass --qid to skip the search when the name is ambiguous.
2. Read the licence template from the Commons file page. Only licences that allow
   commercial reuse are accepted: CC0 / public domain / CC BY / CC BY-SA / KOGL type 1.
3. Save a 1080px-wide JPEG to OUT and OUT.json with the credit line to print on the card.

Prints the credit line on success; exits 2 when no usable photo exists, so the caller
falls back to the AI background.

Uses only Wikidata's REST search, Special:EntityData and Commons page endpoints: the
MediaWiki action API (api.php) rate-limits this cloud's shared IP.
"""
import argparse
import io
import json
import re
import sys
import time
import urllib.error
import urllib.parse
import urllib.request

UA = "NewsCardBot/1.0 (card-news renderer; python-urllib)"
FREE = re.compile(r"^(youtube cc-by|cc-by(-sa)?-[\d.]+([-a-z]*)?|cc-zero|cc0|pd-[\w-]+|public domain|kogl[- _]?type[- _]?1|kogl-1)$", re.I)


def get(url, raw=False, final_url=False):
    """GET with retries: Wikimedia answers 429 when the shared egress IP is busy."""
    for wait in (0, 3, 8, 20):
        time.sleep(wait)
        try:
            req = urllib.request.Request(url, headers={"User-Agent": UA})
            with urllib.request.urlopen(req, timeout=60) as r:
                data = r.read()
                if final_url:
                    return r.geturl()
            return data if raw else json.loads(data)
        except urllib.error.HTTPError as e:
            if e.code != 429:
                raise
    raise RuntimeError(f"rate-limited by Wikimedia: {url}")


def search(name):
    # 1) exact Korean/English Wikipedia article title → item (cheap, rarely rate-limited)
    for wiki in ("kowiki", "enwiki"):
        try:
            url = get(f"https://www.wikidata.org/wiki/Special:ItemByTitle/{wiki}/" + urllib.parse.quote(name.replace(" ", "_")), final_url=True)
            m = re.search(r"/wiki/(Q\d+)", url)
            if m:
                return [m.group(1)]
        except (urllib.error.HTTPError, RuntimeError):
            pass
    # 2) label search
    for lang in ("ko", "en"):
        q = urllib.parse.urlencode({"q": name, "language": lang, "limit": 5})
        res = get(f"https://www.wikidata.org/w/rest.php/wikibase/v1/search/items?{q}")
        ids = [r["id"] for r in res.get("results", [])]
        if ids:
            return ids
    return []


def entity(qid):
    e = get(f"https://www.wikidata.org/wiki/Special:EntityData/{qid}.json")["entities"][qid]
    claims = e.get("claims", {})
    is_human = any(c["mainsnak"].get("datavalue", {}).get("value", {}).get("id") == "Q5" for c in claims.get("P31", []))
    imgs = [c["mainsnak"]["datavalue"]["value"] for c in claims.get("P18", []) if "datavalue" in c["mainsnak"]]
    labels = e.get("labels", {})
    label = labels.get("ko", labels.get("en", {})).get("value", qid)
    return is_human, label, imgs


# Commons wrapper templates that stand for a free licence
KNOWN = {
    "korea.net": "CC BY-SA 2.0",        # Korea.net / KOCIS Flickr
    "mil.ru": "CC BY 4.0",
    "kremlin.ru": "CC BY 4.0",
    "attribution only license": "Attribution",
    "attribution": "Attribution",
    "cc-by-sa-2.0-kr": "CC BY-SA 2.0 KR",
    "president.gov.ua": "CC BY 4.0",
}


def licence_and_author(filename):
    t = urllib.parse.quote("File:" + filename.replace(" ", "_"))
    text = get(f"https://commons.wikimedia.org/w/index.php?title={t}&action=raw", raw=True).decode("utf-8", "replace")
    names = []
    for tpl in re.findall(r"\{\{\s*([^{}]+?)\s*\}\}", text):
        parts = [p.strip() for p in tpl.split("|")]
        cand = parts[1:] if parts[0].lower() in ("self", "self2") else parts[:1]
        names += [c for c in cand if "=" not in c]
    lic = next((n for n in names if FREE.match(n)), None) or next((KNOWN[n.lower()] for n in names if n.lower() in KNOWN), None)
    m = re.search(r"\|\s*author\s*=\s*(.+)", text, re.I)
    author = m.group(1).strip() if m else "Unknown"
    cm = re.search(r"\{\{\s*Creator\s*:\s*([^}|]+)", author, re.I)
    if cm:
        author = cm.group(1)
    author = re.sub(r"\[\[(?:[^|\]]*\|)?([^\]]+)\]\]", r"\1", author)          # [[User:X|Name]] → Name
    author = re.sub(r"\[https?://\S+\s+([^\]]+)\]", r"\1", author)             # [url Name] → Name
    author = re.sub(r"\{\{[^}]*\}\}|<[^>]+>|'''?", "", author).strip(" .")[:50] or "Unknown"
    return lic, author


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("name")
    ap.add_argument("out")
    ap.add_argument("--any", action="store_true", help="accept non-person entities")
    ap.add_argument("--qid", help="Wikidata id to use instead of searching")
    a = ap.parse_args()

    ids = [a.qid] if a.qid else search(a.name)
    for qid in ids:
        is_human, label, imgs = entity(qid)
        if not (is_human or a.any):
            continue
        for f in imgs:
            lic, author = licence_and_author(f)
            if not lic:
                print(f"skip {f}: no reusable licence", file=sys.stderr)
                continue
            info = get("https://commons.wikimedia.org/w/rest.php/v1/file/" + urllib.parse.quote("File:" + f))
            data = get(info["original"]["url"], raw=True)
            from PIL import Image
            im = Image.open(io.BytesIO(data)).convert("RGB")
            if im.width < 600:  # too small: would look blurry on a 1080px card
                print(f"skip {f}: only {im.width}px wide", file=sys.stderr)
                continue
            if im.width > 1080:
                im = im.resize((1080, round(im.height * 1080 / im.width)), Image.LANCZOS)
            im.save(a.out, quality=90)
            credit = f"사진: {author} / {lic.upper()} · Wikimedia Commons"
            json.dump({"qid": qid, "label": label, "file": f, "license": lic, "author": author,
                       "page": "https://commons.wikimedia.org/wiki/File:" + f.replace(" ", "_"), "credit": credit},
                      open(a.out + ".json", "w"), ensure_ascii=False, indent=1)
            print(credit)
            return
        print(f"{label} ({qid}): no freely licensed photo", file=sys.stderr)
        sys.exit(2)  # first matching person decides; don't fall through to a different person
    print(f"no person found on Wikidata for '{a.name}'", file=sys.stderr)
    sys.exit(2)


if __name__ == "__main__":
    main()
