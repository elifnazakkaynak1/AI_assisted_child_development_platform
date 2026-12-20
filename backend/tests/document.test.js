
const fs = require('fs');
const os = require('os');
const path = require('path');
const bcrypt = require('bcryptjs');
const request = require('supertest');

const testDir = fs.mkdtempSync(path.join(os.tmpdir(), 'g3-86-documents-'));
process.env.DB_PATH = path.join(testDir, 'test.db');
process.env.DOCUMENT_UPLOAD_DIR = path.join(testDir, 'uploads');
process.env.JWT_SECRET = 'g3-86-test-secret';

const db = require('../src/db');
const app = require('../src/app');

const uploadsDir = process.env.DOCUMENT_UPLOAD_DIR;
const password = 'Test1234!';
const passwordHash = bcrypt.hashSync(password, 4);

// Valid test files
const pngFile = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9WlWxlkAAAAASUVORK5CYII=',
  'base64'
);
const pdfFile = Buffer.from(
  '%PDF-1.4\n1 0 obj\n<<>>\nendobj\n%%EOF\n'
);

function createUser(name, email, role, type = null) {
  const result = db.prepare(`
    INSERT INTO users (name, email, password_hash, role, type)
    VALUES (?, ?, ?, ?, ?)
  `).run(name, email, passwordHash, role, type);

  return Number(result.lastInsertRowid);
}

