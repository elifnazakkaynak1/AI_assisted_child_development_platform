# Project Management Plan (PMP)


| Section | Content | Required by |
|---|---|---|
| PMP-1 | Project, Jira setup, team and roles | Week 6 |
| PMP-2 | Work packages (epics) and sprint plan | Week 6 |
| PMP-3 | Progress review: mid-term (v0.1) | Mid-term evaluation (Week 8 / 9) |
| PMP-4 | Progress review: v0.2 | Week 10 |
| PMP-5 | Progress review: final (v1.0) | Final evaluation |
| PMP-6 | Retrospective | Final evaluation |

---

## PMP-1. Project and Team

### Project and Jira Setup

**Project in one sentence:** A web-based decision support platform where parents, specialists and children share one schedule, task list and record of observations, with role-based AI summaries that support human decisions and never make them.  

**Jira project key:** G3  

**Jira board link:** https://elifnazakkaynak1.atlassian.net/jira/software/projects/G3/boards/34?filter=&groupBy=none

### Team and Roles

| Name | Jira / GitHub username | Role |
|---|---|---|
| Elifnaz AKKAYNAK| elifnazakkaynak1| Project Manager, Developer, Tester|
| Livaze Yağmur TEKİNARSLAN| yagmurtekinarslan| Project Manager, Developer, Tester|
| Akın AKCA| akinakca| Project Manager, Developer, Tester|


---

## PMP-2. Plan

### Work Packages (Epics)

| Epic | Owner | Number of tasks | Planned sprint(s) |
|---|---|---|---|
| M1 | Akın AKCA| 8| 2|
| M2 | Elifnaz AKKAYNAK| 7| 2|
| M3 | Livaze Yağmur TEKİNARSLAN| 6| 2|
| M4 | Livaze Yağmur TEKİNARSLAN| 7| 2|
| M5 | Akın AKCA| 6| 3|
| M6 | Livaze Yağmur TEKİNARSLAN| 6| 3|
| M7 | Livaze Yağmur TEKİNARSLAN| 4| 3|
| M8 | Elifnaz AKKAYNAK| 8| 3|

Note: Bonus tasks are not included in number of tasks.

### Sprint Plan

| Sprint | Weeks | Sprint goal | Ends with |
|---|---|---|---|
| Sprint 1 | 4, 5, 6| Incremental development on Github, tracked in Jira, SRS, SDD, PMP-1 and PMP-2| Walking skeleton (v0.0), Week 6 |
| Sprint 2 | 7, 8| Development of M1-M4, PMP-3, PMP-4, first end-to-end test with CI| Release v0.1, mid-term |
| Sprint 3 | 9, 10| Development of M5-M8, PMP-4| M5-M8 continue in Sprint 4 (see PMP-4) |
| Sprint 4 | 11, 12| M5-M8 completed, end-to-end test for each of M1-M8 and 3 critical flows, final versions of SRS and SDD, PMP-5 and PMP-6| Release v0.2 and v1.0, final |

---

## PMP-3. Progress Review: Mid-term (v0.1)

**Jira board screenshot:**  

![Jira board at the end of Sprint 2](img/sprint2-board.png)

| Epic | Planned for this point | Status (Done / In progress / Not started) |
|---|---|---|
| PMP-1 | Project, Jira setup, team and roles | Done |
| PMP-2 | Work packages and sprint plan | Done |
| M1 | Login and roles (JWT, role-based screens, CI and first end-to-end test) – 8 tasks | Done (8/8) |
| M2 | Linking specialists (link/unlink API, access control, pages, tests) – 7 tasks | Done (7/7) |
| M3 | Weekly schedule (events API, weekly view) – 6 tasks | Done (6/6) |
| M4 | Tasks (assign, mark as done, status tracking) – 7 tasks | Done (7/7) |
| M5 | Specialist entries (planned for Sprint 3) | Not started |
| M6 | Documents (planned for Sprint 3) | Not started |
| M7 | Weekly statistics (planned for Sprint 3) | Not started |
| M8 | Role-based AI summary (planned for Sprint 3) | Not started |

All 28 tasks of the v0.1 scope (M1–M4) planned for Sprint 2 were completed and merged into main through reviewed pull requests, together with PMP-2. The Jest + Supertest test setup and the GitHub Actions pipeline (build, backend tests, Playwright end-to-end tests) run on every pull request.

**Changes to the plan (if any):**

- **Data model:** Parent–child and specialist–child links are stored in a single `relations` table (`child_id`, `related_user_id`, `relation_type`) instead of the separate `link` table in the design document. The team agreed on this; the design document will be updated in its next version.
- **Extra endpoint:** A `GET /api/children` endpoint was added in M2 so that parent and specialist screens can list the children they are allowed to see. It was not in the original task list.
- **M5–M8 owners:** Owners for M5–M8 are not assigned yet; they will be decided at Sprint 3 planning. The M5–M8 tasks are created and added to Sprint 3.
- **Follow-ups for the next sprint:** Update the design document (relations table, `childId` in request body/query), and remove the duplicated table definitions between `db.js` and `seed.js`.

---

## PMP-4. Progress Review: v0.2

**Jira board screenshot:**  

![Jira board at the end of Sprint 3](img/sprint3-board.png)

