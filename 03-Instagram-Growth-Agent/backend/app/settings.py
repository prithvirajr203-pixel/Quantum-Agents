from zoneinfo import ZoneInfo
from fastapi import HTTPException
from . import supa

DEFAULTS = {
    "auto_analyze_new_posts": True,   # analyse every new post automatically (analysis only, nothing is posted)
    "auto_max_age_hours": 48,         # ignore detected posts older than this
    "morning_hour": 8,
    "afternoon_hour": 14,
    "evening_hour": 20,
    "comment_minutes": 15,
    "timezone": "Asia/Kolkata",
}


async def get_all() -> dict:
    try:
        rows = await supa.select("app_settings", {"select": "key,value"})
    except Exception:
        rows = []
    out = dict(DEFAULTS)
    for r in rows:
        if r["key"] in DEFAULTS:
            out[r["key"]] = r["value"]
    return out


def _validate(key, v):
    if key == "auto_analyze_new_posts":
        if not isinstance(v, bool):
            raise HTTPException(400, f"{key} must be true or false")
    elif key in ("morning_hour", "afternoon_hour", "evening_hour"):
        if not isinstance(v, int) or not 0 <= v <= 23:
            raise HTTPException(400, f"{key} must be 0-23")
    elif key == "comment_minutes":
        if not isinstance(v, int) or not 5 <= v <= 240:
            raise HTTPException(400, "comment_minutes must be 5-240")
    elif key == "auto_max_age_hours":
        if not isinstance(v, int) or not 1 <= v <= 720:
            raise HTTPException(400, "auto_max_age_hours must be 1-720")
    elif key == "timezone":
        try:
            ZoneInfo(str(v))
        except Exception:
            raise HTTPException(400, "unknown timezone")
    else:
        raise HTTPException(400, f"unknown setting {key}")


async def update(changes: dict) -> dict:
    for k, v in changes.items():
        _validate(k, v)
    for k, v in changes.items():
        await supa.insert("app_settings", {"key": k, "value": v}, upsert_on="key")
    return await get_all()