import asyncio
import datetime as dt
import hmac
import logging
import os
import re
from contextlib import asynccontextmanager
from urllib.parse import urlparse

import httpx
from apscheduler.schedulers.asyncio import AsyncIOScheduler
from apscheduler.triggers.cron import CronTrigger
from fastapi import APIRouter, Depends, FastAPI, Header, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel

# multi-user layer: accounts, crypto, instagram, sync  (new files)
from . import accounts, audit, auth, crypto, insights, instagram as ig, jobs, media, posting, posting_routes, reels, reports, runs as runs_mod, settings as app_settings, supa, sync
from .accounts import current_account, scope
from .config import (APP_NAME, CORS_ORIGINS, GEMINI_API_KEY, IG_APP_SECRET, INTERNAL_API_KEY, MONITOR_MINUTES,
                     N8N_MULTIUSER_READY, N8N_WEBHOOK_URL, POSTING_AGENT_KEY, ROOT, SIGNUP_ENABLED, SIGNUP_INVITE_CODE,
                     SYNC_HOURS)

log = logging.getLogger("yge")

# step order == n8n agent order
STEPS = [
    ("post_analysis", "post_analysis", "analysis_result", "Post Analysis"),
    ("audience", "audience_research_1", "research_result", "Audience Discovery"),
    ("hashtags", "hashtag_research_1", "research_result", "Hashtag Research"),
    ("competitors", "competitor_research_1", "research_result", "Competitor Research"),
    ("engagement", "engagement_strategy_1", "strategy_result", "Engagement"),
    ("distribution", "content_distribution_1", "distribution_result", "Content Distribution"),
    ("growth", "follower_growth_1", "growth_result", "Follower Growth"),
    ("analytics", "instagram_analytics_1", "analytics_result", "Analytics"),
    ("optimization", "growth_optimization_1", "optimization_result", "Growth Optimization"),
    ("master", "master_growth_reports", "final_report", "Master Growth Report"),
]
# every table that holds one user's data ("disconnect + delete my data")
USER_DATA_TABLES = [
    "engagement_records", "instagram_comments", "account_daily_snapshots", "instagram_account_insights",
    "instagram_media", "instagram_profile", "growth_runs", "post_analysis", "audience_research_1",
    "hashtag_research_1", "competitor_research_1", "engagement_strategy_1", "content_distribution_1",
    "follower_growth_1", "instagram_analytics_1", "growth_optimization_1", "master_growth_reports", "instagram_posts",
    "reel_analysis", "daily_reports", "growth_experiments", "detected_posts", "post_drafts", "account_style_profiles",
]
# People who may change global settings / read the audit log. Comma separated in .env: ADMIN_EMAILS=you@mail.com
ADMINS = {e.strip().lower() for e in os.getenv("ADMIN_EMAILS", "").split(",") if e.strip()}

scheduler = AsyncIOScheduler()
_bg: set[asyncio.Task] = set()  # keep references so background tasks are not garbage-collected


def _spawn(coro):
    t = asyncio.create_task(coro)
    _bg.add(t)
    t.add_done_callback(_bg.discard)


async def configure_schedule():
    """(Re)build the configurable daily schedule from saved settings."""
    st = await app_settings.get_all()
    tz = st["timezone"]
    for jid in ("morning", "afternoon", "evening", "comments"):
        if scheduler.get_job(jid):
            scheduler.remove_job(jid)
    scheduler.add_job(jobs.scheduled_report, CronTrigger(hour=st["morning_hour"], timezone=tz), args=["morning"], id="morning")
    scheduler.add_job(jobs.analyze_pending_comments, CronTrigger(hour=st["afternoon_hour"], timezone=tz), id="afternoon")
    scheduler.add_job(jobs.scheduled_report, CronTrigger(hour=st["evening_hour"], timezone=tz), args=["evening"], id="evening")
    scheduler.add_job(jobs.analyze_pending_comments, "interval", minutes=st["comment_minutes"], id="comments", max_instances=1, coalesce=True)


@asynccontextmanager
async def lifespan(app: FastAPI):
    scheduler.add_job(jobs.fail_stuck_runs, "interval", minutes=5, id="watchdog", max_instances=1, coalesce=True)
    scheduler.add_job(jobs.auto_trigger_new_posts, "interval", minutes=1, id="autotrigger", max_instances=1, coalesce=True)
    # multi-user: sync EVERY connected account, and keep their 60-day tokens alive
    scheduler.add_job(sync.sync_all, "interval", hours=max(SYNC_HOURS, 0.25), id="sync_all", max_instances=1, coalesce=True,
                      next_run_time=dt.datetime.now(dt.timezone.utc) + dt.timedelta(seconds=45))
    scheduler.add_job(sync.refresh_tokens, "interval", hours=24, id="refresh_tokens", max_instances=1, coalesce=True)
    # replaces the n8n 'Monitor' workflow: looks for NEW posts on every connected account
    scheduler.add_job(sync.check_new_posts_all, "interval", minutes=max(MONITOR_MINUTES, 1), id="monitor", max_instances=1, coalesce=True)
    # Posting Agent: publish approved posts when they are due
    scheduler.add_job(posting.publish_due, "interval", minutes=1, id="publish_due", max_instances=1, coalesce=True)
    scheduler.add_job(posting.fail_stuck_publishing, "interval", minutes=5, id="publish_watchdog", max_instances=1, coalesce=True)
    scheduler.start()
    try:
        await configure_schedule()
    except Exception as e:  # DB not ready yet: keep API alive
        print("schedule setup skipped:", e)
    yield
    scheduler.shutdown(wait=False)


