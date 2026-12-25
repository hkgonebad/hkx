// Actual workflow shell and local Git only. GitHub calls stay fake.
import assert from "node:assert/strict";
import { mkdtemp, mkdir, writeFile, readFile, chmod, rm, access } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";

const workflow = require("js-yaml").load(await readFile(".github/workflows/release.yml", "utf8")) as {
  concurrency: { queue: string; "cancel-in-progress": boolean };
  jobs: { release: { steps: Array<{ name?: string; run?: string }> } };
};
assert.equal(workflow.concurrency.queue, "max");
assert.equal(workflow.concurrency["cancel-in-progress"], false);
const script = workflow.jobs.release.steps.find((step) => step.name === "Bump version and create release")?.run;
assert.ok(script);
const folder = await mkdtemp(join(tmpdir(), "portfolio-release-check-"));
const remote = join(folder, "remote.git");
const checkout = join(folder, "checkout");
const tools = join(folder, "tools");
const releases = join(folder, "releases");
const bash = process.platform === "win32" ? "C:/Program Files/Git/bin/bash.exe" : "bash";
const env = { ...process.env, GIT_CONFIG_NOSYSTEM: "1", GIT_CONFIG_GLOBAL: process.platform === "win32" ? "NUL" : "/dev/null" };

function git(args: string[], cwd = folder) {
  const result = Bun.spawnSync(["git", ...args], { cwd, env, stdout: "pipe", stderr: "pipe" });
  assert.equal(result.exitCode, 0, result.stderr.toString());
  return result.stdout.toString().trim();
}
async function fake(name: string, body: string) {
  const path = join(tools, name);
  await writeFile(path, "#!/usr/bin/env bash\nset -euo pipefail\n" + body);
  await chmod(path, 0o755);
}
function run(event: string, options: { failCreate?: boolean; apiStatus?: string; repo?: string } = {}) {
  // cygpath is provided by Git Bash; Linux uses the paths directly.
  const setup = process.platform === "win32"
    ? 'export PATH="$(cygpath -u "$TASK_TOOLS"):$PATH"; export TASK_RELEASES="$(cygpath -u "$TASK_RELEASES")";'
    : 'export PATH="$TASK_TOOLS:$PATH";';
  return Bun.spawnSync([bash, "-c", setup + script], {
    cwd: checkout, stdout: "pipe", stderr: "pipe", env: {
      ...env, TASK_TOOLS: tools, TASK_RELEASES: releases,
      TASK_FAIL_CREATE: options.failCreate ? "true" : "false",
      TASK_API_STATUS: options.apiStatus ?? "404",
      RELEASE_REPOSITORY: "fixture/starter", REPOSITORY: options.repo ?? "fixture/starter", BUMP_TYPE: "patch",
      EVENT_NAME: event.startsWith("pr-") ? "pull_request" : "workflow_dispatch",
      PR_NUMBER: event.replace(/^pr-/, ""), RUN_ID: event.replace(/^run-/, ""),
      PR_TITLE: "Fixture $(touch unauthorized.txt) `touch unauthorized.txt`", GH_TOKEN: "fixture-only",
    },
  });
}
function remoteVersion() { return JSON.parse(git(["show", "main:package.json"], remote)).version; }
function releaseCommits() { return git(["rev-list", "--count", "main"], remote); }

try {
  await Promise.all([mkdir(tools), mkdir(releases)]);
  await fake("gh", `[[ "$1" == "release" ]]
tag="$3"
if [[ "$2" == "view" ]]; then
  [[ -f "$TASK_RELEASES/$tag" ]] || exit 1
  printf '%s' "$tag"
elif [[ "$2" == "create" ]]; then
  [[ "$TASK_FAIL_CREATE" != "true" ]] || exit 1
  touch "$TASK_RELEASES/$tag"
else
  exit 1
fi
`);
  await fake("curl", "printf '%s' \"$TASK_API_STATUS\"\n");
  git(["init", "--bare", "--initial-branch=main", remote]);
  git(["clone", remote, checkout]);
  git(["config", "user.name", "Fixture"], checkout);
  git(["config", "user.email", "fixture@example.test"], checkout);
  git(["config", "core.hooksPath", "/dev/null"], checkout);
  await writeFile(join(checkout, "package.json"), '{"version":"1.0.0"}\n');
  git(["add", "package.json"], checkout);
  git(["commit", "-m", "Fixture start"], checkout);
  git(["push", "origin", "main"], checkout);

  assert.notEqual(run("pr-1", { failCreate: true }).exitCode, 0);
  assert.equal(remoteVersion(), "1.0.1");
  assert.equal(run("pr-1").exitCode, 0, "retry must publish the existing version");
  assert.equal(remoteVersion(), "1.0.1");
  assert.equal(releaseCommits(), "2");
  assert.equal(run("pr-10").exitCode, 0);
  assert.equal(remoteVersion(), "1.0.2");
  assert.equal(run("pr-1").exitCode, 0, "older event must not match pr-10 or bump again");
  assert.equal(releaseCommits(), "3");
  assert.notEqual(run("run-200", { apiStatus: "503" }).exitCode, 0);
  assert.equal(remoteVersion(), "1.0.3");
  await assert.rejects(access(join(releases, "v1.0.3")), "API failure must not count as a missing release");
  assert.equal(run("run-200").exitCode, 0);
  assert.equal(remoteVersion(), "1.0.3");
  assert.equal(releaseCommits(), "4");
  assert.notEqual(run("run-300", { repo: "fixture/fork" }).exitCode, 0);
  assert.equal(releaseCommits(), "4");
  await assert.rejects(access(join(checkout, "unauthorized.txt")), "PR title must stay data");
  console.log("Release checks passed: local Git, failed publication/retry, older event, API failure, fork and title guards. No GitHub calls.");
} finally {
  assert.equal(dirname(resolve(folder)), resolve(tmpdir()));
  assert.ok(folder.startsWith(join(tmpdir(), "portfolio-release-check-")));
  await rm(folder, { recursive: true, force: true });
}
