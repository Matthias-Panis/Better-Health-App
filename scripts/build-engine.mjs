// Strips the TypeScript types from the core and joins the files into one plain script for the
// WebView (all functions end up in one shared scope).
// Usage: node scripts/build-engine.mjs <out.js> [more.js ...]
import { stripTypeScriptTypes } from "node:module";
import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const FILES = ["sleep.ts", "runs.ts", "gpx.ts", "steps.ts", "map.ts", "heart.ts", "performance.ts"]; // in dependency order
const outs = process.argv.slice(2);
if (!outs.length) throw new Error("Usage: node scripts/build-engine.mjs <out.js> [more.js ...]");

function plain(name) {
  const src = readFileSync(fileURLToPath(new URL(`../core/${name}`, import.meta.url)), "utf8");
  return stripTypeScriptTypes(src).replace(/^import .*$/gm, "").replace(/^export /gm, "");
}

const js = FILES.map(plain).join("\n");
for (const out of outs) writeFileSync(out, "// Generated from core/*.ts by scripts/build-engine.mjs. Do not edit.\n" + js);
