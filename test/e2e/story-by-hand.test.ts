// S-019: a story taken from Draft to Done with the CLI alone, as a person does when no agent is involved. At every
// step `next` names the step before it is taken, and the person does what it says.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { bindingsNow, readEvidence } from "../../src/core/evidence.ts";
import { takeFingerprint } from "../../src/core/fingerprint.ts";
import { findStory } from "../../src/core/ledger.ts";
import { RECORD_START } from "../../src/core/story.ts";
import { runCli } from "../helpers/cli.ts";
import { CODE, code, GATES, TEST_FILE, testSource } from "../helpers/closing.ts";
import { git, writeFiles } from "../helpers/fixtures.ts";
import { gateRepo } from "../helpers/gates.ts";
import { firstDifference, snapshot } from "../helpers/snapshot.ts";
import { checkpointFile } from "../helpers/stories.ts";
import { atTerminal } from "../helpers/terminal.ts";

type T = Parameters<typeof gateRepo>[0];

const ok = (result: { status: number; stdout: string; stderr: string }) => {
  assert.equal(result.status, 0, result.stdout + result.stderr);
  return result;
};
const cli = (root: string, ...args: string[]) => runCli(root, args);
const next = (root: string) => JSON.parse(ok(cli(root, "next", "--json")).stdout) as Record<string, string | null>;

// `next` must name this action, for this story, before the step is taken.
function expectNext(root: string, action: string, story: string | null = "S-001") {
  const said = next(root);
  assert.equal(said.action, action, `next said ${said.action}: ${said.reason}`);
  assert.equal(said.story, story);
  return said;
}

// The story `story new` makes, written out as a person would: its type, its test file and its criteria.
function writeOut(root: string, type: string, criteria: string[]) {
  const path = (
    ok(cli(root, "story", "new", "Sign in with email")).stdout.match(/^Created (\S+),/) as string[]
  )[1] as string;
  const text = readFileSync(join(root, path), "utf8")
    .replace(/^type: .*$/m, `type: ${type}`)
    .replace(/^tests: .*$/m, `tests: [${TEST_FILE}]`)
    .replace(
      /\| ID \| Criterion \| Verified by \|\n\|---\|---\|---\|\n[\s\S]*?\n\n/,
      `| ID | Criterion | Verified by |\n|---|---|---|\n${criteria.join("\n")}\n\n`,
    );
  writeFiles(root, { [path]: text });
  return path;
}

async function draftAndApprove(t: T, type: string, criteria: string[]) {
  const root = gateRepo(t, GATES);
  writeFiles(root, { [CODE]: code(false) });
  expectNext(root, "plan", null);
  const path = writeOut(root, type, criteria);
  expectNext(root, "approve");
  ok(await atTerminal(root, ["story", "approve", "S-001"], ["y"]));
  expectNext(root, "start");
  ok(cli(root, "story", "start", "S-001"));
  return { root, path };
}

const FEATURE_CRITERIA = ["| AC-1 | Signing in works | test |", "| AC-2 | The page reads well | manual |"];

test("AC-1: a feature goes from Draft to Done with CLI commands only, and next names each step first", async (t) => {
  const { root, path } = await draftAndApprove(t, "feature", FEATURE_CRITERIA);
  expectNext(root, "red");
  writeFiles(root, { [TEST_FILE]: testSource });
  assert.match(ok(cli(root, "gate", "--red")).stdout, /^Red seen for S-001/);
  expectNext(root, "build");
  writeFiles(root, { [CODE]: code(true) });
  ok(cli(root, "gate"));
  expectNext(root, "verify");
  ok(cli(root, "story", "verify", "S-001", `AC-1=${TEST_FILE}`));
  // The review comes before the sign off, so that a person signs off the code as it ends (TD-47 item 71).
  expectNext(root, "review");
  ok(cli(root, "story", "review", "S-001", "--clean"));
  expectNext(root, "signoff");
  ok(await atTerminal(root, ["story", "signoff", "S-001", "--note", "AC-2=Read the page on a phone"], ["y"]));
  expectNext(root, "done");
  ok(cli(root, "story", "done", "S-001"));
  assert.equal(findStory(root, "S-001").story.status, "Done");
  expectNext(root, "plan", null);
  assert.ok(readFileSync(join(root, path), "utf8").includes(RECORD_START));
});

