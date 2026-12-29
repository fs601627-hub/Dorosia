require("dotenv").config();

const crypto = require("crypto");

const {
  Client,
  GatewayIntentBits,
  REST,
  Routes,
  SlashCommandBuilder,
  PermissionFlagsBits,
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  EmbedBuilder,
  ModalBuilder,
  TextInputBuilder,
  TextInputStyle
} = require("discord.js");

const db = require("./db");
const dashboard = require("./dashboard");

const client = new Client({
  intents: [GatewayIntentBits.Guilds]
});

// Connect the bot with the central dashboard.
dashboard.setDiscordClient(client);

const STAFF = PermissionFlagsBits.ManageGuild;

const DASHBOARD_URL = (process.env.DASHBOARD_URL || "")
  .replace(/\/$/, "");

const runningQuizzes = new Map();


// ==========================================
// SLASH COMMANDS
// ==========================================

const commands = [
  new SlashCommandBuilder()
    .setName("dorosia")
    .setDescription("About Dorosia and its Dashboard"),

  new SlashCommandBuilder()
    .setName("quiz")
    .setDescription("Manage Dorosia quizzes")
    .setDefaultMemberPermissions(STAFF)

    .addSubcommand(sub =>
      sub
        .setName("create")
        .setDescription("Create a new quiz")
    )

    .addSubcommand(sub =>
      sub
        .setName("start")
        .setDescription("Start a quiz")
        .addStringOption(option =>
          option
            .setName("code")
            .setDescription("Quiz Code")
            .setRequired(true)
        )
    )

    .addSubcommand(sub =>
      sub
        .setName("pause")
        .setDescription("Pause a quiz")
        .addStringOption(option =>
          option
            .setName("code")
            .setDescription("Quiz Code")
            .setRequired(true)
        )
    )

    .addSubcommand(sub =>
      sub
        .setName("resume")
        .setDescription("Resume a quiz")
        .addStringOption(option =>
          option
            .setName("code")
            .setDescription("Quiz Code")
            .setRequired(true)
        )
    )

    .addSubcommand(sub =>
      sub
        .setName("end")
        .setDescription("End a quiz")
        .addStringOption(option =>
          option
            .setName("code")
            .setDescription("Quiz Code")
            .setRequired(true)
        )
    )

    .addSubcommand(sub =>
      sub
        .setName("preview")
        .setDescription("Preview a quiz")
        .addStringOption(option =>
          option
            .setName("code")
            .setDescription("Quiz Code")
            .setRequired(true)
        )
    )
].map(command => command.toJSON());


// ==========================================
// BOT READY
// ==========================================

client.once("ready", async () => {
  console.log(`${client.user.tag} is online!`);

  try {
    await db.initializeDatabase();

    // Reset quizzes interrupted by a restart.
    await db.query(`
      UPDATE quizzes
      SET status = 'draft'
      WHERE status IN ('active', 'paused')
    `);

    const rest = new REST({ version: "10" })
      .setToken(process.env.DISCORD_TOKEN);

    await rest.put(
      Routes.applicationCommands(process.env.CLIENT_ID),
      { body: commands }
    );

    console.log("Dorosia commands registered!");
    console.log("Dorosia database connected!");

  } catch (error) {
    console.error("Startup error:", error);
  }
});


// ==========================================
// INTERACTION HANDLER
// ==========================================

client.on("interactionCreate", async interaction => {
  try {
    if (interaction.isChatInputCommand()) {
      await handleCommand(interaction);
      return;
    }

    if (interaction.isButton()) {
      await handleAnswer(interaction);
      return;
    }

    if (interaction.isModalSubmit()) {
      await handleTextAnswer(interaction);
      return;
    }

  } catch (error) {
    console.error("Interaction error:", error);

    const message = {
      content: "Something went wrong. Please try again.",
      ephemeral: true
    };

    if (interaction.replied || interaction.deferred) {
      await interaction.followUp(message).catch(() => {});
    } else {
      await interaction.reply(message).catch(() => {});
    }
  }
});


