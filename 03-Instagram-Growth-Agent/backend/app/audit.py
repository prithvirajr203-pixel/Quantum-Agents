from . import supa


async def log(actor: str, action: str, detail: dict | None = None):
    """Audit trail. Never breaks the caller if logging fails."""
    try:
        await supa.insert("audit_log", {"actor": actor or "system", "action": action, "detail": detail or {}})
    except Exception:
        pass