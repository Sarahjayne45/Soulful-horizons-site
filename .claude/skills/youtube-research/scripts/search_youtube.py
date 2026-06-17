#!/usr/bin/env python3
"""Search YouTube for top-performing videos on a topic.

Uses the YouTube Data API v3. Requires the YOUTUBE_API_KEY environment
variable. Standard library only — no third-party dependencies.

Example:
    python3 search_youtube.py "beginner sourdough mistakes" \\
        --max 15 --published-after 2025-01-01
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
    """Call a YouTube Data API endpoint and return parsed JSON."""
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


def search_video_ids(api_key, query, max_results, order, published_after,
                     duration, region):
    """Return a list of video IDs matching the search."""
    params = {
        "key": api_key,
        "part": "snippet",
        "q": query,
        "type": "video",
        "maxResults": min(max_results, 50),
        "order": order,
    }
    if published_after:
        params["publishedAfter"] = published_after
    if duration and duration != "any":
        params["videoDuration"] = duration
    if region:
        params["regionCode"] = region

    data = _get("search", params)
    return [item["id"]["videoId"] for item in data.get("items", [])
            if item.get("id", {}).get("videoId")]


def fetch_video_stats(api_key, video_ids):
    """Return full detail (snippet + statistics) for the given video IDs."""
    if not video_ids:
        return []
    params = {
        "key": api_key,
        "part": "snippet,statistics,contentDetails",
        "id": ",".join(video_ids),
        "maxResults": 50,
    }
    data = _get("videos", params)
    return data.get("items", [])


def normalize_published_after(value):
    """Accept YYYY-MM-DD or full RFC3339; return RFC3339 string."""
    if not value:
        return None
    if "T" in value:
        return value
    return f"{value}T00:00:00Z"


def humanize(n):
    n = int(n)
    for unit, div in (("B", 1_000_000_000), ("M", 1_000_000), ("K", 1_000)):
        if n >= div:
            return f"{n / div:.1f}{unit}".replace(".0", "")
    return str(n)


def days_ago(iso_date):
    try:
        dt = datetime.fromisoformat(iso_date.replace("Z", "+00:00"))
        delta = datetime.now(timezone.utc) - dt
        return delta.days
    except Exception:
        return None


def build_rows(items):
    rows = []
    for it in items:
        stats = it.get("statistics", {})
        snip = it.get("snippet", {})
        views = int(stats.get("viewCount", 0))
        likes = int(stats.get("likeCount", 0)) if "likeCount" in stats else None
        comments = int(stats.get("commentCount", 0)) if "commentCount" in stats else None
        engagement = None
        if views > 0:
            interactions = (likes or 0) + (comments or 0)
            engagement = interactions / views * 100
        rows.append({
            "video_id": it.get("id"),
            "title": snip.get("title", "(no title)"),
            "channel": snip.get("channelTitle", "(unknown)"),
            "published": snip.get("publishedAt", ""),
            "views": views,
            "likes": likes,
            "comments": comments,
            "engagement_pct": engagement,
            "url": f"https://www.youtube.com/watch?v={it.get('id')}",
        })
    rows.sort(key=lambda r: r["views"], reverse=True)
    return rows


def print_table(rows, query):
    if not rows:
        print(f'No videos found for "{query}".')
        return
    print(f'\nTop {len(rows)} YouTube videos for "{query}" (by view count)\n')
    header = f'{"#":>2}  {"Views":>7}  {"Eng%":>5}  {"Age":>6}  Title / Channel'
    print(header)
    print("-" * max(len(header), 70))
    for i, r in enumerate(rows, 1):
        age = days_ago(r["published"])
        age_str = f"{age}d" if age is not None else "?"
        eng = f'{r["engagement_pct"]:.1f}' if r["engagement_pct"] is not None else "  -"
        print(f'{i:>2}  {humanize(r["views"]):>7}  {eng:>5}  {age_str:>6}  {r["title"]}')
        print(f'                              {r["channel"]}  —  {r["url"]}')
    print()


def main():
    p = argparse.ArgumentParser(description="Find top-performing YouTube videos for a topic.")
    p.add_argument("query", help="Topic / search query")
    p.add_argument("--max", type=int, default=15, help="Number of results (default 15, max 50)")
    p.add_argument("--order", default="relevance",
                   choices=["relevance", "viewCount", "date", "rating"],
                   help="Initial search order (results re-sorted by views)")
    p.add_argument("--published-after", help="Only videos after this date (YYYY-MM-DD)")
    p.add_argument("--duration", default="any", choices=["any", "short", "medium", "long"])
    p.add_argument("--region", help="Two-letter region code, e.g. US, GB")
    p.add_argument("--json", action="store_true", help="Emit raw JSON")
    args = p.parse_args()

    api_key = os.environ.get("YOUTUBE_API_KEY")
    if not api_key:
        sys.exit(
            "YOUTUBE_API_KEY is not set.\n"
            "Get a free key at https://console.cloud.google.com/ (enable "
            '"YouTube Data API v3"), then export it:\n'
            '  export YOUTUBE_API_KEY="your-key-here"'
        )

    ids = search_video_ids(
        api_key, args.query, args.max, args.order,
        normalize_published_after(args.published_after),
        args.duration, args.region,
    )
    items = fetch_video_stats(api_key, ids)
    rows = build_rows(items)

    if args.json:
        print(json.dumps(rows, indent=2))
    else:
        print_table(rows, args.query)


if __name__ == "__main__":
    main()
