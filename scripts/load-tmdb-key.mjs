import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

const MISSING_KEY_MESSAGE = [
  "TMDB_API_KEY is not set, so this build stopped.",
  "Posters would not load without it.",
  "",
  "On your computer: copy .env.example to .env.local and set TMDB_API_KEY.",
  "On GitHub Pages: add an Actions repository secret named TMDB_API_KEY",
  "(Settings → Secrets and variables → Actions), then rerun the workflow.",
].join("\n");

export function readEnvFile(filePath) {
  const out = {};
  const text = readFileSync(filePath, "utf8");
  for (const line of text.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const eq = trimmed.indexOf("=");
    if (eq === -1) continue;
    const key = trimmed.slice(0, eq).trim();
    let value = trimmed.slice(eq + 1).trim();
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }
    out[key] = value;
  }
  return out;
}

function keyFromMap(map) {
  return (
    map.NEXT_PUBLIC_TMDB_API_KEY?.trim() || map.TMDB_API_KEY?.trim() || ""
  );
}

/** Key from the environment, then from .env.local. Empty string when neither is set. */
export function resolveTmdbKey(root = process.cwd()) {
  const fromEnv = keyFromMap(process.env);
  if (fromEnv) return fromEnv;

  const file = join(root, ".env.local");
  if (!existsSync(file)) return "";
  return keyFromMap(readEnvFile(file));
}

export function requireTmdbKey(root = process.cwd()) {
  const key = resolveTmdbKey(root);
  if (!key) {
    console.error(MISSING_KEY_MESSAGE);
    process.exit(1);
  }
  if (/[\r\n]/.test(key)) {
    console.error("TMDB_API_KEY must be a single line.");
    process.exit(1);
  }
  return key;
}

const invoked = process.argv[1]
  ?.replace(/\\/g, "/")
  .endsWith("scripts/load-tmdb-key.mjs");

if (invoked) {
  requireTmdbKey();
  console.log("TMDB key found.");
}
