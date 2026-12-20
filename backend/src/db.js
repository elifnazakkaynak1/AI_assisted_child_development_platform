// bu modül veritabanı dosyasının duracağı klasorü hazırlar 
// o dosyaya bağlanır ve veri tabanı işlemlerini yapar.

const Database = require('better-sqlite3');
const fs = require('fs');
const path = require('path');

const defaultDbPath = path.join(__dirname, '..', 'data', 'app.db');
const dbPath = process.env.DB_PATH || defaultDbPath;

if (dbPath !== ':memory:') {
  fs.mkdirSync(path.dirname(dbPath), { recursive: true });
}

const db = new Database(dbPath);

db.exec(`
  CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    email TEXT NOT NULL UNIQUE,
    password_hash TEXT NOT NULL,
    role TEXT NOT NULL CHECK (role IN ('parent', 'specialist', 'child')),
    type TEXT
  );

  CREATE TABLE IF NOT EXISTS relations (
    child_id INTEGER NOT NULL,
    related_user_id INTEGER NOT NULL,
    relation_type TEXT NOT NULL CHECK (relation_type IN ('parent', 'specialist')),
    PRIMARY KEY (child_id, related_user_id),
    FOREIGN KEY (child_id) REFERENCES users(id) ON DELETE CASCADE,
    FOREIGN KEY (related_user_id) REFERENCES users(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS events (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    child_id INTEGER NOT NULL,
    title TEXT NOT NULL,
    event_date TEXT NOT NULL,
    start_time TEXT NOT NULL,
    end_time TEXT NOT NULL,
    created_by INTEGER NOT NULL,

    FOREIGN KEY (child_id) REFERENCES users(id) ON DELETE CASCADE,
    FOREIGN KEY (created_by) REFERENCES users(id)
  );


  CREATE TABLE IF NOT EXISTS tasks (
    task_id INTEGER PRIMARY KEY AUTOINCREMENT,
    child_id INTEGER NOT NULL,
    assigned_by INTEGER NOT NULL,
    title TEXT NOT NULL,
    description TEXT,

    area TEXT NOT NULL
      CHECK (area IN (
        'academic',
        'language',
        'motor',
       'social-emotional',
        'self-care'
     )),

    due_date TEXT NOT NULL,

    status TEXT NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'completed', 'waiting_for_parent_approval')),
    requires_parent_approval INTEGER NOT NULL DEFAULT 0 CHECK (requires_parent_approval IN (0, 1)),

    assigned_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    completed_at TEXT,

    FOREIGN KEY (child_id) REFERENCES users(id) ON DELETE CASCADE,
    FOREIGN KEY (assigned_by) REFERENCES users(id)
  );

  CREATE TABLE IF NOT EXISTS observations (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    child_id INTEGER NOT NULL,
    specialist_id INTEGER NOT NULL,
    observation_date TEXT NOT NULL,
    content TEXT NOT NULL,
    is_edited INTEGER NOT NULL DEFAULT 0 CHECK (is_edited IN (0, 1)),
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,

    FOREIGN KEY (child_id) REFERENCES users(id) ON DELETE CASCADE,
    FOREIGN KEY (specialist_id) REFERENCES users(id)
  );

  CREATE TABLE IF NOT EXISTS observation_history (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    observation_id INTEGER NOT NULL,
    previous_date TEXT NOT NULL,
    previous_content TEXT NOT NULL,
    edited_by INTEGER NOT NULL,
    edited_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,

    FOREIGN KEY (observation_id) REFERENCES observations(id) ON DELETE CASCADE,
    FOREIGN KEY (edited_by) REFERENCES users(id)
  );

  CREATE TABLE IF NOT EXISTS documents (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    child_id INTEGER NOT NULL,
    uploaded_by INTEGER NOT NULL,
    original_name TEXT NOT NULL,
    stored_name TEXT NOT NULL UNIQUE,
    mime_type TEXT NOT NULL,
    file_size INTEGER NOT NULL,
    uploaded_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,

    FOREIGN KEY (child_id) REFERENCES users(id) ON DELETE CASCADE,
    FOREIGN KEY (uploaded_by) REFERENCES users(id)
  );



`);

// G3-93: AI özeti geri bildirimleri
// db.js içinde, `module.exports = db;` satırının HEMEN ÜSTÜNE ekle.
db.exec(`
  CREATE TABLE IF NOT EXISTS ai_feedback (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    child_id INTEGER NOT NULL,
    user_id INTEGER NOT NULL,
    role TEXT NOT NULL,
    rating TEXT NOT NULL CHECK (rating IN ('helpful', 'incorrect')),
    from_date TEXT NOT NULL,
    to_date TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    UNIQUE (child_id, user_id, from_date, to_date),
    FOREIGN KEY (child_id) REFERENCES users(id) ON DELETE CASCADE,
    FOREIGN KEY (user_id) REFERENCES users(id)
  );
`);


// G3-71: migrate existing task records without reseeding.
if (!db.prepare('PRAGMA table_info(tasks)').all().some(c => c.name === 'requires_parent_approval')) {
  db.transaction(() => {
    const sequence = db.prepare("SELECT seq FROM sqlite_sequence WHERE name = 'tasks'").get()?.seq || 0;
    db.exec(`CREATE TABLE tasks_g371_new (
    task_id INTEGER PRIMARY KEY AUTOINCREMENT,
    child_id INTEGER NOT NULL,
    assigned_by INTEGER NOT NULL,
    title TEXT NOT NULL,
    description TEXT,

    area TEXT NOT NULL
      CHECK (area IN (
        'academic',
        'language',
        'motor',
       'social-emotional',
        'self-care'
     )),

    due_date TEXT NOT NULL,

    status TEXT NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'completed', 'waiting_for_parent_approval')),
    requires_parent_approval INTEGER NOT NULL DEFAULT 0 CHECK (requires_parent_approval IN (0, 1)),

    assigned_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    completed_at TEXT,

    FOREIGN KEY (child_id) REFERENCES users(id) ON DELETE CASCADE,
    FOREIGN KEY (assigned_by) REFERENCES users(id)
  );
      INSERT INTO tasks_g371_new (task_id, child_id, assigned_by, title, description, area, due_date, status, assigned_at, completed_at) SELECT task_id, child_id, assigned_by, title, description, area, due_date, status, assigned_at, completed_at FROM tasks;
      DROP TABLE tasks;
      ALTER TABLE tasks_g371_new RENAME TO tasks;
    `);
    db.prepare("UPDATE sqlite_sequence SET seq = MAX(seq, ?) WHERE name = 'tasks'").run(sequence);
  })();
}

// G3-70: existing tasks remain non-recurring; no reseed is required.
if (!db.prepare('PRAGMA table_info(tasks)').all().some(c => c.name === 'recurrence_rule')) {
  db.exec('ALTER TABLE tasks ADD COLUMN recurrence_rule TEXT');
}

// G3-97: preserve previous document access on the first migration only.
if (!db.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'document_shares'").get()) {
  db.transaction(() => {
    db.exec(`
      CREATE TABLE document_shares (
        document_id INTEGER NOT NULL REFERENCES documents(id) ON DELETE CASCADE,
        specialist_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        PRIMARY KEY (document_id, specialist_id)
      );
      INSERT INTO document_shares (document_id, specialist_id)
      SELECT d.id, r.related_user_id
      FROM documents d
      JOIN relations r ON r.child_id = d.child_id AND r.relation_type = 'specialist'
      JOIN users u ON u.id = r.related_user_id AND u.role = 'specialist';
    `);
  })();
}

module.exports = db;
