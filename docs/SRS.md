# Software Requirements Specification (SRS)

**Team name:** G3 
**Version:** ☐ First version (Week 6) ☑ Final (Week 12)  
**Last updated:** 2026-12-20

---

## 1. Introduction

**Purpose of the system** : The goal of this system is to provide a web-based decision
support platform that allows parents, specialists, and children
to manage shared schedules, tasks, and records of observations
according to their roles.

The system also provides role-based AI-generated summaries
and suggestions based on these records to support human
decision-making without making decisions itself.

**Users of the system:**

| User type | Description |
|---|---|
| Parent | Manages the child's data, views all records, links or unlinks specialists, adds and views weekly schedule events, assigns and tracks tasks, accesses documents and observation records, views weekly statistics, and receives role-based AI summaries. |
| Specialist | Accesses records of linked children, adds and views weekly schedule events, assigns and tracks tasks, creates and edits dated observations, uploads and accesses documents, and receives role-based AI summaries. |
| Child | Views their own weekly schedule and assigned tasks and marks tasks as completed. The child cannot access specialist observations or documents. |
 
---

## 2. Functional Requirements

### M1 – Login and roles

| ID | Requirement | Priority |
|---|---|---|
| FR-M1-01 | The system shall allow registered users to log in using their email address and password. | Must |
| FR-M1-02 | The system shall determine each user's role (parent, specialist, or child) based on their account. | Must |
| FR-M1-03 | The system shall restrict users to the screens authorized for their roles. | Must |

### M2 – Linking specialists

| ID | Requirement | Priority |
|---|---|---|
| FR-M2-01 | The system shall allow parents to link registered specialists to their children by specifying the specialists' email addresses and types. | Must |
| FR-M2-02 | The system shall allow parents to view the list of specialists linked to their children. | Must |
| FR-M2-03 | The system shall require parental confirmation before unlinking a specialist from a child. | Must |
| FR-M2-04 | The system shall allow parents to unlink a specialist from their child after confirmation. | Must |
| FR-M2-05 | The system shall display an error message when a parent attempts to link a specialist using an unregistered email address. | Must |
| FR-M2-06 | The system shall reject every API request concerning a child from a specialist who is not linked to that child and return an error response. | Must |
| FR-M2-07 | The system shall allow specialists to view the list of children they are linked to. | Must |

### M3 – Weekly schedule

| ID | Requirement | Priority |
|---|---|---|
| FR-M3-01 | The system shall allow parents to add events to their children's weekly schedules. | Must |
| FR-M3-02 | The system shall allow linked specialists to add events to a child's weekly schedule. | Must |
| FR-M3-03 | The system shall display a child's scheduled events in a weekly view to the parent and linked specialists. | Must |
| FR-M3-04 | The system shall allow children to view only their own weekly schedules. | Must |

### M4 – Tasks

| ID | Requirement | Priority |
|---|---|---|
| FR-M4-01 | The system shall allow parents and linked specialists to assign tasks to a child. | Must |
| FR-M4-02 | The system shall allow task assigners to specify a title, description, development area, and due date for each task. | Must |
| FR-M4-03 | The system shall allow children to view their assigned tasks. | Must |
| FR-M4-04 | The system shall allow children to mark their assigned tasks as completed. | Must |
| FR-M4-05 | The system shall display the completion status of each task to the user who assigned it. | Must |

### M5 – Specialist entries

| ID | Requirement | Priority |
|---|---|---|
| FR-M5-01 | The system shall allow linked specialists to add dated observation entries for a child. | Must |
| FR-M5-02 | The system shall allow parents and linked specialists to view observation entries for a child. | Must |
| FR-M5-03 | The system shall allow linked specialists to edit observation entries for children they are linked to. | Must |
| FR-M5-04 | The system shall mark modified observation entries as "edited". | Must |
| FR-M5-05 | The system shall prevent children from accessing specialist observation entries. | Must |

### M6 – Documents

| ID | Requirement | Priority |
|---|---|---|
| FR-M6-01 | The system shall allow parents and linked specialists to upload PDF or image files for a child. | Must |
| FR-M6-02 | The system shall display a list of the documents associated with a child that the user is allowed to access, including each document's name, file type, uploader, and upload date. | Must |
| FR-M6-03 | The system shall allow parents and linked specialists to view the documents they are allowed to access. | Must |
| FR-M6-04 | The system shall allow parents and linked specialists to download the documents they are allowed to access. | Must |
| FR-M6-05 | The system shall prevent children from accessing documents. | Must |

