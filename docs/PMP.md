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
| Sprint 3 | 9, 10| Development of M5-M8, PMP-4|
| Sprint 4 | 11, 12| End-to-end test for each of M1-M8 and 3 critical flows| Final versions of SRS and SDD| Release v0.2 and v1.0, final |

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
| M7 | Weekly statistics | [Done / In progress / Not started] (1/4 tasks) |
| M8 | Role-based AI summary | In progress (2/8 tasks). Real AI provider integration (Gemini) and role prompts with safety rules are implemented and in review (G3-90, G3-91); weekly summary API, summary page and summary feedback remain |

**Changes to the plan (if any):**

- **Schedule:** M5–M8 development was not finished in this sprint. The remaining work moves to a new sprint (7–20 December). Plan for that sprint: M5–M8 completed and release v0.2 tagged by 13 December, with PMP-5; SRS and SDD updated and release v1.0 tagged by 20 December, with PMP-6. The sprint plan in PMP-2 has been updated accordingly.
- **Owners:** Owners for M5–M8 were assigned at the end of this sprint: M5 Akın, M6 and M7 Livaze Yağmur, M8 Elifnaz.
- **AI provider:** The Gemini API was chosen as the AI provider because GitHub Models is no longer available. Access stays in a single backend module with a mandatory mock mode, so tests and CI never call the real service.
- **Testing:** End-to-end test tasks were added to Jira: one for each of the three critical flows (specialist linking and access control; schedule and task completion; specialist observation and AI summary) and one each for M6 and M7. M1 already has an end-to-end test, and the flows cover M2, M3, M4, M5 and M8.
- **Follow-ups:** Design document update (relations table, `childId` in request body/query), and removing the duplicated table definitions between `db.js` and `seed.js`.

---

## PMP-5 – Progress Review: v0.2

### Epic status
| Epic | Status |
| --- | --- |
| PMP-1 – Project, team | Done |
| PMP-2 – Work packages, sprint plan | Done |
| PMP-3 – Progress review v0.1 | Done |
| PMP-4 – Progress review | [Done / In Review] |
| M1–M4 | Done (v0.1) |
| M5 – Specialist entries | [Done / In Review] |
| M6 – Documents | [Done / In Review] |
| M7 – Weekly statistics | [Done / In Review] |
| M8 – Role-based AI summary | [Done / In Review] |

### Jira board
![Sprint 4 board](img/sprint4-board.png)

### Release v0.2
- Tag: v0.2 (M1–M8)
- Backend tests (Jest + Supertest): [N] tests, all passing in CI
- Branch coverage: [X]% (target ≥ 40%)
- End-to-end tests (Playwright): Flow 1 (specialist linking and access control), Flow 2 (schedule and task completion) [done/in progress], Flow 3 (specialist observation and AI summary) [done/in progress]

### M8 notes
- AI provider: Gemini, through a single backend module (`ai.js`) with a mock mode for tests and CI.
- Separate prompts for parent and specialist; safety rules forbid diagnosis, treatment and decisions.
- Only records the requesting user may access are sent to the AI; the child gets 403.
- Output is labelled "AI-generated" and lists its source records; users can mark a summary helpful or incorrect.

### Changes to the plan
- Sprint 4 ran 7–20 Dec; the plan was shifted to fit the schedule.
- GitHub Models was no longer available, so Gemini was chosen.
- End-to-end test tasks were added for the three critical flows and for M6/M7.

### Next steps (v1.0)
- Update SRS and SDD, raise branch coverage to ≥ 60%, add an end-to-end test for each of M1–M8, finalise README and final report (including AI tool declaration).

---

## PMP-6. Retrospective

- What worked well in using Jira:
- What we would do differently: