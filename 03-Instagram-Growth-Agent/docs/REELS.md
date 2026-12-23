# Reel analysis (video understanding)

## What it does
For a Reel (media type VIDEO) the system downloads the video, gives it to Gemini, and Gemini watches it and listens to the audio.
It returns: summary, hook (first 3 seconds), pacing, scene timeline, on-screen text, spoken content, audio/music mood,
visual style, call to action, strengths, weaknesses, retention risks, improvement ideas, and what it could NOT determine.
That text replaces the image description that all 10 agents receive, so every agent works from what is really in the Reel.
Photos and carousels are unchanged (still analysed by Groq vision).

## Setup (one time)
1. Supabase: run `supabase/003_reels.sql`.
2. `.env`: set `INTERNAL_API_KEY=<long random secret>` (PowerShell: `[guid]::NewGuid().ToString("N") + [guid]::NewGuid().ToString("N")`). Optional: `GEMINI_VIDEO_MODEL`. Restart the backend.
3. n8n: create a credential **Header Auth** named `YGE Internal Key`: Name `X-Internal-Key`, Value = the same secret.
4. Re-run the patch script on your ORIGINAL export, import the result, then select credentials again (same as before) and select `YGE Internal Key` in the new node **Analyze Reel**:
   `python patch_workflow.py original_workflow.json YGE_Growth_Engine_patched.json`
   If n8n runs in Docker, open the script and set `BACKEND_URL = "http://host.docker.internal:8001"` first.
5. Publish.

## How a Reel run flows
`If` (carousel?) -> not carousel -> **Is Reel?** -> yes -> **Analyze Reel** (calls the backend, waits up to 8 minutes) -> **Reel Visual Context** -> **Visual Context** -> the agents.
Photos go through Groq as before and also pass through **Visual Context**. All agent prompts now read `$('Visual Context')`.
If the video cannot be analysed (link expired, Gemini busy, key missing), the agents receive a clear "analysis unavailable" text and must not invent visual details. The run still completes.

## Dashboard
**Reel Analysis** page: table of your Reels with real metrics (views, reach, likes, engagement rate), the structured analysis,
and an **Analyse this Reel** button to analyse one Reel on its own without running the 10 agents.

## Limits (be honest with the client)
- Instagram video links are temporary. The pipeline fetches a fresh link at run time; the manual button uses the stored link and asks you to run the sync workflow if it expired.
- Videos over 150 MB are rejected. A normal Reel is far smaller.
- Analysis takes about 1-3 minutes per Reel and uses Gemini quota (video is token-heavy). One video is processed at a time.
- It describes the video; it does not know how well it will perform. Performance comes from the real metrics only.
- Music: Gemini describes the mood and sound, it does not reliably identify song names.