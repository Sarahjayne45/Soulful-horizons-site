---
name: youtube-research
description: Research top-performing YouTube videos for a topic to see what content ideas are doing well. Use when the user wants to find the best videos for a keyword/topic, gauge what's resonating on YouTube, scope out content ideas, or check view counts and engagement for a subject. Triggers on phrases like "find top YouTube videos about X", "what's doing well on YouTube for X", "research video ideas for X".
---

# YouTube Topic Research

Find the highest-performing YouTube videos for a given topic so the user can
see which content ideas are resonating — ranked by views and engagement, with
titles, channels, publish dates, and stats.

## Prerequisites

This skill uses the **YouTube Data API v3** (official Google API). It needs a
free API key exposed as the environment variable `YOUTUBE_API_KEY`.

- Get a key: https://console.cloud.google.com/ → create a project → enable
  "YouTube Data API v3" → Credentials → create an API key.
- Free quota is 10,000 units/day. Each search this skill runs costs ~100 units
  plus 1 unit per ~50 videos for stats, so hundreds of researches/day are fine.

If `YOUTUBE_API_KEY` is not set, tell the user how to get one and where to set
it (locally: their shell profile; in Claude Code on the web: the environment's
environment variables). Do not attempt to proceed without it.

> Note: live API calls only succeed if the environment's network policy allows
> requests to `googleapis.com`. If calls fail with a network/DNS error, explain
> that the network policy likely blocks outbound traffic and the skill needs to
> run locally or with a more permissive policy.

## How to run

Two bundled scripts, both standard-library only (no pip installs):

### A) Single-topic research — `search_youtube.py`

Ranks the top videos for one topic by view count, with engagement and recency.

```bash
python3 .claude/skills/youtube-research/scripts/search_youtube.py "<topic>" [options]
```

Options:
- `--max N`        Number of results to return (default 15, max 50).
- `--order ORDER`  Initial search order: `relevance` (default), `viewCount`,
                   `date`, `rating`. Results are always re-sorted by actual
                   view count before display.
- `--published-after ISO`  Only videos published after this date, e.g.
                   `2025-01-01` or `2025-01-01T00:00:00Z`. Great for finding
                   what's working *recently*.
- `--duration D`   `any` (default), `short` (<4min), `medium` (4–20min),
                   `long` (>20min).
- `--region CC`    Two-letter region code (e.g. `US`, `GB`) to bias results.
- `--json`         Emit raw JSON instead of the formatted table.

### B) Overperformer scan — `find_overperformers.py`

Scans one or more search terms and flags videos that are *punching above their
channel's weight* — high views relative to the channel's subscriber count. This
surfaces ideas that resonated beyond an existing audience (a strong signal a
topic/angle is hot), not just videos from already-huge channels.

```bash
python3 .claude/skills/youtube-research/scripts/find_overperformers.py "term one" "term two" ... [options]
```

For each term it pulls the top results, gets each video's view count and its
channel's subscriber count, computes the **views-to-subscriber ratio**, and
flags videos that clear both thresholds. Output is one combined table of only
the flagged videos, sorted by ratio (highest first), deduped across terms.

Options:
- `--max N`         Results per term (default 20, max 50).
- `--min-views N`   View floor to flag (default 100000).
- `--min-ratio R`   Minimum views/subs ratio to flag (default 5 = 5:1).
- `--order ORDER`   Search order per term (default `relevance` = YouTube "top").
- `--json`          Emit raw JSON of flagged videos.

Channels that hide their subscriber count are skipped (no meaningful ratio).

## Workflow

1. Confirm the topic with the user if it's vague. A good query is specific,
   e.g. "beginner sourdough mistakes" rather than "bread".
2. Run the script. For "what's working *now*", add
   `--published-after` for the last 3–6 months.
3. Present the results as a ranked table: rank, views, title, channel,
   published date, and a like/comment signal.
4. Then add a short **analysis** the user actually cares about:
   - Common themes / angles among the top videos.
   - Title patterns (formats, hooks, numbers, emotional words).
   - Recency vs. evergreen (are top videos old or new?).
   - Gaps or angles that seem underserved.
5. Offer to re-run with a tighter query, a recency filter, or a different
   duration based on what they learn.

## Interpreting results

- High views + recent date = a currently hot idea.
- High views but old = evergreen demand (good for durable content).
- High engagement ratio (likes+comments / views) signals a passionate audience
  even at lower view counts — often a good niche signal.