// ==========================================
// COMMAND HANDLER
// ==========================================

async function handleCommand(interaction) {

  const command = interaction.commandName;

  // DOROSIA INFO

  if (command === "dorosia") {

    const embed = new EmbedBuilder()
      .setColor(0xA879E8)
      .setTitle("Dorosia ݁ ˖Ი𐑼⋆")
      .setDescription(
        "A dreamy space for creating and hosting quizzes.\n\n" +
        "Manage your quizzes through the Dorosia Dashboard."
      );

    if (DASHBOARD_URL) {
      embed.addFields({
        name: "Dashboard",
        value: `[Open Dorosia Dashboard](${DASHBOARD_URL}/dashboard)`
      });
    } else {
      embed.addFields({
        name: "Dashboard",
        value: "Dashboard link will be available after setup."
      });
    }

    return interaction.reply({
      embeds: [embed],
      ephemeral: true
    });
  }

  if (command !== "quiz") return;

  // Permission check

  if (!interaction.memberPermissions?.has(STAFF)) {
    return interaction.reply({
      content: "You need Manage Server permission.",
      ephemeral: true
    });
  }

  const action = interaction.options.getSubcommand();
  const guildId = interaction.guildId;


  // ========================================
  // CREATE QUIZ
  // ========================================

  if (action === "create") {

    const code = await generateQuizCode();

    const result = await db.query(
      `INSERT INTO quizzes
       (guild_id, quiz_code, title, status)
       VALUES ($1, $2, $3, 'draft')
       RETURNING id, quiz_code`,
      [guildId, code, "Untitled Quiz"]
    );

    const quiz = result.rows[0];

    const editorUrl = DASHBOARD_URL
      ? `${DASHBOARD_URL}/dashboard/quiz/${quiz.id}`
      : null;

    const embed = new EmbedBuilder()
      .setColor(0xA879E8)
      .setTitle("✦ Your Quiz Has Been Created! ✦")
      .setDescription(
        `**Quiz Code:** \`${quiz.quiz_code}\`\n` +
        "**Status:** Draft\n\n" +
        "Continue setting up your quiz in Dorosia Dashboard."
      );

    if (editorUrl) {
      embed.addFields({
        name: "Quiz Editor",
        value: `[Open this quiz in Dashboard](${editorUrl})`
      });
    }

    return interaction.reply({
      embeds: [embed],
      ephemeral: true
    });
  }


  // ========================================
  // FIND QUIZ
  // ========================================

  const code = interaction.options.getString("code")
    .trim()
    .toUpperCase();

  const result = await db.query(
    `SELECT *
     FROM quizzes
     WHERE guild_id = $1 AND quiz_code = $2`,
    [guildId, code]
  );

  const quiz = result.rows[0];

  if (!quiz) {
    return interaction.reply({
      content: "Quiz Code not found in this server.",
      ephemeral: true
    });
  }


  // ========================================
  // PREVIEW
  // ========================================

  if (action === "preview") {

    const questions = await db.query(
      `SELECT question_order, question, options, points, timer
       FROM quiz_questions
       WHERE quiz_id = $1
       ORDER BY question_order`,
      [quiz.id]
    );

    const description = questions.rows.length
      ? questions.rows.map((question, index) => {

          return (
            `**${index + 1}. ${question.question}**\n` +
            question.options.map((option, optionIndex) =>
              `${String.fromCharCode(65 + optionIndex)}. ${option}`
            ).join("\n") +
            `\nPoints: ${question.points} • Timer: ${question.timer}s`
          );

        }).join("\n\n")
      : "No questions have been added yet.";

    const embed = new EmbedBuilder()
      .setColor(0xA879E8)
      .setTitle(`✦ ${quiz.title} • Preview ✦`)
      .setDescription(description.slice(0, 4000))
      .setFooter({
        text: `Dorosia • ${quiz.quiz_code}`
      });

    return interaction.reply({
      embeds: [embed],
      ephemeral: true
    });
  }


  // ========================================
  // START QUIZ
  // ========================================

  if (action === "start") {

    if (runningQuizzes.has(quiz.id)) {
      return interaction.reply({
        content: "This quiz is already running.",
        ephemeral: true
      });
    }

    const questions = await db.query(
      `SELECT *
       FROM quiz_questions
       WHERE quiz_id = $1
       ORDER BY question_order`,
      [quiz.id]
    );

    if (!questions.rows.length) {
      return interaction.reply({
        content: "Add questions in Dashboard before starting.",
        ephemeral: true
      });
    }

    await db.query(
      "DELETE FROM quiz_answers WHERE quiz_id = $1",
      [quiz.id]
    );

    await db.query(
      "DELETE FROM quiz_scores WHERE quiz_id = $1",
      [quiz.id]
    );

    await db.query(
      `UPDATE quizzes
       SET status = 'active',
           channel_id = $1,
           started_at = NOW(),
           ended_at = NULL
       WHERE id = $2`,
      [interaction.channelId, quiz.id]
    );

    const runtime = {
      id: quiz.id,
      guildId: guildId,
      title: quiz.title,
      code: quiz.quiz_code,
      answerMode: quiz.answer_mode || "Button Mode",

      questions: questions.rows,

      current: 0,

      channel: interaction.channel,
      message: null,

      timeout: null,
      nextTimeout: null,

      paused: false,
      accepting: false,

      remaining: 0,
      endAt: 0
    };

    runningQuizzes.set(quiz.id, runtime);

    await interaction.reply({
      content: "✦ Dorosia quiz is starting!"
    });

    await showQuestion(runtime);

    return;
  }


  // ========================================
  // PAUSE / RESUME / END
  // ========================================

  const runtime = runningQuizzes.get(quiz.id);

  if (!runtime) {
    return interaction.reply({
      content: "This quiz is not currently running.",
      ephemeral: true
    });
  }


  // PAUSE

  if (action === "pause") {

    if (runtime.paused) {
      return interaction.reply({
        content: "This quiz is already paused.",
        ephemeral: true
      });
    }

    runtime.remaining = Math.max(
      0,
      Math.ceil((runtime.endAt - Date.now()) / 1000)
    );

    clearTimeout(runtime.timeout);
    clearTimeout(runtime.nextTimeout);

    runtime.timeout = null;
    runtime.nextTimeout = null;

    runtime.accepting = false;
    runtime.paused = true;

    await db.query(
      "UPDATE quizzes SET status = 'paused' WHERE id = $1",
      [quiz.id]
    );

    await interaction.reply("⏸️ Quiz paused!");

    return showQuestion(runtime, true);
  }


  // RESUME

  if (action === "resume") {

    if (!runtime.paused) {
      return interaction.reply({
        content: "This quiz is not paused.",
        ephemeral: true
      });
    }

    runtime.paused = false;

    await db.query(
      "UPDATE quizzes SET status = 'active' WHERE id = $1",
      [quiz.id]
    );

    await interaction.reply("✦ Quiz resumed!");

    return showQuestion(runtime, false, runtime.remaining);
  }


  // END

  if (action === "end") {

    clearTimeout(runtime.timeout);
    clearTimeout(runtime.nextTimeout);

    runtime.accepting = false;

    runningQuizzes.delete(quiz.id);

    await db.query(
      `UPDATE quizzes
       SET status = 'ended',
           ended_at = NOW()
       WHERE id = $1`,
      [quiz.id]
    );

    await interaction.reply("✦ Quiz ended!");

    return showFinalLeaderboard(runtime);
  }
}
// ==========================================
// UNIQUE QUIZ CODE
// ==========================================

