
require("dotenv").config();

const {
  Client,
  GatewayIntentBits,
  REST,
  Routes,
  SlashCommandBuilder,
  PermissionFlagsBits,
  EmbedBuilder,
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle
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
    .setDefaultMemberPermissions(staffPermission)
    .addStringOption(o =>
      o.setName("title")
        .setDescription("Quiz title")
        .setRequired(true)
    ),

  new SlashCommandBuilder()
    .setName("quiz-add")
    .setDescription("Add a question to the quiz")
    .setDefaultMemberPermissions(staffPermission)
    .addStringOption(o =>
      o.setName("question")
        .setDescription("Your question")
        .setRequired(true)
    )
    .addStringOption(o =>
      o.setName("option_a")
        .setDescription("Option A")
        .setRequired(true)
    )
    .addStringOption(o =>
      o.setName("option_b")
        .setDescription("Option B")
        .setRequired(true)
    )
    .addStringOption(o =>
      o.setName("option_c")
        .setDescription("Option C")
        .setRequired(true)
    )
    .addStringOption(o =>
      o.setName("option_d")
        .setDescription("Option D")
        .setRequired(true)
    )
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
    .addAttachmentOption(o =>
      o.setName("media")
        .setDescription("Optional picture, audio or video")
        .setRequired(false)
    ),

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
    .setDescription("Show quiz leaderboard")
];

client.once("ready", async () => {
  console.log(`${client.user.tag} is online!`);

  const rest = new REST({ version: "10" })
    .setToken(process.env.DISCORD_TOKEN);

  try {
    await rest.put(
      Routes.applicationGuildCommands(
        process.env.CLIENT_ID,
        process.env.GUILD_ID
      ),
      { body: commands.map(c => c.toJSON()) }
    );

    console.log("Dorosia commands registered!");
  } catch (error) {
    console.error("Command registration error:", error);
  }
});

function isStaff(interaction) {
  return interaction.memberPermissions?.has(staffPermission);
}

function getLeaderboard(quiz) {
  const scores = [...quiz.scores.entries()]
    .sort((a, b) => b[1] - a[1]);

  if (!scores.length) return "No scores yet.";

  return scores.map(([id, score], index) =>
    `**${index + 1}.** <@${id}> — ${score} points`
  ).join("\n");
}

async function showQuestion(channel, quiz) {
  const index = quiz.currentIndex;
  const q = quiz.questions[index];

  const embed = new EmbedBuilder()
    .setColor(0x9B7EBD)
    .setTitle(`✦ ${quiz.title}`)
    .setDescription(
      `**Question ${index + 1}/${quiz.questions.length}**\n\n${q.question}`
    )
    .addFields(
      { name: "A", value: q.options.A, inline: true },
      { name: "B", value: q.options.B, inline: true },
      { name: "C", value: q.options.C, inline: true },
      { name: "D", value: q.options.D, inline: true }
    )
    .setFooter({ text: "Choose your answer below!" });

  let content = "";

  if (q.media) {
    if (q.media.contentType?.startsWith("image/")) {
      embed.setImage(q.media.url);
    } else {
      content = `**Question media:** ${q.media.url}`;
    }
  }

  const row = new ActionRowBuilder().addComponents(
    ["A", "B", "C", "D"].map(letter =>
      new ButtonBuilder()
        .setCustomId(`dq_${quiz.guildId}_${index}_${letter}`)
        .setLabel(letter)
        .setStyle(ButtonStyle.Secondary)
    )
  );

  await channel.send({
    content,
    embeds: [embed],
    components: [row]
  });
}