function linkChild(childId, userId, relationType = 'parent') {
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

function uploadFile(token, childId, buffer, filename, mimeType) {
  return request(app)
    .post(`/api/documents/${childId}`)
    .set('Authorization', `Bearer ${token}`)
    .attach('file', buffer, {
      filename,
      contentType: mimeType
    });
}

function binaryParser(res, callback) {
  const chunks = [];
  res.on('data', chunk => chunks.push(chunk));
  res.on('end', () => callback(null, Buffer.concat(chunks)));
  res.on('error', callback);
}

let childId;
let otherChildId;
let parentToken;
let childToken;
let unlinkedSpecialistToken;
let unlinkedSpecialistId;
let teacherId;
let psychologistId;
let teacherToken;
let psychologistToken;
let otherParentToken;

beforeAll(async () => {
  const parentId = createUser(
    'Parent', 'm6-parent@test.local', 'parent'
  );

  childId = createUser(
    'Child', 'm6-child@test.local', 'child'
  );

  otherChildId = createUser(
    'Other Child', 'm6-other-child@test.local', 'child'
  );

  unlinkedSpecialistId = createUser(
    'Unlinked Specialist',
    'm6-unlinked@test.local',
    'specialist',
    'teacher'
  );
  teacherId = createUser('Teacher', 'm6-teacher@test.local', 'specialist', 'teacher');
  psychologistId = createUser('Psychologist', 'm6-psychologist@test.local', 'specialist', 'psychologist');
  const otherParentId = createUser('Other Parent', 'm6-other-parent@test.local', 'parent');

  linkChild(childId, parentId);
  linkChild(otherChildId, parentId);
  linkChild(childId, teacherId, 'specialist');
  linkChild(childId, psychologistId, 'specialist');
  linkChild(otherChildId, otherParentId);

  [
    parentToken,
    childToken,
    unlinkedSpecialistToken,
    teacherToken,
    psychologistToken,
    otherParentToken
  ] = await Promise.all([
    getToken('m6-parent@test.local'),
    getToken('m6-child@test.local'),
    getToken('m6-unlinked@test.local'),
    getToken('m6-teacher@test.local'),
    getToken('m6-psychologist@test.local'),
    getToken('m6-other-parent@test.local')
  ]);
});

// Remove only files created in this temporary test database.
afterEach(() => {
  const documents = db.prepare(
    'SELECT stored_name FROM documents'
  ).all();

  for (const doc of documents) {
    fs.rmSync(path.join(uploadsDir, doc.stored_name), {
      force: true
    });
  }

  db.prepare('DELETE FROM document_shares').run();
  db.prepare('DELETE FROM documents').run();
});

afterAll(() => {
  db.close();
  fs.rmSync(testDir, { recursive: true, force: true });
});

describe('G3-86 - M6 Document Tests (FR-M6-01..05)', () => {

  test('Uploads a valid PDF', async () => {
    const response = await uploadFile(
      parentToken, childId,
      pdfFile, 'test.pdf', 'application/pdf'
    );

    expect(response.status).toBe(201);
    expect(response.body).toMatchObject({
      childId,
      originalName: 'test.pdf',
      mimeType: 'application/pdf',
      fileSize: pdfFile.length
    });
  });

  test('Uploads a valid image', async () => {
    const response = await uploadFile(
      parentToken, childId,
      pngFile, 'test.png', 'image/png'
    );

    expect(response.status).toBe(201);
    expect(response.body).toMatchObject({
      childId,
      originalName: 'test.png',
      mimeType: 'image/png',
      fileSize: pngFile.length
    });
  });

  test('Rejects an invalid file type', async () => {
    const response = await uploadFile(
      parentToken, childId,
      Buffer.from('Plain text'),
      'test.txt',
      'text/plain'
    );

    expect(response.status).toBe(400);
  });

  test('Lists and downloads the uploaded document', async () => {
    const upload = await uploadFile(
      parentToken, childId,
      pngFile, 'download-test.png', 'image/png'
    );

    expect(upload.status).toBe(201);
    const documentId = upload.body.id;

    const list = await request(app)
      .get(`/api/documents/${childId}`)
      .set('Authorization', `Bearer ${parentToken}`);

    expect(list.status).toBe(200);
    expect(list.body).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          id: documentId,
          originalName: 'download-test.png'
        })
      ])
    );

    const download = await request(app)
      .get(`/api/documents/${childId}/${documentId}/download`)
      .set('Authorization', `Bearer ${parentToken}`)
      .buffer(true)
      .parse(binaryParser);

    expect(download.status).toBe(200);
    expect(download.body.equals(pngFile)).toBe(true);
  });

  test('Child and unlinked Specialist receive HTTP 403', async () => {
    const upload = await uploadFile(
      parentToken, childId,
      pngFile, 'private.png', 'image/png'
    );

    expect(upload.status).toBe(201);
    const documentId = upload.body.id;

    for (const token of [childToken, unlinkedSpecialistToken]) {
      const list = await request(app)
        .get(`/api/documents/${childId}`)
        .set('Authorization', `Bearer ${token}`);

      const download = await request(app)
        .get(`/api/documents/${childId}/${documentId}/download`)
        .set('Authorization', `Bearer ${token}`);

      const uploadAttempt = await uploadFile(
        token, childId,
        pngFile, 'unauthorized.png', 'image/png'
      );

      expect(list.status).toBe(403);
      expect(download.status).toBe(403);
      expect(uploadAttempt.status).toBe(403);
    }
  });

  test('Cannot download a document through another child ID', async () => {
    const upload = await uploadFile(
      parentToken, childId,
      pngFile, 'child-document.png', 'image/png'
    );

    expect(upload.status).toBe(201);

    // Parent can access both children, but the document
    // belongs only to childId.
    const response = await request(app)
      .get(
        `/api/documents/${otherChildId}/${upload.body.id}/download`
      )
      .set('Authorization', `Bearer ${parentToken}`);

    expect(response.status).toBe(404);
  });

});

