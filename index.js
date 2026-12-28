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

const client = new Client({
  intents: [GatewayIntentBits.Guilds]
});

const quizzes = new Map();

const staffPermission = PermissionFlagsBits.ManageGuild;

const commands = [
  new SlashCommandBuilder()
    .setName("quiz-create")
    .setDescription("Create a new quiz")
    .addStringOption(o =>
      o.setName("title").setDescription("Quiz title").setRequired(true)
    )
    .setDefaultMemberPermissions(staffPermission),

  new SlashCommandBuilder()
    .setName("quiz-add")
    .setDescription("Add a question")
    .addStringOption(o => o.setName("question").setDescription("Question").setRequired(true))
    .addStringOption(o => o.setName("option_a").setDescription("Option A").setRequired(true))
    .addStringOption(o => o.setName("option_b").setDescription("Option B").setRequired(true))
    .addStringOption(o => o.setName("option_c").setDescription("Option C").setRequired(true))
    .addStringOption(o => o.setName("option_d").setDescription("Option D").setRequired(true))
    .addStringOption(o =>
      o.setName("answer")
        .setDescription("Correct answer")
        .setRequired(true)
        .addChoices(
          { name: "A", value: "A" },
          { name: "B", value: "B" },
          { name: "C", value: "C" },
          { name: "D", value: "D" }
        )
    )
    .addStringOption(o =>
      o.setName("media").setDescription("Optional image/audio/video URL").setRequired(false)
    )
    .setDefaultMemberPermissions(staffPermission),

  new SlashCommandBuilder()
    .setName("quiz-start")
    .setDescription("Start the quiz")
    .setDefaultMemberPermissions(staffPermission),

  new SlashCommandBuilder()
    .setName("quiz-next")
    .setDescription("Show the next question")
    .setDefaultMemberPermissions(staffPermission),

  new SlashCommandBuilder()
    .setName("quiz-end")
    .setDescription("End the quiz")
    .setDefaultMemberPermissions(staffPermission),

  new SlashCommandBuilder()
    .setName("quiz-leaderboard")
    .setDescription("View quiz leaderboard")
];

client.once("ready", async () => {
  console.log(`${client.user.tag} is online!`);

  try {
    const rest = new REST({ version: "10" }).setToken(process.env.DISCORD_TOKEN);

    await rest.put(
      Routes.applicationCommands(process.env.CLIENT_ID),
      { body: commands.map(command => command.toJSON()) }
    );

    console.log("Global quiz commands registered!");
  } catch (error) {
    console.error("Command registration error:", error);
  }
});

