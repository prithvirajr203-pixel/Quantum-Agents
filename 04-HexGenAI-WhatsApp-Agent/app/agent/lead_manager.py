
from app.database.memory import get_customer, REQUIRED_LEAD_FIELDS, OPTIONAL_LEAD_FIELDS


# Required lead information, in collection order.
# `phone` is automatically captured from the WhatsApp sender ID.
LEAD_FIELDS = list(REQUIRED_LEAD_FIELDS)


# Questions asked when a field is missing.
LEAD_QUESTIONS = {
    "name": "May I know your name?",
    "interested_service": "Which HexGenAI service are you interested in?",
    "requirement": "Could you share what you need this solution to do?",
    "company": "Which company are you representing? You can skip this if you prefer.",
    "email": "Would you like to share an email address? This is optional."
}


def get_missing_fields(phone):
    """Return required customer fields that have not yet been collected."""

    customer = get_customer(phone) or {}

    missing = []

    for field in LEAD_FIELDS:
        if field == "phone":
            value = customer.get("phone") or phone
        else:
            value = customer.get(field)

        if value is None or (
            isinstance(value, str) and not value.strip()
        ):
            missing.append(field)

    return missing


def get_next_question(phone):
    """Return the next question based on missing required customer information."""

    missing = get_missing_fields(phone)

    if not missing:
        return {
            "completed": True,
            "field": None,
            "question": "Thank you! We have collected your main project details."
        }

    next_field = missing[0]

    return {
        "completed": False,
        "field": next_field,
        "question": LEAD_QUESTIONS.get(
            next_field,
            f"Could you share your {next_field.replace('_', ' ')}?"
        )
    }


def get_lead_progress(phone):
    """Calculate the customer's required lead information collection progress."""

    missing = get_missing_fields(phone)

    total = len(LEAD_FIELDS)
    collected = total - len(missing)

    return {
        "collected": collected,
        "total": total,
        "missing": missing,
        "percentage": round((collected / total) * 100) if total else 100
    }


def build_lead_context(phone, lead_saved=False, customer=None):
    """Format the live MongoDB lead status for injection into the system prompt."""

    customer = customer if customer is not None else (get_customer(phone) or {})
    missing = []
    for field in LEAD_FIELDS:
        if field == "phone":
            value = customer.get("phone") or phone
        else:
            value = customer.get(field)
        if value is None or (isinstance(value, str) and not value.strip()):
            missing.append(field)

    status = customer.get("lead_status", "new")
    is_qualified = status in ["qualified", "converted"] or (lead_saved and not missing)

    collected_lines = []
    for field in ["name", "phone", "interested_service", "requirement"] + list(OPTIONAL_LEAD_FIELDS):
        value = customer.get(field)
        if field == "phone" and not value:
            value = phone
        if value is not None and str(value).strip():
            collected_lines.append(f"- {field}: {value}")

    if not collected_lines:
        collected_summary = "- phone: " + str(phone)
    else:
        collected_summary = "\n".join(collected_lines)

    missing_summary = ", ".join(missing) if missing else "None"

    lines = [
        f"saved_in_mongodb: {'true' if lead_saved else 'false'}",
        f"whatsapp_phone: {phone} (already captured automatically — NEVER ask for it)",
        f"lead_status: {status}",
        f"collected_fields:\n{collected_summary}",
        f"missing_required_fields: {missing_summary}",
        "optional_fields: company, email (never require these to complete a lead; accept skipping)"
    ]

    if not lead_saved:
        lines.append(
            "action: Lead saving to MongoDB failed or is unavailable. "
            "DO NOT claim the lead or details were saved or submitted."
        )
    elif is_qualified:
        lines.append(
            "action: All required lead fields are collected and saved in MongoDB. "
            "STOP asking lead collection questions. Confirm that their enquiry details "
            "have been saved. Do NOT promise that a team will contact them unless explicitly configured."
        )
    else:
        next_field = missing[0]
        next_q = LEAD_QUESTIONS.get(next_field, "")
        lines.append(
            f"next_missing_required_field: {next_field}"
            + (f" (suggested single question: {next_q})" if next_q else "")
        )
        lines.append(
            "action: Answer the customer's actual question first. "
            "If they asked for a list of services, end by asking which service they want to know more about. "
            "If they are still exploring one service, ask one relevant question about their goal or use case "
            "(do NOT jump straight to asking for their name on every reply). "
            "Once they show intent to proceed or request a demo/quote, ask at most ONE question for the next missing required field. "
            "Do NOT ask for fields already in collected_fields."
        )

    return "\n".join(lines)
