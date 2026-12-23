import datetime as dt
from zoneinfo import ZoneInfo
from . import audit, gemini, insights, settings, supa
from .config import APP_NAME, GEMINI_API_KEY

NA = "Not available"


def _v(x):
    return NA if x is None else f"{x:,}"


def _delta(snaps, key):
    if len(snaps) < 2 or snaps[-1].get(key) is None or snaps[-2].get(key) is None:
        return None
    return snaps[-1][key] - snaps[-2][key]


async def generate(account_id: str, kind: str = "evening", actor: str = "system") -> dict:
    """Builds the report for ONE Instagram account (every query is filtered by account_id)."""
    kind = "morning" if kind == "morning" else "evening"
    mine = {"account_id": f"eq.{account_id}"}
    st = await settings.get_all()
    today = dt.datetime.now(ZoneInfo(st["timezone"])).date()
    snaps = await supa.select("account_daily_snapshots", {**mine, "select": "*", "order": "snapshot_date.asc", "limit": 60})
    media = await supa.select("instagram_media", {**mine, "select": "*", "order": "media_timestamp.desc", "limit": 50})
    experiments = await supa.select("growth_experiments", {**mine, "status": "eq.running", "select": "title,metric,start_date,duration_days"})
    latest = snaps[-1] if snaps else {}
    eng = insights.overall_engagement(media)
    tags = insights.hashtag_stats(media)
    ranked = sorted(media, key=insights.interactions, reverse=True)
    best = ranked[0] if ranked else None

    metrics = {
        "snapshot_date": latest.get("snapshot_date"),
        "followers_count": latest.get("followers_count"), "new_followers": _delta(snaps, "followers_count"),
        "views_total": latest.get("total_views"), "reach_day": latest.get("reach_day"),
        "profile_views_day": latest.get("profile_views_day"), "likes_total": latest.get("total_likes"),
        "comments_total": latest.get("total_comments"), "shares_total": latest.get("total_shares"),
        "saves_total": latest.get("total_saves"), "engagement_rate_by_reach": eng["rate"],
        "engagement_rate_posts_used": eng["posts_used"], "snapshots_available": len(snaps), "posts_available": len(media),
    }
    best_tag = next((t for t in tags if not t["small_sample"]), tags[0] if tags else None)

    analysis = "Gemini API key is not configured, so the written analysis is unavailable."
    if GEMINI_API_KEY:
        data = {
            "metrics": metrics,
            "best_post": {"id": best["media_id"], "type": best["media_type"], "caption": (best.get("caption") or "")[:100],
                          "interactions": insights.interactions(best), "engagement_rate": insights.engagement_rate(best)} if best else None,
            "lowest_posts": [{"id": m["media_id"], "type": m["media_type"], "interactions": insights.interactions(m)} for m in ranked[-3:]] if len(ranked) > 3 else [],
            "top_hashtags": tags[:5], "running_experiments": experiments,
        }
        prompt = (
            f"You are an Instagram growth analyst writing the {kind} section of a report. Use ONLY the JSON data below.\n"
            "Rules: never invent numbers, never guarantee growth, correlation is not causation, say clearly when the sample "
            "is too small (fewer than 5 posts or 7 daily snapshots) and label such points as hypotheses. Only recommend "
            "organic, policy-compliant actions (no fake followers, no mass following, no spam).\n"
            "Return markdown with exactly these four headings and short bullet points under each:\n"
            "### What worked\n### What did not work\n### What should improve tomorrow\n### New content to publish\n\n"
            f"DATA:\n{data}"
        )
        try:
            analysis = await gemini.generate_text(prompt)
        except Exception as e:
            analysis = f"Written analysis could not be generated: {e}"

    title = "MORNING BRIEFING" if kind == "morning" else "DAILY PERFORMANCE REPORT"
    md = f"""# {APP_NAME}
## {title}

**Date:** {today.isoformat()}  ·  **Data from snapshot:** {latest.get('snapshot_date') or NA}

### INSTAGRAM
- Total followers: {_v(metrics['followers_count'])}
- New followers (since previous snapshot): {_v(metrics['new_followers'])}
- Views (total across latest posts): {_v(metrics['views_total'])}
- Reach (last day, account): {_v(metrics['reach_day'])}
- Profile visits (last day): {_v(metrics['profile_views_day'])}
- Likes (total across latest posts): {_v(metrics['likes_total'])}
- Comments: {_v(metrics['comments_total'])}
- Shares: {_v(metrics['shares_total'])}
- Saves: {_v(metrics['saves_total'])}
- Engagement rate by reach: {(str(eng['rate']) + '% (from ' + str(eng['posts_used']) + ' posts with reach data)') if eng['rate'] is not None else NA}

### GROWTH ANALYSIS
- Best-performing post: {(best['media_id'] + ' (' + str(insights.interactions(best)) + ' interactions)') if best else NA}
- Best-performing topic: Not measured automatically (needs more posts per topic)
- Most effective hashtag: {(('#' + best_tag['tag'] + ' (avg ' + str(best_tag['avg_interactions']) + ' interactions over ' + str(best_tag['posts']) + ' posts' + (', small sample' if best_tag['small_sample'] else '') + ')') if best_tag else NA)}
- Best audience segment: Not available (Instagram does not report performance per audience segment)
- Running experiments: {', '.join(e['title'] for e in experiments) or 'None'}

### RECOMMENDATIONS
{analysis}

---
*Only metrics actually retrieved from Instagram are shown. "Not available" means the metric was not returned. Recommendations are suggestions, nothing is posted automatically.*
"""
    row = {"account_id": account_id, "report_date": today.isoformat(), "kind": kind, "metrics": metrics, "analysis": analysis, "markdown": md}
    saved = await supa.insert("daily_reports", row, upsert_on="account_id,report_date,kind")
    await audit.log(actor, "report_generated", {"kind": kind, "date": today.isoformat(), "account_id": account_id})
    return saved[0] if saved else row