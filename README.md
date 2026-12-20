# AI-Assisted Child Development Platform

Web-based decision support platform that brings parents, specialists and children
around one shared schedule, task list and record of observations.
The AI component summarizes records by role; it supports decisions, it never makes them.

## Features

| Module | What it does |
|---|---|
| M1 | Email and password login; each role sees only its own screens |
| M2 | Parent links or unlinks a registered specialist by email; an unlinked specialist gets an error for every request about the child |
| M3 | Weekly schedule: parent and linked specialists add events |
| M4 | Tasks: parent and linked specialists assign tasks, the child marks them done |
| M5 | Specialist observations: dated entries, edited entries are marked "edited", hidden from the child |
| M6 | Documents: upload, list, download (PDF or image, max 5 MB), hidden from the child |
| M7 | Weekly statistics: task completion rate in total and by development area (parent) |
| M8 | Role-based AI summary labelled "AI-generated", linked to its source records, with helpful / incorrect feedback |
| Extensions | Monthly calendar view, AI task suggestions (the AI suggests, a human converts a suggestion into a task or dismisses it), recurring tasks, parent approval of tasks, in-app notifications, observation edit history, per-document sharing |

## Requirements
- Node.js 22 or newer (LTS)
- Git

## Setup

Start with a fresh clone and run the three parts below in this order.

### 1. Backend
1. Go to the `backend` directory:
   ```bash
   cd backend
   ```
2. Create your local environment file from the example:
   ```bash
   cp .env.example .env
   ```
   The defaults work as they are:
   ```env
   PORT=3000
   JWT_SECRET=jwt_key
   AI_MODE=mock
   GEMINI_API_KEY=
   GEMINI_MODEL=
   ```
3. Install dependencies, fill the database with synthetic data and start the server:
   ```bash
   npm install
   npm run seed
   npm start
   ```
`npm run seed` creates the local SQLite database (`backend/data/app.db`) and fills it with synthetic users, schedule events, tasks and observations. Running it again resets the data. Run `npm run seed` before `npm start`; if you re-seed while the backend is running, restart the backend afterwards.
The API runs on http://localhost:3000. Health check: http://localhost:3000/api/health

### 2. Frontend
Open a second terminal:
```bash
cd frontend
npm install
npm run dev
```
The app runs on http://localhost:5173. The Vite dev server forwards `/api` requests to
http://localhost:3000, so both servers must be running at the same time.

### 3. Log in
Open http://localhost:5173 and use one of these synthetic accounts. The password of every account is `test`.

| Role | Email | Notes |
|---|---|---|
| Parent | parent@example.com | Selin Yildiz, parent of Deniz and Kerem |
| Parent | parent2@example.com | Burak, parent of Deniz |
| Parent | parent3@example.com | Zeynep, parent of Ada |
| Specialist | teacher@example.com | Murat Kaya, linked to Deniz and Kerem |
| Specialist | psychologist@example.com | Elif Arslan, linked to Deniz |
| Specialist | teacher2@example.com | Cem Aydin, not linked to any child (use it to try linking) |
| Child | child@example.com | Deniz Yildiz |
| Child | child2@example.com | Kerem Yildiz |
| Child | child3@example.com | Ada Demir |

Suggested quick tour: log in as `parent@example.com`, open the weekly dashboard (schedule, tasks, statistics, documents) and use "Haftalık AI özetini aç" to see the AI summary and the task suggestions.

## AI module
All AI calls go through one backend file, `backend/src/ai.js`.

- **Mock mode (default, `AI_MODE=mock`):** returns a fixed answer labelled "AI-generated" and does not call any external service. Tests and CI always use this mode.
- **Gemini mode (optional):** set `AI_MODE=gemini`, `GEMINI_API_KEY` and `GEMINI_MODEL` in `backend/.env`, then restart the backend. Keep the key only in `backend/.env`; this file is git-ignored and must never be committed.
- **Safety:** the AI receives only records the requesting user may see, never makes decisions, and never gives a diagnosis or treatment advice. Every answer shows the records it is based on.

## API overview
All endpoints except login need `Authorization: Bearer <token>`.

| Endpoint | Purpose |
|---|---|
| `POST /api/auth/login` | Log in and get a token |
| `GET /api/me`, `GET /api/children` | Current user, accessible children |
| `GET/POST /api/specialists`, `DELETE /api/specialists/:id?childId=` | Linked specialists (M2) |
| `/api/children/:childId/events` | Weekly schedule: `GET ?from=&to=`, `POST` (M3) |
| `/api/children/:childId/tasks` | Tasks: `GET`, `POST`; `PATCH .../:taskId/complete` (child), `PATCH .../:taskId/approval` (parent) (M4) |
| `/api/children/:childId/observations`, `PUT /api/observations/:id`, `GET /api/observations/:id/history` | Observations and edit history (M5) |
| `/api/documents/:childId`, `.../:documentId/download`, `.../:documentId/sharing` | Documents and per-document sharing (M6) |
| `GET /api/notifications` | In-app notifications |
| `GET /api/analytics/:childId?week=` | Weekly statistics (M7) |
| `POST /api/children/:childId/ai-summary` | AI summary (M8) |
| `POST /api/children/:childId/ai-summary/feedback` | Helpful / incorrect rating (M8) |
| `POST /api/children/:childId/ai-task-suggestions` | AI task suggestions (extension) |

The full list is in `docs/SDD.md`.

## Tests

Backend tests (Jest + Supertest, mock AI, temporary database):
```bash
cd backend
npm test
```
Branch coverage report:
```bash
cd backend
npx jest --coverage --runInBand --forceExit
```

End-to-end tests (Playwright) run from the repository root. Playwright starts the backend (with seed) and the frontend itself, so stop any servers on ports 3000 and 5173 first:
```bash
npm install
npx playwright install chromium
npx playwright test
```
Running the end-to-end tests resets the local database with the seed data.

## Project structure
- `backend/`  Node.js + Express + SQLite API (`backend/tests/` for Jest tests)
- `frontend/` React (Vite) application
- `tests/`    Playwright end-to-end tests
- `docs/`     SRS, SDD and PMP

## Continuous Integration (CI)

This project uses GitHub Actions (`.github/workflows/ci.yml`) to automate builds and tests on every push and pull request to `main`.

- **Environment:** Runs on Ubuntu with Node.js LTS.
- **Security & AI Mock:** Uses `AI_MODE=mock` and a dummy `JWT_SECRET` so no real API keys or external LLM calls are required during CI runs.
- **Pipeline Steps:** Installs dependencies (`npm ci`), builds the React (Vite) frontend, runs backend unit/API tests (Jest + Supertest) and the Playwright end-to-end tests.

## Team
- Elifnaz AKKAYNAK
- Livaze Yağmur TEKİNARSLAN 
- Akın AKCA