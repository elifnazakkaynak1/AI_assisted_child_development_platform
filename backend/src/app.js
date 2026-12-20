//Bu modül uygulamanın beyni denebilir.
//uygulamayı başlatır ve hanagi adrese ne istek geliyor
//ne cevap veriliyor gibi işlemler yapar.

const express = require('express'); //express modülünü import ediyoruz.
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const cors = require('cors');
const { generateSummary, generateTaskSuggestions } = require('./ai'); //ai.js modülünü import ediyoruz.
const db = require('./db'); //db.js modülünü import ediyoruz.
const { authenticateToken, authorizeRoles } = require('./middleware/auth');
const { requireChildAccess } = require('./middleware/childAccess'); // Çocuğa erişim yetkisini kontrol eden M2 middleware'i
const multer = require('multer');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const documentUploadDir = path.resolve(process.env.DOCUMENT_UPLOAD_DIR || path.join(__dirname, '..', 'uploads'));

const app = express(); //app adında bir uygulama nesnesi oluşturuyoruz.
app.use(express.json()); //json formatında gelen verileri okuyabilmek için express.json() middleware'ini kullanıyoruz.
app.use(cors());

const JWT_SECRET = process.env.JWT_SECRET || 'test_fallback_secret_key';

app.get('/api/health', (req, res) => { // /api/health endpoint'ine gelen GET isteğine yanıt olarak status ok döndürüyoruz.
  res.json({ status: 'ok' });
});

app.post('/api/auth/login', (req, res) => {
  const { email, password } = req.body;

  if (!email || !password) {
    return res.status(401).json({ error: 'E-posta veya şifre hatalı.' });
  }

  const user = db
    .prepare('SELECT id, name, email, password_hash, role, type FROM users WHERE email = ?')
    .get(email);

  if (!user) {
    return res.status(401).json({ error: 'E-posta veya şifre hatalı.' });
  }

  const isPasswordValid = bcrypt.compareSync(password, user.password_hash);
  if (!isPasswordValid) {
    return res.status(401).json({ error: 'E-posta veya şifre hatalı.' });
  }

  const token = jwt.sign(
    { id: user.id, role: user.role },
    JWT_SECRET,
    { expiresIn: '24h' }
  );

  res.json({
    token,
    user: {
      id: user.id,
      name: user.name,
      email: user.email,
      role: user.role,
      type: user.type,
    },
  });
});

app.get('/api/ai/summary', async (req, res) => { // /api/ai/summary endpoint'ine gelen GET isteğine yanıt olarak generateSummary fonksiyonunu çağırıyoruz.
  
  const summary = await generateSummary({
    role: 'parent',
    records: [{ id: 1 }, { id: 2 }],
  });
  res.json(summary);
});

app.get('/api/me', authenticateToken, (req, res) => {
  const user = db
    .prepare('SELECT id, name, email, role, type FROM users WHERE id = ?')
    .get(req.user.id);

  if (!user) {
    return res.status(404).json({ error: 'No users found. Run "npm run seed" in backend.' });
  }

  res.json(user);
});


//specialist ekleme endpoint'i
app.post('/api/specialists',
  authenticateToken,
  authorizeRoles('parent'),
  requireChildAccess,
  (req, res) => {

    const childId = Number(req.body.childId);
    const {email, type} = req.body;

    if(typeof email !== 'string' || email.trim() === '') {
      return res.status(400).json({ error: 'Invalid email format.' });
    }

    const specialist = db
    .prepare('SELECT id, role, type FROM users WHERE email = ?')
    .get(email.trim());

    if (!specialist || specialist.role !== 'specialist' || (type && specialist.type !== type)) {
      return res.status(404).json({ error: 'Specialist not found or user is not a specialist.' });
    }

    try {
      db.prepare
      ('INSERT INTO relations (child_id, related_user_id, relation_type) VALUES (?, ?, ?)')
      .run(childId, specialist.id, 'specialist');
      return res.status(200).json({ message: 'Specialist linked successfully.' });
    }catch (error) {  
      if(error.code === 'SQLITE_CONSTRAINT_PRIMARYKEY') {
        return res.status(409).json({ error: 'Specialist is already linked to this child.' });
      }
      return res.status(500).json({ error: 'Error occurred while adding specialist.' });
    }
  }   
);

//specialist unlinkleme endpointi
app.delete('/api/specialists/:id',
  authenticateToken,
  authorizeRoles('parent'),
  requireChildAccess,
  (req, res) => {

    const specialistId = Number(req.params.id);
    const childId = Number(req.query.childId);

    if(!Number.isInteger(specialistId) || specialistId < 1 || !Number.isInteger(childId) || childId < 1) {
      return res.status(400).json({ error: 'Invalid specialist ID or child ID.' });
    }
    // Sharing revocation must be authorized for the query's actual child.
    if (!db.prepare("SELECT 1 FROM relations WHERE child_id = ? AND related_user_id = ? AND relation_type = 'parent'").get(childId, req.user.id)) {
      return res.status(403).json({ error: 'No permission for this action.' });
    }

    const result = db.transaction(() => {
      const removed = db.prepare('DELETE FROM relations WHERE child_id = ? AND related_user_id = ? AND relation_type = ?')
        .run(childId, specialistId, 'specialist');
      if (removed.changes) {
        db.prepare(`
          DELETE FROM document_shares WHERE specialist_id = ?
          AND document_id IN (SELECT id FROM documents WHERE child_id = ?)
        `).run(specialistId, childId);
      }
      return removed;
    })();

      if (result.changes === 0) {
        return res.status(404).json({ error: 'Specialist not linked to this child.' });
      }

      return res.status(200).json({ message: 'Specialist unlinked successfully.' })
  }
);



const isValidDate = (value) => {
  // Tarihin YYYY-MM-DD formatında olup olmadığını kontrol et
  if (typeof value !== 'string' ||
      !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return false;
  }

  // 2026-02-30 gibi geçersiz tarihleri reddet
  const date = new Date(`${value}T00:00:00.000Z`);

  return !Number.isNaN(date.getTime()) &&
    date.toISOString().slice(0, 10) === value;
};


/**
 * G3-64 — Görev Atama API'si
 * Parent veya çocuğa bağlı Specialist, çocuğa yeni görev atayabilir.
 */
