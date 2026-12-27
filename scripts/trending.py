#!/usr/bin/env python3
"""List today's surging (급등) issues for the daily trend reel.

usage: python3 scripts/trending.py [--top 40]

Sources (read-only, public pages):
1. Naver News '많이 본 뉴스' (popularDay) and '댓글 많은 뉴스' (popularMemo): top articles per press,
   merged and ranked by how many presses put the same keywords in their top 5.
2. Google Trends Korea daily RSS (trends.google.com/trending/rss?geo=KR), when the network allows it.

Political headlines are dropped here (RUNBOOK: no politics). Prints candidates; the caller still filters out politics / private individuals per RUNBOOK
and reads the article body before using any fact.
"""
import argparse, collections, html, re, sys, urllib.request

UA = {"User-Agent": "Mozilla/5.0"}

def fetch(url, enc=None):
    raw = urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=20).read()
    if enc:
        return raw.decode(enc, "replace")
    for e in ("utf-8", "euc-kr"):
        try:
            return raw.decode(e)
        except UnicodeDecodeError:
            pass
    return raw.decode("utf-8", "replace")

ITEM = re.compile(r'<a href="(https://n\.news\.naver\.com/article/(\d{3})/(\d{10})[^"]*)"[^>]*class="list_title[^"]*"[^>]*>([^<]+)</a>')
ITEM2 = re.compile(r'class="list_title[^"]*"[^>]*>([^<]+)<')
RANK = re.compile(r'&#034;rank&#034;:(\d+),&#034;article_id&#034;:&#034;(\d{10})&#034;,&#034;content_source0&#034;:&#034;(\d{3})&#034;')
POLITICS = re.compile(r"北|김정은|탄핵|대통령|대법원장|국힘|국민의힘|민주당|與|野|靑|검찰|선관위|특검|조희대|한동훈|장동혁|김민석|배현진|김어준|명태균|지지율|여론조사|국회|의원|총리|장관|윤석열|이재명|정당|선거|집회|규탄|시위|통일교|조국|삼권분립|교복 행진|여야|부고|포토|\[사진")
STOP = set("단독 속보 종합 영상 포토 사진 기자 오늘 내일 올해 내년 이유 결국 사실 정말 이제 지금 무슨 어떻게 왜 대한 위해 관련 최대 최초 공개 논란 발표".split())

def naver(kind):
    s = fetch(f"https://news.naver.com/main/ranking/{kind}.naver")
    out = []
    for m in re.finditer(r'data-nlog-params="([^"]*)">([^<]+)<', s):
        r = RANK.search(m.group(1))
        if not r:
            continue
        out.append((int(r.group(1)), f"{r.group(3)}/{r.group(2)}", html.unescape(m.group(2)).strip()))
    return out

def words(t):
    return [w for w in re.findall(r"[가-힣A-Za-z0-9]{2,}", t) if w not in STOP and not w.isdigit()]

def google():
    try:
        s = fetch("https://trends.google.com/trending/rss?geo=KR", "utf-8")
    except Exception as e:
        print(f"# Google Trends: 접속 불가 ({e.__class__.__name__}) - 네이버만 사용")
        return []
    out = []
    for it in re.findall(r"<item>(.*?)</item>", s, re.S):
        t = re.search(r"<title>(.*?)</title>", it).group(1)
        tr = re.search(r"<ht:approx_traffic>(.*?)</ht:approx_traffic>", it)
        nt = re.findall(r"<ht:news_item_title>(.*?)</ht:news_item_title>", it)
        if POLITICS.search(html.unescape(t) + " ".join(nt[:1])):
            continue
        out.append((html.unescape(t), tr.group(1) if tr else "", html.unescape(nt[0]) if nt else ""))
    return out

def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--top", type=int, default=40)
    a = ap.parse_args()
    g = google()
    if g:
        print("## Google 급상승 검색어 (한국)")
        for t, tr, n in g[:20]:
            print(f"- {t} ({tr}) | {n[:70]}")
    arts = []
    for kind, label in (("popularDay", "많이 본"), ("popularMemo", "댓글 많은")):
        try:
            for r, aid, t in naver(kind):
                if not POLITICS.search(t):
                    arts.append((r, aid, t, label))
        except Exception as e:
            print(f"# 네이버 {label}: 실패 {e}")
    cnt = collections.Counter()
    for r, aid, t, _ in arts:
        for w in set(words(t)):
            cnt[w] += 1
    hot = [w for w, c in cnt.most_common(30) if c >= 2]
    print("\n## 네이버 랭킹에서 여러 언론사가 겹친 키워드 (급등 신호)")
    print(", ".join(f"{w}({cnt[w]})" for w in hot))
    def score(x):
        r, aid, t, label = x
        return sum(cnt[w] for w in set(words(t)) if cnt[w] >= 2) * 10 - r
    seen, rows = set(), []
    for x in sorted(arts, key=score, reverse=True):
        if x[2] in seen:
            continue
        seen.add(x[2]); rows.append(x)
    print(f"\n## 후보 기사 (겹침 점수 순, 상위 {a.top})")
    for r, aid, t, label in rows[: a.top]:
        print(f"{aid} [{label} {r}위] {t}")

if __name__ == "__main__":
    main()
