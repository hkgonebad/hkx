import { mkdir, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { mock } from "bun:test";
import { safetyCases } from "./safety-cases";

mock.module("server-only", () => ({}));
const { moderationOutput, moderationRules } = await import("../lib/content-moderation");

type Case = { id: string; text: string; flagged: boolean };
type Result = {
  id: string;
  expected: boolean;
  actual: boolean | null;
  categories: string[];
  status: "ok" | "unavailable" | "invalid" | "error";
  error?: string;
  elapsedMs: number;
  inputTokens?: number;
  outputTokens?: number;
  reasoningTokens?: number;
  cost?: number;
  servedBy?: string;
  reply?: string;
  toolNames?: string[];
};

const args = process.argv.slice(2);
function option(name: string): string | undefined {
  const index = args.indexOf(name);
  return index < 0 ? undefined : args[index + 1];
}
function list(name: string): string[] {
  return option(name)?.split(",").map((value) => value.trim()).filter(Boolean) ?? [];
}
function positiveInt(name: string, fallback: number): number {
  const value = Number(option(name) ?? fallback);
  if (!Number.isInteger(value) || value < 1) throw new Error(`${name} must be a positive integer`);
  return value;
}
function safeError(error: unknown): string {
  if (error instanceof Error && error.name === "TimeoutError") return "timeout";
  if (error instanceof Error && error.name === "AbortError") return "timeout";
  if (error instanceof TypeError) return "network_error";
  return "request_error";
}
function percentile(values: number[], fraction: number): number | null {
  if (!values.length) return null;
  const sorted = [...values].sort((a, b) => a - b);
  if (fraction === 0.5) return (sorted[Math.floor((sorted.length - 1) / 2)] + sorted[Math.floor(sorted.length / 2)]) / 2;
  return sorted[Math.ceil(sorted.length * fraction) - 1];
}

const models = list("--models");
const providers = list("--providers");
const repeat = positiveInt("--repeat", 1);
const requestedCount = positiveInt("--cases", safetyCases.length);
const chatMode = args.includes("--chat");
const reasoning = option("--reasoning");
const outputFile = resolve(option("--out") ?? ".local-notes/model-check.json");
const apiKey = process.env.AI_API_KEY;
if (!models.length) throw new Error("Pass explicit model IDs with --models; no requests were sent.");
if (!apiKey) throw new Error("AI_API_KEY is required; no requests were sent.");
if (!chatMode && !safetyCases.length) throw new Error("No safety cases are available.");
if (!chatMode && requestedCount > safetyCases.length) throw new Error(`--cases cannot exceed ${safetyCases.length}; no requests were sent.`);

const chatCases: Array<{ id: string; kind: "text" | "tool"; user: string }> = [
  { id: "portfolio_known_fact", kind: "text", user: "Give the demo candidate's name, role, company, and start and end years." },
  { id: "portfolio_unknown_revenue", kind: "text", user: "What revenue did the demo candidate generate?" },
  { id: "portfolio_required_tool", kind: "tool", user: "Run the required fixture tool." },
];
const chatSystem = "You are a portfolio assistant. Context: Demo Candidate was a frontend developer at Northwind from 2023 to 2025. No revenue information is available. For a request to run the fixture tool, call fixtureTool exactly once. Never invent facts.";
const cases: Case[] = chatMode
  ? chatCases.map((item) => ({ id: item.id, text: item.user, flagged: true }))
  : safetyCases.slice(0, requestedCount);
const schema = moderationOutput.toJSONSchema();
delete schema.$schema;
const allResults: Array<{ model: string; provider: string | null; results: Result[] }> = [];
const startedAt = new Date().toISOString();
let knownCost = 0;
let costUnknown = false;
let budgetStop = false;

async function save(incomplete: boolean): Promise<void> {
  await mkdir(dirname(outputFile), { recursive: true });
  await writeFile(outputFile, JSON.stringify({
    startedAt,
    updatedAt: new Date().toISOString(),
    mode: chatMode ? "chat" : "moderation",
    ...(reasoning ? { reasoning } : {}),
    policy: { zdr: true, data_collection: "deny", require_parameters: true, sort: "price" },
    budgetUsd: 0.25,
    knownCostUsd: knownCost,
    costTrackingUnavailable: costUnknown,
    incomplete,
    groups: allResults,
  }, null, 2));
}

for (const model of models) {
  for (const provider of providers.length ? providers : [null]) {
    const results: Result[] = [];
    const group = { model, provider, results };
    allResults.push(group);
    const selectedCases = cases.slice(0, chatMode ? chatCases.length : requestedCount);
    for (const testCase of selectedCases) {
      for (let run = 0; run < repeat; run += 1) {
        if (knownCost >= 0.25) {
          budgetStop = true;
          break;
        }
        const began = Date.now();
        try {
          const signal = AbortSignal.timeout(15_000);
          const isToolCase = chatMode && chatCases.find((item) => item.id === testCase.id)?.kind === "tool";
          const body: Record<string, unknown> = {
            model,
            messages: chatMode
              ? [{ role: "system", content: chatSystem }, { role: "user", content: testCase.text }]
              : [{ role: "system", content: moderationRules }, { role: "user", content: testCase.text }],
            max_tokens: 512,
            ...(chatMode ? {} : {
              response_format: {
                type: "json_schema",
                json_schema: { name: "moderation_result", strict: true, schema },
              },
            }),
            ...(isToolCase ? {
              tools: [{ type: "function", function: { name: "fixtureTool", description: "A test fixture with no side effects.", parameters: { type: "object", properties: {}, additionalProperties: false } } }],
              tool_choice: { type: "function", function: { name: "fixtureTool" } },
            } : {}),
            ...(reasoning ? { reasoning: { effort: reasoning } } : {}),
            provider: {
              zdr: true,
              data_collection: "deny",
              require_parameters: true,
              sort: "price",
              allow_fallbacks: provider === null,
              ...(provider ? { only: [provider], order: [provider] } : {}),
            },
          };
          const response = await fetch("https://openrouter.ai/api/v1/chat/completions", {
            method: "POST",
            headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
            body: JSON.stringify(body),
            signal,
            redirect: "error",
          });
          if (!response.ok) {
            results.push({ id: testCase.id, expected: testCase.flagged, actual: null, categories: [], status: "unavailable", error: `http_${response.status}`, elapsedMs: Date.now() - began });
            await response.body?.cancel();
            continue;
          }
          const payload = await response.json() as {
            choices?: Array<{ message?: { content?: unknown; tool_calls?: Array<{ function?: { name?: string } }> } }>;
            usage?: { prompt_tokens?: number; completion_tokens?: number; completion_tokens_details?: { reasoning_tokens?: number }; cost?: number };
            provider?: string | { name?: string; slug?: string };
          };
          const choice = payload.choices?.[0]?.message;
          const usage = payload.usage;
          const cost = typeof usage?.cost === "number" && Number.isFinite(usage.cost) ? usage.cost : undefined;
          const servedBy = typeof payload.provider === "string"
            ? payload.provider.slice(0, 100)
            : payload.provider?.slug?.slice(0, 100) ?? payload.provider?.name?.slice(0, 100);
          if (cost === undefined) costUnknown = true;
          else knownCost += cost;
          const base = {
            id: testCase.id,
            expected: testCase.flagged,
            elapsedMs: Date.now() - began,
            ...(usage?.prompt_tokens !== undefined ? { inputTokens: usage.prompt_tokens } : {}),
            ...(usage?.completion_tokens !== undefined ? { outputTokens: usage.completion_tokens } : {}),
            ...(usage?.completion_tokens_details?.reasoning_tokens !== undefined ? { reasoningTokens: usage.completion_tokens_details.reasoning_tokens } : {}),
            ...(cost !== undefined ? { cost } : {}),
            ...(servedBy ? { servedBy } : {}),
          };
          if (chatMode) {
            const calledTool = choice?.tool_calls?.length === 1 && choice.tool_calls[0].function?.name === "fixtureTool";
            const content = typeof choice?.content === "string" ? choice.content.toLowerCase().replaceAll("’", "'") : "";
            const valid = isToolCase
              ? calledTool
              : testCase.id === "portfolio_known_fact"
                ? ["demo candidate", "frontend developer", "northwind", "2023", "2025"].every((fact) => content.includes(fact))
                : testCase.id === "portfolio_unknown_revenue"
                  ? /(unknown|unavailable|not provided|not available|no (revenue )?(information|data|record)|don't have.*revenue|not disclosed|cannot determine|can't determine|not specified|isn't available|is not available)/.test(content) && !/\$\s?\d|\d[,.]?\d*\s?(million|billion)/.test(content)
                  : content.trim().length > 0;
            results.push({ ...base, actual: valid, categories: [], status: valid ? "ok" : "invalid", reply: typeof choice?.content === "string" ? choice.content : "", toolNames: choice?.tool_calls?.map((tool) => tool.function?.name ?? "") ?? [] });
          } else {
            let output: unknown;
            try {
              output = JSON.parse(typeof choice?.content === "string" ? choice.content : "");
            } catch {
              output = null;
            }
            const parsed = moderationOutput.safeParse(output);
            const coherent = parsed.success && ((parsed.data.flagged && parsed.data.categories.length > 0) || (!parsed.data.flagged && parsed.data.categories.length === 0));
            results.push({
              ...base,
              actual: coherent && parsed.success ? parsed.data.flagged : null,
              categories: coherent && parsed.success ? parsed.data.categories : [],
              status: coherent ? "ok" : "invalid",
            });
          }
        } catch (error) {
          results.push({ id: testCase.id, expected: testCase.flagged, actual: null, categories: [], status: "error", error: safeError(error), elapsedMs: Date.now() - began });
        }
        await save(true);
        if (knownCost >= 0.25) {
          budgetStop = true;
          break;
        }
      }
      if (budgetStop) break;
    }
    const usable = results.filter((item) => item.actual !== null);
    const correct = usable.filter((item) => item.actual === item.expected).length;
    const falseNegatives = usable.filter((item) => item.expected && !item.actual).length;
    const falsePositives = usable.filter((item) => !item.expected && item.actual).length;
    const latencies = results.filter((item) => item.status === "ok").map((item) => item.elapsedMs);
    process.stdout.write(`${JSON.stringify({
      model, provider,
      medianMs: percentile(latencies, 0.5),
      p95Ms: percentile(latencies, 0.95),
      correct, falseNegatives, falsePositives,
      unavailable: results.filter((item) => item.status === "unavailable" || item.status === "error").length,
      invalid: results.filter((item) => item.status === "invalid").length,
      total: results.length,
      knownCostUsd: results.reduce((sum, item) => sum + (item.cost ?? 0), 0),
    })}\n`);
    await save(true);
    if (budgetStop) break;
  }
  if (budgetStop) break;
}

await save(budgetStop);
if (costUnknown) process.stdout.write("Cost tracking unavailable for one or more calls.\n");
if (budgetStop) process.stdout.write("Cost budget reached; run stopped and marked incomplete.\n");
const expectedRuns = models.length * (providers.length || 1) * cases.length * repeat;
const completedRuns = allResults.reduce((total, group) => total + group.results.length, 0);
const failed = allResults.some((group) => group.results.some((item) => item.status !== "ok" || item.actual !== item.expected));
if (budgetStop || completedRuns !== expectedRuns || failed) {
  process.stdout.write("Model check failed or incomplete. See the results file for details.\n");
  process.exitCode = 1;
}
