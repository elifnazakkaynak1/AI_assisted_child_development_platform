const fs = require('fs');
const os = require('os');
const path = require('path');
const bcrypt = require('bcryptjs');
const request = require('supertest');

// Testler gecici veritabaninda calisir; gercek app.db korunur.
const testDir = fs.mkdtempSync(
  path.join(os.tmpdir(), 'g3-89-statistics-')
);

process.env.DB_PATH = path.join(testDir, 'test.db');
process.env.JWT_SECRET = 'g3-89-jest-test-secret';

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

function linkChild(childId, userId) {
  db.prepare(`
    INSERT INTO relations (child_id, related_user_id, relation_type)
    VALUES (?, ?, 'parent')
  `).run(childId, userId);
}

async function getToken(email) {
  const response = await request(app)
    .post('/api/auth/login')
    .send({ email, password });

  expect(response.status).toBe(200);
  return response.body.token;
}

let parentId;
let otherParentId;
let childId;
let otherChildId;

let parentToken;
let otherParentToken;
let specialistToken;
let childToken;

function addTask({
  child = childId,
  assignedBy = parentId,
  area = 'academic',
  dueDate = '2026-11-10',
  status = 'pending',
  completedAt = null
} = {}) {
  db.prepare(`
    INSERT INTO tasks (
      child_id, assigned_by, title, area,
      due_date, status, completed_at
    )
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `).run(
    child,
    assignedBy,
    'Test task',
    area,
    dueDate,
    status,
    completedAt
  );
}

function getStatistics(token, child = childId, week = '2026-11-10') {
  return request(app)
    .get(`/api/analytics/${child}`)
    .query({ week })
    .set('Authorization', `Bearer ${token}`);
}

beforeAll(async () => {
  parentId = createUser(
    'Parent', 'm7-parent@test.local', 'parent'
  );

  otherParentId = createUser(
    'Other Parent', 'm7-other-parent@test.local', 'parent'
  );

  childId = createUser(
    'Child', 'm7-child@test.local', 'child'
  );

  otherChildId = createUser(
    'Other Child', 'm7-other-child@test.local', 'child'
  );

  createUser(
    'Specialist', 'm7-specialist@test.local', 'specialist', 'teacher'
  );

  linkChild(childId, parentId);
  linkChild(otherChildId, otherParentId);

  [
    parentToken,
    otherParentToken,
    specialistToken,
    childToken
  ] = await Promise.all([
    getToken('m7-parent@test.local'),
    getToken('m7-other-parent@test.local'),
    getToken('m7-specialist@test.local'),
    getToken('m7-child@test.local')
  ]);
});

beforeEach(() => {
  db.prepare('DELETE FROM tasks').run();
});

afterAll(() => {
  db.close();
  fs.rmSync(testDir, { recursive: true, force: true });
});

describe('G3-89 - M7 Weekly Statistics (FR-M7-01..03)', () => {

  test('Calculates overall and development-area completion rates', async () => {
    addTask({ area: 'academic', dueDate: '2026-11-09' });
    addTask({ area: 'academic', status: 'completed' });
    addTask({ area: 'language', status: 'completed' });
    addTask({ area: 'social-emotional', dueDate: '2026-11-15' });

    // Outside selected week
    addTask({
      area: 'motor',
      dueDate: '2026-11-08',
      status: 'completed'
    });

    // Another child's tasks must not affect the result
    addTask({
      child: otherChildId,
      assignedBy: otherParentId,
      status: 'completed'
    });

    const response = await getStatistics(parentToken);

    expect(response.status).toBe(200);

    expect(response.body).toMatchObject({
      childId,
      weekStart: '2026-11-09',
      weekEnd: '2026-11-15',
      totalTasks: 4,
      completedTasks: 2,
      completionRate: 50
    });

    expect(response.body.byArea).toMatchObject({
      academic: {
        total: 2,
        completed: 1,
        completionRate: 50
      },
      language: {
        total: 1,
        completed: 1,
        completionRate: 100
      },
      motor: {
        total: 0,
        completed: 0,
        completionRate: 0
      },
      'social-emotional': {
        total: 1,
        completed: 0,
        completionRate: 0
      },
      'self-care': {
        total: 0,
        completed: 0,
        completionRate: 0
      }
    });
  });

  test('Uses due_date, not completed_at, to select weekly tasks', async () => {
    addTask({
      area: 'motor',
      dueDate: '2026-11-10',
      status: 'completed',
      completedAt: '2026-11-20'
    });

    addTask({
      area: 'language',
      dueDate: '2026-11-18',
      status: 'completed',
      completedAt: '2026-11-10'
    });

    const response = await getStatistics(parentToken);

    expect(response.status).toBe(200);
    expect(response.body.totalTasks).toBe(1);
    expect(response.body.completedTasks).toBe(1);
    expect(response.body.completionRate).toBe(100);
    expect(response.body.byArea.motor.total).toBe(1);
    expect(response.body.byArea.language.total).toBe(0);
  });

  test('Returns zero rates when the selected week has no tasks', async () => {
    const response = await getStatistics(
      parentToken, childId, '2035-01-10'
    );

    expect(response.status).toBe(200);
    expect(response.body.totalTasks).toBe(0);
    expect(response.body.completedTasks).toBe(0);
    expect(response.body.completionRate).toBe(0);

    for (const area of Object.values(response.body.byArea)) {
      expect(area).toEqual({
        total: 0,
        completed: 0,
        completionRate: 0
      });
    }
  });

  test('Calculates Monday-Sunday correctly across years', async () => {
    addTask({
      dueDate: '2026-12-28',
      status: 'completed'
    });

    addTask({
      dueDate: '2027-01-03'
    });

    const response = await getStatistics(
      parentToken, childId, '2027-01-01'
    );

    expect(response.status).toBe(200);
    expect(response.body.weekStart).toBe('2026-12-28');
    expect(response.body.weekEnd).toBe('2027-01-03');
    expect(response.body.totalTasks).toBe(2);
    expect(response.body.completionRate).toBe(50);
  });

  test.each([
    '2026-02-30',
    '2026-13-01',
    'invalid',
    '10.11.2026'
  ])('Returns HTTP 400 for invalid week: %s', async (week) => {
    const response = await getStatistics(
      parentToken, childId, week
    );

    expect(response.status).toBe(400);
  });

  test('Returns HTTP 400 when week is missing', async () => {
    const response = await request(app)
      .get(`/api/analytics/${childId}`)
      .set('Authorization', `Bearer ${parentToken}`);

    expect(response.status).toBe(400);
  });

  test('Rejects Specialist and Child roles with HTTP 403', async () => {
    const specialistResponse = await getStatistics(specialistToken);
    const childResponse = await getStatistics(childToken);

    expect(specialistResponse.status).toBe(403);
    expect(childResponse.status).toBe(403);
  });

  test('Rejects a Parent accessing an unrelated child', async () => {
    const response = await getStatistics(otherParentToken);

    expect(response.status).toBe(403);
  });

  test('Rejects requests without authentication', async () => {
    const response = await request(app)
      .get(`/api/analytics/${childId}`)
      .query({ week: '2026-11-10' });

    expect(response.status).toBe(401);
  });

});
