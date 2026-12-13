
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');
const request = require('supertest');

// Never run seed.js against the application's real database.
const testDir = fs.mkdtempSync(
  path.join(os.tmpdir(), 'g3-89-seed-')
);
const testDbPath = path.join(testDir, 'seed-test.db');

process.env.DB_PATH = testDbPath;
process.env.JWT_SECRET = 'g3-89-seed-test-secret';

let db;
let app;
let parentToken;
let denizId;
let keremId;

beforeAll(async () => {
  const backendDir = path.join(__dirname, '..');
  const seedPath = path.join(backendDir, 'src', 'seed.js');

  // Execute the actual seed script ONLY on the temporary DB.
  const seedResult = spawnSync(process.execPath, [seedPath], {
    cwd: backendDir,
    env: {
      ...process.env,
      DB_PATH: testDbPath
    },
    encoding: 'utf8'
  });

  if (
    seedResult.error ||
    seedResult.status !== 0 ||
    /Error during database seeding/.test(
      seedResult.stdout + seedResult.stderr
    )
  ) {
    throw new Error(
      'Seed failed:\n' +
      (seedResult.stderr || seedResult.stdout)
    );
  }

  db = require('../src/db');
  app = require('../src/app');

  const deniz = db.prepare(
    'SELECT id FROM users WHERE email = ?'
  ).get('child@example.com');

  const kerem = db.prepare(
    'SELECT id FROM users WHERE email = ?'
  ).get('child2@example.com');

  expect(deniz).toBeDefined();
  expect(kerem).toBeDefined();

  denizId = deniz.id;
  keremId = kerem.id;

  const login = await request(app)
    .post('/api/auth/login')
    .send({
      email: 'parent@example.com',
      password: 'test'
    });

  expect(login.status).toBe(200);
  parentToken = login.body.token;
});

afterAll(() => {
  if (db) db.close();
  fs.rmSync(testDir, { recursive: true, force: true });
});

function getStatistics(childId, week) {
  return request(app)
    .get(`/api/analytics/${childId}`)
    .query({ week })
    .set('Authorization', `Bearer ${parentToken}`);
}

describe('G3-89 - M7 Statistics with actual seed data', () => {

  test('Deniz: seed tasks produce 50% completion', async () => {
    // Verify the known seed records are actually present.
    const tasks = db.prepare(`
      SELECT title, area, status
      FROM tasks
      WHERE child_id = ?
        AND due_date BETWEEN ? AND ?
      ORDER BY due_date
    `).all(denizId, '2026-11-16', '2026-11-22');

    expect(tasks).toEqual([
      {
        title: '15 dakika sesli okuma',
        area: 'language',
        status: 'completed'
      },
      {
        title: '5 dakika nefes egzersizi',
        area: 'social-emotional',
        status: 'pending'
      }
    ]);

    const response = await getStatistics(
      denizId, '2026-11-18'
    );

    expect(response.status).toBe(200);

    expect(response.body).toMatchObject({
      childId: denizId,
      weekStart: '2026-11-16',
      weekEnd: '2026-11-22',
      totalTasks: 2,
      completedTasks: 1,
      completionRate: 50
    });

    expect(response.body.byArea.language).toEqual({
      total: 1,
      completed: 1,
      completionRate: 100
    });

    expect(response.body.byArea['social-emotional']).toEqual({
      total: 1,
      completed: 0,
      completionRate: 0
    });
  });

  test('Kerem: seed task produces 100% completion', async () => {
    const tasks = db.prepare(`
      SELECT title, area, status
      FROM tasks
      WHERE child_id = ?
        AND due_date BETWEEN ? AND ?
    `).all(keremId, '2026-11-09', '2026-11-15');

    expect(tasks).toEqual([
      {
        title: 'Kısa hikâyeyi sesli anlat',
        area: 'language',
        status: 'completed'
      }
    ]);

    const response = await getStatistics(
      keremId, '2026-11-13'
    );

    expect(response.status).toBe(200);

    expect(response.body).toMatchObject({
      childId: keremId,
      weekStart: '2026-11-09',
      weekEnd: '2026-11-15',
      totalTasks: 1,
      completedTasks: 1,
      completionRate: 100
    });
  });

});
