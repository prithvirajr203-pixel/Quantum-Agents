"""
Safely patches YOUR existing n8n workflow (carousel nodes are NOT touched).

Usage:
    python patch_workflow.py original_workflow.json  YGE_Growth_Engine_patched.json

What it changes
  1. Webhook -> NEW "Mark Run Running" node (growth_runs.status = running, stores n8n execution id)
  2. Every "Create a row*" Supabase node now also saves run_id + account_id (master report also saves status)
  3. 4 HTTP nodes with hard-coded Supabase secret key -> use n8n credential "Supabase Service Key"
  4. "Fetch Instagram Profile Data": hard-coded account_id -> dynamic
  5. Placeholder "HTTP Request" (127.0.0.1:8001 ... YOUR_PUBLISHED_POST_ID) -> "Mark Run Pending Approval"
  6. All Gemini chat nodes use the same model (edit GEMINI_MODEL below)
"""
import json
import sys

SUPABASE_URL = "https://wngjpotvvvqcohdokmzf.supabase.co"
GEMINI_MODEL = "models/gemini-3.1-flash-lite"
BACKEND_URL = "http://localhost:8001"   # n8n in Docker? use http://host.docker.internal:8001
INTERNAL_CRED = "YGE Internal Key"
CRED_NAME = "Supabase Service Key"

src = sys.argv[1] if len(sys.argv) > 1 else "original_workflow.json"
dst = sys.argv[2] if len(sys.argv) > 2 else "YGE_Growth_Engine_patched.json"

wf = json.load(open(src, encoding="utf-8"))
nodes = {n["name"]: n for n in wf["nodes"]}
conns = wf["connections"]
log = []

RUN = "={{ $('Webhook').first().json.body.run_id }}"
ACC = "={{ $('Webhook').first().json.body.account_id }}"
cred = {"httpHeaderAuth": {"id": "", "name": CRED_NAME}}

# 2) Supabase "Create a row" nodes
for name, n in nodes.items():
    if n["type"] == "n8n-nodes-base.supabase" and name.startswith("Create a row"):
        vals = n["parameters"]["fieldsUi"]["fieldValues"]
        have = {v["fieldId"] for v in vals}
        for fid, val in (("run_id", RUN), ("account_id", ACC)):
            if fid not in have:
                vals.append({"fieldId": fid, "fieldValue": val})
        if name == "Create a row10" and "status" not in have:
            vals.append({"fieldId": "status", "fieldValue": "PENDING HUMAN APPROVAL"})
        log.append(f"run_id/account_id added -> {name}")

# 3) hard-coded Supabase key -> credential
for name in ("Upsert Instagram Media", "Upsert Instagram Profile", "Upsert Instagram Account Insights", "Fetch Instagram Profile Data"):
    n = nodes.get(name)
    if not n:
        log.append(f"!! node not found: {name}")
        continue
    p = n["parameters"]
    p["authentication"] = "genericCredentialType"
    p["genericAuthType"] = "httpHeaderAuth"
    params = [h for h in p.get("headerParameters", {}).get("parameters", []) if h.get("name") and h["name"].lower() != "apikey"]
    if params:
        p["sendHeaders"] = True
        p["headerParameters"] = {"parameters": params}
    else:
        p["sendHeaders"] = False
        p.pop("headerParameters", None)
    n["credentials"] = cred
    log.append(f"secret key removed -> {name}")

# 4) dynamic account id
f = nodes.get("Fetch Instagram Profile Data")
if f:
    for q in f["parameters"]["queryParameters"]["parameters"]:
        if q.get("name") == "account_id":
            q["value"] = "=eq.{{ $('Instagram Account Verification').first().json.id }}"
    log.append("Fetch Instagram Profile Data: account_id dynamic")

# 1) Mark Run Running
mark = {
    "parameters": {
        "method": "PATCH",
        "url": f"=={SUPABASE_URL}/rest/v1/growth_runs?id=eq.{{{{ $('Webhook').first().json.body.run_id }}}}".replace("==", "=", 1),
        "authentication": "genericCredentialType", "genericAuthType": "httpHeaderAuth",
        "sendHeaders": True,
        "headerParameters": {"parameters": [{"name": "Prefer", "value": "return=minimal"}, {"name": "Content-Type", "value": "application/json"}]},
        "sendBody": True, "specifyBody": "json",
        "jsonBody": "={{ JSON.stringify({ status: 'running', started_at: new Date().toISOString(), n8n_execution_id: String($execution.id) }) }}",
        "options": {},
    },
    "type": "n8n-nodes-base.httpRequest", "typeVersion": 4.4, "position": [-168, 560],
    "id": "a1f0c9d2-0000-4aaa-9b00-000000000001", "name": "Mark Run Running",
    "onError": "continueRegularOutput", "credentials": cred,
}
wf["nodes"].append(mark)
conns["Webhook"] = {"main": [[{"node": "Mark Run Running", "type": "main", "index": 0}]]}
conns["Mark Run Running"] = {"main": [[{"node": "Instagram Account Verification", "type": "main", "index": 0}]]}
log.append("added node: Mark Run Running")

