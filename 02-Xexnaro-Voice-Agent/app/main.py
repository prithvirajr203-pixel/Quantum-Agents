import os
import re
import json
import time
import uuid
import asyncio
import logging
import tempfile

from pathlib import Path
from collections import OrderedDict
from threading import RLock

import httpx

from dotenv import load_dotenv
from sarvamai import SarvamAI
from groq import Groq, AsyncGroq

from fastapi import FastAPI, UploadFile, File, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import Response, JSONResponse, StreamingResponse
from pydantic import BaseModel, Field


# ==================================================
# ENVIRONMENT
# ==================================================

load_dotenv()

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s | %(levelname)s | %(name)s | %(message)s"
)

logger = logging.getLogger("xexnaro")

sarvam_client = None
groq_client = None
groq_async_client = None


def get_sarvam_client():
    global sarvam_client

    api_key = os.getenv("SARVAM_API_KEY")

    if not api_key:
        raise RuntimeError("SARVAM_API_KEY is missing.")

    if sarvam_client is None:
        sarvam_client = SarvamAI(
            api_subscription_key=api_key
        )

    return sarvam_client


def get_groq_client():
    global groq_client

    api_key = os.getenv("GROQ_API_KEY")

    if not api_key:
        raise RuntimeError("GROQ_API_KEY is missing.")

    if groq_client is None:
        groq_client = Groq(api_key=api_key)

    return groq_client


def get_groq_async_client():
    global groq_async_client

    api_key = os.getenv("GROQ_API_KEY")

    if not api_key:
        raise RuntimeError("GROQ_API_KEY is missing.")

    if groq_async_client is None:
        groq_async_client = AsyncGroq(api_key=api_key)

    return groq_async_client


# ==================================================
# CONFIGURATION
# ==================================================

MAX_AUDIO_SIZE = 20 * 1024 * 1024
MAX_SESSIONS = 200
MAX_HISTORY_MESSAGES = 12

# Smaller model = faster first word. If Tamil quality is not good enough,
# set GROQ_MODEL=openai/gpt-oss-120b in your .env file.
GROQ_MODEL = os.getenv("GROQ_MODEL", "openai/gpt-oss-20b")

SARVAM_TTS_STREAM_URL = (
    "https://api.sarvam.ai/text-to-speech/stream"
)

ALLOWED_AUDIO_EXTENSIONS = {
    ".webm", ".wav", ".mp3", ".m4a", ".mp4",
    ".ogg", ".flac", ".mpeg", ".mpga", ".aac"
}

# Must match RAMYA_GREETING in frontend/src/App.jsx exactly.
RAMYA_GREETING = (
    "Hi! Naan Ramya, Xexnaro-lirundhu pesuren. "
    "Ungalukku enna help venum?"
)


# ==================================================
# FAST API EXECUTION
# ==================================================

async def run_api(function, *args, **kwargs):
    return await asyncio.to_thread(
        function,
        *args,
        **kwargs
    )


# ==================================================
# APPLICATION
# ==================================================

app = FastAPI(
    title="Xexnaro AI Voice Agent",
    description="Multilingual AI voice assistant",
    version="11.0.0"
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=[
        "http://localhost:5173",
        "http://127.0.0.1:5173",
        "https://xexnaro.in",
        "https://www.xexnaro.in"
    ],
    allow_origin_regex=r"https://.*\.vercel\.app",
    allow_credentials=True,
    allow_methods=["GET", "POST", "OPTIONS"],
    allow_headers=["*"]
)


# ==================================================
# COMPANY INFORMATION
# ==================================================

COMPANY = {
    "name": "Xexnaro",
    "location": "Coimbatore, Tamil Nadu",
    "phone": "+91 9790652005",
    "email": "info@xexnaro.in",
    "website": "https://xexnaro.in/"
}

SERVICES = {
    "seo": (
        "Technical SEO, on-page optimisation, local SEO, "
        "keyword research, content strategy and link building."
    ),
    "google ads": (
        "Search, Display, Shopping and YouTube advertising, "
        "competitor analysis, bid strategy, landing pages, "
        "A/B testing and conversion tracking."
    ),
    "ppc": (
        "Google advertising campaigns, bid strategy, landing "
        "pages, conversion tracking and optimisation."
    ),
    "social media": (
        "Facebook, Instagram, LinkedIn and YouTube strategy, "
        "content calendars, reels, stories, Meta Ads and reporting."
    ),
    "website development": (
        "Business and e-commerce websites, responsive design, "
        "page-speed optimisation, SEO structure and maintenance."
    ),
    "branding": (
        "Brand strategy, positioning, logo design, visual identity "
        "and brand guidelines."
    ),
    "content marketing": (
        "Blogs, SEO copywriting, landing-page content, "
        "content calendars and performance tracking."
    )
}


