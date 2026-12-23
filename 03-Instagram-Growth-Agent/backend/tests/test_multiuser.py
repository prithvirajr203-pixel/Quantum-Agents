"""Multi-user isolation tests. No network: Supabase is an in-memory fake, Instagram + n8n are mocked."""
import asyncio
import datetime as dt
import itertools
import os
import sys
import uuid
from pathlib import Path

from cryptography.fernet import Fernet

os.environ.update({
    "SUPABASE_URL": "http://fake.supabase", "SUPABASE_SERVICE_KEY": "svc", "SUPABASE_ANON_KEY": "anon",
    "ENCRYPTION_KEY": Fernet.generate_key().decode(), "N8N_WEBHOOK_HEADER_NAME": "X-N8N", "N8N_WEBHOOK_HEADER_VALUE": "secret",
    "SIGNUP_INVITE_CODE": "letmein",
})
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

import pytest
from fastapi import Header
from fastapi.testclient import TestClient

from app import runs, accounts, auth, crypto, instagram as ig, main, supa, sync  # noqa: E402

TOKEN_A, TOKEN_B, TOKEN_C = ("IGAA" + c * 60 for c in "ABC")
ACC_A, ACC_B, ACC_C = "1111111111", "2222222222", "3333333333"
TOKENS = {TOKEN_A: (ACC_A, "alice_ig"), TOKEN_B: (ACC_B, "bob_ig"), TOKEN_C: (ACC_C, "carol_ig")}
USERS = {"ua": {"id": "00000000-0000-0000-0000-00000000000a", "email": "a@x.com"},
         "ub": {"id": "00000000-0000-0000-0000-00000000000b", "email": "b@x.com"}}


# ---------------- in-memory PostgREST ----------------
class FakeDB:
    def __init__(self):
        self.t: dict[str, list[dict]] = {}
        self.seq = itertools.count(1)

    def _match(self, row, params):
        for k, v in params.items():
            if k in ("select", "order", "limit", "on_conflict"):
                continue
            op, _, val = v.partition(".")
            cell = row.get(k)
            if op == "eq" and str(cell).lower() != val.lower():
                return False
            if op == "in" and str(cell) not in val.strip("()").split(","):
                return False
            if op == "gt" and not (cell is not None and str(cell) > val):
                return False
            if op == "lt" and not (cell is not None and str(cell) < val):
                return False
        return True

    async def select(self, table, params=None):
        p = params or {}
        rows = [dict(r) for r in self.t.get(table, []) if self._match(r, p)]
        if "order" in p:
            col, _, d = p["order"].partition(".")
            rows.sort(key=lambda r: str(r.get(col)), reverse=(d == "desc"))
        return rows[: int(p.get("limit", 1000))]

    async def insert(self, table, rows, upsert_on=None, ignore_dupes=False):
        rows = rows if isinstance(rows, list) else [rows]
        out = []
        for r in rows:
            r = dict(r)
            if upsert_on:
                keys = upsert_on.split(",")
                hit = next((x for x in self.t.get(table, []) if all(x.get(k) == r.get(k) for k in keys)), None)
                if hit:
                    if not ignore_dupes:
                        hit.update(r)
                    out.append(dict(hit))
                    continue
            r.setdefault("id", str(uuid.uuid4()) if table in ("growth_runs", "instagram_connections") else next(self.seq))
            r.setdefault("created_at", dt.datetime.now(dt.timezone.utc).isoformat())   # real table: default now()
            self.t.setdefault(table, []).append(r)
            out.append(dict(r))
        return out

    async def patch(self, table, params, data):
        hits = [r for r in self.t.get(table, []) if self._match(r, params)]
        for r in hits:
            r.update(data)
        return [dict(r) for r in hits]

    async def count(self, table, params=None):
        return len(await self.select(table, params))

    async def delete(self, table, params):
        self.t[table] = [r for r in self.t.get(table, []) if not self._match(r, params)]


