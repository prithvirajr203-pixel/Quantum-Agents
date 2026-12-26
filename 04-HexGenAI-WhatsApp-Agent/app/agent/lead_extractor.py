
import os
import json
import logging

from dotenv import load_dotenv
from groq import AsyncGroq

from app.database.memory import save_customer

load_dotenv()

GROQ_API_KEY = os.getenv("GROQ_API_KEY")
GROQ_MODEL = os.getenv("GROQ_MODEL", "openai/gpt-oss-120b")

logger = logging.getLogger(__name__)


EXTRACTION_PROMPT = """
You are a customer lead information extraction system.

Read the conversation and extract only information explicitly
provided or confirmed by the customer.

Return one valid JSON object with these exact fields:

{
    "name": null,
    "interested_service": null,
    "requirement": null,
    "company": null,
    "email": null,
    "purpose": null,
    "platform": null,
    "languages": null,
    "contact": null,
    "timeline": null,
    "budget": null
}

Rules:

1. Never invent information.
2. Use null when information is not available.
3. Extract information from both customer and assistant messages,
   but only treat customer-provided facts as confirmed.
4. Do not treat examples suggested by the assistant as customer choices.
5. If the customer confirms an option suggested by the assistant,
   extract that option.
6. For "interested_service", extract the specific HexGenAI service the
   customer says they want or confirms interest in (for example,
   "Social Media Automation", "AI Social Media Automation", "AI Chatbot", etc.).
   If they only ask about a service topic without confirming a named service,
   use the clear service name they asked about only when explicitly requested.
7. Combine related customer requirements clearly into "requirement"
   (e.g., generating images, captions, hashtags, publishing content, niche, frequency).
8. If the customer says they do NOT have a company or wants to skip
   company or email (e.g., "no company", "skip", "none", "N/A", "personal"),
   return null for that field. Do NOT store placeholder text like "None" or "skip".
9. Preserve the latest customer correction. If the customer corrects a
   previously given name, service, requirement, company, or email, return
   the updated value only.
10. Return JSON only.
11. Do not include Markdown or explanations.
"""


SKIP_VALUES = {
    "none",
    "n/a",
    "na",
    "nil",
    "skip",
    "no company",
    "no business",
    "not applicable",
    "don't have one",
    "dont have one",
    "no email"
}


async def extract_and_save_lead(phone, history):
    """
    Extract customer information from conversation history
    and save confirmed details to MongoDB under the WhatsApp sender phone.

    Returns the saved MongoDB customer document if saving succeeded,
    or None if saving failed.
    """

    if not phone or not str(phone).strip():
        logger.warning("Lead extraction skipped: missing phone identifier")
        return None

    phone = str(phone).strip()

    if not GROQ_API_KEY:
        logger.error("GROQ_API_KEY is missing in .env")
        return None

    if not history:
        try:
            return save_customer(phone=phone)
        except Exception:
            logger.exception("Failed to initialize customer record")
            return None

    transcript = ""

    for message in history:
        role = message.get("role", "unknown")
        content = message.get("content", "")

        transcript += f"{role.upper()}: {content}\n"

    client = AsyncGroq(api_key=GROQ_API_KEY)

    try:
        response = await client.chat.completions.create(
            model=GROQ_MODEL,
            messages=[
                {
                    "role": "system",
                    "content": EXTRACTION_PROMPT
                },
                {
                    "role": "user",
                    "content": transcript
                }
            ],
            temperature=0,
            max_completion_tokens=600,
            response_format={"type": "json_object"}
        )

        content = response.choices[0].message.content

        if not content:
            logger.warning("Lead extraction returned empty response")
            return save_customer(phone=phone)

        extracted = json.loads(content)

        allowed_fields = {
            "name",
            "interested_service",
            "requirement",
            "company",
            "email",
            "purpose",
            "platform",
            "languages",
            "contact",
            "timeline",
            "budget"
        }

        lead_data = {}

        for field in allowed_fields:
            value = extracted.get(field)

            if isinstance(value, str):
                value = value.strip()
                if value.lower() in SKIP_VALUES:
                    value = None

            if value is not None and value != "":
                lead_data[field] = value

        saved_customer = save_customer(phone=phone, **lead_data)

        logger.info(
            "Customer lead profile saved | Status: %s | Fields updated: %s",
            saved_customer.get("lead_status") if saved_customer else "unknown",
            sorted(lead_data.keys())
        )

        return saved_customer

    except (json.JSONDecodeError, TypeError):
        logger.exception("Could not parse lead extraction response")
        try:
            return save_customer(phone=phone)
        except Exception:
            logger.exception("Failed to upsert customer record after parse error")
            return None

    except Exception:
        logger.exception("Lead extraction failed")
        try:
            return save_customer(phone=phone)
        except Exception:
            logger.exception("Failed to upsert customer record after extraction error")
            return None

    finally:
        await client.close()
