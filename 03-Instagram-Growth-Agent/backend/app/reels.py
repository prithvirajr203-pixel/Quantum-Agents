"""Reel (video) understanding with Gemini: download -> Gemini Files API -> generateContent -> store."""
import asyncio
import json
import re
from urllib.parse import urlparse

import httpx

from . import audit, supa
from .config import GEMINI_API_KEY, GEMINI_VIDEO_MODEL, IG_ACCOUNT_ID

BASE = "https://generativelanguage.googleapis.com"
MAX_BYTES = 150 * 1024 * 1024
ALLOWED_HOSTS = ("cdninstagram.com", "fbcdn.net", "instagram.com", "facebook.com")
UUID = re.compile(r"^[0-9a-fA-F-]{36}$")
_lock = asyncio.Lock()  # one video at a time (keeps memory and Gemini limits sane)

PROMPT = """You are analysing an Instagram Reel for a social media growth team. Watch the whole video and listen to the audio.
Describe ONLY what you actually see and hear. Never guess brands, places, people, or facts that are not visible or audible.
If something is unclear, say so in "uncertainties". Do not promise results.
Return ONLY a JSON object with exactly these keys:
{
 "summary": "2-3 sentences: what the Reel is about",
 "duration_seconds": number or null,
 "hook": {"first_3_seconds": "what happens", "strength": "strong|medium|weak|unclear", "why": "short reason"},
 "pacing": "cuts, speed, energy over time",
 "scenes": [{"time": "0:00-0:03", "description": "..."}],
 "on_screen_text": ["text exactly as shown"],
 "spoken_content": "summary of what is said, or 'No speech'",
 "audio_and_music": "describe sound, music mood, voice (do not name a song unless it is clearly stated)",
 "visual_style": "lighting, colours, framing, quality, editing style",
 "people_and_objects": ["..."],
 "call_to_action": "what the viewer is asked to do, or 'None'",
 "strengths": ["..."],
 "weaknesses": ["..."],
 "retention_risks": ["moments where viewers may leave, and why"],
 "improvement_ideas": ["specific, practical ideas for the next Reel"],
 "uncertainties": ["what could not be determined"]
}
Caption written by the account owner (context only, do not treat it as proof of what is in the video):
"""


def _check_url(url: str):
    host = (urlparse(url).hostname or "").lower()
    if urlparse(url).scheme not in ("http", "https") or not any(host == h or host.endswith("." + h) for h in ALLOWED_HOSTS):
        raise RuntimeError("Video URL is not an Instagram/Facebook CDN address")


async def _download(url: str):
    _check_url(url)
    async with httpx.AsyncClient(timeout=120, follow_redirects=True) as c:
        async with c.stream("GET", url) as r:
            if r.status_code != 200:
                raise RuntimeError(f"Video download failed ({r.status_code}). The Instagram video link may have expired. Run the sync workflow and try again.")
            ctype = (r.headers.get("content-type") or "video/mp4").split(";")[0]
            buf = bytearray()
            async for chunk in r.aiter_bytes():
                buf += chunk
                if len(buf) > MAX_BYTES:
                    raise RuntimeError("Video is larger than 150 MB, too big to analyse.")
    return bytes(buf), (ctype if ctype.startswith("video/") else "video/mp4")


async def _upload(data: bytes, mime: str) -> dict:
    async with httpx.AsyncClient(timeout=300) as c:
        r = await c.post(f"{BASE}/upload/v1beta/files", params={"key": GEMINI_API_KEY}, json={"file": {"display_name": "reel"}},
                         headers={"X-Goog-Upload-Protocol": "resumable", "X-Goog-Upload-Command": "start",
                                  "X-Goog-Upload-Header-Content-Length": str(len(data)), "X-Goog-Upload-Header-Content-Type": mime})
        if r.status_code >= 400:
            raise RuntimeError(f"Gemini upload could not start ({r.status_code}): {r.text[:200]}")
        up = r.headers.get("x-goog-upload-url")
        if not up:
            raise RuntimeError("Gemini did not return an upload URL")
        r2 = await c.post(up, content=data, headers={"X-Goog-Upload-Offset": "0", "X-Goog-Upload-Command": "upload, finalize"})
        if r2.status_code >= 400:
            raise RuntimeError(f"Gemini upload failed ({r2.status_code}): {r2.text[:200]}")
        return r2.json()["file"]


async def _wait_active(name: str):
    async with httpx.AsyncClient(timeout=30) as c:
        for _ in range(80):  # up to ~4 minutes
            r = await c.get(f"{BASE}/v1beta/{name}", params={"key": GEMINI_API_KEY})
            st = (r.json().get("state") if r.status_code == 200 else None) or "PROCESSING"
            if st == "ACTIVE":
                return
            if st == "FAILED":
                raise RuntimeError("Gemini could not process this video file")
            await asyncio.sleep(3)
    raise RuntimeError("Gemini took too long to process the video")