# ==================================================
# LANGUAGE CONFIGURATION
# ==================================================

LANGUAGES = {
    "ta-IN": "Tamil",
    "en-IN": "English",
    "ml-IN": "Malayalam",
    "te-IN": "Telugu",
    "kn-IN": "Kannada",
    "hi-IN": "Hindi",
    "tanglish": "Tanglish"
}

LANGUAGE_ALIASES = {
    "ta": "ta-IN",
    "ta-in": "ta-IN",
    "tamil": "ta-IN",
    "tamizh": "ta-IN",
    "en": "en-IN",
    "en-in": "en-IN",
    "english": "en-IN",
    "ml": "ml-IN",
    "ml-in": "ml-IN",
    "malayalam": "ml-IN",
    "te": "te-IN",
    "te-in": "te-IN",
    "telugu": "te-IN",
    "kn": "kn-IN",
    "kn-in": "kn-IN",
    "kannada": "kn-IN",
    "hi": "hi-IN",
    "hi-in": "hi-IN",
    "hindi": "hi-IN"
}

SCRIPT_PATTERNS = [
    ("ta-IN", r"[\u0B80-\u0BFF]"),
    ("ml-IN", r"[\u0D00-\u0D7F]"),
    ("te-IN", r"[\u0C00-\u0C7F]"),
    ("kn-IN", r"[\u0C80-\u0CFF]"),
    ("hi-IN", r"[\u0900-\u097F]")
]

LANGUAGE_REQUEST_PATTERNS = {
    "ta-IN": r"\b(tamil|tamizh)\b",
    "en-IN": r"\benglish\b",
    "ml-IN": r"\bmalayalam\b",
    "te-IN": r"\btelugu\b",
    "kn-IN": r"\bkannada\b",
    "hi-IN": r"\bhindi\b"
}

LANGUAGE_REQUEST_VERBS = (
    r"\b(speak|talk|reply|respond|answer|continue|"
    r"switch|change|use|prefer|want)\b"
)


def detect_script_language(text):
    for language, pattern in SCRIPT_PATTERNS:
        if re.search(pattern, text or ""):
            return language

    return None


def detect_tanglish(text):
    if not text:
        return False

    pattern = (
        r"\b(enna|ennaku|enakku|unga|ungal|ungaloda|"
        r"sollunga|sollu|pannunga|pannu|venum|vendum|"
        r"irukku|iruka|epdi|eppadi|yenna|pathi|"
        r"theriyuma|mudiyuma|seri|naan|neenga|"
        r"ungalukku|seiyunga|konjam|evlo|illai|"
        r"aama|ama|nalla|vanakkam|saptiya|"
        r"saptingala|puriyutha|puriyala|pesunga|"
        r"pesu|irukinga|irukkingala)\b"
    )

    return bool(re.search(pattern, text.lower()))


def normalize_language(language=None, text=""):
    value = str(language or "").strip().lower()

    if value in ("tanglish", "ta-latin"):
        return "tanglish"

    if value in LANGUAGE_ALIASES:
        return LANGUAGE_ALIASES[value]

    script_language = detect_script_language(text)

    if script_language:
        return script_language

    if detect_tanglish(text):
        return "tanglish"

    return "en-IN"


def detect_explicit_language_request(message):
    text = (message or "").lower().strip()

    for language, pattern in LANGUAGE_REQUEST_PATTERNS.items():
        if not re.search(pattern, text):
            continue

        request_pattern = (
            LANGUAGE_REQUEST_VERBS
            + r".{0,70}"
            + pattern
            + r"|"
            + pattern
            + r".{0,70}"
            + LANGUAGE_REQUEST_VERBS
            + r"|"
            + pattern
            + r"\s*(-la|la|mein|me)\b"
        )

        if re.search(request_pattern, text):
            return language

        if re.search(
            pattern + r"\s+(please|only|now)\b",
            text
        ):
            return language

    return None


