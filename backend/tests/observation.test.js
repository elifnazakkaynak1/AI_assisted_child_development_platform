const fs = require('fs');
const os = require('os');
const path = require('path');
const bcrypt = require('bcryptjs');
const request = require('supertest');

// Her test dosyası kendi geçici SQLite veritabanını kullanır; gerçek app.db korunur.
const testDir = fs.mkdtempSync(path.join(os.tmpdir(), 'observations_test_'));
process.env.DB_PATH = path.join(testDir, 'test.db');
process.env.JWT_SECRET = 'test_secret_key_for_jest';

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

const observationBody = {
  date: '2026-11-15',
  content: 'Okuma etkinligi sirasinda dikkat suresi artti ve yonergeleri takip etti.'
};

let childId;
let specialistId;
let parentToken;
let specialistToken;
let otherSpecialistToken;
let unlinkedSpecialistToken;
let childToken;

beforeAll(async () => {
  const parentId = createUser('Parent', 'm5-parent@test.local', 'parent');
  specialistId = createUser('Linked Teacher', 'm5-teacher@test.local', 'specialist', 'teacher');
  const otherSpecialistId = createUser('Linked Psychologist', 'm5-psych@test.local', 'specialist', 'psychologist');
  createUser('Unlinked Specialist', 'm5-unlinked@test.local', 'specialist', 'teacher');
  childId = createUser('Child', 'm5-child@test.local', 'child');

  linkChild(childId, parentId, 'parent');
  linkChild(childId, specialistId, 'specialist');
  linkChild(childId, otherSpecialistId, 'specialist');

  [
    parentToken,
    specialistToken,
    otherSpecialistToken,
    unlinkedSpecialistToken,
    childToken
  ] = await Promise.all([
    getToken('m5-parent@test.local'),
    getToken('m5-teacher@test.local'),
    getToken('m5-psych@test.local'),
    getToken('m5-unlinked@test.local'),
    getToken('m5-child@test.local')
  ]);
});

beforeEach(() => {
  db.prepare('DELETE FROM observations').run();
});

afterAll(() => {
  db.close();
  fs.rmSync(testDir, { recursive: true, force: true });
});

describe('M5 - Observation Tests (FR-M5-01..05)', () => {
  test('Uzman tarihli gozlem ekler; uzman ve ebeveyn listede gorur (FR-M5-01, FR-M5-02)', async () => {
    const created = await request(app)
      .post(`/api/children/${childId}/observations`)
      .set('Authorization', `Bearer ${specialistToken}`)
      .send(observationBody);

    expect(created.status).toBe(201);
    expect(created.body).toMatchObject({
      child_id: childId,
      specialist_id: specialistId,
      observation_date: observationBody.date,
      content: observationBody.content,
      is_edited: 0
    });

    const specialistList = await request(app)
      .get(`/api/children/${childId}/observations`)
      .set('Authorization', `Bearer ${specialistToken}`);

    expect(specialistList.status).toBe(200);
    expect(specialistList.body).toHaveLength(1);
    expect(specialistList.body[0].id).toBe(created.body.id);

    const parentList = await request(app)
      .get(`/api/children/${childId}/observations`)
      .set('Authorization', `Bearer ${parentToken}`);

    expect(parentList.status).toBe(200);
    expect(parentList.body).toHaveLength(1);
    expect(parentList.body[0].content).toBe(observationBody.content);
  });

  test('Uzman kendi gozlemini duzenleyince is_edited=1 (edited) olur (FR-M5-03, FR-M5-04)', async () => {
    const created = await request(app)
      .post(`/api/children/${childId}/observations`)
      .set('Authorization', `Bearer ${specialistToken}`)
      .send(observationBody);

    expect(created.status).toBe(201);
    const observationId = created.body.id;

    const updated = await request(app)
      .put(`/api/observations/${observationId}`)
      .set('Authorization', `Bearer ${specialistToken}`)
      .send({
        date: '2026-11-16',
        content: 'Guncellenmis gozlem icerigi.'
      });

    expect(updated.status).toBe(200);
    expect(updated.body).toMatchObject({
      id: observationId,
      observation_date: '2026-11-16',
      content: 'Guncellenmis gozlem icerigi.',
      is_edited: 1
    });

    // Baska bir bagli uzman ayni gozlemi duzenleyemez (403)
    const forbiddenEdit = await request(app)
      .put(`/api/observations/${observationId}`)
      .set('Authorization', `Bearer ${otherSpecialistToken}`)
      .send({ content: 'Yetkisiz duzenleme denemesi' });

    expect(forbiddenEdit.status).toBe(403);
  });

  test('Cocuk gozlemlere erisemez ve ekleyemez (403) (FR-M5-05)', async () => {
    await request(app)
      .post(`/api/children/${childId}/observations`)
      .set('Authorization', `Bearer ${specialistToken}`)
      .send(observationBody);

    const getRes = await request(app)
      .get(`/api/children/${childId}/observations`)
      .set('Authorization', `Bearer ${childToken}`);

    const postRes = await request(app)
      .post(`/api/children/${childId}/observations`)
      .set('Authorization', `Bearer ${childToken}`)
      .send(observationBody);

    expect(getRes.status).toBe(403);
    expect(getRes.body).toHaveProperty('error');
    expect(postRes.status).toBe(403);
    expect(postRes.body).toHaveProperty('error');
  });

  test('Bagli olmayan uzman 403 alir (FR-M2-06, FR-M5-01..03)', async () => {
    const created = await request(app)
      .post(`/api/children/${childId}/observations`)
      .set('Authorization', `Bearer ${specialistToken}`)
      .send(observationBody);

    const getRes = await request(app)
      .get(`/api/children/${childId}/observations`)
      .set('Authorization', `Bearer ${unlinkedSpecialistToken}`);

    const postRes = await request(app)
      .post(`/api/children/${childId}/observations`)
      .set('Authorization', `Bearer ${unlinkedSpecialistToken}`)
      .send(observationBody);

    const putRes = await request(app)
      .put(`/api/observations/${created.body.id}`)
      .set('Authorization', `Bearer ${unlinkedSpecialistToken}`)
      .send({ content: 'Bagli olmayan uzman duzenleme denemesi' });

    expect(getRes.status).toBe(403);
    expect(postRes.status).toBe(403);
    expect(putRes.status).toBe(403);
  });

  test.each([
    ['date', { content: 'Tarih alani eksik' }],
    ['content', { date: '2026-11-15' }],
    ['bos content', { date: '2026-11-15', content: '   ' }],
    ['gecersiz date formati', { date: '15.11.2026', content: 'Yanlis tarih formati' }]
  ])('Eksik veya gecersiz %s ile gozlem ekleme 400 doner', async (_case, body) => {
    const response = await request(app)
      .post(`/api/children/${childId}/observations`)
      .set('Authorization', `Bearer ${specialistToken}`)
      .send(body);

    expect(response.status).toBe(400);
    expect(response.body).toHaveProperty('error');
  });

  test('Duzenlemede eksik veya bos icerik ile 400 doner', async () => {
    const created = await request(app)
      .post(`/api/children/${childId}/observations`)
      .set('Authorization', `Bearer ${specialistToken}`)
      .send(observationBody);

    const response = await request(app)
      .put(`/api/observations/${created.body.id}`)
      .set('Authorization', `Bearer ${specialistToken}`)
      .send({ content: '   ' });

    expect(response.status).toBe(400);
    expect(response.body).toHaveProperty('error');
  });
});

