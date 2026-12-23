"""Start a growth run for ONE Instagram account, with THAT account's own token. No account id in .env any more."""
import datetime as dt
import re

import httpx
from fastapi import HTTPException

from . import audit, crypto, supa
from .config import MAX_CONCURRENT_RUNS, N8N_HEADER_NAME, N8N_HEADER_VALUE, N8N_MULTIUSER_READY, N8N_WEBHOOK_URL


def acc(params: dict | None = None) -> dict:
    """Removed on purpose: the single fixed account is gone. Filter with {'account_id': f'eq.{account_id}'} instead."""
    raise RuntimeError("runs.acc() was removed (multi-user). Pass the account explicitly.")


def _cutoff() -> str:
    return (dt.datetime.now(dt.timezone.utc) - dt.timedelta(minutes=60)).isoformat()


async def active_run(account_id: str):
    rows = await supa.select("growth_runs", {"account_id": f"eq.{account_id}", "status": "in.(queued,running)",
                                            "created_at": f"gt.{_cutoff()}", "select": "id,media_id", "limit": 1})
    return rows[0] if rows else None


async def start_run(account_id: str, media_id: str, trigger: str = "manual", actor: str = "system", conn: dict | None = None) -> dict:
    media_id = (media_id or "").strip()
    if not re.fullmatch(r"\d{6,32}", media_id):
        raise HTTPException(400, "Post ID must be numeric (Instagram media id)")
    if not N8N_MULTIUSER_READY:
        raise HTTPException(503, "Analysis is switched off until the multi-user n8n workflow is imported. "
                                 "Set N8N_MULTIUSER_READY=true in .env afterwards.")
    if conn is None:
        rows = await supa.select("instagram_connections", {"account_id": f"eq.{account_id}", "select": "*", "limit": 1})
        conn = rows[0] if rows else None
    if not conn or conn.get("account_id") != account_id:
        raise HTTPException(409, "Connect your Instagram account first")
    if conn.get("status") != "active":
        raise HTTPException(409, "Your Instagram connection needs attention. Reconnect your account first.")

    # a post that is synced under ANOTHER account is never yours
    other = await supa.select("instagram_media", {"media_id": f"eq.{media_id}", "select": "account_id", "limit": 1})
    if other and other[0].get("account_id") != account_id:
        raise HTTPException(404, "Post not found in your account")

    a = await active_run(account_id)
    if a:
        raise HTTPException(409, f"A run is already in progress (post {a['media_id']}). Wait for it to finish.")
    busy = await supa.count("growth_runs", {"status": "in.(queued,running)", "created_at": f"gt.{_cutoff()}"})
    if busy >= MAX_CONCURRENT_RUNS:
        raise HTTPException(429, "The server is busy with other users' analyses. Try again in a few minutes.")

    try:
        token = crypto.decrypt(conn["token_encrypted"])
    except crypto.CryptoError as e:
        raise HTTPException(409, str(e))

    row = (await supa.insert("growth_runs", {"account_id": account_id, "media_id": media_id, "status": "queued", "trigger_type": trigger}))[0]
    headers = {N8N_HEADER_NAME: N8N_HEADER_VALUE} if N8N_HEADER_NAME else {}
    try:
        async with httpx.AsyncClient(timeout=20) as c:
            # the token travels only to your own n8n over the header-authenticated webhook and is never stored in growth_runs
            r = await c.post(N8N_WEBHOOK_URL, headers=headers, json={
                "run_id": row["id"], "account_id": account_id, "media_id": media_id, "access_token": token})
        if r.status_code >= 400:
            raise RuntimeError(f"n8n replied {r.status_code}: {r.text[:200]}")
    except Exception as e:
        await supa.patch("growth_runs", {"id": f"eq.{row['id']}"}, {"status": "failed", "error_message": str(e)[:500],
                                                                     "completed_at": dt.datetime.now(dt.timezone.utc).isoformat()})
        await audit.log(actor, "run_failed_to_start", {"media_id": media_id, "error": str(e)[:200]})
        raise HTTPException(502, f"Could not start n8n workflow: {e}")
    await audit.log(actor, "run_started", {"run_id": row["id"], "media_id": media_id, "trigger": trigger})
    return row