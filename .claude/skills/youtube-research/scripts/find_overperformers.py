#!/usr/bin/env python3
"""Scan multiple YouTube search terms for OVERPERFORMING videos.

For each search term: pulls the top results, fetches each video's view count
and its channel's subscriber count, computes the views-to-subscriber ratio, and
flags videos that clear a view floor AND a ratio threshold (a strong signal the
idea is outperforming the channel's usual reach).

Uses the YouTube Data API v3. Requires YOUTUBE_API_KEY. Standard library only.

Example:
    python3 find_overperformers.py "I stopped people pleasing" "why women are so tired" \\
        --max 20 --min-views 100000 --min-ratio 5
"""

import argparse
import json
import os
import sys
import urllib.error
import urllib.parse
import urllib.request
from datetime import datetime, timezone

API_BASE = "https://www.googleapis.com/youtube/v3"


def _get(endpoint, params):
    url = f"{API_BASE}/{endpoint}?{urllib.parse.urlencode(params)}"
    req = urllib.request.Request(url, headers={"Accept": "application/json"})
    try:
        with urllib.request.urlopen(req, timeout=30) as resp:
            return json.loads(resp.read().decode("utf-8"))
    except urllib.error.HTTPError as e:
        body = e.read().decode("utf-8", "replace")
        try:
            msg = json.loads(body)["error"]["message"]
        except Exception:
            msg = body
        sys.exit(f"YouTube API error (HTTP {e.code}): {msg}")
    except urllib.error.URLError as e:
        sys.exit(
            f"Network error reaching googleapis.com: {e.reason}\n"
            "If you're in a sandboxed environment, the network policy may block "
            "outbound traffic. Run this locally or use a more permissive policy."
        )


def chunked(seq, n):
    for i in range(0, len(seq), n):
        yield seq[i:i + n]


def search_video_ids(api_key, query, max_results, order):
    params = {
        "key": api_key,
        "part": "snippet",
        "q": query,
        "type": "video",
        "maxResults": min(max_results, 50),
        "order": order,
    }
    data = _get("search", params)
    return [item["id"]["videoId"] for item in data.get("items", [])
            if item.get("id", {}).get("videoId")]


def fetch_videos(api_key, video_ids):
    out = []
    for batch in chunked(video_ids, 50):
        data = _get("videos", {
            "key": api_key,
            "part": "snippet,statistics",
            "id": ",".join(batch),
            "maxResults": 50,
        })
        out.extend(data.get("items", []))
    return out


def passes_filters(video, exclude_cats, require_any, exclude_terms):
    """Return True if a video survives the relevance filters."""
    snip = video.get("snippet", {})
    if snip.get("categoryId") in exclude_cats:
        return False
    title = snip.get("title", "").lower()
    if exclude_terms and any(t in title for t in exclude_terms):
        return False
    if require_any:
        text = f'{title} {snip.get("description", "").lower()}'
        if not any(k in text for k in require_any):
            return False
    return True


def fetch_channel_subs(api_key, channel_ids):
    subs = {}
    unique = list(dict.fromkeys(channel_ids))
    for batch in chunked(unique, 50):
        data = _get("channels", {
            "key": api_key,
            "part": "statistics",
            "id": ",".join(batch),
            "maxResults": 50,
        })
        for ch in data.get("items", []):
            stats = ch.get("statistics", {})
            hidden = stats.get("hiddenSubscriberCount", False)
            subs[ch["id"]] = None if hidden else int(stats.get("subscriberCount", 0))
    return subs


def humanize(n):
    if n is None:
        return "hidden"
    n = int(n)
    for unit, div in (("B", 1_000_000_000), ("M", 1_000_000), ("K", 1_000)):
        if n >= div:
            return f"{n / div:.1f}{unit}".replace(".0", "")
    return str(n)