client.on("interactionCreate", async interaction => {
  if (interaction.isChatInputCommand()) {
    const guildId = interaction.guildId;
    if (!guildId) return;

    const name = interaction.commandName;
    let quiz = quizzes.get(guildId);

    if (name !== "quiz-leaderboard" &&
        !interaction.memberPermissions.has(PermissionFlagsBits.ManageGuild)) {
      return interaction.reply({
        content: "You need Manage Server permission to use this command.",
        ephemeral: true
      });
    }

    if (name === "quiz-create") {
      const title = interaction.options.getString("title");

      quizzes.set(guildId, {
        title,
        questions: [],
        current: -1,
        scores: new Map(),
        answered: new Set(),
        active: false
      });

      return interaction.reply(`Quiz **${title}** created!`);
    }

    if (!quiz && name !== "quiz-leaderboard") {
      return interaction.reply({
        content: "Create a quiz first using /quiz-create.",
        ephemeral: true
      });
    }

    if (name === "quiz-add") {
      if (quiz.active) {
        return interaction.reply({
          content: "You cannot add questions while the quiz is running.",
          ephemeral: true
        });
      }

      quiz.questions.push({
        question: interaction.options.getString("question"),
        options: {
          A: interaction.options.getString("option_a"),
          B: interaction.options.getString("option_b"),
          C: interaction.options.getString("option_c"),
          D: interaction.options.getString("option_d")
        },
        answer: interaction.options.getString("answer"),
        media: interaction.options.getString("media")
      });

      return interaction.reply(
        `Question ${quiz.questions.length} added successfully!`
      );
    }

    if (name === "quiz-start") {
      if (quiz.questions.length === 0) {
        return interaction.reply({
          content: "Add questions first using /quiz-add.",
          ephemeral: true
        });
      }

      quiz.active = true;
      quiz.current = 0;

      return sendQuestion(interaction, guildId);
    }

    if (name === "quiz-next") {
      if (!quiz.active) {
        return interaction.reply({
          content: "No active quiz.",
          ephemeral: true
        });
      }

      if (quiz.current + 1 >= quiz.questions.length) {
        return interaction.reply({
          content: "No more questions! Use /quiz-end.",
          ephemeral: true
        });
      }

      quiz.current++;
      return sendQuestion(interaction, guildId);
    }

    if (name === "quiz-end") {
      if (!quiz) {
        return interaction.reply({ content: "No quiz found.", ephemeral: true });
      }

      quiz.active = false;

      const leaderboard = getLeaderboard(quiz);

      return interaction.reply({
        content: `**${quiz.title} — Quiz ended!**\n\n${leaderboard}`
      });
    }

    if (name === "quiz-leaderboard") {
      if (!quiz) {
        return interaction.reply({
          content: "No quiz found in this server.",
          ephemeral: true
        });
      }

      return interaction.reply({
        content: `**${quiz.title} — Leaderboard**\n\n${getLeaderboard(quiz)}`
      });
    }
  }

  if (interaction.isButton()) {
    const parts = interaction.customId.split("_");
    if (parts[0] !== "dq") return;

    const guildId = parts[1];
    const questionIndex = Number(parts[2]);
    const answer = parts[3];

    const quiz = quizzes.get(guildId);

    if (!quiz || !quiz.active || quiz.current !== questionIndex) {
      return interaction.reply({
        content: "This question is no longer active.",
        ephemeral: true
      });
    }

    const userId = interaction.user.id;
    const answerKey = `${questionIndex}_${userId}`;

    if (quiz.answered.has(answerKey)) {
      return interaction.reply({
        content: "You have already answered this question!",
        ephemeral: true
      });
    }

    quiz.answered.add(answerKey);

    if (answer === quiz.questions[questionIndex].answer) {
      quiz.scores.set(userId, (quiz.scores.get(userId) || 0) + 1);

      return interaction.reply({
        content: "Correct answer! +1 point",
        ephemeral: true
      });
    }

    return interaction.reply({
      content: "Wrong answer! Better luck next time.",
      ephemeral: true
    });
  }
});

async function sendQuestion(interaction, guildId) {
  const quiz = quizzes.get(guildId);
  const q = quiz.questions[quiz.current];

  const embed = new EmbedBuilder()
    .setTitle(quiz.title)
    .setDescription(
      `**Question ${quiz.current + 1}/${quiz.questions.length}**\n\n${q.question}\n\n` +
      `**A.** ${q.options.A}\n` +
      `**B.** ${q.options.B}\n` +
      `**C.** ${q.options.C}\n` +
      `**D.** ${q.options.D}`
    )
    .setColor(0x9B59B6);

  if (q.media) {
    const isImage = /\.(png|jpg|jpeg|gif|webp)(\?.*)?$/i.test(q.media);
    if (isImage) {
      embed.setImage(q.media);
    } else {
      embed.addFields({ name: "Media", value: q.media });
    }
  }

  const row = new ActionRowBuilder().addComponents(
    ["A", "B", "C", "D"].map(letter =>
      new ButtonBuilder()
        .setCustomId(`dq_${guildId}_${quiz.current}_${letter}`)
        .setLabel(letter)
        .setStyle(ButtonStyle.Primary)
    )
  );

  return interaction.reply({ embeds: [embed], components: [row] });
}

function getLeaderboard(quiz) {
  const scores = [...quiz.scores.entries()]
    .sort((a, b) => b[1] - a[1]);

  if (scores.length === 0) return "No scores yet.";

  return scores.map(([id, score], index) =>
    `**${index + 1}.** <@${id}> — ${score} points`
  ).join("\n");
}

client.login(process.env.DISCORD_TOKEN);
const dashboard = require("./dashboard");

const PORT = process.env.PORT || 3000;

dashboard.listen(PORT, "0.0.0.0", () => {
  console.log(`Dorosia Dashboard running on port ${PORT}`);
});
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

module.exports = db;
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

module.exports = db;
