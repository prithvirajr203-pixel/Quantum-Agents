"""POSTING AGENT: images + a short brief -> (reads this account's own results and the 10 growth agents' findings) ->
caption / hashtags / alt text / best time -> the user approves -> published through the official Instagram API ->
the new post goes straight into the growth pipeline. Nothing is ever published without the user's approval."""
import asyncio
import base64
import datetime as dt
import json
import logging
import re
import unicodedata

import httpx

from . import accounts, crypto, insights, instagram as ig, jobs, media, supa, sync
from .config import GEMINI_API_KEY, GEMINI_MODEL, POSTING_DAILY_LIMIT

log = logging.getLogger("yge.posting")
GEMINI_BASE = "https://generativelanguage.googleapis.com"
CAPTION_MAX, HASHTAG_MAX, ALT_MAX = 2200, 30, 1000
SIGNED_URL_SECONDS = 7200            # Instagram downloads the file itself; give it plenty of time
POLL_SECONDS, POLL_TRIES = 3, 60     # images are ready within seconds; give up after ~3 minutes
_bg: set[asyncio.Task] = set()
_generate_lock = asyncio.Lock()      # one Gemini call at a time keeps the free-tier limits sane


def spawn(coro):
    t = asyncio.create_task(coro)
    _bg.add(t)
    t.add_done_callback(_bg.discard)


def _now() -> dt.datetime:
    return dt.datetime.now(dt.timezone.utc)


def _parse(ts: str | None) -> dt.datetime | None:
    try:
        d = dt.datetime.fromisoformat(str(ts).replace("Z", "+00:00"))
        return d if d.tzinfo else d.replace(tzinfo=dt.timezone.utc)
    except Exception:
        return None


# ======================= text rules =======================
def clean_hashtags(items) -> list[str]:
    """'#Chennai Food!' -> 'ChennaiFood'. Keeps letters/digits/marks of ANY script (Tamil, Hindi ...), drops the rest."""
    out, seen = [], set()
    for raw in items or []:
        tag = "".join(ch for ch in str(raw) if ch == "_" or unicodedata.category(ch)[0] in "LNM")
        if 2 <= len(tag) <= 60 and tag.lower() not in seen:
            seen.add(tag.lower())
            out.append(tag)
    return out


def full_caption(caption: str, hashtags: list[str]) -> str:
    tags = " ".join(f"#{t}" for t in hashtags)
    return (caption.rstrip() + ("\n\n" + tags if tags else "")).strip()


def check_post(caption: str, hashtags: list[str], media_count: int) -> list[str]:
    """Deterministic safety / quality warnings (shown to the user; the hard limits also block publishing)."""
    w, full = [], full_caption(caption or "", hashtags or [])
    if not (caption or "").strip():
        w.append("The caption is empty.")
    if len(full) > CAPTION_MAX:
        w.append(f"Caption + hashtags are {len(full)} characters. Instagram allows {CAPTION_MAX}.")
    n_tags = len(re.findall(r"#\S+", full))
    if n_tags > HASHTAG_MAX:
        w.append(f"{n_tags} hashtags. Instagram allows {HASHTAG_MAX}.")
    elif n_tags > 15:
        w.append("More than 15 hashtags looks spammy and rarely helps reach. 3 to 10 relevant ones work better.")
    if re.search(r"https?://", caption or ""):
        w.append("Links in captions are not clickable on Instagram. Use 'link in bio' instead.")
    if re.search(r"(?i)\b(like (and|&) (follow|share)|tag \d+ friends|follow for follow|f4f|l4l)\b", caption or ""):
        w.append("This reads like engagement bait, which Instagram demotes. Rephrase it as a real question or invitation.")
    if not 1 <= media_count <= 10:
        w.append("A post needs 1 to 10 images.")
    return w


def hard_errors(caption: str, hashtags: list[str], media_count: int) -> list[str]:
    full = full_caption(caption or "", hashtags or [])
    errs = []
    if not (caption or "").strip():
        errs.append("Write or generate a caption first.")
    if len(full) > CAPTION_MAX:
        errs.append(f"Caption + hashtags are {len(full)} characters (maximum {CAPTION_MAX}).")
    if len(re.findall(r"#\S+", full)) > HASHTAG_MAX:
        errs.append(f"Too many hashtags (maximum {HASHTAG_MAX}).")
    if not 1 <= media_count <= 10:
        errs.append("A post needs 1 to 10 images.")
    return errs


