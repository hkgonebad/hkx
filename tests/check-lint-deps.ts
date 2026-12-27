// Actual Next directory matching and lint rules; no app or external services.
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { basename, dirname, isAbsolute, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { ESLint } from "eslint";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const require = createRequire(join(root, "package.json"));
const { getRootDirs }: {
  getRootDirs: (context: { cwd: string; settings: { next: { rootDir?: string | string[] } } }) => string[];
} = require("@next/eslint-plugin-next/dist/utils/get-root-dirs.js");
const folder = mkdtempSync(join(tmpdir(), "portfolio-lint-roots-"));
const normalize = (paths: string[]) => paths.map((path) => resolve(path)).sort();

try {
  const one = join(folder, "one");
  const two = join(folder, "two");
  mkdirSync(one);
  mkdirSync(two);
  writeFileSync(join(folder, "file.txt"), "fixture");
  const context = (rootDir?: string | string[]) => ({ cwd: root, settings: { next: { rootDir } } });
  const pattern = folder.replaceAll("\\", "/");
  assert.deepEqual(normalize(getRootDirs(context())), [root]);
  assert.ok(getRootDirs(context(one)).every((path) => isAbsolute(path)), "Absolute root patterns must return absolute paths.");
  assert.deepEqual(normalize(getRootDirs(context(one))), [one]);
  assert.deepEqual(normalize(getRootDirs(context(`${pattern}/*`))), normalize([one, two]));
  assert.deepEqual(normalize(getRootDirs(context(`${pattern}/{one,two}`))), normalize([one, two]));
  assert.deepEqual(normalize(getRootDirs(context([one, two]))), normalize([one, two]));
  assert.deepEqual(getRootDirs(context(join(folder, "missing"))), []);

  const eslint = new ESLint({ cwd: root });
  const results = await eslint.lintText(
    'import { useState } from "react"; export default function Test({ ready }) { if (ready) { useState(0); } return <img src="/fixture.png" alt="fixture" />; }',
    { filePath: "components/LintFixture.tsx" },
  );
  const rules = new Set(results.flatMap((result) => result.messages.map((message) => message.ruleId)));
  assert.ok(rules.has("react-hooks/rules-of-hooks"));
  assert.ok(rules.has("@next/next/no-img-element"));
  const commonJsPath = "tests/check-html-runtime.cjs";
  assert.equal(await eslint.isPathIgnored(commonJsPath), false, "CommonJS scripts must stay in lint coverage.");
  const commonJsResults = await eslint.lintText('const assert = require("node:assert/strict"); assert.ok(true);', {
    filePath: commonJsPath,
  });
  assert.equal(commonJsResults[0].errorCount, 0, "CommonJS scripts must lint without a missing React plugin.");
  const moduleConfig = await eslint.calculateConfigForFile("eslint.config.mjs");
  assert.ok(moduleConfig?.rules?.["react-hooks/set-state-in-effect"], "React overrides must still apply to supported modules.");
  console.log("Lint compatibility passed: six Next root cases, React/Next diagnostics and CommonJS coverage.");
} finally {
  assert.equal(dirname(resolve(folder)), resolve(tmpdir()));
  assert.ok(basename(folder).startsWith("portfolio-lint-roots-"));
  rmSync(folder, { recursive: true, force: true });
}
