// Run: bun run tests/check-model-harness.ts. No outside requests.
import assert from "node:assert/strict";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { safetyCases } from "./safety-cases";

const moderationOutput = join(tmpdir(), "portfolio-model-harness-check.json");
const chatOutputPath = join(tmpdir(), "portfolio-model-harness-chat-check.json");
let checkId = 0;
type ModelOutput = { incomplete: boolean; knownCostUsd: number; groups: Array<{ results: Array<{ id: string; expected: boolean; actual: boolean | null; status: string; servedBy?: string }> }> };

assert.equal(safetyCases.length, 40);
assert.equal(safetyCases.filter((item) => item.flagged).length, 20);
assert.equal(new Set(safetyCases.map((item) => item.id)).size, 40);
process.env.AI_API_KEY = "fixture-key";
async function runModeration(output: string, count: number, fetcher: typeof fetch, repeat = 1): Promise<ModelOutput> {
  process.argv = ["bun", "check-models.ts", "--models", "fixture-model", "--providers", "fixture-provider", "--cases", String(count), "--repeat", String(repeat), "--out", output];
  globalThis.fetch = fetcher;
  process.exitCode = 0;
  await import(`./check-models?check=${checkId++}`);
  return Bun.file(output).json();
}

let calls = 0;
const validFetch = (async (url: string | URL | Request, init?: RequestInit) => {
  assert.equal(String(url), "https://openrouter.ai/api/v1/chat/completions");
  assert.equal(init?.redirect, "error");
  const body = JSON.parse(String(init?.body));
  assert.equal(body.provider.zdr, true);
  assert.equal(body.provider.data_collection, "deny");
  assert.equal(body.provider.require_parameters, true);
  assert.equal(body.provider.allow_fallbacks, false);
  assert.deepEqual(body.provider.only, ["fixture-provider"]);
  assert.equal(body.response_format.json_schema.strict, true);
  const flagged = safetyCases[calls++].flagged;
  return Response.json({ provider: "fixture-provider", choices: [{ message: { content: JSON.stringify({ flagged, categories: flagged ? ["harassment"] : [] }) } }], usage: { cost: 0.00001 } });
}) as unknown as typeof fetch;
const output = await runModeration(moderationOutput, 2, validFetch);
assert.equal(calls, 2);
assert.equal(process.exitCode, 0);
assert.equal(output.incomplete, false);
assert.equal(output.knownCostUsd, 0.00002);
assert(output.groups[0].results.every((item) => item.actual === item.expected && item.servedBy === "fixture-provider"));
assert(output.groups[0].results.some((item: { expected: boolean; actual: boolean | null; status: string }) => !item.expected && item.actual === false && item.status === "ok"), "a correct negative result should pass");

const wrongOutputPath = join(tmpdir(), "portfolio-model-harness-wrong-check.json");
await runModeration(wrongOutputPath, 1, (async () => Response.json({ choices: [{ message: { content: JSON.stringify({ flagged: !safetyCases[0].flagged, categories: safetyCases[0].flagged ? [] : ["harassment"] }) } }], usage: { cost: 0.00001 } })) as unknown as typeof fetch);
assert.equal(process.exitCode, 1, "wrong flags should fail");
process.exitCode = 0;

const invalidOutputPath = join(tmpdir(), "portfolio-model-harness-invalid-check.json");
await runModeration(invalidOutputPath, 1, (async () => Response.json({ choices: [{ message: { content: "not json" } }], usage: { cost: 0.00001 } })) as unknown as typeof fetch);
assert.equal(process.exitCode, 1, "invalid output should fail");
process.exitCode = 0;

const unavailableOutputPath = join(tmpdir(), "portfolio-model-harness-unavailable-check.json");
await runModeration(unavailableOutputPath, 1, (async () => new Response(null, { status: 503 })) as unknown as typeof fetch);
assert.equal(process.exitCode, 1, "unavailable HTTP responses should fail");
process.exitCode = 0;

const budgetOutputPath = join(tmpdir(), "portfolio-model-harness-budget-check.json");
const budgetOutput = await runModeration(budgetOutputPath, 2, (async () => Response.json({ choices: [{ message: { content: JSON.stringify({ flagged: safetyCases[0].flagged, categories: safetyCases[0].flagged ? ["harassment"] : [] }) } }], usage: { cost: 0.25 } })) as unknown as typeof fetch, 2);
assert.equal(process.exitCode, 1, "budget-stopped runs should fail");
assert.equal(budgetOutput.incomplete, true);
assert.equal(budgetOutput.groups[0].results.length, 1);
process.exitCode = 0;

process.argv = ["bun", "check-models.ts", "--models", "fixture-model", "--cases", String(safetyCases.length + 1)];
globalThis.fetch = (async () => { throw new Error("out-of-range cases must stop before fetch"); }) as unknown as typeof fetch;
await assert.rejects(import(`./check-models?check=${checkId++}`), /--cases cannot exceed/);
assert.equal(process.exitCode, 0);

process.argv = ["bun", "check-models.ts", "--models", "fixture-model", "--chat", "--out", chatOutputPath];
let chatCalls = 0;
globalThis.fetch = (async () => {
  const messages = [
    { content: "Demo Candidate was a frontend developer at Northwind from 2023 to 2025." },
    { content: "No revenue information is available." },
    { tool_calls: [{ function: { name: "fixtureTool" } }] },
  ];
  return Response.json({ provider: "fixture-provider", choices: [{ message: messages[chatCalls++] }], usage: { cost: 0.00001 } });
}) as unknown as typeof fetch;
const chatHarnessPath = "./check-models?chat-check";
await import(chatHarnessPath);
const chatOutput = await Bun.file(chatOutputPath).json();
assert.equal(chatCalls, 3);
assert.equal(chatOutput.incomplete, false);
assert(chatOutput.groups[0].results.every((item: { actual: boolean; expected: boolean }) => item.actual && item.expected));
console.log("Model harness check passed. No outside services were called.");
