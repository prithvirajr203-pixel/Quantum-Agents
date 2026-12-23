"""Background jobs. Every job works for ALL connected accounts; nothing depends on an account id in .env."""
import asyncio
import datetime as dt
import logging
from zoneinfo import ZoneInfo

from fastapi import HTTPException

from . import gemini, reports, runs, settings, supa
from .config import GEMINI_API_KEY, RUN_TIMEOUT_MIN

log = logging.getLogger("yge.jobs")
_lock = asyncio.Lock()
_retry_after: dict[str, dt.datetime] = {}   # media_id -> do not retry an auto-start before this moment


def _now() -> dt.datetime:
    return dt.datetime.now(dt.timezone.utc)


# ---------------- comments ----------------
async def analyze_pending_comments(limit: int = 30, account_id: str | None = None) -> dict:
    """account_id=None -> scheduled job: oldest pending comments of ALL accounts.
    account_id=<id>    -> a user's 'Analyze now' button: only their comments."""
    if not GEMINI_API_KEY:
        return {"analyzed": 0, "pending": 0, "note": "GEMINI_API_KEY missing in .env"}
    if _lock.locked():
        return {"analyzed": 0, "pending": 0, "note": "Analysis already running"}
    scope = {"account_id": f"eq.{account_id}"} if account_id else {}
    async with _lock:
        rows = await supa.select("instagram_comments", {
            "analyzed": "eq.false", "order": "created_at.asc", "limit": limit, "select": "*", **scope,
        })
        if not rows:
            return {"analyzed": 0, "pending": 0}
        media_ids = list({r["media_id"] for r in rows if r.get("media_id")})
        captions = {}
        if media_ids:
            ms = await supa.select("instagram_media", {"media_id": f"in.({','.join(media_ids)})", "select": "media_id,caption"})
            captions = {m["media_id"]: m.get("caption") or "" for m in ms}
        done = 0
        for i in range(0, len(rows), 10):
            batch = rows[i:i + 10]
            payload = [{"comment_id": b["comment_id"], "text": b.get("text") or "", "username": b.get("username"),
                        "post_caption": (captions.get(b["media_id"], "") or "")[:300]} for b in batch]
            try:
                results = await gemini.classify(payload)
            except Exception as e:  # keep rows pending; retry next cycle
                return {"analyzed": done, "pending": len(rows) - done, "note": str(e)}
            by_id = {str(x.get("comment_id")): x for x in results}
            out, ids = [], []
            for b in batch:
                x = by_id.get(b["comment_id"])
                if not x:
                    continue
                out.append({
                    "platform": "instagram", "account_id": b.get("account_id"), "post_id": b.get("media_id"),
                    "comment_id": b["comment_id"], "comment_text": b.get("text"),
                    "post_caption": captions.get(b["media_id"], ""),
                    "sentiment": x.get("sentiment"), "category": x.get("category"), "intent": x.get("intent"),
                    "response_recommended": bool(x.get("response_recommended")),
                    "suggested_reply": x.get("suggested_reply") or "", "rationale": x.get("rationale"),
                    "safety_flags": x.get("safety_flags") or [], "confidence": x.get("confidence"),
                    "approval_status": "pending", "source_type": "gemini_comment_monitor",
                })
                ids.append(b["comment_id"])
            if out:
                await supa.insert("engagement_records", out)
                await supa.patch("instagram_comments", {"comment_id": f"in.({','.join(ids)})"}, {"analyzed": True})
                done += len(out)
        pending = await supa.count("instagram_comments", {"analyzed": "eq.false", **scope})
        return {"analyzed": done, "pending": pending}


# ---------------- runs ----------------
async def fail_stuck_runs():
    cutoff = (_now() - dt.timedelta(minutes=RUN_TIMEOUT_MIN)).isoformat()
    await supa.patch("growth_runs", {"status": "in.(queued,running)", "created_at": f"lt.{cutoff}"},
                     {"status": "failed", "error_message": f"Timed out after {RUN_TIMEOUT_MIN} min (no completion from n8n)",
                      "completed_at": _now().isoformat()})


