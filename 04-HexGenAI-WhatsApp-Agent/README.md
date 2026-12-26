\# 04. HexGenAI WhatsApp AI Agent



An AI-powered WhatsApp business assistant with an integrated web dashboard for customer conversations, lead management, knowledge-base management, and business analytics.



\## Overview



This project combines a WhatsApp AI agent and an administrative dashboard in one FastAPI application.



The agent communicates with customers through WhatsApp, understands their requirements, answers questions using business knowledge, and helps qualify potential leads.



\## Key Features



\- \*\*AI-Powered WhatsApp Assistant:\*\* Generates customer responses using Groq.

\- \*\*Customer Conversations:\*\* Stores and retrieves conversation history.

\- \*\*Lead Qualification:\*\* Extracts customer details and manages lead status.

\- \*\*Business Knowledge Base:\*\* Crawls company websites and stores extracted knowledge.

\- \*\*Admin Dashboard:\*\* Displays customer, conversation, and lead information.

\- \*\*Business Analytics:\*\* Tracks messages, conversations, lead qualification, and conversions.

\- \*\*System Monitoring:\*\* Displays database and service configuration status.



\## Dashboard



The integrated dashboard provides:



\- Business overview and statistics

\- Customer and lead management

\- WhatsApp conversation history

\- Knowledge-base information

\- Business analytics

\- System configuration status



\## Technology Stack



| Component | Technology |

|---|---|

| Backend | Python, FastAPI |

| AI Model | Groq — GPT-OSS 120B |

| Messaging | WhatsApp Cloud API |

| Database | MongoDB |

| Frontend | HTML, CSS, JavaScript |

| Website Knowledge | Python website crawler |



\## Project Structure



```text

04-HexGenAI-WhatsApp-Agent/

│

├── app/

│   ├── agent/

│   │   ├── brain.py

│   │   ├── lead\_extractor.py

│   │   ├── lead\_manager.py

│   │   └── prompts.py

│   │

│   ├── dashboard/

│   │   ├── index.html

│   │   └── assets/

│   │

│   ├── database/

│   │   ├── connection.py

│   │   ├── knowledge.py

│   │   └── memory.py

│   │

│   ├── services/

│   │   └── website\_crawler.py

│   │

│   ├── whatsapp/

│   │   └── webhook.py

│   │

│   └── main.py

│

├── knowledge\_base/

├── tests/

├── test\_agent.py

├── test\_memory.py

├── test\_mongodb.py

└── .gitignore

```



\## API Endpoints



| Endpoint | Purpose |

|---|---|

| `/` | Application information |

| `/health` | Health check |

| `/dashboard` | Admin dashboard |

| `/api/agent/test` | Test AI responses |

| `/api/knowledge/crawl` | Ingest website knowledge |

| `/api/dashboard/summary` | Dashboard statistics |

| `/api/dashboard/leads` | Retrieve leads |

| `/api/dashboard/conversations` | Retrieve conversations |

| `/api/dashboard/knowledge` | Knowledge-base information |

| `/api/dashboard/analytics` | Business analytics |

| `/api/dashboard/status` | System status |



\## Environment Configuration



Configure the required environment variables locally. Never commit actual credentials.



\- `GROQ\_API\_KEY`

\- `MONGODB\_URI`

\- `WHATSAPP\_ACCESS\_TOKEN`

\- `WHATSAPP\_PHONE\_NUMBER\_ID`

\- `WHATSAPP\_VERIFY\_TOKEN`

\- `KNOWLEDGE\_ADMIN\_KEY`



Additional configuration may be required depending on the WhatsApp and database setup.



\## Running Locally



Install the required Python dependencies in a virtual environment, configure the environment variables, and start the FastAPI application:



```bash

python -m uvicorn app.main:app --reload --port 8000

```



Open the dashboard:



```text

http://localhost:8000/dashboard

```



Health check:



```text

http://localhost:8000/health

```



\## Security



\- Keep API keys and database credentials in environment variables.

\- Never commit `.env` files or private access tokens.

\- Protect administrative endpoints with appropriate authentication.

\- Use secure webhook verification.



\## Project



\*\*Developed as part of the Quantum Agents collection.\*\*
