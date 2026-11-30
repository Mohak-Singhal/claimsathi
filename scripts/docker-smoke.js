"use strict";
const { spawnSync } = require("node:child_process");
const { setTimeout: sleep } = require("node:timers/promises");
const port = process.env.CLAIMSATHI_HOST_PORT || "3000";
const projectName = `claimsathi-smoke-${process.pid}`;
if (!/^\d{1,5}$/.test(port) || Number(port) < 1 || Number(port) > 65535) {
  console.error("CLAIMSATHI_HOST_PORT must be a valid TCP port number");
  process.exit(1);
}
function run(args, quiet = false) {
  const r = spawnSync("docker", ["compose", "--project-name", projectName, ...args], { encoding: "utf8" });
  if (r.status !== 0) {
    if (r.stdout) process.stdout.write(r.stdout);
    if (r.stderr) process.stderr.write(r.stderr);
    throw Error(`docker compose ${args[0]} failed`);
  }
  if (!quiet && r.stdout) process.stdout.write(r.stdout);
}
(async () => {
  let started = false;
  try {
    started = true;
    run(["up", "--build", "-d"]);
    let healthy = false;
    for (let i = 0; i < 60; i++) {
      try {
        const res = await fetch(`http://127.0.0.1:${port}/api/health`);
        if (res.ok) {
          const body = await res.json();
          if (body.mode === "local-demo") {
            const home = await fetch(`http://127.0.0.1:${port}/`);
            if (home.ok && /<title>ClaimSathi\b/i.test(await home.text())) {
              healthy = true;
              break;
            }
          }
        }
      } catch {}
      await sleep(500);
    }
    if (!healthy)
      throw Error(`ClaimSathi health endpoint and home page did not become ready on port ${port}`);
    console.log("docker smoke verification passed");
  } catch (e) {
    console.error(e.message);
    process.exitCode = 1;
  } finally {
    if (started) {
      const down = spawnSync("docker", ["compose", "--project-name", projectName, "down", "--volumes"], {
        encoding: "utf8",
      });
      if (down.status !== 0) {
        process.stderr.write(down.stderr || "compose cleanup failed\n");
        process.exitCode = 1;
      }
    }
  }
})();
