// S-013 AC-5: `gate --red` runs the started story's test files through the project's test command, and records the
// failure it expects, or that red was not seen.
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { gatesHash } from "../../src/core/approvals.ts";
import { findStory } from "../../src/core/ledger.ts";
import { specHash } from "../../src/core/story.ts";
import { evidence, gate, gateCli, gateRepo, nodeTest, startStory, step } from "../helpers/gates.ts";
import { firstDifference, snapshot } from "../helpers/snapshot.ts";

type T = Parameters<typeof gateRepo>[0];

const GATES = [gate("lint", step("lint")), gate("test", step("test"), { files: "node --test {files}" })];

function story(t: T, passes: boolean, extra: { type?: string; gates?: typeof GATES } = {}) {
  const root = gateRepo(t, extra.gates ?? GATES);
  const id = startStory(root, {
    type: extra.type,
    tests: ["test/story.test.js"],
    files: { "test/story.test.js": nodeTest(passes) },
  });
  return { root, id };
}

const red = (root: string, env: Record<string, string> = {}) => gateCli(root, ["--red"], env);

test("AC-5: tests that fail are red seen, and the failure is recorded against the story's spec", (t) => {
  const { root, id } = story(t, false);
  const result = red(root);
  assert.equal(result.status, 0, result.stdout + result.stderr);
  assert.match(
    result.stdout,
    /^Red seen for S-001: its tests failed \(exit 1 after [\d.]+s\), as they should before the code is written\.$/m,
  );
  assert.match(result.stdout, /^Full log: \.doggo-stack\/local\/evidence\/S-001\/red\.story_tests\.log$/m);
  const record = evidence(root, id, "red");
  assert.equal(record.outcome, "pass");
  assert.equal(record.detail.seen, true);
  assert.deepEqual(record.detail.files, ["test/story.test.js"]);
  assert.equal(record.detail.command, "node --test 'test/story.test.js'");
  assert.equal(record.bindings.spec, specHash(findStory(root, id).story));
  assert.equal(record.bindings.gates, gatesHash(GATES));
});

test("AC-5: tests that pass are recorded as red not seen", (t) => {
  const { root, id } = story(t, true);
  const result = red(root);
  assert.equal(result.status, 1);
  assert.match(
    result.stdout,
    /^Red not seen for S-001: its tests passed\. A test must fail before the code that makes it pass is written/m,
  );
  assert.equal(evidence(root, id, "red").outcome, "fail");
  assert.equal(evidence(root, id, "red").detail.seen, false);
});

test("AC-5: only the story's test files run, through the gate that runs some files, not the whole suite", (t) => {
  const { root } = story(t, false);
  red(root);
  assert.equal(existsSync(join(root, "ran.txt")), false, "neither lint nor the test gate ran");
});

test("AC-5: a command that could not start, or a hang, is not a test failing", (t) => {
  const missing = story(t, false, {
    gates: [gate("test", step("test"), { files: "doggo-stack-no-such-command {files}" })],
  });
  const result = red(missing.root);
  assert.equal(result.status, 1);
  assert.match(
    result.stdout,
    /^Red not seen for S-001: its tests exit 127 after [\d.]+s: the command was not found, which is not a test failing\.$/m,
  );
  assert.equal(evidence(missing.root, missing.id, "red").detail.seen, false);

  const hang = story(t, false, {
    gates: [gate("test", step("test"), { files: 'node -e "setTimeout(() => {}, 60000)" {files}' })],
  });
  const hung = red(hang.root, { DOGGO_STACK_TEST_MINUTE_MS: "400" });
  assert.equal(hung.status, 1);
  assert.match(
    hung.stdout,
    /^Red not seen for S-001: its tests stopped at its time limit of 1 minute, which is not a test failing\.$/m,
  );
});

test("AC-5: a test file that is missing is refused before anything runs, since it would fail for the wrong reason", (t) => {
  const root = gateRepo(t, GATES);
  startStory(root, {
    tests: ["test/story.test.js", "test/not-written.test.js"],
    files: { "test/story.test.js": nodeTest(false) },
  });
  const before = snapshot(root);
  const result = red(root);
  assert.equal(result.status, 1);
  assert.match(result.stderr, /test\/not-written\.test\.js, which S-001 lists, does not exist\. Write the test first/);
  assert.equal(firstDifference(before, snapshot(root)), null);
});

test("AC-5: a chore, a refactor or a docs story needs no red, and nothing is run", (t) => {
  for (const type of ["chore", "refactor", "docs"]) {
    const { root, id } = story(t, false, { type });
    const result = red(root);
    assert.equal(result.status, 0, type);
    assert.match(
      result.stdout,
      new RegExp(`^S-001 is a ${type}, and only a feature or a fix must show its tests failing first`),
    );
    assert.equal(existsSync(join(root, `.doggo-stack/local/evidence/${id}/red.json`)), false);
  }
  const fix = story(t, false, { type: "fix" });
  assert.equal(red(fix.root).status, 0);
});

test("AC-5: with no story started, or no gate that runs some files, red is refused and nothing runs", (t) => {
  const root = gateRepo(t, GATES);
  const none = red(root);
  assert.equal(none.status, 1);
  assert.match(none.stderr, /no story is started, so there are no tests to see fail/);

  const { root: other } = story(t, false, { gates: [gate("test", step("test"))] });
  const refused = red(other);
  assert.equal(refused.status, 1);
  assert.match(
    refused.stderr,
    /no gate in \.doggo-stack\/config\.json says how to run some test files\. Add "files" to the test gate/,
  );
});

test("AC-5: a story that lists no test files has nothing to see fail", (t) => {
  const root = gateRepo(t, GATES);
  startStory(root, { tests: [] });
  const result = red(root);
  assert.equal(result.status, 1);
  assert.match(result.stderr, /S-001 lists no test files, so there is nothing to see fail/);
});