# ======================= what the agent knows about THIS account =======================
def best_hours(media_rows: list[dict], min_posts: int = 8) -> dict:
    """Which hour of day (UTC) this account's own posts got the most interactions. Honest about small samples."""
    buckets: dict[int, list[int]] = {}
    for m in media_rows:
        d = _parse(m.get("media_timestamp"))
        if d:
            buckets.setdefault(d.astimezone(dt.timezone.utc).hour, []).append(insights.interactions(m))
    n = sum(len(v) for v in buckets.values())
    if n < min_posts:
        return {"enough_data": False, "posts": n, "hours": [], "note": f"Only {n} posts so far; at least {min_posts} are needed for a time suggestion."}
    rows = [{"hour_utc": h, "avg_interactions": round(sum(v) / len(v)), "posts": len(v)} for h, v in buckets.items() if len(v) >= 2]
    rows.sort(key=lambda r: r["avg_interactions"], reverse=True)
    return {"enough_data": bool(rows), "posts": n, "hours": rows[:3],
            "note": f"Based on your last {n} posts. A hint, not a promise: it shows what happened, not why."}


async def _safe(coro, default):
    try:
        return await coro
    except Exception:
        return default


async def build_context(account_id: str) -> tuple[dict, dict]:
    """(context for the model, small summary shown to the user)."""
    mine = {"account_id": f"eq.{account_id}"}
    prof = await _safe(supa.select("instagram_profile", {**mine, "select": "username,followers_count,biography", "limit": 1}), [])
    media_rows = await _safe(supa.select("instagram_media", {**mine, "select": "*", "order": "media_timestamp.desc", "limit": 60}), [])
    ranked = sorted(media_rows, key=insights.interactions, reverse=True)
    by_type: dict[str, list[int]] = {}
    for m in media_rows:
        by_type.setdefault(m.get("media_type") or "?", []).append(insights.interactions(m))
    formats = {k: {"posts": len(v), "avg_interactions": round(sum(v) / len(v))} for k, v in by_type.items()}
    tags = (insights.hashtag_stats(media_rows) or [])[:8]
    hours = best_hours(media_rows)
    exps = await _safe(supa.select("growth_experiments", {**mine, "status": "eq.running", "select": "title,metric,hypothesis"}), [])

    async def latest(table: str, field: str, label: str):
        rows = await _safe(supa.select(table, {**mine, "select": f"created_at,{field}", "order": "created_at.desc", "limit": 1}), [])
        return (label, (rows[0].get(field) or "")[:3500]) if rows and rows[0].get(field) else None

    found = [x for x in await asyncio.gather(
        latest("growth_optimization_1", "optimization_result", "growth_optimization"),
        latest("hashtag_research_1", "research_result", "hashtag_research"),
        latest("audience_research_1", "research_result", "audience_research"),
        latest("follower_growth_1", "growth_result", "follower_growth"),
        latest("master_growth_reports", "final_report", "master_growth_report"),
    ) if x]
    findings = dict(found)
    ctx = {
        "account": prof[0] if prof else {},
        "top_posts": [{"type": m.get("media_type"), "interactions": insights.interactions(m), "reach": m.get("reach_count"),
                       "caption_start": (m.get("caption") or "")[:140]} for m in ranked[:5]],
        "weakest_posts": [{"type": m.get("media_type"), "interactions": insights.interactions(m), "caption_start": (m.get("caption") or "")[:100]} for m in ranked[-3:]] if len(ranked) > 8 else [],
        "format_performance": formats, "hashtag_performance": tags, "best_hours_utc": hours,
        "running_experiments": exps, "growth_agent_findings": findings,
    }
    summary = {"posts_analysed": len(media_rows), "growth_agent_reports_used": sorted(findings.keys()),
               "hashtag_history": bool(tags), "time_hint": hours.get("enough_data", False),
               "thin_data": len(media_rows) < 8 and not findings}
    return ctx, summary


