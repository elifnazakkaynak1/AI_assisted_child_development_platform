// G3-92 / G3-93: Haftalık AI özeti ve geri bildirim testleri (FR-M8-01..08, Flow 3)
const path = require('path');
const os = require('os');
const bcrypt = require('bcryptjs');
const request = require('supertest');

// db.js ve app.js yüklenmeden ÖNCE ayarlanmalı: testler geçici bir veritabanı kullanır
process.env.DB_PATH = path.join(os.tmpdir(), `ai_summary_${process.pid}.db`);
process.env.JWT_SECRET = 'test-secret';
process.env.AI_MODE = 'mock';

const db = require('../src/db');
const app = require('../src/app');

const WEEK = '?from=2026-12-07&to=2026-12-13';
const ids = {};
const tokens = {};

const addUser = (key, name, email, role, type = null) => {
  const hash = bcrypt.hashSync('pw', 4);
  ids[key] = Number(
    db
      .prepare('INSERT INTO users (name, email, password_hash, role, type) VALUES (?, ?, ?, ?, ?)')
      .run(name, email, hash, role, type).lastInsertRowid
  );
};

const login = async (email) =>
  (await request(app).post('/api/auth/login').send({ email, password: 'pw' })).body.token;

beforeAll(async () => {
  addUser('parent', 'Veli', 'parent@t.com', 'parent');
  addUser('otherParent', 'Baska Veli', 'other@t.com', 'parent');
  addUser('specialist', 'Uzman', 'spec@t.com', 'specialist', 'teacher');
  addUser('stranger', 'Bagli Olmayan Uzman', 'stranger@t.com', 'specialist', 'psychologist');
  addUser('child', 'Cocuk', 'child@t.com', 'child');
  addUser('otherChild', 'Baska Cocuk', 'otherchild@t.com', 'child');

  const link = db.prepare('INSERT INTO relations VALUES (?, ?, ?)');
  link.run(ids.child, ids.parent, 'parent');
  link.run(ids.otherChild, ids.otherParent, 'parent');
  link.run(ids.child, ids.specialist, 'specialist');

  // Hafta içi: 1 etkinlik, 1 görev, 1 gözlem. Hafta dışı ve başka çocuğa ait kayıtlar da var.
  db.prepare(
    'INSERT INTO events (child_id, title, event_date, start_time, end_time, created_by) VALUES (?, ?, ?, ?, ?, ?)'
  ).run(ids.child, 'Konusma terapisi', '2026-12-08', '10:00', '11:00', ids.parent);
  db.prepare(
    'INSERT INTO tasks (child_id, assigned_by, title, area, due_date, status) VALUES (?, ?, ?, ?, ?, ?)'
  ).run(ids.child, ids.specialist, 'Okuma', 'language', '2026-12-09', 'completed');

  const addObs = db.prepare(
    'INSERT INTO observations (child_id, specialist_id, observation_date, content, is_edited) VALUES (?, ?, ?, ?, ?)'
  );
  addObs.run(ids.child, ids.specialist, '2026-12-10', 'Derste dikkati dagildi.', 1);
  addObs.run(ids.child, ids.specialist, '2026-12-20', 'Hafta disi gozlem', 0);
  addObs.run(ids.otherChild, ids.specialist, '2026-12-10', 'BASKA COCUK GOZLEMI', 0);

  tokens.parent = await login('parent@t.com');
  tokens.otherParent = await login('other@t.com');
  tokens.specialist = await login('spec@t.com');
  tokens.stranger = await login('stranger@t.com');
  tokens.child = await login('child@t.com');
});

afterAll(() => db.close());

const summary = (who, childId, query = WEEK) =>
  request(app)
    .post(`/api/children/${childId}/ai-summary${query}`)
    .set('Authorization', `Bearer ${tokens[who]}`);

const feedback = (who, childId, body) =>
  request(app)
    .post(`/api/children/${childId}/ai-summary/feedback`)
    .set('Authorization', `Bearer ${tokens[who]}`)
    .send(body);