test("AC-2: a refactor reaches Done without an observed red, and a feature cannot", async (t) => {
  const refactor = await draftAndApprove(t, "refactor", ["| AC-1 | Signing in still works | test |"]);
  writeFiles(refactor.root, { [TEST_FILE]: testSource, [CODE]: code(true) });
  expectNext(refactor.root, "build");
  ok(cli(refactor.root, "gate"));
  ok(cli(refactor.root, "story", "verify", "S-001", `AC-1=${TEST_FILE}`));
  ok(cli(refactor.root, "story", "review", "S-001", "--clean"));
  expectNext(refactor.root, "done");
  ok(cli(refactor.root, "story", "done", "S-001"));

  const feature = await draftAndApprove(t, "feature", ["| AC-1 | Signing in works | test |"]);
  writeFiles(feature.root, { [TEST_FILE]: testSource, [CODE]: code(true) });
  ok(cli(feature.root, "gate"));
  ok(cli(feature.root, "story", "review", "S-001", "--clean"));
  expectNext(feature.root, "red");
  // The same steps as the refactor's: without red, no test can be mapped to a criterion, and the story is not Done.
  const verify = cli(feature.root, "story", "verify", "S-001", `AC-1=${TEST_FILE}`);
  assert.equal(verify.status, 1);
  assert.equal(
    verify.stderr,
    'doggo-stack story verify: red has not been seen for S-001 with its criteria and gates as they are now, so no test of it can be mapped yet. Run "node .doggo-stack/bin/doggo-stack.mjs gate --red" before the code is written.\n',
  );
  const done = cli(feature.root, "story", "done", "S-001");
  assert.equal(done.status, 1);
  assert.match(
    done.stderr,
    /^doggo-stack story done: S-001 cannot be Done yet\.\n {2}- Red was never seen for S-001\. A feature must show its tests failing before its code is written \(TD-27\)\.\n/,
  );
  assert.equal(findStory(feature.root, "S-001").story.status, "Approved");
});

test("AC-3: a story blocked part way is unblocked and finishes, with nothing reset", async (t) => {
  const { root } = await draftAndApprove(t, "feature", ["| AC-1 | Signing in works | test |"]);
  writeFiles(root, { [TEST_FILE]: testSource });
  ok(cli(root, "gate", "--red"));
  writeFiles(root, { [CODE]: code(true) });
  ok(cli(root, "gate"));
  const started = checkpointFile(root);
  ok(cli(root, "story", "block", "S-001", "--reason", "The design is unclear.", "--do", "Ask the designer."));
  expectNext(root, "unblock");
  const before = snapshot(root, [".git", ".doggo-stack/local/checkpoints"]);
  ok(await atTerminal(root, ["story", "unblock", "S-001"], ["y"]));
  // The checkpoint is as it was before the block: the same start, and no blocker.
  assert.deepEqual(checkpointFile(root), started);
  // Unblocking changes the blocker and nothing else: the start, red and the gate still count.
  assert.equal(firstDifference(before, snapshot(root, [".git", ".doggo-stack/local/checkpoints"])), null);
  expectNext(root, "verify");
  ok(cli(root, "story", "verify", "S-001", `AC-1=${TEST_FILE}`));
  ok(cli(root, "story", "review", "S-001", "--clean"));
  ok(cli(root, "story", "done", "S-001"));
});

test("AC-4: the finished story holds its record, and committing the work leaves its evidence current", async (t) => {
  const { root, path } = await draftAndApprove(t, "feature", ["| AC-1 | Signing in works | test |"]);
  writeFiles(root, { [TEST_FILE]: testSource });
  ok(cli(root, "gate", "--red"));
  writeFiles(root, { [CODE]: code(true) });
  ok(cli(root, "gate"));
  ok(cli(root, "story", "verify", "S-001", `AC-1=${TEST_FILE}`));
  ok(cli(root, "story", "review", "S-001", "--clean"));
  // Committing changes no file's content, so the evidence still binds the content as it is (TD-36).
  git(root, "add", "-A");
  git(root, "commit", "-q", "-m", "Sign in with email");
  expectNext(root, "done");
  ok(cli(root, "story", "done", "S-001"));
  const text = readFileSync(join(root, path), "utf8");
  assert.match(
    text,
    /<!-- doggo-stack:record:start -->\n<!-- written by the CLI at Done\. Do not edit\. -->\nDone on \d{4}-\d{2}-\d{2}\. Verified on the content with fingerprint sha256:[0-9a-f]{64}\.\n/,
  );
  assert.ok(text.includes("\n| story tests | pass | 0 |"), text);
  assert.ok(
    text.includes("\n| AC-1 | test | test/sign-in.test.js, in a run seen failing, then in one that passed |\n"),
    text,
  );
  assert.match(text, /\nReview: no open finding at critical or high\.\n<!-- doggo-stack:record:end -->\n$/);
  git(root, "add", "-A");
  git(root, "commit", "-q", "-m", "S-001 is Done");
  const story = findStory(root, "S-001").story;
  const now = bindingsNow(root, takeFingerprint(root).fingerprint, story);
  for (const kind of ["gate", "verify", "review"])
    assert.equal(readEvidence(root, "S-001", kind, now).state, "current", kind);
  // Red was seen on the code before it was written, so only its fingerprint differs, as `done` allows for red.
  const red = readEvidence(root, "S-001", "red", now);
  assert.deepEqual(red.state === "stale" ? red.changed : red.state, ["fingerprint"]);
});
