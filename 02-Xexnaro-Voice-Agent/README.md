# Xexnaro Voice Agent – Ramya

An AI-powered conversational voice agent built with **FastAPI, React, Groq, and Sarvam AI**. Ramya enables natural voice-based conversations with speech recognition, AI-generated responses, and streaming text-to-speech.

## Features

- Voice interaction through the browser microphone.
- Speech recognition using Sarvam AI.
- Contextual AI responses powered by Groq.
- Sentence-by-sentence streaming chat responses.
- Natural text-to-speech using Sarvam Bulbul.
- Browser-based audio playback using Web Audio API.
- Language detection and session-based conversation context.

## Technology Stack

| Component | Technology |
|---|---|
| Frontend | React, Vite, JavaScript |
| Backend | Python, FastAPI |
| LLM | Groq |
| Speech Recognition | Sarvam AI |
| Text-to-Speech | Sarvam Bulbul |
| Audio Processing | Web Audio API |

## Project Structure

```text
02-Xexnaro-Voice-Agent/
├── app/
│   ├── api/
│   └── main.py
├── frontend/
│   ├── src/
│   │   ├── App.jsx
│   │   ├── App.css
│   │   └── main.jsx
│   ├── index.html
│   ├── package.json
│   └── vite.config.js
├── requirements.txt
├── test_whisper.py
├── test_whisper_audio.py
├── test.mp3
└── README.md
```

## Installation

### 1. Clone the repository

```bash
git clone https://github.com/prithivirajr203-pixel/Quantum-Agents.git
cd Quantum-Agents/02-Xexnaro-Voice-Agent
```

### 2. Backend setup

```bash
python -m venv venv
venv\Scripts\activate
pip install -r requirements.txt
```

Create a `.env` file in the project root:

```env
SARVAM_API_KEY=your_sarvam_api_key
GROQ_API_KEY=your_groq_api_key
GROQ_MODEL=openai/gpt-oss-20b
```

### 3. Start the backend

```bash
uvicorn app.main:app --reload --port 8000
```

Backend: http://localhost:8000

Health check: http://localhost:8000/health

### 4. Frontend setup

Open another terminal:

```bash
cd frontend
npm install
npm run dev
```

Open the Vite development URL shown in the terminal.

## API Endpoints

| Method | Endpoint | Description |
|---|---|---|
| GET | `/` | Home |
| GET | `/health` | Health check |
| GET | `/api/status` | Service status |
| POST | `/api/chat` | Chat response |
| POST | `/api/chat/stream` | Streaming chat |
| POST | `/api/transcribe` | Audio transcription |
| POST | `/api/tts` | Text-to-speech |

## Security

- Store API credentials in `.env`.
- Never commit API keys or private credentials.
- `.env` is excluded through `.gitignore`.

Developer

Prithiviraj R