describe('POST /api/children/:childId/ai-summary', () => {
  test('veli: AI-generated etiketi ve kaynak kayitlar doner', async () => {
    const res = await summary('parent', ids.child);
    expect(res.status).toBe(200);
    expect(res.body.generated).toBe(true);
    expect(res.body.label).toBe('AI-generated');
    expect(res.body.role).toBe('parent');
    expect(res.body.sources).toEqual(['event-1', 'task-1', 'observation-1']);
  });

  test('uzman: ayni kayitlar, ama rol specialist', async () => {
    const res = await summary('specialist', ids.child);
    expect(res.status).toBe(200);
    expect(res.body.role).toBe('specialist');
    expect(res.body.sources).toEqual(['event-1', 'task-1', 'observation-1']);
  });

  test('farkli roller icin yapay zekaya farkli prompt gider', async () => {
    process.env.AI_MODE = 'gemini';
    process.env.GEMINI_API_KEY = 'test-key';
    process.env.GEMINI_MODEL = 'test-model';
    const prompts = {};
    global.fetch = async (url, options) => {
      prompts.last = JSON.parse(options.body).contents[0].parts[0].text;
      return { ok: true, json: async () => ({ candidates: [{ content: { parts: [{ text: 'ok' }] } }] }) };
    };

    await summary('parent', ids.child);
    prompts.parent = prompts.last;
    await summary('specialist', ids.child);
    prompts.specialist = prompts.last;
    process.env.AI_MODE = 'mock';

    expect(prompts.parent).not.toBe(prompts.specialist);
  });

  test('yetkisiz kayitlar yapay zekaya gonderilmez', async () => {
    process.env.AI_MODE = 'gemini';
    process.env.GEMINI_API_KEY = 'test-key';
    process.env.GEMINI_MODEL = 'test-model';
    let sent = '';
    global.fetch = async (url, options) => {
      sent = JSON.parse(options.body).contents[0].parts[0].text;
      return { ok: true, json: async () => ({ candidates: [{ content: { parts: [{ text: 'ok' }] } }] }) };
    };

    const res = await summary('parent', ids.child);
    process.env.AI_MODE = 'mock';

    expect(res.status).toBe(200);
    expect(sent).toContain('Derste dikkati');
    expect(sent).toContain('"edited":true');
    expect(sent).not.toContain('BASKA COCUK');   // baska cocugun gozlemi
    expect(sent).not.toContain('Hafta disi');    // secilen hafta disindaki kayit
    expect(sent).not.toContain('@t.com');        // e-posta adresleri
    expect(sent).not.toContain('specialist_id'); // gereksiz alanlar
  });

  test('Gemini hata verirse 502 doner ve ayrinti sizdirmaz', async () => {
    process.env.AI_MODE = 'gemini';
    process.env.GEMINI_API_KEY = 'test-key';
    process.env.GEMINI_MODEL = 'test-model';
    global.fetch = async () => ({ ok: false, status: 503, text: async () => 'secret upstream detail' });
    const logSpy = jest.spyOn(console, 'error').mockImplementation(() => {});

    const res = await summary('parent', ids.child);
    process.env.AI_MODE = 'mock';
    logSpy.mockRestore();

    expect(res.status).toBe(502);
    expect(JSON.stringify(res.body)).not.toContain('secret upstream detail');
  });

  test('kayit olmayan haftada yapay zekaya gidilmez', async () => {
    const res = await summary('parent', ids.child, '?from=2025-01-06&to=2025-01-12');
    expect(res.status).toBe(200);
    expect(res.body.generated).toBe(false);
    expect(res.body.sources).toEqual([]);
  });

  test('gecersiz tarih 400 doner', async () => {
    expect((await summary('parent', ids.child, '?from=abc&to=2026-12-13')).status).toBe(400);
    expect((await summary('parent', ids.child, '?from=2026-12-14&to=2026-12-07')).status).toBe(400);
  });

  test('cocuk rolu 403 alir', async () => {
    expect((await summary('child', ids.child)).status).toBe(403);
  });

  test('bagli olmayan uzman 403 alir', async () => {
    expect((await summary('stranger', ids.child)).status).toBe(403);
  });

  test('baska cocugun velisi 403 alir', async () => {
    expect((await summary('otherParent', ids.child)).status).toBe(403);
  });

  test('token yoksa 401 doner', async () => {
    const res = await request(app).post(`/api/children/${ids.child}/ai-summary${WEEK}`);
    expect(res.status).toBe(401);
  });
});

describe('POST /api/children/:childId/ai-summary/feedback', () => {
  const good = { rating: 'helpful', from: '2026-12-07', to: '2026-12-13' };

  test('veli geri bildirimi kaydedilir', async () => {
    const res = await feedback('parent', ids.child, good);
    expect(res.status).toBe(200);
    expect(res.body.saved).toBe(true);

    const row = db.prepare('SELECT * FROM ai_feedback WHERE user_id = ?').get(ids.parent);
    expect(row.rating).toBe('helpful');
    expect(row.role).toBe('parent');
    expect(row.child_id).toBe(ids.child);
  });

  test('uzman geri bildirimi kaydedilir', async () => {
    const res = await feedback('specialist', ids.child, { ...good, rating: 'incorrect' });
    expect(res.status).toBe(200);
    const row = db.prepare('SELECT role, rating FROM ai_feedback WHERE user_id = ?').get(ids.specialist);
    expect(row).toEqual({ role: 'specialist', rating: 'incorrect' });
  });

  test('ayni kullanici ayni hafta tekrar oy verirse kayit guncellenir', async () => {
    await feedback('parent', ids.child, { ...good, rating: 'incorrect' });
    const rows = db.prepare('SELECT rating FROM ai_feedback WHERE user_id = ?').all(ids.parent);
    expect(rows).toEqual([{ rating: 'incorrect' }]);
  });

  test('farkli hafta yeni kayit olusturur', async () => {
    await feedback('parent', ids.child, { rating: 'helpful', from: '2026-12-14', to: '2026-12-20' });
    const count = db.prepare('SELECT COUNT(*) AS n FROM ai_feedback WHERE user_id = ?').get(ids.parent).n;
    expect(count).toBe(2);
  });

  test('gecersiz rating 400 doner', async () => {
    expect((await feedback('parent', ids.child, { ...good, rating: 'great' })).status).toBe(400);
    expect((await feedback('parent', ids.child, { from: good.from, to: good.to })).status).toBe(400);
  });

  test('gecersiz tarih 400 doner', async () => {
    expect((await feedback('parent', ids.child, { ...good, from: 'abc' })).status).toBe(400);
    expect((await feedback('parent', ids.child, { ...good, from: '2026-12-14', to: '2026-12-07' })).status).toBe(400);
  });

  test('bagli olmayan uzman, baska veli ve cocuk 403 alir', async () => {
    expect((await feedback('stranger', ids.child, good)).status).toBe(403);
    expect((await feedback('otherParent', ids.child, good)).status).toBe(403);
    expect((await feedback('child', ids.child, good)).status).toBe(403);
  });

  test('token yoksa 401 doner', async () => {
    const res = await request(app).post(`/api/children/${ids.child}/ai-summary/feedback`).send(good);
    expect(res.status).toBe(401);
  });
});
