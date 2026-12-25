import type { ProfileFacts } from "@/lib/profile";

export type PublicRole = {
  company?: string;
  role?: string;
  startDate?: string;
  skills?: string[] | null;
  location?: string;
  content?: string;
  endDate?: string | null;
};

export type ScopedChatFact = { question: string; answer: string };

export function blogAboutQuestion(title: string) {
  return `What is ${title} about?`;
}

export function projectLinkAnswers(title: string, links: { github?: string; live?: string }): ScopedChatFact[] {
  return [
    links.github && { question: `Where can I find ${title} on GitHub?`, answer: `Here’s my [GitHub repo](${links.github}).` },
    links.live && { question: `Where can I find the live link for ${title}?`, answer: `You can try it at ${links.live}` },
  ].filter((item): item is ScopedChatFact => !!item);
}

export function companyName(company: string) {
  return company.replace(/\s+(?:private limited|pvt\.? ltd\.?|ltd\.?)$/i, "").trim();
}

export function experienceQuestions(row: PublicRole): string[] {
  const company = companyName(row.company ?? "");
  if (!company || /[<>\r\n]/.test(company)) return [];
  const past = !!row.endDate;
  const work = row.content?.replace(/<[^>]*>/g, " ").trim() ?? "";
  return [
    row.role?.trim() && `What ${past ? "was" : "is"} your role at ${company}?`,
    work.length >= 40 && `What ${past ? "did" : "do"} you work on at ${company}?`,
    row.skills?.some((skill) => skill.trim()) && `Which skills ${past ? "did" : "do"} you use at ${company}?`,
    row.startDate && `When did you start at ${company}?`,
    row.location?.trim() && `Where ${past ? "were" : "are"} you based at ${company}?`,
  ].filter((question): question is string => !!question && question.length <= 96);
}

export function profileQuestions(facts?: ProfileFacts | null): string[] {
  if (!facts) return [];
  return [
    facts.currentCompany && facts.currentRole ? "What is your current role?" : "",
    facts.yearsExperience ? "How many years of experience do you have?" : "",
    facts.skills.length ? "Which skills do you use?" : "",
  ].filter(Boolean);
}

const roleTopic = /\b(role|position|title|job|what (?:do|did) you do)\b/i;
const topics = [
  roleTopic,
  /\b(work on|responsibilities|what (?:do|did) you (?:do|build)|about your work)\b/i,
  /\b(skills?|tech(?:nologies)?|tools?|stack)\b/i,
  /\b(when|dates?|start(?:ed)?|how long|years)\b/i,
  /\b(location|based|where did you work)\b/i,
  /\b(github|repo|repository|source code)\b/i,
  /\b(live link|demo|try it)\b/i,
  /\b(about|summary|summarize)\b/i,
];

export function filterChatFollowups(
  candidates: string[], questions: string[], reply: string,
  scope?: string | null, previous: string[] = [], location?: string
): string[] {
  if (!reply.trim() || /contact me directly|just an LLM|I (?:can’t|can't|cannot|don't|don’t|do not) (?:help|know|have|find|confirm)|I['’]m here to discuss/i.test(reply)) return [];
  const answered = [...previous, reply].join("\n").toLowerCase();
  const city = location?.split(",")[0].trim().toLowerCase();
  const asked = questions.join("\n").toLowerCase();
  return [...new Set(candidates)].filter((question) => {
    if (!question || question.length > 96 || /[<>\r\n]/.test(question)) return false;
    if (asked.includes(question.toLowerCase().replace(/\?$/, ""))) return false;
    // Different employers can have the same question in a résumé chat.
    if (scope === "resume") {
      const company = question.split(" role at ")[1]?.split(" ")[0]?.replace(/\?$/, "").toLowerCase();
      if (!company) return false;
      return !questions.some((text) => text.toLowerCase().includes(company) && roleTopic.test(text));
    }
    if (question.startsWith("When did you start") && /\b(?:19|20)\d\d\b/.test(answered)) return false;
    if (question.includes(" based at ") && city && answered.includes(city)) return false;
    return !topics.find((topic) => topic.test(question))?.test(asked);
  }).slice(0, 3);
}
