require("dotenv").config();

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
  EmbedBuilder
} = require("discord.js");

const db = require("./db");
const dashboard = require("./dashboard");

const client = new Client({
  intents: [GatewayIntentBits.Guilds]
});

const quizzes = new Map();
const activeCodes = new Map();

const staffPermission = PermissionFlagsBits.ManageGuild;

const commands = [
  new SlashCommandBuilder()
    .setName("quiz-create")
    .setDescription("Create a Dorosia quiz")
    .addStringOption(o =>
      o.setName("title").setDescription("Quiz title").setRequired(true))
    .addStringOption(o =>
      o.setName("code").setDescription("Unique quiz code").setRequired(true))
    .addIntegerOption(o =>
      o.setName("points").setDescription("Points per correct answer")
        .setMinValue(1).setMaxValue(1000).setRequired(true))
    .addIntegerOption(o =>
      o.setName("timer").setDescription("Seconds per question")
        .setMinValue(5).setMaxValue(300).setRequired(true))
    .setDefaultMemberPermissions(staffPermission),

  new SlashCommandBuilder()
    .setName("quiz-add")
    .setDescription("Add a question using JSON options")
    .addStringOption(o =>
      o.setName("question").setDescription("Question text").setRequired(true))
    .addStringOption(o =>
      o.setName("options").setDescription('Example: ["Red","Blue","Green"]')
        .setRequired(true))
    .addStringOption(o =>
      o.setName("answer").setDescription("Correct option letter: A, B, C...")
        .setRequired(true))
    .addIntegerOption(o =>
      o.setName("points").setDescription("Points for this question")
        .setMinValue(1).setMaxValue(1000))
    .addIntegerOption(o =>
      o.setName("timer").setDescription("Timer in seconds")
        .setMinValue(5).setMaxValue(300))
    .addStringOption(o =>
      o.setName("media").setDescription("Optional media URL"))
    .setDefaultMemberPermissions(staffPermission),

  new SlashCommandBuilder()
    .setName("quiz-start")
    .setDescription("Start the quiz")
    .setDefaultMemberPermissions(staffPermission),

  new SlashCommandBuilder()
    .setName("quiz-pause")
    .setDescription("Pause the quiz")
    .setDefaultMemberPermissions(staffPermission),

  new SlashCommandBuilder()
    .setName("quiz-resume")
    .setDescription("Resume the quiz")
    .setDefaultMemberPermissions(staffPermission),

  new SlashCommandBuilder()
    .setName("quiz-skip")
    .setDescription("Skip the current question")
    .setDefaultMemberPermissions(staffPermission),

  new SlashCommandBuilder()
    .setName("quiz-end")
    .setDescription("End the quiz")
    .setDefaultMemberPermissions(staffPermission),

  new SlashCommandBuilder()
    .setName("quiz-leaderboard")
    .setDescription("Show the current leaderboard")
];

client.once("ready", async () => {
  console.log(`${client.user.tag} is online!`);

  try {
    await db.query("SELECT NOW()");
    console.log("Neon database connected!");
  } catch (error) {
    console.error("Database connection failed:", error.message);
  }

  try {
    const rest = new REST({ version: "10" })
      .setToken(process.env.DISCORD_TOKEN);

    await rest.put(
      Routes.applicationCommands(process.env.CLIENT_ID),
      { body: commands.map(command => command.toJSON()) }
    );

    console.log("Dorosia commands registered!");
  } catch (error) {
    console.error("Command registration failed:", error);
  }
});

client.on("interactionCreate", async interaction => {
  try {
    if (interaction.isChatInputCommand()) {
      await handleCommand(interaction);
    } else if (interaction.isButton()) {
      await handleAnswer(interaction);
    }
  } catch (error) {
    console.error("Interaction error:", error);

    const reply = {
      content: "Something went wrong. Please try again.",
      ephemeral: true
    };

    if (interaction.replied || interaction.deferred) {
      await interaction.followUp(reply).catch(() => {});
    } else {
      await interaction.reply(reply).catch(() => {});
    }
  }
});