@pytest.fixture()
def env(monkeypatch):
    db = FakeDB()
    for fn in ("select", "insert", "patch", "count", "delete"):
        monkeypatch.setattr(supa, fn, getattr(db, fn))
    accounts._cache.clear()

    async def fake_user(x_test_user: str = Header(...)):
        return USERS[x_test_user]

    main.app.dependency_overrides[auth.current_user] = fake_user

    async def fake_get(path, token, params=None, client=None, versioned=True):
        if token not in TOKENS:
            raise ig.IGError("Invalid OAuth access token", code=190, status=400)
        acc, name = TOKENS[token]
        if path == "me":
            if "user_id" in (params or {}).get("fields", ""):
                return {"id": acc, "user_id": "9" + acc}
            return {"id": acc, "username": name, "followers_count": 120, "follows_count": 10, "media_count": 2,
                    "biography": "bio " + name, "profile_picture_url": "http://p"}
        if path == f"{acc}/media":
            return {"data": [{"id": acc + "01", "media_type": "IMAGE", "caption": "c1", "like_count": 5, "comments_count": 1, "permalink": "p", "timestamp": "2026-12-01T00:00:00+0000", "media_url": "u"},
                             {"id": acc + "02", "media_type": "VIDEO", "caption": "c2", "like_count": 7, "comments_count": 0, "permalink": "p", "timestamp": "2026-12-02T00:00:00+0000", "media_url": "u"}]}
        if path.endswith("/insights"):
            return {"data": [{"name": "shares", "values": [{"value": 2}]}, {"name": "saved", "values": [{"value": 3}]}, {"name": "views", "values": [{"value": 100}]}]}
        if path.endswith("/comments"):
            return {"data": [{"id": path.split("/")[0] + "c1", "text": "nice", "username": "fan", "timestamp": "2026-12-03T00:00:00+0000", "like_count": 0}]}
        raise ig.IGError(f"unexpected path {path}")

    monkeypatch.setattr(ig, "get", fake_get)
    spawned = []
    monkeypatch.setattr(main, "_spawn", lambda coro: (spawned.append(coro), coro.close()))

    n8n_calls = []

    class FakeHTTP:
        def __init__(self, *a, **k): ...
        async def __aenter__(self): return self
        async def __aexit__(self, *a): ...
        async def aclose(self): ...
        async def post(self, url, headers=None, json=None):
            n8n_calls.append({"url": url, "headers": headers, "json": json})
            return type("R", (), {"status_code": 200, "text": "ok"})()

    monkeypatch.setattr(main.httpx, "AsyncClient", FakeHTTP)
    client = TestClient(main.app)
    yield type("Env", (), {"db": db, "c": client, "spawned": spawned, "n8n": n8n_calls})
    main.app.dependency_overrides.clear()


def H(u): return {"X-Test-User": u}
def connect(env, u, acc, tok): return env.c.post("/api/connection", headers=H(u), json={"account_id": acc, "access_token": tok})


# ---------------- connect flow ----------------
def test_data_endpoints_need_a_connection_first(env):
    r = env.c.get("/api/overview", headers=H("ua"))
    assert r.status_code == 409 and "Connect" in r.json()["detail"]
    assert env.c.get("/api/me", headers=H("ua")).json()["connection"] is None


def test_connect_encrypts_token_and_never_returns_it(env):
    r = connect(env, "ua", ACC_A, TOKEN_A)
    assert r.status_code == 200, r.text
    assert "token" not in " ".join(r.json().keys()).replace("token_last4", "").replace("token_refreshed_at", "")
    assert TOKEN_A not in r.text
    row = env.db.t["instagram_connections"][0]
    assert row["token_encrypted"] != TOKEN_A and TOKEN_A not in str(row)
    assert crypto.decrypt(row["token_encrypted"]) == TOKEN_A
    assert env.db.t["instagram_profile"][0]["username"] == "alice_ig"      # profile visible instantly
    assert len(env.spawned) == 1                                            # full sync queued
    me = env.c.get("/api/me", headers=H("ua")).json()
    assert me["connection"]["username"] == "alice_ig" and TOKEN_A not in str(me)


