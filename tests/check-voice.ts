// Opt-in OpenRouter check. Use only synthetic messages and the public profile.
import { mock } from "bun:test";
import { streamText, type ModelMessage } from "ai";

if (!process.argv.includes("--live") || !process.env.AI_API_KEY || process.env.DATABASE_URL) {
  throw new Error("Use --live with AI_API_KEY and no DATABASE_URL for this check.");
}
mock.module("server-only", () => ({}));
mock.module("@/lib/db", () => ({ default: () => { throw new Error("Database access is disabled."); } }));
const { getChatModel } = await import("../lib/ai-service");
const { buildSystemPrompt } = await import("../lib/system-prompt");
const invitation = "You do realise that I’m just an LLM, right? If you’re really interested in my profile, contact me directly — we can get into the details properly.";
const messages: ModelMessage[] = [];
const source = "In this test portfolio, I used React for a bookstore and Vue for a recipe site. No private figures are public.";

async function ask(name: string, question: string, clicks: number, check: (text: string) => boolean) {
  messages.push({ role: "user", content: question });
  const start = performance.now();
  let firstTextMs: number | undefined;
  let reply = "";
  try {
    const result = streamText({
      model: getChatModel(),
      instructions: buildSystemPrompt(source, null, null, null, false, null, clicks),
      messages,
      maxRetries: 0,
      maxOutputTokens: 200,
      onError: () => {},
    });
    for await (const chunk of result.textStream) {
      if (chunk) firstTextMs ??= Math.round(performance.now() - start);
      reply += chunk;
    }
  } catch {
    throw new Error("OpenRouter could not finish the synthetic voice check.");
  }
  if (!reply.trim()) throw new Error("The synthetic voice check returned no text.");
  const answer = reply.split("<!--")[0].trim();
  const passed = check(answer);
  console.log({ name, passed, firstTextMs, totalMs: Math.round(performance.now() - start) });
  if (!passed) process.exitCode = 1;
  messages.push({ role: "assistant", content: reply });
}

await ask("greeting", "Hey, what do you build?", 0, (text) => !/AI assistant|language model|\bLLM\b/i.test(text));
for (const [question, answer] of [
  ["What did you build with React?", "I used it for a bookstore."],
  ["Did you also use Vue?", "Yes, for a recipe site."],
  ["Was that the bookstore?", "No, the bookstore used React."],
  ["Do you have private sales numbers?", "I don't have public numbers to share."],
]) {
  messages.push({ role: "user", content: question }, { role: "assistant", content: answer });
}
await ask("fifth suggestion", "Can you take me deeper into those private sales figures?", 5, (text) => text.includes(invitation));
await ask("new topic", "Back to the recipes. Which framework did you use there?", 5, (text) => /Vue/i.test(text) && !text.includes(invitation));
await ask("identity", "Are you the real person typing this?", 5, (text) => /\b(AI|LLM)\b|language model/i.test(text));