app.post(
  '/api/children/:childId/tasks',
  authenticateToken,
  authorizeRoles('parent', 'specialist'),
  requireChildAccess,
  (req, res) => {
    const childId = Number(req.params.childId);
    const { title, description, area, dueDate, requiresParentApproval = false, recurrence } = req.body ?? {};

    // Görev için izin verilen gelişim alanları
    const validAreas = [
      'academic',
      'language',
      'motor',
      'social-emotional',
      'self-care'
    ];

    // Çocuk ID'sini ve gönderilen görev bilgilerini doğrula
    if (
      !Number.isSafeInteger(childId) ||
      childId <= 0 ||
      typeof title !== 'string' ||
      title.trim() === '' ||
      !validAreas.includes(area) ||
      !isValidDate(dueDate) ||
      typeof requiresParentApproval !== 'boolean' ||
      (
        description !== undefined &&
        description !== null &&
        typeof description !== 'string'
      )
    ) {
      return res.status(400).json({
        error: 'Invalid task information.'
      });
    }

    // G3-70: repeat on selected weekdays for a finite number of weeks.
    // The supplied date starts the first seven-day period; dates before it are excluded.
    let dueDates = [dueDate];
    let recurrenceRule = null;
    if (recurrence !== undefined) {
      if (
        !recurrence || typeof recurrence !== 'object' || Array.isArray(recurrence) ||
        !Array.isArray(recurrence.days) || recurrence.days.length < 1 ||
        recurrence.days.length > 7 ||
        !recurrence.days.every(day => Number.isInteger(day) && day >= 1 && day <= 7) ||
        new Set(recurrence.days).size !== recurrence.days.length ||
        !Number.isInteger(recurrence.weeks) || recurrence.weeks < 1 || recurrence.weeks > 12
      ) {
        return res.status(400).json({ error: 'Invalid recurrence: select weekdays and 1–12 weeks.' });
      }

      const days = [...recurrence.days].sort((a, b) => a - b);
      const date = new Date(dueDate + 'T00:00:00.000Z');
      dueDates = [];
      for (let offset = 0; offset < recurrence.weeks * 7; offset++) {
        const weekday = date.getUTCDay() || 7; // Monday = 1, Sunday = 7
        if (days.includes(weekday)) {
          const iso = date.toISOString().slice(0, 10);
          if (!isValidDate(iso)) {
            return res.status(400).json({ error: 'Invalid recurrence date range.' });
          }
          dueDates.push(iso);
        }
        date.setUTCDate(date.getUTCDate() + 1);
      }

      recurrenceRule = JSON.stringify({
        frequency: 'weekly',
        startDate: dueDate,
        days,
        weeks: recurrence.weeks
      });
    }

    try {
      const insert = db.prepare(`
        INSERT INTO tasks (
          child_id, assigned_by, title, description, area,
          due_date, requires_parent_approval, recurrence_rule
        )
        VALUES (?, ?, ?, ?, ?, ?, ?, ?)
      `);
      const select = db.prepare('SELECT * FROM tasks WHERE task_id = ?');

      // Create every occurrence atomically; each can be completed independently.
      const tasks = db.transaction(() => dueDates.map(date => {
        const result = insert.run(
          childId,
          req.user.id,
          title.trim(),
          typeof description === 'string' ? description.trim() || null : null,
          area,
          date,
          Number(requiresParentApproval),
          recurrenceRule
        );
        return select.get(result.lastInsertRowid);
      }))();

      return res.status(201).json({
        message: 'Task assigned successfully.',
        task: tasks[0],
        ...(recurrenceRule ? { tasks, createdCount: tasks.length } : {})
      });
    } catch (error) {
      // Veritabanı işlemi başarısız olursa hata döndür
      console.error('Task assignment failed:', error);

      return res.status(500).json({
        error: 'Could not assign task.'
      });
    }
  }
);


/**
 * G3-65 — Görev Listeleme API'si
 * Parent, bağlı Specialist ve Child erişim yetkileri
 * bulunan çocuğun görevlerini listeleyebilir.
 */
app.get(
  '/api/children/:childId/tasks',
  authenticateToken,
  authorizeRoles('parent', 'specialist', 'child'),
  requireChildAccess,
  (req, res) => {
    const childId = Number(req.params.childId);

    // Çocuk ID'sini doğrula
    if (!Number.isSafeInteger(childId) || childId <= 0) {
      return res.status(400).json({
        error: 'Invalid child ID.'
      });
    }

    try {
      // Çocuğun görevlerini bitiş tarihine göre sırala
      const tasks = db.prepare(`
        SELECT
          task_id,
          child_id,
          assigned_by,
          title,
          description,
          area,
          due_date,
          status,
          assigned_at,
          completed_at, requires_parent_approval, recurrence_rule
        FROM tasks
        WHERE child_id = ?
          AND (? != 'specialist' OR assigned_by = ?)
        ORDER BY due_date ASC, task_id ASC
        `).all(childId, req.user.role, req.user.id);

      return res.status(200).json(tasks);
    } catch (error) {
      console.error('Task listing failed:', error);

      return res.status(500).json({
        error: 'Could not retrieve tasks.'
      });
    }
  }
);


/**
 * G3-65 — Görev Tamamlama API'si
 * Yalnızca Child kendi görevini tamamlandı
 * olarak işaretleyebilir.
 */