def test_wrong_id_for_token_is_rejected(env):
    r = connect(env, "ua", ACC_B, TOKEN_A)
    assert r.status_code == 400 and "alice_ig" in r.json()["detail"]
    assert not env.db.t.get("instagram_connections")


def test_user_id_variant_is_accepted(env):
    assert connect(env, "ua", "9" + ACC_A, TOKEN_A).status_code == 200


def test_invalid_token_gives_friendly_error(env):
    r = connect(env, "ua", ACC_A, "IGAA" + "Z" * 60)
    assert r.status_code == 400 and "invalid or has expired" in r.json()["detail"]


def test_same_instagram_account_cannot_be_claimed_by_two_users(env):
    assert connect(env, "ua", ACC_A, TOKEN_A).status_code == 200
    r = connect(env, "ub", ACC_A, TOKEN_A)
    assert r.status_code == 409 and "already connected" in r.json()["detail"]


def test_reconnect_replaces_token_without_duplicating_row(env):
    connect(env, "ua", ACC_A, TOKEN_A)
    assert connect(env, "ua", ACC_A, TOKEN_A).status_code == 200
    assert len(env.db.t["instagram_connections"]) == 1


# ---------------- isolation ----------------
def seed_two_users(env):
    connect(env, "ua", ACC_A, TOKEN_A)
    connect(env, "ub", ACC_B, TOKEN_B)
    for acc in (ACC_A, ACC_B):
        asyncio.run(sync.sync_account(next(c for c in env.db.t["instagram_connections"] if c["account_id"] == acc)))
    accounts._cache.clear()


def test_each_user_sees_only_their_own_data(env):
    seed_two_users(env)
    pa = env.c.get("/api/posts", headers=H("ua")).json()
    pb = env.c.get("/api/posts", headers=H("ub")).json()
    assert {p["account_id"] for p in pa} == {ACC_A} and {p["account_id"] for p in pb} == {ACC_B}
    assert env.c.get("/api/overview", headers=H("ua")).json()["profile"]["username"] == "alice_ig"
    assert env.c.get("/api/overview", headers=H("ub")).json()["profile"]["username"] == "bob_ig"
    assert env.c.get(f"/api/posts/{ACC_B}01", headers=H("ua")).status_code == 404
    assert env.c.get(f"/api/posts/{ACC_A}01", headers=H("ua")).status_code == 200
    g = env.c.get("/api/growth?period=daily", headers=H("ua")).json()
    assert g["has_data"] and g["series"][-1]["followers_count"] == 120


def test_cannot_read_or_decide_another_users_run(env):
    seed_two_users(env)
    run = asyncio.run(supa.insert("growth_runs", {"account_id": ACC_B, "media_id": ACC_B + "01", "status": "PENDING_HUMAN_APPROVAL"}))[0]
    assert env.c.get(f"/api/runs/{run['id']}", headers=H("ua")).status_code == 404
    assert env.c.post(f"/api/runs/{run['id']}/decision", headers=H("ua"), json={"decision": "approved"}).status_code == 409
    assert env.db.t["growth_runs"][0]["status"] == "PENDING_HUMAN_APPROVAL"
    assert env.c.get("/api/runs", headers=H("ua")).json() == []
    assert env.c.post(f"/api/runs/{run['id']}/decision", headers=H("ub"), json={"decision": "approved"}).status_code == 200


def test_cannot_edit_another_users_engagement_record(env):
    seed_two_users(env)
    rec = asyncio.run(supa.insert("engagement_records", {"account_id": ACC_B, "post_id": ACC_B + "01", "approval_status": "pending"}))[0]
    assert env.c.patch(f"/api/engagement/{rec['id']}", headers=H("ua"), json={"approval_status": "approved"}).status_code == 404
    assert env.db.t["engagement_records"][0]["approval_status"] == "pending"
    assert env.c.patch(f"/api/engagement/{rec['id']}", headers=H("ub"), json={"approval_status": "approved"}).status_code == 200