client.on("interactionCreate", async interaction => {
  try {
    if (interaction.isButton()) {
      const parts = interaction.customId.split("_");

      if (parts[0] !== "dq") return;

      const [, guildId, questionIndex, answer] = parts;
      const quiz = quizzes.get(guildId);

      if (!quiz || !quiz.started || quiz.ended) {
        return interaction.reply({
          content: "This quiz is not active.",
          ephemeral: true
        });
      }

      if (quiz.currentIndex !== Number(questionIndex)) {
        return interaction.reply({
          content: "This question is no longer active.",
          ephemeral: true
        });
      }

      const question = quiz.questions[quiz.currentIndex];

      if (question.answered.has(interaction.user.id)) {
        return interaction.reply({
          content: "You have already answered this question!",
          ephemeral: true
        });
      }

      question.answered.add(interaction.user.id);

      if (answer === question.answer) {
        const oldScore = quiz.scores.get(interaction.user.id) || 0;
        quiz.scores.set(interaction.user.id, oldScore + 1);

        return interaction.reply({
          content: "Correct! +1 point.",
          ephemeral: true
        });
      }

      return interaction.reply({
        content: "Incorrect answer! Better luck next time.",
        ephemeral: true
      });
    }

    if (!interaction.isChatInputCommand()) return;

    const guildId = interaction.guildId;
    const command = interaction.commandName;

    if (command !== "quiz-leaderboard" && !isStaff(interaction)) {
      return interaction.reply({
        content: "Only staff members can use this command.",
        ephemeral: true
      });
    }

    if (command === "quiz-create") {
      const title = interaction.options.getString("title");

      quizzes.set(guildId, {
        guildId,
        title,
        questions: [],
        currentIndex: -1,
        started: false,
        ended: false,
        scores: new Map()
      });

      return interaction.reply(`Quiz **${title}** created!`);
    }

    const quiz = quizzes.get(guildId);

    if (!quiz) {
      return interaction.reply({
        content: "Create a quiz first using /quiz-create.",
        ephemeral: true
      });
    }

    if (command === "quiz-add") {
      if (quiz.started || quiz.ended) {
        return interaction.reply({
          content: "You cannot add questions after the quiz starts.",
          ephemeral: true
        });
      }

      const media = interaction.options.getAttachment("media");

      quiz.questions.push({
        question: interaction.options.getString("question"),
        options: {
          A: interaction.options.getString("option_a"),
          B: interaction.options.getString("option_b"),
          C: interaction.options.getString("option_c"),
          D: interaction.options.getString("option_d")
        },
        answer: interaction.options.getString("answer"),
        media: media ? {
          url: media.url,
          contentType: media.contentType
        } : null,
        answered: new Set()
      });

      return interaction.reply({
        content: `Question added! Total questions: ${quiz.questions.length}`,
        ephemeral: true
      });
    }

    if (command === "quiz-start") {
      if (quiz.started || quiz.ended) {
        return interaction.reply("This quiz has already started or ended.");
      }

      if (!quiz.questions.length) {
        return interaction.reply("Add at least one question first!");
      }

      quiz.started = true;
      quiz.currentIndex = 0;

      await interaction.reply("Quiz started!");
      return showQuestion(interaction.channel, quiz);
    }

    if (command === "quiz-next") {
      if (!quiz.started || quiz.ended) {
        return interaction.reply("No active quiz to continue.");
      }

      if (quiz.currentIndex + 1 >= quiz.questions.length) {
        return interaction.reply("All questions are finished! Use /quiz-end.");
      }

      quiz.currentIndex++;
      await interaction.reply("Next question!");
      return showQuestion(interaction.channel, quiz);
    }

    if (command === "quiz-end") {
      if (!quiz.started || quiz.ended) {
        return interaction.reply("No active quiz to end.");
      }

      quiz.ended = true;

      const embed = new EmbedBuilder()
        .setColor(0x9B7EBD)
        .setTitle(`✦ ${quiz.title} — Final Leaderboard`)
        .setDescription(getLeaderboard(quiz));

      return interaction.reply({ embeds: [embed] });
    }

    if (command === "quiz-leaderboard") {
      const embed = new EmbedBuilder()
        .setColor(0x9B7EBD)
        .setTitle(`✦ ${quiz.title} — Leaderboard`)
        .setDescription(getLeaderboard(quiz));

      return interaction.reply({ embeds: [embed] });
    }

  } catch (error) {
    console.error(error);

    if (interaction.isRepliable() && !interaction.replied && !interaction.deferred) {
      await interaction.reply({
        content: "Something went wrong. Please try again.",
        ephemeral: true
      });
    }
  }
});

client.login(process.env.DISCORD_TOKEN);
