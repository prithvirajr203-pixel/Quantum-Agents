import os
from pathlib import Path
from dotenv import load_dotenv

ROOT = Path(__file__).resolve().parents[2]
load_dotenv(ROOT.parent / ".env")
load_dotenv(ROOT / ".env")


def env(key: str, default: str = "") -> str:
    return os.getenv(key, default).strip()


SUPABASE_URL = env("SUPABASE_URL").rstrip("/")
SUPABASE_SERVICE_KEY = env("SUPABASE_SERVICE_KEY")
SUPABASE_ANON_KEY = env("SUPABASE_ANON_KEY")
N8N_WEBHOOK_URL = env("N8N_WEBHOOK_URL", "http://localhost:5678/webhook/instagram-new-post")
N8N_HEADER_NAME = env("N8N_WEBHOOK_HEADER_NAME")
N8N_HEADER_VALUE = env("N8N_WEBHOOK_HEADER_VALUE")
GEMINI_API_KEY = env("GEMINI_API_KEY")
GEMINI_MODEL = env("GEMINI_MODEL", "gemini-3.1-flash-lite").replace("models/", "")
COMMENT_MINUTES = int(env("COMMENT_ANALYSIS_MINUTES", "15") or 15)
# ---- multi-user ----
ENCRYPTION_KEY = env("ENCRYPTION_KEY")
SIGNUP_ENABLED = env("SIGNUP_ENABLED", "true").lower() in ("1", "true", "yes")
SIGNUP_INVITE_CODE = env("SIGNUP_INVITE_CODE")
IG_API_VERSION = env("IG_API_VERSION", "v27.0")
SYNC_HOURS = float(env("SYNC_HOURS", "6") or 6)
MONITOR_MINUTES = int(env("MONITOR_MINUTES", "5") or 5)
N8N_MULTIUSER_READY = env("N8N_MULTIUSER_READY", "false").lower() in ("1", "true", "yes")
IG_ACCOUNT_ID = env("IG_ACCOUNT_ID")
MAX_CONCURRENT_RUNS = int(env("MAX_CONCURRENT_RUNS", "3") or 3)
IG_APP_SECRET = env("IG_APP_SECRET")
SNAPSHOT_UTC_OFFSET_MIN = int(env("SNAPSHOT_UTC_OFFSET_MIN", "330") or 330)
CORS_ORIGINS = [o.strip() for o in env("CORS_ORIGINS", "http://localhost:5173").split(",") if o.strip()]
RUN_TIMEOUT_MIN = 60
APP_NAME = env("APP_NAME", "Master Growth Engine")
POSTING_AGENT_KEY = env("POSTING_AGENT_KEY")
GEMINI_VIDEO_MODEL = env("GEMINI_VIDEO_MODEL", GEMINI_MODEL).replace("models/", "")
INTERNAL_API_KEY = env("INTERNAL_API_KEY")
# ---- Posting Agent ----
POSTING_BUCKET = env("POSTING_BUCKET", "post-media")
POSTING_DAILY_LIMIT = int(env("POSTING_DAILY_LIMIT", "10") or 10)
