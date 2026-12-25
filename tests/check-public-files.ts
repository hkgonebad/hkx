// Prevent known private files from entering the open-source tree.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";

const privatePath = /(?:^|\/)(?:\.env(?:\..*)?|\.mcp\.json|\.claude[^/]*|\.local-notes|backups)(?:\/|$)|\.(?:dpapi|dump|p12|key|tar|pem)$|(?:^|\/)[^/]*(?:audit|report)[^/]*\.md$/i;
const isPrivate = (path: string) => path !== ".env.example" && privatePath.test(path);
for (const path of [".env", ".env.production", "nested/.env.local", ".mcp.json", "nested/.mcp.json", ".claude/settings.json", ".claude-workspace/config.json", "keys/service.pem", "keys/CA.PEM", "keys/token.key", "backup.dpapi", "backup.dump", "backup.p12", "backup.tar", ".local-notes/log.jpg", "docs/private-audit.md", "private-report.md", "backups/data.dump"]) assert.ok(isPrivate(path));
for (const path of [".env.example", "README.md", "docs/setup.md", "migrations/001_initial.sql"]) assert.equal(isPrivate(path), false);
const files = execFileSync("git", ["ls-files", "-z"], { encoding: "utf8" }).split("\0").filter(Boolean);
assert.deepEqual(files.filter(isPrivate), [], "Remove private files from Git before publishing.");
assert.ok(files.includes("AGENTS.md") && files.includes("SECURITY.md"));
for (const path of files.filter((file) => /^posts\/.*\.md$/i.test(file))) {
  const header = /^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/.exec(readFileSync(path, "utf8"))?.[1];
  assert.ok(header && require("js-yaml").load(header)?.published === true, `Keep unpublished posts local: ${path}`);
}
assert.deepEqual(files.filter((path) => path.startsWith("docs/") && !/^docs\/(?:README|[a-z][a-z0-9]*(?:-[a-z0-9]+)*)\.md$/.test(path)), [], "Docs must be Markdown guides with simple names.");
assert.deepEqual(files.filter((path) => !path.includes("/") && path.endsWith(".md") && !["AGENTS.md", "README.md", "CONTRIBUTING.md", "SECURITY.md", "CHANGELOG.md"].includes(path)), [], "Topic guides belong in docs, not the root.");
for (const path of files.filter((file) => file.endsWith(".md") && (file.startsWith("docs/") || !file.includes("/")))) {
  for (const [, target] of readFileSync(path, "utf8").matchAll(/\[[^\]]*\]\(([^)]+)\)/g)) {
    if (/^(?:https?:|mailto:|#)/.test(target)) continue;
    assert.ok(existsSync(resolve(dirname(path), decodeURIComponent(target.split("#")[0]))), `Broken link in ${path}: ${target}`);
  }
}
console.log("Public file check passed. This checks paths, not all possible secret contents or Git history.");
