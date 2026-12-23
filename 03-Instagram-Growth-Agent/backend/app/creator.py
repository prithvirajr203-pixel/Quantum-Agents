"""POST-SCOPED CONTENT & HASHTAG WRITING AGENT.
1) Reads ONE specific target post's real metrics, caption, and prior agent findings (post analysis, audience, hashtags, optimization, master report).
2) Generates post-specific captions, hashtags, and a brief rationale tied to that post's findings (no generic account-wide ideas, no AI image prompts/overlay text).
3) Resolves an existing/default media asset for Instagram API publishing, with optional manual photo replacement.
Nothing is published automatically: the draft goes through the same human approval flow."""
import datetime as dt
import json
import logging
import re
from urllib.parse import urlparse

import httpx
from fastapi import HTTPException

from . import insights, media, posting, supa
from .config import ROOT

log = logging.getLogger("yge.creator")
IMAGE_HOSTS = ("cdninstagram.com", "fbcdn.net")
DIGITS = re.compile(r"\d{5,32}")
UUID = re.compile(r"[0-9a-fA-F-]{36}")
FALLBACK_ART = ROOT / "frontend" / "public" / "art" / "yge-posts-gallery.jpg"

POST_AGENT_TABLES = [
    ("post_analysis", "post_analysis", "analysis_result"),
    ("audience_research", "audience_research_1", "research_result"),
    ("hashtag_research", "hashtag_research_1", "research_result"),
    ("competitor_research", "competitor_research_1", "research_result"),
    ("engagement_strategy", "engagement_strategy_1", "strategy_result"),
    ("content_distribution", "content_distribution_1", "distribution_result"),
    ("follower_growth", "follower_growth_1", "growth_result"),
    ("instagram_analytics", "instagram_analytics_1", "analytics_result"),
    ("growth_optimization", "growth_optimization_1", "optimization_result"),
    ("master_growth_report", "master_growth_reports", "final_report"),
]


def _now() -> dt.datetime:
    return posting._now()


# ======================= post-specific context =======================
async def _safe(coro, default):
    try:
        return await coro
    except Exception:
        return default


async def list_target_posts(account_id: str, limit: int = 40) -> list[dict]:
    """Synced posts annotated with whether a prior 10-agent analysis run exists."""
    mine = {"account_id": f"eq.{account_id}"}
    posts = await _safe(supa.select("instagram_media", {
        **mine,
        "select": "media_id,media_type,media_url,caption,media_timestamp,like_count,comments_count,share_count,save_count,views_count,reach_count,permalink",
        "order": "media_timestamp.desc",
        "limit": limit,
    }), [])
    runs = await _safe(supa.select("growth_runs", {
        **mine,
        "select": "id,media_id,status,created_at,completed_at",
        "order": "created_at.desc",
        "limit": 100,
    }), [])
    latest_run: dict[str, dict] = {}
    for r in runs:
        mid = r.get("media_id")
        if mid and mid not in latest_run:
            latest_run[mid] = r

    out = []
    for p in posts:
        r = latest_run.get(p["media_id"])
        out.append({
            **p,
            "interactions": insights.interactions(p),
            "latest_run_id": r["id"] if r else None,
            "latest_run_status": r.get("status") if r else None,
            "has_analysis": bool(r and r.get("status") in ("PENDING_HUMAN_APPROVAL", "APPROVED", "REJECTED", "completed")),
        })
    return out


