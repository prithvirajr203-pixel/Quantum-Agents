"""/api/posting/*  - post-scoped content & hashtag writing for the logged-in user's Instagram account."""
import datetime as dt
import re
import uuid

from fastapi import APIRouter, Depends, File, Form, HTTPException, UploadFile
from pydantic import BaseModel

from . import auth, creator, media, posting, supa
from .accounts import current_account, scope
from .config import GEMINI_API_KEY, POSTING_DAILY_LIMIT

router = APIRouter(prefix="/api/posting", dependencies=[Depends(current_account)])
UUID = re.compile(r"[0-9a-fA-F-]{36}")
DIGITS = re.compile(r"\d{5,32}")
MAX_FILE_BYTES, MAX_FILES, MAX_DRAFTS_PER_DAY = 15 * 1024 * 1024, 10, 30
EDITABLE = ("draft", "ready", "failed")


def _need_uuid(v: str) -> str:
    if not UUID.fullmatch(v or ""):
        raise HTTPException(400, "Invalid id")
    return v


async def _mine(draft_id: str, conn: dict) -> dict:
    _need_uuid(draft_id)
    rows = await supa.select("post_drafts", scope({"id": f"eq.{draft_id}", "select": "*", "limit": 1}, conn))
    if not rows:
        raise HTTPException(404, "Draft not found")
    return rows[0]


async def _view(rows: list[dict], all_images: bool) -> list[dict]:
    """Adds short-lived preview links + live safety warnings."""
    wanted = []
    for r in rows:
        paths = [m["path"] for m in (r.get("media") or []) if m.get("path")]
        wanted.append(paths if all_images else paths[:1])
    flat = [p for ps in wanted for p in ps]
    try:
        urls = dict(zip(flat, await media.sign_many(flat, 3600)))
    except Exception:
        urls = {}
    out = []
    for r, ps in zip(rows, wanted):
        items = r.get("media") or []
        n = len(items)
        previews = [urls.get(p) for p in ps]
        default_url = next((m.get("media_url") for m in items if m.get("media_url")), None) or (previews[0] if previews else None)
        out.append({
            **{k: v for k, v in r.items() if k not in ("user_id",)},
            "previews": previews,
            "media_url": default_url,
            "image_count": n,
            "warnings": posting.check_post(r.get("caption") or "", r.get("hashtags") or [], n),
            "full_caption": posting.full_caption(r.get("caption") or "", r.get("hashtags") or []),
        })
    return out


async def _read_images(files: list[UploadFile]) -> list[bytes]:
    raw = []
    for f in files:
        data = await f.read()
        if len(data) > MAX_FILE_BYTES:
            raise HTTPException(400, f"{f.filename or 'An image'} is larger than 15 MB.")
        raw.append(data)
    return raw


@router.get("/insights")
async def knowledge(media_id: str | None = None, run_id: str | None = None, conn: dict = Depends(current_account)):
    """Returns target-post analysis context, analyzed post choices, best hours, and publishing limits."""
    account_id = conn["account_id"]
    posts = await creator.list_target_posts(account_id)
    chosen_id = (media_id or "").strip()
    if not chosen_id:
        analyzed = next((p for p in posts if p["has_analysis"]), None)
        chosen_id = analyzed["media_id"] if analyzed else (posts[0]["media_id"] if posts else "")

    target = None
    best_hours = {"enough_data": False, "posts": 0, "hours": [], "note": ""}
    if chosen_id and DIGITS.fullmatch(chosen_id):
        try:
            ctx, target = await creator.build_post_context(account_id, chosen_id, run_id)
            best_hours = ctx["best_hours_utc"]
        except HTTPException:
            target = None
    if not best_hours.get("posts"):
        best_hours = posting.best_hours(posts)

    return {
        "target": target,
        "posts": posts,
        "best_hours": best_hours,
        "limits": {
            "daily_limit": POSTING_DAILY_LIMIT,
            "published_last_24h": await posting.published_last_24h(account_id),
        },
        "gemini_ready": bool(GEMINI_API_KEY),
    }


@router.get("/drafts")
async def list_drafts(conn: dict = Depends(current_account)):
    rows = await supa.select("post_drafts", scope({"select": "*", "order": "created_at.desc", "limit": 30}, conn))
    return await _view(rows, all_images=False)


@router.get("/drafts/{draft_id}")
async def get_draft(draft_id: str, conn: dict = Depends(current_account)):
    return (await _view([await _mine(draft_id, conn)], all_images=True))[0]