app = FastAPI(title=f"{APP_NAME} API", lifespan=lifespan)
app.add_middleware(CORSMiddleware, allow_origins=CORS_ORIGINS, allow_methods=["*"], allow_headers=["*"])
api = APIRouter(prefix="/api")                                                      # public
user_api = APIRouter(prefix="/api", dependencies=[Depends(auth.current_user)])     # logged in (Instagram not needed yet)
protected = APIRouter(prefix="/api", dependencies=[Depends(current_account)])      # logged in AND Instagram connected
who = lambda u: (u or {}).get("email", "user")

DIGITS = re.compile(r"\d{5,32}")
UUID = re.compile(r"[0-9a-fA-F-]{36}")


def _need_digits(v: str, what: str = "id") -> str:
    if not DIGITS.fullmatch(v or ""):
        raise HTTPException(400, f"Invalid {what}")
    return v


def _need_uuid(v: str) -> str:
    if not UUID.fullmatch(v or ""):
        raise HTTPException(400, "Invalid id")
    return v


def is_admin(user: dict) -> bool:
    return (user.get("email") or "").lower() in ADMINS


async def require_admin(user: dict = Depends(auth.current_user)) -> dict:
    if not is_admin(user):
        raise HTTPException(403, "Only the admin can do this")
    return user


async def _audit(actor, action, details=None):
    try:
        await audit.log(actor, action, details or {})
    except Exception:
        log.exception("audit failed")


# ---------------- public ----------------
@api.get("/health")
async def health():
    return {"ok": True, "gemini": bool(GEMINI_API_KEY), "n8n": N8N_WEBHOOK_URL, "app_name": APP_NAME,
            "encryption": bool(crypto.ENCRYPTION_KEY), "n8n_multiuser": N8N_MULTIUSER_READY, "signup_open": SIGNUP_ENABLED, "invite_required": bool(SIGNUP_INVITE_CODE)}


class LoginBody(BaseModel):
    email: str
    password: str


class SignupBody(LoginBody):
    invite_code: str = ""


@api.post("/auth/login")
async def login(b: LoginBody):
    d = await auth.login(b.email, b.password)
    await _audit(d["email"], "login")
    return d


@api.post("/auth/signup")
async def signup(b: SignupBody):
    d = await auth.signup(b.email, b.password, b.invite_code)
    await _audit(d["email"], "signup")
    return d


# ---------------- Posting Agent -> Growth Engine hook (machine to machine) ----------------
class NewPostHook(BaseModel):
    media_id: str
    account_id: str = ""   # the Instagram account that published it. Optional while only ONE account is connected.
    caption: str = ""
    permalink: str = ""
    media_type: str = ""
    published_at: str | None = None


@api.post("/hooks/new-post")
async def hook_new_post(b: NewPostHook, x_posting_agent_key: str | None = Header(default=None)):
    """Your existing Posting Agent calls this right after it publishes a post (see docs/POSTING_AGENT.md)."""
    if not POSTING_AGENT_KEY:
        raise HTTPException(503, "Posting Agent hook is disabled: set POSTING_AGENT_KEY in .env")
    if not x_posting_agent_key or not hmac.compare_digest(x_posting_agent_key, POSTING_AGENT_KEY):
        raise HTTPException(401, "Invalid key")
    media_id = b.media_id.strip()
    if not re.fullmatch(r"\d{6,32}", media_id):
        raise HTTPException(400, "media_id must be the numeric Instagram media id")
    account_id = re.sub(r"\s+", "", b.account_id)
    if account_id:
        if not DIGITS.fullmatch(account_id):
            raise HTTPException(400, "account_id must be numeric")
        found = await supa.select("instagram_connections", {"account_id": f"eq.{account_id}", "status": "eq.active", "select": "account_id", "limit": 1})
        if not found:
            raise HTTPException(404, "That Instagram account is not connected (or needs reconnecting)")
    else:
        conns = await supa.select("instagram_connections", {"status": "eq.active", "select": "account_id", "limit": 2})
        if len(conns) != 1:
            raise HTTPException(400, "account_id is required because more than one Instagram account is connected")
        account_id = conns[0]["account_id"]
    existing = await supa.select("detected_posts", {"media_id": f"eq.{media_id}", "select": "status,run_id", "limit": 1})
    if existing:
        return {"ok": True, "duplicate": True, "status": existing[0]["status"], "run_id": existing[0]["run_id"]}
    await supa.insert("detected_posts", {
        "account_id": account_id, "media_id": media_id, "media_type": b.media_type or None,
        "caption": b.caption, "permalink": b.permalink or None,
        "media_timestamp": b.published_at or dt.datetime.now(dt.timezone.utc).isoformat(), "status": "new"})
    await _audit("posting-agent", "new_post_received", {"media_id": media_id, "account_id": account_id})
    await jobs.auto_trigger_new_posts()   # starts the agents now if auto-analysis is on and no run is active for that account
    row = (await supa.select("detected_posts", {"media_id": f"eq.{media_id}", "select": "status,run_id", "limit": 1}))[0]
    return {"ok": True, "duplicate": False, "status": row["status"], "run_id": row["run_id"]}


