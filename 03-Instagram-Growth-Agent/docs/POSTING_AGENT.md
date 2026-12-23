# Connecting your existing Posting Agent (optional, instant trigger)

You do NOT need this for the system to work: the Monitor workflow already detects new posts within about 15 minutes.
Use this hook only if you want the analysis to start the moment the Posting Agent publishes.

## 1. Set a secret
Generate a long random value (PowerShell: `[guid]::NewGuid().ToString("N") + [guid]::NewGuid().ToString("N")`) and put it in `.env`:
```
POSTING_AGENT_KEY=<the value>
```
Restart the backend.

## 2. Call it from the Posting Agent (after a successful publish)
`POST http://localhost:8001/api/hooks/new-post`  (use your server address in production)

Headers:
```
Content-Type: application/json
X-Posting-Agent-Key: <the value>
```
Body (only `media_id` is required, it is the Instagram media ID returned by the publish call):
```json
{ "media_id": "18174710398399386", "caption": "optional", "permalink": "optional", "media_type": "IMAGE" }
```

PowerShell test:
```
Invoke-RestMethod -Method Post -Uri "http://localhost:8001/api/hooks/new-post" -Headers @{ "X-Posting-Agent-Key" = "YOUR_KEY" } -ContentType "application/json" -Body '{"media_id":"18174710398399386"}'
```

If the Posting Agent is an n8n workflow: add an HTTP Request node after the publish step, Method POST, the URL above,
Send Headers `X-Posting-Agent-Key`, Send Body JSON with `media_id` = the published media id.

## 3. What happens
- Response `{"ok":true,"duplicate":false,"status":"queued","run_id":"..."}`: the 10 agents started.
- `status: "new"`: auto-analysis is off, or another run is active. A "New post detected" banner appears on Overview and the backend retries every minute when auto-analysis is on.
- `duplicate: true`: that post was already received (the Monitor workflow may have found it first). Nothing runs twice.
- Errors: 401 wrong key, 503 hook disabled (key not set), 400 media_id not numeric.

The hook only starts the analysis. It never publishes anything on Instagram.