class FromPostBody(BaseModel):
    media_id: str
    run_id: str | None = None
    brief: str = ""
    generate: bool = True


@router.post("/from-post")
async def draft_from_post(b: FromPostBody, user: dict = Depends(auth.current_user), conn: dict = Depends(current_account)):
    """Create a post-scoped draft reusing existing/default media and write caption + hashtags for that post."""
    account_id = conn["account_id"]
    ctx, target = await creator.build_post_context(account_id, b.media_id, b.run_id)
    cutoff = (dt.datetime.now(dt.timezone.utc) - dt.timedelta(hours=24)).isoformat()
    if await supa.count("post_drafts", scope({"created_at": f"gt.{cutoff}"}, conn)) >= MAX_DRAFTS_PER_DAY:
        raise HTTPException(429, "Too many drafts today. Publish or delete some first.")

    prepared, media_url, media_label = await creator.resolve_default_media(account_id, target["media_id"])
    draft_id = str(uuid.uuid4())
    path = f"{account_id}/{draft_id}/default-{int(dt.datetime.now(dt.timezone.utc).timestamp())}.jpg"
    jpg, w, h = prepared[0]
    try:
        await media.upload(path, jpg)
        media_item = {"path": path, "width": w, "height": h, "bytes": len(jpg), "source_media_id": target["media_id"], "kind": media_label}
        if media_url:
            media_item["media_url"] = media_url
        concept = {
            "target_media_id": target["media_id"],
            "target_run_id": target.get("run_id"),
            "media_label": media_label,
        }
        row = (await supa.insert("post_drafts", {
            "id": draft_id,
            "account_id": account_id,
            "user_id": user["id"],
            "status": "draft",
            "source": "existing_default",
            "brief": b.brief.strip()[:3000],
            "media": [media_item],
            "media_type": "IMAGE",
            "concept": concept,
            "context_summary": target,
            "best_hours": ctx["best_hours_utc"],
        }))[0]
    except Exception as e:
        await media.delete(path)
        raise HTTPException(502, f"Could not prepare default media: {e}")

    if b.generate:
        if not GEMINI_API_KEY:
            raise HTTPException(503, "GEMINI_API_KEY is not set in .env")
        try:
            row = await creator.generate_for_post(row, account_id, target["media_id"], target.get("run_id"), b.brief)
        except Exception as e:
            raise HTTPException(502, f"Could not write content for this post: {e}")
    return (await _view([row], all_images=True))[0]


@router.post("/drafts")
async def create_draft(
    files: list[UploadFile] = File(...),
    brief: str = Form(""),
    media_id: str = Form(""),
    run_id: str = Form(""),
    generate: bool = Form(False),
    user: dict = Depends(auth.current_user),
    conn: dict = Depends(current_account),
):
    """Create a post-scoped draft with manually uploaded image(s), optionally generating copy immediately."""
    if not 1 <= len(files) <= MAX_FILES:
        raise HTTPException(400, f"Upload 1 to {MAX_FILES} images.")
    cutoff = (dt.datetime.now(dt.timezone.utc) - dt.timedelta(hours=24)).isoformat()
    if await supa.count("post_drafts", scope({"created_at": f"gt.{cutoff}"}, conn)) >= MAX_DRAFTS_PER_DAY:
        raise HTTPException(429, "Too many drafts today. Publish or delete some first.")

    target_mid = media_id.strip()
    target_rid = run_id.strip() or None
    concept = {}
    target = None
    best_hours = None
    if target_mid:
        ctx, target = await creator.build_post_context(conn["account_id"], target_mid, target_rid)
        concept = {"target_media_id": target["media_id"], "target_run_id": target.get("run_id")}
        best_hours = ctx["best_hours_utc"]

    raw = await _read_images(files)
    try:
        prepared = media.prepare_uploads(raw)
    except media.MediaError as e:
        raise HTTPException(400, str(e))

    draft_id = str(uuid.uuid4())
    saved = []
    try:
        for i, (jpg, w, h) in enumerate(prepared):
            path = f"{conn['account_id']}/{draft_id}/own-{i + 1}.jpg"
            await media.upload(path, jpg)
            saved.append({"path": path, "width": w, "height": h, "bytes": len(jpg)})
        row = (await supa.insert("post_drafts", {
            "id": draft_id,
            "account_id": conn["account_id"],
            "user_id": user["id"],
            "status": "draft",
            "source": "upload",
            "brief": brief.strip()[:3000],
            "media": saved,
            "media_type": "IMAGE" if len(saved) == 1 else "CAROUSEL",
            "concept": concept or None,
            **({"context_summary": target} if target else {}),
            **({"best_hours": best_hours} if best_hours else {}),
        }))[0]
    except Exception as e:
        for m in saved:
            await media.delete(m["path"])
        raise HTTPException(502, f"Could not save the images: {e}")

    if generate and target_mid:
        if not GEMINI_API_KEY:
            raise HTTPException(503, "GEMINI_API_KEY is not set in .env")
        try:
            row = await creator.generate_for_post(row, conn["account_id"], target["media_id"], target.get("run_id"), brief)
        except Exception as e:
            raise HTTPException(502, f"Could not write content for this post: {e}")
    return (await _view([row], all_images=True))[0]


