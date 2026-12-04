# MeetMind

**Meeting Intelligence, Client Conferencing, and Project Execution Platform.**

MeetMind combines a built-in client-based meeting room with an AI intelligence pipeline so teams can host or join live meetings, record exact held-time windows and attendance, capture transcripts in real time, and automatically extract tasks, decisions, dependencies, Jira updates, and absentee email briefings.

---

## Architecture

| Component | Stack | Port | Purpose |
| --- | --- | --- | --- |
| `frontend/` | React 18, Vite, Tailwind CSS | `5173` | Workspace auth, 3-option landing hub, live meeting room, meeting history & transcripts, and AI results dashboard |
| `backend/` | Node.js (>=20), Express 5, Mongoose (JavaScript) | `3000` | Meeting room lifecycle, SSE real-time sync, attendance & held-time tracking, project state, and AI orchestration |
| `ai-service/` | Python, FastAPI, Strands Agents SDK, Gemini | `8000` | Meeting intelligence extraction, Qdrant semantic memory, Jira sync, dependency analysis, and personalized absentee emails |
| `data/` | JSON fixtures & local state | — | Mock meetings (`data/mock-meetings/`) and generated local session context (`data/generated-context/`) |
| `docs/` | Markdown | — | Architecture documentation |

---

## Core Workflow

1. **Workspace Sign-In** (`AuthPage`): Sign in via the team roster or enter your name, work email, role, and organization.
2. **Meeting Workspace Home** (`HomeHub`): Immediately after authentication, access the three primary workflows:
   - **Start a Meeting**: Launch a live room right away or schedule a session with expected participants and a shareable room code (`MM-XXXX`).
   - **Join a Meeting**: Enter a room code or select an active/scheduled room to attend live and mark presence.
   - **Meeting History & Transcripts**: Inspect held time windows (`Started – Ended` & duration), present/absent logs, full speaker transcripts, and AI summaries.
3. **Live Meeting Room** (`MeetingRoom`): Real-time SSE room synchronization, live elapsed timer, camera toggle, browser Web Speech API live captions, speaker-tagged discussion logging, and **End Meeting & Collect Summary**.
4. **Intelligence Pipeline**: Automatically computes absentees, extracts tasks/decisions/risks/dependencies, maps tasks to project state and Jira (dry-run by default), and generates tailored absentee briefings.

---

## Prerequisites

- **Node.js** `>= 20` and `npm`
- **Python** `3.12+` (with `ai-service/.venv` virtual environment)
- **MongoDB** running locally (`mongodb://localhost:27017/meetmind` by default)
- **Qdrant** (optional, for vector semantic memory on `http://localhost:6333`)

---


## Installation

Install dependencies inside `backend/` and `frontend/` (there is no root `package.json`):

```powershell
cd C:\Projects\Meet-mind-main\backend
npm install

cd C:\Projects\Meet-mind-main\frontend
npm install
```

For `ai-service/` (if setting up a fresh Python environment):

```powershell
cd C:\Projects\Meet-mind-main\ai-service
python -m venv .venv
.\.venv\Scripts\pip.exe install -r requirements.txt
```

---

## Running Locally (3 Terminals)

1. **Start AI Service** (`http://127.0.0.1:8000`):
   ```powershell
   cd C:\Projects\Meet-mind-main\ai-service
   .\.venv\Scripts\uvicorn.exe app.main:app --port 8000
   ```

2. **Start Backend API** (`http://localhost:3000`, ensure MongoDB is running):
   ```powershell
   cd C:\Projects\Meet-mind-main\backend
   npm run dev
   ```

3. **Start Frontend** (`http://localhost:5173`, proxies `/api` to `localhost:3000`):
   ```powershell
   cd C:\Projects\Meet-mind-main\frontend
   npm run dev
   ```

Open `http://localhost:5173` in your browser.

---