async def build_post_context(account_id: str, media_id: str, run_id: str | None = None) -> tuple[dict, dict]:
    """Load context strictly scoped to one target post and its prior agent run."""
    mid = (media_id or "").strip()
    if not DIGITS.fullmatch(mid):
        raise HTTPException(400, "Select a valid target post ID first.")

    mine = {"account_id": f"eq.{account_id}"}
    post_rows = await supa.select("instagram_media", {**mine, "media_id": f"eq.{mid}", "select": "*", "limit": 1})
    if not post_rows:
        raise HTTPException(404, "Target post not found in your synced Instagram posts.")
    post = post_rows[0]

    # Resolve target run (explicit run_id if provided, else latest run for this post)
    run = None
    if run_id and UUID.fullmatch(run_id.strip()):
        rr = await _safe(supa.select("growth_runs", {**mine, "id": f"eq.{run_id.strip()}", "media_id": f"eq.{mid}", "select": "*", "limit": 1}), [])
        run = rr[0] if rr else None
    if run is None:
        rr = await _safe(supa.select("growth_runs", {**mine, "media_id": f"eq.{mid}", "select": "*", "order": "created_at.desc", "limit": 1}), [])
        run = rr[0] if rr else None

    findings: dict[str, str] = {}
    if run:
        import asyncio
        fetched = await asyncio.gather(*[
            _safe(supa.select(tbl, {"run_id": f"eq.{run['id']}", "select": f"created_at,{col}", "order": "created_at.desc", "limit": 1}), [])
            for _, tbl, col in POST_AGENT_TABLES
        ])
        for (key, _, col), rows in zip(POST_AGENT_TABLES, fetched):
            if rows and rows[0].get(col):
                findings[key] = str(rows[0][col])[:3500]

    # Include Reel analysis if this post is a Reel
    reel_rows = await _safe(supa.select("reel_analysis", {**mine, "media_id": f"eq.{mid}", "status": "eq.ok", "select": "summary_text", "order": "created_at.desc", "limit": 1}), [])
    if reel_rows and reel_rows[0].get("summary_text"):
        findings["reel_analysis"] = str(reel_rows[0]["summary_text"])[:3000]

    prof = await _safe(supa.select("instagram_profile", {**mine, "select": "username,followers_count,biography", "limit": 1}), [])
    media_rows = await _safe(supa.select("instagram_media", {**mine, "select": "caption,like_count,comments_count,share_count,save_count,reach_count,media_timestamp", "order": "media_timestamp.desc", "limit": 60}), [])
    tags = (insights.hashtag_stats(media_rows) or [])[:10]

    metrics = {
        "likes": post.get("like_count"),
        "comments": post.get("comments_count"),
        "shares": post.get("share_count"),
        "saves": post.get("save_count"),
        "views": post.get("views_count"),
        "reach": post.get("reach_count"),
        "interactions": insights.interactions(post),
        "engagement_rate": insights.engagement_rate(post),
    }
    ctx = {
        "account": prof[0] if prof else {},
        "target_post": {
            "media_id": mid,
            "media_type": post.get("media_type"),
            "caption": (post.get("caption") or "")[:1500],
            "media_timestamp": post.get("media_timestamp"),
            "metrics": metrics,
        },
        "target_post_agent_findings": findings,
        "account_hashtag_history": tags,
        "best_hours_utc": posting.best_hours(media_rows),
    }
    summary = {
        "media_id": mid,
        "media_type": post.get("media_type"),
        "media_url": post.get("media_url"),
        "permalink": post.get("permalink"),
        "caption": post.get("caption") or "",
        "media_timestamp": post.get("media_timestamp"),
        "metrics": metrics,
        "run_id": run["id"] if run else None,
        "run_status": run.get("status") if run else None,
        "has_post_analysis": bool(findings),
        "agents_used": sorted(findings.keys()),
        "hashtag_history": bool(tags),
        "thin_data": not findings,
    }
    return ctx, summary


# ======================= existing / default media resolution =======================
async def fetch_image(url: str | None, max_side: int = 1440) -> bytes | None:
    """Download an Instagram CDN image safely. Never raises."""
    try:
        host = (urlparse(url or "").hostname or "").lower()
        if not any(host == h or host.endswith("." + h) for h in IMAGE_HOSTS):
            return None
        async with httpx.AsyncClient(timeout=20, follow_redirects=True) as c:
            r = await c.get(url)
        if r.status_code != 200 or not (r.headers.get("content-type") or "").startswith("image/") or len(r.content) > 8_000_000:
            return None
        return r.content
    except Exception:
        return None


