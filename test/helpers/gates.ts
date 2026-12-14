// A project with gates of a test's choosing, for the tests of `gate` (S-013).
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { approvalsText, gatesHash } from "../../src/core/approvals.ts";
import type { Gate } from "../../src/core/config.ts";
import { checkpointChange, type Evidence, evidencePath } from "../../src/core/evidence.ts";
import { takeFingerprint } from "../../src/core/fingerprint.ts";
import { applyTransaction, withProject } from "../../src/core/fsx.ts";
import { type RunResult, runCli } from "./cli.ts";
import { makeRepo, writeFiles } from "./fixtures.ts";
import { CONFIG } from "./install.ts";

type T = Parameters<typeof makeRepo>[1];

// A check that says it ran, prints what it is given, and exits with the code it is given:
//   node checks/step.js <name> [exit code] [lines to print]
// It notes each run in ran.txt, which git ignores, so that running it changes nothing a fingerprint sees.
// It sets the exit code and lets Node end on its own: process.exit() would drop output still on its way into a pipe,
// which on a busy Linux machine, where a pipe may hold only 4 KB, cut 500 lines of output to 259.
const STEP = `const [name, code = "0", lines = "0"] = process.argv.slice(2);
require("node:fs").appendFileSync("ran.txt", name + "\\n");
for (let i = 1; i <= Number(lines); i += 1) console.log("not ok " + i + " - " + name + " fails here");
process.exitCode = Number(code);
`;

export const step = (name: string, code = 0, lines = 0) => `node checks/step.js ${name} ${code} ${lines}`;
export const gate = (name: string, command: string, extra: Partial<Gate> = {}): Gate => ({
  name,
  command,
  timeoutMinutes: 1,
  ...extra,
});

// An installed project with these gates in its config, approved unless the test says otherwise.
export function gateRepo(t: T, gates: Gate[], options: { approved?: boolean } = {}): string {
  const root = makeRepo("node-agent", t);
  const result = runCli(root, ["init", "--yes"]);
  assert.equal(result.status, 0, result.stderr);
  writeFiles(root, {
    "checks/step.js": STEP,
    "package.json": JSON.stringify({ name: "fixture-app", type: "commonjs" }),
  });
  writeFiles(root, { ".gitignore": `${readFileSync(join(root, ".gitignore"), "utf8")}ran.txt\n` });
  setGates(root, gates, options);
  return root;
}

export function setGates(root: string, gates: Gate[], options: { approved?: boolean } = {}): void {
  writeFiles(root, { [CONFIG]: `${JSON.stringify({ schema: 1, gates, paths: { workspace: "docs" } }, null, 2)}\n` });
  if (options.approved !== false)
    writeFiles(root, {
      ".doggo-stack/approvals.json": approvalsText({ hash: gatesHash(gates), date: "2026-12-10", gates }),
    });
}

// The checks that ran, in order.
export const ran = (root: string): string[] => {
  try {
    return readFileSync(join(root, "ran.txt"), "utf8").trimEnd().split("\n").filter(Boolean);
  } catch {
    return [];
  }
};

// A story in the workspace, with its start recorded as `story start` records it (S-014), without approving it.
export function startStory(
  root: string,
  story: { id?: string; type?: string; tests: string[]; files?: Record<string, string> },
): string {
  const id = story.id ?? "S-001";
  writeFiles(root, {
    ...story.files,
    [`docs/stories/${id}-the-story.md`]: [
      "---",
      `id: ${id}`,
      'title: "The story"',
      `type: ${story.type ?? "feature"}`,
      `tests: [${story.tests.map((path) => JSON.stringify(path)).join(", ")}]`,
      "status: Approved",
      "---",
      "",
      "## Story",
      "As a person I want a thing so that it works.",
      "",
      "## Acceptance criteria",
      "| ID | Criterion | Verified by |",
      "|---|---|---|",
      "| AC-1 | It works | test |",
      "",
    ].join("\n"),
  });
  const now = takeFingerprint(root);
  const start = { fingerprint: now.fingerprint, files: now.files, at: new Date().toISOString() };
  const checkpoint = checkpointChange({ story: id, phase: "start", start, blocked: null });
  withProject(root, "test", () => applyTransaction(root, "test", { writes: [checkpoint] }));
  return id;
}

// A test file for node's own runner that passes or fails.
export const nodeTest = (passes: boolean) =>
  `const { test } = require("node:test");\nconst assert = require("node:assert/strict");\ntest("it works", () => assert.equal(${passes ? 1 : 2}, 1));\n`;

export function evidence(root: string, story: string | null, kind: string): Evidence & { schema: number } {
  return JSON.parse(readFileSync(join(root, evidencePath(story, kind)), "utf8"));
}

export const gateCli = (root: string, args: string[] = [], env: Record<string, string> = {}): RunResult =>
  runCli(root, ["gate", ...args], { env });
