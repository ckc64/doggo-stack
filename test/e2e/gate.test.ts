// S-013: `gate` runs the project's checks itself and keeps what it saw, so that "the tests pass" is observed.
import assert from "node:assert/strict";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { gatesHash } from "../../src/core/approvals.ts";
import { countsAsPass, readEvidence } from "../../src/core/evidence.ts";
import { takeFingerprint } from "../../src/core/fingerprint.ts";
import { estimateTokens, GATE_SUMMARY_TOKENS, runCheck } from "../../src/core/gates.ts";
import { findStory } from "../../src/core/ledger.ts";
import { specHash } from "../../src/core/story.ts";
import { makeRepo, writeFiles } from "../helpers/fixtures.ts";
import { evidence, gate, gateCli, gateRepo, nodeTest, ran, setGates, startStory, step } from "../helpers/gates.ts";
import { firstDifference, snapshot } from "../helpers/snapshot.ts";
import { atTerminal } from "../helpers/terminal.ts";

const posixOnly = process.platform === "win32" && "process groups are POSIX; Windows comes in v0.3 (TD-23)";
// A minute of a check's time limit, made short for the tests.
const SHORT_MINUTE = { DOGGO_STACK_TEST_MINUTE_MS: "400" };

const three = () => [gate("one", step("one")), gate("two", step("two", 3, 4)), gate("three", step("three"))];

// ---------------------------------------------------------------- AC-1

test("AC-1: the checks run in order, and the gate stops at the first failure", (t) => {
  const root = gateRepo(t, three());
  const result = gateCli(root);
  assert.equal(result.status, 1, result.stdout + result.stderr);
  assert.deepEqual(ran(root), ["one", "two"]);
  assert.match(result.stdout, /^Gate failed for the project\. 3 checks: 1 passed, 1 failed, 1 not run\.$/m);
});

test("AC-1: for each check it records the command, exit code, duration, log file and fingerprint", (t) => {
  const root = gateRepo(t, three());
  const fingerprint = takeFingerprint(root).fingerprint;
  gateCli(root);
  const record = evidence(root, null, "gate");
  assert.equal(record.outcome, "fail");
  assert.equal(record.bindings.fingerprint, fingerprint);
  assert.equal(record.bindings.gates, gatesHash(three()));
  const checks = record.detail.checks as Record<string, unknown>[];
  assert.deepEqual(
    checks.map(({ name, command, result, exit, log }) => ({ name, command, result, exit, log })),
    [
      {
        name: "one",
        command: step("one"),
        result: "pass",
        exit: 0,
        log: ".doggo-stack/local/evidence/project/gate.one.log",
      },
      {
        name: "two",
        command: step("two", 3, 4),
        result: "fail",
        exit: 3,
        log: ".doggo-stack/local/evidence/project/gate.two.log",
      },
      { name: "three", command: step("three"), result: "not-run", exit: null, log: null },
    ],
  );
  assert.ok(checks.slice(0, 2).every((check) => typeof check.ms === "number" && check.ms >= 0));
  // The log holds the check's whole output.
  assert.equal(
    readFileSync(join(root, ".doggo-stack/local/evidence/project/gate.two.log"), "utf8"),
    "not ok 1 - two fails here\nnot ok 2 - two fails here\nnot ok 3 - two fails here\nnot ok 4 - two fails here\n",
  );
});

test("AC-1: a passing gate exits 0, and its evidence counts until a file changes", (t) => {
  const root = gateRepo(t, [gate("one", step("one")), gate("two", step("two"))]);
  const result = gateCli(root);
  assert.equal(result.status, 0, result.stdout + result.stderr);
  assert.match(
    result.stdout,
    /^Gate passed for the project\. 2 checks: 2 passed\.\n {2}pass {2}one {2}[\d.]+s\n {2}pass {2}two {2}[\d.]+s\n$/,
  );
  const gates = gatesHash([gate("one", step("one")), gate("two", step("two"))]);
  const now = () => ({ fingerprint: takeFingerprint(root).fingerprint, gates, spec: null });
  assert.equal(countsAsPass(readEvidence(root, null, "gate", now())), true);
  writeFiles(root, { "src/greet.js": "export const greet = () => 'changed';\n" });
  assert.equal(readEvidence(root, null, "gate", now()).state, "stale");
});

test("AC-1: a later run's logs replace the earlier ones, so every log belongs to the record beside it", (t) => {
  const root = gateRepo(t, three());
  gateCli(root);
  setGates(root, [gate("one", step("one", 1))]);
  gateCli(root);
  const folder = join(root, ".doggo-stack/local/evidence/project");
  assert.ok(existsSync(join(folder, "gate.one.log")));
  assert.ok(!existsSync(join(folder, "gate.two.log")));
});