async function handleCommand(interaction) {
  const guildId = interaction.guildId;
  if (!guildId) return;

  const command = interaction.commandName;

  const staffCommands = [
    "quiz-create", "quiz-add", "quiz-start",
    "quiz-pause", "quiz-resume", "quiz-skip", "quiz-end"
  ];

  if (
    staffCommands.includes(command) &&
    !interaction.memberPermissions?.has(staffPermission)
  ) {
    return interaction.reply({
      content: "You need Manage Server permission.",
      ephemeral: true
    });
  }

  let quiz = quizzes.get(guildId);

  if (command === "quiz-create") {
    const code = interaction.options.getString("code")
      .trim().toUpperCase();

    if (activeCodes.has(code)) {
      return interaction.reply({
        content: "This Quiz Code is already active.",
        ephemeral: true
      });
    }

    if (quiz?.active) {
      return interaction.reply({
        content: "End the current quiz before creating another.",
        ephemeral: true
      });
    }

    quiz = {
      title: interaction.options.getString("title"),
      code,
      defaultPoints: interaction.options.getInteger("points"),
      defaultTimer: interaction.options.getInteger("timer"),
      questions: [],
      current: -1,
      scores: new Map(),
      joined: new Set(),
      answered: new Set(),
      active: false,
      paused: false,
      timeout: null,
      nextTimeout: null,
      message: null,
      channel: null,
      remaining: 0,
      startedAt: 0
    };

    quizzes.set(guildId, quiz);

    return interaction.reply(
      `✦ **${quiz.title}** created!\nQuiz Code: \`${code}\``
    );
  }

  if (!quiz && command !== "quiz-leaderboard") {
    return interaction.reply({
      content: "Create a quiz first using /quiz-create.",
      ephemeral: true
    });
  }

  if (command === "quiz-add") {
    if (quiz.active) {
      return interaction.reply({
        content: "Questions cannot be added while the quiz is running.",
        ephemeral: true
      });
    }

    let options;

    try {
      options = JSON.parse(interaction.options.getString("options"));
    } catch {
      return interaction.reply({
        content: 'Options must be valid JSON, e.g. ["Red","Blue","Green"].',
        ephemeral: true
      });
    }

    if (
      !Array.isArray(options) ||
      options.length < 2 ||
      options.length > 10 ||
      options.some(value => typeof value !== "string" || !value.trim())
    ) {
      return interaction.reply({
        content: "Add between 2 and 10 non-empty text options.",
        ephemeral: true
      });
    }

    const answer = interaction.options.getString("answer").trim().toUpperCase();
    const letters = options.map((_, index) => String.fromCharCode(65 + index));

    if (!letters.includes(answer)) {
      return interaction.reply({
        content: `Correct answer must be one of: ${letters.join(", ")}`,
        ephemeral: true
      });
    }

    quiz.questions.push({
      question: interaction.options.getString("question"),
      options,
      answer,
      points: interaction.options.getInteger("points") || quiz.defaultPoints,
      timer: interaction.options.getInteger("timer") || quiz.defaultTimer,
      media: interaction.options.getString("media")
    });

    return interaction.reply(
      `✦ Question ${quiz.questions.length} added successfully!`
    );
  }

  if (command === "quiz-start") {
    if (!quiz.questions.length) {
      return interaction.reply({
        content: "Add questions before starting.",
        ephemeral: true
      });
    }

    if (activeCodes.has(quiz.code)) {
      return interaction.reply({
        content: "This Quiz Code is already active.",
        ephemeral: true
      });
    }

    quiz.active = true;
    quiz.paused = false;
    quiz.current = 0;
    quiz.scores.clear();
    quiz.joined.clear();
    quiz.answered.clear();
    quiz.channel = interaction.channel;

    activeCodes.set(quiz.code, guildId);

    await interaction.reply("✦ Dorosia quiz is starting!");
    await showQuestion(quiz);
    return;
  }

  if (command === "quiz-pause") {
    if (!quiz.active || quiz.paused) {
      return interaction.reply({
        content: "There is no running quiz to pause.",
        ephemeral: true
      });
    }

    quiz.remaining = Math.max(
      0,
      Math.ceil((quiz.startedAt - Date.now()) / 1000)
    );

    clearTimeout(quiz.timeout);
    quiz.paused = true;

    await interaction.reply("Quiz paused.");
    return showQuestion(quiz, true);
  }

  if (command === "quiz-resume") {
    if (!quiz.active || !quiz.paused) {
      return interaction.reply({
        content: "The quiz is not paused.",
        ephemeral: true
      });
    }

    quiz.paused = false;

    await interaction.reply("Quiz resumed!");
    return showQuestion(quiz, false, quiz.remaining);
  }

  if (command === "quiz-skip") {
    if (!quiz.active) {
      return interaction.reply({
        content: "No active quiz.",
        ephemeral: true
      });
    }

    clearTimeout(quiz.timeout);
    await interaction.reply("Question skipped.");
    return revealAnswer(quiz);
  }

  if (command === "quiz-end") {
    if (!quiz.active) {
      return interaction.reply({
        content: "No active quiz.",
        ephemeral: true
      });
    }

    clearTimeout(quiz.timeout);
    clearTimeout(quiz.nextTimeout);
    quiz.active = false;
    quiz.paused = false;
    activeCodes.delete(quiz.code);

    await interaction.reply("Quiz ended!");
    return showFinalLeaderboard(quiz);
  }

  if (command === "quiz-leaderboard") {
    if (!quiz) {
      return interaction.reply({
        content: "No quiz found in this server.",
        ephemeral: true
      });
    }

    return interaction.reply({
      content: getLeaderboard(quiz),
      ephemeral: true
    });
  }
}

