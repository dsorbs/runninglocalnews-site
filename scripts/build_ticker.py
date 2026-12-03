#!/usr/bin/env python3
"""Build ticker.json for the homepage LED ticker from NYC news RSS feeds.

Runs on a schedule in GitHub Actions (see .github/workflows/ticker.yml).
Only feeds that allow automated access are listed here. Each item keeps the
source name and a link back to the original story.
"""
import json, html, re, sys, urllib.request, email.utils, datetime as dt

FEEDS = [
    ("amNY", "https://www.amny.com/feed/"),
    ("Streetsblog NYC", "https://nyc.streetsblog.org/feed"),
]
MAX_ITEMS = 12
MAX_PER_SOURCE = 7
MAX_TITLE = 120
SKIP = re.compile(r"(giving tuesday|donate|headlines:|newsletter|podcast)", re.I)
UA = "RunningLocalNewsTicker/1.0 (+https://runninglocalnews.com; hello@runninglocalnews.com)"

def fetch(url):
    req = urllib.request.Request(url, headers={"User-Agent": UA, "Accept": "application/rss+xml, application/xml;q=0.9, */*;q=0.8"})
    with urllib.request.urlopen(req, timeout=30) as r:
        return r.read()

def parse(xml_bytes, source):
    import xml.etree.ElementTree as ET
    root = ET.fromstring(xml_bytes)
    out = []
    for item in root.iter("item"):
        title = (item.findtext("title") or "").strip()
        link = (item.findtext("link") or "").strip()
        pub = (item.findtext("pubDate") or "").strip()
        if not title or not link:
            continue
        title = html.unescape(re.sub(r"<[^>]+>", "", title)).strip()
        if SKIP.search(title):
            continue
        if len(title) > MAX_TITLE:
            title = title[:MAX_TITLE - 1].rsplit(" ", 1)[0] + "…"
        try:
            when = email.utils.parsedate_to_datetime(pub)
            if when.tzinfo is None:
                when = when.replace(tzinfo=dt.timezone.utc)
        except Exception:
            when = dt.datetime.now(dt.timezone.utc)
        out.append({"t": title, "s": source, "u": link, "d": when.astimezone(dt.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")})
    return out[:MAX_PER_SOURCE]

def main():
    items = []
    for source, url in FEEDS:
        try:
            items += parse(fetch(url), source)
        except Exception as e:
            print(f"warn: {source}: {e}", file=sys.stderr)
    seen, merged = set(), []
    for it in sorted(items, key=lambda x: x["d"], reverse=True):
        key = re.sub(r"\W+", "", it["t"].lower())[:60]
        if key in seen:
            continue
        seen.add(key); merged.append(it)
    if not merged:
        print("no items fetched; leaving ticker.json untouched", file=sys.stderr)
        return 0
    # interleave sources so one outlet doesn't dominate the top of the crawl
    by_src = {}
    for it in merged:
        by_src.setdefault(it["s"], []).append(it)
    inter = []
    while len(inter) < MAX_ITEMS and any(by_src.values()):
        for src in list(by_src):
            if by_src[src]:
                inter.append(by_src[src].pop(0))
                if len(inter) >= MAX_ITEMS:
                    break
    data = {"updated": dt.datetime.now(dt.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"), "items": inter}
    with open("ticker.json", "w", encoding="utf-8") as f:
        json.dump(data, f, ensure_ascii=False, indent=2)
    print(f"wrote {len(inter)} items")
    return 0

if __name__ == "__main__":
    sys.exit(main())
