#!/usr/bin/env python3
"""Make 'YGE - Selected Post Growth Run' multi-user.

Before: every Instagram call used ONE fixed n8n credential ("Client Instagram Access Token").
After : the backend sends the *run owner's* token in the webhook body ({run_id, account_id, media_id, access_token})
        and every Instagram node uses that token as ?access_token=...  No Instagram credential is needed in n8n any more.

Usage:
  python patch_growth_multiuser.py "YGE - Selected Post Growth Run.json" growth_multiuser.json
  python patch_growth_multiuser.py growth.json growth_out.json  errors.json errors_out.json   # also hardens the error workflow
"""
import json
import sys

TOKEN_EXPR = "={{ $('Webhook1').first().json.body.access_token }}"
SELECTED_MEDIA_URL = "={{ 'https://graph.instagram.com/v27.0/' + $('Webhook1').first().json.body.media_id }}"
IG_CRED_TYPES = ("httpQueryAuth", "httpHeaderAuth", "httpCustomAuth", "httpBearerAuth")


def patch_growth(wf: dict) -> list[str]:
    log = []
    nodes = {n["name"]: n for n in wf["nodes"]}

    # 1) the hard-coded video id (one specific user's reel) would leak into EVERY other user's analysis
    n = nodes.get("Get Selected Video Details1")
    if n and "18174710398399386" in json.dumps(n["parameters"]):
        n["parameters"]["url"] = SELECTED_MEDIA_URL
        log.append("Get Selected Video Details1: hard-coded media id 18174710398399386 -> the run's own media_id")

    # 2) every Instagram / Facebook Graph node: drop fixed credentials, use the per-run token
    for n in wf["nodes"]:
        p = n["parameters"]
        url = str(p.get("url", ""))
        if "graph.instagram.com" not in url and "graph.facebook.com" not in url:
            continue
        p["authentication"] = "none"
        for k in ("genericAuthType", "nodeCredentialType"):
            p.pop(k, None)
        for t in IG_CRED_TYPES:
            (n.get("credentials") or {}).pop(t, None)
        if not n.get("credentials"):
            n.pop("credentials", None)
        p["sendQuery"] = True
        params = p.setdefault("queryParameters", {}).setdefault("parameters", [])
        params[:] = [q for q in params if q.get("name") != "access_token"]
        params.append({"name": "access_token", "value": TOKEN_EXPR})
        log.append(f"{n['name']}: fixed credential -> per-run access_token")

    # 3) carousel branch detoured through that hard-coded video and threw the slide analysis away.
    #    'Visual Context' + the agent prompts already join ALL items, i.e. they expect the per-slide results.
    conns = wf["connections"]
    src = "Groq Carousel Vision Analysis1"
    if src in conns:
        branch = conns[src]["main"][0]
        if any(t["node"] == "Get Selected Video Details1" for t in branch):
            conns[src]["main"][0] = [{"node": "Visual Context", "type": "main", "index": 0}]
            log.append(f"{src} -> Visual Context (removed the detour through 'Get Selected Video Details1'; those nodes stay unused)")
    return log


def patch_errors(wf: dict) -> list[str]:
    """Never let a token end up in the runs table through an error message."""
    log = []
    for n in wf["nodes"]:
        body = n["parameters"].get("jsonBody", "")
        if "error_message" in body and "access_token" not in body:
            clean = ".replace(/access_token=[^&\\s\"']+/gi, 'access_token=[hidden]').replace(/IG[A-Za-z0-9_-]{30,}/g, '[hidden]')"
            body = body.replace("'n8n execution failed').slice(0, 500)", f"'n8n execution failed'){clean}.slice(0, 500)")
            n["parameters"]["jsonBody"] = body
            log.append(f"{n['name']}: error messages are scrubbed of access tokens")
    return log


def main(argv):
    if len(argv) not in (3, 5):
        sys.exit(__doc__)
    wf = json.load(open(argv[1], encoding="utf-8"))
    for line in patch_growth(wf):
        print(" •", line)
    json.dump(wf, open(argv[2], "w", encoding="utf-8"), indent=2, ensure_ascii=False)
    print("written:", argv[2])
    if len(argv) == 5:
        ew = json.load(open(argv[3], encoding="utf-8"))
        for line in patch_errors(ew):
            print(" •", line)
        json.dump(ew, open(argv[4], "w", encoding="utf-8"), indent=2, ensure_ascii=False)
        print("written:", argv[4])


if __name__ == "__main__":
    main(sys.argv)