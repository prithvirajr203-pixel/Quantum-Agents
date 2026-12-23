"""Tiny async PostgREST client (service key stays on the backend)."""
import httpx
from fastapi import HTTPException
from .config import SUPABASE_URL, SUPABASE_SERVICE_KEY

REST = f"{SUPABASE_URL}/rest/v1"
client = httpx.AsyncClient(timeout=30)


def _headers(extra: dict | None = None) -> dict:
    h = {"apikey": SUPABASE_SERVICE_KEY, "Content-Type": "application/json"}
    if SUPABASE_SERVICE_KEY.startswith("eyJ"):  # legacy JWT keys need Authorization too
        h["Authorization"] = f"Bearer {SUPABASE_SERVICE_KEY}"
    if extra:
        h.update(extra)
    return h


def _check(r: httpx.Response):
    if r.status_code >= 400:
        raise HTTPException(502, f"Supabase {r.status_code}: {r.text[:300]}")


async def select(table: str, params: dict | None = None) -> list:
    r = await client.get(f"{REST}/{table}", headers=_headers(), params=params or {})
    _check(r)
    return r.json()


async def insert(table: str, rows, upsert_on: str | None = None, ignore_dupes: bool = False) -> list:
    prefer = "return=representation"
    params = {}
    if upsert_on:
        prefer += ",resolution=ignore-duplicates" if ignore_dupes else ",resolution=merge-duplicates"
        params["on_conflict"] = upsert_on
    r = await client.post(f"{REST}/{table}", headers=_headers({"Prefer": prefer}), params=params, json=rows)
    _check(r)
    return r.json()


async def patch(table: str, params: dict, data: dict) -> list:
    r = await client.patch(f"{REST}/{table}", headers=_headers({"Prefer": "return=representation"}), params=params, json=data)
    _check(r)
    return r.json()


async def count(table: str, params: dict | None = None) -> int:
    p = dict(params or {})
    p["select"] = "id"
    r = await client.get(f"{REST}/{table}", headers=_headers({"Prefer": "count=exact", "Range": "0-0"}), params=p)
    _check(r)
    cr = r.headers.get("content-range", "*/0")
    try:
        return int(cr.split("/")[-1])
    except ValueError:
        return 0
async def delete(table: str, params: dict) -> None:
    if not params:
        raise ValueError("refusing to DELETE without a filter")
    r = await client.delete(f"{REST}/{table}", headers=_headers(), params=params)
    _check(r)