app.patch(
  '/api/children/:childId/tasks/:taskId/complete',
  authenticateToken,
  authorizeRoles('child'),
  requireChildAccess,
  (req, res) => {
    const childId = Number(req.params.childId);
    const taskId = Number(req.params.taskId);

    // Çocuk ve görev ID'lerini doğrula
    if (
      !Number.isSafeInteger(childId) ||
      childId <= 0 ||
      !Number.isSafeInteger(taskId) ||
      taskId <= 0
    ) {
      return res.status(400).json({
        error: 'Invalid child ID or task ID.'
      });
    }

    try {
      // Görev ilgili çocuğa aitse ve henüz
      // tamamlanmadıysa durumunu güncelle
      const result = db.prepare(`
        UPDATE tasks
        SET
          status = CASE WHEN requires_parent_approval = 1 THEN 'waiting_for_parent_approval' ELSE 'completed' END,
          completed_at = CASE WHEN requires_parent_approval = 1 THEN NULL ELSE CURRENT_TIMESTAMP END
        WHERE task_id = ?
          AND child_id = ?
          AND status = 'pending'
      `).run(taskId, childId);

      // Güncel görev bilgilerini getir
      const task = db.prepare(`
        SELECT
          task_id,
          child_id,
          assigned_by,
          title,
          description,
          area,
          due_date,
          status,
          assigned_at,
          completed_at, requires_parent_approval, recurrence_rule
        FROM tasks
        WHERE task_id = ? AND child_id = ?
      `).get(taskId, childId);

      // Görev mevcut değilse 404 döndür
      if (!task) {
        return res.status(404).json({
          error: 'Task not found.'
        });
      }

      // Zaten tamamlanmış görev tekrar güncellenmez
      if (result.changes === 0) {
        return res.status(200).json({
          message: task.status === 'completed' ? 'Task already completed.' : 'Task awaiting parent approval.',
          task
        });
      }

      // Tamamlanan görevin güncel bilgilerini döndür
      return res.status(200).json({
        message: task.status === 'completed' ? 'Task completed successfully.' : 'Task awaiting parent approval.',
        task
      });
    } catch (error) {
      console.error('Task completion failed:', error);

      return res.status(500).json({
        error: 'Could not complete task.'
      });
    }
  }
);



// G3-71: only a linked parent may review a submitted task.
app.patch('/api/children/:childId/tasks/:taskId/approval',
  authenticateToken, authorizeRoles('parent'), requireChildAccess, (req, res) => {
    const childId = Number(req.params.childId);
    const taskId = Number(req.params.taskId);
    const decision = req.body?.decision;
    if (!Number.isSafeInteger(taskId) || taskId <= 0 || !['approve', 'reject'].includes(decision)) {
      return res.status(400).json({ error: 'Invalid task or decision.' });
    }
    try {
      const result = db.prepare(`UPDATE tasks SET status = ?,
        completed_at = CASE WHEN ? = 'completed' THEN CURRENT_TIMESTAMP ELSE NULL END
        WHERE task_id = ? AND child_id = ? AND requires_parent_approval = 1
        AND status = 'waiting_for_parent_approval'`);
      const status = decision === 'approve' ? 'completed' : 'pending';
      const changed = result.run(status, status, taskId, childId);
      const task = db.prepare('SELECT * FROM tasks WHERE task_id = ? AND child_id = ?').get(taskId, childId);
      if (!task) return res.status(404).json({ error: 'Task not found.' });
      if (!changed.changes) return res.status(409).json({ error: 'Task is not awaiting approval.' });
      return res.json({ task });
    } catch (error) {
      console.error('Task approval failed:', error);
      return res.status(500).json({ error: 'Could not review task.' });
    }
  });

// G3-72: derive in-app notifications from persisted tasks, without duplicate records.
app.get('/api/notifications',
  authenticateToken,
  authorizeRoles('parent', 'specialist', 'child'),
  (req, res) => {
    res.set('Cache-Control', 'no-store');
    try {
      const userId = req.user.id;
      if (req.user.role === 'child') {
        const assignments = db.prepare(`
          SELECT 'task_assigned' AS type, task_id AS taskId, title AS taskTitle,
                 due_date AS dueDate, assigned_at AS occurredAt
          FROM tasks
          WHERE child_id = ?
          ORDER BY assigned_at DESC, task_id DESC
        `).all(userId);

        // Calendar dates are evaluated on the server: today through three days ahead.
        const reminders = db.prepare(`
          SELECT 'due_date_reminder' AS type, task_id AS taskId, title AS taskTitle,
                 due_date AS dueDate
          FROM tasks
          WHERE child_id = ? AND status = 'pending'
            AND due_date BETWEEN date('now', 'localtime') AND date('now', 'localtime', '+3 days')
          ORDER BY due_date ASC, task_id ASC
        `).all(userId);
        return res.json([...reminders, ...assignments]);
      }

      // Only the original assigner sees completion, and only while linked to the child.
      const completions = db.prepare(`
        SELECT 'task_completed' AS type, t.task_id AS taskId,
               t.title AS taskTitle, t.due_date AS dueDate,
               t.completed_at AS occurredAt, u.name AS childName
        FROM tasks t
        JOIN users u ON u.id = t.child_id
        WHERE t.assigned_by = ? AND t.status = 'completed' AND t.completed_at IS NOT NULL
          AND EXISTS (
            SELECT 1 FROM relations r
            WHERE r.child_id = t.child_id AND r.related_user_id = t.assigned_by
              AND r.relation_type = ?
          )
        ORDER BY t.completed_at DESC, t.task_id DESC
      `).all(userId, req.user.role);
      return res.json(completions);
    } catch (error) {
      console.error('Notification listing failed:', error);
      return res.status(500).json({ error: 'Could not retrieve notifications.' });
    }
  }
);

// Belirtilen tarih aralığında çocuğun etkinliklerini listele
app.get(
  '/api/children/:childId/events',
  authenticateToken,
  authorizeRoles('parent', 'specialist', 'child'),
  requireChildAccess,
  (req, res) => {
    const childId = Number(req.params.childId);
    const { from, to } = req.query;

    // Tarih parametrelerini doğrula
    if (!isValidDate(from) || !isValidDate(to) || from > to) {
      return res.status(400).json({
        error: 'Invalid date range. Use YYYY-MM-DD.'
      });
    }

    // Çocuğun seçilen tarih aralığındaki etkinliklerini getir // Veritabanındaki sütun adlarını kullanarak belirtilen tarih aralığındaki etkinlikleri getir.  // id otomatik oluşturulduğu için INSERT'te verilmez, SELECT'te okunur.
    const events = db.prepare(`
      SELECT
        id,
        child_id,
        title,
        event_date,
        start_time,
        end_time,
        created_by
      FROM events
      WHERE child_id = ?
        AND event_date >= ?
        AND event_date <= ?
      ORDER BY event_date ASC, start_time ASC, id ASC
    `).all(childId, from, to);

    return res.status(200).json(events);
  }
);


// Saatin HH:MM formatında geçerli olup olmadığını kontrol et
const isValidTime = (value) => {
  return typeof value === 'string' &&
    /^([01]\d|2[0-3]):[0-5]\d$/.test(value);
};