async def resolve_default_media(account_id: str, media_id: str) -> tuple[list[tuple[bytes, int, int]], str | None, str]:
    """Use the target post's image when readable, else the account's latest synced image, else a bundled fallback image."""
    mine = {"account_id": f"eq.{account_id}"}
    rows = await supa.select("instagram_media", {**mine, "media_id": f"eq.{media_id}", "select": "media_id,media_type,media_url", "limit": 1})
    candidates: list[dict] = []
    if rows:
        candidates.append(rows[0])
    recent = await _safe(supa.select("instagram_media", {
        **mine,
        "select": "media_id,media_type,media_url",
        "order": "media_timestamp.desc",
        "limit": 15,
    }), [])
    for r in recent:
        if r.get("media_id") != media_id:
            candidates.append(r)

    for c in candidates:
        if c.get("media_type") in ("IMAGE", "CAROUSEL_ALBUM") and c.get("media_url"):
            raw = await fetch_image(c["media_url"])
            if raw:
                try:
                    prepared = media.normalise(raw)
                    label = "target_post" if c.get("media_id") == media_id else "account_latest"
                    return [prepared], c["media_url"], label
                except media.MediaError:
                    continue

    if FALLBACK_ART.is_file():
        prepared = media.normalise(FALLBACK_ART.read_bytes())
        return [prepared], None, "default_fallback"
    raise HTTPException(409, "No default media available. Upload your own photo to publish.")


async def _swap_media(draft: dict, new_media: list[dict], patch: dict) -> dict:
    old = {m["path"] for m in (draft.get("media") or []) if m.get("path")}
    rows = await supa.patch("post_drafts", {"id": f"eq.{draft['id']}"}, {
        "media": new_media,
        "media_type": "IMAGE" if len(new_media) == 1 else "CAROUSEL",
        "error": None,
        "updated_at": _now().isoformat(),
        **patch,
    })
    keep = {m["path"] for m in new_media if m.get("path")}
    for p in old - keep:
        await media.delete(p)
    return rows[0] if rows else {**draft, **patch}


async def attach_media_bytes(
    draft: dict,
    prepared: list[tuple[bytes, int, int]],
    source: str,
    prefix: str,
    media_url: str | None = None,
    source_media_id: str | None = None,
) -> dict:
    """Upload normalised JPEG(s) to private Storage and attach them to the draft."""
    account_id = draft["account_id"]
    saved = []
    try:
        for i, (jpg, w, h) in enumerate(prepared):
            path = f"{account_id}/{draft['id']}/{prefix}-{int(_now().timestamp())}-{i + 1}.jpg"
            await media.upload(path, jpg)
            item = {"path": path, "width": w, "height": h, "bytes": len(jpg)}
            if media_url and i == 0:
                item["media_url"] = media_url
            if source_media_id and i == 0:
                item["source_media_id"] = source_media_id
            saved.append(item)
        patch = {
            "source": source,
            "ai_generated": False,
            "status": "ready" if (draft.get("caption") or "").strip() else "draft",
        }
        return await _swap_media(draft, saved, patch)
    except Exception:
        for m in saved:
            await media.delete(m["path"])
        raise


async def attach_photos(draft: dict, prepared: list[tuple[bytes, int, int]]) -> dict:
    """Manual replacement via 'Use my own photo'."""
    return await attach_media_bytes(draft, prepared, source="upload", prefix="own")


