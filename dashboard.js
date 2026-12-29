const express = require("express");
const session = require("express-session");
const crypto = require("crypto");
const db = require("./db");

const app = express();
const DEFAULT_GUILD_ID = process.env.DEFAULT_GUILD_ID || "";
const OWNER_USERNAME = process.env.OWNER_USERNAME || "admin";
const OWNER_PASSWORD = process.env.OWNER_PASSWORD || "";
const SESSION_SECRET =
  process.env.SESSION_SECRET || crypto.randomBytes(32).toString("hex");

app.set("trust proxy", 1);
app.use(express.json({ limit: "2mb" }));
app.use(express.urlencoded({ extended: true }));

app.use(session({
  name: "dorosia.sid",
  secret: SESSION_SECRET,
  resave: false,
  saveUninitialized: false,
  cookie: {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    maxAge: 24 * 60 * 60 * 1000
  }
}));

function escapeHtml(value = "") {
  return String(value).replace(/[&<>"']/g, char => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;",
    '"': "&quot;", "'": "&#39;"
  }[char]));
}

function requireLogin(req, res, next) {
  if (req.session && req.session.loggedIn === true) return next();
  return res.redirect("/");
}

function apiAuth(req, res, next) {
  if (req.session && req.session.loggedIn === true) return next();
  return res.status(401).json({ success: false, message: "Please log in first." });
}

function requireGuild(req, res, next) {
  if (!DEFAULT_GUILD_ID) {
    return res.status(503).json({
      success: false,
      message: "Dashboard setup is incomplete: DEFAULT_GUILD_ID is missing."
    });
  }
  next();
}

function requireGuildPage(req, res, next) {
  if (!DEFAULT_GUILD_ID) {
    return res.status(503).send(
      "Dashboard setup is incomplete. Please configure DEFAULT_GUILD_ID."
    );
  }
  next();
}

function makeQuizCode() {
  return crypto.randomBytes(4).toString("hex").toUpperCase();
}

async function createUniqueQuizCode() {
  for (let i = 0; i < 10; i++) {
    const code = makeQuizCode();
    const found = await db.query(
      "SELECT id FROM quizzes WHERE quiz_code = $1",
      [code]
    );
    if (found.rowCount === 0) return code;
  }
  throw new Error("Could not generate a unique quiz code.");
}

