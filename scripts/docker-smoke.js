"use strict";
const { spawnSync } = require("node:child_process");
const { setTimeout: sleep } = require("node:timers/promises");
function run(args, quiet = false) {
  const r = spawnSync("docker", ["compose", ...args], { encoding: "utf8" });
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
    run(["up", "--build", "-d"]);
    started = true;
    let healthy = false;
    for (let i = 0; i < 60; i++) {
      try {
        const res = await fetch("http://127.0.0.1:3000/api/health");
        if (res.ok) {
          const body = await res.json();
          if (body.mode === "local-demo") {
            healthy = true;
            break;
          }
        }
      } catch {}
      await sleep(500);
    }
    if (!healthy)
      throw Error(
        "ClaimSathi health endpoint did not become ready on port 3000",
      );
    console.log("docker smoke verification passed");
  } catch (e) {
    console.error(e.message);
    process.exitCode = 1;
  } finally {
    if (started) {
      const down = spawnSync("docker", ["compose", "down"], {
        encoding: "utf8",
      });
      if (down.status !== 0) {
        process.stderr.write(down.stderr || "compose cleanup failed\n");
        process.exitCode = 1;
      }
    }
  }
})();