# ---------------- runs -> n8n ----------------
def test_run_sends_that_users_token_and_account_to_n8n(env):
    seed_two_users(env)
    r = env.c.post("/api/runs", headers=H("ub"), json={"media_id": ACC_B + "01"})
    assert r.status_code == 200, r.text
    call = env.n8n[-1]
    assert call["json"]["access_token"] == TOKEN_B and call["json"]["account_id"] == ACC_B
    assert call["headers"] == {"X-N8N": "secret"}
    assert env.db.t["growth_runs"][0]["account_id"] == ACC_B
    assert "access_token" not in str(env.db.t["growth_runs"])            # token never stored in runs


def test_cannot_run_analysis_on_someone_elses_post(env):
    seed_two_users(env)
    r = env.c.post("/api/runs", headers=H("ua"), json={"media_id": ACC_B + "01"})
    assert r.status_code == 404 and not env.n8n


def test_one_active_run_per_user_and_server_cap(env, monkeypatch):
    seed_two_users(env)
    assert env.c.post("/api/runs", headers=H("ua"), json={"media_id": ACC_A + "01"}).status_code == 200
    assert env.c.post("/api/runs", headers=H("ua"), json={"media_id": ACC_A + "02"}).status_code == 409   # own limit
    assert env.c.post("/api/runs", headers=H("ub"), json={"media_id": ACC_B + "01"}).status_code == 200   # other user unaffected
    monkeypatch.setattr(runs, "MAX_CONCURRENT_RUNS", 2)
    connect(env, "ua", ACC_A, TOKEN_A)
    # a third user would be refused by the server-wide cap
    USERS["uc"] = {"id": "00000000-0000-0000-0000-00000000000c", "email": "c@x.com"}
    connect(env, "uc", ACC_C, TOKEN_C)
    asyncio.run(sync.sync_account(next(c for c in env.db.t["instagram_connections"] if c["account_id"] == ACC_C)))
    assert env.c.post("/api/runs", headers=H("uc"), json={"media_id": ACC_C + "01"}).status_code == 429


def test_run_refused_when_connection_needs_reconnect(env):
    seed_two_users(env)
    env.db.t["instagram_connections"][0]["status"] = "error"
    accounts._cache.clear()
    assert env.c.post("/api/runs", headers=H("ua"), json={"media_id": ACC_A + "01"}).status_code == 409


# ---------------- sync ----------------
def test_sync_writes_everything_for_the_right_account(env):
    connect(env, "ua", ACC_A, TOKEN_A)
    res = asyncio.run(sync.sync_account(env.db.t["instagram_connections"][0]))
    assert res == {"ok": True, "posts": 2, "comments": 1, "new_posts": 0}
    assert {m["account_id"] for m in env.db.t["instagram_media"]} == {ACC_A}
    snap = env.db.t["account_daily_snapshots"][0]
    assert snap["total_views"] == 200 and snap["total_shares"] == 4 and snap["total_likes"] == 12
    assert env.db.t["instagram_comments"][0]["account_id"] == ACC_A
    assert env.db.t["instagram_connections"][0]["last_synced_at"]


def test_comment_resync_does_not_reset_analyzed_flag(env):
    connect(env, "ua", ACC_A, TOKEN_A)
    conn = env.db.t["instagram_connections"][0]
    asyncio.run(sync.sync_account(conn))
    env.db.t["instagram_comments"][0]["analyzed"] = True
    asyncio.run(sync.sync_account(conn))
    assert len(env.db.t["instagram_comments"]) == 1 and env.db.t["instagram_comments"][0]["analyzed"] is True


