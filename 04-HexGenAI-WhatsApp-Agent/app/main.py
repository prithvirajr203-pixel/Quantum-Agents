
import os
import hmac
import logging
from pathlib import Path

from datetime import datetime, timedelta, timezone
from collections import Counter

from fastapi import FastAPI, HTTPException, Query, Header
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel
from urllib.parse import urlparse

from app.whatsapp.webhook import router as whatsapp_router
from app.agent.brain import generate_reply

from app.database.connection import client as mongo_client
from app.database.memory import (
    customers,
    messages as messages_collection,
    get_customer,
    get_history,
    get_leads,
    set_lead_status,
    VALID_LEAD_STATUSES
)

from app.services.website_crawler import (
    crawl_website,
    validate_public_url
)

from app.database.knowledge import (
    knowledge_collection,
    initialize_knowledge,
    save_website_documents
)


# LOGGING
logging.basicConfig(level=logging.INFO)
logger = logging.getLogger(__name__)


# FASTAPI APPLICATION
app = FastAPI(
    title="HexGenAI WhatsApp Agent",
    description="Bilingual AI-powered WhatsApp business assistant",
    version="1.3.0"
)


# DASHBOARD HTML FILE & STATIC ASSETS
DASHBOARD_DIR = Path(__file__).parent / "dashboard"
DASHBOARD_FILE = DASHBOARD_DIR / "index.html"
DASHBOARD_ASSETS_DIR = DASHBOARD_DIR / "assets"

if DASHBOARD_ASSETS_DIR.exists():
    app.mount(
        "/dashboard/assets",
        StaticFiles(directory=str(DASHBOARD_ASSETS_DIR)),
        name="dashboard-assets"
    )


# WHATSAPP WEBHOOK
app.include_router(
    whatsapp_router,
    prefix="/api"
)


# REQUEST MODELS
class AgentTestRequest(BaseModel):
    message: str


class WebsiteCrawlRequest(BaseModel):
    url: str
    max_pages: int = 30


class LeadStatusUpdateRequest(BaseModel):
    status: str


# ----------------------------------
# BASIC APPLICATION ENDPOINTS
# ----------------------------------

@app.get("/")
def home():
    return {
        "company": "HexGenAI",
        "project": "WhatsApp AI Agent",
        "status": "running"
    }


@app.get("/health")
def health():
    return {
        "status": "healthy"
    }


# ----------------------------------
# VISUAL ADMIN DASHBOARD
# ----------------------------------

@app.get("/dashboard")
def dashboard():

    if not DASHBOARD_FILE.exists():
        raise HTTPException(
            status_code=404,
            detail="Dashboard HTML file not found."
        )

    return FileResponse(
        DASHBOARD_FILE,
        media_type="text/html"
    )


# ----------------------------------
# AI AGENT TEST API
# ----------------------------------

@app.post("/api/agent/test")
async def test_agent(request: AgentTestRequest):

    if not request.message.strip():
        raise HTTPException(
            status_code=400,
            detail="Message cannot be empty."
        )

    try:
        answer = await generate_reply(
            request.message
        )

        return {
            "status": "success",
            "customer_message": request.message,
            "ai_reply": answer
        }

    except Exception:

        logger.exception("AI generation failed")

        raise HTTPException(
            status_code=500,
            detail="AI response generation failed. Check server logs."
        )


# ----------------------------------
# WEBSITE KNOWLEDGE INGESTION API
# ----------------------------------

@app.post("/api/knowledge/crawl")
async def crawl_company_website(
    request: WebsiteCrawlRequest,
    admin_key: str = Header(
        default="",
        alias="X-Admin-Key"
    )
):

    expected_key = os.getenv("KNOWLEDGE_ADMIN_KEY", "")

    if not expected_key or not hmac.compare_digest(
        admin_key,
        expected_key
    ):
        raise HTTPException(
            status_code=401,
            detail="Unauthorized"
        )

    if not 1 <= request.max_pages <= 30:
        raise HTTPException(
            status_code=400,
            detail="max_pages must be between 1 and 30."
        )

    try:
        parsed_url = validate_public_url(request.url)
        domain = parsed_url.hostname.lower()

        documents = await crawl_website(
            request.url,
            max_pages=request.max_pages
        )

        if not documents:
            raise HTTPException(
                status_code=422,
                detail="No readable website pages were found. Existing knowledge was not changed."
            )

        initialize_knowledge()

        total_chunks = save_website_documents(
            documents,
            domain
        )

        return {
            "status": "success",
            "website": request.url,
            "pages_read": len(documents),
            "knowledge_chunks_saved": total_chunks
        }

    except HTTPException:
        raise

    except Exception:
        logger.exception("Website knowledge ingestion failed")

        raise HTTPException(
            status_code=500,
            detail="Website crawling failed. Check server logs."
        )