class GenerateBody(BaseModel):
    media_id: str | None = None
    run_id: str | None = None
    brief: str | None = None


@router.post("/drafts/{draft_id}/generate")
async def generate(draft_id: str, b: GenerateBody | None = None, conn: dict = Depends(current_account)):
    d = await _mine(draft_id, conn)
    if d["status"] not in EDITABLE:
        raise HTTPException(409, "This post can no longer be changed.")
    if not GEMINI_API_KEY:
        raise HTTPException(503, "GEMINI_API_KEY is not set in .env")
    concept = d.get("concept") or {}
    media_id = (b.media_id if b and b.media_id else None) or concept.get("target_media_id")
    if not media_id:
        raise HTTPException(400, "Select a target post before generating content and hashtags.")
    run_id = (b.run_id if b and b.run_id else None) or concept.get("target_run_id")
    brief = b.brief if (b and b.brief is not None) else (d.get("brief") or "")
    try:
        row = await creator.generate_for_post(d, conn["account_id"], media_id, run_id, brief)
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(502, f"The agent could not finish: {e}. You can still edit the caption yourself.")
    return (await _view([row], all_images=True))[0]


@router.post("/drafts/{draft_id}/photos")
async def own_photos(draft_id: str, files: list[UploadFile] = File(...), conn: dict = Depends(current_account)):
    """Replace the draft's image(s) with user-selected JPG/PNG/WebP while keeping caption and hashtags intact."""
    d = await _mine(draft_id, conn)
    if d["status"] not in EDITABLE:
        raise HTTPException(409, "Unschedule or cancel this post before changing its photo.")
    if not 1 <= len(files) <= MAX_FILES:
        raise HTTPException(400, f"Upload 1 to {MAX_FILES} images.")
    raw = await _read_images(files)
    try:
        prepared = media.prepare_uploads(raw)
    except media.MediaError as e:
        raise HTTPException(400, str(e))
    try:
        row = await creator.attach_photos(d, prepared)
    except Exception as e:
        raise HTTPException(502, f"Could not save the photos: {e}")
    return (await _view([row], all_images=True))[0]


@router.post("/drafts/{draft_id}/reset-media")
async def reset_default_media(draft_id: str, conn: dict = Depends(current_account)):
    """Restore the target post's default image while keeping caption and hashtags intact."""
    d = await _mine(draft_id, conn)
    if d["status"] not in EDITABLE:
        raise HTTPException(409, "Unschedule or cancel this post before changing its photo.")
    target_mid = (d.get("concept") or {}).get("target_media_id")
    if not target_mid:
        raise HTTPException(400, "No target post linked to this draft.")
    prepared, media_url, media_label = await creator.resolve_default_media(conn["account_id"], target_mid)
    try:
        row = await creator.attach_media_bytes(
            d, prepared, source="existing_default", prefix="default", media_url=media_url, source_media_id=target_mid
        )
        concept = {**(row.get("concept") or {}), "media_label": media_label}
        patched = await supa.patch("post_drafts", scope({"id": f"eq.{draft_id}"}, conn), {"concept": concept})
        row = patched[0] if patched else {**row, "concept": concept}
    except Exception as e:
        raise HTTPException(502, f"Could not restore default image: {e}")
    return (await _view([row], all_images=True))[0]


class EditBody(BaseModel):
    caption: str | None = None
    hashtags: list[str] | None = None
    brief: str | None = None


