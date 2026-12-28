const express = require("express");
const session = require("express-session");

const app = express();

app.set("trust proxy", 1);
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

app.use(session({
  secret: process.env.SESSION_SECRET,
  resave: false,
  saveUninitialized: false,
  cookie: {
    httpOnly: true,
    secure: true,
    sameSite: "strict",
    maxAge: 2 * 60 * 60 * 1000
  }
}));

app.get("/", (req, res) => {
  if (req.session.loggedIn) {
    return res.send(`
      <h1>Dorosia Dashboard</h1>
      <h2>Welcome, Owner!</h2>
      <p>Login successful.</p>
      <a href="/logout">Logout</a>
    `);
  }

  res.send(`
    <html>
    <head>
      <title>Dorosia Login</title>
      <meta name="viewport" content="width=device-width, initial-scale=1">
      <style>
        body {
          background: #10111b;
          color: white;
          font-family: Arial;
          display: grid;
          place-items: center;
          min-height: 90vh;
        }
        .box {
          background: #202133;
          padding: 30px;
          border-radius: 15px;
          width: 80%;
          max-width: 350px;
        }
        input, button {
          box-sizing: border-box;
          width: 100%;
          padding: 13px;
          margin-top: 12px;
          border: 0;
          border-radius: 7px;
        }
        button {
          background: #9b7cff;
          color: white;
          font-weight: bold;
        }
      </style>
    </head>
    <body>
      <div class="box">
        <h1>Dorosia</h1>
        <p>Owner Login</p>
        <form action="/login" method="POST">
          <input name="username" placeholder="Username" required>
          <input name="password" type="password"
            placeholder="Password" required>
          <button type="submit">Login</button>
        </form>
      </div>
    </body>
    </html>
  `);
});

app.post("/login", (req, res) => {
  const { username, password } = req.body;

  if (
    !process.env.OWNER_USERNAME ||
    !process.env.OWNER_PASSWORD ||
    !process.env.SESSION_SECRET
  ) {
    return res.status(503).send("Login setup incomplete.");
  }

  if (
    username === process.env.OWNER_USERNAME &&
    password === process.env.OWNER_PASSWORD
  ) {
    req.session.regenerate((err) => {
      if (err) return res.status(500).send("Login error.");
      req.session.loggedIn = true;
      res.redirect("/");
    });
  } else {
    res.status(401).send("Invalid username or password.");
  }
});

app.get("/logout", (req, res) => {
  req.session.destroy(() => {
    res.redirect("/");
  });
});

module.exports = app;