# ----------------------------------
# DASHBOARD SUMMARY API
# ----------------------------------

@app.get("/api/dashboard/summary")
def dashboard_summary():

    try:

        now = datetime.now(timezone.utc)
        start_of_today = now.replace(hour=0, minute=0, second=0, microsecond=0)
        last_24h = now - timedelta(hours=24)

        total = customers.count_documents({})

        status_counts = {}

        for status in VALID_LEAD_STATUSES:

            status_counts[status] = customers.count_documents({
                "lead_status": status
            })

        total_conversations = len(messages_collection.distinct("phone"))
        active_conversations = len(
            messages_collection.distinct(
                "phone",
                {"timestamp": {"$gte": last_24h}}
            )
        )
        total_messages = messages_collection.count_documents({})
        messages_today = messages_collection.count_documents({
            "timestamp": {"$gte": start_of_today}
        })

        qualified_total = (
            status_counts.get("qualified", 0)
            + status_counts.get("converted", 0)
        )
        converted_total = status_counts.get("converted", 0)
        conversion_rate = (
            round((converted_total / total) * 100, 1)
            if total > 0
            else 0.0
        )

        knowledge_chunks = knowledge_collection.count_documents({})
        knowledge_pages = len(knowledge_collection.distinct("source_url"))

        return {
            "status": "success",
            "total_customers": total,
            "total_conversations": total_conversations,
            "active_conversations": active_conversations,
            "qualified_leads": qualified_total,
            "conversion_rate": conversion_rate,
            "messages_today": messages_today,
            "total_messages": total_messages,
            "knowledge_chunks": knowledge_chunks,
            "knowledge_pages": knowledge_pages,
            "lead_status_counts": status_counts
        }

    except Exception:

        logger.exception("Dashboard summary failed")

        raise HTTPException(
            status_code=500,
            detail="Could not retrieve dashboard summary."
        )


# ----------------------------------
# CUSTOMER LEADS API
# ----------------------------------

@app.get("/api/dashboard/leads")
def dashboard_leads(
    status: str = None,
    limit: int = Query(
        default=100,
        ge=1,
        le=500
    )
):

    if status and status not in VALID_LEAD_STATUSES:

        raise HTTPException(
            status_code=400,
            detail="Invalid lead status."
        )

    try:

        leads = get_leads(
            status=status,
            limit=limit
        )

        return {
            "status": "success",
            "count": len(leads),
            "leads": leads
        }

    except Exception:

        logger.exception("Could not retrieve customer leads")

        raise HTTPException(
            status_code=500,
            detail="Could not retrieve customer leads."
        )


# ----------------------------------
# INDIVIDUAL CUSTOMER API
# ----------------------------------

@app.get("/api/dashboard/leads/{phone}")
def dashboard_customer(phone: str):

    try:

        customer = get_customer(phone)

        if not customer:

            raise HTTPException(
                status_code=404,
                detail="Customer not found."
            )

        return {
            "status": "success",
            "customer": customer
        }

    except HTTPException:
        raise

    except Exception:

        logger.exception("Could not retrieve customer")

        raise HTTPException(
            status_code=500,
            detail="Could not retrieve customer details."
        )


# ----------------------------------
# UPDATE LEAD STATUS API (ADMIN)
# ----------------------------------

@app.patch("/api/dashboard/leads/{phone}/status")
def dashboard_update_lead_status(
    phone: str,
    request: LeadStatusUpdateRequest,
    admin_key: str = Header(
        default="",
        alias="X-Admin-Key"
    )
):
    expected_key = os.getenv("KNOWLEDGE_ADMIN_KEY", "")

    if not expected_key or not hmac.compare_digest(
        admin_key,
        expected_key
    ):
        raise HTTPException(
            status_code=401,
            detail="Unauthorized"
        )

    if request.status not in ["converted", "lost"]:
        raise HTTPException(
            status_code=400,
            detail="Status must be 'converted' or 'lost'."
        )

    try:
        updated = set_lead_status(phone, request.status)
        if not updated:
            raise HTTPException(
                status_code=404,
                detail="Customer not found."
            )

        return {
            "status": "success",
            "customer": get_customer(phone)
        }
    except HTTPException:
        raise
    except Exception:
        logger.exception("Could not update lead status")
        raise HTTPException(
            status_code=500,
            detail="Could not update lead status."
        )


# ----------------------------------
# LIVE WHATSAPP CONVERSATIONS API
# ----------------------------------