# 5) replace placeholder HTTP Request
old = nodes.get("HTTP Request")
if old:
    old["name"] = "Mark Run Pending Approval"
    old["parameters"] = {
        "method": "PATCH",
        "url": f"={SUPABASE_URL}/rest/v1/growth_runs?id=eq.{{{{ $('Webhook').first().json.body.run_id }}}}",
        "authentication": "genericCredentialType", "genericAuthType": "httpHeaderAuth",
        "sendHeaders": True,
        "headerParameters": {"parameters": [{"name": "Prefer", "value": "return=minimal"}, {"name": "Content-Type", "value": "application/json"}]},
        "sendBody": True, "specifyBody": "json",
        "jsonBody": "={{ JSON.stringify({ status: 'PENDING_HUMAN_APPROVAL', completed_at: new Date().toISOString() }) }}",
        "options": {},
    }
    old["credentials"] = cred
    for src_name, c in conns.items():
        for branch in c.get("main", []):
            for t in branch:
                if t["node"] == "HTTP Request":
                    t["node"] = "Mark Run Pending Approval"
    if "HTTP Request" in conns:
        conns["Mark Run Pending Approval"] = conns.pop("HTTP Request")
    log.append("placeholder HTTP Request -> Mark Run Pending Approval")

# 6) one Gemini model everywhere
for name, n in nodes.items():
    if n["type"] == "@n8n/n8n-nodes-langchain.lmChatGoogleGemini":
        n["parameters"]["modelName"] = GEMINI_MODEL
log.append(f"all Gemini nodes -> {GEMINI_MODEL}")


# 7) REAL metrics for the Analytics agent + HISTORICAL data for the Growth Optimization agent
def sb_get(name, pos, path, nid):
    return {"parameters": {"url": f"={SUPABASE_URL}/rest/v1/{path}",
            "authentication": "genericCredentialType", "genericAuthType": "httpHeaderAuth", "options": {}},
            "type": "n8n-nodes-base.httpRequest", "typeVersion": 4.4, "position": pos, "id": nid, "name": name,
            "credentials": cred, "alwaysOutputData": True}

def aggregate(name, pos, nid):
    return {"parameters": {"aggregate": "aggregateAllItemData", "destinationFieldName": "data", "options": {}},
            "type": "n8n-nodes-base.aggregate", "typeVersion": 1, "position": pos, "id": nid, "name": name, "alwaysOutputData": True}

