# Software Design Document (SDD)

**Team name:**  G3
**Version:** ☐ First version (Week 6) ☑ Final (Week 12)  
**Last updated:** 2026-12-20

---

## 1. Architecture Overview


The platform is a local client-server web application with three main layers. The React frontend displays role-based screens for parents, specialists, and children. The Node.js/Express backend handles requests, JWT authentication, and strict data access control. At the base, a local SQLite database stores all records, while a backend AI module generates role-filtered weekly summaries and task suggestions using an external LLM (Gemini). The AI only suggests; a human always decides.



```mermaid
flowchart LR
    User --> Frontend[Frontend]
    Frontend --> Backend[Backend / API]
    Backend --> DB[(Database)]
    Backend --> AI[AI module]
    AI --> LLM[Gemini API]
    AI --> Mock[Mock mode]
```


### Technology Stack

| Layer | Technology | 
|---|---|
| **Frontend** | React (Vite, react-router) | 
| **Backend** | Node.js + Express | 
| **Database** | SQLite (better-sqlite3) | 
| **Authentication** | JWT (JSON Web Tokens), bcrypt password hashing |
| **AI Integration** | Gemini API (`AI_MODE=gemini`); deterministic mock mode (`AI_MODE=mock`, default) for tests and CI | 
| **Testing** | Jest, Supertest, Playwright | 
| **CI** | GitHub Actions |

### Access Control

Every protected request passes through the same middleware chain:

1. `authenticateToken` verifies the JWT (payload: `id`, `role`). Missing or invalid token returns 401.
2. `authorizeRoles(...)` checks that the role may use the endpoint. Otherwise 403.
3. `requireChildAccess` reads `childId` from the route params, the request body or the query string and checks the `relations` table (parent of the child, linked specialist, or the child itself). Otherwise 403.

---

## 2. Module Design

| Module | Main components | Implements requirements |
|---|---|---|
| **M1** | AuthContext, LoginPage, AuthController | FR-M1-01, FR-M1-02, FR-M1-03|
| **M2** | ConnectionsPage, SpecialistController, AccessMiddleware | FR-M2-01, FR-M2-02, FR-M2-03, FR-M2-04, FR-M2-05, FR-M2-06, FR-M2-07|
| **M3** | ScheduleScreen, ScheduleController | FR-M3-01, FR-M3-02, FR-M3-03, FR-M3-04|
| **M4** | TasksScreen, TaskController | FR-M4-01, FR-M4-02, FR-M4-03, FR-M4-04, FR-M4-05|
| **M5** | ObservationsSection, ObservationController | FR-M5-01, FR-M5-02, FR-M5-03, FR-M5-04, FR-M5-05|
| **M6** | DocumentsSection, DocumentController (multer) | FR-M6-01, FR-M6-02, FR-M6-03, FR-M6-04, FR-M6-05|
| **M7** | WeeklyStatistics, AnalyticsController | FR-M7-01, FR-M7-02, FR-M7-03|
| **M8** | AiSummaryPage, AI module (`ai.js`), AiSummaryController, AiFeedbackController | FR-M8-01, FR-M8-02, FR-M8-03, FR-M8-04, FR-M8-05, FR-M8-06, FR-M8-07, FR-M8-08|
| **Extensions** | AiSummaryPage (task suggestions section), `generateTaskSuggestions`, recurring tasks and approval in the task endpoints, notifications endpoint, observation history, document sharing | FR-EXT-01 … FR-EXT-09|

### M6 — Document Upload Rules

- Parents and linked Specialists can upload documents for a child.
- Uploads use multipart/form-data with the field name `file`.
- Supported formats: PDF, JPEG, PNG, GIF and WebP.
- Maximum file size: 5 MB.
- Invalid files return HTTP 400.
- Unauthorized access returns HTTP 403.
- Files are stored using randomly generated filenames. The file type is checked from the file content, not only from the reported type.
- Document metadata is saved in the documents table.

### M7 — Weekly Statistics Calculation Rules

- A week starts on Monday and ends on Sunday.
- Tasks are included in a week based on their due_date.
- Completion rate = completed tasks / total tasks * 100 (rate is rounded to 2 decimals).
- The same calculation applies to each development area.
- If no tasks exist for the selected week, the completion rate is 0%.
- Only tasks with status `completed` count as completed; a task that is still waiting for parent approval does not.
- Only the Parent role can access weekly statistics.
- M7 only returns statistics. AI summaries belong to M8 and have their own endpoint.

### M8 — AI Module Design

All AI calls go through one file, `backend/src/ai.js`, so that safety rules are applied in a single place.