# ---------------- Reels (video understanding) ----------------
class ReelBody(BaseModel):
    media_id: str
    media_url: str | None = None
    run_id: str | None = None
    caption: str = ""


@api.post("/internal/reel-analysis")
async def internal_reel(b: ReelBody, x_internal_key: str | None = Header(default=None)):
    """Called by the n8n main workflow for VIDEO posts. Always answers 200 with ok true/false so n8n can continue.
    Needs no token: it only receives the public video URL. The stored row is tagged with the run's own account."""
    if not INTERNAL_API_KEY:
        raise HTTPException(503, "Disabled: set INTERNAL_API_KEY in .env")
    if not x_internal_key or not hmac.compare_digest(x_internal_key, INTERNAL_API_KEY):
        raise HTTPException(401, "Invalid key")
    if not b.media_url:
        return {"ok": False, "text": "", "note": "n8n did not send a video URL"}
    account_id = None
    if b.run_id and UUID.fullmatch(b.run_id):
        run = await supa.select("growth_runs", {"id": f"eq.{b.run_id}", "select": "account_id", "limit": 1})
        account_id = run[0].get("account_id") if run else None
    r = await reels.analyze(b.media_id, b.media_url, b.caption, b.run_id, actor="n8n", source="pipeline", account_id=account_id)
    return {"ok": r["ok"], "text": r["text"], "note": r["note"]}


@protected.get("/reels/{media_id}/analysis")
async def reel_analysis(media_id: str, conn: dict = Depends(current_account)):
    _need_digits(media_id, "post id")
    rows = await supa.select("reel_analysis", scope({"media_id": f"eq.{media_id}", "order": "created_at.desc", "limit": 1, "select": "*"}, conn))
    return rows[0] if rows else {"analysis": None}


@protected.post("/reels/{media_id}/analyze")
async def reel_analyze_now(media_id: str, user: dict = Depends(auth.current_user), conn: dict = Depends(current_account)):
    _need_digits(media_id, "post id")
    rows = await supa.select("instagram_media", scope({"media_id": f"eq.{media_id}", "select": "media_type,media_url,caption", "limit": 1}, conn))
    if not rows:
        raise HTTPException(404, "Post not found in your synced posts. Press “Sync now” on the Account page.")
    if rows[0]["media_type"] != "VIDEO":
        raise HTTPException(400, "This post is not a Reel / video")
    if not rows[0].get("media_url"):
        raise HTTPException(409, "No video link stored yet. Press “Sync now” on the Account page.")
    r = await reels.analyze(media_id, rows[0]["media_url"], rows[0].get("caption") or "", None, who(user), "manual", account_id=conn["account_id"])
    if not r["ok"]:
        raise HTTPException(502, r["note"] or "Reel analysis failed")
    return r["row"]


# ---------------- account / Instagram connection (multi-user) ----------------
@user_api.get("/me")
async def me(user: dict = Depends(auth.current_user)):
    conn = await accounts.connection_for(user["id"])
    live = conn and conn.get("status") != "disconnected"
    return {"email": user.get("email"), "is_admin": is_admin(user),
            "connection": accounts.public_view(conn) if live else None}


@user_api.get("/connection")
async def get_connection(user: dict = Depends(auth.current_user)):
    conn = await accounts.connection_for(user["id"], fresh=True)
    return accounts.public_view(conn) if conn and conn.get("status") != "disconnected" else None


class ConnectBody(BaseModel):
    account_id: str
    access_token: str