def main():
    p = argparse.ArgumentParser(description="Flag overperforming YouTube videos across search terms.")
    p.add_argument("terms", nargs="+", help="One or more search terms (quote each)")
    p.add_argument("--max", type=int, default=20, help="Results per term (default 20, max 50)")
    p.add_argument("--min-views", type=int, default=100_000, help="Minimum views to flag (default 100000)")
    p.add_argument("--min-ratio", type=float, default=5.0, help="Minimum views/subs ratio to flag (default 5)")
    p.add_argument("--order", default="relevance",
                   choices=["relevance", "viewCount", "date", "rating"],
                   help="Search order per term (default relevance = YouTube 'top')")
    p.add_argument("--exclude-categories", default="",
                   help="Comma-separated YouTube category IDs to drop "
                        "(e.g. 10=Music, 1=Film/Animation, 20=Gaming, 23=Comedy)")
    p.add_argument("--require-any", default="",
                   help="Comma-separated keywords; keep a video only if its "
                        "title/description contains at least one (case-insensitive)")
    p.add_argument("--exclude-terms", default="",
                   help="Comma-separated keywords; drop a video if its title "
                        "contains any (case-insensitive)")
    p.add_argument("--json", action="store_true", help="Emit raw JSON of flagged videos")
    args = p.parse_args()

    exclude_cats = {c.strip() for c in args.exclude_categories.split(",") if c.strip()}
    require_any = [k.strip().lower() for k in args.require_any.split(",") if k.strip()]
    exclude_terms = [t.strip().lower() for t in args.exclude_terms.split(",") if t.strip()]

    api_key = os.environ.get("YOUTUBE_API_KEY")
    if not api_key:
        sys.exit(
            "YOUTUBE_API_KEY is not set.\n"
            "Get a free key at https://console.cloud.google.com/ (enable "
            '"YouTube Data API v3"), then export it:\n'
            '  export YOUTUBE_API_KEY="your-key-here"'
        )

    flagged = {}  # video_id -> row (dedupe across terms)
    for term in args.terms:
        ids = search_video_ids(api_key, term, args.max, args.order)
        videos = fetch_videos(api_key, ids)
        videos = [v for v in videos
                  if passes_filters(v, exclude_cats, require_any, exclude_terms)]
        subs = fetch_channel_subs(api_key, [v["snippet"]["channelId"] for v in videos])
        for v in videos:
            vid = v["id"]
            views = int(v.get("statistics", {}).get("viewCount", 0))
            ch_id = v["snippet"]["channelId"]
            sub_count = subs.get(ch_id)
            if sub_count is None or sub_count <= 0:
                continue  # can't compute a meaningful ratio
            ratio = views / sub_count
            if views >= args.min_views and ratio >= args.min_ratio:
                row = {
                    "term": term,
                    "title": v["snippet"]["title"],
                    "channel": v["snippet"]["channelTitle"],
                    "views": views,
                    "subscribers": sub_count,
                    "ratio": ratio,
                    "published": v["snippet"]["publishedAt"][:10],
                    "url": f"https://www.youtube.com/watch?v={vid}",
                }
                # keep the appearance with the higher ratio if duplicated
                if vid not in flagged or ratio > flagged[vid]["ratio"]:
                    flagged[vid] = row

    rows = sorted(flagged.values(), key=lambda r: r["ratio"], reverse=True)

    if args.json:
        print(json.dumps(rows, indent=2))
        return

    print(f"\nFlagged overperformers: views >= {humanize(args.min_views)} "
          f"AND ratio >= {args.min_ratio:g}:1   ({len(rows)} videos)\n")
    if not rows:
        print("No videos met the criteria. Try lowering --min-ratio or --min-views.")
        return
    hdr = f'{"Ratio":>6}  {"Views":>7}  {"Subs":>7}  {"Date":>10}  Title / Channel / URL'
    print(hdr)
    print("-" * max(len(hdr), 80))
    for r in rows:
        print(f'{r["ratio"]:>5.1f}x  {humanize(r["views"]):>7}  {humanize(r["subscribers"]):>7}  '
              f'{r["published"]:>10}  {r["title"]}')
        print(f'{"":>36}{r["channel"]}  —  {r["url"]}')
    print()


if __name__ == "__main__":
    main()