### M7 – Weekly statistics

| ID | Requirement | Priority |
|---|---|---|
| FR-M7-01 | The system shall allow parents to select a week for viewing task completion statistics. | Must |
| FR-M7-02 | The system shall calculate and display the overall task completion rate for the selected week. | Must |
| FR-M7-03 | The system shall calculate and display the task completion rate for each development area for the selected week. | Must |

### M8 – Role-based AI summary

| ID | Requirement | Priority |
|---|---|---|
| FR-M8-01 | The system shall generate AI summaries of a child's weekly records for parents and linked specialists. | Must |
| FR-M8-02 | The system shall use separate AI prompts for parents and specialists based on their roles. | Must |
| FR-M8-03 | The system shall label each AI-generated summary as "AI-generated". | Must |
| FR-M8-04 | The system shall link each AI-generated summary to its source records. | Must |
| FR-M8-05 | The system shall send only records that the requesting user is authorized to access to the AI component. | Must |
| FR-M8-06 | The system shall not automatically make decisions based on AI-generated summaries. | Must |
| FR-M8-07 | The system shall prevent AI-generated summaries from presenting diagnoses or treatment recommendations. | Must |
| FR-M8-08 | The system shall allow parents and linked specialists to mark AI-generated summaries as helpful or incorrect. | Must |

### Optional extension – AI task suggestions

| ID | Requirement | Priority |
|---|---|---|
| FR-EXT-01 | The system shall allow parents and linked specialists to request task suggestions generated from the child's records in a selected date range. | Could |
| FR-EXT-02 | The system shall label each suggestion as AI-generated, show its source records, and shall not create a task without an explicit user action. | Could |
| FR-EXT-03 | The system shall allow the user to convert a suggestion into a task with a due date, or to dismiss it. | Could |
| FR-EXT-04 | The system shall allow parents and linked specialists to assign a recurring task by selecting weekdays and a number of weeks (1–12); each occurrence shall be completed independently. | Could |
| FR-EXT-05 | The system shall allow a task to require parent approval: when the child marks it as done it waits for approval, and the parent can approve or reject it. | Could |
| FR-EXT-06 | The system shall show in-app notifications: the child sees assigned tasks and reminders for tasks due within three days; the assigner sees completed tasks. | Could |
| FR-EXT-07 | The system shall keep the previous version of an edited observation and allow parents and linked specialists to view the edit history. | Could |
| FR-EXT-08 | The system shall allow a parent to choose which linked specialists can see each document; a specialist's own upload is visible to that specialist, and unlinking a specialist removes the sharing. | Could |
| FR-EXT-09 | The system shall display the child's schedule in a monthly calendar view in addition to the weekly view. | Could |

---

## 3. Non-Functional Requirements

| ID | Category | Requirement |
|---|---|---|
| NFR-01 | Performance | The system shall load the weekly schedule page within 2 seconds when running locally with the provided seed data. |
| NFR-02 | Security | The system shall require a valid JWT for access to protected API endpoints and reject requests with missing or invalid tokens. |
| NFR-03 | Privacy | The system shall use only synthetic data generated by a seed script and shall not use real personal data. |
| NFR-04 | Testability | The system shall support a mock AI mode that allows automated tests and CI to run without external AI API calls. |
| NFR-05 | Security | The system shall keep the external AI API key only in a local environment file that is not committed to the repository. |
| NFR-06 | Reliability | The system shall return an error response without exposing internal details when the AI service fails or does not answer within 15 seconds. |

---

## 4. Critical Flows and Acceptance Criteria

| Flow | Related requirements | Acceptance criteria |
|---|---|---|
| Flow 1: Specialist Linking and Access Control | FR-M1-01, FR-M2-01, FR-M2-02, FR-M2-03, FR-M2-04, FR-M2-06 | **Given** a logged-in parent and a registered specialist who is not linked to the child, **When** the parent links the specialist using their email address and type and later confirms unlinking, **Then** the specialist shall appear in the linked specialists list after linking, be removed after unlinking, and receive an error when attempting to access the child's data through the API. |
| Flow 2: Schedule and Task Completion | FR-M3-01, FR-M3-03, FR-M3-04, FR-M4-01, FR-M4-02, FR-M4-03, FR-M4-04, FR-M4-05 | **Given** a parent and a child with valid accounts, **When** the parent adds an event to the child's weekly schedule and assigns a task, and the child marks the task as completed, **Then** the child shall see the scheduled event and assigned task, and the parent shall see the task's completed status. |
| Flow 3: Specialist Observation and AI Summary | FR-M5-01, FR-M5-02, FR-M8-01, FR-M8-02, FR-M8-03, FR-M8-04, FR-M8-05 | **Given** a specialist linked to a child and a parent authorized to view the child's records, **When** the specialist adds a dated observation and the parent requests a weekly AI summary, **Then** the system shall display a role-based summary labelled "AI-generated", linked to its source records, using only records the parent is authorized to access. |

