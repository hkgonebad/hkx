const assert = require("node:assert/strict");
const { spawnSync } = require("node:child_process");
const path = require("node:path");

const root = path.resolve(__dirname, "..");
const env = { PATH: process.env.PATH };
if (process.env.SystemRoot) env.SystemRoot = process.env.SystemRoot;

const probe = String.raw`
const assert = require("node:assert/strict");
const { createRequire } = require("node:module");
const requireFromRepo = createRequire(process.cwd() + "/package.json");
const DOMPurify = requireFromRepo("isomorphic-dompurify");
const clean = DOMPurify.sanitize(
  '<script>alert(1)</script><p onclick="alert(2)">Text</p>' +
  '<h2>Title</h2><ul><li>One</li></ul>' +
  '<table><tbody><tr><td>Cell</td></tr></tbody></table>' +
  '<a href="javascript:alert(3)">Bad</a><a href="https://example.com">Good</a>'
);
assert.doesNotMatch(clean, /<script|onclick|javascript:/i);
for (const tag of ["p", "h2", "ul", "li", "table", "tbody", "tr", "td", "a"])
  assert.match(clean, new RegExp("<" + tag + "(?:\\s|>)", "i"));
assert.match(clean, /href="https:\/\/example\.com"/i);
`;

function run(args, input) {
  const result = spawnSync(process.execPath, [...args, "-e", input], {
    cwd: root,
    env,
    encoding: "utf8",
  });
  if (result.error) throw result.error;
  return result;
}

const supported = run(["--experimental-require-module"], probe);
assert.equal(supported.status, 0, supported.stderr || supported.stdout);

const defaultMode = run(["--no-experimental-require-module"], 'require("isomorphic-dompurify");');
assert.notEqual(defaultMode.status, 0, "Vercel module mode unexpectedly loaded the package");
assert.match(defaultMode.stderr, /ERR_REQUIRE_ESM/);
assert.match(defaultMode.stderr, /html-encoding-sniffer|jsdom/i);

console.log("HTML sanitizer runtime checks passed.");