@user_api.post("/connection")
async def connect(b: ConnectBody, user: dict = Depends(auth.current_user)):
    account_id = re.sub(r"\s+", "", b.account_id)
    token = re.sub(r"\s+", "", b.access_token)
    if not DIGITS.fullmatch(account_id):
        raise HTTPException(400, "Instagram account ID must be numbers only")
    if len(token) < 30:
        raise HTTPException(400, "That does not look like an Instagram access token (too short)")

    # 1) prove the token works and really belongs to that ID
    try:
        prof = await ig.get_profile(token)
    except ig.IGError as e:
        raise HTTPException(400, e.friendly())
    real_id = str(prof.get("id"))
    if account_id != real_id and account_id != await ig.get_user_id(token):
        raise HTTPException(400, f"This token belongs to @{prof.get('username')} (ID {real_id}), not the ID you entered.")

    # 2) 60-day token if we have the app secret (ignored if it is already long-lived)
    if IG_APP_SECRET:
        try:
            token = (await ig.exchange_long_lived(token, IG_APP_SECRET)).get("access_token") or token
        except ig.IGError:
            pass

    # 3) one Instagram account can only live in ONE dashboard user
    owner = await supa.select("instagram_connections", {"account_id": f"eq.{real_id}", "select": "user_id", "limit": 1})
    if owner and owner[0]["user_id"] != user["id"]:
        raise HTTPException(409, "This Instagram account is already connected to another dashboard user.")

    try:
        enc = crypto.encrypt(token)
    except crypto.CryptoError as e:
        raise HTTPException(500, str(e))
    now = dt.datetime.now(dt.timezone.utc).isoformat()
    row = {"user_id": user["id"], "account_id": real_id, "username": prof.get("username"), "token_encrypted": enc,
           "token_last4": token[-4:], "status": "active", "last_error": None, "connected_at": now,
           "token_refreshed_at": now, "last_synced_at": None, "updated_at": now}
    existing = await accounts.connection_for(user["id"], fresh=True)
    if existing:
        saved = (await supa.patch("instagram_connections", {"user_id": f"eq.{user['id']}"}, row))[0]
    else:
        saved = (await supa.insert("instagram_connections", row))[0]
    await sync.save_profile(real_id, prof)        # profile is visible instantly...
    accounts.forget(user["id"])
    _spawn(sync.sync_account(saved))              # ...posts, insights, snapshot, comments follow in the background
    await _audit(who(user), "instagram_connected", {"account_id": real_id, "username": prof.get("username")})
    return accounts.public_view(saved)


@user_api.post("/connection/sync")
async def sync_now(user: dict = Depends(auth.current_user)):
    conn = await accounts.connection_for(user["id"], fresh=True)
    if not conn or conn.get("status") == "disconnected":
        raise HTTPException(409, "Connect your Instagram account first")
    last = conn.get("last_synced_at")
    if last and (dt.datetime.now(dt.timezone.utc) - dt.datetime.fromisoformat(last.replace("Z", "+00:00"))).total_seconds() < 120:
        raise HTTPException(429, "Synced less than 2 minutes ago. Please wait a moment.")
    res = await sync.sync_account(conn)
    accounts.forget(user["id"])
    return {"result": res, "connection": accounts.public_view(await accounts.connection_for(user["id"], fresh=True))}


@user_api.delete("/connection")
async def disconnect(delete_data: bool = False, user: dict = Depends(auth.current_user)):
    conn = await accounts.connection_for(user["id"], fresh=True)
    if not conn:
        return {"ok": True}
    await supa.delete("instagram_connections", {"user_id": f"eq.{user['id']}"})
    if delete_data:
        try:   # the images of drafts live in Storage, not in a table
            for d in await supa.select("post_drafts", {"account_id": f"eq.{conn['account_id']}", "select": "media,concept", "limit": 1000}):
                for p in {m["path"] for m in d.get("media") or []} | ({(d.get("concept") or {}).get("art_path")} - {None}):
                    await media.delete(p)
        except Exception:
            log.exception("delete_data: post images")
        for t in USER_DATA_TABLES:
            try:
                await supa.delete(t, {"account_id": f"eq.{conn['account_id']}"})
            except Exception:  # a table that does not exist in your project is fine
                log.warning("delete_data: skipped %s", t)
    accounts.forget(user["id"])
    await _audit(who(user), "instagram_disconnected", {"account_id": conn["account_id"], "data_deleted": delete_data})
    return {"ok": True, "data_deleted": delete_data}


# ---------------- overview / growth ----------------
@protected.get("/growth")
async def growth(period: str = "daily", conn: dict = Depends(current_account)):
    if period not in insights.PERIOD_DAYS:
        raise HTTPException(400, "period must be daily, weekly or monthly")
    snaps = await supa.select("account_daily_snapshots", scope({"select": "*", "order": "snapshot_date.asc", "limit": 400}, conn))
    return insights.compute_growth(snaps, period)