---

## 5. Verification and Traceability

Branch coverage of the backend (Jest, `npx jest --coverage`): **79.5%** (target: at least 60%). Statements 85.92%, functions 88.88%, lines 85.78%. All 122 Jest tests (12 suites) and all 13 Playwright end-to-end tests pass (measured on 2026-12-20 on the final main branch).

Every module has at least one end-to-end test (Playwright, `tests/`) and backend tests (Jest + Supertest, `backend/tests/`). AI is always run in mock mode in tests.

| Module | Requirements | End-to-end test (Playwright, `tests/`) | Backend tests (Jest, `backend/tests/`) |
|---|---|---|---|
| M1 | FR-M1-01..03 | `login.spec.js` | `auth.test.js` |
| M2 | FR-M2-01..07 | `flow1-specialist-linking.spec.js` | `specialist.test.js` |
| M3 | FR-M3-01..04 | `flow2-schedule-task-completion.spec.js` | `schedule.test.js` |
| M4 | FR-M4-01..05 | `flow2-schedule-task-completion.spec.js` | `tasks.test.js` |
| M5 | FR-M5-01..05 | `flow3-specialist-observation-ai-summary.spec.js` | `observation.test.js` |
| M6 | FR-M6-01..05 | `m6-documents.spec.js` | `document.test.js` |
| M7 | FR-M7-01..03 | `weekly-statistics.spec.js` (3 tests) | `weekly-statistics.test.js`, `weekly-statistics-seed.test.js` |
| M8 | FR-M8-01..08 | `flow3-specialist-observation-ai-summary.spec.js` ("AI-generated" label and source links) | `ai.test.js` (12 tests), `ai-summary.test.js` (19 tests) |
| Extension: AI task suggestions | FR-EXT-01..03 | `ai-task-suggestions.spec.js` (4 tests) | `ai-suggestions.test.js` |
| Extension: notifications | FR-EXT-06 | – | `notifications.test.js` |
| Extension: monthly calendar view | FR-EXT-09 | – | `schedule.test.js` (date-range events) |
| Extensions: recurring tasks, parent approval | FR-EXT-04..05 | – | `tasks.test.js` |
| Extensions: edit history, document sharing | FR-EXT-07..08 | `m6-documents.spec.js` (sharing, to be confirmed) | `observation.test.js`, `document.test.js` |

---|---|---|---|
| M1 | FR-M1-01..03 | [M1 spec file name, Akın] | [file name] |
| M2 | FR-M2-01..07 | `flow1-specialist-linking.spec.js` | [file name] |
| M3 | FR-M3-01..04 | [Flow 2 spec file name, Yağmur] | [file name] |
| M4 | FR-M4-01..05 | [Flow 2 spec file name, Yağmur] | [file name] |
| M5 | FR-M5-01..05 | [Flow 3 / M5 spec file name, Akın] | [file name] |
| M6 | FR-M6-01..05 | [documents spec file name, Yağmur] | [file name] |
| M7 | FR-M7-01..03 | `weekly-statistics.spec.js` (3 tests) | [file name] |
| M8 | FR-M8-01..08 | [Flow 3 spec file name, Akın] ("AI-generated" label and source links) | `ai.test.js` (12 tests), `ai-summary.test.js` (19 tests) |
| Extension | FR-EXT-01..03 | `ai-task-suggestions.spec.js` (4 tests) | `ai-suggestions.test.js` |

---

## 6. Change Log

| Date | Change | By |
|---|---|---|
| 2026-10-30 | First version: Added the introduction, functional requirements (M1–M8), non-functional requirements, and critical flows with acceptance criteria. | yagmurtekinarslan |
| 2026-12-20 | Final version: added optional extension requirements (AI task suggestions, recurring tasks, parent approval, notifications, edit history, per-document sharing, monthly calendar view); FR-M6-02..04 and FR-M8-08 as implemented (specialists see only documents shared with them; feedback is open to parents and linked specialists), NFR-05 and NFR-06, verification and traceability section with branch coverage; fixed section numbering. | G3 |