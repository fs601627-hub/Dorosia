const express = require("express");
const app = express();

app.use(express.json());
app.use(express.urlencoded({ extended: true }));

app.get("/", (req, res) => {
  res.send(`
    <!DOCTYPE html>
    <html>
    <head>
      <title>Dorosia Dashboard</title>
      <meta name="viewport" content="width=device-width, initial-scale=1">
      <style>
        body {
          background: #10111b;
          color: white;
          font-family: Arial, sans-serif;
          text-align: center;
          padding: 40px 15px;
        }
        .card {
          background: #1c1d2b;
          padding: 30px;
          border-radius: 15px;
          max-width: 500px;
          margin: auto;
        }
        h1 { color: #b9a0ff; }
        p { color: #c5c5d3; }
      </style>
    </head>
    <body>
      <div class="card">
        <h1>Dorosia</h1>
        <p>Quiz Management Dashboard</p>
        <h2>Welcome!</h2>
        <p>Your dashboard is ready for setup.</p>
      </div>
    </body>
    </html>
  `);
});

module.exports = app;