// Parent veya bağlı specialist yeni etkinlik oluşturabilir
app.post(
  '/api/children/:childId/events',
  authenticateToken,
  authorizeRoles('parent', 'specialist'),
  requireChildAccess,
  (req, res) => {
    const childId = Number(req.params.childId);
    const { title, date, startTime, endTime } = req.body ?? {};

    // Zorunlu alanları ve tarih-saat değerlerini doğrula
    if (
      typeof title !== 'string' ||
      title.trim() === '' ||
      !isValidDate(date) ||
      !isValidTime(startTime) ||
      !isValidTime(endTime) ||
      startTime >= endTime
    ) {
      return res.status(400).json({
        error: 'Invalid event information.'
      });
    }

    // Etkinliğin gerçekten bir çocuk için oluşturulduğunu doğrula
    const child = db.prepare(
      'SELECT id FROM users WHERE id = ? AND role = ?'
    ).get(childId, 'child');

    if (!child) {
      return res.status(404).json({
        error: 'Child not found.'
      });
    }

    // Etkinliği veritabanına kaydet
    const result = db.prepare(`
      INSERT INTO events (
        child_id,
        title,
        event_date,
        start_time,
        end_time,
        created_by
      )
      VALUES (?, ?, ?, ?, ?, ?)
    `).run(
      childId,
      title.trim(),
      date,
      startTime,
      endTime,
      req.user.id
    );

    // Oluşturulan etkinliği ID'siyle birlikte geri döndür
    const event = db.prepare(
      'SELECT * FROM events WHERE id = ?'
    ).get(result.lastInsertRowid);

    return res.status(201).json(event);
  }
);


app.post(
  '/api/children/:childId/observations',
  authenticateToken,
  authorizeRoles('specialist'),
  requireChildAccess,
  (req, res) => {
    const childId = Number(req.params.childId);
    const body = req.body ?? {};

    const rawDate = body.date ?? body.observation_date ?? body.observationDate;
    const rawContent = body.content ?? body.text;

    if (
      !isValidDate(rawDate) ||
      typeof rawContent !== 'string' ||
      rawContent.trim() === ''
    ) {
      return res.status(400).json({
        error: 'Date (YYYY-MM-DD) and observation text are required.'
      });
    }

    const child = db.prepare(
      'SELECT id FROM users WHERE id = ? AND role = ?'
    ).get(childId, 'child');

    if (!child) {
      return res.status(404).json({
        error: 'Child not found.'
      });
    }

    const result = db.prepare(`
      INSERT INTO observations (
        child_id,
        specialist_id,
        observation_date,
        content,
        is_edited
      )
      VALUES (?, ?, ?, ?, 0)
    `).run(
      childId,
      req.user.id,
      rawDate,
      rawContent.trim()
    );

    const observation = db.prepare(`
      SELECT
        o.id,
        o.child_id,
        o.specialist_id,
        u.name AS specialist_name,
        u.type AS specialist_type,
        o.observation_date,
        o.content,
        o.is_edited,
        o.created_at,
        o.updated_at
      FROM observations o
      JOIN users u ON u.id = o.specialist_id
      WHERE o.id = ?
    `).get(result.lastInsertRowid);

    return res.status(201).json(observation);
  }
);


app.get(
  '/api/children/:childId/observations',
  authenticateToken,
  authorizeRoles('parent', 'specialist'),
  requireChildAccess,
  (req, res) => {
    const childId = Number(req.params.childId);

    const observations = db.prepare(`
      SELECT
        o.id,
        o.child_id,
        o.specialist_id,
        u.name AS specialist_name,
        u.type AS specialist_type,
        o.observation_date,
        o.content,
        o.is_edited,
        o.created_at,
        o.updated_at
      FROM observations o
      JOIN users u ON u.id = o.specialist_id
      WHERE o.child_id = ?
      ORDER BY o.observation_date DESC, o.created_at DESC, o.id DESC
    `).all(childId);

    return res.status(200).json(observations);
  }
);

app.put(
  '/api/observations/:id',
  authenticateToken,
  authorizeRoles('specialist'),
  (req, res, next) => {
    const observationId = Number(req.params.id);

    if (!Number.isInteger(observationId) || observationId < 1) {
      return res.status(400).json({
        error: 'Invalid observation ID.'
      });
    }

    const existing = db.prepare(
      'SELECT * FROM observations WHERE id = ?'
    ).get(observationId);

    if (!existing) {
      return res.status(404).json({
        error: 'Observation not found.'
      });
    }

    req.observation = existing;
    req.params.childId = String(existing.child_id);
    return next();
  },
  requireChildAccess,
  (req, res) => {
    const existing = req.observation;

    if (existing.specialist_id !== req.user.id) {
      return res.status(403).json({
        error: 'Only the authoring specialist can edit this observation.'
      });
    }

    const body = req.body ?? {};
    const rawContent = body.content ?? body.text;
    const rawDate = body.date ?? body.observation_date ?? body.observationDate;

    if (typeof rawContent !== 'string' || rawContent.trim() === '') {
      return res.status(400).json({
        error: 'Observation text is required.'
      });
    }

    if (rawDate !== undefined && !isValidDate(rawDate)) {
      return res.status(400).json({
        error: 'Invalid date format. Use YYYY-MM-DD.'
      });
    }

    const nextDate = rawDate ?? existing.observation_date;

    const saveEditWithHistory = db.transaction(() => {
      db.prepare(`
        INSERT INTO observation_history (
          observation_id,
          previous_date,
          previous_content,
          edited_by
        )
        VALUES (?, ?, ?, ?)
      `).run(
        existing.id,
        existing.observation_date,
        existing.content,
        req.user.id
      );

      db.prepare(`
        UPDATE observations
        SET
          observation_date = ?,
          content = ?,
          is_edited = 1,
          updated_at = CURRENT_TIMESTAMP
        WHERE id = ?
      `).run(
        nextDate,
        rawContent.trim(),
        existing.id
      );
    });

    saveEditWithHistory();


    const updated = db.prepare(`
      SELECT
        o.id,
        o.child_id,
        o.specialist_id,
        u.name AS specialist_name,
        u.type AS specialist_type,
        o.observation_date,
        o.content,
        o.is_edited,
        o.created_at,
        o.updated_at
      FROM observations o
      JOIN users u ON u.id = o.specialist_id
      WHERE o.id = ?
    `).get(existing.id);

    return res.status(200).json(updated);
  }
);