# ======================= post-specific caption + hashtag generation =======================
def _post_copy_prompt(brief: str, ctx: dict) -> str:
    return f"""You are a focused Instagram Content & Hashtag Writer.
Write ONLY post-specific captions and hashtags for THIS exact analyzed Instagram post and its findings.
Do NOT output image prompts, overlay text, carousel slide instructions, or visual design directions.

USER NOTES / BRIEF (optional, any language):
\"\"\"{brief.strip() or '(none: write captions and hashtags grounded in this target post and its agent findings)'}\"\"\"

TARGET POST & PRIOR AGENT FINDINGS:
{json.dumps(ctx, ensure_ascii=False, default=str)[:24000]}

RULES
1. Base every choice strictly on the target post's metrics, original caption, and its agent findings (Post Analysis, Audience Discovery, Hashtag Research, Growth Optimization, Master Growth Report).
2. If `target_post_agent_findings` is empty, set `confidence` to "low" and state in `confidence_reason` that no prior agent analysis run exists for this post yet.
3. Never invent prices, offers, testimonials, dates, places, or metrics not present in the context or user brief.
4. Language: match the language of the user brief if given, else match the language of the target post's caption, else English.
5. Give 3 genuinely distinct `caption_options` (e.g., story-led, direct value, conversation-starter). Keep the first line under 125 characters. No engagement bait ("like and follow", "tag 3 friends").
6. Give 3 to 10 relevant, post-specific `hashtags` (without the `#` sign), prioritizing tags supported by the post's Hashtag Research findings and account hashtag history.
7. Include a concise `rationale` (1-3 sentences) explaining how the caption and hashtags connect to this specific post's metrics and findings.

Return ONLY this JSON object:
{{"caption_options": [{{"label": "...", "caption": "...", "why": "..."}}, {{"label": "...", "caption": "...", "why": "..."}}, {{"label": "...", "caption": "...", "why": "..."}}],
 "hashtags": ["tag1", "tag2"],
 "rationale": "...",
 "evidence_used": ["specific metric or agent finding used"],
 "risks": ["optional things to verify before publishing"],
 "confidence": "low|medium|high",
 "confidence_reason": "..."}}"""


def _sanitize_copy(raw: dict, media_id: str, run_id: str | None) -> dict:
    opts = []
    for o in (raw.get("caption_options") or [])[:3]:
        if isinstance(o, dict) and str(o.get("caption") or "").strip():
            opts.append({
                "label": str(o.get("label") or "Option")[:40],
                "caption": str(o["caption"]).strip()[:2000],
                "why": str(o.get("why") or "")[:300],
            })
    if not opts:
        raise ValueError("The agent did not return a caption")
    lst = lambda k, n: [str(x)[:300] for x in (raw.get(k) or []) if x][:n] if isinstance(raw.get(k), list) else []
    conf = str(raw.get("confidence") or "low").lower()
    return {
        "target_media_id": media_id,
        "target_run_id": run_id,
        "caption_options": opts,
        "hashtags": posting.clean_hashtags(raw.get("hashtags"))[:12],
        "rationale": str(raw.get("rationale") or "")[:600],
        "evidence_used": lst("evidence_used", 8),
        "risks": lst("risks", 6),
        "confidence": conf if conf in ("low", "medium", "high") else "low",
        "confidence_reason": str(raw.get("confidence_reason") or "")[:300],
    }


async def call_json(prompt: str, images: list[bytes] | None = None) -> dict:
    """Gemini text/vision -> JSON."""
    return await posting.call_gemini(prompt, images or [])


async def generate_for_post(
    draft: dict,
    account_id: str,
    media_id: str,
    run_id: str | None = None,
    brief: str = "",
) -> dict:
    """Generate post-specific caption, hashtags, and rationale for a draft targeting `media_id`."""
    ctx, summary = await build_post_context(account_id, media_id, run_id)
    images: list[bytes] = []
    for m in (draft.get("media") or [])[:1]:
        if m.get("path"):
            try:
                images.append(await media.download(m["path"]))
            except Exception:
                pass

    prompt = _post_copy_prompt(brief or draft.get("brief") or "", ctx)
    async with posting._generate_lock:
        out = _sanitize_copy(await call_json(prompt, images), media_id, summary.get("run_id"))

    concept = {
        **(draft.get("concept") or {}),
        "target_media_id": media_id,
        "target_run_id": summary.get("run_id"),
        "rationale": out["rationale"],
    }
    patch = {
        "status": "ready",
        "brief": (brief if brief is not None else draft.get("brief") or "").strip()[:3000],
        "caption": out["caption_options"][0]["caption"],
        "hashtags": out["hashtags"],
        "alt_text": "",
        "concept": concept,
        "agent_output": out,
        "context_summary": summary,
        "best_hours": ctx["best_hours_utc"],
        "error": None,
        "updated_at": _now().isoformat(),
    }
    rows = await supa.patch("post_drafts", {"id": f"eq.{draft['id']}"}, patch)
    return rows[0] if rows else {**draft, **patch}
