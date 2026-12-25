import { spawn } from "node:child_process";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const nextCli = require.resolve("next/dist/bin/next");
const child = spawn("node", [nextCli, "experimental-analyze", "--output"], {
  stdio: "inherit",
  windowsHide: true,
});

child.on("error", () => {
  console.error("Could not start the Next.js bundle analyzer.");
  process.exitCode = 1;
});
child.on("exit", (code) => {
  process.exitCode = code ?? 1;
});
