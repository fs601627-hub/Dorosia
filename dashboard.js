const express = require("express");
const session = require("express-session");
const db = require("./db");

const app = express();

app.set("trust proxy", 1);
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

app.use(session({
  secret: process.env.SESSION_SECRET || "change-this-secret",
  resave: false,
  saveUninitialized: false,
  cookie: {
    httpOnly: true,
    secure: true,
    sameSite: "lax",
    maxAge: 2 * 60 * 60 * 1000
  }
}));

function auth(req, res, next) {
  if (!req.session.loggedIn) return res.redirect("/");
  next();
}

app.get("/", (req, res) => {
  if (req.session.loggedIn) return res.redirect("/dashboard");

  res.send(`
  <html>
  <head>
    <meta name="viewport" content="width=device-width,initial-scale=1">
    <title>Dorosia Login</title>
    <style>
      *{box-sizing:border-box}
      body{margin:0;background:#171326;color:white;font-family:Arial;display:grid;place-items:center;min-height:100vh}
      .box{background:#29213e;padding:30px;border-radius:22px;width:88%;max-width:360px;text-align:center;border:1px solid #725b99}
      h1{color:#d9baff}
      input,button{width:100%;padding:13px;margin-top:13px;border:0;border-radius:10px}
      button{background:#a77be8;color:white;font-weight:bold}
    </style>
  </head>
  <body>
    <div class="box">
      <h1>✦ Dorosia ✦</h1>
      <p>Welcome to your magical dashboard</p>
      <form action="/login" method="POST">
        <input name="username" placeholder="Owner Username" required>
        <input name="password" type="password" placeholder="Password" required>
        <button type="submit">Enter Dashboard</button>
      </form>
    </div>
  </body>
  </html>`);
});

app.post("/login", (req, res) => {
  if (
    req.body.username !== process.env.OWNER_USERNAME ||
    req.body.password !== process.env.OWNER_PASSWORD
  ) return res.status(401).send("Invalid login.");

  req.session.regenerate(err => {
    if (err) return res.status(500).send("Login error.");
    req.session.loggedIn = true;
    res.redirect("/dashboard");
  });
});