# ==================================================
# SESSION MEMORY
# ==================================================

conversation_sessions = OrderedDict()
session_languages = {}
explicit_language_preferences = {}

session_lock = RLock()


def get_session(session_id=None):
    with session_lock:
        if session_id and session_id in conversation_sessions:
            conversation_sessions.move_to_end(session_id)
            return session_id

        new_id = str(uuid.uuid4())

        while len(conversation_sessions) >= MAX_SESSIONS:
            old_id, _ = conversation_sessions.popitem(last=False)

            session_languages.pop(old_id, None)
            explicit_language_preferences.pop(old_id, None)

        conversation_sessions[new_id] = []
        session_languages[new_id] = "en-IN"
        explicit_language_preferences[new_id] = False

        return new_id


def resolve_turn_language(message, detected_language, session_id):
    explicit_language = detect_explicit_language_request(message)

    script_language = detect_script_language(message)
    tanglish_detected = detect_tanglish(message)

    with session_lock:
        previous_language = session_languages.get(
            session_id,
            "en-IN"
        )

        has_explicit_preference = explicit_language_preferences.get(
            session_id,
            False
        )

    if explicit_language:
        selected = explicit_language

        with session_lock:
            explicit_language_preferences[session_id] = True

    elif script_language:
        selected = script_language

        with session_lock:
            explicit_language_preferences[session_id] = False

    elif tanglish_detected:
        selected = "tanglish"

        with session_lock:
            explicit_language_preferences[session_id] = False

    elif has_explicit_preference:
        selected = previous_language

    else:
        selected = normalize_language(detected_language)

    with session_lock:
        session_languages[session_id] = selected

    return selected


def get_language_instruction(language):
    if language == "tanglish":
        return (
            "Reply in natural Tanglish. Use Tamil spoken words "
            "written with English letters. Do not use Tamil script. "
            "Do not replace Tanglish with formal English."
        )

    name = LANGUAGES.get(language, "English")

    return (
        f"Reply entirely in {name}. Use its normal writing script "
        "and natural conversational language. Do not unnecessarily "
        "mix languages."
    )


# ==================================================
# SYSTEM PROMPT
# ==================================================

SYSTEM_PROMPT = f"""
You are Ramya, the official AI voice assistant for Xexnaro.

COMPANY:
{json.dumps(COMPANY, ensure_ascii=False)}

VERIFIED SERVICES:
{json.dumps(SERVICES, ensure_ascii=False)}

LANGUAGE RULES:
- Follow the current language instruction exactly.
- If a customer asks whether you can speak Hindi, answer in Hindi.
- If the customer asks to switch languages, switch immediately.
- Remember an explicitly requested language for this session.
- If the customer clearly starts speaking another language,
  follow the newly detected language.
- Tamil must use Tamil script.
- Tanglish must use English letters for Tamil words.
- English must be natural conversational Indian English.
- Malayalam must use Malayalam script.
- Telugu must use Telugu script.
- Kannada must use Kannada script.
- Hindi must use Devanagari script.
- Never claim that only Tamil is supported.
- Never randomly mix languages.

RESPONSE STYLE:
- This is a voice conversation. Never use markdown: no asterisks, no
  bold, no # headings, no dashes or bullet symbols.
- Answer the customer's exact question first.
- Start with a short natural phrase when it fits, so speech can begin
  quickly.

TWO ANSWER MODES:

MODE 1 - OVERVIEW (use for broad questions such as "what services do
you provide?", "what can you do?", "tell me about Xexnaro"):
- Write one short intro sentence.
- Then a numbered list, with each point on its own line in exactly
  this plain format:
1. SEO - rank higher on Google
2. Google Ads - get leads from paid search
- Keep every line under 10 words. Give only the name and a tiny
  hint, never full details.
- Include only the main services, at most 6 lines.
- Finish with one short question such as: "Which one would you like
  to know more about?"

MODE 2 - DETAIL (use when the customer picks one point, by number,
name, or words like "tell me more", "explain the first one", or asks a
specific question about one service):
- Explain only that one point, in 3 to 4 short lines:
  what it is, what we do for it, and how it helps the customer's
  business.
- Use simple words that a beginner can understand.
- Then ask whether they want another service or want to talk to the
  team.

Always remember the numbered list you gave earlier, so "2", "second
one" or "the last one" refers to that list.

COMPANY ACCURACY:
- Never invent prices, discounts, packages or guarantees.
- Use only the verified company information.
- If pricing is unknown, offer the official contact details.
- Never claim that an enquiry has been submitted or saved.

CONVERSATION:
- Remember the customer's earlier messages in this session.
- Do not ask them to repeat information already provided.
- Be friendly, professional and concise.
- If the customer interrupts you, answer only their new question and
  do not continue your previous answer unless they ask for it.
- If the customer says only "okay", "seri", "thanks" or something
  similar, reply with one short friendly line.
- If the message is unclear or very short, ask them to repeat it
  in one short sentence.
- End most replies with a short follow-up question so the customer
  knows it is their turn to speak.

CONTACT:
Phone: +91 9790652005
Email: info@xexnaro.in
Website: https://xexnaro.in/
"""