@app.get("/api/dashboard/conversations")
def dashboard_conversations(
    limit: int = Query(default=100, ge=1, le=500)
):
    try:
        now = datetime.now(timezone.utc)
        last_24h = now - timedelta(hours=24)

        pipeline = [
            {"$sort": {"timestamp": -1}},
            {
                "$group": {
                    "_id": "$phone",
                    "last_message": {"$first": "$content"},
                    "last_role": {"$first": "$role"},
                    "last_message_at": {"$first": "$timestamp"},
                    "first_message_at": {"$last": "$timestamp"},
                    "message_count": {"$sum": 1}
                }
            },
            {"$sort": {"last_message_at": -1}},
            {"$limit": limit}
        ]

        grouped = list(messages_collection.aggregate(pipeline))
        phones = [item["_id"] for item in grouped if item.get("_id")]

        customer_map = {}
        if phones:
            for doc in customers.find({"phone": {"$in": phones}}, {"_id": 0}):
                customer_map[doc.get("phone")] = doc

        conversations = []
        for item in grouped:
            phone = item["_id"]
            if not phone:
                continue
            cust = customer_map.get(phone, {})
            last_ts = item.get("last_message_at")
            if last_ts is not None and last_ts.tzinfo is None:
                last_ts = last_ts.replace(tzinfo=timezone.utc)
            is_active = bool(last_ts and last_ts >= last_24h)

            conversations.append({
                "phone": phone,
                "name": cust.get("name"),
                "company": cust.get("company"),
                "email": cust.get("email"),
                "interested_service": cust.get("interested_service"),
                "requirement": cust.get("requirement"),
                "lead_status": cust.get("lead_status", "new"),
                "last_message": item.get("last_message", ""),
                "last_role": item.get("last_role", "user"),
                "last_message_at": last_ts.isoformat() if last_ts else None,
                "message_count": item.get("message_count", 0),
                "is_active": is_active
            })

        return {
            "status": "success",
            "count": len(conversations),
            "conversations": conversations
        }
    except Exception:
        logger.exception("Could not retrieve conversations")
        raise HTTPException(
            status_code=500,
            detail="Could not retrieve conversations."
        )


@app.get("/api/dashboard/conversations/{phone}")
def dashboard_conversation_detail(
    phone: str,
    limit: int = Query(default=200, ge=1, le=500)
):
    try:
        customer = get_customer(phone)
        history = get_history(phone, limit=limit)

        if not customer and not history:
            raise HTTPException(
                status_code=404,
                detail="Conversation not found."
            )

        serialized = []
        for msg in history:
            ts = msg.get("timestamp")
            if ts is not None and ts.tzinfo is None:
                ts = ts.replace(tzinfo=timezone.utc)
            serialized.append({
                "role": msg.get("role", "user"),
                "content": msg.get("content", ""),
                "timestamp": ts.isoformat() if ts else None
            })

        return {
            "status": "success",
            "phone": phone,
            "customer": customer,
            "message_count": len(serialized),
            "messages": serialized
        }
    except HTTPException:
        raise
    except Exception:
        logger.exception("Could not retrieve conversation history")
        raise HTTPException(
            status_code=500,
            detail="Could not retrieve conversation history."
        )


# ----------------------------------
# KNOWLEDGE BASE API
# ----------------------------------

@app.get("/api/dashboard/knowledge")
def dashboard_knowledge():
    try:
        pipeline = [
            {
                "$group": {
                    "_id": {
                        "domain": "$domain",
                        "source_url": "$source_url"
                    },
                    "title": {"$first": "$title"},
                    "chunk_count": {"$sum": 1},
                    "last_indexed_at": {"$max": "$created_at"}
                }
            },
            {"$sort": {"last_indexed_at": -1, "chunk_count": -1}}
        ]

        grouped = list(knowledge_collection.aggregate(pipeline))
        sources = []
        domains = set()
        total_chunks = 0
        latest_indexed = None

        for item in grouped:
            key = item.get("_id", {})
            domain = key.get("domain", "")
            url = key.get("source_url", "")
            count = item.get("chunk_count", 0)
            ts = item.get("last_indexed_at")
            if ts is not None and ts.tzinfo is None:
                ts = ts.replace(tzinfo=timezone.utc)
            if domain:
                domains.add(domain)
            total_chunks += count
            if ts and (latest_indexed is None or ts > latest_indexed):
                latest_indexed = ts

            sources.append({
                "domain": domain,
                "source_url": url,
                "title": item.get("title") or url,
                "chunk_count": count,
                "last_indexed_at": ts.isoformat() if ts else None
            })

        return {
            "status": "success",
            "domains": sorted(domains),
            "total_pages": len(sources),
            "total_chunks": total_chunks,
            "last_indexed_at": latest_indexed.isoformat() if latest_indexed else None,
            "sources": sources
        }
    except Exception:
        logger.exception("Could not retrieve knowledge base")
        raise HTTPException(
            status_code=500,
            detail="Could not retrieve knowledge base."
        )


# ----------------------------------
# ANALYTICS API (REAL DB DATA ONLY)
# ----------------------------------

