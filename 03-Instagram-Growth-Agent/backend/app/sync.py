"""Per-account Instagram sync + new-post monitor. Replaces the single-account n8n workflows
'Scheduled Analytics Sync' and 'Monitor': it works for EVERY connected user, with each user's own token."""
import asyncio
import datetime as dt
import logging

import httpx

from . import crypto, instagram as ig, settings as app_settings, supa
from .config import SNAPSHOT_UTC_OFFSET_MIN

log = logging.getLogger("yge.sync")
_locks: dict[str, asyncio.Lock] = {}


def _now() -> str:
    return dt.datetime.now(dt.timezone.utc).isoformat()


def _today_local() -> str:
    tz = dt.timezone(dt.timedelta(minutes=SNAPSHOT_UTC_OFFSET_MIN))
    return dt.datetime.now(tz).date().isoformat()


def profile_row(account_id: str, p: dict) -> dict:
    return {
        "account_id": account_id, "username": p.get("username"),
        "followers_count": p.get("followers_count") or 0, "follows_count": p.get("follows_count") or 0,
        "media_count": p.get("media_count") or 0, "biography": p.get("biography") or "",
        "profile_picture_url": p.get("profile_picture_url") or "", "updated_at": _now(),
    }


async def save_profile(account_id: str, p: dict):
    await supa.insert("instagram_profile", profile_row(account_id, p), upsert_on="account_id")


async def mark(account_id: str, **fields):
    fields["updated_at"] = _now()
    await supa.patch("instagram_connections", {"account_id": f"eq.{account_id}"}, fields)


# ---------------- new post detection (replaces the n8n 'Monitor' workflow) ----------------
async def _known_ids(account_id: str) -> tuple[set, set]:
    media = await supa.select("instagram_media", {"account_id": f"eq.{account_id}", "select": "media_id", "limit": 500})
    det = await supa.select("detected_posts", {"account_id": f"eq.{account_id}", "select": "media_id", "limit": 500})
    return {m["media_id"] for m in media}, {d["media_id"] for d in det}


def _recent_cutoff(hours: int) -> dt.datetime:
    return dt.datetime.now(dt.timezone.utc) - dt.timedelta(hours=max(int(hours or 48), 1))


def _is_recent_post(ts: str | None, cutoff: dt.datetime) -> bool:
    if not ts:
        return False
    try:
        s = str(ts).strip().replace("Z", "+00:00")
        if len(s) >= 5 and s[-5] in ("+", "-") and s[-3] != ":":
            s = f"{s[:-2]}:{s[-2:]}"
        parsed = dt.datetime.fromisoformat(s)
        if parsed.tzinfo is None:
            parsed = parsed.replace(tzinfo=dt.timezone.utc)
        return parsed >= cutoff
    except Exception:
        return False


async def register_new_posts(account_id: str, recent: list[dict], known_media: set, known_detected: set) -> int:
    """Only posts published within auto_max_age_hours that aren't already known count as new."""
    st = await app_settings.get_all()
    cutoff = _recent_cutoff(st.get("auto_max_age_hours", 48))
    new = [
        m for m in recent
        if m.get("id") not in known_media
        and m.get("id") not in known_detected
        and _is_recent_post(m.get("timestamp"), cutoff)
    ]
    if not new:
        return 0
    rows = [{"account_id": account_id, "media_id": m["id"], "media_type": m.get("media_type"), "caption": m.get("caption") or "",
             "permalink": m.get("permalink"), "media_timestamp": m.get("timestamp"), "status": "new"} for m in new]
    await supa.insert("detected_posts", rows, upsert_on="media_id", ignore_dupes=True)
    return len(new)


