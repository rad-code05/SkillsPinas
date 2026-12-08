// Runs Vitest with a normalised working directory.
// Why: on Windows, a lowercase drive letter (c:\ instead of C:\, which some editors
// and Git Bash use) makes Vitest load its runner twice and every test fails with
// "Vitest failed to find the current suite". Linux/macOS are unaffected.
import { spawnSync } from "node:child_process";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const cwd = process.cwd().replace(/^[a-z]:/, (drive) => drive.toUpperCase());
const bin = require.resolve("vitest/package.json", { paths: [cwd] }).replace(
  /package.json$/,
  "vitest.mjs",
);

const { status } = spawnSync(process.execPath, [bin, ...process.argv.slice(2)], {
  cwd,
  stdio: "inherit",
});
process.exit(status ?? 1);