async function handleAnswer(interaction) {
  const parts = interaction.customId.split(":");

  if (parts[0] !== "dorosia") return;

  const guildId = parts[1];
  const questionIndex = Number(parts[2]);
  const answer = parts[3];

  const quiz = quizzes.get(guildId);

  if (!quiz || !quiz.active || quiz.paused) {
    return interaction.reply({
      content: "This quiz is not accepting answers right now.",
      ephemeral: true
    });
  }

  if (quiz.current !== questionIndex) {
    return interaction.reply({
      content: "This question has ended.",
      ephemeral: true
    });
  }

  const userId = interaction.user.id;
  const answerKey = `${questionIndex}:${userId}`;

  if (quiz.answered.has(answerKey)) {
    return interaction.reply({
      content: "You have already answered this question.",
      ephemeral: true
    });
  }

  quiz.answered.add(answerKey);
  quiz.joined.add(userId);

  const question = quiz.questions[questionIndex];

  if (answer === question.answer) {
    quiz.scores.set(
      userId,
      (quiz.scores.get(userId) || 0) + question.points
    );

    return interaction.reply({
      content: `✦ Correct answer! +${question.points} points.`,
      ephemeral: true
    });
  }

  return interaction.reply({
    content: "Not quite! Better luck on the next question.",
    ephemeral: true
  });
}

async function showQuestion(quiz, paused = false, duration) {
  const question = quiz.questions[quiz.current];
  const letters = question.options.map((_, index) =>
    String.fromCharCode(65 + index)
  );

  const time = duration ?? question.timer;

  const description = [
    `**Question ${quiz.current + 1} / ${quiz.questions.length}**`,
    "",
    question.question,
    "",
    ...question.options.map((option, index) =>
      `**${letters[index]}.** ${option}`
    ),
    "",
    paused ? "⏸️ **QUIZ PAUSED**" : `⏳ ${time} seconds`
  ].join("\n");

  const embed = new EmbedBuilder()
    .setColor(0xA879E8)
    .setTitle(`✦ ${quiz.title} ✦`)
    .setDescription(description)
    .setFooter({ text: "Dorosia • Quiz Studio" });

  if (question.media) {
    embed.setImage(question.media);
  }

  const rows = [];

  for (let i = 0; i < letters.length; i += 5) {
    const row = new ActionRowBuilder();

    for (const letter of letters.slice(i, i + 5)) {
      row.addComponents(
        new ButtonBuilder()
          .setCustomId(
            `dorosia:${quiz.channel.guildId}:${quiz.current}:${letter}`
          )
          .setLabel(letter)
          .setStyle(ButtonStyle.Primary)
          .setDisabled(paused)
      );
    }

    rows.push(row);
  }

  if (quiz.message) {
    await quiz.message.edit({ embeds: [embed], components: rows });
  } else {
    quiz.message = await quiz.channel.send({
      embeds: [embed],
      components: rows
    });
  }

  clearTimeout(quiz.timeout);

  if (!paused) {
    quiz.answered.clear();
    quiz.startedAt = Date.now() + time * 1000;

    quiz.timeout = setTimeout(() => {
      revealAnswer(quiz).catch(console.error);
    }, time * 1000);
  }
}

async function revealAnswer(quiz) {
  if (!quiz.active) return;

  clearTimeout(quiz.timeout);

  const question = quiz.questions[quiz.current];

  const embed = new EmbedBuilder()
    .setColor(0x63C58B)
    .setTitle("✦ Answer Revealed ✦")
    .setDescription(
      `**${question.question}**\n\n` +
      `Correct answer: **${question.answer}. ` +
      `${question.options[question.answer.charCodeAt(0) - 65]}**\n\n` +
      "**Live Top 5**\n" +
      getLeaderboard(quiz)
    )
    .setFooter({ text: "Dorosia • Answer Reveal" });

  await quiz.message.edit({
    embeds: [embed],
    components: []
  });

  quiz.nextTimeout = setTimeout(async () => {
    if (!quiz.active) return;

    if (quiz.current + 1 >= quiz.questions.length) {
      quiz.active = false;
      activeCodes.delete(quiz.code);
      return showFinalLeaderboard(quiz);
    }

    quiz.current++;
    await showQuestion(quiz);
  }, 3000);
}

function getLeaderboard(quiz) {
  const sorted = [...quiz.scores.entries()]
    .sort((a, b) => b[1] - a[1]);

  if (!sorted.length) return "No scores yet.";

  return sorted.slice(0, 5).map(([id, score], index) =>
    `**${index + 1}.** <@${id}> — ${score} points`
  ).join("\n");
}

async function showFinalLeaderboard(quiz) {
  const sorted = [...quiz.scores.entries()]
    .sort((a, b) => b[1] - a[1]);

  const result = sorted.length
    ? sorted.map(([id, score], index) =>
        `**${index + 1}.** <@${id}> — ${score} points`
      ).join("\n")
    : "No scores recorded.";

  const embed = new EmbedBuilder()
    .setColor(0xA879E8)
    .setTitle(`✦ ${quiz.title} • Final Leaderboard ✦`)
    .setDescription(result)
    .setFooter({ text: "Thank you for playing with Dorosia!" });

  if (quiz.message) {
    await quiz.message.edit({
      embeds: [embed],
      components: []
    });
  }
}

const PORT = process.env.PORT || 3000;

dashboard.listen(PORT, "0.0.0.0", () => {
  console.log(`Dorosia Dashboard running on port ${PORT}`);
});

client.login(process.env.DISCORD_TOKEN);

