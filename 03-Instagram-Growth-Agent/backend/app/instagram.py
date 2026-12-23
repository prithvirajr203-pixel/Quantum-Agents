"""Instagram Graph API client (Instagram Login). Tokens are passed in per call - nothing is global."""
import httpx

from .config import IG_API_VERSION

BASE = f"https://graph.instagram.com/{IG_API_VERSION}"
ROOT = "https://graph.instagram.com"
PROFILE_FIELDS = "id,username,followers_count,follows_count,media_count,biography,profile_picture_url"
MEDIA_FIELDS = "id,caption,media_type,media_url,thumbnail_url,permalink,timestamp,like_count,comments_count"
RECENT_FIELDS = "id,media_type,caption,permalink,timestamp"


class IGError(Exception):
    def __init__(self, message: str, code: int | None = None, status: int | None = None, subcode: int | None = None):
        super().__init__(message)
        self.message, self.code, self.status, self.subcode = message, code, status, subcode

    @property
    def is_auth(self) -> bool:
        """The token itself is dead (expired / revoked / invalid)."""
        return self.code in (102, 190) or self.status == 401

    @property
    def is_permission(self) -> bool:
        return self.code in (10, 200) or self.status == 403

    @property
    def needs_reconnect(self) -> bool:
        return self.is_auth or self.is_permission

    def friendly(self) -> str:
        if self.is_auth:
            return "This access token is invalid or has expired. Generate a new token and reconnect."
        if self.is_permission:
            return "The token is missing a required permission (instagram_business_basic is needed)."
        if self.code in (4, 17, 32):
            return "Instagram rate limit reached. Try again in a few minutes."
        return self.message


async def _request(method: str, path: str, token: str, params: dict | None, client: httpx.AsyncClient | None, versioned: bool) -> dict:
    p = dict(params or {})
    p["access_token"] = token
    base = BASE if versioned else ROOT
    own = client is None
    c = client or httpx.AsyncClient(timeout=30)
    try:
        if method == "GET":
            r = await c.get(f"{base}/{path.lstrip('/')}", params=p)
        else:
            r = await c.post(f"{base}/{path.lstrip('/')}", data=p)
    except httpx.HTTPError as e:
        raise IGError(f"Could not reach Instagram: {e.__class__.__name__}") from e
    finally:
        if own:
            await c.aclose()
    try:
        data = r.json()
    except ValueError:
        raise IGError(f"Instagram returned a non-JSON response ({r.status_code})", status=r.status_code)
    if r.status_code >= 400 or (isinstance(data, dict) and data.get("error")):
        err = (data or {}).get("error") or {}
        msg = err.get("error_user_msg") or err.get("message") or f"Instagram error {r.status_code}"
        raise IGError(str(msg)[:300], err.get("code"), r.status_code, err.get("error_subcode"))
    return data


async def get(path: str, token: str, params: dict | None = None, client: httpx.AsyncClient | None = None,
              versioned: bool = True) -> dict:
    return await _request("GET", path, token, params, client, versioned)


async def post(path: str, token: str, data: dict | None = None, client: httpx.AsyncClient | None = None) -> dict:
    return await _request("POST", path, token, data, client, True)


async def reply_to_comment(token: str, comment_id: str, message: str, client=None) -> str:
    """Public reply under a comment. Needs the instagram_business_manage_comments permission."""
    d = await post(f"{comment_id}/replies", token, {"message": message}, client)
    return str(d["id"])


async def get_profile(token: str, client=None) -> dict:
    return await get("me", token, {"fields": PROFILE_FIELDS}, client)


async def get_user_id(token: str, client=None) -> str | None:
    """The professional-account id some dashboards show as 'Instagram account ID' (can differ from /me id)."""
    try:
        d = await get("me", token, {"fields": "user_id"}, client)
        return str(d["user_id"]) if d.get("user_id") else None
    except IGError:
        return None


async def get_media(token: str, account_id: str, limit: int = 100, client=None, max_posts: int = 500) -> list[dict]:
    """Fetch all live media for an account by following Graph API cursor pagination (up to max_posts)."""
    items: list[dict] = []
    seen: set[str] = set()
    after: str | None = None
    while len(items) < max_posts:
        params = {"fields": MEDIA_FIELDS, "limit": min(limit, max_posts - len(items))}
        if after:
            params["after"] = after
        d = await get(f"{account_id}/media", token, params, client)
        page = d.get("data") or []
        if not page:
            break
        added = 0
        for m in page:
            mid = m.get("id")
            if mid and mid not in seen:
                seen.add(mid)
                items.append(m)
                added += 1
        paging = d.get("paging") or {}
        next_after = (paging.get("cursors") or {}).get("after")
        if not paging.get("next") or not next_after or next_after == after or added == 0:
            break
        after = next_after
    return items