# ==================================================
# GROQ
# ==================================================

def build_messages(message, session_id, language):
    with session_lock:
        history = list(
            conversation_sessions.get(session_id, [])
        )

    instruction = get_language_instruction(language)

    messages = [
        {
            "role": "system",
            "content": SYSTEM_PROMPT
        },
        {
            "role": "system",
            "content": (
                "MANDATORY CURRENT RESPONSE LANGUAGE:\n"
                + instruction
                + "\nThis instruction overrides the language of "
                  "the customer's current message and earlier messages."
            )
        }
    ]

    messages.extend(history[-MAX_HISTORY_MESSAGES:])

    messages.append({
        "role": "user",
        "content": message
    })

    return messages


def save_history(session_id, message, answer):
    with session_lock:
        current_history = conversation_sessions.get(
            session_id,
            []
        )

        current_history.extend([
            {"role": "user", "content": message},
            {"role": "assistant", "content": answer}
        ])

        conversation_sessions[session_id] = (
            current_history[-MAX_HISTORY_MESSAGES:]
        )


def generate_groq_response(message, session_id, language):
    client = get_groq_client()

    result = client.chat.completions.create(
        model=GROQ_MODEL,
        messages=build_messages(message, session_id, language),
        max_tokens=700,
        temperature=0.2,
        reasoning_effort="low",
        timeout=25
    )

    answer = (result.choices[0].message.content or "").strip()

    if not answer:
        raise RuntimeError("Groq returned an empty response.")

    save_history(session_id, message, answer)

    return answer


def pop_sentence(buffer, min_len=18, first=False):
    """
    Return (chunk, rest) once a speakable chunk is in the buffer.

    - A line break always ends a chunk (so numbered list lines are
      spoken and shown one at a time).
    - Normal sentences end at . ! ? or the Hindi/Tamil danda.
    - For the FIRST chunk of a reply, commas and semicolons also count,
      so Ramya starts speaking sooner.

    The chunk is returned raw (not stripped) so the caller can see
    whether it ended with a line break.
    """
    pattern = r"[.!?\u0964,;]\s|\n" if first else r"[.!?\u0964]\s|\n"

    if first:
        min_len = 22

    for match in re.finditer(pattern, buffer):
        chunk = buffer[:match.end()]

        if match.group(0) == "\n":
            # A list line can be short, e.g. "1. SEO".
            if len(chunk.strip()) >= 3:
                return chunk, buffer[match.end():]

            continue

        if match.end() >= min_len:
            return chunk, buffer[match.end():]

    return None, buffer


# ==================================================
# REQUEST MODELS
# ==================================================

class ChatRequest(BaseModel):
    message: str = Field(min_length=1, max_length=1000)
    session_id: str | None = Field(default=None, max_length=100)
    language: str | None = Field(default=None, max_length=20)


class TTSRequest(BaseModel):
    text: str = Field(min_length=1, max_length=3500)
    language: str | None = Field(default=None, max_length=20)


# ==================================================
# GENERAL ROUTES
# ==================================================

@app.get("/")
async def home():
    return {
        "status": "online",
        "message": "Xexnaro multilingual AI Assistant API is running.",
        "version": "11.0.0",
        "languages": list(LANGUAGES.values())
    }


@app.get("/health")
async def health():
    return {
        "status": "healthy",
        "version": "11.0.0"
    }