async def auto_trigger_new_posts() -> dict:
    """Every minute: a newly detected post starts the agents on its OWN account (one run at a time per account,
    oldest first). Controlled by the admin settings 'auto_analyze_new_posts' and 'auto_max_age_hours'."""
    st = await settings.get_all()
    if not st["auto_analyze_new_posts"]:
        return {"started": 0}
    cutoff = (_now() - dt.timedelta(hours=st["auto_max_age_hours"])).isoformat()
    rows = await supa.select("detected_posts", {"status": "eq.new", "media_timestamp": f"gt.{cutoff}",
                                                "order": "media_timestamp.asc", "limit": 200, "select": "account_id,media_id"})
    first_per_account: dict[str, str] = {}
    for r in rows:
        if r.get("account_id") and r["account_id"] not in first_per_account:
            first_per_account[r["account_id"]] = r["media_id"]
    started = 0
    for account_id, media_id in first_per_account.items():
        if _retry_after.get(media_id, _now()) > _now():
            continue
        try:
            run = await runs.start_run(account_id, media_id, "auto", "auto-analysis")
            await supa.patch("detected_posts", {"media_id": f"eq.{media_id}", "status": "eq.new"}, {"status": "queued", "run_id": run["id"]})
            started += 1
        except HTTPException as e:
            if e.status_code == 503:        # analysis switched off: stop for everybody, retry next minute
                break
            if e.status_code == 409:        # a run is already active for that account (or needs reconnect): normal, wait
                continue
            if e.status_code == 429:        # server busy: try again next minute
                break
            _retry_after[media_id] = _now() + dt.timedelta(minutes=15)   # e.g. n8n down: do not spam failed runs
            log.warning("auto-analysis %s/%s: %s", account_id, media_id, e.detail)
        except Exception:
            _retry_after[media_id] = _now() + dt.timedelta(minutes=15)
            log.exception("auto-analysis %s/%s crashed", account_id, media_id)
    return {"started": started}


# ---------------- daily reports ----------------
async def scheduled_report(kind: str = "evening"):
    """Morning / evening report for every connected account. One failing account never blocks the others."""
    conns = await supa.select("instagram_connections", {"status": "eq.active", "select": "account_id"})
    done = 0
    for c in conns:
        try:
            await reports.generate(c["account_id"], kind, "scheduler")
            done += 1
        except Exception:
            log.exception("report %s for %s failed", kind, c["account_id"])
    return {"reports": done}


# ---------------- experiments ----------------
async def refresh_experiments():
    """Finish every running experiment (all accounts) whose duration is over, measured against the account's latest snapshot."""
    running = await supa.select("growth_experiments", {"status": "eq.running", "select": "*"})
    if not running:
        return 0
    tz = ZoneInfo((await settings.get_all())["timezone"])
    today = dt.datetime.now(tz).date()
    finished = 0
    for e in running:
        try:
            end = dt.date.fromisoformat(str(e["start_date"])[:10]) + dt.timedelta(days=int(e["duration_days"]))
            if today < end:
                continue
            snaps = await supa.select("account_daily_snapshots", {"account_id": f"eq.{e['account_id']}", "select": "*",
                                                                  "order": "snapshot_date.desc", "limit": 1})
            base = (e.get("baseline") or {}).get("value")
            final = snaps[0].get(e["metric"]) if snaps else None
            change = (final - base) if (base is not None and final is not None) else None
            pct = round(change / base * 100, 2) if (change is not None and base) else None
            result = {"metric": e["metric"], "baseline": base, "final": final, "change": change, "pct": pct,
                      "final_date": snaps[0]["snapshot_date"] if snaps else None}
            patch = {"status": "completed", "completed_at": _now().isoformat()}
            try:
                await supa.patch("growth_experiments", {"id": f"eq.{e['id']}"}, {**patch, "result": result})
            except Exception:   # your table may not have a 'result' column
                await supa.patch("growth_experiments", {"id": f"eq.{e['id']}"}, patch)
            finished += 1
        except Exception:
            log.exception("experiment %s could not be refreshed", e.get("id"))
    return finished