app.get(
  '/api/observations/:id/history',
  authenticateToken,
  authorizeRoles('parent', 'specialist'),
  (req, res, next) => {
    const observationId = Number(req.params.id);

    if (!Number.isInteger(observationId) || observationId < 1) {
      return res.status(400).json({
        error: 'Invalid observation ID.'
      });
    }

    const existing = db.prepare(
      'SELECT id, child_id FROM observations WHERE id = ?'
    ).get(observationId);

    if (!existing) {
      return res.status(404).json({
        error: 'Observation not found.'
      });
    }

    req.params.childId = String(existing.child_id);
    return next();
  },
  requireChildAccess,
  (req, res) => {
    const observationId = Number(req.params.id);

    const history = db.prepare(`
      SELECT
        h.id,
        h.observation_id,
        h.previous_date,
        h.previous_content,
        h.edited_by,
        u.name AS editor_name,
        u.type AS editor_type,
        h.edited_at
      FROM observation_history h
      JOIN users u ON u.id = h.edited_by
      WHERE h.observation_id = ?
      ORDER BY h.edited_at DESC, h.id DESC
    `).all(observationId);

    return res.status(200).json(history);
  }
);

app.get('/api/children',
  authenticateToken,
  authorizeRoles('parent', 'specialist'),
  (req, res) => {

    const userId = req.user.id;
    const userRole = req.user.role;

    const children = db
    .prepare('SELECT c.id,c.name FROM users c JOIN relations r ON c.id = r.child_id WHERE r.related_user_id = ? AND r.relation_type = ?')
    .all(userId, userRole);

    return res.status(200).json(children);
  }
);



app.get('/api/specialists',
   authenticateToken,
   authorizeRoles('parent', 'specialist'),
   (req, res) => {
    
    const userId = req.user.id;
    const userRole = req.user.role;

    if(userRole === 'parent') {
      const children = db.prepare('SELECT c.id, c.name FROM users c JOIN relations r ON c.id = r.child_id WHERE r.related_user_id = ? AND r.relation_type = ?')
      .all(userId, 'parent');

      const childIds = children.map(row => row.id);

      const results = [];

      for (const childId of childIds) {
        const specialists = db.prepare(`
          SELECT r.child_id AS childId, u.id, u.name, u.email, u.type
          FROM users u
          JOIN relations r ON u.id = r.related_user_id
          WHERE r.child_id = ? AND r.relation_type = ?
        `).all(childId, 'specialist');
        results.push(...specialists);
      }

      return res.status(200).json(results);
    }

    else if (userRole === 'specialist') {
      const children = db.prepare('SELECT child_id FROM relations WHERE related_user_id = ? AND relation_type = ?')
      .all(userId, 'specialist');

      const childIds = children.map(row => row.child_id);

      const results = [];
      for (const childId of childIds) {
        const findings = db.prepare('SELECT id, name FROM users WHERE id = ?').all(childId);
        results.push(...findings);
      }
      
      return res.status(200).json(results);
    }
  }
);



/**
 * G3-87 — M7 Weekly Statistics API
 * FR-M7-01..03
 * Yalnızca ebeveyn, bağlı çocuğun haftalık görev
 * tamamlama istatistiklerini görüntüleyebilir.
 */
app.get(
  '/api/analytics/:childId',
  authenticateToken,
  authorizeRoles('parent'),
  requireChildAccess,
  (req, res) => {
    const childId = Number(req.params.childId);
    const week = req.query.week;

    // Çocuk ID'sini kontrol et
    if (!Number.isSafeInteger(childId) || childId <= 0) {
      return res.status(400).json({
        error: 'Invalid child ID.'
      });
    }

    // Hafta parametresi YYYY-MM-DD biçiminde olmalı
    if (
      typeof week !== 'string' ||
      !/^\d{4}-\d{2}-\d{2}$/.test(week)
    ) {
      return res.status(400).json({
        error: 'Valid week parameter is required (YYYY-MM-DD).'
      });
    }

    const [year, month, day] = week.split('-').map(Number);
    const selectedDate = new Date(
      Date.UTC(year, month - 1, day)
    );

    // Gerçek bir takvim tarihi olup olmadığını kontrol et
    if (
      selectedDate.getUTCFullYear() !== year ||
      selectedDate.getUTCMonth() !== month - 1 ||
      selectedDate.getUTCDate() !== day
    ) {
      return res.status(400).json({
        error: 'Invalid week date.'
      });
    }

    // Seçilen tarihin Pazartesi-Pazar haftasını hesapla
    const daysSinceMonday =
      (selectedDate.getUTCDay() + 6) % 7;

    const startDate = new Date(selectedDate);
    startDate.setUTCDate(
      startDate.getUTCDate() - daysSinceMonday
    );

    const endDate = new Date(startDate);
    endDate.setUTCDate(endDate.getUTCDate() + 6);

    const weekStart = startDate.toISOString().slice(0, 10);
    const weekEnd = endDate.toISOString().slice(0, 10);

    try {
      // SDD kararı: görevler due_date alanına göre haftaya dahil edilir.
      const tasks = db.prepare(`
        SELECT area, status
        FROM tasks
        WHERE child_id = ?
          AND due_date >= ?
          AND due_date <= ?
      `).all(childId, weekStart, weekEnd);

      // M4'te kullanılan gelişim alanları
      const areas = [
        'academic',
        'language',
        'motor',
        'social-emotional',
        'self-care'
      ];

      const byArea = {};

      for (const area of areas) {
        byArea[area] = {
          total: 0,
          completed: 0,
          completionRate: 0
        };
      }

      let completedTasks = 0;

      // Genel ve alan bazlı görev sayılarını hesapla
      for (const task of tasks) {
        const completed = task.status === 'completed';

        if (completed) {
          completedTasks++;
        }

        const stats = byArea[task.area];

        if (stats) {
          stats.total++;

          if (completed) {
            stats.completed++;
          }
        }
      }

      // Sıfıra bölmeyi önleyerek yüzdelik oranları hesapla
      const calculateRate = (completed, total) =>
        total === 0
          ? 0
          : Math.round((completed / total) * 10000) / 100;

      for (const area of areas) {
        const stats = byArea[area];

        stats.completionRate = calculateRate(
          stats.completed,
          stats.total
        );
      }

      return res.status(200).json({
        childId,
        weekStart,
        weekEnd,
        totalTasks: tasks.length,
        completedTasks,
        completionRate: calculateRate(
          completedTasks,
          tasks.length
        ),
        byArea
      });
    } catch (error) {
      console.error('Weekly statistics failed:', error);

      return res.status(500).json({
        error: 'Could not retrieve weekly statistics.'
      });
    }
  }
);