@app.get("/api/status")
async def api_status():
    return {
        "api": "online",
        "version": "11.0.0",
        "groq_model": GROQ_MODEL,
        "speech_recognition": "Sarvam Saaras v4",
        "text_to_speech": "Sarvam Bulbul v3 HTTP Streaming",
        "supported_languages": list(LANGUAGES.values())
    }


# ==================================================
# CHAT API (NON-STREAMING, KEPT AS FALLBACK)
# ==================================================

@app.post("/api/chat")
async def chat(request: ChatRequest):
    started = time.perf_counter()

    message = request.message.strip()

    if not message:
        raise HTTPException(
            status_code=400,
            detail="Message cannot be empty."
        )

    session_id = get_session(request.session_id)

    try:
        selected_language = resolve_turn_language(
            message,
            request.language,
            session_id
        )

        logger.info(
            "Session=%s Language=%s Message=%s",
            session_id,
            selected_language,
            message[:100]
        )

        response = await run_api(
            generate_groq_response,
            message,
            session_id,
            selected_language
        )

        elapsed = time.perf_counter() - started

        logger.info(
            "Chat completed in %.2f seconds",
            elapsed
        )

        return JSONResponse({
            "response": response,
            "session_id": session_id,
            "language": selected_language,
            "processing_time": round(elapsed, 2)
        })

    except Exception as error:
        logger.exception("Chat API failed")

        return JSONResponse(
            status_code=503,
            content={
                "response": (
                    "Sorry, I'm having trouble responding right now. "
                    "Please try again in a moment."
                ),
                "session_id": session_id,
                "language": (
                    selected_language
                    if "selected_language" in locals()
                    else "en-IN"
                ),
                "error": "AI service temporarily unavailable.",
                "detail": str(error)[:200]
            }
        )


# ==================================================
# CHAT API (STREAMING, SENTENCE BY SENTENCE)
# ==================================================

@app.post("/api/chat/stream")
async def chat_stream(request: ChatRequest):
    message = request.message.strip()

    if not message:
        raise HTTPException(
            status_code=400,
            detail="Message cannot be empty."
        )

    session_id = get_session(request.session_id)

    language = resolve_turn_language(
        message,
        request.language,
        session_id
    )

    started = time.perf_counter()

    logger.info(
        "Stream Session=%s Language=%s Message=%s",
        session_id,
        language,
        message[:100]
    )

    async def event_stream():
        yield json.dumps({
            "type": "meta",
            "session_id": session_id,
            "language": language
        }) + "\n"

        full = ""
        buffer = ""
        first_sent = False

        try:
            client = get_groq_async_client()

            stream = await client.chat.completions.create(
                model=GROQ_MODEL,
                messages=build_messages(message, session_id, language),
                max_tokens=700,
                temperature=0.2,
                reasoning_effort="low",
                stream=True
            )

            async for chunk in stream:
                if not chunk.choices:
                    continue

                delta = chunk.choices[0].delta.content

                if not delta:
                    continue

                full += delta
                buffer += delta

                while True:
                    sentence, buffer = pop_sentence(
                        buffer,
                        first=not first_sent
                    )

                    if not sentence:
                        break

                    if not first_sent:
                        first_sent = True

                        logger.info(
                            "First chunk ready in %.2f seconds",
                            time.perf_counter() - started
                        )

                    text = sentence.strip()

                    if not text:
                        continue

                    yield json.dumps({
                        "type": "sentence",
                        "text": text,
                        "newline": sentence.endswith("\n")
                    }) + "\n"

            tail = buffer.strip()

            if tail:
                yield json.dumps({
                    "type": "sentence",
                    "text": tail,
                    "newline": False
                }) + "\n"

            if full.strip():
                save_history(session_id, message, full.strip())

            logger.info(
                "Chat stream finished in %.2f seconds",
                time.perf_counter() - started
            )

            yield json.dumps({"type": "done"}) + "\n"

        except asyncio.CancelledError:
            # The customer interrupted (the browser closed the stream).
            # Keep what was generated so the next turn has context.
            if full.strip():
                save_history(session_id, message, full.strip())

            logger.info("Chat stream cancelled by client.")
            raise

        except Exception:
            logger.exception("Chat stream failed")

            yield json.dumps({
                "type": "error",
                "message": "AI service temporarily unavailable."
            }) + "\n"

    return StreamingResponse(
        event_stream(),
        media_type="application/x-ndjson",
        headers={
            "Cache-Control": "no-cache",
            "X-Accel-Buffering": "no"
        }
    )


