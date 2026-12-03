import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";

// Keep the legacy suppression inventory explicit: strict TS is enforced
// wherever an existing file is not on this allowlist.
const root = path.resolve(__dirname, "..");
const manifest = "scripts/legacy-typecheck-exemptions.json";

function listTypeScriptSources(): string[] {
  const results: string[] = ["server.ts"];
  for (const dir of ["src", "scripts", "tests", "external-eval"]) {
    const queue: string[] = [dir];
    while (queue.length) {
      const relative = queue.pop();
      if (!relative) continue;
      for (const entry of readdirSync(path.join(root, relative), { withFileTypes: true })) {
        const child = path.posix.join(relative, entry.name);
        if (entry.isDirectory()) queue.push(child);
        else if (entry.isFile() && child.endsWith(".ts") &&
          !child.endsWith(".d.ts")) results.push(child);
      }
    }
  }
  return results.sort();
}

function verifyMigration(): void {
  const config: unknown = JSON.parse(readFileSync(path.join(root, "tsconfig.json"), "utf8"));
  if (!config || typeof config !== "object" || !("compilerOptions" in config)) {
    throw new Error("TS_CONFIG_MISSING");
  }
  const options = config.compilerOptions;
  if (!options || typeof options !== "object" ||
      !("strict" in options) || options.strict !== true ||
      !("noEmitOnError" in options) || options.noEmitOnError !== true) {
    throw new Error("TS_STRICT_CONFIG_REQUIRED");
  }

  const values: unknown = JSON.parse(readFileSync(path.join(root, manifest), "utf8"));
  if (!Array.isArray(values) || values.some(value => typeof value !== "string")) {
    throw new Error("TS_LEGACY_ALLOWLIST_INVALID");
  }
  const expected = new Set<string>(values);
  if (expected.size !== values.length) throw new Error("TS_LEGACY_ALLOWLIST_DUPLICATE");

  const sources = listTypeScriptSources();
  const present = new Set(sources);
  const disabled = new Set(sources.filter(file => {
    const text = readFileSync(path.join(root, file), "utf8");
    return /^\/\/ @ts-nocheck\b/m.test(text);
  }));
  for (const source of expected) {
    if (!present.has(source) || !disabled.has(source)) {
      throw new Error("TS_LEGACY_ALLOWLIST_STALE: " + source);
    }
  }
  for (const source of disabled) {
    if (!expected.has(source)) {
      throw new Error("TS_NEW_TYPECHECK_SUPPRESSION_FORBIDDEN: " + source);
    }
  }
  if (sources.length < 300 || disabled.size >= sources.length) {
    throw new Error("TS_TYPECHECK_COVERAGE_UNEXPECTED");
  }
  console.log("TYPESCRIPT_MIGRATION_GATE_PASS", JSON.stringify({
    typescript_source_files: sources.length,
    strict_checked_files: sources.length - disabled.size,
    documented_legacy_exemptions: disabled.size
  }));
}

verifyMigration();