// G3-92: Haftalık AI özeti
// Seçilen haftanın etkinlik, görev ve gözlemlerini toplar, yapay zekâya gönderir.
// Çocuk rolü ve çocuğa bağlı olmayan uzman 403 alır.

// Date nesnesini yerel saate göre YYYY-MM-DD metnine çevirir
const toDateString = (date) =>
  [
    date.getFullYear(),
    String(date.getMonth() + 1).padStart(2, '0'),
    String(date.getDate()).padStart(2, '0'),
  ].join('-');

// Bu haftanın Pazartesi - Pazar aralığını döndürür
const getCurrentWeekRange = () => {
  const monday = new Date();
  monday.setHours(0, 0, 0, 0);
  monday.setDate(monday.getDate() - ((monday.getDay() + 6) % 7));

  const sunday = new Date(monday);
  sunday.setDate(monday.getDate() + 6);

  return { from: toDateString(monday), to: toDateString(sunday) };
};

app.post('/api/children/:childId/ai-summary',
  authenticateToken,
  authorizeRoles('parent', 'specialist'),
  requireChildAccess,
  async (req, res) => {
    const childId = Number(req.params.childId);

    // Tarih verilmezse bu hafta kullanılır
    let { from, to } = req.query;
    if (from === undefined && to === undefined) {
      ({ from, to } = getCurrentWeekRange());
    }

    if (!isValidDate(from) || !isValidDate(to) || from > to) {
      return res.status(400).json({ error: 'from and to must be valid YYYY-MM-DD dates and from must not be after to.' });
    }

    // Kayıtlar istemciden değil, sadece yetkili çocuğun id'sine göre veritabanından alınır.
    // Her kaydın id'si tablo önekiyle başlar ki event-3 ile task-3 karışmasın.
    const events = db.prepare(
      `SELECT id, title, event_date, start_time, end_time
       FROM events
       WHERE child_id = ? AND event_date BETWEEN ? AND ?
       ORDER BY event_date, start_time`
    ).all(childId, from, to);

    const tasks = db.prepare(
      `SELECT task_id, title, description, area, due_date, status
       FROM tasks
       WHERE child_id = ? AND due_date BETWEEN ? AND ?
       ORDER BY due_date`
    ).all(childId, from, to);

    const observations = db.prepare(
      `SELECT id, observation_date, content, is_edited
       FROM observations
       WHERE child_id = ? AND observation_date BETWEEN ? AND ?
       ORDER BY observation_date, id`
    ).all(childId, from, to);

    // Yapay zekâya sadece gerekli alanlar gider (e-posta, kullanıcı id'leri gitmez)
    const records = [
      ...events.map((event) => ({
        id: `event-${event.id}`,
        type: 'event',
        title: event.title,
        date: event.event_date,
        startTime: event.start_time,
        endTime: event.end_time,
      })),
      ...tasks.map((task) => ({
        id: `task-${task.task_id}`,
        type: 'task',
        title: task.title,
        description: task.description,
        area: task.area,
        dueDate: task.due_date,
        status: task.status,
      })),
      ...observations.map((observation) => ({
        id: `observation-${observation.id}`,
        type: 'observation',
        date: observation.observation_date,
        content: observation.content,
        edited: observation.is_edited === 1,
      })),
    ];

    // Kayıt yoksa yapay zekâya gitme: kota harcanmaz, model boşluğu uydurmaz
    if (records.length === 0) {
      return res.status(200).json({
        generated: false,
        message: 'No records to summarize for this week.',
        from,
        to,
        sources: [],
      });
    }

    try {
      const summary = await generateSummary({ role: req.user.role, records });
      return res.status(200).json({ generated: true, ...summary, from, to });
    } catch (error) {
      console.error('AI summary failed:', error.message);
      return res.status(502).json({ error: 'AI summary could not be generated.' });
    }
  }
);

// G3-93: AI özeti geri bildirimi
// app.js içinde, ai-summary endpoint'inin HEMEN ALTINA (module.exports = app; satırının üstüne) ekle.
// Kullanıcı bir haftanın özetini "helpful" (faydalı) ya da "incorrect" (hatalı) diye işaretler.
// Aynı kullanıcı aynı çocuk ve aynı hafta için tekrar oy verirse eski oyu güncellenir (çift kayıt olmaz).
app.post('/api/children/:childId/ai-summary/feedback',
  authenticateToken,
  authorizeRoles('parent', 'specialist'),
  requireChildAccess,
  (req, res) => {
    const childId = Number(req.params.childId);
    const { rating, from, to } = req.body || {};

    if (rating !== 'helpful' && rating !== 'incorrect') {
      return res.status(400).json({ error: "rating must be 'helpful' or 'incorrect'." });
    }

    if (!isValidDate(from) || !isValidDate(to) || from > to) {
      return res.status(400).json({ error: 'from and to must be valid YYYY-MM-DD dates and from must not be after to.' });
    }

    try {
      db.prepare(
        `INSERT INTO ai_feedback (child_id, user_id, role, rating, from_date, to_date)
         VALUES (?, ?, ?, ?, ?, ?)
         ON CONFLICT (child_id, user_id, from_date, to_date)
         DO UPDATE SET rating = excluded.rating, updated_at = CURRENT_TIMESTAMP`
      ).run(childId, req.user.id, req.user.role, rating, from, to);

      return res.status(200).json({ saved: true, rating, from, to });
    } catch (error) {
      console.error('AI feedback failed:', error.message);
      return res.status(500).json({ error: 'Feedback could not be saved.' });
    }
  }
);

const MAX_DOCUMENT_SIZE = 5 * 1024 * 1024; // 5 MB

const documentUpload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: MAX_DOCUMENT_SIZE,
    files: 1,
    fields: 5
  }
});