@router.patch("/drafts/{draft_id}")
async def edit(draft_id: str, b: EditBody, conn: dict = Depends(current_account)):
    d = await _mine(draft_id, conn)
    if d["status"] not in EDITABLE:
        raise HTTPException(409, "Unschedule or cancel this post before editing it.")
    patch = {"updated_at": dt.datetime.now(dt.timezone.utc).isoformat()}
    if b.caption is not None:
        patch["caption"] = b.caption.strip()[:3000]
    if b.hashtags is not None:
        patch["hashtags"] = posting.clean_hashtags(b.hashtags)[:40]
    if b.brief is not None:
        patch["brief"] = b.brief.strip()[:3000]
    if d["status"] == "failed":
        patch["status"], patch["error"] = "ready", None
    elif d["status"] == "draft" and (patch.get("caption") or d.get("caption")):
        patch["status"] = "ready"
    rows = await supa.patch("post_drafts", scope({"id": f"eq.{draft_id}"}, conn), patch)
    return (await _view(rows, all_images=True))[0]


class ApproveBody(BaseModel):
    publish_at: str | None = None   # ISO time with timezone; empty = publish now


@router.post("/drafts/{draft_id}/approve")
async def approve(draft_id: str, b: ApproveBody, user: dict = Depends(auth.current_user), conn: dict = Depends(current_account)):
    """Human approval before anything is published to Instagram."""
    d = await _mine(draft_id, conn)
    if d["status"] not in ("draft", "ready"):
        raise HTTPException(409, f"This post is already {d['status']}.")
    if conn.get("status") != "active":
        raise HTTPException(409, "Your Instagram connection needs attention. Reconnect on the Account page first.")
    errs = posting.hard_errors(d.get("caption") or "", d.get("hashtags") or [], len(d.get("media") or []))
    if errs:
        raise HTTPException(400, " ".join(errs))
    now = dt.datetime.now(dt.timezone.utc)
    when = now
    if b.publish_at:
        when = posting._parse(b.publish_at)
        if when is None:
            raise HTTPException(400, "publish_at must be an ISO date and time, for example 2026-12-25T18:30:00+05:30")
        if when > now + dt.timedelta(days=30):
            raise HTTPException(400, "You can schedule at most 30 days ahead.")
        if when < now:
            when = now
    rows = await supa.patch("post_drafts", scope({"id": f"eq.{draft_id}", "status": "in.(draft,ready)"}, conn),
                            {"status": "scheduled", "scheduled_at": when.isoformat(), "error": None, "updated_at": now.isoformat()})
    if not rows:
        raise HTTPException(409, "This post was changed by someone else. Reload and try again.")
    if when <= now + dt.timedelta(seconds=5):
        posting.spawn(posting.publish_due())
    return (await _view(rows, all_images=True))[0]


@router.post("/drafts/{draft_id}/unschedule")
async def unschedule(draft_id: str, conn: dict = Depends(current_account)):
    await _mine(draft_id, conn)
    rows = await supa.patch("post_drafts", scope({"id": f"eq.{draft_id}", "status": "eq.scheduled"}, conn),
                            {"status": "ready", "scheduled_at": None, "updated_at": dt.datetime.now(dt.timezone.utc).isoformat()})
    if not rows:
        raise HTTPException(409, "It is already being published or is no longer scheduled.")
    return (await _view(rows, all_images=True))[0]


@router.post("/drafts/{draft_id}/retry")
async def retry(draft_id: str, conn: dict = Depends(current_account)):
    await _mine(draft_id, conn)
    rows = await supa.patch("post_drafts", scope({"id": f"eq.{draft_id}", "status": "in.(failed,cancelled)"}, conn),
                            {"status": "ready", "error": None, "scheduled_at": None, "creation_id": None, "updated_at": dt.datetime.now(dt.timezone.utc).isoformat()})
    if not rows:
        raise HTTPException(409, "Only failed or cancelled posts can be retried.")
    return (await _view(rows, all_images=True))[0]


@router.delete("/drafts/{draft_id}")
async def delete_draft(draft_id: str, conn: dict = Depends(current_account)):
    d = await _mine(draft_id, conn)
    if d["status"] in ("scheduled", "publishing", "published"):
        raise HTTPException(409, "Unschedule it first. Published posts stay in your history.")
    await supa.delete("post_drafts", scope({"id": f"eq.{draft_id}"}, conn))
    for m in d.get("media") or []:
        if m.get("path"):
            await media.delete(m["path"])
    return {"ok": True}
