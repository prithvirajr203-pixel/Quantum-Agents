
import os
import json
import logging
from pathlib import Path

import httpx
from dotenv import load_dotenv
from fastapi import APIRouter, Request, HTTPException
from fastapi.responses import PlainTextResponse

from app.agent.brain import generate_reply
from app.database.memory import get_customer


# =========================================
# ENVIRONMENT CONFIGURATION
# =========================================

BASE_DIR = Path(__file__).resolve().parents[2]
ENV_FILE = BASE_DIR / ".env"

load_dotenv(dotenv_path=ENV_FILE, override=True)


# =========================================
# LOGGING
# =========================================

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s | %(levelname)s | %(name)s | %(message)s"
)

logger = logging.getLogger(__name__)

router = APIRouter()


# =========================================
# WHATSAPP CONFIGURATION
# =========================================

VERIFY_TOKEN = os.getenv("WHATSAPP_VERIFY_TOKEN")
ACCESS_TOKEN = os.getenv("WHATSAPP_ACCESS_TOKEN")
PHONE_NUMBER_ID = os.getenv("WHATSAPP_PHONE_NUMBER_ID")

GRAPH_API_VERSION = (
    os.getenv("WHATSAPP_GRAPH_API_VERSION")
    or os.getenv("WHATSAPP_API_VERSION")
    or "v27.0"
)

logger.info("WhatsApp configuration loaded")
logger.info("Environment file found: %s", ENV_FILE.exists())
logger.info("Access token present: %s", bool(ACCESS_TOKEN))
logger.info("Phone Number ID: %s", PHONE_NUMBER_ID)
logger.info("Graph API version: %s", GRAPH_API_VERSION)


# =========================================
# VALIDATE CONFIGURATION
# =========================================

if not ACCESS_TOKEN:
    logger.error("WHATSAPP_ACCESS_TOKEN is missing")

if not PHONE_NUMBER_ID:
    logger.error("WHATSAPP_PHONE_NUMBER_ID is missing")


# =========================================
# GET: META WEBHOOK VERIFICATION
# =========================================

@router.get("/webhook")
async def verify_webhook(request: Request):

    if not VERIFY_TOKEN:
        logger.error("Webhook verification token is missing")
        raise HTTPException(
            status_code=500,
            detail="Webhook verification token missing"
        )

    params = request.query_params

    mode = params.get("hub.mode")
    token = params.get("hub.verify_token")
    challenge = params.get("hub.challenge")

    if mode == "subscribe" and token == VERIFY_TOKEN:
        logger.info("Meta webhook verification successful")
        return PlainTextResponse(challenge or "")

    logger.warning("Webhook verification failed")

    raise HTTPException(
        status_code=403,
        detail="Verification failed"
    )


# =========================================
# SEND WHATSAPP MESSAGE
# =========================================

async def send_whatsapp_message(
    to: str,
    message: str,
    phone_number_id: str
):

    if not ACCESS_TOKEN:
        raise ValueError("WHATSAPP_ACCESS_TOKEN is missing")

    if not phone_number_id:
        raise ValueError("WhatsApp Phone Number ID is missing")

    if not message or not message.strip():
        raise ValueError("AI response is empty")

    url = (
        f"https://graph.facebook.com/"
        f"{GRAPH_API_VERSION}/{phone_number_id}/messages"
    )

    headers = {
        "Authorization": f"Bearer {ACCESS_TOKEN}",
        "Content-Type": "application/json"
    }

    payload = {
        "messaging_product": "whatsapp",
        "recipient_type": "individual",
        "to": to,
        "type": "text",
        "text": {
            "preview_url": False,
            "body": message.strip()
        }
    }

    logger.info("Sending WhatsApp reply")
    logger.info("Using Phone Number ID: %s", phone_number_id)

    async with httpx.AsyncClient(timeout=30.0) as client:

        response = await client.post(
            url,
            headers=headers,
            json=payload
        )

        if response.is_error:

            # Do not log access tokens.
            logger.error(
                "WhatsApp API error | HTTP: %s | Response: %s",
                response.status_code,
                response.text
            )

            response.raise_for_status()

        result = response.json()

        messages = result.get("messages", [])

        message_id = (
            messages[0].get("id")
            if messages
            else "Not returned"
        )

        logger.info(
            "WhatsApp API accepted message | ID: %s",
            message_id
        )

        return result


