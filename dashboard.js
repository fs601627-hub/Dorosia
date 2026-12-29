const express = require("express");
const session = require("express-session");
const crypto = require("crypto");
const db = require("./db");

const app = express();

const OWNER_USERNAME = process.env.OWNER_USERNAME || "admin";
const OWNER_PASSWORD = process.env.OWNER_PASSWORD || "";
const SESSION_SECRET = process.env.SESSION_SECRET;

let discordClient = null;

app.set("trust proxy", 1);
app.use(express.json({ limit: "2mb" }));
app.use(express.urlencoded({ extended: true }));

app.use(session({
  name: "dorosia.sid",
  secret: SESSION_SECRET || crypto.randomBytes(32).toString("hex"),
  resave: false,
  saveUninitialized: false,
  cookie: {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    maxAge: 24 * 60 * 60 * 1000
  }
}));

// ==========================================
// DISCORD CLIENT CONNECTION
// ==========================================

app.setDiscordClient = function(client) {
  discordClient = client;
};

function getAvailableGuilds() {
  if (!discordClient || !discordClient.isReady()) return [];

  return [...discordClient.guilds.cache.values()]
    .map(guild => ({
      id: guild.id,
      name: guild.name,
      icon: guild.iconURL({ size: 64 })
    }))
    .sort((a, b) => a.name.localeCompare(b.name));
}

function getSelectedGuild(req) {
  const guilds = getAvailableGuilds();

  const selected = guilds.find(
    guild => guild.id === req.session.selectedGuildId
  );

  if (!selected) {
    req.session.selectedGuildId = null;
    return null;
  }

  return selected;
}

// ==========================================
// SECURITY HELPERS
// ==========================================

function escapeHtml(value = "") {
  return String(value).replace(/[&<>"']/g, char => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;"
  }[char]));
}

function requireLogin(req, res, next) {
  if (req.session?.loggedIn === true) return next();
  return res.redirect("/");
}

function apiAuth(req, res, next) {
  if (req.session?.loggedIn === true) return next();

  return res.status(401).json({
    success: false,
    message: "Please log in first."
  });
}

function requireSelectedGuild(req, res, next) {
  const guild = getSelectedGuild(req);

  if (!guild) {
    return res.status(400).json({
      success: false,
      message: "Please select a Discord server first."
    });
  }

  req.guild = guild;
  next();
}

function requireSelectedGuildPage(req, res, next) {
  const guild = getSelectedGuild(req);

  if (!guild) {
    return res.redirect("/dashboard");
  }

  req.guild = guild;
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

    if (!found.rowCount) return code;
  }

  throw new Error("Could not generate a unique quiz code.");
}

// ==========================================
// PAGE TEMPLATE
// ==========================================

function pageTemplate(title, content, extraScript = "") {
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escapeHtml(title)} | Dorosia</title>