async function generateQuizCode() {

  for (let i = 0; i < 10; i++) {

    const code = crypto.randomBytes(4)
      .toString("hex")
      .toUpperCase();

    const exists = await db.query(
      "SELECT id FROM quizzes WHERE quiz_code = $1",
      [code]
    );

    if (!exists.rows.length) {
      return code;
    }
  }

  throw new Error("Could not generate a unique Quiz Code.");
}


// ==========================================
// SHOW QUESTION
// ==========================================

async function showQuestion(runtime, paused = false, duration) {

  const question = runtime.questions[runtime.current];

  const letters = question.options.map((_, index) =>
    String.fromCharCode(65 + index)
  );

  const time = duration ?? question.timer ?? 20;

  runtime.accepting = !paused;

  const embed = new EmbedBuilder()
    .setColor(0xA879E8)
    .setTitle(`✦ ${runtime.title} ✦`)
    .setDescription(
      `**Question ${runtime.current + 1} / ${runtime.questions.length}**\n\n` +
      `${question.question}\n\n` +
      (
        runtime.answerMode === "Text Mode"
          ? "Submit your answer using the button below."
          : question.options.map((option, index) =>
              `**${letters[index]}.** ${option}`
            ).join("\n")
      ) +
      `\n\n${paused ? "⏸️ QUIZ PAUSED" : `⏳ ${time} seconds`}`
    )
    .setFooter({
      text: "Dorosia ݁ ˖Ი𐑼⋆ • Quiz Studio"
    });

  if (question.media_url) {
    embed.setImage(question.media_url);
  }

  const rows = [];

  if (runtime.answerMode === "Text Mode") {

    const row = new ActionRowBuilder()
      .addComponents(
        new ButtonBuilder()
          .setCustomId(
            `dorosia-text-open:${runtime.id}:${runtime.current}`
          )
          .setLabel("Submit Answer")
          .setStyle(ButtonStyle.Primary)
          .setDisabled(paused)
      );

    rows.push(row);

  } else {

    for (let i = 0; i < letters.length; i += 5) {

      const row = new ActionRowBuilder();

      for (
        let j = i;
        j < Math.min(i + 5, letters.length);
        j++
      ) {

        row.addComponents(
          new ButtonBuilder()
            .setCustomId(
              `dorosia-answer:${runtime.id}:${runtime.current}:${j}`
            )
            .setLabel(letters[j])
            .setStyle(ButtonStyle.Primary)
            .setDisabled(paused)
        );
      }

      rows.push(row);
    }
  }

  const payload = {
    embeds: [embed],
    components: rows
  };

  if (runtime.message) {
    await runtime.message.edit(payload);
  } else {
    runtime.message = await runtime.channel.send(payload);
  }

  clearTimeout(runtime.timeout);

  if (!paused) {

    runtime.endAt = Date.now() + time * 1000;

    runtime.timeout = setTimeout(() => {
      revealAnswer(runtime).catch(console.error);
    }, time * 1000);
  }
}