MEDIA_ID = "{{ $('Webhook').first().json.body.media_id }}"
ACC_ID = "{{ $('Webhook').first().json.body.account_id }}"
FIELDS = "media_id,media_type,caption,media_timestamp,like_count,comments_count,share_count,save_count,views_count,reach_count"
digest_js = r"""
const media = ($('Aggregate Media').first().json.data || []).filter(m => m && m.media_id);
const snaps = ($('Aggregate Snapshots').first().json.data || []).filter(s => s && s.snapshot_date);
const inter = m => (m.like_count || 0) + (m.comments_count || 0) + (m.share_count || 0) + (m.save_count || 0);
const er = m => m.reach_count ? (inter(m) / m.reach_count * 100).toFixed(2) + '%' : 'n/a (reach missing)';
const postLines = media.map(m => `- ${m.media_id} | ${m.media_type} | ${(m.media_timestamp || '').slice(0, 10)} | likes ${m.like_count}, comments ${m.comments_count}, shares ${m.share_count}, saves ${m.save_count}, views ${m.views_count}, reach ${m.reach_count ?? 'n/a'}, ER by reach ${er(m)} | ${(m.caption || '').replace(/\s+/g, ' ').slice(0, 80)}`);
const byType = {};
media.forEach(m => { (byType[m.media_type] = byType[m.media_type] || []).push(inter(m)); });
const typeLines = Object.entries(byType).map(([t, a]) => `- ${t}: ${a.length} posts, average interactions per post ${(a.reduce((x, y) => x + y, 0) / a.length).toFixed(1)}`);
const snapLines = snaps.slice().reverse().map(s => `- ${s.snapshot_date}: followers ${s.followers_count}, views ${s.total_views}, likes ${s.total_likes}, shares ${s.total_shares}, reach(day) ${s.reach_day ?? 'n/a'}, profile views(day) ${s.profile_views_day ?? 'n/a'}`);
const digest = [
  `Posts available: ${media.length}. Daily snapshots available: ${snaps.length}.`,
  '', 'LATEST POSTS (real values):', postLines.join('\n') || '- none',
  '', 'AVERAGE INTERACTIONS BY FORMAT:', typeLines.join('\n') || '- none',
  '', 'ACCOUNT DAILY SNAPSHOTS (oldest to newest):', snapLines.join('\n') || '- none'
].join('\n');
return [{ json: { digest, posts_count: media.length, snapshots_count: snaps.length } }];
"""
extra = [
    sb_get("Fetch Post Metrics", [7120, 1100], f"instagram_media?media_id=eq.{MEDIA_ID}&select={FIELDS}&limit=1", "a1f0c9d2-0000-4aaa-9b00-000000000010"),
    sb_get("Fetch Media History", [7920, 1100], f"instagram_media?account_id=eq.{ACC_ID}&order=media_timestamp.desc&limit=25&select={FIELDS}", "a1f0c9d2-0000-4aaa-9b00-000000000011"),
    aggregate("Aggregate Media", [8100, 1100], "a1f0c9d2-0000-4aaa-9b00-000000000012"),
    sb_get("Fetch Snapshot History", [8280, 1100], f"account_daily_snapshots?account_id=eq.{ACC_ID}&order=snapshot_date.desc&limit=30&select=snapshot_date,followers_count,total_views,total_likes,total_shares,reach_day,profile_views_day", "a1f0c9d2-0000-4aaa-9b00-000000000013"),
    aggregate("Aggregate Snapshots", [8460, 1100], "a1f0c9d2-0000-4aaa-9b00-000000000014"),
    {"parameters": {"jsCode": digest_js}, "type": "n8n-nodes-base.code", "typeVersion": 2, "position": [8640, 1100],
     "id": "a1f0c9d2-0000-4aaa-9b00-000000000015", "name": "Build History Digest"},
]
wf["nodes"].extend(extra)
conns["Create a row7"] = {"main": [[{"node": "Fetch Post Metrics", "type": "main", "index": 0}]]}
conns["Fetch Post Metrics"] = {"main": [[{"node": "Analytics Agent", "type": "main", "index": 0}]]}
conns["Create a row8"] = {"main": [[{"node": "Fetch Media History", "type": "main", "index": 0}]]}
for a, b in (("Fetch Media History", "Aggregate Media"), ("Aggregate Media", "Fetch Snapshot History"),
             ("Fetch Snapshot History", "Aggregate Snapshots"), ("Aggregate Snapshots", "Build History Digest"),
             ("Build History Digest", "Growth Optimization Agent")):
    conns[a] = {"main": [[{"node": b, "type": "main", "index": 0}]]}

metrics_block = """## REAL INSTAGRAM METRICS FOR THIS POST (synced from the Instagram API into Supabase)

Likes: {{ $('Fetch Post Metrics').first().json.like_count ?? 'Not provided' }}
Comments: {{ $('Fetch Post Metrics').first().json.comments_count ?? 'Not provided' }}
Shares: {{ $('Fetch Post Metrics').first().json.share_count ?? 'Not provided' }}
Saves: {{ $('Fetch Post Metrics').first().json.save_count ?? 'Not provided' }}
Views: {{ $('Fetch Post Metrics').first().json.views_count ?? 'Not provided' }}
Reach: {{ $('Fetch Post Metrics').first().json.reach_count ?? 'Not provided' }}
Engagement rate by reach: {{ (() => { const m = $('Fetch Post Metrics').first().json; return m.reach_count ? (((m.like_count || 0) + (m.comments_count || 0) + (m.share_count || 0) + (m.save_count || 0)) / m.reach_count * 100).toFixed(2) + '%' : 'Not calculable (reach not provided)'; })() }}

These are measured values: use them in the report. Metrics not listed here (profile visits, follows from this post, impressions, discovery sources) remain "Not provided". Never invent them.

"""
history_block = """## HISTORICAL PERFORMANCE DATA (REAL, FROM SUPABASE)

{{ $('Build History Digest').first().json.digest }}

HISTORY RULES:
- Learn from this data: compare formats, identify which posts earned the most interactions and what they have in common, and use the daily snapshots to describe follower/view trends.
- With fewer than 5 posts or fewer than 7 daily snapshots, state that the sample is too small for firm conclusions and label every pattern as a hypothesis.
- Correlation is not causation. Never claim a format or hashtag caused growth.
- Do not invent numbers that are not in the data above.

"""
def inject(node_name, before, block):
    t = nodes[node_name]["parameters"]["text"]
    if before in t and block.split("\\n")[0] not in t:
        nodes[node_name]["parameters"]["text"] = t.replace(before, block + before, 1)
        log.append(f"prompt extended -> {node_name}")
    else:
        log.append(f"!! could not extend prompt: {node_name}")
inject("Analytics Agent", "## ANALYTICS TASKS", metrics_block)
inject("Growth Optimization Agent", "## YOUR TASK: UNIFIED GROWTH OPTIMIZATION", history_block)
nodes["Fetch Post Metrics"] = extra[0]; nodes["Build History Digest"] = extra[-1]
log.append("added: Fetch Post Metrics, history digest nodes (5)")