@protected.get("/overview")
async def overview(conn: dict = Depends(current_account)):
    prof = await supa.select("instagram_profile", scope({"select": "*", "limit": 1}, conn))
    media = await supa.select("instagram_media", scope({"select": "*", "order": "media_timestamp.desc", "limit": 500}, conn))
    rr = await supa.select("growth_runs", scope({"select": "*", "order": "created_at.desc", "limit": 5}, conn))
    total_c = await supa.count("instagram_comments", scope({}, conn))
    new_c = await supa.count("instagram_comments", scope({"analyzed": "eq.false"}, conn))
    try:
        st = await app_settings.get_all()
        cutoff = (dt.datetime.now(dt.timezone.utc) - dt.timedelta(hours=st["auto_max_age_hours"])).isoformat()
        detected = await supa.select(
            "detected_posts",
            scope({"status": "eq.new", "media_timestamp": f"gt.{cutoff}", "order": "media_timestamp.desc", "limit": 5, "select": "*"}, conn),
        )
    except Exception:
        detected = []
    score = lambda m: insights.interactions(m)
    top = sorted(media, key=score, reverse=True)[:3]
    for m in media:
        m["engagement_rate"] = insights.engagement_rate(m)
    return {"profile": prof[0] if prof else None, "posts_synced": len(media), "top_posts": top, "recent_runs": rr,
            "engagement": insights.overall_engagement(media), "new_posts": detected,
            "comments": {"total": total_c, "pending_analysis": new_c}}


# ---------------- posts ----------------
@protected.get("/posts")
async def posts(conn: dict = Depends(current_account)):
    rows = await supa.select("instagram_media", scope({"select": "*", "order": "media_timestamp.desc", "limit": 500}, conn))
    for m in rows:
        m["engagement_rate"] = insights.engagement_rate(m)
        m["follow_conversion"] = insights.follow_conversion(m)
    return rows


@protected.get("/posts/{media_id}")
async def post(media_id: str, conn: dict = Depends(current_account)):
    _need_digits(media_id, "post id")
    rows = await supa.select("instagram_media", scope({"media_id": f"eq.{media_id}", "select": "*", "limit": 1}, conn))
    if not rows:
        raise HTTPException(404, "Post not found in your synced posts")
    rows[0]["engagement_rate"] = insights.engagement_rate(rows[0])
    rows[0]["follow_conversion"] = insights.follow_conversion(rows[0])
    return rows[0]


@protected.get("/posts/{media_id}/runs")
async def post_runs(media_id: str, conn: dict = Depends(current_account)):
    _need_digits(media_id, "post id")
    return await supa.select("growth_runs", scope({"media_id": f"eq.{media_id}", "order": "created_at.desc", "limit": 30, "select": "*"}, conn))


@protected.get("/hashtags/performance")
async def hashtag_performance(conn: dict = Depends(current_account)):
    media = await supa.select("instagram_media", scope({"select": "caption,like_count,comments_count,share_count,save_count,reach_count", "limit": 200}, conn))
    return {"posts_analyzed": len(media), "hashtags": insights.hashtag_stats(media)[:30],
            "note": "Averages from your own posts. Small samples are flagged; this shows association, not cause."}


# ---------------- runs (n8n) ----------------
class RunBody(BaseModel):
    media_id: str


@protected.post("/runs")
async def create_run(b: RunBody, user: dict = Depends(auth.current_user), conn: dict = Depends(current_account)):
    row = await runs_mod.start_run(conn["account_id"], b.media_id, "manual", who(user), conn=conn)
    try:
        await supa.patch("detected_posts", scope({"media_id": f"eq.{b.media_id.strip()}", "status": "eq.new"}, conn), {"status": "queued", "run_id": row["id"]})
    except Exception:
        pass
    return row


@protected.get("/runs")
async def runs(limit: int = 50, conn: dict = Depends(current_account)):
    rows = await supa.select("growth_runs", scope({"select": "*", "order": "created_at.desc", "limit": min(limit, 200)}, conn))
    ids = list({r["media_id"] for r in rows})
    meta = {}
    if ids:
        ms = await supa.select("instagram_media", scope({"media_id": f"in.({','.join(ids)})", "select": "media_id,media_url,media_type,caption,permalink"}, conn))
        meta = {m["media_id"]: m for m in ms}
    for r in rows:
        r["post"] = meta.get(r["media_id"])
    return rows


@protected.get("/runs/{run_id}")
async def run_detail(run_id: str, conn: dict = Depends(current_account)):
    _need_uuid(run_id)
    rows = await supa.select("growth_runs", scope({"id": f"eq.{run_id}", "select": "*", "limit": 1}, conn))
    if not rows:
        raise HTTPException(404, "Run not found")
    run = rows[0]
    res = await asyncio.gather(*[
        supa.select(t, {"run_id": f"eq.{run_id}", "select": f"id,created_at,{f}", "order": "created_at.desc", "limit": 1})
        for _, t, f, _ in STEPS], return_exceptions=True)
    results, steps = {}, []
    for (key, _t, field, label), r in zip(STEPS, res):
        got = r[0] if isinstance(r, list) and r else None
        steps.append({"key": key, "label": label, "done": bool(got), "created_at": got["created_at"] if got else None,
                      "error": str(getattr(r, "detail", r))[:160] if isinstance(r, Exception) else None})
        if got:
            results[key] = {"text": got.get(field), "created_at": got["created_at"]}
    done = sum(1 for s in steps if s["done"])
    run["steps"], run["results"], run["progress"] = steps, results, round(done / len(STEPS) * 100)
    return run