def test_expired_token_marks_only_that_user_as_error(env, monkeypatch):
    seed_two_users(env)
    monkeypatch.setitem(TOKENS, TOKEN_A, ("revoked", "x"))   # A's token stops working
    conns = env.db.t["instagram_connections"]
    ra = asyncio.run(sync.sync_account(conns[0]))
    rb = asyncio.run(sync.sync_account(conns[1]))
    assert ra["ok"] is False and ra["needs_reconnect"] is True and rb["ok"] is True
    assert conns[0]["status"] == "error" and "expired" in conns[0]["last_error"]
    assert conns[1]["status"] == "active"


def test_sync_all_skips_broken_connections_and_survives_one_failure(env):
    seed_two_users(env)
    env.db.t["instagram_connections"][0]["status"] = "error"
    assert asyncio.run(sync.sync_all()) == 1


def test_token_refresh_replaces_encrypted_token(env, monkeypatch):
    connect(env, "ua", ACC_A, TOKEN_A)
    env.db.t["instagram_connections"][0]["token_refreshed_at"] = "2020-01-01T00:00:00+00:00"

    async def fake_refresh(token, client=None):
        return {"access_token": "IGAA" + "N" * 60, "expires_in": 5184000}
    monkeypatch.setattr(ig, "refresh_token", fake_refresh)
    asyncio.run(sync.refresh_tokens())
    row = env.db.t["instagram_connections"][0]
    assert crypto.decrypt(row["token_encrypted"]) == "IGAA" + "N" * 60 and row["token_last4"] == "NNNN"


# ---------------- disconnect ----------------
def test_disconnect_and_delete_data_only_touches_own_rows(env):
    seed_two_users(env)
    r = env.c.delete("/api/connection?delete_data=true", headers=H("ua"))
    assert r.status_code == 200
    assert all(m["account_id"] == ACC_B for m in env.db.t["instagram_media"])
    assert [c["account_id"] for c in env.db.t["instagram_connections"]] == [ACC_B]
    assert env.c.get("/api/overview", headers=H("ua")).status_code == 409
    assert env.c.get("/api/overview", headers=H("ub")).status_code == 200


def test_disconnect_without_delete_keeps_data_so_reconnect_restores_it(env):
    seed_two_users(env)
    env.c.delete("/api/connection", headers=H("ua"))
    assert any(m["account_id"] == ACC_A for m in env.db.t["instagram_media"])
    assert connect(env, "ua", ACC_A, TOKEN_A).status_code == 200
    assert env.c.get("/api/posts", headers=H("ua")).json()


# ---------------- sign-up gate ----------------
def test_signup_needs_invite_code():
    with pytest.raises(Exception) as e:
        asyncio.run(auth.signup("n@x.com", "password123", "wrong"))
    assert "invite" in str(e.value.detail).lower()

def test_post_follow_conversion():
    from app import insights
    assert insights.follow_conversion({"follow_count": 3, "profile_visit_count": 12}) == 25.0
    assert insights.follow_conversion({"follow_count": 0, "profile_visit_count": 0}) is None
    assert insights.follow_conversion({}) is None


def test_comment_reply_is_sent_once_and_only_by_owner(env, monkeypatch):
    seed_two_users(env)
    sent = []

    async def fake_reply(token, comment_id, message, client=None):
        sent.append((token, comment_id, message))
        return "r1"

    monkeypatch.setattr(ig, "reply_to_comment", fake_reply)
    env.db.t["engagement_records"] = [{"id": 1, "account_id": ACC_A, "comment_id": "c9", "approval_status": "pending"}]
    url = "/api/engagement/1/send"
    assert env.c.post(url, headers=H("ub"), json={"reply": "hi"}).status_code == 404 and not sent
    assert env.c.post(url, headers=H("ua"), json={"reply": "  "}).status_code == 400 and not sent
    assert env.c.post(url, headers=H("ua"), json={"reply": "Thanks!"}).status_code == 200
    assert env.c.post(url, headers=H("ua"), json={"reply": "Thanks!"}).status_code == 409
    assert sent == [(TOKEN_A, "c9", "Thanks!")]
    assert env.db.t["engagement_records"][0]["approval_status"] == "sent"