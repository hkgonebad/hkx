/**
 * Dynamic Welcome Messages for Chat Interface
 * Inspired by Claude's engaging and contextual greetings
 */

export interface WelcomeMessage {
  greeting: string;
  description: string;
}

const welcomeMessage: WelcomeMessage = {
  greeting: "Hi there! I'm here to help",
  description: "Ask me about my experience, skills, or projects.",
};

const experienceWelcomeMessage = (company: string, role: string): WelcomeMessage => ({
  greeting: `Let's talk about ${company}`,
  description: `I can share details about my role as ${role}.`,
});

/**
 * Get a stable welcome message for matching server and client renders.
 */
export const getWelcomeMessage = (): WelcomeMessage => {
  return welcomeMessage;
};

/**
 * Get a welcome message based on referrer page
 */
export const getReferrerWelcomeMessage = (
  referrer: string
): WelcomeMessage | null => {
  const referrerMessages: Record<string, WelcomeMessage> = {
    projects: {
      greeting: "Glad you made it here!",
      description: "Ask me about the projects on my portfolio.",
    },
    about: {
      greeting: "Want to know more?",
      description: "Ask me anything about my background, skills, or experience",
    },
    blogs: {
      greeting: "Hey, thanks for reading!",
      description: "Got questions about something I wrote, or want to chat about tech?",
    },
    "404": {
      greeting: "Oops, that page doesn't exist!",
      description: "But I'm here to help — ask me anything about my work, skills, or projects.",
    },
    resume: {
      greeting: "Interested in my resume?",
      description: "I can share my resume here if it’s available.",
    },
  };

  const messages = referrerMessages[referrer];
  if (!messages) return null;

  return messages;
};

/**
 * Get a welcome message for experience context
 */
export const getExperienceWelcomeMessage = (
  company: string,
  role: string
): WelcomeMessage => {
  return experienceWelcomeMessage(company, role);
};

/**
 * Get stable suggested questions for matching server and client renders.
 */
export const getSuggestions = (
  suggestions: string[],
  count: number = 4
): string[] => {
  return suggestions.slice(0, count);
};