class DecisionBody(BaseModel):
    decision: str  # approved | rejected


@protected.post("/runs/{run_id}/decision")
async def decide(run_id: str, b: DecisionBody, user: dict = Depends(auth.current_user), conn: dict = Depends(current_account)):
    _need_uuid(run_id)
    if b.decision not in ("approved", "rejected"):
        raise HTTPException(400, "decision must be approved or rejected")
    rows = await supa.patch("growth_runs", scope({"id": f"eq.{run_id}", "status": "eq.PENDING_HUMAN_APPROVAL"}, conn),
                            {"status": b.decision.upper(), "approved_at": dt.datetime.now(dt.timezone.utc).isoformat()})
    if not rows:
        raise HTTPException(409, "Run is not waiting for approval")
    await _audit(who(user), f"report_{b.decision}", {"run_id": run_id})
    return rows[0]


# ---------------- new posts detected ----------------
@protected.post("/detected/{media_id}/dismiss")
async def dismiss(media_id: str, user: dict = Depends(auth.current_user), conn: dict = Depends(current_account)):
    _need_digits(media_id, "post id")
    await supa.patch("detected_posts", scope({"media_id": f"eq.{media_id}"}, conn), {"status": "dismissed"})
    await _audit(who(user), "new_post_dismissed", {"media_id": media_id})
    return {"ok": True}


# ---------------- engagement / comments ----------------
class SendBody(BaseModel):
    reply: str


@protected.post("/engagement/{rec_id}/send")
async def send_reply(rec_id: str, b: SendBody, user: dict = Depends(auth.current_user), conn: dict = Depends(current_account)):
    """A person approves the text and it is posted once. Nothing calls this automatically."""
    if not re.fullmatch(r"[0-9a-fA-F-]{1,40}", rec_id):
        raise HTTPException(400, "Invalid record id")
    text = b.reply.strip()
    if not 1 <= len(text) <= 2200:
        raise HTTPException(400, "Reply must be 1 to 2200 characters")
    if conn.get("status") != "active":
        raise HTTPException(409, "Reconnect your Instagram account first.")
    rows = await supa.select("engagement_records", scope({"id": f"eq.{rec_id}", "select": "*", "limit": 1}, conn))
    if not rows:
        raise HTTPException(404, "Record not found")
    rec = rows[0]
    previous = rec.get("approval_status") or "pending"
    if previous in ("sending", "sent", "send_unknown"):
        raise HTTPException(409, "This reply was already sent (or may have been). Check Instagram.")
    if not rec.get("comment_id"):
        raise HTTPException(400, "This record has no Instagram comment id")
    token = crypto.decrypt(conn["token_encrypted"])
    mine = scope({"id": f"eq.{rec_id}"}, conn)

    async def mark(**values):
        return await supa.patch("engagement_records", mine, {**values, "updated_at": dt.datetime.now(dt.timezone.utc).isoformat()})

    # claim first, so a double click cannot post two replies
    claimed = await supa.patch("engagement_records", {**mine, "approval_status": f"eq.{previous}"}, {"approval_status": "sending"})
    if not claimed:
        raise HTTPException(409, "This reply is already being sent.")
    try:
        reply_id = await ig.reply_to_comment(token, rec["comment_id"], text)
    except ig.IGError as e:
        # an HTTP status below 500 means Instagram refused it; otherwise we cannot know whether it was posted
        refused = e.status is not None and e.status < 500
        await mark(approval_status=previous if refused else "send_unknown")
        await _audit(who(user), "reply_send_failed", {"record_id": rec_id, "error": str(e)[:200]})
        raise HTTPException(502, e.friendly() if refused else "Not sure the reply was posted. Check Instagram before doing anything.")
    saved = await mark(approval_status="sent", suggested_reply=text, reply_id=reply_id,
                       sent_at=dt.datetime.now(dt.timezone.utc).isoformat())
    await _audit(who(user), "reply_sent", {"record_id": rec_id, "reply_id": reply_id})
    return saved[0]


