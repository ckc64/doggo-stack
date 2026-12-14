// S-005, TD-40: core knows nothing about any agent, and an adapter never writes.
// These tests read the source, so a slip fails the build instead of waiting for a review to catch it.
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

const src = fileURLToPath(new URL("../../src/", import.meta.url));

function sources(dir: string): { path: string; text: string }[] {
  return readdirSync(join(src, dir), { withFileTypes: true, recursive: true })
    .filter((entry) => entry.isFile() && entry.name.endsWith(".ts"))
    .map((entry) => join(entry.parentPath, entry.name))
    .sort()
    .map((path) => ({ path: relative(src, path), text: readFileSync(path, "utf8") }));
}

// Paths, variables and event names that belong to one agent. None may appear in core, not even in a comment.
const AGENT_NAMES = [
  ".claude",
  "CLAUDE.md",
  "CLAUDE_PROJECT_DIR",
  "claude-code",
  "Claude Code",
  "SessionStart",
  "PreToolUse",
  "PostToolUse",
  "UserPromptSubmit",
  ".cursor",
  ".codex",
  ".gemini",
];

function coreViolations(text: string): string[] {
  const found: string[] = [];
  if (/from\s+["'][^"']*adapters\//.test(text) || /import\(\s*["'][^"']*adapters\//.test(text))
    found.push("imports from an adapter");
  for (const name of AGENT_NAMES) if (text.includes(name)) found.push(`names "${name}"`);
  return found;
}

const WRITERS =
  /\b(writeFileSync|appendFileSync|mkdirSync|rmSync|rmdirSync|unlinkSync|renameSync|copyFileSync|chmodSync|symlinkSync|createWriteStream|writeFile|mkdir|rm|unlink|rename)\s*\(/;

test("the check itself catches an import from an adapter and an agent's names", () => {
  assert.deepEqual(coreViolations('import { x } from "../adapters/claude/index.ts";'), ["imports from an adapter"]);
  assert.deepEqual(coreViolations('const p = ".claude/settings.json";'), ['names ".claude"']);
  assert.deepEqual(coreViolations('on("SessionStart")'), ['names "SessionStart"']);
  assert.deepEqual(coreViolations('import { merge } from "./merge.ts";'), []);
  assert.ok(WRITERS.test('writeFileSync(path, "x")'));
  assert.ok(!WRITERS.test("existsSync(path)"));
});

test("no core module imports from an adapter or names an agent's paths or events", () => {
  const core = sources("core");
  assert.ok(core.length >= 5, "the core folder was found");
  for (const file of core) assert.deepEqual(coreViolations(file.text), [], file.path);
});

test("no adapter writes to disk: it returns a plan and core applies it", () => {
  const adapters = sources("adapters");
  assert.ok(adapters.length >= 1, "the adapters folder was found");
  for (const file of adapters) assert.ok(!WRITERS.test(file.text), `${file.path} calls something that writes`);
});

// An invisible character, such as a byte order mark inside a pattern, reads the same as nothing in an editor and
// still changes what the code does. Source is plain ASCII, and anything else is written as an escape.
test("every source file is plain ASCII", () => {
  const files = sources("");
  assert.ok(files.length >= 10, "the source folder was found");
  for (const file of files) {
    const line = file.text.split("\n").findIndex((text) => [...text].some((char) => char.charCodeAt(0) > 0x7f));
    assert.equal(line, -1, `${file.path}:${line + 1} holds a character outside ASCII; write it as an escape`);
  }
});