- **Single entry point:** `generateSummary({ role, records })` returns `{ label: "AI-generated", role, text, sources }`.
- **Two modes:** `mock` (default; deterministic text, no network, used by tests and CI) and `gemini` (REST `generateContent`, API key in `x-goog-api-key` header, 15 second timeout). The API key lives only in the git-ignored `backend/.env`.
- **Role prompts:** separate prompts for parent (simple language, at most 6 sentences) and specialist (concise bullet points). The child role is rejected and no AI call is made.
- **Safety rules in every prompt:** no diagnosis, no treatment recommendation, no decisions, only information found in the given records, every statement must cite its sources.
- **Authorized data only:** the endpoint first passes `requireChildAccess`, then queries only that child's events, tasks and observations inside the selected date range. Records sent to the AI carry prefixed ids (`event-N`, `task-N`, `observation-N`) and only the fields needed.
- **Sources:** the AI returns the ids it used; ids that do not exist in the sent records are dropped, and the frontend shows them as links/chips (Etkinlik / Görev / Gözlem #N).
- **No records:** when the range has no records, the endpoint returns `generated: false` and does not call the AI.
- **Failure:** if the AI call fails or times out, the endpoint returns 502 with a generic message; no stack trace or key is exposed.
- **Feedback:** the user marks a summary as `helpful` or `incorrect`. Summaries themselves are not stored, only the rating.

### Optional Extensions

Implemented extensions:

- **Monthly calendar view (G3-62):** frontend only. The monthly view calls the existing `GET /api/children/:childId/events?from=&to=` with the first and last day of the month.
- **AI task suggestions (G3-98)** (below).
- **Recurring tasks (G3-70):** `POST /tasks` accepts `recurrence: { days: [1..7], weeks: 1..12 }`. One task row is created for each occurrence in one transaction.
- **Parent approval (G3-71):** a task with `requiresParentApproval` moves to `waiting_for_parent_approval` when the child completes it; the parent approves or rejects it.
- **Notifications (G3-72):** `GET /api/notifications` derives notifications from stored tasks, so there is no notification table. A child gets assigned-task and due-date reminders (today to three days ahead). A parent or specialist gets "task completed" for the tasks they assigned, only while still linked to the child.
- **Observation edit history (G3-96):** every edit copies the previous date and content into `observation_history` in the same transaction; `GET /api/observations/:id/history` lists them.
- **Per-document sharing (G3-97):** a parent sees all documents of the child; a specialist sees and downloads only documents listed in `document_shares`. A specialist's own upload is shared with that specialist automatically. Only the parent changes sharing, and only among specialists linked to the child. Unlinking a specialist removes their shares for that child.

#### AI Task Suggestions

- `generateTaskSuggestions({ role, records })` returns at most 3 suggestions `{ title, description, area, sources }`.
- The model answer is parsed as JSON; items with an empty title, an unknown development area or no valid source id are dropped.
- Suggestions are never saved automatically. The user may convert a suggestion into a task (the existing `POST` task endpoint is used, so the normal M4 rules apply) or dismiss it.

---

## 3. Data Model
```mermaid
erDiagram
    USER ||--o{ RELATION : "child_or_related_user"
    USER ||--o{ EVENT : "creator_or_child"
    USER ||--o{ TASK : "assigner_or_child"
    USER ||--o{ OBSERVATION : "author_or_child"
    USER ||--o{ DOCUMENT : "uploader_or_child"
    USER ||--o{ AI_FEEDBACK : "parent_or_specialist"
    OBSERVATION ||--o{ OBSERVATION_HISTORY : "edit_versions"
    DOCUMENT ||--o{ DOCUMENT_SHARE : "shared_with"
    USER ||--o{ DOCUMENT_SHARE : "specialist"
    USER {
        int id PK
        string name
        string email UK
        string password_hash "bcrypt"
        string role "parent, specialist, child"
        string type "teacher, psychologist etc."
    }
    RELATION {
        int child_id PK,FK
        int related_user_id PK,FK
        string relation_type "parent or specialist"
    }
    EVENT {
        int id PK
        int child_id FK
        int created_by FK
        string title
        string event_date "YYYY-MM-DD"
        string start_time "HH:MM"
        string end_time "HH:MM"
    }
    TASK {
        int task_id PK
        int child_id FK
        int assigned_by FK
        string title
        string description
        string area "academic, language, motor, social-emotional, self-care"
        string due_date "YYYY-MM-DD"
        string status "pending, completed, waiting_for_parent_approval"
        int requires_parent_approval "0 or 1"
        string recurrence_rule "JSON, null if not recurring"
        string assigned_at
        string completed_at
    }
    OBSERVATION {
        int id PK
        int child_id FK
        int specialist_id FK
        string observation_date "YYYY-MM-DD"
        string content
        int is_edited "0 or 1"
        string created_at
        string updated_at
    }
    DOCUMENT {
        int id PK
        int child_id FK
        int uploaded_by FK
        string original_name
        string stored_name "random file name, unique"
        string mime_type
        int file_size
        string uploaded_at
    }
    OBSERVATION_HISTORY {
        int id PK
        int observation_id FK
        string previous_date
        string previous_content
        int edited_by FK
        string edited_at
    }
    DOCUMENT_SHARE {
        int document_id FK
        int specialist_id FK
    }
    AI_FEEDBACK {
        int id PK
        int child_id FK
        int user_id FK
        string role "parent or specialist"
        string rating "helpful or incorrect"
        string from_date
        string to_date
        string created_at
        string updated_at
    }
```

Notes:

- Parent–child and specialist–child links are stored in one `relations` table with the composite key (`child_id`, `related_user_id`). `relation_type` separates the two kinds. Linking adds a row, unlinking deletes it. Linking the same specialist twice returns 409.
- Task status moves `pending` → `completed`. If the task requires parent approval, the child's action sets `waiting_for_parent_approval`; the parent then approves (`completed`) or rejects (back to `pending`).
- A recurring task is stored as one row per occurrence; each occurrence is completed independently. `recurrence_rule` keeps the rule as JSON.
- `ai_feedback` has a unique key on (`child_id`, `user_id`, `from_date`, `to_date`). A second rating for the same summary replaces the first (UPSERT).
- AI summaries and suggestions are generated on request and are not stored.

---

## 4. API / Interfaces

| Method | Endpoint | Description | Module |
|---|---|---|---|
| GET | /api/health | Server health check | – |
| POST | /api/auth/login | User login and role-based token generation | M1 |
| GET | /api/me | Current user's profile and role | M1 |
| GET | /api/children | Children linked to the current parent or specialist | M2 |
| GET | /api/specialists | Linked specialists of the parent's children (Parent) or linked children (Specialist) | M2 |
| POST | /api/specialists | Link a registered specialist. Body: `{ childId, email, type }`. 404 unknown specialist, 409 already linked (Parent) | M2 |
| DELETE | /api/specialists/:id?childId= | Unlink a specialist from the child and remove their document shares (Parent) | M2 |
| GET | /api/children/:childId/events?from=&to= | List events in a date range (Parent, linked Specialist, Child) | M3 |
| POST | /api/children/:childId/events | Add an event. Body: `{ title, date, startTime, endTime }` (Parent, linked Specialist) | M3 |
| GET | /api/children/:childId/tasks | List tasks. A specialist sees only the tasks they assigned | M4 |
| POST | /api/children/:childId/tasks | Assign a task. Body: `{ title, description, area, dueDate }`, optional `requiresParentApproval`, `recurrence: { days, weeks }` (Parent, linked Specialist) | M4 |
| PATCH | /api/children/:childId/tasks/:taskId/complete | Mark a task as done (Child only) | M4 |
| PATCH | /api/children/:childId/tasks/:taskId/approval | Approve or reject a task that is waiting for approval. Body: `{ decision: "approve" \| "reject" }` (Parent only) | Extension |
| GET | /api/notifications | In-app notifications for the current user (all roles) | Extension |
| GET | /api/children/:childId/observations | Fetch dated observation entries (Parent, linked Specialist) | M5 |
| POST | /api/children/:childId/observations | Add an observation entry (linked Specialist only) | M5 |
| PUT | /api/observations/:id | Edit an observation, sets is_edited=1 and stores the previous version (authoring Specialist only) | M5 |
| GET | /api/observations/:id/history | Edit history of an observation (Parent, linked Specialist) | Extension |
| GET | /api/documents/:childId | List documents. A specialist sees only documents shared with them | M6 |
| POST | /api/documents/:childId | Upload a document using multipart/form-data, field `file`. The file type is checked from its content | M6 |
| GET | /api/documents/:childId/:documentId/download | Download a document (403 for a specialist it is not shared with) | M6 |
| GET | /api/documents/:childId/:documentId/sharing | List linked specialists and whether the document is shared with each (Parent only) | Extension |
| PUT | /api/documents/:childId/:documentId/sharing | Replace the sharing list. Body: `{ specialistIds: [..] }` (Parent only) | Extension |
| GET | /api/analytics/:childId?week= | Weekly completion rate overall and per development area (Parent only; invalid date returns 400) | M7 |
| POST | /api/children/:childId/ai-summary?from=&to= | Generate a role-based "AI-generated" summary with source ids (Parent, linked Specialist). Default range is the current week. 400 invalid dates, 403 no access, 502 AI failure | M8 |
| POST | /api/children/:childId/ai-summary/feedback | Rate a summary. Body: `{ rating: "helpful" \| "incorrect", from, to }` (Parent, linked Specialist) | M8 |
| POST | /api/children/:childId/ai-task-suggestions?from=&to= | Generate up to 3 task suggestions from the records of the range | Extension |

All endpoints except `/api/health` and `/api/auth/login` need a valid JWT.

---

## 5. Critical Flows

### Flow 1:

```mermaid
    sequenceDiagram
    actor Parent as Parent
    actor Specialist as Specialist
    participant Frontend
    participant Backend
    participant Database

    Parent->>Frontend: Link specialist 
    Frontend->>Backend: Link request
    Backend->>Database: Insert specialist row into relations (POST /api/specialists)
    Database-->>Backend: Result success
    Backend-->>Frontend: Link response
    Frontend-->>Parent: Specialist listed result shown

    Parent->>Frontend: Confirm unlink
    Frontend->>Backend: Unlink request
    Backend->>Database: Delete row from relations
    Database-->>Backend: Result success
    Backend-->>Frontend: Unlink response
    Frontend-->>Parent: Removed from list result shown

    Specialist->>Frontend: Access child data
    Frontend->>Backend: Access data request
    Backend->>Database: Check relations
    Database-->>Backend: Result not found
    Backend-->>Frontend: Error response (403)
    Frontend-->>Specialist: Access denied error shown
    
```

### Flow 2:

```mermaid
    sequenceDiagram
    actor Parent as Parent
    actor Child as Child
    participant Frontend
    participant Backend
    participant Database

    Parent->>Frontend: Add event and assign task
    Frontend->>Backend: Create event and task request
    Backend->>Database: Save schedule and task query
    Database-->>Backend: Result success
    Backend-->>Frontend: Create response
    Frontend-->>Parent: Task and event status result shown

    Child->>Frontend: Mark task as completed
    Frontend->>Backend: Complete task request
    Backend->>Database: Update task status query
    Database-->>Backend: Result success
    Backend-->>Frontend: Complete response
    Frontend-->>Child: Task completed result shown
```

### Flow 3:

```mermaid
    sequenceDiagram
    actor Specialist as Specialist
    actor Parent as Parent
    participant Frontend
    participant Backend
    participant Database
    participant AI as AI module

    Specialist->>Frontend: Add dated observation 
    Frontend->>Backend: Create observation request
    Backend->>Database: Save observation query
    Database-->>Backend: Result success
    Backend-->>Frontend: Create response
    Frontend-->>Specialist: Observation saved result shown

    Parent->>Frontend: Request weekly AI summary 
    Frontend->>Backend: POST ai-summary request
    Backend->>Database: Fetch authorized records of the range
    Database-->>Backend: Result authorized data
    Backend->>AI: generateSummary(role, records with ids)
    AI-->>Backend: Text and source ids
    Backend-->>Frontend: Role-based AI summary response
    Frontend-->>Parent: AI-generated label and source links shown

    Parent->>Frontend: Mark summary helpful or incorrect
    Frontend->>Backend: POST feedback request
    Backend->>Database: Save rating (UPSERT)
    Backend-->>Frontend: Saved response

```

---

## 6. User Interface

| Screen | Image | Module |
|---|---|---|
| Login Screen | `docs/img/login_page.png` | M1 |
| Parent Weekly Dashboard | `docs/img/parent_dashboard.png` | M3, M7, M8 |
| Linked Specialist Management | `docs/img/parent_specialist.png` | M2 |
| Parent Documents Page | `docs/img/parent_documents.png` | M6 |
| Child My Task View | `docs/img/child_my_tasks.png` | M3, M4 |
| Specialist Child Profile View | `docs/img/specialist_child_profile.png` | M6, M8|
| Specialist Task Tracking | `docs/img/specialsit_assigning_task.png` | M4, M8 |
| AI Summary Page (`/children/:childId/ai-summary`) | `docs/img/ai_summary.png` (to be added) | M8, Extension |

---

## 7. Change Log

| Date | Change | By |
|---|---|---|
| 2026-11-01 | First version | akinakca |
| 2026-12-12 | Updated M5 observation endpoints and clarified observation read and edit access rules | akinakca |
| 2026-12-20 | Final version (checked against `app.js`, `db.js`, `seed.js`): single `relations` table replaces `link`; observation and document columns aligned with the database; `ai_feedback` replaces `AI_SUMMARY`; duplicated M7/M8 analytics row split into M7 analytics and M8 ai-summary endpoints; AI module design, access control chain and AI task suggestion extension added; Flow 1 and Flow 3 updated | G3 |