async def check_new_posts(conn: dict) -> int:
    """Light check (1 Instagram call). Never raises."""
    account_id = conn["account_id"]
    try:
        known_media, known_detected = await _known_ids(account_id)
        if not known_media:
            return 0   # first full sync has not finished yet: it sets the baseline, so old posts are never 'new'
        token = crypto.decrypt(conn["token_encrypted"])
        recent = await ig.get_recent_media(token, account_id, 5)
        return await register_new_posts(account_id, recent, known_media, known_detected)
    except ig.IGError as e:
        log.warning("monitor %s: %s", account_id, e)
        if e.needs_reconnect:
            await mark(account_id, status="error", last_error=e.friendly()[:300])
    except crypto.CryptoError as e:
        await mark(account_id, status="error", last_error=str(e)[:300])
    except Exception:
        log.exception("monitor %s crashed", account_id)
    return 0


async def check_new_posts_all() -> int:
    conns = await supa.select("instagram_connections", {"status": "eq.active", "select": "*"})
    sem = asyncio.Semaphore(3)

    async def run(c):
        async with sem:
            return await check_new_posts(c)

    return sum(await asyncio.gather(*[run(c) for c in conns]))


# ---------------- full sync ----------------
async def sync_account(conn: dict) -> dict:
    """Full sync for one connection. Never raises: failures are stored on the connection row."""
    account_id = conn["account_id"]
    lock = _locks.setdefault(account_id, asyncio.Lock())
    if lock.locked():
        return {"ok": False, "note": "A sync is already running for this account"}
    async with lock:
        try:
            token = crypto.decrypt(conn["token_encrypted"])
            async with httpx.AsyncClient(timeout=30) as c:
                prof = await ig.get_profile(token, c)
                if str(prof.get("id")) != account_id:
                    raise ig.IGError("This token now belongs to a different Instagram account. Reconnect.", code=190)
                known_media, known_detected = await _known_ids(account_id)   # read BEFORE writing anything
                await save_profile(account_id, prof)

                media = await ig.get_media(token, account_id, 50, c)
                sem = asyncio.Semaphore(5)

                async def one(m):
                    async with sem:
                        return await ig.get_media_insights(token, m["id"], c), await ig.get_post_reach(token, m["id"], c)

                extra = await asyncio.gather(*[one(m) for m in media])
                reach_day = await ig.get_account_insight(token, account_id, "reach", c)
                profile_views_day = await ig.get_account_insight(token, account_id, "profile_views", c)
                interactions_day = await ig.get_account_insight(token, account_id, "total_interactions", c)

                now = _now()
                rows = [{
                    "account_id": account_id, "media_id": m["id"], "caption": m.get("caption") or "",
                    "media_type": m.get("media_type"), "permalink": m.get("permalink"),
                    "media_timestamp": m.get("timestamp"), "like_count": m.get("like_count") or 0,
                    "comments_count": m.get("comments_count") or 0,
                    "share_count": ig.metric(ins, "shares"), "save_count": ig.metric(ins, "saved"),
                    "views_count": ig.metric(ins, "views"), "reach_count": reach,
                    "media_url": m.get("media_url") or m.get("thumbnail_url"), "fetched_at": now,
                } for m, (ins, reach) in zip(media, extra)]
                if rows:
                    await supa.insert("instagram_media", rows, upsert_on="media_id")
                # per-post follower conversion: a separate request and a separate write, so a failure never breaks the sync
                async def follow_row(m):
                    async with sem:
                        s = await ig.get_post_follow_stats(token, m["id"], c)
                    return {"account_id": account_id, "media_id": m["id"], **s} if s and None not in s.values() else None

                follow_rows = [r for r in await asyncio.gather(*[follow_row(m) for m in media if m.get("media_type") != "VIDEO"]) if r]
                if follow_rows:
                    try:
                        await supa.insert("instagram_media", follow_rows, upsert_on="media_id")
                    except Exception as e:
                        log.warning("follow stats not saved (run 004_post_follows.sql): %s", e)
                if len(media) < 500:
                    live_ids = {m["id"] for m in media if m.get("id")}
                    stale_ids = [mid for mid in known_media if mid not in live_ids]
                    for i in range(0, len(stale_ids), 50):
                        chunk = ",".join(stale_ids[i:i + 50])
                        await supa.delete("instagram_media", {"account_id": f"eq.{account_id}", "media_id": f"in.({chunk})"})

                total = lambda k: sum(int(r.get(k) or 0) for r in rows)
                snapshot = {
                    "account_id": account_id, "snapshot_date": _today_local(),
                    "followers_count": prof.get("followers_count") or 0, "follows_count": prof.get("follows_count") or 0,
                    "media_count": len(rows), "total_views": total("views_count"),
                    "total_likes": total("like_count"), "total_comments": total("comments_count"),
                    "total_shares": total("share_count"), "total_saves": total("save_count"),
                    "reach_day": reach_day, "profile_views_day": profile_views_day, "interactions_day": interactions_day,
                    "updated_at": now,
                }
                # never overwrite a good value with null when an optional metric call failed
                snapshot = {k: v for k, v in snapshot.items() if v is not None}
                await supa.insert("account_daily_snapshots", snapshot, upsert_on="account_id,snapshot_date")

                new_posts = 0
                if known_media:   # an empty account is the baseline (first sync): old posts are not 'new'
                    new_posts = await register_new_posts(account_id, media, known_media, known_detected)

                crows = []
                for m in media:
                    if (m.get("comments_count") or 0) <= 0:
                        continue
                    for cm in await ig.get_comments(token, m["id"], c):
                        crows.append({"account_id": account_id, "media_id": m["id"], "comment_id": cm["id"],
                                      "username": cm.get("username"), "text": cm.get("text") or "",
                                      "like_count": cm.get("like_count") or 0, "comment_timestamp": cm.get("timestamp")})
                if crows:
                    # ignore-duplicates: never reset 'analyzed' on comments that were already processed
                    await supa.insert("instagram_comments", crows, upsert_on="comment_id", ignore_dupes=True)

            await mark(account_id, status="active", last_error=None, last_synced_at=_now())
            return {"ok": True, "posts": len(rows), "comments": len(crows), "new_posts": new_posts}
        except ig.IGError as e:
            log.warning("sync %s failed: %s", account_id, e)
            await mark(account_id, **({"status": "error"} if e.needs_reconnect else {}), last_error=e.friendly()[:300])
            return {"ok": False, "error": e.friendly(), "needs_reconnect": e.needs_reconnect}
        except crypto.CryptoError as e:
            await mark(account_id, status="error", last_error=str(e)[:300])
            return {"ok": False, "error": str(e), "needs_reconnect": True}
        except Exception as e:  # network / supabase hiccup: keep status, record message
            log.exception("sync %s crashed", account_id)
            try:
                await mark(account_id, last_error=f"Sync failed: {e}"[:300])
            except Exception:
                pass
            return {"ok": False, "error": str(e)[:200]}