<style>
*{box-sizing:border-box}
body{
 margin:0;min-height:100vh;
 font-family:Arial,sans-serif;color:#f8efff;
 background:
 radial-gradient(circle at 8% 5%,#59346f,transparent 38%),
 radial-gradient(circle at 95% 95%,#49305f,transparent 35%),
 #170f27
}
a{color:#e5caff;text-decoration:none}
button,input,textarea,select{font:inherit}
.layout{display:flex;min-height:100vh}
.sidebar{
 width:245px;flex-shrink:0;padding:28px 18px;
 background:rgba(22,13,36,.92);
 border-right:1px solid rgba(220,190,255,.14)
}
.brand{font-size:23px;font-weight:bold;color:#f0d8ff}
.subtitle{color:#bba7d1;font-size:12px;margin:8px 0 30px}
.nav a{
 display:block;padding:12px 14px;margin:7px 0;
 border-radius:12px;color:#d9c6ed
}
.nav a:hover,.nav a.active{
 background:rgba(190,145,255,.18);color:white
}
.main{flex:1;padding:32px;min-width:0}
.topbar{
 display:flex;align-items:center;justify-content:space-between;
 gap:15px;margin-bottom:28px
}
h1{margin:0;font-size:28px}
h2{color:#ead5ff;margin-top:0}
.muted{color:#bbaacb}
.card{
 padding:22px;margin-bottom:20px;border-radius:18px;
 background:rgba(255,255,255,.065);
 border:1px solid rgba(225,195,255,.14);
 box-shadow:0 12px 35px rgba(0,0,0,.15)
}
.grid{
 display:grid;
 grid-template-columns:repeat(auto-fit,minmax(170px,1fr));
 gap:16px
}
.button{
 display:inline-block;border:0;padding:11px 17px;
 border-radius:12px;
 background:linear-gradient(120deg,#b78bff,#ed9fdb);
 color:#241432;font-weight:bold;cursor:pointer
}
.button.secondary{
 background:rgba(220,190,255,.15);
 color:#f2e5ff;border:1px solid rgba(220,190,255,.2)
}
input,textarea,select{
 width:100%;padding:12px;margin:7px 0 15px;
 color:#fff;background:#241832;
 border:1px solid #59436e;border-radius:10px;
 outline:none
}
textarea{min-height:100px;resize:vertical}
label{display:block;color:#e6d4f7;font-size:13px}
table{width:100%;border-collapse:collapse}
th,td{
 text-align:left;padding:13px 10px;
 border-bottom:1px solid rgba(230,205,255,.12)
}
th{color:#d9baff}
.status{
 display:inline-block;padding:5px 10px;border-radius:20px;
 background:rgba(190,145,255,.16);
 color:#e8d3ff;font-size:12px
}
.login-wrap{width:min(420px,calc(100% - 32px));margin:10vh auto}
.login-wrap .card{padding:30px}
.empty{text-align:center;padding:30px 12px;color:#bbaacb}
.message{min-height:20px;color:#d9c6ed}
.server-select{
 max-width:420px;padding:18px;
 border:1px solid rgba(225,195,255,.18);
 border-radius:16px;background:rgba(255,255,255,.04)
}
@media(max-width:760px){
 .layout{display:block}
 .sidebar{
  width:100%;border-right:0;
  border-bottom:1px solid rgba(220,190,255,.14)
 }
 .nav{display:flex;flex-wrap:wrap;gap:5px}
 .nav a{padding:9px 11px;font-size:13px}
 .main{padding:20px 14px}
 .topbar{align-items:flex-start;flex-direction:column}
}
</style>
</head>
<body>
${content}
${extraScript}
</body>
</html>`;
}

// ==========================================
// DASHBOARD LAYOUT
// ==========================================

function dashboardLayout(content, active = "Overview", guild = null, extraScript = "") {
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
        <div>
          <h1>${escapeHtml(active)}</h1>
          <div class="muted">Welcome to your Lavender Dream dashboard.</div>
        </div>
        <span class="status">Dorosia Dashboard</span>
      </div>

      ${guild ? `
      <div class="card">
        <div class="muted">Currently managing</div>
        <strong>${escapeHtml(guild.name)}</strong>
        <form method="POST" action="/select-server" style="margin-top:12px">
          <button class="button secondary" type="submit">
            Change Server
          </button>
        </form>
      </div>` : ""}

      ${content}
    </main>
  </div>`, extraScript);
}

// ==========================================
// LOGIN PAGE
// ==========================================

app.get("/", (req, res) => {
  if (req.session?.loggedIn) {
    return res.redirect("/dashboard");
  }

  res.send(pageTemplate("Login", `
  <div class="login-wrap">
    <div class="card">
      <div class="brand">Dorosia ݁ ˖Ი𐑼⋆</div>
      <p class="muted">Welcome back to your little quiz world.</p>

      <form method="POST" action="/login">
        <label>Username</label>
        <input name="username" autocomplete="username" required>

        <label>Password</label>
        <input name="password" type="password"
          autocomplete="current-password" required>

        <button class="button" type="submit" style="width:100%">
          Enter Dashboard ✦
        </button>
      </form>

      ${req.query.error ? `
        <p style="color:#ff9fb5">
          Incorrect username or password.
        </p>` : ""}
    </div>
  </div>`));
});

// ==========================================
// LOGIN ACTION
// ==========================================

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

// ==========================================
// LOGOUT
// ==========================================

app.get("/logout", (req, res) => {
  req.session.destroy(() => {
    res.clearCookie("dorosia.sid");
    res.redirect("/");
  });
});

// ==========================================
// SERVER SELECTION PAGE
// ==========================================

app.get("/dashboard", requireLogin, async (req, res) => {
  try {
    const guilds = getAvailableGuilds();
    const selected = getSelectedGuild(req);

    if (selected) {
      return res.redirect("/dashboard/home");
    }

    const content = guilds.length
      ? guilds.map(guild => `
        <form method="POST" action="/select-server" class="card">
          <input type="hidden" name="guildId" value="${escapeHtml(guild.id)}">
          <h2>${escapeHtml(guild.name)}</h2>
          <button class="button" type="submit">
            Manage This Server
          </button>
        </form>
      `).join("")
      : `<div class="card empty">
          Dorosia is not connected to any Discord servers yet,
          or the bot is still starting.
        </div>`;

    res.send(pageTemplate("Select Server", `
      <div class="main">
        <div class="brand">Dorosia ݁ ˖Ი𐑼⋆</div>
        <h1>Select a Discord Server</h1>
        <p class="muted">
          Choose which server you want to manage.
          Only you can access this dashboard.
        </p>
        ${content}
        <a class="button secondary" href="/logout">Log out</a>
      </div>
    `));
  } catch (error) {
    console.error("Server selection error:", error);
    res.status(500).send("Could not load Discord servers.");
  }
});

// ==========================================
// SELECT SERVER
// ==========================================

app.post("/select-server", requireLogin, (req, res) => {
  const guildId = String(req.body.guildId || "");

  const guild = getAvailableGuilds().find(
    item => item.id === guildId
  );

  if (!guild) {
    req.session.selectedGuildId = null;
    return res.redirect("/dashboard");
  }

  req.session.selectedGuildId = guild.id;
  res.redirect("/dashboard/home");
});

// ==========================================
// CHANGE SERVER
// ==========================================

app.post("/change-server", requireLogin, (req, res) => {
  req.session.selectedGuildId = null;
  res.redirect("/dashboard");
});
// ==========================================
// MAIN DASHBOARD HOME
// ==========================================

app.get("/dashboard/home", requireLogin, requireSelectedGuildPage, async (req, res) => {
  try {
    const guildId = req.guild.id;

    const [quizCount, activeCount, questionCount, recentQuizzes] =
      await Promise.all([
        db.query(
          "SELECT COUNT(*) FROM quizzes WHERE guild_id = $1",
          [guildId]
        ),
        db.query(
          "SELECT COUNT(*) FROM quizzes WHERE guild_id = $1 AND status = 'active'",
          [guildId]
        ),
        db.query(
          `SELECT COUNT(*) FROM quiz_questions q
           JOIN quizzes z ON z.id = q.quiz_id
           WHERE z.guild_id = $1`,
          [guildId]
        ),
        db.query(
          `SELECT id, quiz_code, title, status, created_at
           FROM quizzes
           WHERE guild_id = $1
           ORDER BY created_at DESC
           LIMIT 8`,
          [guildId]
        )
      ]);

    const rows = recentQuizzes.rows;

    const quizRows = rows.length
      ? rows.map(quiz => `
        <tr>
          <td>${escapeHtml(quiz.title)}</td>
          <td><span class="status">${escapeHtml(quiz.quiz_code)}</span></td>
          <td>${escapeHtml(quiz.status)}</td>
          <td><a href="/dashboard/quiz/${quiz.id}">Manage →</a></td>
        </tr>
      `).join("")
      : `<tr><td colspan="4" class="empty">No quizzes created yet.</td></tr>`;

    const content = `
      <div class="grid">
        <div class="card">
          <div class="muted">Total Quizzes</div>
          <h1>${Number(quizCount.rows[0].count)}</h1>
        </div>
        <div class="card">
          <div class="muted">Active Quizzes</div>
          <h1>${Number(activeCount.rows[0].count)}</h1>
        </div>
        <div class="card">
          <div class="muted">Total Questions</div>
          <h1>${Number(questionCount.rows[0].count)}</h1>
        </div>
      </div>

      <div class="card" id="create">
        <h2>Create a New Quiz ✦</h2>
        <p class="muted">Create a quiz for this Discord server.</p>

        <form id="createQuizForm">
          <label>Quiz Title</label>
          <input name="title" maxlength="100" required>

          <label>Category</label>
          <select name="category">
            <option>Text Quiz</option>
            <option>General Knowledge</option>
            <option>Christmas Quiz</option>
            <option>Music Quiz</option>
            <option>Movie Quiz</option>
            <option>Custom Quiz</option>
          </select>

          <label>Answer Mode</label>
          <select name="answerMode">
            <option>Button Mode</option>
            <option>Text Mode</option>
          </select>

          <label>Instructions</label>
          <textarea name="instructions" maxlength="2000"></textarea>

          <div class="grid">
            <div>
              <label>Default Points</label>
              <input name="defaultPoints" type="number"
                min="1" max="1000" value="100">
            </div>
            <div>
              <label>Default Timer (seconds)</label>
              <input name="defaultTimer" type="number"
                min="5" max="300" value="20">
            </div>
          </div>

          <button class="button" type="submit">Create Quiz</button>
          <p class="message" id="createMessage"></p>
        </form>
      </div>

      <div class="card" id="quizzes">
        <h2>Recent Quizzes</h2>
        <div style="overflow-x:auto">
          <table>
            <thead>
              <tr>
                <th>Title</th>
                <th>Code</th>
                <th>Status</th>
                <th>Manage</th>
              </tr>
            </thead>
            <tbody>${quizRows}</tbody>
          </table>
        </div>
        <p style="margin-top:18px">
          <a href="/dashboard/quizzes">View All Quizzes →</a>
        </p>
      </div>
    `;

    const script = `
    <script>
    document.getElementById("createQuizForm").addEventListener("submit", async function(event) {
      event.preventDefault();

      const form = event.target;
      const message = document.getElementById("createMessage");
      const button = form.querySelector("button[type=submit]");

      button.disabled = true;
      message.textContent = "Creating quiz...";

      const data = Object.fromEntries(new FormData(form).entries());

      try {
        const response = await fetch("/api/quizzes", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(data)
        });

        const result = await response.json();

        if (!response.ok) {
          throw new Error(result.message || "Could not create quiz.");
        }

        window.location.href = "/dashboard/quiz/" + result.quiz.id;
      } catch (error) {
        message.textContent = error.message;
        button.disabled = false;
      }
    });
    </script>`;

    res.send(dashboardLayout(content, "Overview", req.guild, script));
  } catch (error) {
    console.error("Dashboard home error:", error);
    res.status(500).send("Could not load dashboard.");
  }
});

// ==========================================
// ALL QUIZZES PAGE
// ==========================================

app.get("/dashboard/quizzes", requireLogin, requireSelectedGuildPage, async (req, res) => {
  try {
    const result = await db.query(
      `SELECT id, quiz_code, title, category, status, created_at
       FROM quizzes
       WHERE guild_id = $1
       ORDER BY created_at DESC`,
      [req.guild.id]
    );

    const rows = result.rows.length
      ? result.rows.map(quiz => `
        <tr>
          <td>${escapeHtml(quiz.title)}</td>
          <td>${escapeHtml(quiz.quiz_code)}</td>
          <td>${escapeHtml(quiz.category || "Text Quiz")}</td>
          <td>${escapeHtml(quiz.status)}</td>
          <td><a href="/dashboard/quiz/${quiz.id}">Open →</a></td>
        </tr>
      `).join("")
      : `<tr><td colspan="5" class="empty">No quizzes found.</td></tr>`;

    res.send(dashboardLayout(`
      <div class="card">
        <h2>All Quizzes</h2>
        <div style="overflow-x:auto">
          <table>
            <thead>
              <tr>
                <th>Title</th>
                <th>Code</th>
                <th>Category</th>
                <th>Status</th>
                <th>Manage</th>
              </tr>
            </thead>
            <tbody>${rows}</tbody>
          </table>
        </div>
        <p><a href="/dashboard/home">← Back to Dashboard</a></p>
      </div>
    `, "Quiz Management", req.guild));
  } catch (error) {
    console.error("Quiz list error:", error);
    res.status(500).send("Could not load quizzes.");
  }
});

// ==========================================
// CREATE QUIZ API
// ==========================================

app.post("/api/quizzes", apiAuth, requireSelectedGuild, async (req, res) => {
  try {
    const title = String(req.body.title || "").trim();
    const category = String(req.body.category || "Text Quiz").trim();
    const answerMode = String(req.body.answerMode || "Button Mode").trim();
    const instructions = String(req.body.instructions || "").trim();

    const defaultPoints = Number(req.body.defaultPoints || 100);
    const defaultTimer = Number(req.body.defaultTimer || 20);

    if (!title || title.length > 100) {
      return res.status(400).json({
        success: false,
        message: "Quiz title is required and must be under 100 characters."
      });
    }

    if (!["Button Mode", "Text Mode"].includes(answerMode)) {
      return res.status(400).json({
        success: false,
        message: "Invalid answer mode."
      });
    }

    if (!Number.isInteger(defaultPoints) || defaultPoints < 1 || defaultPoints > 1000) {
      return res.status(400).json({
        success: false,
        message: "Points must be between 1 and 1000."
      });
    }

    if (!Number.isInteger(defaultTimer) || defaultTimer < 5 || defaultTimer > 300) {
      return res.status(400).json({
        success: false,
        message: "Timer must be between 5 and 300 seconds."
      });
    }

    const quizCode = await createUniqueQuizCode();

    const result = await db.query(
      `INSERT INTO quizzes
       (guild_id, quiz_code, title, category, answer_mode, instructions,
        default_points, default_timer, status)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,'draft')
       RETURNING *`,
      [
        req.guild.id,
        quizCode,
        title,
        category,
        answerMode,
        instructions,
        defaultPoints,
        defaultTimer
      ]
    );

    res.json({ success: true, quiz: result.rows[0] });
  } catch (error) {
    console.error("Create quiz error:", error);
    res.status(500).json({
      success: false,
      message: "Could not create quiz."
    });
  }
});

// ==========================================
// GET QUIZ API
// ==========================================

app.get("/api/quizzes/:id", apiAuth, requireSelectedGuild, async (req, res) => {
  try {
    const quizResult = await db.query(
      "SELECT * FROM quizzes WHERE id = $1 AND guild_id = $2",
      [req.params.id, req.guild.id]
    );

    if (!quizResult.rowCount) {
      return res.status(404).json({
        success: false,
        message: "Quiz not found in this server."
      });
    }

    const questions = await db.query(
      `SELECT * FROM quiz_questions
       WHERE quiz_id = $1
       ORDER BY question_order ASC`,
      [quizResult.rows[0].id]
    );

    res.json({
      success: true,
      quiz: quizResult.rows[0],
      questions: questions.rows
    });
  } catch (error) {
    console.error("Get quiz error:", error);
    res.status(500).json({
      success: false,
      message: "Could not load quiz."
    });
  }
});

// ==========================================
// UPDATE QUIZ API
// ==========================================

app.put("/api/quizzes/:id", apiAuth, requireSelectedGuild, async (req, res) => {
  try {
    const title = String(req.body.title || "").trim();
    const category = String(req.body.category || "Text Quiz").trim();
    const answerMode = String(req.body.answerMode || "Button Mode").trim();
    const instructions = String(req.body.instructions || "").trim();

    const defaultPoints = Number(req.body.defaultPoints || 100);
    const defaultTimer = Number(req.body.defaultTimer || 20);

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

    if (!Number.isInteger(defaultPoints) || defaultPoints < 1 || defaultPoints > 1000 ||
        !Number.isInteger(defaultTimer) || defaultTimer < 5 || defaultTimer > 300) {
      return res.status(400).json({
        success: false,
        message: "Invalid points or timer."
      });
    }

    const result = await db.query(
      `UPDATE quizzes
       SET title = $1, category = $2, answer_mode = $3,
           instructions = $4, default_points = $5, default_timer = $6
       WHERE id = $7 AND guild_id = $8 AND status = 'draft'
       RETURNING *`,
      [
        title,
        category,
        answerMode,
        instructions,
        defaultPoints,
        defaultTimer,
        req.params.id,
        req.guild.id
      ]
    );

    if (!result.rowCount) {
      return res.status(404).json({
        success: false,
        message: "Draft quiz not found. Only draft quizzes can be edited."
      });
    }

    res.json({ success: true, quiz: result.rows[0] });
  } catch (error) {
    console.error("Update quiz error:", error);
    res.status(500).json({
      success: false,
      message: "Could not update quiz."
    });
  }
});

// ==========================================
// ADD QUESTION API
// ==========================================

app.post("/api/quizzes/:id/questions", apiAuth, requireSelectedGuild, async (req, res) => {
  try {
    const quizResult = await db.query(
      `SELECT * FROM quizzes
       WHERE id = $1 AND guild_id = $2 AND status = 'draft'`,
      [req.params.id, req.guild.id]
    );

    if (!quizResult.rowCount) {
      return res.status(404).json({
        success: false,
        message: "Draft quiz not found."
      });
    }

    const question = String(req.body.question || "").trim();
    const correctAnswer = String(req.body.correctAnswer || "").trim();
    const options = Array.isArray(req.body.options) ? req.body.options : [];

    const points = Number(req.body.points || quizResult.rows[0].default_points);
    const timer = Number(req.body.timer || quizResult.rows[0].default_timer);
    const mediaUrl = String(req.body.mediaUrl || "").trim();

    if (!question || question.length > 2000 || !correctAnswer) {
      return res.status(400).json({
        success: false,
        message: "Question and correct answer are required."
      });
    }

    if (options.length < 2 || options.length > 6 ||
        options.some(option => typeof option !== "string" || !option.trim())) {
      return res.status(400).json({
        success: false,
        message: "Add between 2 and 6 valid options."
      });
    }

    if (!Number.isInteger(points) || points < 1 || points > 1000 ||
        !Number.isInteger(timer) || timer < 5 || timer > 300) {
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

    const correctExists = options.some(
      option => option.trim().toLowerCase() === correctAnswer.toLowerCase()
    );

    if (quizResult.rows[0].answer_mode === "Button Mode" && !correctExists) {
      return res.status(400).json({
        success: false,
        message: "Correct answer must match one of the options."
      });
    }

    const orderResult = await db.query(
      "SELECT COALESCE(MAX(question_order), 0) + 1 AS next_order FROM quiz_questions WHERE quiz_id = $1",
      [req.params.id]
    );

    const result = await db.query(
      `INSERT INTO quiz_questions
       (quiz_id, question_order, question, options, correct_answer, points, timer, media_url)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8)
       RETURNING *`,
      [
        req.params.id,
        orderResult.rows[0].next_order,
        question,
        JSON.stringify(options),
        correctAnswer,
        points,
        timer,
        mediaUrl || null
      ]
    );

    res.json({ success: true, question: result.rows[0] });
  } catch (error) {
    console.error("Add question error:", error);
    res.status(500).json({
      success: false,
      message: "Could not add question."
    });
  }
});

// ==========================================
// DELETE QUESTION API
// ==========================================

app.delete("/api/quizzes/:id/questions/:questionId", apiAuth, requireSelectedGuild, async (req, res) => {
  try {
    const quizResult = await db.query(
      `SELECT id FROM quizzes
       WHERE id = $1 AND guild_id = $2 AND status = 'draft'`,
      [req.params.id, req.guild.id]
    );

    if (!quizResult.rowCount) {
      return res.status(404).json({
        success: false,
        message: "Draft quiz not found."
      });
    }

    const result = await db.query(
      `DELETE FROM quiz_questions
       WHERE id = $1 AND quiz_id = $2
       RETURNING id`,
      [req.params.questionId, req.params.id]
    );

    if (!result.rowCount) {
      return res.status(404).json({
        success: false,
        message: "Question not found."
      });
    }

    res.json({ success: true });
  } catch (error) {
    console.error("Delete question error:", error);
    res.status(500).json({
      success: false,
      message: "Could not delete question."
    });
  }
});

// ==========================================
// QUIZ EDITOR PAGE
// ==========================================

app.get("/dashboard/quiz/:id", requireLogin, requireSelectedGuildPage, async (req, res) => {
  try {
    const result = await db.query(
      "SELECT id, title FROM quizzes WHERE id = $1 AND guild_id = $2",
      [req.params.id, req.guild.id]
    );

    if (!result.rowCount) {
      return res.status(404).send("Quiz not found in this server.");
    }

    const content = `
      <div class="card">
        <a href="/dashboard/home">← Back to Dashboard</a>
        <h2 id="quizTitle">${escapeHtml(result.rows[0].title)}</h2>
        <p class="muted">Edit quiz details and manage its questions.</p>
      </div>

      <div class="card">
        <h2>Quiz Settings</h2>
        <form id="quizForm">
          <label>Quiz Title</label>
          <input name="title" required maxlength="100">

          <label>Category</label>
          <input name="category">

          <label>Answer Mode</label>
          <select name="answerMode">
            <option>Button Mode</option>
            <option>Text Mode</option>
          </select>

          <label>Instructions</label>
          <textarea name="instructions"></textarea>

          <div class="grid">
            <div>
              <label>Default Points</label>
              <input name="defaultPoints" type="number" min="1" max="1000">
            </div>
            <div>
              <label>Default Timer</label>
              <input name="defaultTimer" type="number" min="5" max="300">
            </div>
          </div>

          <button class="button" type="submit">Save Changes</button>
          <p class="message" id="saveMessage"></p>
        </form>
      </div>

      <div class="card">
        <h2>Add Question</h2>
        <form id="questionForm">
          <label>Question</label>
          <textarea name="question" required></textarea>

          <label>Option 1</label>
          <input name="option1" required>

          <label>Option 2</label>
          <input name="option2" required>

          <label>Option 3 (optional)</label>
          <input name="option3">

          <label>Option 4 (optional)</label>
          <input name="option4">

          <label>Correct Answer</label>
          <input name="correctAnswer" required>

          <div class="grid">
            <div>
              <label>Points</label>
              <input name="points" type="number" min="1" max="1000">
            </div>
            <div>
              <label>Timer (seconds)</label>
              <input name="timer" type="number" min="5" max="300">
            </div>
          </div>

          <label>Image / Media URL (optional)</label>
          <input name="mediaUrl" type="url">

          <button class="button" type="submit">Add Question</button>
          <p class="message" id="questionMessage"></p>
        </form>
      </div>

      <div class="card">
        <h2>Questions</h2>
        <div id="questionList" class="muted">Loading questions...</div>
      </div>
    `;

    const script = `
    <script>
    const quizId = ${JSON.stringify(String(req.params.id))};

    async function api(url, options = {}) {
      const response = await fetch(url, options);
      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.message || "Request failed.");
      }

      return data;
    }

    async function loadQuiz() {
      const data = await api("/api/quizzes/" + quizId);

      const quiz = data.quiz;
      const form = document.getElementById("quizForm");

      form.elements.title.value = quiz.title || "";
      form.elements.category.value = quiz.category || "Text Quiz";
      form.elements.answerMode.value = quiz.answer_mode || "Button Mode";
      form.elements.instructions.value = quiz.instructions || "";
      form.elements.defaultPoints.value = quiz.default_points || 100;
      form.elements.defaultTimer.value = quiz.default_timer || 20;

      document.getElementById("quizTitle").textContent = quiz.title;

      const questionForm = document.getElementById("questionForm");
      questionForm.elements.points.value = quiz.default_points || 100;
      questionForm.elements.timer.value = quiz.default_timer || 20;

      const list = document.getElementById("questionList");

      if (!data.questions.length) {
        list.textContent = "No questions added yet.";
        return;
      }

      list.innerHTML = "";

      data.questions.forEach(question => {
        const item = document.createElement("div");
        item.className = "card";

        const heading = document.createElement("strong");
        heading.textContent = question.question;

        const details = document.createElement("p");
        details.className = "muted";
        details.textContent =
          "Question " + question.question_order +
          " · " + question.points + " points · " +
          question.timer + " seconds";

        const answer = document.createElement("p");
        answer.textContent = "Correct answer: " + question.correct_answer;

        item.append(heading, details, answer);

        if (question.media_url) {
          const media = document.createElement("a");
          media.href = question.media_url;
          media.target = "_blank";
          media.rel = "noopener noreferrer";
          media.textContent = "Open media";
          item.append(media);
        }

        const remove = document.createElement("button");
        remove.className = "button secondary";
        remove.type = "button";
        remove.textContent = "Delete Question";

        remove.addEventListener("click", async () => {
          if (!confirm("Delete this question?")) return;

          try {
            await api(
              "/api/quizzes/" + quizId + "/questions/" + question.id,
              { method: "DELETE" }
            );
            await loadQuiz();
          } catch (error) {
            alert(error.message);
          }
        });

        item.append(remove);
        list.append(item);
      });
    }

    document.getElementById("quizForm").addEventListener("submit", async event => {
      event.preventDefault();

      const form = event.target;
      const message = document.getElementById("saveMessage");
      const data = Object.fromEntries(new FormData(form).entries());

      data.defaultPoints = Number(data.defaultPoints);
      data.defaultTimer = Number(data.defaultTimer);

      try {
        await api("/api/quizzes/" + quizId, {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(data)
        });

        message.textContent = "Changes saved!";
        await loadQuiz();
      } catch (error) {
        message.textContent = error.message;
      }
    });

    document.getElementById("questionForm").addEventListener("submit", async event => {
      event.preventDefault();

      const form = event.target;
      const message = document.getElementById("questionMessage");
      const values = Object.fromEntries(new FormData(form).entries());

      const options = [
        values.option1,
        values.option2,
        values.option3,
        values.option4
      ].filter(value => value && value.trim());

      const data = {
        question: values.question,
        options,
        correctAnswer: values.correctAnswer,
        points: Number(values.points),
        timer: Number(values.timer),
        mediaUrl: values.mediaUrl
      };

      try {
        await api("/api/quizzes/" + quizId + "/questions", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(data)
        });

        message.textContent = "Question added!";
        form.reset();
        await loadQuiz();
      } catch (error) {
        message.textContent = error.message;
      }
    });

    loadQuiz().catch(error => {
      document.getElementById("questionList").textContent = error.message;
    });
    </script>`;

    res.send(dashboardLayout(content, "Quiz Management", req.guild, script));
  } catch (error) {
    console.error("Quiz editor error:", error);
    res.status(500).send("Could not open quiz editor.");
  }
});

// ==========================================
// THEME SETTINGS API
// ==========================================

app.post("/api/theme", apiAuth, requireSelectedGuild, async (req, res) => {
  try {
    const theme = req.body.theme;

    if (!theme || typeof theme !== "object" || Array.isArray(theme)) {
      return res.status(400).json({
        success: false,
        message: "Invalid theme settings."
      });
    }

    const key = "theme:" + req.guild.id;

    await db.query(
      `INSERT INTO dorosia_settings (setting_key, setting_value)
       VALUES ($1, $2::jsonb)
       ON CONFLICT (setting_key)
       DO UPDATE SET setting_value = EXCLUDED.setting_value`,
      [key, JSON.stringify(theme)]
    );

    res.json({ success: true });
  } catch (error) {
    console.error("Theme save error:", error);
    res.status(500).json({
      success: false,
      message: "Could not save theme."
    });
  }
});

// ==========================================
// FALLBACK ROUTE
// ==========================================

app.use((req, res) => {
  if (req.path.startsWith("/api/")) {
    return res.status(404).json({
      success: false,
      message: "API route not found."
    });
  }

  res.status(404).send("Page not found.");
});

// ==========================================
// EXPORT
// ==========================================

module.exports = app;