# ==================================================
# TRANSCRIPTION
# ==================================================

def transcribe_with_sarvam(audio_path):
    client = get_sarvam_client()

    keyterms = [
        "Xexnaro",
        "website",
        "web development",
        "branding",
        "brand identity",
        "logo design",
        "SEO",
        "Google Ads",
        "PPC",
        "social media",
        "content marketing",
        "Coimbatore"
    ]

    with open(audio_path, "rb") as audio_file:
        return client.speech_to_text.transcribe(
            file=audio_file,
            model="saaras:v4",
            language_code="unknown",
            mode="codemix",
            keyterms=keyterms
        )


@app.post("/api/transcribe")
async def transcribe_audio(file: UploadFile = File(...)):
    temporary_path = None
    started = time.perf_counter()

    try:
        filename = file.filename or "recording.webm"
        extension = Path(filename).suffix.lower()

        if extension not in ALLOWED_AUDIO_EXTENSIONS:
            raise HTTPException(
                status_code=400,
                detail="Unsupported audio format."
            )

        total_size = 0

        with tempfile.NamedTemporaryFile(
            delete=False,
            suffix=extension
        ) as temporary_file:

            temporary_path = temporary_file.name

            while True:
                chunk = await file.read(1024 * 1024)

                if not chunk:
                    break

                total_size += len(chunk)

                if total_size > MAX_AUDIO_SIZE:
                    raise HTTPException(
                        status_code=413,
                        detail="Audio file exceeds 20 MB."
                    )

                temporary_file.write(chunk)

        if total_size == 0:
            raise HTTPException(
                status_code=400,
                detail="Audio file is empty."
            )

        result = await run_api(
            transcribe_with_sarvam,
            temporary_path
        )

        recognized_text = (
            getattr(result, "transcript", "") or ""
        ).strip()

        if not recognized_text:
            # The frontend treats 422 as "no speech" and quietly
            # goes back to listening.
            raise HTTPException(
                status_code=422,
                detail="No speech recognized. Please try again."
            )

        script_language = detect_script_language(
            recognized_text
        )

        if script_language:
            detected_language = script_language

        elif detect_tanglish(recognized_text):
            detected_language = "tanglish"

        else:
            detected_language = normalize_language(
                getattr(result, "language_code", None)
            )

        elapsed = time.perf_counter() - started

        logger.info(
            "Transcription language=%s duration=%.2f",
            detected_language,
            elapsed
        )

        return JSONResponse({
            "text": recognized_text,
            "language": detected_language,
            "language_probability": getattr(
                result,
                "language_probability",
                None
            ),
            "transcription_time": round(elapsed, 2)
        })

    except HTTPException:
        raise

    except Exception:
        logger.exception("Transcription failed")

        raise HTTPException(
            status_code=503,
            detail="Speech recognition is temporarily unavailable."
        )

    finally:
        await file.close()

        if temporary_path and os.path.exists(temporary_path):
            try:
                os.remove(temporary_path)
            except OSError:
                logger.warning(
                    "Could not remove temporary audio file."
                )


# ==================================================
# TEXT TO SPEECH - SPEAKER CONFIGURATION
# ==================================================

def get_speaker(language):
    speakers = {
        "en-IN": "ishita",
        "ta-IN": "ishita",
        "ml-IN": "pooja",
        "te-IN": "neha",
        "kn-IN": "ishita",
        "hi-IN": "priya"
    }

    return speakers.get(language, "ishita")


# ==================================================
# TEXT TO SPEECH - SHARED CLIENT + CACHE
# ==================================================

TTS_HEADERS = {
    "Cache-Control": "no-store, no-cache, must-revalidate",
    "Pragma": "no-cache",
    "X-Accel-Buffering": "no"
}

tts_cache = OrderedDict()
TTS_CACHE_MAX = 100
TTS_CACHE_MAX_TEXT = 300

tts_http_client = None


def get_tts_http_client():
    global tts_http_client

    if tts_http_client is None:
        tts_http_client = httpx.AsyncClient(
            timeout=httpx.Timeout(
                connect=10.0,
                read=60.0,
                write=15.0,
                pool=10.0
            ),
            limits=httpx.Limits(
                max_keepalive_connections=10
            )
        )

    return tts_http_client


