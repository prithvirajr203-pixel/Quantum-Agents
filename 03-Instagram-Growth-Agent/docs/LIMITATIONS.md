# What the system does and does not do (honest scope)

Built (Instagram): post analysis and 10 AI agents on every selected or newly published post, audience and hashtag
research, competitor research strategy, engagement strategy, distribution and follower-growth plans, real analytics
(followers, views, likes, comments, shares, saves, reach, profile visits, engagement rate), daily/weekly/monthly
before-after comparison, comment monitoring with Gemini reply suggestions, morning/evening reports, growth experiments,
hashtag performance history, automation monitoring, audit log, human approval, secure login.

Not possible or not included, and why:
1. Facebook: not included in this version (Instagram only, as agreed).
2. Commenting on OTHER accounts' posts: the official Instagram API does not allow it. The system only suggests discussions and comment ideas, a person posts them.
3. Posting replies to comments automatically: replies are suggestions to copy and post. Auto-reply can be added later with approval, but it is a policy risk.
4. Live competitor analysis: the API gives no data about other accounts' private performance. The agent produces a strategy hypothesis and clearly labels what is unverified.
5. Follower history before the first snapshot: Instagram does not provide it. Growth is measured from daily snapshots that start when the sync is activated.
6. Audience demographics and "best audience segment" performance: Instagram needs a minimum follower count and extra permission, and does not report performance per segment. Not shown, never estimated.
7. Some insights (reach, profile visits) may be unavailable for small accounts. The dashboard shows "Not available".
8. Learning from history needs data: with fewer than about 5 posts or 7 daily snapshots the agents state that conclusions are hypotheses.
9. Automatic token renewal: the system detects a failing token and warns, but the new token must be pasted into the n8n credential by a person (about every 60 days).
10. Growth results (followers, views) are never guaranteed. Experiments show what changed, not proof of cause.