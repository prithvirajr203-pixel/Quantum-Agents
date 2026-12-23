# Testing checklist

Run in this order. Each test says what you should see. Anything else means a problem.

## A. Connections
1. `http://127.0.0.1:8001/api/health` shows `"ok":true` and `"gemini":true`.
2. Dashboard login works. Wrong password shows an error, nothing opens.
3. Automation Monitoring: Backend and n8n green. Instagram turns green within 15 minutes of activating the Monitor workflow.

## B. Sync (n8n: "Scheduled Analytics Sync", run once manually)
4. Supabase tables get rows: `instagram_profile`, `instagram_media`, `account_daily_snapshots`, `instagram_comments`.
5. Overview shows profile, followers, posts. Instagram Posts shows posts with IDs.
6. Run the sync again the next day: Overview before/after table shows changes and percentages. Same day: only the first snapshot exists, changes show "—".
7. `reach_count` in `instagram_media` and "Reach"/"Profile visits" on Overview show numbers. If Instagram does not return them for the account, the UI shows "Not available" (correct behaviour, nothing invented).

## C. Agents
8. Selected Post Analysis → enter a post ID → Run all agents. Run appears in Workflow History as running; progress ring moves.
9. After about 15-25 minutes status = Pending human approval and every board has a report.
10. Analytics report contains the real likes/comments/shares/saves/reach of that post. Growth Optimization report mentions the historical data.
11. Start a second run while one is active: dashboard says a run is already in progress.
12. Failure test: temporarily break a node URL in n8n, publish, run. The run becomes Failed with a message. Fix, publish again.

## D. New-post detection
13. Publish a real post on Instagram. Within 15 minutes (monitor) + 1 minute (backend) a run starts automatically (Workflow History trigger = auto) when auto-analysis is on, or a "New post detected" banner appears on Overview when it is off.
14. Posts older than the configured hours are ignored.

## E. Comments
15. Comment on one of your posts from another account. After the next sync + analysis cycle, Engagement shows the comment, a sentiment, and a suggested reply. Approve/Reject changes the status. Nothing is posted to Instagram.

## F. Reports, experiments, audit
16. Daily Reports → generate morning/evening report. Unavailable metrics are written as "Not available".
17. Growth Experiments → start one. It shows start value and live change; it completes automatically after its duration.
18. Automation Monitoring → change a schedule hour, save. Audit log shows `settings_changed`.

## G. Security
19. Open the API without logging in (`/api/overview`): 401.
20. Supabase tables: RLS enabled, no policies for anon. A request with only the anon key returns nothing.

## H. Reels
21. Open Reel Analysis, pick a Reel, press Analyse this Reel. After 1-3 minutes you see hook, scenes, on-screen text and so on. A row is added to `reel_analysis`.
22. Select a Reel in Selected Post Analysis and run the agents. In n8n Executions the path goes `Is Reel?` -> `Analyze Reel` -> `Reel Visual Context` -> `Visual Context`.
23. Open the Post Analysis report of that run: it describes the real content of the Reel.
24. Break `INTERNAL_API_KEY` on purpose: the run still finishes and the agents state that the video analysis was unavailable.