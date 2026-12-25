/**
 * Slash Command Handler
 * Processes slash commands and returns appropriate responses
 */

import {
  AI_CONFIG,
  PERSONAL_INFO,
  SITE_CONFIG,
  ANALYTICS_EVENTS,
} from "./constants";
import { trackEvent } from "./analytics";

export interface SlashCommandResponse {
  type: "command" | "message";
  content: string;
  data?: unknown;
}

/**
 * Process a message to check if it's a slash command
 * Returns the command response or null if not a command
 */
export function processSlashCommand(
  message: string
): SlashCommandResponse | null {
  const trimmedMessage = message.trim().toLowerCase();

  // Check if message starts with /
  if (!trimmedMessage.startsWith("/")) {
    return null;
  }

  // Extract command (first word) and any trailing text
  const parts = trimmedMessage.split(/\s+/);
  const commandPart = parts[0];
  const hasExtraText = parts.length > 1;

  // Find matching command
  const command = AI_CONFIG.commands.find(
    (cmd) =>
      cmd.command === commandPart ||
      cmd.aliases?.some((alias) => alias === commandPart)
  );

  if (!command) {
    return {
      type: "message",
      content: trimmedMessage,
    };
  }

  // If the user typed extra text after the command (e.g. "/contact how to send a form?"),
  // pass the full message to the LLM instead of showing the static template
  if (hasExtraText) {
    return {
      type: "message",
      content: message.trim(),
    };
  }

  // Track slash command usage (only for pure command invocations)
  trackEvent({
    eventType: ANALYTICS_EVENTS.SLASH_COMMAND_USED,
    eventData: {
      command: command.command,
      usedAlias: commandPart !== command.command ? commandPart : null,
    },
  });

  // Generate response based on command
  return generateCommandResponse(command.command);
}

/**
 * Generate response for a specific command
 */
function generateCommandResponse(command: string): SlashCommandResponse {
  switch (command) {
    case "/skills":
      return {
        type: "command",
        content: formatSkillsResponse(),
      };

    case "/experiences":
      return {
        type: "command",
        content: formatExperiencesResponse(),
      };

    case "/projects":
      return {
        type: "command",
        content: formatProjectsResponse(),
      };

    case "/about":
      return {
        type: "command",
        content: formatAboutResponse(),
      };

    case "/contact":
      return {
        type: "command",
        content: formatContactResponse(),
      };

    case "/hire":
      return {
        type: "command",
        content: formatHireResponse(),
      };

    case "/help":
      return {
        type: "command",
        content: formatHelpResponse(),
      };

    default:
      return {
        type: "message",
        content: command,
      };
  }
}

/**
 * Format skills response
 */
function formatSkillsResponse(): string {
  return `# 🎯 Skills\n\nSee the Skills section on the [portfolio home page](/) for the current list.`;
}

/**
 * Format experiences response
 */
function formatExperiencesResponse(): string {
  const { name, experience } = PERSONAL_INFO;

  let response = `# 💼 Work Experience\n\n`;
  response += `I'm **${name}**, with **${experience.years} years** of experience in **${experience.focus}**, starting in ${SITE_CONFIG.yearStarted}.\n\n`;
  response += `See the [portfolio home page](/) for the roles listed in my work history.\n\n`;

  return response;
}

/**
 * Format projects response
 */
function formatProjectsResponse(): string {
  let response = `# 🚀 Projects & Portfolio\n\n`;
  response += `Browse the published work on my portfolio. Project pages list the details and links available for each project.\n\n`;
  response += `### Browse my work:\n`;
  response += `- 🌐 [View all projects](/projects)\n`;
  response += `- 📝 [Read my blog](/blogs)\n\n`;

  return response;
}

/**
 * Format about response
 */
function formatAboutResponse(): string {
  const { name, tagline, shortBio, longBio } = PERSONAL_INFO;

  let response = `# 👤 About Me\n\n`;
  response += `**${name}**\n\n`;
  response += `*${tagline}*\n\n`;
  response += `${shortBio}\n\n`;
  response += `${longBio}\n\n`;
  response += `Ask me anything about my work and experience.`;

  return response;
}

/**
 * Format contact response
 */
