\# Instagram Growth Agent



An AI-powered Instagram growth and analytics platform that combines intelligent agents, automation workflows, and a real-time dashboard to help users understand and improve their Instagram presence.



\## Architecture



React Dashboard -> FastAPI Backend -> n8n Workflows -> AI Agents -> Supabase



\## Technology Stack



\- \*\*Frontend:\*\* React, Vite, JavaScript

\- \*\*Backend:\*\* Python, FastAPI

\- \*\*AI:\*\* Google Gemini

\- \*\*Automation:\*\* n8n

\- \*\*Database:\*\* Supabase, PostgreSQL

\- \*\*Platform Integration:\*\* Instagram Graph API



\## Key Features



\- Instagram account connection and management.

\- Account overview and follower analytics.

\- Daily, weekly, and monthly growth tracking using saved snapshots.

\- AI-powered selected-post analysis.

\- Audience and competitor analysis agents.

\- Hashtag research and optimization.

\- Engagement and comment analysis.

\- Reel analysis.

\- Automated data synchronization through n8n.

\- Growth reports with human approval before publishing.

\- Multi-user authentication and account separation.



\## Project Structure



```text

03-Instagram-Growth-Agent/

|-- backend/

|   |-- app/

|   |-- tests/

|   |-- requirements.txt

|-- frontend/

|   |-- src/

|   |-- public/

|   |-- package.json

|-- docs/

|-- n8n/

|-- supabase/

|-- run\_backend.bat

|-- run\_frontend.bat

|-- README.md

```



\## Setup



1\. Configure the required environment variables in a local `.env` file.

2\. Set up the Supabase database using the SQL migrations in `supabase/`.

3\. Configure the required credentials and workflows in n8n.

4\. Install backend dependencies and start the FastAPI server using `run\_backend.bat`.

5\. Install frontend dependencies and start the dashboard using `run\_frontend.bat`.



Refer to the files in `docs/` for deployment, testing, posting, and reel-analysis instructions.



\## Security



\- Never commit `.env` files, API keys, access tokens, or service-role credentials.

\- Use your own credentials in the local environment.

\- Rotate any credentials that may have been exposed.

\- Review n8n credentials before importing workflows.



\## Important



Growth reports require human approval. The platform does not automatically publish Instagram posts.



\---



\*\*Developed by Prithiviraj R\*\*