async def sync_all():
    """Scheduled: every active connection, 3 at a time. One user's bad token never blocks the others."""
    conns = await supa.select("instagram_connections", {"status": "eq.active", "select": "*"})
    sem = asyncio.Semaphore(3)

    async def run(c):
        async with sem:
            await sync_account(c)
            await asyncio.sleep(1)

    await asyncio.gather(*[run(c) for c in conns])
    return len(conns)


async def refresh_tokens():
    """Daily: tokens older than 20 days are refreshed for another 60 days (Instagram allows it after 24h)."""
    cutoff = (dt.datetime.now(dt.timezone.utc) - dt.timedelta(days=20)).isoformat()
    conns = await supa.select("instagram_connections", {"status": "eq.active", "token_refreshed_at": f"lt.{cutoff}", "select": "*"})
    for conn in conns:
        try:
            old = crypto.decrypt(conn["token_encrypted"])
            d = await ig.refresh_token(old)
            new = d.get("access_token")
            if new:
                await mark(conn["account_id"], token_encrypted=crypto.encrypt(new), token_last4=new[-4:], token_refreshed_at=_now())
        except ig.IGError as e:
            log.warning("refresh %s failed: %s", conn["account_id"], e)
            if e.is_auth:
                await mark(conn["account_id"], status="error", last_error=e.friendly()[:300])
        except Exception:
            log.exception("refresh %s crashed", conn["account_id"])