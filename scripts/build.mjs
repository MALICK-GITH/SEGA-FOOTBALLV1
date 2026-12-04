// Cross-platform build launcher: npm's script shell (cmd.exe on Windows) does not
// understand `ENV=value command`, so the build:* scripts delegate here to set
// DEPLOY_TARGET before running vite build (vite.config.ts reads it).
import { spawnSync } from "node:child_process";

const target = process.argv[2];
if (target === undefined || target === "") {
  process.stderr.write("Usage: node scripts/build.mjs <nitro-preset>\n");
  process.exit(1);
}

process.env.DEPLOY_TARGET = target;
const result = spawnSync("vite", ["build"], {
  stdio: "inherit",
  shell: true,
  env: process.env,
});
process.exit(result.status ?? 1);
