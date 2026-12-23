import hmac
import time

import httpx
from fastapi import Header, HTTPException

from .config import SIGNUP_ENABLED, SIGNUP_INVITE_CODE, SUPABASE_ANON_KEY, SUPABASE_SERVICE_KEY, SUPABASE_URL

_cache: dict[str, tuple[float, dict]] = {}


def _service_headers() -> dict:
    h = {"apikey": SUPABASE_SERVICE_KEY, "Content-Type": "application/json"}
    if SUPABASE_SERVICE_KEY.startswith("eyJ"):
        h["Authorization"] = f"Bearer {SUPABASE_SERVICE_KEY}"
    return h


async def login(email: str, password: str) -> dict:
    async with httpx.AsyncClient(timeout=20) as c:
        r = await c.post(
            f"{SUPABASE_URL}/auth/v1/token",
            params={"grant_type": "password"},
            headers={"apikey": SUPABASE_ANON_KEY, "Content-Type": "application/json"},
            json={"email": email.strip().lower(), "password": password},
        )
    if r.status_code != 200:
        raise HTTPException(401, "Invalid email or password")
    d = r.json()
    return {"access_token": d["access_token"], "email": d.get("user", {}).get("email", email)}


async def signup(email: str, password: str, invite_code: str = "") -> dict:
    """Creates a pre-confirmed user (no email round-trip), then logs them in.
    Gate it with SIGNUP_INVITE_CODE so strangers cannot burn your Gemini/Groq quota."""
    if not SIGNUP_ENABLED:
        raise HTTPException(403, "Sign-up is closed. Ask the admin for an account.")
    if SIGNUP_INVITE_CODE and not hmac.compare_digest(invite_code.strip(), SIGNUP_INVITE_CODE):
        raise HTTPException(403, "Invalid invite code")
    email = email.strip().lower()
    if "@" not in email or len(password) < 8:
        raise HTTPException(400, "Enter a valid email and a password of at least 8 characters")
    async with httpx.AsyncClient(timeout=20) as c:
        r = await c.post(f"{SUPABASE_URL}/auth/v1/admin/users", headers=_service_headers(),
                         json={"email": email, "password": password, "email_confirm": True})
    if r.status_code in (409, 422) or "already" in r.text.lower():
        raise HTTPException(409, "An account with this email already exists. Sign in instead.")
    if r.status_code >= 400:
        raise HTTPException(502, f"Could not create the account: {r.text[:200]}")
    return await login(email, password)


async def current_user(authorization: str | None = Header(default=None)) -> dict:
    if not authorization or not authorization.lower().startswith("bearer "):
        raise HTTPException(401, "Missing token")
    token = authorization.split(" ", 1)[1]
    hit = _cache.get(token)
    if hit and hit[0] > time.time():
        return hit[1]
    async with httpx.AsyncClient(timeout=20) as c:
        r = await c.get(
            f"{SUPABASE_URL}/auth/v1/user",
            headers={"apikey": SUPABASE_ANON_KEY, "Authorization": f"Bearer {token}"},
        )
    if r.status_code != 200:
        raise HTTPException(401, "Session expired, please login again")
    user = r.json()
    _cache[token] = (time.time() + 60, user)
    if len(_cache) > 2000:  # keep memory bounded
        for k in [k for k, v in _cache.items() if v[0] < time.time()]:
            _cache.pop(k, None)
    return user