describe('G3-97 - Per-document sharing', () => {
  const list = token => request(app).get(`/api/documents/${childId}`)
    .set('Authorization', `Bearer ${token}`);
  const download = (token, id) => request(app).get(`/api/documents/${childId}/${id}/download`)
    .set('Authorization', `Bearer ${token}`);
  const settings = (token, id, targetChild = childId) => request(app)
    .get(`/api/documents/${targetChild}/${id}/sharing`)
    .set('Authorization', `Bearer ${token}`);
  const share = (token, id, specialistIds, targetChild = childId) => request(app)
    .put(`/api/documents/${targetChild}/${id}/sharing`)
    .set('Authorization', `Bearer ${token}`)
    .send({ specialistIds });

  test('Parent grants and revokes access to each document independently', async () => {
    const first = await uploadFile(parentToken, childId, pngFile, 'report.png', 'image/png');
    const second = await uploadFile(parentToken, childId, pdfFile, 'notes.pdf', 'application/pdf');
    expect(first.status).toBe(201);
    expect(second.status).toBe(201);
    const id = first.body.id;
    expect((await list(teacherToken)).body).toEqual([]);
    expect((await download(teacherToken, id)).status).toBe(403);
    expect((await settings(parentToken, id)).body.specialists).toEqual(expect.arrayContaining([
      expect.objectContaining({ id: teacherId, shared: false }),
      expect.objectContaining({ id: psychologistId, shared: false })
    ]));
    expect((await share(parentToken, id, [teacherId])).status).toBe(200);
    expect((await list(teacherToken)).body.map(d => d.id)).toEqual([id]);
    const response = await download(teacherToken, id).buffer(true).parse(binaryParser);
    expect(response.status).toBe(200);
    expect(response.body.equals(pngFile)).toBe(true);
    expect((await download(teacherToken, second.body.id)).status).toBe(403);
    expect((await list(psychologistToken)).body).toEqual([]);
    expect((await download(psychologistToken, id)).status).toBe(403);
    expect((await settings(parentToken, id)).body.specialists).toEqual(expect.arrayContaining([
      expect.objectContaining({ id: teacherId, shared: true }),
      expect.objectContaining({ id: psychologistId, shared: false })
    ]));
    expect((await share(parentToken, id, [])).status).toBe(200);
    expect((await list(teacherToken)).body).toEqual([]);
    expect((await download(teacherToken, id)).status).toBe(403);
    expect((await list(parentToken)).body).toHaveLength(2);
    expect((await download(parentToken, id)).status).toBe(200);
  });

  test('Only a linked parent can manage sharing and invalid changes preserve access', async () => {
    const upload = await uploadFile(parentToken, childId, pngFile, 'report.png', 'image/png');
    expect(upload.status).toBe(201);
    const id = upload.body.id;
    expect((await share(parentToken, id, [teacherId])).status).toBe(200);
    for (const token of [teacherToken, childToken, unlinkedSpecialistToken, otherParentToken]) {
      expect((await settings(token, id)).status).toBe(403);
      expect((await share(token, id, [])).status).toBe(403);
    }
    expect((await share(parentToken, id, [unlinkedSpecialistId])).status).toBe(400);
    expect((await share(parentToken, id, [teacherId, teacherId])).status).toBe(400);
    expect((await share(parentToken, id, 'invalid')).status).toBe(400);
    expect((await settings(parentToken, id, otherChildId)).status).toBe(404);
    expect((await share(parentToken, id, [], otherChildId)).status).toBe(404);
    expect((await download(teacherToken, id)).status).toBe(200);
  });

  test('Specialist sees own upload; unlinking revokes sharing even after relinking', async () => {
    const upload = await uploadFile(teacherToken, childId, pdfFile, 'observation.pdf', 'application/pdf');
    expect(upload.status).toBe(201);
    const id = upload.body.id;
    expect((await list(teacherToken)).body.map(d => d.id)).toEqual([id]);
    expect((await download(psychologistToken, id)).status).toBe(403);
    expect((await list(parentToken)).body.map(d => d.id)).toEqual([id]);
    expect((await share(parentToken, id, [teacherId, psychologistId])).status).toBe(200);
    expect((await download(psychologistToken, id)).status).toBe(200);
    const unlink = await request(app).delete(`/api/specialists/${teacherId}?childId=${childId}`)
      .set('Authorization', `Bearer ${parentToken}`);
    expect(unlink.status).toBe(200);
    expect((await list(teacherToken)).status).toBe(403);
    const relink = await request(app).post('/api/specialists')
      .set('Authorization', `Bearer ${parentToken}`)
      .send({ childId, email: 'm6-teacher@test.local', type: 'teacher' });
    expect(relink.status).toBe(200);
    expect((await download(teacherToken, id)).status).toBe(403);
    expect((await download(psychologistToken, id)).status).toBe(200);
  });
});