// ==========================================
// BUTTON ANSWER HANDLER
// ==========================================

async function handleAnswer(interaction) {

  const parts = interaction.customId.split(":");

  if (parts[0] === "dorosia-text-open") {

    const quizId = Number(parts[1]);
    const questionIndex = Number(parts[2]);

    const runtime = runningQuizzes.get(quizId);

    if (
      !runtime ||
      !runtime.accepting ||
      runtime.paused ||
      runtime.current !== questionIndex ||
      runtime.guildId !== interaction.guildId
    ) {
      return interaction.reply({
        content: "This question is no longer accepting answers.",
        ephemeral: true
      });
    }

    const modal = new ModalBuilder()
      .setCustomId(
        `dorosia-text-submit:${quizId}:${questionIndex}`
      )
      .setTitle("Submit Your Answer");

    const answerInput = new TextInputBuilder()
      .setCustomId("answer")
      .setLabel("Your answer")
      .setPlaceholder("Type your answer here...")
      .setStyle(TextInputStyle.Short)
      .setRequired(true)
      .setMaxLength(200);

    modal.addComponents(
      new ActionRowBuilder().addComponents(answerInput)
    );

    return interaction.showModal(modal);
  }

  if (parts[0] !== "dorosia-answer") return;

  const quizId = Number(parts[1]);
  const questionIndex = Number(parts[2]);
  const optionIndex = Number(parts[3]);

  const runtime = runningQuizzes.get(quizId);

  if (
    !runtime ||
    !runtime.accepting ||
    runtime.paused ||
    runtime.current !== questionIndex ||
    runtime.guildId !== interaction.guildId
  ) {
    return interaction.reply({
      content: "This question is no longer accepting answers.",
      ephemeral: true
    });
  }

  const question = runtime.questions[questionIndex];

  if (runtime.answerMode === "Text Mode") {
    return interaction.reply({
      content: "Please use the Submit Answer button.",
      ephemeral: true
    });
  }

  const answerText = question.options[optionIndex];

  if (answerText === undefined) {
    return interaction.reply({
      content: "Invalid answer.",
      ephemeral: true
    });
  }

  return saveAnswer(
    interaction,
    runtime,
    questionIndex,
    answerText
  );
}


