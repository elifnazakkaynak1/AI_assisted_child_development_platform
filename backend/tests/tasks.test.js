const fs = require('fs');
const os = require('os');
const path = require('path');
const bcrypt = require('bcryptjs');
const request = require('supertest');

// Testler gecici veritabaninda calisir; gercek app.db korunur.
const testDir = fs.mkdtempSync(path.join(os.tmpdir(), 'g3-69-tasks-'));
process.env.DB_PATH = path.join(testDir, 'test.db');
process.env.JWT_SECRET = 'g3-69-jest-test-secret';

const db = require('../src/db');
const app = require('../src/app');

const password = 'Test1234!';
const passwordHash = bcrypt.hashSync(password, 4);

function createUser(name, email, role, type = null) {
  const result = db.prepare(`
    INSERT INTO users (name, email, password_hash, role, type)
    VALUES (?, ?, ?, ?, ?)
  `).run(name, email, passwordHash, role, type);
  return Number(result.lastInsertRowid);
}

function linkChild(childId, userId, relationType) {
  db.prepare(`
    INSERT INTO relations (child_id, related_user_id, relation_type)
    VALUES (?, ?, ?)
  `).run(childId, userId, relationType);
}

async function getToken(email) {
  const response = await request(app)
    .post('/api/auth/login')
    .send({ email, password });
  expect(response.status).toBe(200);
  return response.body.token;
}

const taskBody = {
  title: 'Matematik tekrari',
  description: 'On soru coz',
  area: 'academic',
  dueDate: '2026-11-25'
};

let childId;
let parentId;
let parentToken;
let childToken;
let otherChildToken;
let unlinkedSpecialistToken;

beforeAll(async () => {
  parentId = createUser('Parent', 'm4-parent@test.local', 'parent');
  createUser('Unlinked Specialist', 'm4-unlinked@test.local', 'specialist', 'teacher');
  childId = createUser('Child', 'm4-child@test.local', 'child');
  createUser('Other Child', 'm4-other-child@test.local', 'child');

  linkChild(childId, parentId, 'parent');

  [parentToken, childToken, otherChildToken, unlinkedSpecialistToken] = await Promise.all([
    getToken('m4-parent@test.local'),
    getToken('m4-child@test.local'),
    getToken('m4-other-child@test.local'),
    getToken('m4-unlinked@test.local')
  ]);
});

beforeEach(() => {
  db.prepare('DELETE FROM tasks').run();
});

afterAll(() => {
  db.close();
  fs.rmSync(testDir, { recursive: true, force: true });
});

describe('G3-69 - M4 Task Tests (FR-M4-01..05)', () => {
  test('Flow 2: Parent atar, Child gorur/tamamlar, Parent completed gorur', async () => {
    const assigned = await request(app)
      .post(`/api/children/${childId}/tasks`)
      .set('Authorization', `Bearer ${parentToken}`)
      .send(taskBody);

    expect(assigned.status).toBe(201);
    expect(assigned.body.task).toMatchObject({
      child_id: childId,
      assigned_by: parentId,
      title: taskBody.title,
      status: 'pending'
    });
    expect(assigned.body.task.recurrence_rule).toBeNull();
    expect(db.prepare('SELECT COUNT(*) AS count FROM tasks').get().count).toBe(1);
    const taskId = assigned.body.task.task_id;

    const childList = await request(app)
      .get(`/api/children/${childId}/tasks`)
      .set('Authorization', `Bearer ${childToken}`);

    expect(childList.status).toBe(200);
    expect(childList.body.map(task => task.task_id)).toContain(taskId);

    const completed = await request(app)
      .patch(`/api/children/${childId}/tasks/${taskId}/complete`)
      .set('Authorization', `Bearer ${childToken}`);

    expect(completed.status).toBe(200);
    expect(completed.body.task.status).toBe('completed');
    expect(completed.body.task.completed_at).toEqual(expect.any(String));

    const parentList = await request(app)
      .get(`/api/children/${childId}/tasks`)
      .set('Authorization', `Bearer ${parentToken}`);

    expect(parentList.status).toBe(200);
    expect(parentList.body).toEqual(expect.arrayContaining([
      expect.objectContaining({
        task_id: taskId,
        status: 'completed',
        completed_at: completed.body.task.completed_at
      })
    ]));
  });

  test('Bagli olmayan Specialist gorev atayamaz ve listeleyemez (403)', async () => {
    const assigned = await request(app)
      .post(`/api/children/${childId}/tasks`)
      .set('Authorization', `Bearer ${unlinkedSpecialistToken}`)
      .send(taskBody);

    const listed = await request(app)
      .get(`/api/children/${childId}/tasks`)
      .set('Authorization', `Bearer ${unlinkedSpecialistToken}`);

    expect(assigned.status).toBe(403);
    expect(listed.status).toBe(403);
  });

  test('Child baska cocugun gorevini tamamlayamaz (403)', async () => {
    const assigned = await request(app)
      .post(`/api/children/${childId}/tasks`)
      .set('Authorization', `Bearer ${parentToken}`)
      .send(taskBody);

    expect(assigned.status).toBe(201);
    const response = await request(app)
      .patch(`/api/children/${childId}/tasks/${assigned.body.task.task_id}/complete`)
      .set('Authorization', `Bearer ${otherChildToken}`);

    expect(response.status).toBe(403);
    expect(db.prepare('SELECT status FROM tasks WHERE task_id = ?')
      .get(assigned.body.task.task_id).status).toBe('pending');
  });

  test.each([
    ['title', { area: 'academic', dueDate: '2026-11-25' }],
    ['area', { title: 'Eksik alan', dueDate: '2026-11-25' }],
    ['dueDate', { title: 'Eksik tarih', area: 'academic' }]
  ])('Eksik %s ile gorev atama 400 doner', async (_field, body) => {
    const response = await request(app)
      .post(`/api/children/${childId}/tasks`)
      .set('Authorization', `Bearer ${parentToken}`)
      .send(body);

    expect(response.status).toBe(400);
    expect(response.body).toHaveProperty('error');
  });

});


