import { companyName, type PublicRole, type ScopedChatFact } from "@/lib/chat-followups";
import { PERSONAL_INFO } from "@/lib/constants";
import type { ProfileFacts } from "@/lib/profile";

function label(text?: string | null) {
  const value = text?.trim();
  if (value && /^[\p{L}\p{N} .,&()'’+#/-]{1,160}$/u.test(value) && !/www\./i.test(value)) return value;
}

function date(value?: string | null) {
  if (!value || !Number.isFinite(Date.parse(value))) return;
  return new Date(value).toLocaleDateString("en-GB", { dateStyle: "long", timeZone: "UTC" });
}

function roleFact(question: string, role: PublicRole, scoped: boolean) {
  const company = label(role.company);
  const title = label(role.role);
  if (!company || !title) return;
  const short = companyName(company);
  if (!short) return;
  const names = [short, company].map((name) => name.toLowerCase());
  const asks = (prefix: string) => names.some((name) => question === prefix + name);
  const start = date(role.startDate);
  const end = date(role.endDate);
  const location = label(role.location);
  if ((role.endDate && !end) || (role.startDate && (!start || Date.parse(role.startDate) > Date.now()))) return;
  if (scoped && start && asks("when did you start at ")) {
    return `I joined **${short}** on ${start}.`;
  }
  if (scoped && location && asks(`where ${end ? "were" : "are"} you based at `)) {
    return `I ${end ? "was" : "am"} based in **${location}** for my role at ${short}.`;
  }
  if (end) {
    if (!asks("what was your role at ")) return;
    return `My role at **${short}** was **${title}**.${start ? ` I worked there from ${start} to ${end}.` : ""}`;
  }
  if (asks("what is your role at ") || asks("what is your current role at ") || (!scoped && question === "what is your current role")) {
    return `I’m **${title}** at **${short}**.${start ? ` I joined on ${start}.` : ""}`;
  }
}

function normalizeQuestion(question: string) {
  return question.toLowerCase().replace(/\s+/g, " ").trim().replace(/\?$/, "");
}

// Match the entire question. Extra instructions, comparisons and missing facts need Luna.
export function publicFact(question: string, scope: string | null, facts: ProfileFacts, role?: PublicRole) {
  const asked = normalizeQuestion(question);
  if (scope === "experience") return role && roleFact(asked, role, true);
  if (scope && scope !== "resume") return;

  if (asked === "how many years of experience do you have" && facts.yearsExperience > 0) {
    return `I have **${facts.yearsExperience} years** of experience building for the web.`;
  }
  if (!scope) {
    if (asked === "where can i find your projects") return "You can browse my work on the [Projects page](/projects).";
    if (asked === "how can i contact you") {
      return `You can email me at [${PERSONAL_INFO.email}](mailto:${PERSONAL_INFO.email}) or type **/contact** here to open the contact form.`;
    }
    if (["which skills do you use", "what technologies do you use", "what skills are on your portfolio", "what skills are listed on this site"].includes(asked)) {
      const skills = facts.skillRows;
      if (!skills?.length || skills.some(({ name, category }) => !label(name) || !label(category))) return;
      const groups = Map.groupBy(skills, (skill) => skill.category);
      return "Here’s what I work with.\n\n" + Array.from(groups, ([group, rows]) =>
        `- **${group}** — ${rows.map((skill) => skill.name).join(", ")}`
      ).join("\n");
    }
  }
  return roleFact(asked, {
    company: facts.currentCompany ?? undefined, role: facts.currentRole ?? undefined, startDate: facts.currentStartDate,
  }, false);
}

export function publicScopedFact(question: string, facts?: ScopedChatFact[]) {
  if (!facts?.length) return;
  const asked = normalizeQuestion(question);
  return facts.find((item) => normalizeQuestion(item.question) === asked)?.answer;
}