function pageTemplate(title, content, extraScript = "") {
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escapeHtml(title)} | Dorosia</title>
<style>
*{box-sizing:border-box}
body{margin:0;min-height:100vh;font-family:Arial,sans-serif;color:#f8efff;
background:radial-gradient(circle at 8% 5%,#59346f,transparent 38%),
radial-gradient(circle at 95% 95%,#49305f,transparent 35%),#170f27}
a{color:#e5caff;text-decoration:none}button,input,textarea,select{font:inherit}
.layout{display:flex;min-height:100vh}
.sidebar{width:245px;flex-shrink:0;padding:28px 18px;background:rgba(22,13,36,.92);
border-right:1px solid rgba(220,190,255,.14)}
.brand{font-size:23px;font-weight:bold;color:#f0d8ff;margin-bottom:8px}
.subtitle{color:#bba7d1;font-size:12px;margin-bottom:30px}
.nav a{display:block;padding:12px 14px;margin:7px 0;border-radius:12px;color:#d9c6ed}
.nav a:hover,.nav a.active{background:rgba(190,145,255,.18);color:white}
.main{flex:1;padding:32px;min-width:0}
.topbar{display:flex;align-items:center;justify-content:space-between;gap:15px;margin-bottom:28px}
h1{margin:0;font-size:28px}h2{color:#ead5ff;margin-top:0}
.muted{color:#bbaacb}
.card{padding:22px;margin-bottom:20px;border-radius:18px;background:rgba(255,255,255,.065);
border:1px solid rgba(225,195,255,.14);box-shadow:0 12px 35px rgba(0,0,0,.15)}
.grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(170px,1fr));gap:16px}
.button{display:inline-block;border:0;padding:11px 17px;border-radius:12px;
background:linear-gradient(120deg,#b78bff,#ed9fdb);color:#241432;font-weight:bold;cursor:pointer}
.button:hover{filter:brightness(1.08)}
.button.secondary{background:rgba(220,190,255,.15);color:#f2e5ff;border:1px solid rgba(220,190,255,.2)}
input,textarea,select{width:100%;padding:12px;margin:7px 0 15px;color:#fff;background:#241832;
border:1px solid #59436e;border-radius:10px;outline:none}
textarea{min-height:100px;resize:vertical}label{display:block;color:#e6d4f7;font-size:13px}
table{width:100%;border-collapse:collapse}th,td{text-align:left;padding:13px 10px;
border-bottom:1px solid rgba(230,205,255,.12)}th{color:#d9baff}
.status{display:inline-block;padding:5px 10px;border-radius:20px;
background:rgba(190,145,255,.16);color:#e8d3ff;font-size:12px}
.login-wrap{width:min(420px,calc(100% - 32px));margin:10vh auto}
.login-wrap .card{padding:30px}.empty{text-align:center;padding:30px 12px;color:#bbaacb}
.message{min-height:20px;color:#d9c6ed}
@media(max-width:760px){.layout{display:block}.sidebar{width:100%;border-right:0;
border-bottom:1px solid rgba(220,190,255,.14)}.nav{display:flex;flex-wrap:wrap;gap:5px}
.nav a{padding:9px 11px;font-size:13px}.main{padding:20px 14px}.topbar{align-items:flex-start;flex-direction:column}}
</style>
</head>
<body>
${content}
${extraScript}
</body></html>`;
}

function dashboardLayout(content, active = "Overview", extraScript = "") {
  const links = [
    ["Overview", "/dashboard"],
    ["Quiz Management", "/dashboard#quizzes"],
    ["Create Quiz", "/dashboard#create"],
    ["Decor Studio", "/dashboard#decor"],
    ["Leaderboard", "/dashboard#leaderboard"],
    ["Quiz History", "/dashboard#history"],
    ["Staff Management", "/dashboard#staff"],
    ["Activity & Analytics", "/dashboard#analytics"],
    ["Settings", "/dashboard#settings"]
  ];

  const nav = links.map(([name, url]) =>
    `<a href="${url}" class="${active === name ? "active" : ""}">${name}</a>`
  ).join("");
    return pageTemplate(active, `
  <div class="layout">
    <aside class="sidebar">
      <div class="brand">Dorosia ݁ ˖Ი𐑼⋆</div>
      <div class="subtitle">A little world of quizzes ✦</div>
      <nav class="nav">${nav}</nav>
      <a class="button secondary" href="/logout" style="margin-top:25px">Log out</a>
    </aside>
    <main class="main">
      <div class="topbar">
        <div><h1>${escapeHtml(active)}</h1>
        <div class="muted">Welcome to your Lavender Dream dashboard.</div></div>
        <span class="status">Dorosia Dashboard</span>
      </div>
      ${content}
    </main>
  </div>`, extraScript);
}

// Login
app.get("/", (req, res) => {
  if (req.session && req.session.loggedIn) return res.redirect("/dashboard");

  res.send(pageTemplate("Login", `
  <div class="login-wrap"><div class="card">
    <div class="brand">Dorosia ݁ ˖Ი𐑼⋆</div>
    <p class="muted">Welcome back to your little quiz world.</p>
    <form method="POST" action="/login">
      <label>Username</label><input name="username" autocomplete="username" required>
      <label>Password</label><input name="password" type="password" autocomplete="current-password" required>
      <button class="button" type="submit" style="width:100%">Enter Dashboard ✦</button>
    </form>
    ${req.query.error ? '<p style="color:#ff9fb5">Incorrect username or password.</p>' : ""}
  </div></div>`));
});

app.post("/login", (req, res, next) => {
  const username = String(req.body.username || "");
  const password = String(req.body.password || "");
  const expected = Buffer.from(OWNER_PASSWORD);
  const supplied = Buffer.from(password);
  const passwordMatches =
    OWNER_PASSWORD.length > 0 &&
    expected.length === supplied.length &&
    crypto.timingSafeEqual(expected, supplied);

  if (!passwordMatches || username !== OWNER_USERNAME) {
    return res.redirect("/?error=1");
  }

  req.session.regenerate(err => {
    if (err) return next(err);
    req.session.loggedIn = true;
    req.session.save(saveErr => {
      if (saveErr) return next(saveErr);
      res.redirect("/dashboard");
    });
  });
});

app.get("/logout", (req, res) => {
  req.session.destroy(() => {
    res.clearCookie("dorosia.sid");
    res.redirect("/");
  });
});

// Dashboard overview
app.get("/dashboard", requireLogin, requireGuildPage, async (req, res) => {
  try {
    const result = await db.query(`
      SELECT COUNT(*)::int AS total,
        COUNT(*) FILTER (WHERE status='draft')::int AS drafts,
        COUNT(*) FILTER (WHERE status='active')::int AS active,
        COUNT(*) FILTER (WHERE status='ended')::int AS completed
      FROM quizzes WHERE guild_id=$1
    `, [DEFAULT_GUILD_ID]);

    const stats = result.rows[0];
    const content = `
      <div class="grid">
        <div class="card"><div class="muted">Total Quizzes</div><h2>${stats.total}</h2></div>
        <div class="card"><div class="muted">Drafts</div><h2>${stats.drafts}</h2></div>
        <div class="card"><div class="muted">Active Quizzes</div><h2>${stats.active}</h2></div>
        <div class="card"><div class="muted">Completed</div><h2>${stats.completed}</h2></div>
      </div>
      <div class="card" id="create">
        <h2>Create a new quiz ✦</h2>
        <p class="muted">Create your quiz and continue editing it in Quiz Studio.</p>
        <form id="createQuizForm">
          <label>Quiz Title</label><input name="title" maxlength="100" placeholder="Example: Christmas Quiz" required>
          <label>Category</label>
          <select name="category">
            <option>Text Quiz</option><option>General Knowledge</option>
            <option>Entertainment</option><option>Seasonal</option><option>Custom</option>
          </select>
          <button class="button" type="submit">Create Quiz</button>
        </form><p id="createMessage" class="message"></p>
      </div>
      <div class="card" id="quizzes">
        <h2>Quiz Management</h2><div id="quizList" class="muted">Loading quizzes...</div>
      </div>
      <div class="card"><h2>Quick Guide</h2>
        <p>✦ Create your quiz here.</p><p>✦ Add questions and answers in Quiz Studio.</p>
        <p>✦ Customize the appearance in Decor Studio.</p><p>✦ Use Discord slash commands to control quiz sessions.</p>
      </div>
      <div class="card" id="decor"><h2>Decor Studio</h2><p class="muted">Theme customization is the next dashboard module.</p></div>
      <div class="card" id="leaderboard"><h2>Leaderboard</h2><p class="muted">Quiz scoreboards will be added in a later update.</p></div>
      <div class="card" id="history"><h2>Quiz History</h2><p class="muted">Completed quiz records will be added in a later update.</p></div>
      <div class="card" id="staff"><h2>Staff Management</h2><p class="muted">Staff tools will be added in a later update.</p></div>
      <div class="card" id="analytics"><h2>Activity & Analytics</h2><p class="muted">Activity statistics will be added in a later update.</p></div>
      <div class="card" id="settings"><h2>Settings</h2><p class="muted">Dashboard settings will be expanded later.</p></div>`;

    const script = `<script>
    document.addEventListener("DOMContentLoaded", () => {
      const form = document.getElementById("createQuizForm");
      const message = document.getElementById("createMessage");
      const list = document.getElementById("quizList");

      form.addEventListener("submit", async event => {
        event.preventDefault();
        const values = Object.fromEntries(new FormData(form).entries());
        message.textContent = "Creating your quiz...";
        try {
          const response = await fetch("/api/quizzes", {
            method:"POST", headers:{"Content-Type":"application/json"},
            body:JSON.stringify(values)
          });
          const data = await response.json();
          if (!response.ok || !data.success) throw new Error(data.message || "Could not create quiz.");
          window.location.href = "/dashboard/quiz/" + encodeURIComponent(data.quiz.id);
        } catch (error) { message.textContent = error.message; }
      });

      async function loadQuizzes() {
        try {
          const response = await fetch("/api/quizzes");
          const data = await response.json();
          if (!response.ok || !data.success) throw new Error(data.message || "Could not load quizzes.");
          if (!data.quizzes.length) {
            list.innerHTML = "<div class='empty'>No quizzes created yet.</div>";
            return;
          }
          const safe = value => String(value ?? "").replace(/[&<>"']/g, c => ({
            "&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"
          }[c]));
          list.innerHTML = "<div style='overflow-x:auto'><table><thead><tr><th>Quiz</th><th>Code</th><th>Status</th><th>Action</th></tr></thead><tbody>" +
            data.quizzes.map(q => "<tr><td>"+safe(q.title)+"</td><td>"+safe(q.quiz_code)+
            "</td><td><span class='status'>"+safe(q.status)+"</span></td><td><a href='/dashboard/quiz/"+
            encodeURIComponent(q.id)+"'>Open Studio →</a></td></tr>").join("") +
            "</tbody></table></div>";
        } catch (error) { list.textContent = error.message; }
      }
      loadQuizzes();
    });
    </script>`;

    res.send(dashboardLayout(content, "Overview", script));
  } catch (error) {
    console.error("Dashboard error:", error);
    res.status(500).send("Could not load dashboard.");
  }
});

// List quizzes for this server only
app.get("/api/quizzes", apiAuth, requireGuild, async (req, res) => {
  try {
    const result = await db.query(
      `SELECT id, quiz_code, title, category, status, created_at
       FROM quizzes WHERE guild_id=$1 ORDER BY created_at DESC`,
      [DEFAULT_GUILD_ID]
    );
    res.json({ success: true, quizzes: result.rows });
  } catch (error) {
    console.error("Quiz list error:", error);
    res.status(500).json({ success: false, message: "Could not load quizzes." });
  }
});

// Create quiz
app.post("/api/quizzes", apiAuth, requireGuild, async (req, res) => {
  try {
    const title = String(req.body.title || "").trim();
    const category = String(req.body.category || "Text Quiz").trim();

    if (!title || title.length > 100 || category.length > 60) {
      return res.status(400).json({ success: false, message: "Enter a valid quiz title and category." });
    }

    const code = await createUniqueQuizCode();
    const result = await db.query(
      `INSERT INTO quizzes (guild_id,quiz_code,title,category)
       VALUES ($1,$2,$3,$4)
       RETURNING id,quiz_code,title,category,status`,
      [DEFAULT_GUILD_ID, code, title, category]
    );
    res.json({ success: true, quiz: result.rows[0] });
  } catch (error) {
    console.error("Create quiz error:", error);
    res.status(500).json({ success: false, message: "Could not create quiz." });
  }
});

// Get quiz and questions; enforce server ownership
app.get("/api/quizzes/:id", apiAuth, requireGuild, async (req, res) => {
  try {
    const quizId = Number(req.params.id);
    if (!Number.isSafeInteger(quizId) || quizId < 1) {
      return res.status(400).json({ success: false, message: "Invalid quiz ID." });
    }

    const quizResult = await db.query(
      "SELECT * FROM quizzes WHERE id=$1 AND guild_id=$2",
      [quizId, DEFAULT_GUILD_ID]
    );
    if (!quizResult.rowCount) {
      return res.status(404).json({ success: false, message: "Quiz not found." });
    }

    const questions = await db.query(
      `SELECT id,question_order,question,options,correct_answer,points,timer,media_url
       FROM quiz_questions WHERE quiz_id=$1 ORDER BY question_order`,
      [quizId]
    );
    res.json({ success: true, quiz: quizResult.rows[0], questions: questions.rows });
  } catch (error) {
    console.error("Get quiz error:", error);
    res.status(500).json({ success: false, message: "Could not load quiz." });
  }
});

// Update quiz settings
app.put("/api/quizzes/:id", apiAuth, requireGuild, async (req, res) => {
  try {
    const quizId = Number(req.params.id);
    if (!Number.isSafeInteger(quizId) || quizId < 1) {
      return res.status(400).json({ success: false, message: "Invalid quiz ID." });
    }

    const existing = await db.query(
      "SELECT status FROM quizzes WHERE id=$1 AND guild_id=$2",
      [quizId, DEFAULT_GUILD_ID]
    );
    if (!existing.rowCount) return res.status(404).json({ success: false, message: "Quiz not found." });
    if (existing.rows[0].status === "active") {
      return res.status(400).json({ success: false, message: "End or pause the quiz before editing settings." });
    }

    const title = String(req.body.title || "").trim();
    const category = String(req.body.category || "Text Quiz").trim();
    const answerMode = String(req.body.answer_mode || "Button Mode");
    const instructions = String(req.body.instructions || "");
    const defaultPoints = Number(req.body.default_points);
    const defaultTimer = Number(req.body.default_timer);

    if (!title || title.length > 100 || category.length > 60 || instructions.length > 2000) {
      return res.status(400).json({ success: false, message: "Check the title, category, or instructions length." });
    }
    if (!["Button Mode", "Text Mode"].includes(answerMode)) {
      return res.status(400).json({ success: false, message: "Invalid answer mode." });
    }
    if (!Number.isInteger(defaultPoints) || defaultPoints < 1 || defaultPoints > 1000 ||
        !Number.isInteger(defaultTimer) || defaultTimer < 5 || defaultTimer > 600) {
      return res.status(400).json({ success: false, message: "Points must be 1–1000 and timer 5–600 seconds." });
    }

    const result = await db.query(
      `UPDATE quizzes SET title=$1,category=$2,answer_mode=$3,instructions=$4,
       default_points=$5,default_timer=$6
       WHERE id=$7 AND guild_id=$8 RETURNING *`,
      [title, category, answerMode, instructions, defaultPoints, defaultTimer, quizId, DEFAULT_GUILD_ID]
    );
    res.json({ success: true, quiz: result.rows[0] });
  } catch (error) {
    console.error("Update quiz error:", error);
    res.status(500).json({ success: false, message: "Could not update quiz." });
  }
});

// Add question
app.post("/api/quizzes/:id/questions", apiAuth, requireGuild, async (req, res) => {
  try {
    const quizId = Number(req.params.id);
    if (!Number.isSafeInteger(quizId) || quizId < 1) {
      return res.status(400).json({ success: false, message: "Invalid quiz ID." });
    }

    const quizResult = await db.query(
      "SELECT status,default_points,default_timer FROM quizzes WHERE id=$1 AND guild_id=$2",
      [quizId, DEFAULT_GUILD_ID]
          );
    if (!quizResult.rowCount) return res.status(404).json({ success: false, message: "Quiz not found." });
    const quiz = quizResult.rows[0];
    if (quiz.status === "active") {
      return res.status(400).json({ success: false, message: "Pause or end the quiz before adding questions." });
    }

    const question = String(req.body.question || "").trim();
    const options = Array.isArray(req.body.options)
      ? req.body.options.map(v => String(v).trim()).filter(Boolean)
      : [];
    const correctAnswer = String(req.body.correct_answer || "").trim();
    const points = req.body.points === "" || req.body.points == null
      ? Number(quiz.default_points) : Number(req.body.points);
    const timer = req.body.timer === "" || req.body.timer == null
      ? Number(quiz.default_timer) : Number(req.body.timer);
    const mediaUrl = req.body.media_url ? String(req.body.media_url).trim() : null;

    if (!question || question.length > 1000) {
      return res.status(400).json({ success: false, message: "Question must be between 1 and 1000 characters." });
    }
    if (options.length < 2 || options.length > 10 || options.some(v => v.length > 200)) {
      return res.status(400).json({ success: false, message: "Add 2–10 options; each option must be 200 characters or fewer." });
    }
    if (new Set(options).size !== options.length) {
      return res.status(400).json({ success: false, message: "Options must be unique." });
    }
    if (!options.includes(correctAnswer)) {
      return res.status(400).json({ success: false, message: "Correct answer must match one option exactly." });
    }
    if (!Number.isInteger(points) || points < 1 || points > 1000 ||
        !Number.isInteger(timer) || timer < 5 || timer > 600) {
      return res.status(400).json({ success: false, message: "Invalid points or timer." });
    }
    if (mediaUrl && (!/^https?:\/\/\S+$/i.test(mediaUrl) || mediaUrl.length > 2000)) {
      return res.status(400).json({ success: false, message: "Media URL must be a valid HTTP or HTTPS URL." });
    }

    const orderResult = await db.query(
      "SELECT COALESCE(MAX(question_order),0)+1 AS next_order FROM quiz_questions WHERE quiz_id=$1",
      [quizId]
    );
    const nextOrder = Number(orderResult.rows[0].next_order);
    const result = await db.query(
      `INSERT INTO quiz_questions
       (quiz_id,question_order,question,options,correct_answer,points,timer,media_url)
       VALUES ($1,$2,$3,$4::jsonb,$5,$6,$7,$8) RETURNING *`,
      [quizId, nextOrder, question, JSON.stringify(options), correctAnswer, points, timer, mediaUrl]
    );
    res.json({ success: true, question: result.rows[0] });
  } catch (error) {
    console.error("Add question error:", error);
    res.status(500).json({ success: false, message: "Could not add question." });
  }
});

// Delete question and safely resequence remaining questions
app.delete("/api/quizzes/:id/questions/:questionId", apiAuth, requireGuild, async (req, res) => {
  const client = await db.connect();
  try {
    const quizId = Number(req.params.id);
    const questionId = Number(req.params.questionId);
    if (!Number.isSafeInteger(quizId) || quizId < 1 ||
        !Number.isSafeInteger(questionId) || questionId < 1) {
      return res.status(400).json({ success: false, message: "Invalid quiz or question ID." });
    }

    await client.query("BEGIN");
    const quiz = await client.query(
      "SELECT status FROM quizzes WHERE id=$1 AND guild_id=$2 FOR UPDATE",
      [quizId, DEFAULT_GUILD_ID]
    );
    if (!quiz.rowCount) {
      await client.query("ROLLBACK");
      return res.status(404).json({ success: false, message: "Quiz not found." });
    }
    if (quiz.rows[0].status === "active") {
      await client.query("ROLLBACK");
      return res.status(400).json({ success: false, message: "Pause or end the quiz before deleting questions." });
    }

    const deleted = await client.query(
      "DELETE FROM quiz_questions WHERE id=$1 AND quiz_id=$2 RETURNING id",
      [questionId, quizId]
    );
    if (!deleted.rowCount) {
      await client.query("ROLLBACK");
      return res.status(404).json({ success: false, message: "Question not found." });
    }

    const remaining = await client.query(
      "SELECT id FROM quiz_questions WHERE quiz_id=$1 ORDER BY question_order,id",
      [quizId]
    );
    await client.query(
      "UPDATE quiz_questions SET question_order = -question_order WHERE quiz_id=$1",
      [quizId]
    );
    for (let i = 0; i < remaining.rows.length; i++) {
      await client.query(
        "UPDATE quiz_questions SET question_order=$1 WHERE id=$2",
        [i + 1, remaining.rows[i].id]
      );
    }

    await client.query("COMMIT");
    res.json({ success: true, message: "Question deleted." });
  } catch (error) {
    await client.query("ROLLBACK");
    console.error("Delete question error:", error);
    res.status(500).json({ success: false, message: "Could not delete question." });
  } finally {
    client.release();
  }
});

// Quiz Studio page
app.get("/dashboard/quiz/:id", requireLogin, requireGuildPage, async (req, res) => {
  try {
    const quizId = Number(req.params.id);
    if (!Number.isSafeInteger(quizId) || quizId < 1) return res.status(400).send("Invalid quiz ID.");

    const result = await db.query(
      "SELECT * FROM quizzes WHERE id=$1 AND guild_id=$2",
      [quizId, DEFAULT_GUILD_ID]
    );
    if (!result.rowCount) return res.status(404).send("Quiz not found.");

    const quiz = result.rows[0];
    const content = `
      <div class="card">
        <a href="/dashboard">← Back to Dashboard</a>
        <h2>${escapeHtml(quiz.title)}</h2>
        <p class="muted">Quiz Code: <strong>${escapeHtml(quiz.quiz_code)}</strong></p>
        <p>Status: <span class="status">${escapeHtml(quiz.status)}</span></p>
        <p class="muted">Use Discord slash commands to control quiz sessions.</p>
      </div>
      <div class="card"><h2>Quiz Settings</h2>
        <form id="settingsForm">
          <label>Quiz Title</label><input name="title" maxlength="100" value="${escapeHtml(quiz.title)}" required>
          <label>Category</label><input name="category" maxlength="60" value="${escapeHtml(quiz.category || "Text Quiz")}">
          <label>Answer Mode</label><select name="answer_mode">
            <option ${quiz.answer_mode === "Button Mode" ? "selected" : ""}>Button Mode</option>
            <option ${quiz.answer_mode === "Text Mode" ? "selected" : ""}>Text Mode</option>
          </select>
          <label>Instructions</label><textarea name="instructions" maxlength="2000">${escapeHtml(quiz.instructions || "")}</textarea>
          <label>Default Points</label><input type="number" name="default_points" min="1" max="1000" value="${Number(quiz.default_points || 10)}" required>
          <label>Default Timer (seconds)</label><input type="number" name="default_timer" min="5" max="600" value="${Number(quiz.default_timer || 20)}" required>
          <button class="button" type="submit">Save Settings</button>
        </form><p id="settingsMessage" class="message"></p>
      </div>
      <div class="card"><h2>Question Studio ✦</h2>
        <form id="questionForm">
          <label>Question</label><textarea name="question" maxlength="1000" required placeholder="Write your question..."></textarea>
          <label>Options (one option per line, 2–10 options)</label>
          <textarea name="options" required placeholder="Option 1&#10;Option 2&#10;Option 3"></textarea>
          <label>Correct Answer (must match an option exactly)</label><input name="correct_answer" required>
          <label>Points</label><input type="number" name="points" min="1" max="1000" value="${Number(quiz.default_points || 10)}" required>
          <label>Timer (seconds)</label><input type="number" name="timer" min="5" max="600" value="${Number(quiz.default_timer || 20)}" required>
          <label>Media URL (optional)</label><input name="media_url" type="url" placeholder="https://example.com/image.png">
          <button class="button" type="submit">Add Question</button>
        </form><p id="questionMessage" class="message"></p>
      </div>
      <div class="card"><h2>Saved Questions</h2><div id="questionList" class="muted">Loading questions...</div></div>`;

    const script = `<script>
    document.addEventListener("DOMContentLoaded", () => {
      const quizId = ${quizId};
      const settingsForm = document.getElementById("settingsForm");
      const questionForm = document.getElementById("questionForm");
      const settingsMessage = document.getElementById("settingsMessage");
      const questionMessage = document.getElementById("questionMessage");
      const questionList = document.getElementById("questionList");
      const safe = value => String(value ?? "").replace(/[&<>"']/g, c => ({
        "&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"
      }[c]));

      async function loadQuestions() {
        try {
          const response = await fetch("/api/quizzes/" + quizId);
          const data = await response.json();
          if (!response.ok || !data.success) throw new Error(data.message || "Could not load questions.");
          if (!data.questions.length) {
            questionList.innerHTML = "<div class='empty'>No questions added yet.</div>";
            return;
          }
          questionList.innerHTML = data.questions.map((q, index) =>
            "<div class='card'><strong>Q"+(index+1)+": "+safe(q.question)+"</strong>"+
            "<p class='muted'>Options: "+q.options.map(safe).join(" · ")+"</p>"+
            "<p>Correct answer: "+safe(q.correct_answer)+"</p>"+
            "<p class='muted'>Points: "+Number(q.points)+" | Timer: "+Number(q.timer)+"s</p>"+
            "<button type='button' class='button secondary' data-delete='"+Number(q.id)+"'>Delete Question</button></div>"
          ).join("");
        } catch (error) { questionList.textContent = error.message; }
      }

      settingsForm.addEventListener("submit", async event => {
        event.preventDefault();
        const values = Object.fromEntries(new FormData(settingsForm).entries());
        values.default_points = Number(values.default_points);
        values.default_timer = Number(values.default_timer);
        settingsMessage.textContent = "Saving...";
        try {
          const response = await fetch("/api/quizzes/"+quizId, {
            method:"PUT", headers:{"Content-Type":"application/json"}, body:JSON.stringify(values)
          });
          const data = await response.json();
          if (!response.ok || !data.success) throw new Error(data.message || "Could not save settings.");
          questionForm.elements.points.value = values.default_points;
          questionForm.elements.timer.value = values.default_timer;
          settingsMessage.textContent = "Settings saved successfully!";
        } catch (error) { settingsMessage.textContent = error.message; }
      });

      questionForm.addEventListener("submit", async event => {
        event.preventDefault();
        const form = new FormData(questionForm);
        const options = String(form.get("options") || "")
          .split(String.fromCharCode(10))
          .map(value => value.trim().replace(/\\r$/, ""))
          .filter(Boolean);
        const payload = {
          question:form.get("question"), options,
          correct_answer:form.get("correct_answer"),
          points:Number(form.get("points")), timer:Number(form.get("timer")),
          media_url:form.get("media_url")
        };
        questionMessage.textContent = "Adding question...";
        try {
          const response = await fetch("/api/quizzes/"+quizId+"/questions", {
            method:"POST", headers:{"Content-Type":"application/json"}, body:JSON.stringify(payload)
          });
          const data = await response.json();
          if (!response.ok || !data.success) throw new Error(data.message || "Could not add question.");
          questionMessage.textContent = "Question added!";
          questionForm.reset();
          questionForm.elements.points.value = settingsForm.elements.default_points.value;
          questionForm.elements.timer.value = settingsForm.elements.default_timer.value;
          await loadQuestions();
        } catch (error) { questionMessage.textContent = error.message; }
      });

      questionList.addEventListener("click", async event => {
        const button = event.target.closest("[data-delete]");
        if (!button) return;
        if (!confirm("Delete this question?")) return;
        button.disabled = true;
        try {
          const response = await fetch("/api/quizzes/"+quizId+"/questions/"+button.dataset.delete, {method:"DELETE"});
          const data = await response.json();
          if (!response.ok || !data.success) throw new Error(data.message || "Could not delete question.");
          await loadQuestions();
        } catch (error) { alert(error.message); button.disabled = false; }
      });
      loadQuestions();
    });
    </script>`;

    res.send(dashboardLayout(content, "Quiz Management", script));
  } catch (error) {
    console.error("Quiz editor error:", error);
    res.status(500).send("Could not open Quiz Studio.");
  }
});

// Save dashboard theme settings
app.post("/api/theme", apiAuth, requireGuild, async (req, res) => {
  try {
    const theme = req.body.theme;
    if (!theme || typeof theme !== "object" || Array.isArray(theme)) {
      return res.status(400).json({ success: false, message: "Invalid theme settings." });
    }
    if (JSON.stringify(theme).length > 10000) {
      return res.status(400).json({ success: false, message: "Theme settings are too large." });
    }

    await db.query(
      `INSERT INTO dorosia_settings (setting_key,setting_value)
       VALUES ($1,$2::jsonb)
       ON CONFLICT (setting_key) DO UPDATE SET setting_value=EXCLUDED.setting_value`,
      ["theme:" + DEFAULT_GUILD_ID, JSON.stringify(theme)]
    );
    res.json({ success: true, message: "Theme settings saved." });
  } catch (error) {
    console.error("Theme save error:", error);
    res.status(500).json({ success: false, message: "Could not save theme." });
  }
});

module.exports = app;
