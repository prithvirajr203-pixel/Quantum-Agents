"""Pure functions that turn stored Instagram data into metrics. Nothing here invents data."""
import datetime as dt
import re

METRICS = [
    ("followers_count", "Followers", "total"), ("follows_count", "Following", "total"),
    ("total_views", "Views", "total"), ("total_likes", "Likes", "total"),
    ("total_shares", "Shares", "total"), ("total_comments", "Comments", "total"),
    ("total_saves", "Saves", "total"), ("media_count", "Posts", "total"),
    ("reach_day", "Reach", "day"), ("profile_views_day", "Profile visits", "day"),
    ("interactions_day", "Interactions", "day"),
]
PERIOD_DAYS = {"daily": 1, "weekly": 7, "monthly": 30}
HASHTAG = re.compile(r"#([\w\u0B80-\u0BFF]+)")


def interactions(m: dict) -> int:
    return (m.get("like_count") or 0) + (m.get("comments_count") or 0) + (m.get("share_count") or 0) + (m.get("save_count") or 0)


def engagement_rate(m: dict):
    """(likes+comments+shares+saves)/reach*100, only when reach is known."""
    r = m.get("reach_count")
    return round(interactions(m) / r * 100, 2) if r else None


def overall_engagement(media: list[dict]) -> dict:
    rated = [m for m in media if m.get("reach_count")]
    if not rated:
        return {"rate": None, "posts_used": 0}
    tot_i, tot_r = sum(interactions(m) for m in rated), sum(m["reach_count"] for m in rated)
    return {"rate": round(tot_i / tot_r * 100, 2), "posts_used": len(rated)}


def hashtag_stats(media: list[dict]) -> list[dict]:
    agg: dict[str, dict] = {}
    for m in media:
        tags = {t.lower() for t in HASHTAG.findall(m.get("caption") or "")}
        for t in tags:
            a = agg.setdefault(t, {"tag": t, "posts": 0, "interactions": 0, "likes": 0, "er_sum": 0.0, "er_n": 0})
            a["posts"] += 1
            a["interactions"] += interactions(m)
            a["likes"] += m.get("like_count") or 0
            er = engagement_rate(m)
            if er is not None:
                a["er_sum"] += er
                a["er_n"] += 1
    out = []
    for a in agg.values():
        out.append({"tag": a["tag"], "posts": a["posts"], "avg_interactions": round(a["interactions"] / a["posts"], 1),
                    "avg_likes": round(a["likes"] / a["posts"], 1),
                    "avg_engagement_rate": round(a["er_sum"] / a["er_n"], 2) if a["er_n"] else None,
                    "small_sample": a["posts"] < 3})
    return sorted(out, key=lambda x: (x["avg_interactions"], x["posts"]), reverse=True)


def compute_growth(snaps: list[dict], period: str) -> dict:
    series = [{"date": s["snapshot_date"], **{k: s.get(k) for k, _, _ in METRICS}} for s in snaps]
    if not snaps:
        return {"period": period, "has_data": False, "snapshots": 0, "metrics": [], "series": []}
    latest = snaps[-1]
    latest_d = dt.date.fromisoformat(latest["snapshot_date"])
    target = latest_d - dt.timedelta(days=PERIOD_DAYS[period])
    before, partial = None, False
    for s in snaps[:-1]:
        if dt.date.fromisoformat(s["snapshot_date"]) <= target:
            before = s
    if before is None and len(snaps) > 1:
        before, partial = snaps[0], True
    metrics = []
    for key, label, kind in METRICS:
        a = latest.get(key)
        b = before.get(key) if before else None
        if a is None:  # metric never collected -> say so, do not show 0
            metrics.append({"key": key, "label": label, "kind": kind, "before": None, "after": None, "change": None, "pct": None, "available": False})
            continue
        ch = (a - b) if b is not None else None
        pct = round(ch / b * 100, 2) if (b not in (None, 0) and ch is not None) else None
        metrics.append({"key": key, "label": label, "kind": kind, "before": b, "after": a, "change": ch, "pct": pct, "available": True})
    return {"period": period, "has_data": True, "snapshots": len(snaps), "first_date": snaps[0]["snapshot_date"],
            "latest_date": latest["snapshot_date"], "before_date": before["snapshot_date"] if before else None,
            "partial": partial, "metrics": metrics, "series": series[-90:]}

def follow_conversion(m: dict) -> float | None:
    """Follows from a post as a percentage of profile visits from that post. None when not measurable."""
    follows, visits = m.get("follow_count"), m.get("profile_visit_count")
    if follows is None or not visits:
        return None
    return round(follows / visits * 100, 2)