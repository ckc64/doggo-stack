// An armed loop, for the tests of S-017: a project whose checks fail or pass as a file in it says, the loop's
// settings, and its record as it is on disk.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { Gate, LoopSettings } from "../../src/core/config.ts";
import { LOOP_PATH } from "../../src/core/loop.ts";
import { currentClaude } from "./agent.ts";
import { runCli } from "./cli.ts";
import { git, writeFiles } from "./fixtures.ts";
import { gate, gateRepo } from "./gates.ts";
import { CONFIG } from "./install.ts";
import { type StoryOptions, writeStory } from "./stories.ts";
import { atTerminal } from "./terminal.ts";

type T = Parameters<typeof gateRepo>[0];

// A check that prints what <name>.txt holds and fails when it starts with "fail". Writing the file is the agent's
// fix, so each check's output is the test's to choose. It notes each run in ran.txt, which git ignores.
const PROBE = `const fs = require("node:fs");
const name = process.argv[2];
fs.appendFileSync("ran.txt", name + "\\n");
const text = fs.existsSync(name + ".txt") ? fs.readFileSync(name + ".txt", "utf8") : "";
console.log(text);
process.exitCode = text.startsWith("fail") ? 1 : 0;
`;

export const probe = (name: string, extra: Partial<Gate> = {}): Gate =>
  gate(name, `node checks/probe.js ${name}`, extra);

// A lint check, and a test check that can run a story's test files, which it takes and ignores.
export const PROBES = [probe("lint"), probe("test", { files: "node checks/probe.js test {files}" })];

// Sets what a probe check prints, and so whether it fails.
export const says = (root: string, name: string, text: string) => writeFiles(root, { [`${name}.txt`]: text });

// The loop's settings in the config, beside the gates already there. The gate settings, and so their approval,
// do not change.
export function setLoop(root: string, loop: Partial<LoopSettings>): void {
  const config = JSON.parse(readFileSync(join(root, CONFIG), "utf8"));
  writeFiles(root, { [CONFIG]: `${JSON.stringify({ ...config, loop }, null, 2)}\n` });
}

// A project with approved probe gates and the stories given, each approved at a terminal. Each story is a chore,
// which needs no failing tests first, unless it says otherwise.
export async function loopProject(
  t: T,
  options: { gates?: Gate[]; loop?: Partial<LoopSettings>; stories?: StoryOptions[] } = {},
): Promise<string> {
  const root = gateRepo(t, options.gates ?? PROBES);
  writeFiles(root, { "checks/probe.js": PROBE });
  if (options.loop) setLoop(root, options.loop);
  const stories = options.stories ?? [{}];
  for (const story of stories)
    writeStory(root, {
      type: "chore",
      fields: ["tests: []"],
      criteria: [["AC-1", "It works", "test"]],
      ...story,
    });
  for (const story of stories) {
    const approved = await atTerminal(root, ["story", "approve", story.id ?? "S-001"], ["y"]);
    assert.equal(approved.status, 0, approved.stdout + approved.stderr);
  }
  return root;
}

export const ok = (result: { status: number; stdout: string; stderr: string }) => {
  assert.equal(result.status, 0, result.stdout + result.stderr);
  return result;
};

// `story start <id> --loop`, with the options given, and a Claude Code with every capability on the PATH. An
// unattended run is armed only on a clean tree (S-034), so for one the project is committed first.
export function arm(root: string, id = "S-001", ...options: string[]) {
  if (options.includes("unattended") || options.includes("--mode=unattended")) commitAll(root);
  return runCli(root, ["story", "start", id, "--loop", ...options], { env: currentClaude() });
}

// Commits everything in the project, as a person would before an unattended run.
export function commitAll(root: string): void {
  git(root, "add", "-A");
  git(root, "commit", "-q", "--allow-empty", "-m", "Ready for an unattended run");
}
export const pause = (root: string) => runCli(root, ["loop", "pause"]);

// The loop's record as it is on disk, or null when there is none.
export function loopFile(root: string): Record<string, unknown> | null {
  try {
    return JSON.parse(readFileSync(join(root, LOOP_PATH), "utf8"));
  } catch {
    return null;
  }
}

// Changes the loop's record on disk, as a fake clock or counter does.
export function editLoop(root: string, change: (record: Record<string, unknown>) => void): void {
  const record = loopFile(root);
  assert.ok(record, "no loop is armed");
  change(record);
  writeFiles(root, { [LOOP_PATH]: `${JSON.stringify(record, null, 2)}\n` });
}

export const minutesAgo = (minutes: number) => new Date(Date.now() - minutes * 60_000).toISOString();

// What `next --json` says, with the goal and the mode it used.
export function nextJson(root: string, ...args: string[]): Record<string, unknown> {
  const result = runCli(root, ["next", "--json", ...args]);
  assert.equal(result.status, 0, result.stderr);
  return JSON.parse(result.stdout);
}