| Epic | Planned for this point | Status (Done / In progress / Not started) |
|---|---|---|
| PMP-1 | Project, Jira setup, team and roles | Done |
| PMP-2 | Work packages and sprint plan | Done |
| PMP-3 | Progress review: mid-term (v0.1) | Done |
| M1–M4 | Release v0.1 (login and roles, linking specialists, weekly schedule, tasks) | Done (28/28 tasks), v0.1 tagged on main |
| M5 | Specialist entries | In progress (0/6 tasks) |
| M6 | Documents | In progress (1/6 tasks) |
| M7 | Weekly statistics | In progress (1/4 tasks) |
| M8 | Role-based AI summary | In progress (2/8 tasks). Real AI provider integration (Gemini) and role prompts with safety rules are implemented and in review (G3-90, G3-91); weekly summary API, summary page and summary feedback remain |

**Changes to the plan (if any):**

- **Schedule:** M5–M8 development was not finished in this sprint. The remaining work moves to a new sprint (7–20 December). Plan for that sprint: M5–M8 completed and release v0.2 tagged by 13 December, with PMP-5; SRS and SDD updated and release v1.0 tagged by 20 December, with PMP-6. The sprint plan in PMP-2 has been updated accordingly.
- **Owners:** Owners for M5–M8 were assigned at the end of this sprint: M5 Akın, M6 and M7 Livaze Yağmur, M8 Elifnaz.
- **AI provider:** The Gemini API was chosen as the AI provider because GitHub Models is no longer available. Access stays in a single backend module with a mandatory mock mode, so tests and CI never call the real service.
- **Testing:** End-to-end test tasks were added to Jira: one for each of the three critical flows (specialist linking and access control; schedule and task completion; specialist observation and AI summary) and one each for M6 and M7. M1 already has an end-to-end test, and the flows cover M2, M3, M4, M5 and M8.
- **Follow-ups:** Design document update (relations table, `childId` in request body/query), and removing the duplicated table definitions between `db.js` and `seed.js`.

---

## PMP-5. Progress Review: Final (v1.0)

**Jira board screenshot:**

![Jira board at the end of Sprint 4](img/sprint4-board.png)

| Epic | Planned for this point | Status (Done / In progress / Not started) |
|---|---|---|
| PMP-1 | Project, Jira setup, team and roles | Done |
| PMP-2 | Work packages and sprint plan | Done |
| PMP-3 | Progress review: mid-term (v0.1) | Done |
| PMP-4 | Progress review: v0.2 | Done |
| M1–M4 | Release v0.1 (login and roles, linking specialists, weekly schedule, tasks) | Done, v0.1 tagged on main |
| M5 | Specialist entries | Done |
| M6 | Documents | Done |
| M7 | Weekly statistics | Done |
| M8 | Role-based AI summary | Done |
| PMP-5 | Progress review: final (v1.0) | Done |
| PMP-6 | Retrospective | Done |

### What was done in Sprint 4 (7–20 December)

- **M5–M8 completed.** Specialist observations with the "edited" mark, document upload, list and download, weekly statistics (grouped by `due_date`), and the role-based AI summary: weekly summary API, summary page, source links, "AI-generated" label and helpful/incorrect feedback.
- **End-to-end tests (Playwright) for every module:** login (M1), Flow 1 (M2), Flow 2 (M3, M4), Flow 3 (M5, M8), documents (M6) and weekly statistics (M7). The suite runs in CI together with the Jest + Supertest backend tests. The AI always runs in mock mode in tests and CI.
- **Branch coverage:** 79.5% for the backend (Jest `--coverage`), above the 60% target; 85.9% statements, 88.9% functions. All 122 Jest tests and all 13 Playwright tests pass. Measured on 20 December on the final main branch; the commands are in the README.
- **Optional extensions (all merged):** monthly calendar view (G3-62), recurring tasks (G3-70), parent approval status (G3-71), due-date reminders and notifications (G3-72), observation edit history (G3-96), per-document sharing (G3-97) and AI task suggestions (G3-98). AI task suggestions are only suggestions: a human converts one into a task or dismisses it.
- **Documents:** SRS and SDD updated to match the final code (relations table, observation, document and feedback tables, all API endpoints, extensions, test traceability); README rewritten and checked by installing the application from a fresh clone.
- **Security clean-up:** an unauthenticated demo AI route was removed.

### Release v1.0

- Tag: v1.0 on main (M1–M8 and the optional extensions listed above).
- The application installs and runs by following the README (backend, frontend, test accounts, mock AI mode).
- Release v0.2 (M1–M8) was the earlier release; v1.0 adds the end-to-end tests for M1–M8, the final SRS/SDD and the extensions.

### Changes to the plan

- Sprint 4 ran 7–20 December; M5–M8 and v0.2 moved from Sprint 3 into Sprint 4 (see PMP-4).
- GitHub Models was no longer available, so the Gemini API was chosen.
- End-to-end test tasks were added for the three critical flows and for M6 and M7.
- Optional extensions were added after the eight required modules were finished.

### Next steps

- Submit the final report (with the AI tool declaration and the demo video link) to WebOnline by 3 January 2027.
- Prepare the presentation and live demo.

---

## PMP-6. Retrospective

- **What worked well in using Jira:**
  - Project management, task tracking and assignment worked very well. Every module had an epic, an owner and small tasks, and we could see how far we had progressed.
  - We could follow each other's work and check the status of connected tasks.
  - Once GitHub was connected, branch names and commit messages with the Jira key linked the code to the tasks.
- **What was difficult:**
  - Connecting GitHub to Jira at the start was hard.
  - When a task had more than one commit, Jira did not always show it as merged, even after the pull request was merged. This confused us a lot.
  - For a while an epic marked as Done was not shown as done, which also caused trouble.
  - At first we did not know how to connect (link) tasks to each other.
- **What we would do differently:**
  - Link related tasks from the beginning and use the Timeline view more actively.
  - Create the tasks in bulk from a CSV file instead of opening them one by one; we saw this in the Project Management course.