test("AC-1: checks that change files are named, since what they saw is out of date at once", (t) => {
  const root = gateRepo(t, [gate("writer", "node -e \"require('fs').writeFileSync('made.txt', 'x')\"")]);
  const result = gateCli(root);
  assert.match(result.stdout, /^The checks changed made\.txt, so this result is out of date already\./m);
  assert.deepEqual(evidence(root, null, "gate").detail.changedDuringRun, ["made.txt"]);
});

test("AC-1: gates that are not approved are run, and the output says the result cannot close a story", (t) => {
  const root = gateRepo(t, [gate("one", step("one"))], { approved: false });
  const result = gateCli(root);
  assert.equal(result.status, 0);
  assert.match(result.stdout, /^These gates are not approved, so this result cannot close a story\./m);
  setGates(root, [gate("one", step("one"))]);
  assert.doesNotMatch(gateCli(root).stdout, /not approved/);
});

// ---------------------------------------------------------------- AC-2

test("AC-2: a check past its time limit is stopped, with everything it started, and recorded as failed", {
  skip: posixOnly,
}, async (t) => {
  const root = makeRepo("empty", t);
  // The check starts a process of its own that would run for a minute, and then waits too.
  const command =
    "node -e \"const c = require('child_process').spawn(process.execPath, ['-e', 'setTimeout(() => {}, 60000)'], { stdio: 'ignore' }); require('fs').writeFileSync('child.pid', String(c.pid)); setTimeout(() => {}, 60000)\"";
  const started = Date.now();
  const run = await runCheck(root, command, 600, 300);
  assert.ok(Date.now() - started < 10_000, "it did not wait for the minute");
  assert.equal(run.timedOut, true);
  assert.equal(run.exit, null);
  const child = Number(readFileSync(join(root, "child.pid"), "utf8"));
  const alive = () => {
    try {
      process.kill(child, 0);
      return true;
    } catch {
      return false;
    }
  };
  for (let wait = 0; alive() && wait < 50; wait += 1) await new Promise((resolve) => setTimeout(resolve, 100));
  assert.equal(alive(), false, "the process the check started was stopped too");
});

test("AC-2: through the CLI, a check past its time limit fails the gate, and a failing check is not run again", (t) => {
  const root = gateRepo(t, [
    gate("slow", "node -e \"require('fs').appendFileSync('ran.txt', 'slow\\n'); setTimeout(() => {}, 60000)\""),
  ]);
  const result = gateCli(root, [], SHORT_MINUTE);
  assert.equal(result.status, 1);
  assert.match(result.stdout, /^ {2}fail {2}slow {2}stopped at its time limit of 1 minute$/m);
  assert.equal(evidence(root, null, "gate").outcome, "fail");
  assert.equal((evidence(root, null, "gate").detail.checks as { timedOut: boolean }[])[0]?.timedOut, true);
  assert.deepEqual(ran(root), ["slow"], "run once, never retried");

  setGates(root, [gate("flaky", step("flaky", 1))]);
  gateCli(root);
  assert.deepEqual(ran(root), ["slow", "flaky"]);
});

// ---------------------------------------------------------------- AC-3

test("AC-3: on a check with 500 failing lines, the output stays inside 300 tokens and names the full log", (t) => {
  const root = gateRepo(t, [gate("lint", step("lint")), gate("test", step("test", 1, 500))]);
  const result = gateCli(root);
  assert.equal(result.status, 1);
  assert.ok(
    estimateTokens(result.stdout) <= GATE_SUMMARY_TOKENS,
    `${estimateTokens(result.stdout)} tokens:\n${result.stdout}`,
  );
  assert.match(
    result.stdout,
    /^test: 500 lines of output, 500 that look like failures\. The first:\n {4}not ok 1 - test fails here$/m,
  );
  assert.match(result.stdout, /^Full log: \.doggo-stack\/local\/evidence\/project\/gate\.test\.log$/m);
  const log = readFileSync(join(root, ".doggo-stack/local/evidence/project/gate.test.log"), "utf8");
  assert.equal(log.trimEnd().split("\n").length, 500);
});

// ---------------------------------------------------------------- AC-4

test("AC-4: with no check configured, gate reports not run, and records nothing that counts as a pass", (t) => {
  const root = gateRepo(t, []);
  const result = gateCli(root);
  assert.equal(result.status, 1);
  assert.match(result.stdout, /^Gate not run for the project: no checks are set in \.doggo-stack\/config\.json/);
  const record = evidence(root, null, "gate");
  assert.equal(record.outcome, "not-run");
  const now = { fingerprint: takeFingerprint(root).fingerprint, gates: gatesHash([]), spec: null };
  const read = readEvidence(root, null, "gate", now);
  assert.equal(read.state, "current");
  assert.equal(countsAsPass(read), false);
});

