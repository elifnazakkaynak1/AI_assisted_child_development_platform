const fs = require('fs');
const os = require('os');
const path = require('path');
const bcrypt = require('bcryptjs');
const request = require('supertest');

const testDir = fs.mkdtempSync(path.join(os.tmpdir(), 'g3-72-notifications-'));
process.env.DB_PATH = path.join(testDir, 'test.db');
process.env.JWT_SECRET = 'g3-72-notifications-test';

const db = require('../src/db');
const app = require('../src/app');
const password = 'Test1234!';
const passwordHash = bcrypt.hashSync(password, 4);
const users = {};
const tokens = {};

beforeAll(async () => {
  const insert = db.prepare('INSERT INTO users (name, email, password_hash, role, type) VALUES (?, ?, ?, ?, ?)');
  for (const [name, role] of [
    ['parent', 'parent'], ['otherParent', 'parent'],
    ['specialist', 'specialist'], ['child', 'child'], ['otherChild', 'child']
  ]) {
    const email = `${name}@notifications.test`.toLowerCase();
    users[name] = Number(insert.run(name, email, passwordHash, role, role === 'specialist' ? 'teacher' : null).lastInsertRowid);
    const login = await request(app).post('/api/auth/login').send({ email, password });
    expect(login.status).toBe(200);
    tokens[name] = login.body.token;
  }
  const link = db.prepare('INSERT INTO relations (child_id, related_user_id, relation_type) VALUES (?, ?, ?)');
  link.run(users.child, users.parent, 'parent');
  link.run(users.child, users.otherParent, 'parent');
  link.run(users.child, users.specialist, 'specialist');
  link.run(users.otherChild, users.otherParent, 'parent');
});

beforeEach(() => db.prepare('DELETE FROM tasks').run());
afterAll(() => {
  db.close();
  fs.rmSync(testDir, { recursive: true, force: true });
});

const headers = user => ({ Authorization: `Bearer ${tokens[user]}` });
const date = offset => db.prepare("SELECT date('now', 'localtime', ?) AS value").get(`${offset} days`).value;
const list = async user => {
  const response = await request(app).get('/api/notifications').set(headers(user));
  expect(response.status).toBe(200);
  return response.body;
};

async function assign(user, title, dueDate, extra = {}, child = 'child') {
  const response = await request(app).post(`/api/children/${users[child]}/tasks`)
    .set(headers(user)).send({ title, area: 'academic', dueDate, ...extra });
  expect(response.status).toBe(201);
  return response.body;
}

async function complete(taskId) {
  return request(app).patch(`/api/children/${users.child}/tasks/${taskId}/complete`).set(headers('child'));
}

describe('G3-72 - In-app task notifications', () => {
  test('Child receives new assignments and reminders for today through three days ahead', async () => {
    const today = (await assign('parent', 'Read a book', date(0))).task;
    const near = (await assign('parent', 'Practice writing', date(3))).task;
    const far = (await assign('parent', 'Draw a picture', date(4))).task;
    const past = (await assign('parent', 'Earlier task', date(-1))).task;
    await assign('otherParent', 'Another child task', date(1), {}, 'otherChild');

    const notifications = await list('child');
    expect(notifications.filter(n => n.type === 'task_assigned').map(n => n.taskId).sort()).toEqual(
      [today.task_id, near.task_id, far.task_id, past.task_id].sort()
    );
    expect(notifications.filter(n => n.type === 'due_date_reminder').map(n => n.taskId)).toEqual([today.task_id, near.task_id]);
    expect(await list('child')).toEqual(notifications);
    const other = await list('otherChild');
    expect(other).toHaveLength(2);
    expect(other.every(n => n.taskTitle === 'Another child task')).toBe(true);
    expect(await list('parent')).toEqual([]);
    expect((await request(app).get('/api/notifications')).status).toBe(401);
  });

  test('Completion notifies only its original assigner and removes the pending reminder', async () => {
    const task = (await assign('parent', 'Reading practice', date(1))).task;
    expect((await complete(task.task_id)).status).toBe(200);
    const notifications = await list('parent');
    expect(notifications).toEqual([expect.objectContaining({
      type: 'task_completed', taskId: task.task_id, taskTitle: 'Reading practice', childName: 'child'
    })]);
    expect(await list('otherParent')).toEqual([]);
    expect(await list('specialist')).toEqual([]);
    expect((await list('child')).filter(n => n.type === 'due_date_reminder')).toEqual([]);
    await complete(task.task_id);
    expect(await list('parent')).toEqual(notifications);
  });

  test('Recurring instances are announced individually and approval is required before completing', async () => {
    const assigned = await assign('specialist', 'Daily reading', date(0), {
      recurrence: { days: [1, 2, 3, 4, 5, 6, 7], weeks: 1 },
      requiresParentApproval: true
    });
    expect(assigned.tasks).toHaveLength(7);
    const notifications = await list('child');
    expect(notifications.filter(n => n.type === 'task_assigned')).toHaveLength(7);
    expect(notifications.filter(n => n.type === 'due_date_reminder')).toHaveLength(4);

    const taskId = assigned.tasks[0].task_id;
    const submitted = await complete(taskId);
    expect(submitted.body.task.status).toBe('waiting_for_parent_approval');
    expect(await list('specialist')).toEqual([]);

    const approved = await request(app).patch(`/api/children/${users.child}/tasks/${taskId}/approval`)
      .set(headers('parent')).send({ decision: 'approve' });
    expect(approved.body.task.status).toBe('completed');
    expect(await list('specialist')).toEqual([expect.objectContaining({ type: 'task_completed', taskId })]);
    expect(await list('parent')).toEqual([]);

    db.prepare('DELETE FROM relations WHERE child_id = ? AND related_user_id = ?').run(users.child, users.specialist);
    expect(await list('specialist')).toEqual([]);
  });
});
