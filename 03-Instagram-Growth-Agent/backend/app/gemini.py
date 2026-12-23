import asyncio
import json
import httpx
from .config import GEMINI_API_KEY, GEMINI_MODEL

PROMPT = """You are an Instagram community manager assistant.
For EACH comment below, classify it and draft a short, warm, human reply suggestion.
Return ONLY a JSON array. One object per comment, same order, with keys:
comment_id (string, copy exactly),
sentiment ("positive"|"neutral"|"negative"),
category ("question"|"praise"|"feedback"|"criticism"|"collaboration"|"spam"|"other"),
intent (short phrase),
response_recommended (boolean; false for spam/emoji-only/no reply needed),
suggested_reply (string; empty if not recommended; reply in the commenter's language; no hashtags; never promise things),
rationale (one short sentence),
safety_flags (array of strings, e.g. ["spam","abusive","scam_link"]; empty if none),
confidence (number 0-1).
Never invent facts about the account. These are SUGGESTIONS for human approval, nothing is posted.

Comments:
"""


async def classify(comments: list[dict]) -> list[dict]:
    """comments: [{comment_id, text, username, post_caption}]"""
    if not GEMINI_API_KEY:
        raise RuntimeError("GEMINI_API_KEY is not set in .env")
    body = PROMPT + json.dumps(comments, ensure_ascii=False)
    url = f"https://generativelanguage.googleapis.com/v1beta/models/{GEMINI_MODEL}:generateContent"
    payload = {
        "contents": [{"role": "user", "parts": [{"text": body}]}],
        "generationConfig": {"temperature": 0.2, "responseMimeType": "application/json"},
    }
    last = None
    async with httpx.AsyncClient(timeout=60) as c:
        for attempt in range(3):
            r = await c.post(url, params={"key": GEMINI_API_KEY}, json=payload)
            if r.status_code in (429, 500, 502, 503):
                last = f"Gemini {r.status_code}"
                await asyncio.sleep(4 * (attempt + 1))
                continue
            if r.status_code != 200:
                raise RuntimeError(f"Gemini {r.status_code}: {r.text[:200]}")
            text = r.json()["candidates"][0]["content"]["parts"][0]["text"]
            text = text.strip().removeprefix("```json").removesuffix("```").strip()
            data = json.loads(text)
            return data if isinstance(data, list) else [data]
    raise RuntimeError(last or "Gemini failed")


async def generate_text(prompt: str, temperature: float = 0.3) -> str:
    if not GEMINI_API_KEY:
        raise RuntimeError("GEMINI_API_KEY is not set in .env")
    url = f"https://generativelanguage.googleapis.com/v1beta/models/{GEMINI_MODEL}:generateContent"
    payload = {"contents": [{"role": "user", "parts": [{"text": prompt}]}], "generationConfig": {"temperature": temperature}}
    async with httpx.AsyncClient(timeout=90) as c:
        for attempt in range(3):
            r = await c.post(url, params={"key": GEMINI_API_KEY}, json=payload)
            if r.status_code in (429, 500, 502, 503):
                await asyncio.sleep(4 * (attempt + 1))
                continue
            if r.status_code != 200:
                raise RuntimeError(f"Gemini {r.status_code}: {r.text[:200]}")
            return r.json()["candidates"][0]["content"]["parts"][0]["text"].strip()
    raise RuntimeError("Gemini unavailable (rate limit)")