// ==========================================
// TEXT ANSWER HANDLER
// ==========================================

async function handleTextAnswer(interaction) {

  const parts = interaction.customId.split(":");

  if (parts[0] !== "dorosia-text-submit") return;

  const quizId = Number(parts[1]);
  const questionIndex = Number(parts[2]);

  const runtime = runningQuizzes.get(quizId);

  if (
    !runtime ||
    !runtime.accepting ||
    runtime.paused ||
    runtime.current !== questionIndex ||
    runtime.guildId !== interaction.guildId
  ) {
    return interaction.reply({
      content: "This question is no longer accepting answers.",
      ephemeral: true
    });
  }

  const answerText = interaction.fields
    .getTextInputValue("answer")
    .trim();

  if (!answerText) {
    return interaction.reply({
      content: "Please enter an answer.",
      ephemeral: true
    });
  }

  return saveAnswer(
    interaction,
    runtime,
    questionIndex,
    answerText
  );
}


// ==========================================
// SAVE ANSWER
// ==========================================

async function saveAnswer(
  interaction,
  runtime,
  questionIndex,
  answerText
) {

  if (
    !runtime.accepting ||
    runtime.paused ||
    runtime.current !== questionIndex
  ) {
    return interaction.reply({
      content: "This question is no longer accepting answers.",
      ephemeral: true
    });
  }

  const question = runtime.questions[questionIndex];

  const normalize = value =>
    String(value).trim().toLowerCase();

  const correct =
    normalize(answerText) === normalize(question.correct_answer);

  const userId = interaction.user.id;

  const inserted = await db.query(
    `INSERT INTO quiz_answers
     (quiz_id, question_id, user_id, answer, is_correct, points_earned)
     VALUES ($1, $2, $3, $4, $5, $6)
     ON CONFLICT (question_id, user_id) DO NOTHING
     RETURNING id`,
    [
      runtime.id,
      question.id,
      userId,
      answerText,
      correct,
      correct ? question.points : 0
    ]
  );

  if (!inserted.rows.length) {
    return interaction.reply({
      content: "You have already answered this question.",
      ephemeral: true
    });
  }

  await db.query(
    `INSERT INTO quiz_scores
     (quiz_id, user_id, username, score)
     VALUES ($1, $2, $3, $4)
     ON CONFLICT (quiz_id, user_id)
     DO UPDATE SET
       score = quiz_scores.score + EXCLUDED.score,
       username = EXCLUDED.username`,
    [
      runtime.id,
      userId,
      interaction.user.username,
      correct ? question.points : 0
    ]
  );

  return interaction.reply({
    content: correct
      ? `✦ Correct! +${question.points} points.`
      : "Not quite! Better luck next question.",
    ephemeral: true
  });
}