test('G3-71: approval required, reject and resubmit, parent-only approval', async () => {
  const url = `/api/children/${childId}/tasks`;
  const assigned = await request(app).post(url).set('Authorization', `Bearer ${parentToken}`).send({...taskBody, requiresParentApproval: true});
  expect(assigned.status).toBe(201);
  const taskUrl = `${url}/${assigned.body.task.task_id}`;
  const complete = () => request(app).patch(`${taskUrl}/complete`).set('Authorization', `Bearer ${childToken}`);
  const review = (decision, token = parentToken) => request(app).patch(`${taskUrl}/approval`).set('Authorization', `Bearer ${token}`).send({decision});
  expect((await review('approve')).status).toBe(409);
  expect((await complete()).body.task).toMatchObject({status: 'waiting_for_parent_approval', completed_at: null});
  expect((await review('approve', childToken)).status).toBe(403);
  expect((await review('approve', unlinkedSpecialistToken)).status).toBe(403);
  expect((await review('reject')).body.task).toMatchObject({status: 'pending', completed_at: null});
  expect((await complete()).body.task.status).toBe('waiting_for_parent_approval');
  const approved = await review('approve');
  expect(approved.body.task.status).toBe('completed');
  expect(approved.body.task.completed_at).toBeTruthy();
  expect((await review('approve')).status).toBe(409);
});


test('G3-70: recurring dates, stored rule, independent approval and M7 statistics', async () => {
  const url = `/api/children/${childId}/tasks`;
  const recurrence = { days: [1, 3], weeks: 2 };
  const body = { ...taskBody, dueDate: '2026-12-28', recurrence, requiresParentApproval: true };
  const assigned = await request(app).post(url)
    .set('Authorization', `Bearer ${parentToken}`).send(body);

  expect(assigned.status).toBe(201);
  expect(assigned.body.createdCount).toBe(4);
  expect(assigned.body.tasks.map(task => task.due_date)).toEqual([
    '2026-12-28', '2026-12-30', '2027-01-04', '2027-01-06'
  ]);
  const listed = await request(app).get(url).set('Authorization', `Bearer ${childToken}`);
  expect(listed.status).toBe(200);
  expect(listed.body).toHaveLength(4);
  for (const task of listed.body) {
    expect(JSON.parse(task.recurrence_rule)).toEqual({
      frequency: 'weekly', startDate: body.dueDate, ...recurrence
    });
    expect(task).toMatchObject({ status: 'pending', requires_parent_approval: 1, child_id: childId, assigned_by: parentId });
  }

  const taskUrl = `${url}/${listed.body[0].task_id}`;
  const submitted = await request(app).patch(`${taskUrl}/complete`)
    .set('Authorization', `Bearer ${childToken}`);
  expect(submitted.body.task.status).toBe('waiting_for_parent_approval');
  const approved = await request(app).patch(`${taskUrl}/approval`)
    .set('Authorization', `Bearer ${parentToken}`).send({ decision: 'approve' });
  expect(approved.body.task.status).toBe('completed');

  const stats = await request(app).get(`/api/analytics/${childId}?week=2026-12-28`)
    .set('Authorization', `Bearer ${parentToken}`);
  expect(stats.status).toBe(200);
  expect(stats.body).toMatchObject({ totalTasks: 2, completedTasks: 1, completionRate: 50 });
  expect(stats.body.byArea.academic).toEqual({ total: 2, completed: 1, completionRate: 50 });

  const nextWeek = await request(app).get(`/api/analytics/${childId}?week=2027-01-04`)
    .set('Authorization', `Bearer ${parentToken}`);
  expect(nextWeek.status).toBe(200);
  expect(nextWeek.body).toMatchObject({ totalTasks: 2, completedTasks: 0, completionRate: 0 });
  expect(db.prepare("SELECT COUNT(*) AS count FROM tasks WHERE status = 'pending'").get().count).toBe(3);
});

test('G3-70: rejects invalid recurrence without creating tasks', async () => {
  for (const recurrence of [{ days: [], weeks: 2 }, { days: [1, 1], weeks: 2 }, { days: [8], weeks: 2 }, { days: [1], weeks: 0 }, { days: [1], weeks: 13 }]) {
    const response = await request(app).post(`/api/children/${childId}/tasks`)
      .set('Authorization', `Bearer ${parentToken}`).send({ ...taskBody, recurrence });
    expect(response.status).toBe(400);
  }
  expect(db.prepare('SELECT COUNT(*) AS count FROM tasks').get().count).toBe(0);
});