# ======================= the agent =======================
def build_prompt(brief: str, ctx: dict, n_images: int, summary: dict) -> str:
    return f"""You are the Posting Agent of an Instagram growth system: a careful social-media strategist and copywriter.
You are preparing ONE Instagram feed post ({n_images} image{'s' if n_images != 1 else ''} attached, in order) for the account below.

USER BRIEF (verbatim; may be in any language):
\"\"\"{brief.strip() or '(none: describe the post from the images alone)'}\"\"\"

ACCOUNT KNOWLEDGE (real data from this account and from its growth agents; may be thin or empty):
{json.dumps(ctx, ensure_ascii=False, default=str)[:24000]}

RULES
1. Describe only what you can see in the images and what the brief says. Never invent prices, dates, places, people, offers, statistics or claims.
2. Use the account knowledge to decide tone, format, hashtags and hook. Every important choice must be backed by an item in "evidence_used". If the knowledge is thin or empty, say so and set confidence to "low". Do not pretend to know the audience.
3. Write the captions in the language of the brief. If the brief names a language, use that one. If there is no brief, use the language already used in the account's top captions, else English.
4. Caption: the first line is a hook (under 125 characters, because Instagram cuts the text there). Natural voice, no engagement bait ("like if...", "tag 3 friends", follow-for-follow), no clickbait, no health, money or result guarantees.
5. Hashtags: 3 to 10, relevant to this exact post, a mix of niche and broader tags, no banned or spammy tags, no repeats. Prefer tags the account's hashtag history shows working. Do not claim a tag is trending.
6. Give 3 genuinely different caption options (for example story-led, short and punchy, question-led).
7. alt_text: one factual sentence (under 400 characters) describing the first image for people who cannot see it.
8. "improvements": concrete upgrades the user could still make before posting (crop, text overlay, a stronger first image ...). "risks": anything that could break Instagram rules or hurt the brand (copyrighted music or logos, faces of minors, misleading claims, private data). Empty lists are fine.

Return ONLY this JSON object:
{{"topic": "...", "content_category": "...", "target_audience": ["..."],
 "caption_options": [{{"label": "...", "caption": "...", "why": "..."}}, {{...}}, {{...}}],
 "hashtags": ["without the # sign"], "alt_text": "...",
 "evidence_used": ["which account data drove which choice"], "improvements": ["..."], "risks": ["..."],
 "confidence": "low|medium|high", "confidence_reason": "..."}}"""


async def call_gemini(prompt: str, images: list[bytes]) -> dict:
    """Gemini with vision. Retries busy/rate-limited responses. (tests replace this function)"""
    if not GEMINI_API_KEY:
        raise RuntimeError("GEMINI_API_KEY is not set in .env")
    parts = [{"text": prompt}] + [{"inline_data": {"mime_type": "image/jpeg", "data": base64.b64encode(b).decode()}} for b in images]
    payload = {"contents": [{"role": "user", "parts": parts}], "generationConfig": {"temperature": 0.6, "responseMimeType": "application/json"}}
    last = "Gemini failed"
    async with httpx.AsyncClient(timeout=120) as c:
        for attempt in range(3):
            r = await c.post(f"{GEMINI_BASE}/v1beta/models/{GEMINI_MODEL}:generateContent", params={"key": GEMINI_API_KEY}, json=payload)
            if r.status_code in (429, 500, 502, 503):
                last = f"Gemini {r.status_code} (busy or rate limited)"
                await asyncio.sleep(5 * (attempt + 1))
                continue
            if r.status_code != 200:
                raise RuntimeError(f"Gemini {r.status_code}: {r.text[:200]}")
            text = r.json()["candidates"][0]["content"]["parts"][0]["text"].strip()
            text = text.removeprefix("```json").removeprefix("```").removesuffix("```").strip()
            return json.loads(text)
    raise RuntimeError(last)


def sanitize(raw: dict) -> dict:
    opts = []
    for o in (raw.get("caption_options") or [])[:3]:
        if isinstance(o, dict) and str(o.get("caption") or "").strip():
            opts.append({"label": str(o.get("label") or "Option")[:40], "caption": str(o["caption"]).strip()[:2000], "why": str(o.get("why") or "")[:300]})
    if not opts:
        raise ValueError("The agent did not return a caption")
    lst = lambda k, n: [str(x)[:300] for x in (raw.get(k) or []) if x][:n] if isinstance(raw.get(k), list) else []
    conf = str(raw.get("confidence") or "low").lower()
    return {
        "topic": str(raw.get("topic") or "")[:200], "content_category": str(raw.get("content_category") or "")[:100],
        "target_audience": lst("target_audience", 6), "caption_options": opts,
        "hashtags": clean_hashtags(raw.get("hashtags"))[:12], "alt_text": str(raw.get("alt_text") or "")[:ALT_MAX],
        "evidence_used": lst("evidence_used", 8), "improvements": lst("improvements", 6), "risks": lst("risks", 6),
        "confidence": conf if conf in ("low", "medium", "high") else "low", "confidence_reason": str(raw.get("confidence_reason") or "")[:300],
    }


async def generate(draft: dict) -> dict:
    """Runs the agent for a draft. Returns the updated row. Raises RuntimeError with a user-readable message."""
    paths = [m["path"] for m in (draft.get("media") or [])]
    if not paths:
        raise RuntimeError("This draft has no images.")
    ctx, summary = await build_context(draft["account_id"])
    images = []
    for p in paths[:4]:                      # the first four images are enough to understand the post
        images.append(await media.download(p))
    prompt = build_prompt(draft.get("brief") or "", ctx, len(paths), summary)
    async with _generate_lock:
        out = sanitize(await call_gemini(prompt, images))
    first = out["caption_options"][0]["caption"]
    patch = {"status": "ready", "caption": first, "hashtags": out["hashtags"], "alt_text": out["alt_text"] if len(paths) == 1 else "",
             "agent_output": out, "context_summary": summary, "best_hours": ctx["best_hours_utc"], "error": None,
             "updated_at": _now().isoformat()}
    rows = await supa.patch("post_drafts", {"id": f"eq.{draft['id']}"}, patch)
    return rows[0] if rows else {**draft, **patch}


# ======================= publishing =======================
async def published_last_24h(account_id: str) -> int:
    cutoff = (_now() - dt.timedelta(hours=24)).isoformat()
    return await supa.count("post_drafts", {"account_id": f"eq.{account_id}", "status": "eq.published", "published_at": f"gt.{cutoff}"})


async def _fail(draft_id: str, message: str):
    await supa.patch("post_drafts", {"id": f"eq.{draft_id}"}, {"status": "failed", "error": message[:500], "updated_at": _now().isoformat()})


def _publish_error_text(e: ig.IGError) -> str:
    if e.is_permission:
        return ("Instagram refused to publish: this access token has no publishing permission. Generate a new token that includes "
                "'instagram_business_content_publish' (together with 'instagram_business_basic') and reconnect on the Account page.")
    if e.is_auth:
        return "Your Instagram token has expired. Reconnect on the Account page, then retry."
    if e.subcode == 2207051 or "limit" in e.message.lower() and "publish" in e.message.lower():
        return "Instagram's daily publishing limit for this account has been reached. Try again later."
    return e.friendly()


async def publish_draft(draft: dict) -> dict:
    """The draft is already claimed (status=publishing). Never raises: the outcome is written to the row."""
    did, account_id = draft["id"], draft["account_id"]
    try:
        rows = await supa.select("instagram_connections", {"account_id": f"eq.{account_id}", "select": "*", "limit": 1})
        conn = rows[0] if rows else None
        if not conn or conn.get("status") != "active":
            return await _fail(did, "Your Instagram connection needs attention. Reconnect on the Account page, then retry.")
        paths = [m["path"] for m in draft.get("media") or []]
        errs = hard_errors(draft.get("caption") or "", draft.get("hashtags") or [], len(paths))
        if errs:
            return await _fail(did, " ".join(errs))
        if await published_last_24h(account_id) >= POSTING_DAILY_LIMIT:
            return await _fail(did, f"Daily posting limit of {POSTING_DAILY_LIMIT} reached. Posting too often hurts reach. Retry tomorrow, or ask the admin to raise POSTING_DAILY_LIMIT.")
        token = crypto.decrypt(conn["token_encrypted"])
        caption = full_caption(draft["caption"], draft.get("hashtags") or [])
        async with httpx.AsyncClient(timeout=30) as c:
            quota = await ig.get_publishing_limit(token, account_id, c)
            if quota and quota["used"] >= quota["total"]:
                return await _fail(did, f"Instagram allows {quota['total']} API posts per 24 hours and {quota['used']} are used. Try again later.")
            urls = await media.sign_many(paths, SIGNED_URL_SECONDS)
            if any(u is None for u in urls):
                return await _fail(did, "Could not create secure links for the images. Re-upload them and retry.")

            if len(urls) == 1:
                params = {"image_url": urls[0], "caption": caption}
                if draft.get("alt_text"):
                    params["alt_text"] = draft["alt_text"][:ALT_MAX]
                creation_id = await ig.create_container(token, account_id, params, c)
            else:
                children = []
                for u in urls:
                    cid = await ig.create_container(token, account_id, {"image_url": u, "is_carousel_item": "true"}, c)
                    await _wait_finished(token, cid, c)
                    children.append(cid)
                creation_id = await ig.create_container(token, account_id, {"media_type": "CAROUSEL", "children": ",".join(children), "caption": caption}, c)
            await supa.patch("post_drafts", {"id": f"eq.{did}"}, {"creation_id": creation_id})
            await _wait_finished(token, creation_id, c)
            media_id = await ig.publish_container(token, account_id, creation_id, c)
            info = await ig.get_media_info(token, media_id, c)

        now = _now().isoformat()
        rows = await supa.patch("post_drafts", {"id": f"eq.{did}"}, {
            "status": "published", "published_media_id": media_id, "permalink": info.get("permalink"), "published_at": now,
            "error": None, "updated_at": now})
        await _after_publish(conn, draft, media_id, info, caption)
        return rows[0] if rows else draft
    except ig.IGError as e:
        log.warning("publish %s failed: %s", did, e)
        if e.is_auth:
            await sync.mark(account_id, status="error", last_error=e.friendly()[:300])
        await _fail(did, _publish_error_text(e))
    except crypto.CryptoError as e:
        await _fail(did, str(e))
    except Exception as e:
        log.exception("publish %s crashed", did)
        await _fail(did, f"Publishing failed: {e}")


