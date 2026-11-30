"use strict";
const { spawnSync } = require("node:child_process");
const result = spawnSync("docker", ["compose", "config", "--format", "json"], {
  encoding: "utf8",
});
if (result.status !== 0) {
  process.stderr.write(result.stderr || "docker compose config failed\n");
  process.exit(result.status || 1);
}
let config;
try {
  config = JSON.parse(result.stdout);
} catch {
  console.error("Compose config was not valid JSON");
  process.exit(1);
}
if (config.services?.claimsathi?.ports?.[0]?.target !== 3000) {
  console.error("ClaimSathi service does not expose target port 3000");
  process.exit(1);
}
console.log("compose configuration verification passed");
