// A story taken step by step towards Done, for the tests of S-015. Each step is the CLI command a person or an agent
// would run, so a test can stop before any one of them, or undo one, and see what `story done` says.
import assert from "node:assert/strict";
import { runCli } from "./cli.ts";
import { writeFiles } from "./fixtures.ts";
import { gate, gateCli, gateRepo, step } from "./gates.ts";
import { type StoryOptions, writeStory } from "./stories.ts";
import { type Answer, atTerminal } from "./terminal.ts";

type T = Parameters<typeof gateRepo>[0];

export const GATES = [gate("lint", step("lint")), gate("test", step("test"), { files: "node --test {files}" })];
export const TEST_FILE = "test/sign-in.test.js";
export const CODE = "src/sign-in.js";
export const testSource = `const { test } = require("node:test");
const assert = require("node:assert/strict");
test("it works", () => assert.equal(require("../src/sign-in.js").works, true));
`;
export const code = (works: boolean) => `exports.works = ${works};\n`;

export const CRITERIA: [string, string, string][] = [
  ["AC-1", "Signing in works", "test"],
  ["AC-2", "The page reads well", "manual"],
];

// A project with approved gates, and S-001 approved at a terminal and started, its code not yet working.
export async function startedProject(t: T, options: StoryOptions = {}): Promise<string> {
  const root = gateRepo(t, GATES);
  writeFiles(root, { [CODE]: code(false) });
  writeStory(root, { fields: [`tests: [${TEST_FILE}]`], criteria: CRITERIA, ...options });
  const approved = await atTerminal(root, ["story", "approve", "S-001"], ["y"]);
  assert.equal(approved.status, 0, approved.stderr);
  const started = runCli(root, ["story", "start", "S-001"]);
  assert.equal(started.status, 0, started.stderr);
  return root;
}

const ok = (result: { status: number; stdout: string; stderr: string }) => {
  assert.equal(result.status, 0, result.stdout + result.stderr);
  return result;
};

export const steps = {
  // The test is written, and seen failing.
  red: (root: string) => {
    writeFiles(root, { [TEST_FILE]: testSource });
    return ok(runCli(root, ["gate", "--red"]));
  },
  // The code is written.
  green: (root: string) => writeFiles(root, { [CODE]: code(true) }),
  gate: (root: string) => ok(gateCli(root)),
  verify: (root: string) => ok(runCli(root, ["story", "verify", "S-001", `AC-1=${TEST_FILE}`])),
  review: (root: string, ...findings: string[]) =>
    ok(
      runCli(root, [
        "story",
        "review",
        "S-001",
        ...(findings.length === 0 ? ["--clean"] : findings.flatMap((f) => ["--finding", f])),
      ]),
    ),
  signoff: (root: string, answers: Answer[] = ["y"]) =>
    atTerminal(root, ["story", "signoff", "S-001", "--note", "AC-2=Read the page on a phone"], answers),
};

// Every step but the ones named, in order.
export async function takeSteps(root: string, skip: (keyof typeof steps)[] = []): Promise<void> {
  for (const name of ["red", "green", "gate", "verify", "review"] as const) if (!skip.includes(name)) steps[name](root);
  if (!skip.includes("signoff")) {
    const result = await steps.signoff(root);
    assert.equal(result.status, 0, result.stdout + result.stderr);
  }
}

export const done = (root: string) => runCli(root, ["story", "done", "S-001"]);

// The reasons `story done` gives, one per line, without the dash.
export const reasons = (result: { stderr: string }) =>
  result.stderr
    .split("\n")
    .filter((line) => line.startsWith("  - "))
    .map((line) => line.slice(4));
