import { cpSync, existsSync, mkdirSync, writeFileSync } from "fs";
import { join } from "path";
import { requireTmdbKey } from "./load-tmdb-key.mjs";

const root = process.cwd();
const standalone = join(root, ".next", "standalone");
const staticSrc = join(root, ".next", "static");
const staticDest = join(standalone, ".next", "static");
const publicSrc = join(root, "public");
const publicDest = join(standalone, "public");

if (!existsSync(standalone)) {
  console.error("Missing .next/standalone — run `next build` first with output: 'standalone'.");
  process.exit(1);
}

mkdirSync(join(standalone, ".next"), { recursive: true });
cpSync(staticSrc, staticDest, { recursive: true });
if (existsSync(publicSrc)) {
  cpSync(publicSrc, publicDest, { recursive: true });
}

const envDest = join(standalone, ".env.local");
const tmdbKey = requireTmdbKey(root);
writeFileSync(
  envDest,
  `TMDB_API_KEY=${tmdbKey}\nNEXT_PUBLIC_TMDB_API_KEY=${tmdbKey}\n`,
  "utf8",
);

// Sanity: server entry must exist
const serverJs = join(standalone, "server.js");
if (!existsSync(serverJs)) {
  console.error("standalone/server.js missing after build.");
  process.exit(1);
}

console.log("Standalone app prepared at .next/standalone");
console.log("TMDB key written for the desktop app.");
