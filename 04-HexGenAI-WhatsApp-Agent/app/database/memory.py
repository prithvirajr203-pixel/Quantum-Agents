
from datetime import datetime, timezone

from app.database.connection import database

customers = database["customers"]
messages = database["messages"]


# Required fields for lead qualification.
REQUIRED_LEAD_FIELDS = [
    "name",
    "phone",
    "interested_service",
    "requirement"
]

# Optional fields explicitly tracked for lead collection.
OPTIONAL_LEAD_FIELDS = [
    "company",
    "email"
]

# Additional legacy fields preserved if supplied.
DETAIL_LEAD_FIELDS = [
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
]


VALID_LEAD_STATUSES = [
    "new",
    "in_progress",
    "qualified",
    "converted",
    "lost"
]


def initialize_memory():
    """Create indexes for customer and conversation lookup."""

    customers.create_index("phone", unique=True)

    messages.create_index(
        [("phone", 1), ("timestamp", -1)]
    )

    print("Customer memory initialized successfully!")


def save_customer(
    phone,
    name=None,
    interested_service=None,
    requirement=None,
    company=None,
    email=None,
    purpose=None,
    platform=None,
    languages=None,
    contact=None,
    timeline=None,
    budget=None
):
    """Create or update a customer and automatically classify the lead."""

    if not phone or not str(phone).strip():
        raise ValueError("Customer phone identifier is required.")

    phone = str(phone).strip()
    now = datetime.now(timezone.utc)

    update = {
        "$set": {
            "phone": phone,
            "updated_at": now
        },
        "$setOnInsert": {
            "created_at": now,
            "lead_status": "new"
        }
    }

    fields = {
        "name": name,
        "interested_service": interested_service,
        "requirement": requirement,
        "company": company,
        "email": email,
        "purpose": purpose,
        "platform": platform,
        "languages": languages,
        "contact": contact,
        "timeline": timeline,
        "budget": budget
    }

    for field, value in fields.items():
        if isinstance(value, str):
            value = value.strip()
        if value is not None and value != "":
            update["$set"][field] = value

    customers.update_one(
        {"phone": phone},
        update,
        upsert=True
    )

    # Determine the automatic lead status.
    customer = get_customer(phone) or {}

    # Never overwrite a manually assigned final status.
    if customer.get("lead_status") in ["converted", "lost"]:
        return customer

    collected = all(
        customer.get(field) not in [None, ""]
        for field in REQUIRED_LEAD_FIELDS
    )

    has_details = any(
        customer.get(field) not in [None, ""]
        for field in DETAIL_LEAD_FIELDS
    )

    if collected:
        status = "qualified"
    elif has_details:
        status = "in_progress"
    else:
        status = "new"

    customers.update_one(
        {"phone": phone},
        {
            "$set": {
                "lead_status": status,
                "updated_at": datetime.now(timezone.utc)
            }
        }
    )

    return get_customer(phone)


def set_lead_status(phone, status):
    """Manually mark a lead as converted or lost."""

    if status not in ["converted", "lost"]:
        raise ValueError(
            "Manual status must be 'converted' or 'lost'."
        )

    result = customers.update_one(
        {"phone": phone},
        {
            "$set": {
                "lead_status": status,
                "updated_at": datetime.now(timezone.utc)
            }
        }
    )

    return result.modified_count > 0 or result.matched_count > 0


def get_lead_status(phone):
    """Retrieve the current status of a customer lead."""

    customer = get_customer(phone)

    if not customer:
        return None

    return customer.get("lead_status", "new")


def get_leads(status=None, limit=100):
    """Retrieve customer leads, optionally filtered by status."""

    query = {}

    if status:
        if status not in VALID_LEAD_STATUSES:
            raise ValueError("Invalid lead status.")

        query["lead_status"] = status

    return list(
        customers.find(
            query,
            {"_id": 0}
        )
        .sort("updated_at", -1)
        .limit(limit)
    )


def save_message(phone, role, content):
    """Save one conversation message."""

    messages.insert_one({
        "phone": phone,
        "role": role,
        "content": content,
        "timestamp": datetime.now(timezone.utc)
    })


def get_history(phone, limit=10):
    """Retrieve recent messages in chronological order."""

    history = list(
        messages.find(
            {"phone": phone},
            {
                "_id": 0,
                "role": 1,
                "content": 1,
                "timestamp": 1
            }
        )
        .sort("timestamp", -1)
        .limit(limit)
    )

    history.reverse()

    return history


def get_customer(phone):
    """Retrieve a customer profile."""

    return customers.find_one(
        {"phone": phone},
        {"_id": 0}
    )
