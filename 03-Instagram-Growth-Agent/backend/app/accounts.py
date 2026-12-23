"""Resolves 'which Instagram account belongs to the logged-in user' - the heart of multi-user isolation.
Every data endpoint depends on `current_account`, and every query is scoped with `scope()`."""
import time

from fastapi import Depends, HTTPException

from . import auth, crypto, supa

_cache: dict[str, tuple[float, dict | None]] = {}
TTL = 15


async def connection_for(user_id: str, fresh: bool = False) -> dict | None:
    hit = _cache.get(user_id)
    if hit and hit[0] > time.time() and not fresh:
        return hit[1]
    rows = await supa.select("instagram_connections", {"user_id": f"eq.{user_id}", "select": "*", "limit": 1})
    row = rows[0] if rows else None
    _cache[user_id] = (time.time() + TTL, row)
    return row


def forget(user_id: str):
    _cache.pop(user_id, None)


async def current_account(user: dict = Depends(auth.current_user)) -> dict:
    conn = await connection_for(user["id"])
    if not conn or conn.get("status") == "disconnected":
        raise HTTPException(409, "Connect your Instagram account first")
    return conn


def scope(params: dict | None, conn: dict) -> dict:
    """Add the account filter to a PostgREST query. Never build a query without it."""
    p = dict(params or {})
    p["account_id"] = f"eq.{conn['account_id']}"
    return p


def public_view(conn: dict | None) -> dict | None:
    """What the browser may see. NEVER includes the token or token_encrypted."""
    if not conn:
        return None
    keys = ("account_id", "username", "status", "last_error", "connected_at", "last_synced_at", "token_last4", "token_refreshed_at")
    return {k: conn.get(k) for k in keys}


async def token_for_account(account_id: str) -> str:
    """Decrypted token of a connected account, for server-side jobs (auto-analysis, Posting Agent hook ...)."""
    rows = await supa.select("instagram_connections", {"account_id": f"eq.{account_id}", "status": "eq.active", "select": "token_encrypted", "limit": 1})
    if not rows:
        raise HTTPException(409, "This Instagram account is not connected (or needs reconnecting)")
    return crypto.decrypt(rows[0]["token_encrypted"])