function formatContactResponse(): string {
  const { email, location } = PERSONAL_INFO;
  const { author } = SITE_CONFIG;

  let response = `# 📧 Contact Information\n\n`;

  if (email) {
    response += `📩 **Email:** [${email}](mailto:${email})\n\n`;
  }

  if (location) {
    response += `📍 **Location:** ${location}\n\n`;
  }

  response += `### Connect with me:\n\n`;

  if (author.github) {
    response += `- **GitHub:** [github.com/${author.github}](https://github.com/${author.github})\n`;
  }
  if (author.linkedin) {
    response += `- **LinkedIn:** [linkedin.com/in/${author.linkedin}](https://linkedin.com/in/${author.linkedin})\n`;
  }
  if (author.twitter) {
    response += `- **Twitter/X:** [${author.twitter}](https://x.com/${author.twitter.replace("@", "")})\n`;
  }
  if (author.instagram) {
    response += `- **Instagram:** [instagram.com/${author.instagram}](https://instagram.com/${author.instagram})\n`;
  }
  if (author.facebook) {
    response += `- **Facebook:** [facebook.com/${author.facebook}](https://facebook.com/${author.facebook})\n`;
  }

  response += `\n💬 Want to get in touch? Just type something like *"I'd like to connect"* or *"I want to hire you"* right here in the chat — I can help you send a message directly!\n`;
  response += `\nFeel free to reach out with a question or opportunity.`;
  response += `\n\n💡 **Related:** Try \`/hire\` to discuss a role, or \`/about\` to learn more about me.`;

  return response;
}

/**
 * Format hire/availability response
 */
function formatHireResponse(): string {
  const { name, experience } = PERSONAL_INFO;

  let response = `# 🤝 Interested in Working Together?\n\n`;
  response += `I'm **${name}**, with **${experience.years} years** in **${experience.focus}**.\n\n`;
  response += `If you have a role, project, or collaboration in mind, send me a message so we can discuss it.\n\n`;
  response += `The easiest way is to drop me a message right here in the chat, or reach me at **${PERSONAL_INFO.email}**\n\n`;
  response += `💡 **Related:** Try \`/contact\` for all my links, or \`/projects\` to see what I've built.`;

  return response;
}

/**
 * Format help response — lists all available commands
 */
function formatHelpResponse(): string {
  const categories: Record<string, { label: string; icon: string }> = {
    explore: { label: "Explore", icon: "🔍" },
    connect: { label: "Connect", icon: "🔗" },
    utility: { label: "Utility", icon: "⚙️" },
  };

  let response = `# ❓ Available Commands\n\n`;

  // Getting started section
  response += `### 🚀 Getting Started\n`;
  response += `Not sure where to begin? Try one of these:\n`;
  response += `- Type \`/skills\` to see what I work with\n`;
  response += `- Type \`/experiences\` to explore my career\n`;
  response += `- Or just ask me anything in plain English!\n\n`;

  // Group commands by category
  const grouped: Record<string, typeof AI_CONFIG.commands> = {};
  AI_CONFIG.commands.forEach((cmd) => {
    const cat = cmd.category || "utility";
    if (!grouped[cat]) grouped[cat] = [];
    grouped[cat].push(cmd);
  });

  for (const [cat, cmds] of Object.entries(grouped)) {
    const meta = categories[cat] || { label: cat, icon: "📌" };
    response += `### ${meta.icon} ${meta.label}\n`;
    cmds.forEach((cmd) => {
      response += `- **${cmd.command}** — ${cmd.description}`;
      if (cmd.aliases && cmd.aliases.length > 0) {
        response += ` *(also: ${cmd.aliases.join(", ")})*`;
      }
      response += `\n`;
    });
    response += `\n`;
  }

  response += `### 💡 Tips\n`;
  response += `- Press \`Ctrl+K\` (or \`⌘K\` on Mac) to open the command menu anytime\n`;
  response += `- Type \`/\` in the chat to see auto-complete suggestions\n`;
  response += `- You can add text after a command — e.g. \`/skills [name]\` asks about one listed skill\n`;

  return response;
}

/**
 * Get follow-up suggestions based on the command that was just executed
 */
const COMMAND_FOLLOW_UPS: Record<string, string[]> = {
  "/skills": ["/experiences", "/projects"],
  "/experiences": ["/skills", "/projects"],
  "/projects": ["/experiences", "/about"],
  "/about": ["/experiences", "/contact"],
  "/contact": [],
  "/hire": ["/contact", "/projects"],
  "/help": ["/skills", "/experiences", "/projects"],
};

export function getCommandFollowUps(command: string): string[] {
  return COMMAND_FOLLOW_UPS[command] || [];
}