async def get_recent_media(token: str, account_id: str, limit: int = 5, client=None) -> list[dict]:
    """Cheap call used by the new-post monitor."""
    d = await get(f"{account_id}/media", token, {"fields": RECENT_FIELDS, "limit": limit}, client)
    return d.get("data") or []


async def get_media_insights(token: str, media_id: str, client=None) -> dict:
    """{} when a post has no insights (old posts, some albums) instead of failing the whole sync."""
    try:
        return await get(f"{media_id}/insights", token, {"metric": "shares,saved,views"}, client)
    except IGError as e:
        if e.is_auth:
            raise
        return {}


async def get_post_reach(token: str, media_id: str, client=None) -> int | None:
    try:
        d = await get(f"{media_id}/insights", token, {"metric": "reach"}, client)
    except IGError as e:
        if e.is_auth:
            raise
        return None
    return metric_or_none(d, "reach")


async def get_post_follow_stats(token: str, media_id: str, client=None) -> dict | None:
    """Follows and profile visits caused by one post. Meta gives these for feed posts (not Reels). None = unavailable."""
    try:
        d = await get(f"{media_id}/insights", token, {"metric": "follows,profile_visits"}, client)
    except IGError as e:
        if e.is_auth:
            raise
        return None
    return {"follow_count": metric_or_none(d, "follows"), "profile_visit_count": metric_or_none(d, "profile_visits")}


async def get_account_insight(token: str, account_id: str, metric_name: str, client=None) -> int | None:
    """Account-level daily total (reach, profile_views, total_interactions). None when Instagram does not return it."""
    try:
        d = await get(f"{account_id}/insights", token, {"metric": metric_name, "period": "day", "metric_type": "total_value"}, client)
    except IGError as e:
        if e.is_auth:
            raise
        return None
    first = (d.get("data") or [None])[0] or {}
    v = (first.get("total_value") or {}).get("value")
    return int(v) if v is not None else None


async def get_comments(token: str, media_id: str, client=None) -> list[dict]:
    try:
        d = await get(f"{media_id}/comments", token, {"fields": "id,text,username,timestamp,like_count", "limit": 50}, client)
    except IGError as e:
        if e.is_auth:
            raise
        return []
    return d.get("data") or []


async def refresh_token(token: str, client=None) -> dict:
    """Long-lived tokens (>=24h old, not expired) can be refreshed for another 60 days."""
    return await get("refresh_access_token", token, {"grant_type": "ig_refresh_token"}, client, versioned=False)


async def exchange_long_lived(short_token: str, app_secret: str, client=None) -> dict:
    """Short-lived (1h) token -> long-lived (60 days). Needs the Instagram app secret."""
    p = {"grant_type": "ig_exchange_token", "client_secret": app_secret}
    return await get("access_token", short_token, p, client, versioned=False)


def metric_or_none(d: dict | None, name: str) -> int | None:
    m = next((x for x in (d or {}).get("data", []) if x.get("name") == name), None)
    if not m:
        return None
    vals = m.get("values") or []
    if vals and vals[0].get("value") is not None:
        return int(vals[0]["value"])
    tv = m.get("total_value") or {}
    return int(tv["value"]) if tv.get("value") is not None else None


def metric(d: dict | None, name: str) -> int:
    return metric_or_none(d, name) or 0


# ---------------- publishing (Instagram API with Instagram Login: needs instagram_business_content_publish) ----------------
async def create_container(token: str, account_id: str, params: dict, client=None) -> str:
    """Step 1: image_url / is_carousel_item / media_type=CAROUSEL + children ... -> container id."""
    d = await post(f"{account_id}/media", token, params, client)
    return str(d["id"])


async def container_status(token: str, container_id: str, client=None) -> dict:
    """status_code: IN_PROGRESS | FINISHED | ERROR | EXPIRED | PUBLISHED   (status = error subcode when ERROR)."""
    return await get(container_id, token, {"fields": "status_code,status"}, client)


async def publish_container(token: str, account_id: str, creation_id: str, client=None) -> str:
    d = await post(f"{account_id}/media_publish", token, {"creation_id": creation_id}, client)
    return str(d["id"])


async def get_publishing_limit(token: str, account_id: str, client=None) -> dict | None:
    """{'used': n, 'total': 50}  (Instagram allows 50 API-published posts per rolling 24 h; a carousel counts once)."""
    try:
        d = await get(f"{account_id}/content_publishing_limit", token, {"fields": "quota_usage,config"}, client)
    except IGError as e:
        if e.is_auth:
            raise
        return None
    row = (d.get("data") or [None])[0] or {}
    if row.get("quota_usage") is None:
        return None
    return {"used": int(row["quota_usage"]), "total": int((row.get("config") or {}).get("quota_total") or 50)}


async def get_media_info(token: str, media_id: str, client=None) -> dict:
    try:
        return await get(media_id, token, {"fields": "permalink,media_type,timestamp"}, client)
    except IGError as e:
        if e.is_auth:
            raise
        return {}