# =========================================
# POST: RECEIVE WHATSAPP MESSAGES
# =========================================

@router.post("/webhook")
async def receive_message(request: Request):

    try:

        # Read incoming webhook JSON
        try:
            data = await request.json()

        except (json.JSONDecodeError, ValueError):
            logger.error("Invalid webhook JSON")
            raise HTTPException(
                status_code=400,
                detail="Invalid JSON payload"
            )

        if not isinstance(data, dict):
            raise HTTPException(
                status_code=400,
                detail="Invalid webhook payload"
            )

        logger.info(
            "Webhook object received: %s",
            data.get("object")
        )

        # Validate WhatsApp webhook
        if data.get("object") != "whatsapp_business_account":
            logger.warning("Ignored non-WhatsApp webhook")
            return {"status": "ignored"}

        entries = data.get("entry", [])

        logger.info(
            "Webhook entries received: %s",
            len(entries)
        )

        for entry in entries:

            changes = entry.get("changes", [])

            for change in changes:

                field = change.get("field")

                logger.info(
                    "Webhook field received: %s",
                    field
                )

                if field != "messages":
                    continue

                value = change.get("value", {})

                if not isinstance(value, dict):
                    continue

                logger.info("WhatsApp messages event detected")

                metadata = value.get("metadata", {})

                metadata_phone_id = (
                    metadata.get("phone_number_id")
                    if isinstance(metadata, dict)
                    else None
                )

                # Always use configured production Phone Number ID.
                phone_number_id = (
                    PHONE_NUMBER_ID or metadata_phone_id
                )

                if not phone_number_id:
                    logger.error("Phone Number ID unavailable")
                    continue

                logger.info(
                    "Using configured Phone Number ID: %s",
                    phone_number_id
                )

                messages = value.get("messages", [])

                logger.info(
                    "Incoming message count: %s",
                    len(messages)
                )

                # Process incoming customer messages
                for incoming_message in messages:

                    sender = incoming_message.get("from")
                    message_id = incoming_message.get("id")
                    message_type = incoming_message.get("type")

                    if message_type != "text":
                        logger.info(
                            "Unsupported message type: %s",
                            message_type
                        )
                        continue

                    message_text = (
                        incoming_message
                        .get("text", {})
                        .get("body", "")
                        .strip()
                    )

                    if not sender or not message_text:
                        logger.warning(
                            "Sender or message text missing"
                        )
                        continue

                    logger.info(
                        "Incoming customer message | "
                        "Sender ending: ...%s | Length: %s",
                        sender[-4:],
                        len(message_text)
                    )

                    try:

                        # Generate AI response
                        logger.info("Generating AI response...")

                        ai_reply = await generate_reply(
                            customer_message=message_text,
                            phone=sender
                        )

                        if (
                            not isinstance(ai_reply, str)
                            or not ai_reply.strip()
                        ):
                            raise ValueError(
                                "AI generated an empty response"
                            )

                        logger.info(
                            "AI response generated successfully"
                        )

                        # Verify persisted lead status in MongoDB.
                        customer = get_customer(sender)
                        logger.info(
                            "Customer lead state | Saved: %s | Status: %s",
                            customer is not None,
                            customer.get("lead_status") if customer else "none"
                        )

                        # Send WhatsApp reply
                        await send_whatsapp_message(
                            to=sender,
                            message=ai_reply.strip(),
                            phone_number_id=phone_number_id
                        )

                        logger.info(
                            "Customer message processing completed"
                        )

                    except Exception:
                        logger.exception(
                            "Failed to process message ID: %s",
                            message_id
                        )

                # Handle delivery/read status updates
                statuses = value.get("statuses", [])

                for status in statuses:

                    logger.info(
                        "WhatsApp message status: %s",
                        status.get("status")
                    )

        return {"status": "received"}

    except HTTPException:
        raise

    except Exception:
        logger.exception("Webhook processing failed")

        raise HTTPException(
            status_code=500,
            detail="Webhook processing failed"
        )