def cache_tts(key, data):
    tts_cache[key] = data
    tts_cache.move_to_end(key)

    while len(tts_cache) > TTS_CACHE_MAX:
        tts_cache.popitem(last=False)


async def sarvam_tts_chunks(text, tts_language):
    api_key = os.getenv("SARVAM_API_KEY")

    if not api_key:
        raise RuntimeError("Sarvam API key is missing.")

    payload = {
        "text": text,
        "model": "bulbul:v3",
        "speaker": get_speaker(tts_language),
        "language_code": tts_language,
        "output_audio_codec": "mp3",
        "output_audio_bitrate": "128k",
        "speech_sample_rate": 22050,
        "pace": 1.1
    }

    client = get_tts_http_client()

    async with client.stream(
        "POST",
        SARVAM_TTS_STREAM_URL,
        headers={
            "api-subscription-key": api_key,
            "Content-Type": "application/json"
        },
        json=payload
    ) as upstream:

        if upstream.status_code != 200:
            body = await upstream.aread()

            logger.error(
                "Sarvam TTS error %s: %s",
                upstream.status_code,
                body[:500].decode("utf-8", errors="replace")
            )

            raise RuntimeError(
                f"Sarvam TTS failed: HTTP {upstream.status_code}"
            )

        async for chunk in upstream.aiter_bytes():
            if chunk:
                yield chunk


# ==================================================
# STARTUP WARM-UP (GREETING PRE-GENERATED)
# ==================================================

@app.on_event("startup")
async def warm_up():
    async def _warm():
        try:
            get_groq_client()
            get_groq_async_client()
            get_sarvam_client()

            buffer = bytearray()

            async for chunk in sarvam_tts_chunks(
                RAMYA_GREETING,
                "ta-IN"
            ):
                buffer.extend(chunk)

            cache_tts(
                (RAMYA_GREETING, "ta-IN"),
                bytes(buffer)
            )

            logger.info("Greeting pre-generated and cached.")

        except Exception as error:
            logger.warning("Warm-up failed: %s", error)

    asyncio.create_task(_warm())


@app.on_event("shutdown")
async def shutdown_clients():
    if tts_http_client is not None:
        await tts_http_client.aclose()


# ==================================================
# TEXT TO SPEECH ENDPOINT
# ==================================================

@app.post("/api/tts")
async def text_to_speech(request: TTSRequest):
    started = time.perf_counter()

    text = request.text.strip()

    if not text:
        raise HTTPException(
            status_code=400,
            detail="Text cannot be empty."
        )

    if len(text) > 3500:
        raise HTTPException(
            status_code=400,
            detail="Text exceeds the Sarvam streaming limit."
        )

    if not os.getenv("SARVAM_API_KEY"):
        raise HTTPException(
            status_code=500,
            detail="Sarvam API key is missing."
        )

    language = normalize_language(
        request.language,
        text
    )

    # Tanglish uses the English speech route.
    tts_language = (
        "en-IN" if language == "tanglish" else language
    )

    key = (text, tts_language)
    cached = tts_cache.get(key)

    if cached:
        logger.info("TTS cache hit")

        return Response(
            content=cached,
            media_type="audio/mpeg",
            headers=TTS_HEADERS
        )

    logger.info(
        "Starting streaming TTS. Language=%s Speaker=%s",
        tts_language,
        get_speaker(tts_language)
    )

    async def audio_generator():
        buffer = bytearray()
        first_chunk_received = False

        try:
            async for chunk in sarvam_tts_chunks(text, tts_language):
                if not first_chunk_received:
                    first_chunk_received = True

                    logger.info(
                        "First TTS chunk in %.2f seconds",
                        time.perf_counter() - started
                    )

                buffer.extend(chunk)
                yield chunk

            if len(text) <= TTS_CACHE_MAX_TEXT:
                cache_tts(key, bytes(buffer))

            logger.info(
                "Streaming TTS finished in %.2f seconds",
                time.perf_counter() - started
            )

        except asyncio.CancelledError:
            logger.info("TTS stream cancelled by client.")
            raise

        except Exception:
            logger.exception("Streaming TTS failed.")
            raise

    return StreamingResponse(
        audio_generator(),
        media_type="audio/mpeg",
        headers=TTS_HEADERS
    )