@protected.get("/engagement")
async def engagement(conn: dict = Depends(current_account)):
    recs = await supa.select("engagement_records", scope({"select": "*", "order": "created_at.desc", "limit": 200}, conn))
    ids = list({r["post_id"] for r in recs if r.get("post_id")})
    meta = {}
    if ids:
        ms = await supa.select("instagram_media", scope({"media_id": f"in.({','.join(ids)})", "select": "media_id,media_url,media_type"}, conn))
        meta = {m["media_id"]: m for m in ms}
    for r in recs:
        r["post"] = meta.get(r.get("post_id"))
    total = await supa.count("instagram_comments", scope({}, conn))
    pending = await supa.count("instagram_comments", scope({"analyzed": "eq.false"}, conn))
    return {"records": recs, "comments_total": total, "comments_pending": pending, "gemini_ready": bool(GEMINI_API_KEY)}


@protected.post("/engagement/analyze")
async def analyze(user: dict = Depends(auth.current_user), conn: dict = Depends(current_account)):
    r = await jobs.analyze_pending_comments(account_id=conn["account_id"])
    await _audit(who(user), "comments_analyzed", r)
    return r


class StatusBody(BaseModel):
    approval_status: str  # approved | rejected | pending


@protected.patch("/engagement/{rec_id}")
async def set_status(rec_id: str, b: StatusBody, user: dict = Depends(auth.current_user), conn: dict = Depends(current_account)):
    if b.approval_status not in ("approved", "rejected", "pending"):
        raise HTTPException(400, "invalid status")
    if not re.fullmatch(r"[0-9a-fA-F-]{1,40}", rec_id):
        raise HTTPException(400, "Invalid record id")
    current = await supa.select("engagement_records", scope({"id": f"eq.{rec_id}", "select": "approval_status", "limit": 1}, conn))
    if current and current[0].get("approval_status") in ("sending", "sent", "send_unknown"):
        raise HTTPException(409, "This reply was already sent (or may have been). Its status cannot be changed.")
    # the account filter is new: before, any logged-in user could change any record
    rows = await supa.patch("engagement_records", scope({"id": f"eq.{rec_id}"}, conn),
                            {"approval_status": b.approval_status, "updated_at": dt.datetime.now(dt.timezone.utc).isoformat()})
    if not rows:
        raise HTTPException(404, "Record not found")
    await _audit(who(user), f"reply_{b.approval_status}", {"record_id": rec_id})
    return rows[0]


# ---------------- daily reports ----------------
@protected.get("/reports")
async def list_reports(conn: dict = Depends(current_account)):
    return await supa.select("daily_reports", scope({"select": "id,report_date,kind,created_at,markdown,metrics", "order": "report_date.desc,created_at.desc", "limit": 30}, conn))


class ReportBody(BaseModel):
    kind: str = "evening"


@protected.post("/reports/generate")
async def make_report(b: ReportBody, user: dict = Depends(auth.current_user), conn: dict = Depends(current_account)):
    return await reports.generate(conn["account_id"], b.kind, who(user))


# ---------------- growth experiments ----------------
EXP_METRICS = ["followers_count", "total_views", "total_likes", "total_shares", "total_saves", "total_comments", "reach_day", "profile_views_day"]


class ExpBody(BaseModel):
    title: str
    hypothesis: str = ""
    metric: str = "followers_count"
    duration_days: int = 7


@protected.get("/experiments")
async def list_experiments(conn: dict = Depends(current_account)):
    await jobs.refresh_experiments()
    rows = await supa.select("growth_experiments", scope({"select": "*", "order": "created_at.desc", "limit": 50}, conn))
    snaps = await supa.select("account_daily_snapshots", scope({"select": "*", "order": "snapshot_date.desc", "limit": 1}, conn))
    cur = snaps[0] if snaps else {}
    for e in rows:
        if e["status"] == "running":
            start_v = (e.get("baseline") or {}).get("value")
            now_v = cur.get(e["metric"])
            e["progress"] = {"current_value": now_v, "change": (now_v - start_v) if (start_v is not None and now_v is not None) else None}
    return rows


@protected.post("/experiments")
async def create_experiment(b: ExpBody, user: dict = Depends(auth.current_user), conn: dict = Depends(current_account)):
    if b.metric not in EXP_METRICS:
        raise HTTPException(400, "unsupported metric")
    if not b.title.strip() or not 1 <= b.duration_days <= 90:
        raise HTTPException(400, "title required and duration must be 1-90 days")
    snaps = await supa.select("account_daily_snapshots", scope({"select": "*", "order": "snapshot_date.desc", "limit": 1}, conn))
    if not snaps or snaps[0].get(b.metric) is None:
        raise HTTPException(409, "No data for this metric yet. Press “Sync now” on the Account page first.")
    row = {"account_id": conn["account_id"], "title": b.title.strip(), "hypothesis": b.hypothesis.strip(), "metric": b.metric,
           "start_date": snaps[0]["snapshot_date"], "duration_days": b.duration_days,
           "baseline": {"value": snaps[0][b.metric], "date": snaps[0]["snapshot_date"]}}
    saved = (await supa.insert("growth_experiments", row))[0]
    await _audit(who(user), "experiment_created", {"id": saved["id"], "title": saved["title"]})
    return saved


