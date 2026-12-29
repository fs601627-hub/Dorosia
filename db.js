const { Pool } = require("pg");

const db = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: {
    rejectUnauthorized: false
  }
});

db.on("error", (err) => {
  console.error("Database error:", err.message);
});

async function initializeDatabase() {

  const queries = [

    // SETTINGS
    `
    CREATE TABLE IF NOT EXISTS dorosia_settings (
      setting_key TEXT PRIMARY KEY,
      setting_value JSONB NOT NULL
    )
    `,

    // QUIZZES
    `
    CREATE TABLE IF NOT EXISTS quizzes (
      id BIGSERIAL PRIMARY KEY,
      guild_id TEXT NOT NULL,
      quiz_code TEXT UNIQUE NOT NULL,
      title TEXT NOT NULL,
      category TEXT DEFAULT 'Text Quiz',
      answer_mode TEXT DEFAULT 'Button Mode',
      instructions TEXT DEFAULT '',
      default_points INTEGER DEFAULT 100,
      default_timer INTEGER DEFAULT 20,
      status TEXT DEFAULT 'draft',
      channel_id TEXT,
      created_at TIMESTAMPTZ DEFAULT NOW(),
      started_at TIMESTAMPTZ,
      ended_at TIMESTAMPTZ
    )
    `,

    // QUESTIONS
    `
    CREATE TABLE IF NOT EXISTS quiz_questions (
      id BIGSERIAL PRIMARY KEY,
      quiz_id BIGINT NOT NULL REFERENCES quizzes(id) ON DELETE CASCADE,
      question_order INTEGER NOT NULL,
      question TEXT NOT NULL,
      options JSONB NOT NULL,
      correct_answer TEXT NOT NULL,
      points INTEGER DEFAULT 100,
      timer INTEGER DEFAULT 20,
      media_url TEXT,
      created_at TIMESTAMPTZ DEFAULT NOW(),
      UNIQUE(quiz_id, question_order)
    )
    `,

    // SCORES
    `
    CREATE TABLE IF NOT EXISTS quiz_scores (
      id BIGSERIAL PRIMARY KEY,
      quiz_id BIGINT NOT NULL REFERENCES quizzes(id) ON DELETE CASCADE,
      user_id TEXT NOT NULL,
      username TEXT,
      score INTEGER DEFAULT 0,
      UNIQUE(quiz_id, user_id)
    )
    `,

    // ANSWERS
    `
    CREATE TABLE IF NOT EXISTS quiz_answers (
      id BIGSERIAL PRIMARY KEY,
      quiz_id BIGINT NOT NULL REFERENCES quizzes(id) ON DELETE CASCADE,
      question_id BIGINT NOT NULL REFERENCES quiz_questions(id) ON DELETE CASCADE,
      user_id TEXT NOT NULL,
      answer TEXT NOT NULL,
      is_correct BOOLEAN DEFAULT FALSE,
      points_earned INTEGER DEFAULT 0,
      answered_at TIMESTAMPTZ DEFAULT NOW(),
      UNIQUE(question_id, user_id)
    )
    `,

    // EVENTS
    `
    CREATE TABLE IF NOT EXISTS dorosia_events (
      id BIGSERIAL PRIMARY KEY,
      guild_id TEXT NOT NULL,
      title TEXT NOT NULL,
      description TEXT DEFAULT '',
      image_url TEXT,
      capacity INTEGER,
      event_timestamp BIGINT,
      timezone TEXT,
      registration_deadline BIGINT,
      role_id TEXT,
      channel_id TEXT,
      message_id TEXT,
      status TEXT DEFAULT 'open',
      created_at TIMESTAMPTZ DEFAULT NOW()
    )
    `,

    // EVENT APPLICATIONS
    `
    CREATE TABLE IF NOT EXISTS event_applications (
      id BIGSERIAL PRIMARY KEY,
      event_id BIGINT NOT NULL REFERENCES dorosia_events(id) ON DELETE CASCADE,
      user_id TEXT NOT NULL,
      status TEXT DEFAULT 'pending',
      applied_at TIMESTAMPTZ DEFAULT NOW(),
      reviewed_by TEXT,
      reviewed_at TIMESTAMPTZ,
      UNIQUE(event_id, user_id)
    )
    `,

    // UPDATE EXISTING DATABASE DEFAULTS
    `
    ALTER TABLE quizzes
    ALTER COLUMN default_points SET DEFAULT 100
    `,

    `
    ALTER TABLE quiz_questions
    ALTER COLUMN points SET DEFAULT 100
    `

  ];

  for (const query of queries) {
    await db.query(query);
  }

  console.log("Dorosia database tables are ready!");
}

module.exports = db;
module.exports.initializeDatabase = initializeDatabase;