# 8) REELS: real video understanding (Gemini via the backend) feeds every agent
import copy
if "If" in nodes and "Download Selected Image" in nodes and "Groq Vision Analysis" in nodes:
    is_reel_params = copy.deepcopy(nodes["If"]["parameters"])
    is_reel_params["conditions"]["conditions"][0]["rightValue"] = "VIDEO"
    is_reel_params["conditions"]["conditions"][0]["id"] = "9b1d0f7e-0000-4aaa-9b00-000000000021"
    icred = {"httpHeaderAuth": {"id": "", "name": INTERNAL_CRED}}
    reel_nodes = [
        {"parameters": is_reel_params, "type": "n8n-nodes-base.if", "typeVersion": nodes["If"].get("typeVersion", 2.3),
         "position": [1900, 1100], "id": "9b1d0f7e-0000-4aaa-9b00-000000000020", "name": "Is Reel?"},
        {"parameters": {"method": "POST", "url": f"{BACKEND_URL}/api/internal/reel-analysis",
                        "authentication": "genericCredentialType", "genericAuthType": "httpHeaderAuth",
                        "sendBody": True, "specifyBody": "json",
                        "jsonBody": "={{ JSON.stringify({ run_id: $('Webhook').first().json.body.run_id, media_id: $('Get Selected Post Details').first().json.id, media_url: $('Get Selected Post Details').first().json.media_url, caption: $('Get Selected Post Details').first().json.caption || '' }) }}",
                        "options": {"timeout": 480000}},
         "type": "n8n-nodes-base.httpRequest", "typeVersion": 4.4, "position": [2150, 1100],
         "id": "9b1d0f7e-0000-4aaa-9b00-000000000022", "name": "Analyze Reel", "credentials": icred, "onError": "continueRegularOutput"},
        {"parameters": {"jsCode": "const r = $input.first().json || {};\nconst why = r.note || (r.error && (r.error.message || r.error)) || 'the backend could not analyse the video';\nconst text = (r.ok && r.text) ? r.text : 'REEL VIDEO ANALYSIS UNAVAILABLE: ' + why + '. Only the caption and Instagram metadata are available for this Reel. Do not invent visual or audio details.';\nreturn [{ json: { choices: [{ message: { content: text } }] } }];"},
         "type": "n8n-nodes-base.code", "typeVersion": 2, "position": [2400, 1100],
         "id": "9b1d0f7e-0000-4aaa-9b00-000000000023", "name": "Reel Visual Context"},
        {"parameters": {"jsCode": "return $input.all();"},
         "type": "n8n-nodes-base.code", "typeVersion": 2, "position": [2880, 848],
         "id": "9b1d0f7e-0000-4aaa-9b00-000000000024", "name": "Visual Context"},
    ]
    wf["nodes"].extend(reel_nodes)
    nodes.update({n["name"]: n for n in reel_nodes})
    link = lambda a, b: {"main": [[{"node": b, "type": "main", "index": 0}]]}
    conns["If"]["main"][1] = [{"node": "Is Reel?", "type": "main", "index": 0}]
    conns["Is Reel?"] = {"main": [[{"node": "Analyze Reel", "type": "main", "index": 0}], [{"node": "Download Selected Image", "type": "main", "index": 0}]]}
    conns["Analyze Reel"] = link("Analyze Reel", "Reel Visual Context")
    conns["Reel Visual Context"] = link("Reel Visual Context", "Visual Context")
    conns["Groq Vision Analysis"] = link("Groq Vision Analysis", "Visual Context")
    conns["Visual Context"] = link("Visual Context", "Create a row")
    swapped = 0
    for n in wf["nodes"]:
        t = n["parameters"].get("text")
        if isinstance(t, str) and "$('Groq Vision Analysis')" in t:
            n["parameters"]["text"] = t.replace("$('Groq Vision Analysis')", "$('Visual Context')"); swapped += 1
    log.append(f"Reels: Is Reel? + Analyze Reel + Visual Context added, {swapped} agent prompts now read $('Visual Context')")
else:
    log.append("!! Reels step skipped: node 'If' / 'Download Selected Image' / 'Groq Vision Analysis' not found")

wf["name"] = "YGE - Selected Post Growth Run"
# sanity: every connection target exists
names = {n["name"] for n in wf["nodes"]}
bad = [(s, t["node"]) for s, c in conns.items() for k in c.values() for b in k for t in b if t["node"] not in names or s not in names]
json.dump(wf, open(dst, "w", encoding="utf-8"), indent=2, ensure_ascii=False)
print("\n".join(log))
print("BROKEN CONNECTIONS:", bad or "none")
print("written:", dst)