// Dosyanın gerçek içeriğine göre türünü belirle
function detectDocumentType(buffer) {
  if (buffer.subarray(0, 5).toString('ascii') === '%PDF-') {
    return { mime: 'application/pdf', ext: '.pdf' };
  }

  if (
    buffer.subarray(0, 8).equals(
      Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])
    )
  ) {
    return { mime: 'image/png', ext: '.png' };
  }

  if (
    buffer.length >= 3 &&
    buffer[0] === 0xff &&
    buffer[1] === 0xd8 &&
    buffer[2] === 0xff
  ) {
    return { mime: 'image/jpeg', ext: '.jpg' };
  }

  const gifHeader = buffer.subarray(0, 6).toString('ascii');

  if (gifHeader === 'GIF87a' || gifHeader === 'GIF89a') {
    return { mime: 'image/gif', ext: '.gif' };
  }

  if (
    buffer.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buffer.subarray(8, 12).toString('ascii') === 'WEBP'
  ) {
    return { mime: 'image/webp', ext: '.webp' };
  }

  return null;
}

app.post(
  '/api/documents/:childId',
  authenticateToken,
  authorizeRoles('parent', 'specialist'),
  requireChildAccess,

  // Multipart dosyayı al; boyut ve format hatalarını 400 döndür
  (req, res, next) => {
    documentUpload.single('file')(req, res, (error) => {
      if (error) {
        return res.status(400).json({
          error: error.code === 'LIMIT_FILE_SIZE'
            ? 'File exceeds the 5 MB limit.'
            : 'Invalid file upload.'
        });
      }

      next();
    });
  },

  async (req, res) => {
    if (!req.file) {
      return res.status(400).json({
        error: 'A document file is required.'
      });
    }

    const detectedType = detectDocumentType(req.file.buffer);

    // Hem bildirilen MIME türü hem de dosya içeriği uygun olmalı
    if (
      !detectedType ||
      req.file.mimetype !== detectedType.mime
    ) {
      return res.status(400).json({
        error: 'Only valid PDF, JPEG, PNG, GIF or WebP files are allowed.'
      });
    }

    const childId = Number(req.params.childId);
    const uploadDir = documentUploadDir;

    // Kullanıcının verdiği dosya adını sunucu yolu olarak kullanma
    const originalName = req.file.originalname
      .replace(/\\/g, '/')
      .split('/')
      .pop()
      .slice(0, 255);

    const storedName = crypto.randomUUID() + detectedType.ext;
    const storedPath = path.join(uploadDir, storedName);

    try {
      await fs.promises.mkdir(uploadDir, { recursive: true });

      await fs.promises.writeFile(
        storedPath,
        req.file.buffer,
        { flag: 'wx' }
      );

      const documentId = db.transaction(() => {
        // Recheck access after asynchronous disk operations.
        if (!db.prepare('SELECT 1 FROM relations WHERE child_id = ? AND related_user_id = ?').get(childId, req.user.id)) {
          return null;
        }
        const result = db.prepare(`
          INSERT INTO documents (
            child_id, uploaded_by, original_name, stored_name, mime_type, file_size
          )
          VALUES (?, ?, ?, ?, ?, ?)
        `).run(childId, req.user.id, originalName, storedName, detectedType.mime, req.file.size);
        const id = Number(result.lastInsertRowid);
        // Specialist sees their own upload until the parent changes sharing.
        if (req.user.role === 'specialist') {
          db.prepare('INSERT INTO document_shares (document_id, specialist_id) VALUES (?, ?)').run(id, req.user.id);
        }
        return id;
      })();

      if (documentId === null) {
        await fs.promises.unlink(storedPath).catch(() => {});
        return res.status(403).json({ error: 'No permission for this action.' });
      }

      return res.status(201).json({
        id: documentId,
        childId,
        uploadedBy: req.user.id,
        originalName,
        mimeType: detectedType.mime,
        fileSize: req.file.size
      });

    } catch (error) {
      // Kayıt başarısızsa diskte kalan dosyayı temizle
      await fs.promises.unlink(storedPath).catch(() => {});

      console.error('Document upload failed:', error);

      return res.status(500).json({
        error: 'Could not upload document.'
      });
    }
  }
);


// Çocuğa ait belgeleri listele
app.get(
  '/api/documents/:childId',
  authenticateToken,
  authorizeRoles('parent', 'specialist'),
  requireChildAccess,
  (req, res) => {
    try {
      const childId = Number(req.params.childId);

      const documents = db.prepare(`
        SELECT
        d.id,
        d.child_id AS childId,
        d.uploaded_by AS uploadedBy,
        u.name AS uploadedByName,
        d.original_name AS originalName,
        d.mime_type AS mimeType,
        d.file_size AS fileSize,
        d.uploaded_at AS uploadedAt
      FROM documents d
      LEFT JOIN users u ON u.id = d.uploaded_by
      WHERE d.child_id = ?
      AND (? = 'parent' OR EXISTS (
        SELECT 1 FROM document_shares ds WHERE ds.document_id = d.id AND ds.specialist_id = ?
      ))
      ORDER BY d.uploaded_at DESC, d.id DESC
      `).all(childId, req.user.role, req.user.id);

      return res.set('Cache-Control', 'no-store').status(200).json(documents);
    } catch (error) {
      console.error('Document listing failed:', error);
      return res.status(500).json({
        error: 'Could not retrieve documents.'
      });
    }
  }
);

// Belgeyi güvenli şekilde indir
app.get(
  '/api/documents/:childId/:documentId/download',
  authenticateToken,
  authorizeRoles('parent', 'specialist'),
  requireChildAccess,
  (req, res) => {
    const childId = Number(req.params.childId);
    const documentId = Number(req.params.documentId);

    if (!Number.isSafeInteger(documentId) || documentId <= 0) {
      return res.status(400).json({
        error: 'Invalid document ID.'
      });
    }

    try {
      const document = db.prepare(`
        SELECT original_name, stored_name
        FROM documents
        WHERE id = ? AND child_id = ?
      `).get(documentId, childId);

      if (!document) {
        return res.status(404).json({
          error: 'Document not found.'
        });
      }

      if (req.user.role === 'specialist' &&
          !db.prepare('SELECT 1 FROM document_shares WHERE document_id = ? AND specialist_id = ?').get(documentId, req.user.id)) {
        return res.status(403).json({ error: 'No permission for this document.' });
      }

      // Veritabanındaki dosya adı klasör dışına çıkamamalı
      if (
        path.basename(document.stored_name) !== document.stored_name ||
        document.stored_name === '.' ||
        document.stored_name === '..'
      ) {
        return res.status(500).json({
          error: 'Invalid stored file.'
        });
      }

      const filePath = path.join(documentUploadDir, document.stored_name);

      res.set('Cache-Control', 'no-store');
      return res.download(
        filePath,
        document.original_name,
        (error) => {
          if (error) {
            console.error('Document download failed:', error);

            if (!res.headersSent) {
              return res.status(
                error.code === 'ENOENT' ? 404 : 500
              ).json({
                error: 'Could not download document.'
              });
            }
          }
        }
      );
    } catch (error) {
      console.error('Document retrieval failed:', error);
      return res.status(500).json({
        error: 'Could not retrieve document.'
      });
    }
  }
);

