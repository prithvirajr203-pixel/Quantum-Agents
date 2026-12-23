"""Images for the Posting Agent: make them Instagram-legal (JPEG, 4:5 .. 1.91:1, <= 8 MB) and keep them in a PRIVATE
Supabase Storage bucket. Instagram receives short-lived signed links, never a public bucket."""
import io
import unicodedata  # noqa: F401  (kept for callers)

import httpx
from PIL import Image, ImageFilter, ImageOps

from .config import POSTING_BUCKET, SUPABASE_SERVICE_KEY, SUPABASE_URL

Image.MAX_IMAGE_PIXELS = 60_000_000          # refuse decompression bombs
MIN_RATIO, MAX_RATIO = 0.8, 1.91             # Instagram feed: 4:5 .. 1.91:1
MAX_SIDE = 1440
MAX_BYTES = 7_500_000                        # Instagram limit is 8 MB


class MediaError(ValueError):
    pass


def _open(data: bytes) -> Image.Image:
    try:
        im = Image.open(io.BytesIO(data))
        im.load()
    except Exception as e:
        raise MediaError("This file is not a readable image (use JPG, PNG or WebP).") from e
    im = ImageOps.exif_transpose(im)
    if im.mode in ("RGBA", "LA", "P"):
        im = im.convert("RGBA")
        bg = Image.new("RGB", im.size, (255, 255, 255))
        bg.paste(im, mask=im.split()[-1])
        return bg
    return im.convert("RGB")


def _fit_ratio(im: Image.Image, target: float) -> Image.Image:
    """Never crop the picture: place it on a blurred copy of itself until the canvas has the wanted ratio."""
    w, h = im.size
    r = w / h
    if abs(r - target) < 0.004:
        return im
    cw, ch = (round(h * target), h) if r < target else (w, round(w / target))
    bg = ImageOps.fit(im, (cw, ch), Image.LANCZOS).filter(ImageFilter.GaussianBlur(28))
    bg.paste(im, ((cw - w) // 2, (ch - h) // 2))
    return bg


def normalise(data: bytes, target_ratio: float | None = None) -> tuple[bytes, int, int]:
    """-> (jpeg bytes, width, height). target_ratio forces a ratio (carousel: every slide must match the first one)."""
    im = _open(data)
    w, h = im.size
    if w < 10 or h < 10:
        raise MediaError("Image is too small.")
    target = target_ratio or min(max(w / h, MIN_RATIO), MAX_RATIO)
    im = _fit_ratio(im, target)
    im.thumbnail((MAX_SIDE, MAX_SIDE), Image.LANCZOS)
    if im.width < 320:                                   # Instagram minimum width
        k = 320 / im.width
        im = im.resize((320, round(im.height * k)), Image.LANCZOS)
    for q in (90, 84, 78, 70, 60):
        buf = io.BytesIO()
        im.save(buf, "JPEG", quality=q, optimize=True)
        if buf.tell() <= MAX_BYTES:
            return buf.getvalue(), im.width, im.height
    raise MediaError("Image is too large even after compression.")


def normalise_set(files: list[bytes]) -> list[tuple[bytes, int, int]]:
    """Carousel: Instagram crops every slide to the FIRST slide's ratio, so we pad them all to it instead (nothing is cut off)."""
    first = _open(files[0]).size
    target = min(max(first[0] / first[1], MIN_RATIO), MAX_RATIO)
    return [normalise(f, target) for f in files]


def prepare_uploads(files: list[bytes]) -> list[tuple[bytes, int, int]]:
    """Normalise 1 or more user-uploaded JPG/PNG/WebP images into Instagram-legal JPEGs."""
    if not files:
        raise MediaError("Select at least one image (JPG, PNG, or WebP).")
    return [normalise(files[0])] if len(files) == 1 else normalise_set(files)


# ---------------- Supabase Storage (REST) ----------------
def _h(extra: dict | None = None) -> dict:
    h = {"apikey": SUPABASE_SERVICE_KEY}
    if SUPABASE_SERVICE_KEY.startswith("eyJ"):
        h["Authorization"] = f"Bearer {SUPABASE_SERVICE_KEY}"
    h.update(extra or {})
    return h


def _storage(path: str) -> str:
    return f"{SUPABASE_URL}/storage/v1/{path.lstrip('/')}"


async def upload(path: str, data: bytes, content_type: str = "image/jpeg") -> None:
    async with httpx.AsyncClient(timeout=60) as c:
        r = await c.post(_storage(f"object/{POSTING_BUCKET}/{path}"), content=data, headers=_h({"Content-Type": content_type, "x-upsert": "true"}))
    if r.status_code >= 400:
        hint = " Run supabase/004_posting_agent.sql (it creates the 'post-media' bucket)." if r.status_code == 404 else ""
        raise RuntimeError(f"Storage upload failed ({r.status_code}): {r.text[:160]}.{hint}")


async def download(path: str) -> bytes:
    async with httpx.AsyncClient(timeout=60) as c:
        r = await c.get(_storage(f"object/authenticated/{POSTING_BUCKET}/{path}"), headers=_h())
    if r.status_code >= 400:
        raise RuntimeError(f"Storage download failed ({r.status_code})")
    return r.content


async def delete(path: str) -> None:
    try:
        async with httpx.AsyncClient(timeout=30) as c:
            await c.delete(_storage(f"object/{POSTING_BUCKET}/{path}"), headers=_h())
    except Exception:
        pass   # a leftover file is harmless; never block the user


async def sign_many(paths: list[str], seconds: int = 3600) -> list[str | None]:
    """Short-lived HTTPS links (same order as paths). None where Storage could not sign a path."""
    if not paths:
        return []
    async with httpx.AsyncClient(timeout=30) as c:
        r = await c.post(_storage(f"object/sign/{POSTING_BUCKET}"), json={"expiresIn": seconds, "paths": paths}, headers=_h({"Content-Type": "application/json"}))
    if r.status_code >= 400:
        raise RuntimeError(f"Could not create image links ({r.status_code}): {r.text[:160]}")
    by_path = {}
    for row in r.json():
        u = row.get("signedURL")
        if u and not row.get("error"):
            by_path[row.get("path")] = u if u.startswith("http") else _storage(u[len("/storage/v1"):] if u.startswith("/storage/v1") else u)
    return [by_path.get(p) for p in paths]