// ---------------------------------------------------------------- AC-5, second half

test("AC-5: while a story is started, gate runs its test files first and records whether they passed", (t) => {
  const root = gateRepo(t, [gate("lint", step("lint")), gate("test", step("test"), { files: "node --test {files}" })]);
  const id = startStory(root, { tests: ["test/story.test.js"], files: { "test/story.test.js": nodeTest(true) } });
  const result = gateCli(root);
  assert.equal(result.status, 0, result.stdout + result.stderr);
  assert.match(result.stdout, /^Gate passed for S-001\. 3 checks: 3 passed\.\n {2}pass {2}story tests/m);
  assert.deepEqual(ran(root), ["lint", "test"]);
  const record = evidence(root, id, "gate");
  assert.equal(record.bindings.spec, specHash(findStory(root, id).story));
  const [first] = record.detail.checks as Record<string, unknown>[];
  assert.deepEqual(
    { name: first?.name, command: first?.command, result: first?.result, log: first?.log },
    {
      name: "story tests",
      command: "node --test 'test/story.test.js'",
      result: "pass",
      log: ".doggo-stack/local/evidence/S-001/gate.story_tests.log",
    },
  );
});

test("AC-5: a story's tests that fail stop the gate before the project's checks", (t) => {
  const root = gateRepo(t, [gate("test", step("test"), { files: "node --test {files}" })]);
  startStory(root, { tests: ["test/story.test.js"], files: { "test/story.test.js": nodeTest(false) } });
  const result = gateCli(root);
  assert.equal(result.status, 1);
  assert.deepEqual(ran(root), []);
  assert.match(result.stdout, /^ {2}fail {2}story tests {2}exit 1 after/m);
  assert.match(result.stdout, /^Full log: \.doggo-stack\/local\/evidence\/S-001\/gate\.story_tests\.log$/m);
});

test("AC-5: a started story with test files, and no gate that runs some files, is refused and nothing is run", (t) => {
  const root = gateRepo(t, [gate("test", step("test"))]);
  startStory(root, { tests: ["test/story.test.js"], files: { "test/story.test.js": nodeTest(true) } });
  const result = gateCli(root);
  assert.equal(result.status, 1);
  assert.match(
    result.stderr,
    /S-001 lists test files, and no gate in \.doggo-stack\/config\.json says how to run some test files/,
  );
  assert.deepEqual(ran(root), []);
  assert.equal(existsSync(join(root, ".doggo-stack/local/evidence/S-001/gate.json")), false);
});

// ---------------------------------------------------------------- AC-6

const baselineGates = () => [gate("lint", step("lint", 1)), gate("test", step("test"))];

test("AC-6: without a terminal, recording a baseline is refused, and nothing is run or recorded", (t) => {
  const root = gateRepo(t, baselineGates());
  const before = snapshot(root);
  const result = gateCli(root, ["baseline"]);
  assert.equal(result.status, 1);
  assert.match(
    result.stderr,
    /recording a baseline needs a person at a terminal, and this is not one\. Nothing was run or recorded\./,
  );
  assert.equal(firstDifference(before, snapshot(root)), null);
});

test("AC-6: a person records the baseline in a terminal: every check runs, and the failing ones are listed", async (t) => {
  const root = gateRepo(t, baselineGates());
  const run = await atTerminal(root, ["gate", "baseline"], ["y"]);
  assert.equal(run.status, 0, run.stderr);
  assert.deepEqual(ran(root), ["lint", "test"], "a failure does not stop a baseline");
  assert.match(run.asked[0] ?? "", /^Record lint as failing before any story starts\?/);
  assert.match(run.stdout, /^Recorded: lint failing before any story starts\.$/m);
  const record = evidence(root, null, "baseline");
  assert.deepEqual(record.detail.failing, ["lint"]);
  assert.equal(record.bindings.spec, null);

  // Answered no, nothing is recorded.
  const other = gateRepo(t, baselineGates());
  assert.equal((await atTerminal(other, ["gate", "baseline"], ["n"])).status, 1);
  assert.equal(existsSync(join(other, ".doggo-stack/local/evidence/project/baseline.json")), false);
});

test("AC-6: a check in the baseline may keep failing without stopping the gate, and the output says so", async (t) => {
  const root = gateRepo(t, baselineGates());
  await atTerminal(root, ["gate", "baseline"], ["y"]);
  const result = gateCli(root);
  assert.equal(result.status, 0, result.stdout);
  assert.match(result.stdout, /^Gate passed for the project\. 2 checks: 1 passed, 1 failed as in the baseline\.$/m);
  assert.match(result.stdout, /^ {2}fail {2}lint {2}exit 1 after [\d.]+s, as in the baseline$/m);
  assert.match(
    result.stdout,
    /^lint failed as in the baseline, which does not stop the gate\. A new failure inside a check that already fails cannot be seen/m,
  );
  assert.equal(evidence(root, null, "gate").outcome, "pass");
});

