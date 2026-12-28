const express = require("express");
const session = require("express-session");
const crypto = require("crypto");
const db = require("./db");

const app = express();

app.set("trust proxy", 1);
app.use(express.json({ limit: "2mb" }));
app.use(express.urlencoded({ extended: true }));

app.use(session({
  secret: process.env.SESSION_SECRET || "change-this-secret",
  resave: false,
  saveUninitialized: false,
  cookie: {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    maxAge: 24 * 60 * 60 * 1000
  }
}));

const OWNER_USERNAME = process.env.OWNER_USERNAME || "admin";
const OWNER_PASSWORD = process.env.OWNER_PASSWORD || "";

const DEFAULT_GUILD_ID = process.env.DEFAULT_GUILD_ID || "";

function escapeHtml(value = "") {
  return String(value).replace(/[&<>"']/g, (char) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;"
  }[char]));
}

function requireLogin(req, res, next) {
  if (req.session && req.session.loggedIn) {
    return next();
  }

  return res.redirect("/");
}

function apiAuth(req, res, next) {
  if (req.session && req.session.loggedIn) {
    return next();
  }

  return res.status(401).json({
    success: false,
    message: "Please log in first."
  });
}

function requireGuild(req, res, next) {
  if (!DEFAULT_GUILD_ID) {
    return res.status(400).json({
      success: false,
      message: "DEFAULT_GUILD_ID is missing in environment variables."
    });
  }

  next();
}

function makeQuizCode() {
  return crypto.randomBytes(4).toString("hex").toUpperCase();
}

async function createUniqueQuizCode() {
  for (let attempt = 0; attempt < 10; attempt++) {
    const code = makeQuizCode();

    const result = await db.query(
      "SELECT id FROM quizzes WHERE quiz_code = $1",
      [code]
    );

    if (result.rowCount === 0) {
      return code;
    }
  }

  throw new Error("Could not generate a unique quiz code.");
}