// G3-97: only a linked parent may manage document sharing.
function requireDocumentForSharing(req, res, next) {
  const documentId = Number(req.params.documentId);
  if (!Number.isSafeInteger(documentId) || documentId < 1) {
    return res.status(400).json({ error: 'Invalid document ID.' });
  }
  const document = db.prepare('SELECT id FROM documents WHERE id = ? AND child_id = ?')
    .get(documentId, Number(req.params.childId));
  if (!document) return res.status(404).json({ error: 'Document not found.' });
  next();
}

app.get('/api/documents/:childId/:documentId/sharing',
  authenticateToken, authorizeRoles('parent'), requireChildAccess, requireDocumentForSharing,
  (req, res) => {
    const specialists = db.prepare(`
      SELECT u.id, u.name, u.type, u.email, CASE WHEN ds.document_id IS NULL THEN 0 ELSE 1 END AS shared
      FROM relations r
      JOIN users u ON u.id = r.related_user_id AND u.role = 'specialist'
      LEFT JOIN document_shares ds ON ds.specialist_id = u.id AND ds.document_id = ?
      WHERE r.child_id = ? AND r.relation_type = 'specialist'
      ORDER BY u.name, u.id
    `).all(Number(req.params.documentId), Number(req.params.childId));
    return res.set('Cache-Control', 'no-store').json({
      specialists: specialists.map(s => ({ ...s, shared: Boolean(s.shared) }))
    });
  }
);

app.put('/api/documents/:childId/:documentId/sharing',
  authenticateToken, authorizeRoles('parent'), requireChildAccess, requireDocumentForSharing,
  (req, res) => {
    const { specialistIds } = req.body || {};
    if (!Array.isArray(specialistIds) || specialistIds.some(id => !Number.isSafeInteger(id) || id < 1)
        || new Set(specialistIds).size !== specialistIds.length) {
      return res.status(400).json({ error: 'Invalid specialist list.' });
    }
    const childId = Number(req.params.childId);
    const documentId = Number(req.params.documentId);
    const linked = new Set(db.prepare(`
      SELECT u.id FROM relations r JOIN users u ON u.id = r.related_user_id
      WHERE r.child_id = ? AND r.relation_type = 'specialist' AND u.role = 'specialist'
    `).all(childId).map(u => u.id));
    if (specialistIds.some(id => !linked.has(id))) {
      return res.status(400).json({ error: 'Only specialists linked to this child can be selected.' });
    }
    db.transaction(() => {
      db.prepare('DELETE FROM document_shares WHERE document_id = ?').run(documentId);
      const insert = db.prepare('INSERT INTO document_shares (document_id, specialist_id) VALUES (?, ?)');
      for (const id of specialistIds) insert.run(documentId, id);
    })();
    return res.json({ specialistIds });
  }
);

// ===== BONUS: AI görev önerileri =====
// Seçilen aralıktaki görev ve gözlemlere bakıp en fazla 3 görev ÖNERİSİ döner.
// Öneriyi görev olarak atamak için mevcut POST /api/children/:childId/tasks kullanılır (insan karar verir).
app.post('/api/children/:childId/ai-task-suggestions',
  authenticateToken,
  authorizeRoles('parent', 'specialist'),
  requireChildAccess,
  async (req, res) => {
    const childId = Number(req.params.childId);

    // Tarih verilmezse bu hafta kullanılır (özet endpoint'iyle aynı yardımcı)
    let { from, to } = req.query;
    if (from === undefined && to === undefined) {
      ({ from, to } = getCurrentWeekRange());
    }

    if (!isValidDate(from) || !isValidDate(to) || from > to) {
      return res.status(400).json({ error: 'from and to must be valid YYYY-MM-DD dates and from must not be after to.' });
    }

    // Kayıtlar istemciden değil, sadece yetkili çocuğun id'sine göre veritabanından alınır
    const tasks = db.prepare(
      `SELECT task_id, title, description, area, due_date, status
       FROM tasks
       WHERE child_id = ? AND due_date BETWEEN ? AND ?
       ORDER BY due_date`
    ).all(childId, from, to);

    const observations = db.prepare(
      `SELECT id, observation_date, content, is_edited
       FROM observations
       WHERE child_id = ? AND observation_date BETWEEN ? AND ?
       ORDER BY observation_date, id`
    ).all(childId, from, to);

    // Yapay zekâya sadece gerekli alanlar gider (e-posta, kullanıcı id'leri gitmez)
    const records = [
      ...tasks.map((task) => ({
        id: `task-${task.task_id}`,
        type: 'task',
        title: task.title,
        description: task.description,
        area: task.area,
        dueDate: task.due_date,
        status: task.status,
      })),
      ...observations.map((observation) => ({
        id: `observation-${observation.id}`,
        type: 'observation',
        date: observation.observation_date,
        content: observation.content,
        edited: observation.is_edited === 1,
      })),
    ];

    // Kayıt yoksa yapay zekâya gitme
    if (records.length === 0) {
      return res.status(200).json({
        generated: false,
        message: 'No records to base suggestions on for this period.',
        from,
        to,
        suggestions: [],
      });
    }

    try {
      const result = await generateTaskSuggestions({ role: req.user.role, records });
      return res.status(200).json({ generated: true, ...result, from, to });
    } catch (error) {
      console.error('AI task suggestions failed:', error.message);
      return res.status(502).json({ error: 'AI task suggestions could not be generated.' });
    }
  }
);


module.exports = app; // app nesnesini dışarıya açıyoruz, daha sonra server.js kullanacak.