app.get("/dashboard", auth, (req, res) => {
  res.send(`
  <!DOCTYPE html>
  <html>
  <head>
    <meta name="viewport" content="width=device-width,initial-scale=1">
    <title>Dorosia Dashboard</title>
    <style>
      *{box-sizing:border-box}
      body{margin:0;background:#171326;color:#f7edff;font-family:Arial}
      header{padding:22px;background:linear-gradient(120deg,#382451,#68458b);border-bottom:1px solid #9b79bb}
      header h1{margin:0;color:#f0d8ff}
      .layout{display:flex;min-height:90vh}
      aside{width:205px;background:#211a31;padding:15px}
      aside button{display:block;width:100%;text-align:left;margin:5px 0;padding:12px;border:0;border-radius:10px;background:#302442;color:#f4e8ff}
      aside button:hover{background:#76529a}
      main{padding:22px;flex:1;min-width:0}
      .card{background:#29213c;border:1px solid #59416e;border-radius:16px;padding:18px;margin-bottom:15px}
      h2{color:#e0c0ff}
      input,select,textarea{width:100%;padding:11px;margin:7px 0 14px;border-radius:8px;border:1px solid #70558a;background:#1c1729;color:white}
      label{color:#ddc5f1}
      .action{background:#a77be8;color:white;border:0;padding:11px 17px;border-radius:9px;margin:5px 3px}
      .hidden{display:none}
      .dot{color:#d8b5ff}
      .preview{padding:22px;border-radius:15px;text-align:center;margin-top:12px;background:linear-gradient(135deg,#382451,#76529a)}
      a{color:#e1c5ff}
      @media(max-width:650px){.layout{display:block}aside{width:100%;display:grid;grid-template-columns:1fr 1fr}main{padding:13px}}
    </style>
  </head>
  <body>
    <header>
      <h1>✦ Dorosia ✦</h1>
      <p>Your Quiz Kingdom Dashboard</p>
    </header>
    <div class="layout">
      <aside>
        <button onclick="show('overview')">⌂ Overview</button>
        <button onclick="show('quizzes')">✦ Quiz Management</button>
        <button onclick="show('create')">＋ Create Quiz</button>
        <button onclick="show('decor')">✧ Decor Studio</button>
        <button onclick="show('leaderboard')">♛ Leaderboard</button>
        <button onclick="show('history')">◷ Quiz History</button>
        <button onclick="show('staff')">♙ Staff Management</button>
        <button onclick="show('analytics')">▤ Activity & Analytics</button>
        <button onclick="show('settings')">⚙ Settings</button>
        <button onclick="location.href='/logout'">Logout</button>
      </aside>

      <main>
        <section id="overview">
          <h2>Welcome back, Owner!</h2>
          <div class="card">
            <h3>✦ Dorosia Overview</h3>
            <p>Your dashboard is ready for configuration.</p>
            <p>Manage your quizzes, themes and staff from here.</p>
          </div>
          <div class="card">
            <h3>Quick Access</h3>
            <button class="action" onclick="show('create')">Create a Quiz</button>
            <button class="action" onclick="show('decor')">Customize Decor</button>
          </div>
        </section>

        <section id="quizzes" class="hidden">
          <h2>Quiz Management</h2>
          <div class="card">
            <p>Create, edit, duplicate and manage your quizzes here.</p>
            <p>Quiz management connection will be added with the quiz database system.</p>
            <button class="action" onclick="show('create')">＋ Create Quiz</button>
          </div>
        </section>

        <section id="create" class="hidden">
          <h2>Create Quiz</h2>
          <div class="card">
            <label>Quiz Title</label>
            <input id="quizTitle" placeholder="Enter quiz title">
            <label>Quiz Category</label>
            <select id="quizCategory">
              <option>Text Quiz</option>
              <option>Picture Quiz</option>
              <option>Audio Quiz</option>
              <option>Video Quiz</option>
              <option>Mixed Quiz</option>
            </select>
            <label>Answer Method</label>
            <select id="answerMode">
              <option>Button Mode</option>
              <option>Text Mode</option>
            </select>
            <label>Quiz Instructions</label>
            <textarea id="quizInstructions" placeholder="Instructions before the first question"></textarea>
            <p>Quiz creation will be connected to the bot and database in the next integration step.</p>
          </div>
        </section>

        <section id="decor" class="hidden">
          <h2>✧ Decor Studio</h2>
          <div class="card">
            <label>Choose Theme</label>
            <select id="theme">
              <option value="lavender">Lavender Dream</option>
              <option value="pink">Pink Blossom</option>
              <option value="ocean">Ocean Glow</option>
              <option value="ruby">Ruby Night</option>
              <option value="custom">Custom Theme</option>
            </select>

            <label>Background Colour</label>
            <input type="color" id="bg" value="#382451">

            <label>Text Colour</label>
            <input type="color" id="txt" value="#f7edff">

            <label>Border Colour</label>
            <input type="color" id="border" value="#a77be8">

            <label>Accent Colour</label>
            <input type="color" id="accent" value="#d6aaff">

            <label>Gradient Colour</label>
            <input type="color" id="gradient" value="#76529a">

            <label>Decorations</label>
            <select id="decoration">
              <option>Stars ✦</option>
              <option>Moon ☾</option>
              <option>Clouds ☁</option>
              <option>Hearts ♡</option>
              <option>Sparkles ✧</option>
              <option>Dividers</option>
              <option>None</option>
            </select>

            <label>Customize Section</label>
            <select id="section">
              <option>Global Default</option>
              <option>Announcement</option>
              <option>Question</option>
              <option>Answer Options</option>
              <option>Correct Answer Reveal</option>
              <option>Scoreboard</option>
              <option>Final Leaderboard</option>
              <option>Start / End</option>
            </select>

            <div class="preview" id="preview">
              <h3>✦ Dorosia Preview ✦</h3>
              <p>Your magical quiz experience</p>
              <button class="action">Answer Option</button>
            </div>
            <button class="action" onclick="updatePreview()">Preview Theme</button>
            <button class="action" onclick="saveTheme()">Save Theme</button>
            <p id="themeStatus"></p>
          </div>
        </section>

        <section id="leaderboard" class="hidden">
          <h2>♛ Leaderboard</h2>
          <div class="card">Quiz leaderboard will appear here after database integration.</div>
        </section>

        <section id="history" class="hidden">
          <h2>Quiz History</h2>
          <div class="card">Past quiz records will appear here after database integration.</div>
        </section>

        <section id="staff" class="hidden">
          <h2>Staff Management</h2>
          <div class="card">Owner staff controls will be connected to the staff database.</div>
        </section>

        <section id="analytics" class="hidden">
          <h2>Activity & Analytics</h2>
          <div class="card">Owner-only bot and quiz activity statistics will appear here.</div>
        </section>

        <section id="settings" class="hidden">
          <h2>Settings</h2>
          <div class="card">
            <p>Dorosia dashboard settings.</p>
            <p>Account security and quiz preferences will be connected here.</p>
          </div>
        </section>
      </main>
    </div>

    <script>
      function show(id){
        document.querySelectorAll('main section').forEach(s=>s.classList.add('hidden'));
        document.getElementById(id).classList.remove('hidden');
      }

      function updatePreview(){
        const p=document.getElementById('preview');
        p.style.background='linear-gradient(135deg,'+
          document.getElementById('bg').value+','+
          document.getElementById('gradient').value+')';
        p.style.color=document.getElementById('txt').value;
        p.style.border='2px solid '+document.getElementById('border').value;
        p.querySelector('button').style.background=document.getElementById('accent').value;
      }

      async function saveTheme(){
        const data={
          theme:document.getElementById('theme').value,
          background:document.getElementById('bg').value,
          text:document.getElementById('txt').value,
          border:document.getElementById('border').value,
          accent:document.getElementById('accent').value,
          gradient:document.getElementById('gradient').value,
          decoration:document.getElementById('decoration').value,
          section:document.getElementById('section').value
        };

        const status=document.getElementById('themeStatus');
        try{
          const response=await fetch('/api/theme',{
            method:'POST',
            headers:{'Content-Type':'application/json'},
            body:JSON.stringify(data)
          });
          const result=await response.json();
          status.textContent=result.message;
        }catch(e){
          status.textContent='Could not save theme.';
        }
      }
    </script>
  </body>
  </html>`);
});

app.post("/api/theme", auth, async (req, res) => {
  try {
    await db.query(`
      CREATE TABLE IF NOT EXISTS dorosia_settings (
        setting_key TEXT PRIMARY KEY,
        setting_value JSONB NOT NULL
      )
    `);

    await db.query(`
      INSERT INTO dorosia_settings (setting_key, setting_value)
      VALUES ('global_theme', $1::jsonb)
      ON CONFLICT (setting_key)
      DO UPDATE SET setting_value = EXCLUDED.setting_value
    `, [JSON.stringify(req.body)]);

    res.json({ message: "Theme saved successfully!" });
  } catch (error) {
    console.error("Theme save error:", error.message);
    res.status(500).json({ message: "Could not save theme." });
  }
});

app.get("/logout", (req, res) => {
  req.session.destroy(() => res.redirect("/"));
});

app.get("/health", (req, res) => {
  res.send("Dorosia is online!");
});

module.exports = app;