async def _wait_finished(token: str, container_id: str, client):
    for _ in range(POLL_TRIES):
        st = await ig.container_status(token, container_id, client)
        code = st.get("status_code")
        if code in ("FINISHED", "PUBLISHED"):
            return
        if code in ("ERROR", "EXPIRED"):
            raise ig.IGError(f"Instagram could not process the image ({code}{', code ' + str(st['status']) if st.get('status') else ''}). "
                             "Check that the image is a normal photo and try again.")
        await asyncio.sleep(POLL_SECONDS)
    raise ig.IGError("Instagram took too long to process the image. Nothing was published; please retry.")


async def _after_publish(conn: dict, draft: dict, media_id: str, info: dict, caption: str):
    """Closes the loop: the new post enters the growth pipeline (analysis agents) and the dashboard data."""
    try:
        await supa.insert("detected_posts", {
            "account_id": conn["account_id"], "media_id": media_id,
            "media_type": "CAROUSEL_ALBUM" if draft.get("media_type") == "CAROUSEL" else "IMAGE", "caption": caption,
            "permalink": info.get("permalink"), "media_timestamp": _now().isoformat(), "status": "new"},
            upsert_on="media_id", ignore_dupes=True)
        await jobs.auto_trigger_new_posts()
    except Exception:
        log.exception("could not hand the new post to the growth agents")
    spawn(sync.sync_account(conn))


async def claim(draft_id: str) -> dict | None:
    """Atomic: only ONE caller wins a scheduled draft, so a post can never be published twice."""
    cur = await supa.select("post_drafts", {"id": f"eq.{draft_id}", "select": "attempts", "limit": 1})
    attempts = (cur[0].get("attempts") or 0) if cur else 0
    rows = await supa.patch("post_drafts", {"id": f"eq.{draft_id}", "status": "eq.scheduled"},
                            {"status": "publishing", "publishing_started_at": _now().isoformat(), "attempts": attempts + 1, "error": None})
    return rows[0] if rows else None


async def publish_due() -> int:
    """Every minute (and right after an approval): publish what is due."""
    due = await supa.select("post_drafts", {"status": "eq.scheduled", "scheduled_at": f"lte.{_now().isoformat()}",
                                            "order": "scheduled_at.asc", "limit": 20, "select": "*"})
    sem = asyncio.Semaphore(3)

    async def one(d):
        async with sem:
            claimed = await claim(d["id"])
            if claimed:
                await publish_draft(claimed)
                return 1
            return 0

    return sum(await asyncio.gather(*[one(d) for d in due])) if due else 0


async def fail_stuck_publishing():
    """A crash in the middle of publishing is NOT retried automatically: a retry could post twice."""
    cutoff = (_now() - dt.timedelta(minutes=20)).isoformat()
    await supa.patch("post_drafts", {"status": "eq.publishing", "publishing_started_at": f"lt.{cutoff}"},
                     {"status": "failed", "error": "Publishing was interrupted. Check your Instagram profile first; if the post is not there, press Retry.",
                      "updated_at": _now().isoformat()})