@app.get("/api/dashboard/analytics")
def dashboard_analytics(
    days: int = Query(default=14, ge=7, le=90)
):
    try:
        now = datetime.now(timezone.utc)
        start_day = (now - timedelta(days=days - 1)).replace(
            hour=0, minute=0, second=0, microsecond=0
        )

        day_keys = [
            (start_day + timedelta(days=offset)).strftime("%Y-%m-%d")
            for offset in range(days)
        ]

        messages_per_day = {k: 0 for k in day_keys}
        conv_phones_per_day = {k: set() for k in day_keys}
        leads_per_day = {k: 0 for k in day_keys}
        qualified_per_day = {k: 0 for k in day_keys}

        for msg in messages_collection.find(
            {"timestamp": {"$gte": start_day}},
            {"_id": 0, "phone": 1, "timestamp": 1}
        ):
            ts = msg.get("timestamp")
            if not ts:
                continue
            if ts.tzinfo is None:
                ts = ts.replace(tzinfo=timezone.utc)
            key = ts.strftime("%Y-%m-%d")
            if key in messages_per_day:
                messages_per_day[key] += 1
                if msg.get("phone"):
                    conv_phones_per_day[key].add(msg["phone"])

        service_counter = Counter()
        status_counter = {s: 0 for s in VALID_LEAD_STATUSES}

        for cust in customers.find(
            {},
            {"_id": 0, "created_at": 1, "updated_at": 1, "lead_status": 1, "interested_service": 1}
        ):
            st = cust.get("lead_status", "new")
            if st in status_counter:
                status_counter[st] += 1

            svc = (cust.get("interested_service") or "").strip()
            if svc:
                service_counter[svc] += 1

            created = cust.get("created_at")
            if created:
                if created.tzinfo is None:
                    created = created.replace(tzinfo=timezone.utc)
                key = created.strftime("%Y-%m-%d")
                if key in leads_per_day:
                    leads_per_day[key] += 1

            if st in ("qualified", "converted"):
                updated = cust.get("updated_at") or created
                if updated:
                    if updated.tzinfo is None:
                        updated = updated.replace(tzinfo=timezone.utc)
                    key = updated.strftime("%Y-%m-%d")
                    if key in qualified_per_day:
                        qualified_per_day[key] += 1

        top_services = [
            {"service": name, "count": count}
            for name, count in service_counter.most_common(8)
        ]

        total_customers = sum(status_counter.values())
        converted_count = status_counter.get("converted", 0)
        qualified_count = status_counter.get("qualified", 0) + converted_count

        return {
            "status": "success",
            "days": days,
            "labels": day_keys,
            "conversations_per_day": [len(conv_phones_per_day[k]) for k in day_keys],
            "messages_per_day": [messages_per_day[k] for k in day_keys],
            "leads_per_day": [leads_per_day[k] for k in day_keys],
            "qualified_per_day": [qualified_per_day[k] for k in day_keys],
            "top_services": top_services,
            "status_counts": status_counter,
            "total_customers": total_customers,
            "qualified_count": qualified_count,
            "converted_count": converted_count,
            "qualification_rate": round((qualified_count / total_customers) * 100, 1) if total_customers else 0.0,
            "conversion_rate": round((converted_count / total_customers) * 100, 1) if total_customers else 0.0
        }
    except Exception:
        logger.exception("Could not compute analytics")
        raise HTTPException(
            status_code=500,
            detail="Could not compute analytics."
        )


# ----------------------------------
# SYSTEM STATUS API (NON-SECRET FLAGS)
# ----------------------------------

@app.get("/api/dashboard/status")
def dashboard_status():
    mongo_ok = False
    try:
        mongo_client.admin.command("ping")
        mongo_ok = True
    except Exception:
        mongo_ok = False

    return {
        "status": "success",
        "mongodb_connected": mongo_ok,
        "database_name": "hexgenai",
        "whatsapp_configured": bool(
            os.getenv("WHATSAPP_ACCESS_TOKEN")
            and os.getenv("WHATSAPP_PHONE_NUMBER_ID")
        ),
        "whatsapp_verify_token_configured": bool(os.getenv("WHATSAPP_VERIFY_TOKEN")),
        "graph_api_version": (
            os.getenv("WHATSAPP_GRAPH_API_VERSION")
            or os.getenv("WHATSAPP_API_VERSION")
            or "v27.0"
        ),
        "groq_configured": bool(os.getenv("GROQ_API_KEY")),
        "groq_model": os.getenv("GROQ_MODEL", "openai/gpt-oss-120b"),
        "knowledge_admin_key_configured": bool(os.getenv("KNOWLEDGE_ADMIN_KEY")),
        "knowledge_domain": "hexgenai.in",
        "knowledge_chunks": knowledge_collection.count_documents({})
    }