test("AC-6: a check that passed when the baseline was taken must pass", async (t) => {
  const root = gateRepo(t, baselineGates());
  await atTerminal(root, ["gate", "baseline"], ["y"]);
  // The same gates, so the baseline still holds, but now the test check fails too.
  writeFileSync(
    join(root, "checks/step.js"),
    readFileSync(join(root, "checks/step.js"), "utf8").replace(
      "process.exitCode = Number(code);",
      "process.exitCode = 1;",
    ),
  );
  const result = gateCli(root);
  assert.equal(result.status, 1);
  assert.match(result.stdout, /^ {2}fail {2}test {2}exit 1/m);
  assert.equal(evidence(root, null, "gate").outcome, "fail");
});

test("AC-6: a baseline taken with other gates is not used, and the output says to take it again", async (t) => {
  const root = gateRepo(t, baselineGates());
  await atTerminal(root, ["gate", "baseline"], ["y"]);
  setGates(root, [gate("lint", step("lint", 1)), gate("test", step("test")), gate("more", step("more"))]);
  const result = gateCli(root);
  assert.equal(result.status, 1);
  assert.match(
    result.stdout,
    /^The baseline was taken with other gates, so it is not used\. Take it again in a terminal/m,
  );
});

test("AC-6: the baseline is taken with no story started", async (t) => {
  const root = gateRepo(t, baselineGates());
  startStory(root, { tests: [] });
  const run = await atTerminal(root, ["gate", "baseline"], ["y"]);
  assert.equal(run.status, 1);
  assert.match(run.stderr, /S-001 is started\. The baseline is what fails before any story starts/);
  assert.deepEqual(ran(root), []);
});

test("AC-6: the gates changing while the baseline runs means nothing is recorded", async (t) => {
  const root = gateRepo(t, baselineGates());
  const run = await atTerminal(
    root,
    ["gate", "baseline"],
    [
      () => {
        setGates(root, [gate("lint", step("lint", 1))]);
        return "y";
      },
    ],
  );
  assert.equal(run.status, 1);
  assert.match(run.stderr, /the gates changed while the checks ran\. Nothing was recorded\./);
  assert.equal(existsSync(join(root, ".doggo-stack/local/evidence/project/baseline.json")), false);
});

// ---------------------------------------------------------------- how it is called

test("gate needs DOGGO Stack set up in the project", (t) => {
  const root = makeRepo("node-agent", t);
  const result = gateCli(root);
  assert.equal(result.status, 1);
  assert.match(result.stderr, /DOGGO Stack is not set up in this project\. Run "npx doggo-stack init" first\./);
});

test("S-065: a check in the baseline that passes is taken out of it, so a failure of it from then on stops the gate", async (t) => {
  const gates = [gate("lint", step("lint", 1)), gate("types", step("types", 1)), gate("test", step("test"))];
  const root = gateRepo(t, gates);
  await atTerminal(root, ["gate", "baseline"], ["y"]);
  assert.deepEqual(evidence(root, null, "baseline").detail.failing, ["lint", "types"]);
  const script = join(root, "checks/step.js");
  const failing = readFileSync(script, "utf8");
  const exits = "process.exitCode = Number(code);";
  // lint is put right, and types is not: the same gates, so the baseline still holds.
  writeFileSync(script, failing.replace(exits, 'process.exitCode = name === "lint" ? 0 : Number(code);'));
  const fixed = gateCli(root);
  assert.equal(fixed.status, 0, fixed.stdout);
  assert.match(
    fixed.stdout,
    /^lint passed, so it is out of the baseline now: a failure of it from now on stops the gate\.$/m,
  );
  assert.doesNotMatch(fixed.stdout, /types passed/);
  assert.deepEqual(evidence(root, null, "baseline").detail.failing, ["types"]);
  // types still fails, inside the baseline, and stops nothing.
  const again = gateCli(root);
  assert.equal(again.status, 0, again.stdout);
  assert.deepEqual(evidence(root, null, "baseline").detail.failing, ["types"]);
  // lint fails again, and this time it is a failure.
  writeFileSync(script, failing);
  const broken = gateCli(root);
  assert.equal(broken.status, 1, broken.stdout);
  assert.match(broken.stdout, /^ {2}fail {2}lint +exit 1/m);
  assert.equal(evidence(root, null, "gate").outcome, "fail");
  assert.deepEqual(evidence(root, null, "baseline").detail.failing, ["types"]);
});