@protected.post("/experiments/{exp_id}/cancel")
async def cancel_experiment(exp_id: int, user: dict = Depends(auth.current_user), conn: dict = Depends(current_account)):
    rows = await supa.patch("growth_experiments", scope({"id": f"eq.{exp_id}", "status": "eq.running"}, conn),
                            {"status": "cancelled", "completed_at": dt.datetime.now(dt.timezone.utc).isoformat()})
    await _audit(who(user), "experiment_cancelled", {"id": exp_id})
    return rows[0] if rows else {}


# ---------------- monitoring / settings / audit ----------------
async def _n8n_up() -> bool:
    u = urlparse(N8N_WEBHOOK_URL)
    try:
        async with httpx.AsyncClient(timeout=3) as c:
            r = await c.get(f"{u.scheme}://{u.netloc}/healthz")
        return r.status_code < 500
    except Exception:
        return False


def _minutes_since(ts: str | None) -> int | None:
    if not ts:
        return None
    return int((dt.datetime.now(dt.timezone.utc) - dt.datetime.fromisoformat(ts.replace("Z", "+00:00"))).total_seconds() / 60)


@protected.get("/monitoring")
async def monitoring(conn: dict = Depends(current_account)):
    n8n_ok = await _n8n_up()
    # Instagram health now comes from THIS user's own connection (the single 'api_health' row belonged to one account)
    ok = conn.get("status") == "active"
    age = _minutes_since(conn.get("last_synced_at"))
    instagram = {"status": "ok" if ok else "error",
                 "message": conn.get("last_error") or ("Instagram connection OK" if ok else "Reconnect your Instagram account"),
                 "checked_at": conn.get("last_synced_at"), "age_minutes": age,
                 "stale": age is None or age > int(SYNC_HOURS * 60) + 60}
    last = await asyncio.gather(*[supa.select(t, scope({"select": "created_at", "order": "created_at.desc", "limit": 1}, conn)) for _, t, _, _ in STEPS], return_exceptions=True)
    agents = [{"label": lbl, "last_run": (r[0]["created_at"] if isinstance(r, list) and r else None)} for (_, _, _, lbl), r in zip(STEPS, last)]
    week = (dt.datetime.now(dt.timezone.utc) - dt.timedelta(days=7)).isoformat()
    rr = await supa.select("growth_runs", scope({"created_at": f"gt.{week}", "select": "id,status,media_id,created_at,completed_at,error_message", "order": "created_at.desc", "limit": 200}, conn))
    by = {}
    for r in rr:
        by[r["status"]] = by.get(r["status"], 0) + 1
    snaps = await supa.select("account_daily_snapshots", scope({"select": "snapshot_date,updated_at", "order": "snapshot_date.desc", "limit": 1}, conn))
    pend = await supa.count("instagram_comments", scope({"analyzed": "eq.false"}, conn))
    try:
        new_posts = await supa.count("detected_posts", scope({"status": "eq.new"}, conn))
    except Exception:
        new_posts = 0
    st = await app_settings.get_all()
    jobs_next = {j.id: (j.next_run_time.isoformat() if getattr(j, "next_run_time", None) else None) for j in scheduler.get_jobs()}
    return {
        "services": {"backend": True, "n8n": n8n_ok, "gemini": bool(GEMINI_API_KEY), "instagram": instagram},
        "agents": agents, "runs_last_7_days": by, "active_run": next((r for r in rr if r["status"] in ("queued", "running")), None),
        "last_run": rr[0] if rr else None, "last_sync": snaps[0] if snaps else None, "comments_pending": pend,
        "new_posts_waiting": new_posts, "settings": st, "next_jobs": jobs_next,
    }


@protected.get("/settings")
async def get_settings():
    return await app_settings.get_all()


@protected.put("/settings")
async def put_settings(changes: dict, user: dict = Depends(require_admin)):
    # settings drive the schedule of the whole server, so only an admin may change them
    st = await app_settings.update(changes)
    await configure_schedule()
    await _audit(who(user), "settings_changed", changes)
    return st


@protected.get("/audit")
async def audit_log(limit: int = 60, user: dict = Depends(require_admin)):
    return await supa.select("audit_log", {"select": "*", "order": "at.desc", "limit": min(limit, 200)})


app.include_router(api)
app.include_router(user_api)
app.include_router(protected)
app.include_router(posting_routes.router)

# ---- production: serve the built dashboard from the same process (frontend/dist) ----
DIST = ROOT / "frontend" / "dist"
if DIST.exists():
    app.mount("/assets", StaticFiles(directory=DIST / "assets"), name="assets")

    @app.get("/{full_path:path}", include_in_schema=False)
    async def spa(full_path: str):
        if full_path.startswith("api"):
            raise HTTPException(404)
        f = DIST / full_path
        return FileResponse(f if f.is_file() else DIST / "index.html")