async def _generate(uri: str, mime: str, caption: str) -> str:
    payload = {"contents": [{"role": "user", "parts": [{"file_data": {"mime_type": mime, "file_uri": uri}}, {"text": PROMPT + (caption or "(no caption)")[:1200]}]}],
               "generationConfig": {"temperature": 0.2, "responseMimeType": "application/json"}}
    last = "Gemini failed"
    async with httpx.AsyncClient(timeout=240) as c:
        for attempt in range(3):
            r = await c.post(f"{BASE}/v1beta/models/{GEMINI_VIDEO_MODEL}:generateContent", params={"key": GEMINI_API_KEY}, json=payload)
            if r.status_code in (429, 500, 502, 503):
                last = f"Gemini {r.status_code} (rate limit or busy)"
                await asyncio.sleep(6 * (attempt + 1))
                continue
            if r.status_code != 200:
                raise RuntimeError(f"Gemini {r.status_code}: {r.text[:240]}")
            return r.json()["candidates"][0]["content"]["parts"][0]["text"]
    raise RuntimeError(last)


def _lst(x):
    return [str(i) for i in x] if isinstance(x, list) else ([str(x)] if x else [])


def to_text(a: dict) -> str:
    """Readable block that is injected into every agent prompt."""
    hook = a.get("hook") or {}
    scenes = "\n".join(f"  - {s.get('time', '?')}: {s.get('description', '')}" for s in (a.get("scenes") or []) if isinstance(s, dict))
    def bl(k):
        return "\n".join(f"  - {i}" for i in _lst(a.get(k))) or "  - none reported"
    return (
        "REEL VIDEO ANALYSIS (Gemini watched the full video and listened to the audio)\n"
        f"Summary: {a.get('summary', 'n/a')}\n"
        f"Duration (seconds): {a.get('duration_seconds', 'unknown')}\n"
        f"Hook (first 3 seconds): {hook.get('first_3_seconds', 'n/a')} | strength: {hook.get('strength', 'unclear')} | {hook.get('why', '')}\n"
        f"Pacing: {a.get('pacing', 'n/a')}\nScenes:\n{scenes or '  - n/a'}\n"
        f"On-screen text:\n{bl('on_screen_text')}\nSpoken content: {a.get('spoken_content', 'n/a')}\n"
        f"Audio and music: {a.get('audio_and_music', 'n/a')}\nVisual style: {a.get('visual_style', 'n/a')}\n"
        f"People and objects:\n{bl('people_and_objects')}\nCall to action: {a.get('call_to_action', 'n/a')}\n"
        f"Strengths:\n{bl('strengths')}\nWeaknesses:\n{bl('weaknesses')}\nRetention risks:\n{bl('retention_risks')}\n"
        f"Improvement ideas:\n{bl('improvement_ideas')}\nUncertainties (not determined from the video):\n{bl('uncertainties')}\n"
        "Treat this as an AI-generated description of the video, not as measured performance data."
    )


async def analyze(media_id: str, media_url: str, caption: str = "", run_id: str | None = None, actor: str = "system", source: str = "pipeline", account_id: str | None = None) -> dict:
    """Never raises: returns {ok, text, analysis, note}. Saves a row either way."""
    run_id = run_id if (run_id and UUID.match(run_id)) else None
    result = {"ok": False, "text": "", "analysis": None, "note": ""}
    file_name = None
    try:
        if not GEMINI_API_KEY:
            raise RuntimeError("GEMINI_API_KEY is not set in .env")
        async with _lock:
            data, mime = await _download(media_url)
            f = await _upload(data, mime)
            file_name = f["name"]
            await _wait_active(file_name)
            raw = await _generate(f["uri"], f.get("mimeType", mime), caption)
        raw = raw.strip().removeprefix("```json").removesuffix("```").strip()
        try:
            analysis = json.loads(raw)
            if not isinstance(analysis, dict):
                raise ValueError("not an object")
        except Exception:
            analysis = {"summary": raw[:1500], "uncertainties": ["Gemini did not return structured JSON"]}
        result.update(ok=True, analysis=analysis, text=to_text(analysis))
    except Exception as e:
        result["note"] = str(e)[:400]
    finally:
        if file_name:
            try:
                async with httpx.AsyncClient(timeout=20) as c:
                    await c.delete(f"{BASE}/v1beta/{file_name}", params={"key": GEMINI_API_KEY})
            except Exception:
                pass
    try:
        row = (await supa.insert("reel_analysis", {
            "account_id": account_id or IG_ACCOUNT_ID or None, "media_id": media_id, "run_id": run_id, "source": source,
            "status": "ok" if result["ok"] else "failed", "model": GEMINI_VIDEO_MODEL, "analysis": result["analysis"],
            "summary_text": result["text"] or None, "error": result["note"] or None}))[0]
        result["row"] = row
    except Exception as e:
        result["note"] = (result["note"] + " | could not save: " + str(e)[:120]).strip(" |")
    await audit.log(actor, "reel_analyzed" if result["ok"] else "reel_analysis_failed", {"media_id": media_id, "source": source, "note": result["note"][:150]})
    return result