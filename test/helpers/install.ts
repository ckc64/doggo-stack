// What an install is expected to put in a project. Shared by the init, uninstall and doctor tests.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { loadContent } from "../../src/core/content.ts";
import type { Manifest } from "../../src/core/manifest.ts";
import { runCli } from "./cli.ts";
import { type FixtureName, makeRepo } from "./fixtures.ts";
import type { Snapshot } from "./snapshot.ts";

export const RUNTIME = ".doggo-stack/bin/doggo-stack.mjs";
export const CONFIG = ".doggo-stack/config.json";
export const MANIFEST = ".doggo-stack/manifest.json";
export const RULE = ".claude/rules/doggo-stack.md";
export const SKILL = ".claude/skills/doghouse/SKILL.md";
// Every skill file and subagent shipped, where Claude Code finds it.
const shipped = (folder: string) =>
  Object.keys(loadContent())
    .filter((key) => key.startsWith(`${folder}/`))
    .map((key) => `.claude/${key}`)
    .sort();
export const SKILLS = shipped("skills");
export const AGENTS = shipped("agents");
export const SETTINGS = ".claude/settings.json";
export const IGNORE = ".gitignore";
// The memory files `init` seeds in the default workspace (S-022).
export const MEMORY = ["docs/memory/PROJECT.md", "docs/memory/DECISIONS.md", "docs/memory/LEARNINGS.md"];

// Files of the user's that DOGGO Stack adds an entry to, when they exist.
export const MERGED = [SETTINGS, IGNORE];
export const FILES = [RUNTIME, CONFIG, MANIFEST, RULE, ...SKILLS, ...AGENTS, SETTINGS, IGNORE, ...MEMORY];

// Every path an install adds to a project that looked like `before`: its files and the folders they need.
export function expectedAdditions(before: Snapshot): string[] {
  const paths = new Set<string>();
  for (const file of FILES) {
    const parts = file.split("/");
    for (let depth = 1; depth <= parts.length; depth += 1) paths.add(parts.slice(0, depth).join("/"));
  }
  return [...paths].filter((path) => !before.has(path)).sort();
}

export const read = (root: string, path: string) => readFileSync(join(root, path), "utf8");

// The file as it was before DOGGO Stack's entries went in: each recorded part's text swapped back for what it
// replaced, the last added first, since each was added to the file as it stood then. Each text must be there once.
export function withoutParts(text: string, parts: { id: string; text: string; replaced: string }[]): string {
  let rest = text;
  for (const part of [...parts].reverse()) {
    const times = rest.split(part.text).length - 1;
    if (times !== 1) throw new Error(`the text of ${part.id} is there ${times} times`);
    rest = rest.replace(part.text, () => part.replaced);
  }
  return rest;
}

// Where the runtime's path appears in the settings: the three hook entries and the rule that allows it (S-029, S-030).
export const RUNTIME_IN_SETTINGS = 4;
export const readManifestFile = (root: string) => JSON.parse(read(root, MANIFEST)) as Manifest;

// A fixture with DOGGO Stack installed in it.
export function installedRepo(name: FixtureName, t?: Parameters<typeof makeRepo>[1]): string {
  const root = makeRepo(name, t);
  const result = runCli(root, ["init", "--yes"]);
  if (result.status !== 0) throw new Error(`init failed on the ${name} fixture: ${result.stderr}`);
  return root;
}