// ==========================================
// ANSWER REVEAL
// ==========================================

async function revealAnswer(runtime) {

  if (!runningQuizzes.has(runtime.id)) return;

  runtime.accepting = false;

  clearTimeout(runtime.timeout);

  const question = runtime.questions[runtime.current];

  const answerIndex = question.options.findIndex(
    option =>
      String(option).trim().toLowerCase() ===
      String(question.correct_answer).trim().toLowerCase()
  );

  const answerLetter = answerIndex >= 0
    ? String.fromCharCode(65 + answerIndex)
    : "";

  const answerText = question.correct_answer;

  const scores = await db.query(
    `SELECT user_id, score
     FROM quiz_scores
     WHERE quiz_id = $1
     ORDER BY score DESC
     LIMIT 5`,
    [runtime.id]
  );

  const leaderboard = scores.rows.length
    ? scores.rows.map((row, index) =>
        `**${index + 1}.** <@${row.user_id}> — ${row.score} points`
      ).join("\n")
    : "No scores yet.";

  const embed = new EmbedBuilder()
    .setColor(0x63C58B)
    .setTitle("✦ Answer Revealed ✦")
    .setDescription(
      `**${question.question}**\n\n` +
      `Correct answer: **${answerLetter ? answerLetter + ". " : ""}${answerText}**\n\n` +
      `**Live Top 5**\n${leaderboard}`
    )
    .setFooter({
      text: "Dorosia ݁ ˖Ი𐑼⋆"
    });

  await runtime.message.edit({
    embeds: [embed],
    components: []
  });

  runtime.nextTimeout = setTimeout(async () => {

    if (!runningQuizzes.has(runtime.id)) return;

    if (runtime.current + 1 >= runtime.questions.length) {

      runningQuizzes.delete(runtime.id);

      await db.query(
        `UPDATE quizzes
         SET status = 'ended',
             ended_at = NOW()
         WHERE id = $1`,
        [runtime.id]
      );

      return showFinalLeaderboard(runtime);
    }

    runtime.current++;

    await showQuestion(runtime);

  }, 3000);
}


// ==========================================
// FINAL LEADERBOARD
// ==========================================

async function showFinalLeaderboard(runtime) {

  const scores = await db.query(
    `SELECT user_id, username, score
     FROM quiz_scores
     WHERE quiz_id = $1
     ORDER BY score DESC, username ASC`,
    [runtime.id]
  );

  const result = scores.rows.length
    ? scores.rows.map((row, index) =>
        `**${index + 1}.** <@${row.user_id}> — ${row.score} points`
      ).join("\n")
    : "No scores recorded.";

  const embed = new EmbedBuilder()
    .setColor(0xA879E8)
    .setTitle(`✦ ${runtime.title} • Final Leaderboard ✦`)
    .setDescription(result)
    .setFooter({
      text: "Thank you for playing with Dorosia!"
    });

  if (runtime.message) {
    await runtime.message.edit({
      embeds: [embed],
      components: []
    });
  } else {
    await runtime.channel.send({
      embeds: [embed]
    });
  }
}


// ==========================================
// DASHBOARD SERVER
// ==========================================

const PORT = process.env.PORT || 3000;

dashboard.listen(PORT, "0.0.0.0", () => {
  console.log(`Dorosia Dashboard running on port ${PORT}`);
});


// ==========================================
// LOGIN
// ==========================================

if (!process.env.DISCORD_TOKEN) {
  console.error("DISCORD_TOKEN is missing!");
  process.exit(1);
}

if (!process.env.CLIENT_ID) {
  console.error("CLIENT_ID is missing!");
  process.exit(1);
}

if (!process.env.DATABASE_URL) {
  console.error("DATABASE_URL is missing!");
  process.exit(1);
}

client.login(process.env.DISCORD_TOKEN);