function pageTemplate(title, content) {
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>${escapeHtml(title)} | Dorosia</title>
  <style>
    * {
      box-sizing: border-box;
    }

    body {
      margin: 0;
      min-height: 100vh;
      font-family: Arial, sans-serif;
      color: #f8efff;
      background:
        radial-gradient(circle at top left, #59346f, transparent 38%),
        radial-gradient(circle at bottom right, #49305f, transparent 35%),
        #170f27;
    }

    a {
      color: #e5caff;
      text-decoration: none;
    }

    button, input, textarea, select {
      font: inherit;
    }

    .layout {
      display: flex;
      min-height: 100vh;
    }

    .sidebar {
      width: 245px;
      padding: 28px 18px;
      background: rgba(22, 13, 36, .92);
      border-right: 1px solid rgba(220, 190, 255, .14);
    }

    .brand {
      font-size: 23px;
      font-weight: bold;
      color: #f0d8ff;
      margin-bottom: 8px;
    }

    .subtitle {
      color: #bba7d1;
      font-size: 12px;
      margin-bottom: 30px;
    }

    .nav a {
      display: block;
      padding: 12px 14px;
      margin: 7px 0;
      border-radius: 12px;
      color: #d9c6ed;
      transition: .2s;
    }

    .nav a:hover {
      background: rgba(190, 145, 255, .16);
      color: white;
    }

    .main {
      flex: 1;
      padding: 32px;
      min-width: 0;
    }

    .topbar {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 15px;
      margin-bottom: 28px;
    }

    h1 {
      margin: 0;
      font-size: 28px;
    }

    h2 {
      color: #ead5ff;
    }

    .muted {
      color: #bbaacb;
    }

    .card {
      padding: 22px;
      margin-bottom: 20px;
      border-radius: 18px;
      background: rgba(255, 255, 255, .065);
      border: 1px solid rgba(225, 195, 255, .14);
      box-shadow: 0 12px 35px rgba(0, 0, 0, .15);
    }

    .grid {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(190px, 1fr));
      gap: 16px;
    }

    .button {
      display: inline-block;
      border: 0;
      padding: 11px 17px;
      border-radius: 12px;
      background: linear-gradient(120deg, #b78bff, #ed9fdb);
      color: #241432;
      font-weight: bold;
      cursor: pointer;
    }

    .button:hover {
      filter: brightness(1.08);
    }

    .button.secondary {
      background: rgba(220, 190, 255, .15);
      color: #f2e5ff;
      border: 1px solid rgba(220, 190, 255, .2);
    }

    input, textarea, select {
      width: 100%;
      padding: 12px;
      margin: 7px 0 15px;
      color: #fff;
      background: #241832;
      border: 1px solid #59436e;
      border-radius: 10px;
      outline: none;
    }

    textarea {
      min-height: 100px;
      resize: vertical;
    }

    label {
      display: block;
      color: #e6d4f7;
      font-size: 13px;
    }

    table {
      width: 100%;
      border-collapse: collapse;
    }

    th, td {
      text-align: left;
      padding: 13px 10px;
      border-bottom: 1px solid rgba(230, 205, 255, .12);
    }

    th {
      color: #d9baff;
    }

    .status {
      display: inline-block;
      padding: 5px 10px;
      border-radius: 20px;
      background: rgba(190, 145, 255, .16);
      color: #e8d3ff;
      font-size: 12px;
    }

    .login-wrap {
      width: min(420px, calc(100% - 32px));
      margin: 10vh auto;
    }

    .login-wrap .card {
      padding: 30px;
    }

    .empty {
      text-align: center;
      padding: 35px 15px;
      color: #bbaacb;
    }

    @media (max-width: 760px) {
      .layout {
        display: block;
      }

      .sidebar {
        width: 100%;
        border-right: 0;
        border-bottom: 1px solid rgba(220, 190, 255, .14);
      }

      .nav {
        display: flex;
        flex-wrap: wrap;
        gap: 5px;
      }

      .nav a {
        padding: 9px 11px;
        font-size: 13px;
      }

      .main {
        padding: 20px 14px;
      }
    }
  </style>
</head>
<body>
${content}
</body>
</html>`;
}function dashboardLayout(content, active = "Overview") {
  const links = [
    ["Overview", "/dashboard"],
    ["Quiz Management", "/dashboard"],
    ["Create Quiz", "/dashboard#create"],
    ["Decor Studio", "/dashboard#decor"],
    ["Leaderboard", "/dashboard#leaderboard"],
    ["Quiz History", "/dashboard#history"],
    ["Staff Management", "/dashboard#staff"],
    ["Activity & Analytics", "/dashboard#analytics"],
    ["Settings", "/dashboard#settings"]
  ];

  const navigation = links.map(([name, url]) => `
    <a href="${url}" ${active === name ? 'style="background:rgba(190,145,255,.18);color:white"' : ""}>
      ${name}
    </a>
  `).join("");

  return pageTemplate(active, `
    <div class="layout">
      <aside class="sidebar">
        <div class="brand">Dorosia ݁ ˖Ი𐑼⋆</div>
        <div class="subtitle">A little world of quizzes ✦</div>
        <nav class="nav">${navigation}</nav>
        <a class="button secondary" href="/logout" style="margin-top:25px">Log out</a>
      </aside>

      <main class="main">
        <div class="topbar">
          <div>
            <h1>${active}</h1>
            <div class="muted">Welcome to your Lavender Dream dashboard.</div>
          </div>
          <span class="status">Dorosia Dashboard</span>
        </div>
        ${content}
      </main>
    </div>
  `);
}

// Login page
app.get("/", (req, res) => {
  if (req.session && req.session.loggedIn) {
    return res.redirect("/dashboard");
  }

  res.send(pageTemplate("Login", `
    <div class="login-wrap">
      <div class="card">
        <div class="brand">Dorosia ݁ ˖Ი𐑼⋆</div>
        <p class="muted">Welcome back to your little quiz world.</p>

        <form method="POST" action="/login">
          <label>Username</label>
          <input name="username" placeholder="Enter username" required>

          <label>Password</label>
          <input name="password" type="password" placeholder="Enter password" required>

          <button class="button" type="submit" style="width:100%">
            Enter Dashboard ✦
          </button>
        </form>

        ${req.query.error ? '<p style="color:#ff9fb5">Incorrect username or password.</p>' : ""}
      </div>
    </div>
  `));
});

// Login handler
app.post("/login", (req, res) => {
  const { username, password } = req.body;

  if (
    !OWNER_PASSWORD ||
    username !== OWNER_USERNAME ||
    password !== OWNER_PASSWORD
  ) {
    return res.redirect("/?error=1");
  }

  req.session.loggedIn = true;
  res.redirect("/dashboard");
});

// Logout
app.get("/logout", (req, res) => {
  req.session.destroy(() => {
    res.redirect("/");
  });
});

// Dashboard overview
app.get("/dashboard", requireLogin, async (req, res) => {
  try {
    const result = await db.query(`
      SELECT
        COUNT(*)::int AS total,
        COUNT(*) FILTER (WHERE status = 'draft')::int AS drafts,
        COUNT(*) FILTER (WHERE status = 'active')::int AS active,
        COUNT(*) FILTER (WHERE status = 'ended')::int AS completed
      FROM quizzes
    `);

    const stats = result.rows[0];

    const content = `
      <div class="grid">
        <div class="card">
          <div class="muted">Total Quizzes</div>
          <h2>${stats.total}</h2>
        </div>
        <div class="card">
          <div class="muted">Drafts</div>
          <h2>${stats.drafts}</h2>
        </div>
        <div class="card">
          <div class="muted">Active Quizzes</div>
          <h2>${stats.active}</h2>
        </div>
        <div class="card">
          <div class="muted">Completed</div>
          <h2>${stats.completed}</h2>
        </div>
      </div>

      <div class="card" id="create">
        <h2>Create a new quiz ✦</h2>
        <p class="muted">Create your quiz and continue editing it in the dashboard.</p>

        <form id="createQuizForm">
          <label>Quiz Title</label>
          <input name="title" placeholder="Example: Christmas Quiz" required>

          <label>Category</label>
          <select name="category">
            <option>Text Quiz</option>
            <option>General Knowledge</option>
            <option>Entertainment</option>
            <option>Seasonal</option>
            <option>Custom</option>
          </select>

          <button class="button" type="submit">Create Quiz</button>
        </form>
        <p id="createMessage" class="muted"></p>
      </div>

      <div class="card">
        <h2>Quick Guide</h2>
        <p>✦ Create your quiz here.</p>
        <p>✦ Add questions and answers in Quiz Studio.</p>
        <p>✦ Customize the appearance in Decor Studio.</p>
        <p>✦ Use Discord slash commands to control quiz sessions.</p>
      </div>

      <div class="card" id="decor">
        <h2>Decor Studio</h2>
        <p class="muted">Theme customization will be available here.</p>
      </div>

      <div class="card" id="leaderboard">
        <h2>Leaderboard</h2>
        <p class="muted">Quiz scoreboards will appear here.</p>
      </div>

      <div class="card" id="history">
        <h2>Quiz History</h2>
        <p class="muted">Your completed quiz records.</p>
      </div>

      <div class="card" id="staff">
        <h2>Staff Management</h2>
        <p class="muted">Staff tools will be added in a later update.</p>
      </div>

      <div class="card" id="analytics">
        <h2>Activity & Analytics</h2>
        <p class="muted">Activity statistics will be added in a later update.</p>
      </div>

      <div class="card" id="settings">
        <h2>Settings</h2>
        <p class="muted">Dashboard settings will be expanded later.</p>
      </div>
    `;

    res.send(dashboardLayout(content, "Overview"));
  } catch (error) {
    console.error("Dashboard error:", error);
    res.status(500).send("Could not load dashboard.");
  }
});
// Get quiz list
app.get("/api/quizzes", apiAuth, async (req, res) => {
  try {
    const result = await db.query(
      `SELECT id, quiz_code, title, category, status, created_at
       FROM quizzes
       ORDER BY created_at DESC`
    );

    res.json({
      success: true,
      quizzes: result.rows
    });
  } catch (error) {
    console.error("Quiz list error:", error);
    res.status(500).json({
      success: false,
      message: "Could not load quizzes."
    });
  }
});

// Create quiz
app.post("/api/quizzes", apiAuth, requireGuild, async (req, res) => {
  try {
    const title = String(req.body.title || "").trim();
    const category = String(req.body.category || "Text Quiz").trim();

    if (!title || title.length > 100) {
      return res.status(400).json({
        success: false,
        message: "Quiz title must be between 1 and 100 characters."
      });
    }

    const quizCode = await createUniqueQuizCode();

    const result = await db.query(
      `INSERT INTO quizzes
       (guild_id, quiz_code, title, category)
       VALUES ($1, $2, $3, $4)
       RETURNING id, quiz_code, title, category, status`,
      [DEFAULT_GUILD_ID, quizCode, title, category]
    );

    res.json({
      success: true,
      quiz: result.rows[0]
    });
  } catch (error) {
    console.error("Create quiz error:", error);
    res.status(500).json({
      success: false,
      message: "Could not create quiz."
    });
  }
});

// Get one quiz
app.get("/api/quizzes/:id", apiAuth, async (req, res) => {
  try {
    const quizId = Number(req.params.id);

    if (!Number.isInteger(quizId) || quizId < 1) {
      return res.status(400).json({
        success: false,
        message: "Invalid quiz ID."
      });
    }

    const quizResult = await db.query(
      "SELECT * FROM quizzes WHERE id = $1",
      [quizId]
    );

    if (quizResult.rowCount === 0) {
      return res.status(404).json({
        success: false,
        message: "Quiz not found."
      });
    }

    const questionsResult = await db.query(
      `SELECT id, question_order, question, options,
              correct_answer, points, timer, media_url
       FROM quiz_questions
       WHERE quiz_id = $1
       ORDER BY question_order ASC`,
      [quizId]
    );

    res.json({
      success: true,
      quiz: quizResult.rows[0],
      questions: questionsResult.rows
    });
  } catch (error) {
    console.error("Get quiz error:", error);
    res.status(500).json({
      success: false,
      message: "Could not load quiz."
    });
  }
});

// Update quiz settings
app.put("/api/quizzes/:id", apiAuth, async (req, res) => {
  try {
    const quizId = Number(req.params.id);

    if (!Number.isInteger(quizId) || quizId < 1) {
      return res.status(400).json({
        success: false,
        message: "Invalid quiz ID."
      });
    }

    const existing = await db.query(
      "SELECT id, status FROM quizzes WHERE id = $1",
      [quizId]
    );

    if (existing.rowCount === 0) {
      return res.status(404).json({
        success: false,
        message: "Quiz not found."
      });
    }

    if (existing.rows[0].status === "active") {
      return res.status(400).json({
        success: false,
        message: "End or pause the quiz before editing its settings."
      });
    }

    const title = String(req.body.title || "").trim();
    const category = String(req.body.category || "Text Quiz").trim();
    const answerMode = String(req.body.answer_mode || "Button Mode");
    const instructions = String(req.body.instructions || "");
    const defaultPoints = Number(req.body.default_points || 10);
    const defaultTimer = Number(req.body.default_timer || 20);

    if (!title || title.length > 100) {
      return res.status(400).json({
        success: false,
        message: "Invalid quiz title."
      });
    }

    if (!["Button Mode", "Text Mode"].includes(answerMode)) {
      return res.status(400).json({
        success: false,
        message: "Invalid answer mode."
      });
    }

    if (
      !Number.isInteger(defaultPoints) ||
      defaultPoints < 1 ||
      defaultPoints > 1000 ||
      !Number.isInteger(defaultTimer) ||
      defaultTimer < 5 ||
      defaultTimer > 600
    ) {
      return res.status(400).json({
        success: false,
        message: "Invalid points or timer value."
      });
    }

    const result = await db.query(
      `UPDATE quizzes
       SET title = $1,
           category = $2,
           answer_mode = $3,
           instructions = $4,
           default_points = $5,
           default_timer = $6
       WHERE id = $7
       RETURNING *`,
      [
        title,
        category,
        answerMode,
        instructions,
        defaultPoints,
        defaultTimer,
        quizId
      ]
    );

    res.json({
      success: true,
      quiz: result.rows[0]
    });
  } catch (error) {
    console.error("Update quiz error:", error);
    res.status(500).json({
      success: false,
      message: "Could not update quiz."
    });
  }
});
// Add a question
app.post("/api/quizzes/:id/questions", apiAuth, async (req, res) => {
  try {
    const quizId = Number(req.params.id);

    if (!Number.isInteger(quizId) || quizId < 1) {
      return res.status(400).json({
        success: false,
        message: "Invalid quiz ID."
      });
    }

    const quizResult = await db.query(
      "SELECT id, status, default_points, default_timer FROM quizzes WHERE id = $1",
      [quizId]
    );

    if (quizResult.rowCount === 0) {
      return res.status(404).json({
        success: false,
        message: "Quiz not found."
      });
    }

    if (quizResult.rows[0].status === "active") {
      return res.status(400).json({
        success: false,
        message: "Pause or end the quiz before adding questions."
      });
    }

    const question = String(req.body.question || "").trim();
    const options = Array.isArray(req.body.options)
      ? req.body.options.map(option => String(option).trim()).filter(Boolean)
      : [];

    const correctAnswer = String(req.body.correct_answer || "").trim();
    const points = Number(req.body.points || quizResult.rows[0].default_points);
    const timer = Number(req.body.timer || quizResult.rows[0].default_timer);
    const mediaUrl = req.body.media_url
      ? String(req.body.media_url).trim()
      : null;

    if (!question || question.length > 1000) {
      return res.status(400).json({
        success: false,
        message: "Question must be between 1 and 1000 characters."
      });
    }

    if (options.length < 2 || options.length > 10) {
      return res.status(400).json({
        success: false,
        message: "A question needs 2 to 10 options."
      });
    }

    if (new Set(options).size !== options.length) {
      return res.status(400).json({
        success: false,
        message: "Options must be unique."
      });
    }

    if (!options.includes(correctAnswer)) {
      return res.status(400).json({
        success: false,
        message: "Correct answer must match one of the options."
      });
    }

    if (
      !Number.isInteger(points) ||
      points < 1 ||
      points > 1000 ||
      !Number.isInteger(timer) ||
      timer < 5 ||
      timer > 600
    ) {
      return res.status(400).json({
        success: false,
        message: "Invalid points or timer."
      });
    }

    if (mediaUrl && !/^https?:\/\/\S+$/i.test(mediaUrl)) {
      return res.status(400).json({
        success: false,
        message: "Media URL must start with http:// or https://."
      });
    }

    const orderResult = await db.query(
      "SELECT COALESCE(MAX(question_order), 0) + 1 AS next_order FROM quiz_questions WHERE quiz_id = $1",
      [quizId]
    );

    const nextOrder = Number(orderResult.rows[0].next_order);

    const result = await db.query(
      `INSERT INTO quiz_questions
       (quiz_id, question_order, question, options,
        correct_answer, points, timer, media_url)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
       RETURNING *`,
      [
        quizId,
        nextOrder,
        question,
        JSON.stringify(options),
        correctAnswer,
        points,
        timer,
        mediaUrl
      ]
    );

    res.json({
      success: true,
      question: result.rows[0]
    });
  } catch (error) {
    console.error("Add question error:", error);
    res.status(500).json({
      success: false,
      message: "Could not add question."
    });
  }
});

// Delete a question
app.delete("/api/quizzes/:id/questions/:questionId", apiAuth, async (req, res) => {
  try {
    const quizId = Number(req.params.id);
    const questionId = Number(req.params.questionId);

    if (
      !Number.isInteger(quizId) || quizId < 1 ||
      !Number.isInteger(questionId) || questionId < 1
    ) {
      return res.status(400).json({
        success: false,
        message: "Invalid quiz or question ID."
      });
    }

    const quizResult = await db.query(
      "SELECT id, status FROM quizzes WHERE id = $1",
      [quizId]
    );

    if (quizResult.rowCount === 0) {
      return res.status(404).json({
        success: false,
        message: "Quiz not found."
      });
    }

    if (quizResult.rows[0].status === "active") {
      return res.status(400).json({
        success: false,
        message: "Pause or end the quiz before deleting questions."
      });
    }

    const result = await db.query(
      "DELETE FROM quiz_questions WHERE id = $1 AND quiz_id = $2 RETURNING id",
      [questionId, quizId]
    );

    if (result.rowCount === 0) {
      return res.status(404).json({
        success: false,
        message: "Question not found."
      });
    }

    const remaining = await db.query(
      `SELECT id FROM quiz_questions
       WHERE quiz_id = $1
       ORDER BY question_order ASC`,
      [quizId]
    );

    for (let i = 0; i < remaining.rows.length; i++) {
      await db.query(
        "UPDATE quiz_questions SET question_order = $1 WHERE id = $2",
        [i + 1, remaining.rows[i].id]
      );
    }

    res.json({
      success: true,
      message: "Question deleted."
    });
  } catch (error) {
    console.error("Delete question error:", error);
    res.status(500).json({
      success: false,
      message: "Could not delete question."
    });
  }
  });
  // Add dashboard functionality to existing pages
const originalPageTemplate = pageTemplate;

pageTemplate = function(title, content) {
  const html = originalPageTemplate(title, content);

  const extraScript = `
  <script>
  document.addEventListener("DOMContentLoaded", () => {
    const createForm = document.getElementById("createQuizForm");

    if (createForm) {
      createForm.addEventListener("submit", async (event) => {
        event.preventDefault();

        const message = document.getElementById("createMessage");
        const formData = new FormData(createForm);

        message.textContent = "Creating your quiz...";

        try {
          const response = await fetch("/api/quizzes", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              title: formData.get("title"),
              category: formData.get("category")
            })
          });

          const data = await response.json();

          if (!response.ok || !data.success) {
            throw new Error(data.message || "Could not create quiz.");
          }

          message.textContent = "Quiz created! Opening Quiz Studio...";
          window.location.href = "/dashboard/quiz/" + data.quiz.id;
        } catch (error) {
          message.textContent = error.message;
        }
      });
    }

    const main = document.querySelector(".main");

    if (main && !document.getElementById("quizList")) {
      const section = document.createElement("section");
      section.className = "card";
      section.id = "quizList";
      section.innerHTML = "<h2>Quiz Management</h2><p class='muted'>Loading quizzes...</p>";
      main.appendChild(section);

      fetch("/api/quizzes")
        .then(response => response.json())
        .then(data => {
          if (!data.success) throw new Error(data.message);

          if (!data.quizzes.length) {
            section.innerHTML = "<h2>Quiz Management</h2><div class='empty'>No quizzes created yet.</div>";
            return;
          }

          const rows = data.quizzes.map(quiz => {
            const title = String(quiz.title).replace(/[&<>"']/g, char => ({
              "&": "&amp;", "<": "&lt;", ">": "&gt;",
              '"': "&quot;", "'": "&#39;"
            }[char]));

            return "<tr>" +
              "<td>" + title + "</td>" +
              "<td>" + quiz.quiz_code + "</td>" +
              "<td><span class='status'>" + quiz.status + "</span></td>" +
              "<td><a href='/dashboard/quiz/" + quiz.id + "'>Open Studio →</a></td>" +
              "</tr>";
          }).join("");

          section.innerHTML =
            "<h2>Quiz Management</h2>" +
            "<div style='overflow-x:auto'><table>" +
            "<thead><tr><th>Quiz</th><th>Code</th><th>Status</th><th>Action</th></tr></thead>" +
            "<tbody>" + rows + "</tbody></table></div>";
        })
        .catch(error => {
          section.innerHTML = "<h2>Quiz Management</h2><p style='color:#ff9fb5'>" +
            error.message + "</p>";
        });
    }
  });
  </script>`;

  return html.replace("</body>", extraScript + "</body>");
};

// Quiz editor page
app.get("/dashboard/quiz/:id", requireLogin, async (req, res) => {
  try {
    const quizId = Number(req.params.id);

    if (!Number.isInteger(quizId) || quizId < 1) {
      return res.status(400).send("Invalid quiz ID.");
    }

    const quizResult = await db.query(
      "SELECT * FROM quizzes WHERE id = $1",
      [quizId]
    );

    if (quizResult.rowCount === 0) {
      return res.status(404).send("Quiz not found.");
    }

    const quiz = quizResult.rows[0];

    const content = `
      <div class="card">
        <a href="/dashboard">← Back to Dashboard</a>
        <h2>${escapeHtml(quiz.title)}</h2>
        <p class="muted">Quiz Code: <strong>${escapeHtml(quiz.quiz_code)}</strong></p>
        <p>Status: <span class="status">${escapeHtml(quiz.status)}</span></p>
        <p class="muted">Bot controls are currently available through Discord slash commands.</p>
      </div>

      <div class="card">
        <h2>Quiz Settings</h2>
        <form id="settingsForm">
          <label>Quiz Title</label>
          <input name="title" value="${escapeHtml(quiz.title)}" required>

          <label>Category</label>
          <input name="category" value="${escapeHtml(quiz.category || "Text Quiz")}">

          <label>Answer Mode</label>
          <select name="answer_mode">
            <option ${quiz.answer_mode === "Button Mode" ? "selected" : ""}>Button Mode</option>
            <option ${quiz.answer_mode === "Text Mode" ? "selected" : ""}>Text Mode</option>
          </select>

          <label>Instructions</label>
          <textarea name="instructions">${escapeHtml(quiz.instructions || "")}</textarea>

          <label>Default Points</label>
          <input type="number" name="default_points" min="1" max="1000"
            value="${Number(quiz.default_points || 10)}">

          <label>Default Timer (seconds)</label>
          <input type="number" name="default_timer" min="5" max="600"
            value="${Number(quiz.default_timer || 20)}">

          <button class="button" type="submit">Save Settings</button>
        </form>
        <p id="settingsMessage" class="muted"></p>
      </div>

      <div class="card">
        <h2>Question Studio ✦</h2>

        <form id="questionForm">
          <label>Question</label>
          <textarea name="question" required placeholder="Write your question..."></textarea>

          <label>Options (one option per line, 2–10 options)</label>
          <textarea name="options" required placeholder="Option 1&#10;Option 2&#10;Option 3"></textarea>

          <label>Correct Answer (must match an option exactly)</label>
          <input name="correct_answer" required>

          <label>Points</label>
          <input type="number" name="points" min="1" max="1000" value="10">

          <label>Timer (seconds)</label>
          <input type="number" name="timer" min="5" max="600" value="20">

          <label>Media URL (optional)</label>
          <input name="media_url" placeholder="https://example.com/image.png">

          <button class="button" type="submit">Add Question</button>
        </form>

        <p id="questionMessage" class="muted"></p>
      </div>

      <div class="card">
        <h2>Saved Questions</h2>
        <div id="questionList" class="muted">Loading questions...</div>
      </div>
    `;

    const script = `
    <script>
    document.addEventListener("DOMContentLoaded", () => {
      const quizId = ${quizId};

      const settingsForm = document.getElementById("settingsForm");
      const questionForm = document.getElementById("questionForm");
      const settingsMessage = document.getElementById("settingsMessage");
      const questionMessage = document.getElementById("questionMessage");
      const questionList = document.getElementById("questionList");

      async function loadQuestions() {
        try {
          const response = await fetch("/api/quizzes/" + quizId);
          const data = await response.json();

          if (!response.ok || !data.success) {
            throw new Error(data.message || "Could not load questions.");
          }

          if (!data.questions.length) {
            questionList.innerHTML = "<div class='empty'>No questions added yet.</div>";
            return;
          }

          questionList.innerHTML = data.questions.map((q, index) => {
            const safe = value => String(value ?? "").replace(/[&<>"']/g, char => ({
              "&": "&amp;", "<": "&lt;", ">": "&gt;",
              '"': "&quot;", "'": "&#39;"
            }[char]));

            return "<div class='card'>" +
              "<strong>Q" + (index + 1) + ": " + safe(q.question) + "</strong>" +
              "<p class='muted'>Options: " + q.options.map(safe).join(" · ") + "</p>" +
              "<p>Correct answer: " + safe(q.correct_answer) + "</p>" +
              "<p class='muted'>Points: " + q.points + " | Timer: " + q.timer + "s</p>" +
              "<button class='button secondary' data-delete='" + q.id + "'>Delete Question</button>" +
              "</div>";
          }).join("");
        } catch (error) {
          questionList.textContent = error.message;
        }
      }

      settingsForm.addEventListener("submit", async event => {
        event.preventDefault();
        const values = Object.fromEntries(new FormData(settingsForm).entries());

        values.default_points = Number(values.default_points);
        values.default_timer = Number(values.default_timer);

        settingsMessage.textContent = "Saving...";

        try {
          const response = await fetch("/api/quizzes/" + quizId, {
            method: "PUT",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(values)
          });

          const data = await response.json();
          if (!response.ok || !data.success) {
            throw new Error(data.message || "Could not save settings.");
          }

          settingsMessage.textContent = "Settings saved successfully!";
        } catch (error) {
          settingsMessage.textContent = error.message;
        }
      });

      questionForm.addEventListener("submit", async event => {
        event.preventDefault();

        const form = new FormData(questionForm);
        const options = String(form.get("options") || "")
          .split("\\\\n")
          .map(value => value.trim())
          .filter(Boolean);

        const payload = {
          question: form.get("question"),
          options,
          correct_answer: form.get("correct_answer"),
          points: Number(form.get("points")),
          timer: Number(form.get("timer")),
          media_url: form.get("media_url")
        };

        questionMessage.textContent = "Adding question...";

        try {
          const response = await fetch("/api/quizzes/" + quizId + "/questions", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(payload)
          });

          const data = await response.json();
          if (!response.ok || !data.success) {
            throw new Error(data.message || "Could not add question.");
          }

          questionMessage.textContent = "Question added!";
          questionForm.reset();
          questionForm.elements.points.value = 10;
          questionForm.elements.timer.value = 20;
          await loadQuestions();
        } catch (error) {
          questionMessage.textContent = error.message;
        }
      });

      questionList.addEventListener("click", async event => {
        const button = event.target.closest("[data-delete]");
        if (!button) return;

        if (!confirm("Delete this question?")) return;

        try {
          const response = await fetch(
            "/api/quizzes/" + quizId + "/questions/" + button.dataset.delete,
            { method: "DELETE" }
          );

          const data = await response.json();
          if (!response.ok || !data.success) {
            throw new Error(data.message || "Could not delete question.");
          }

          await loadQuestions();
        } catch (error) {
          alert(error.message);
        }
      });

      loadQuestions();
    });
    </script>`;

    const html = dashboardLayout(content, "Quiz Management");
    res.send(html.replace("</body>", script + "</body>"));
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
      return res.status(400).json({
        success: false,
        message: "Invalid theme settings."
      });
    }

    const key = "theme:" + DEFAULT_GUILD_ID;

    await db.query(
      `INSERT INTO dorosia_settings (setting_key, setting_value)
       VALUES ($1, $2::jsonb)
       ON CONFLICT (setting_key)
       DO UPDATE SET setting_value = EXCLUDED.setting_value`,
      [key, JSON.stringify(theme)]
    );

    res.json({
      success: true,
      message: "Theme settings saved."
    });
  } catch (error) {
    console.error("Theme save error:", error);
    res.status(500).json({
      success: false,
      message: "Could not save theme."
    });
  }
});

// Export app for index.js
module.exports = app;
