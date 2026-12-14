// S-015: `story done` writes Done only when the evidence on the current content says so, and names every reason it
// cannot. `story verify` maps test criteria to tests, `story signoff` has a person sign off the manual ones in a
// terminal, and `story review` records a review.
import assert from "node:assert/strict";
import { existsSync, readFileSync, rmSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { today } from "../../src/core/clock.ts";
import { takeFingerprint } from "../../src/core/fingerprint.ts";
import { parseStory, RECORD_END, RECORD_NOTICE, RECORD_START } from "../../src/core/story.ts";
import { runCli } from "../helpers/cli.ts";
import {
  CODE,
  code,
  done,
  reasons,
  startedProject,
  steps,
  TEST_FILE,
  takeSteps,
  testSource,
} from "../helpers/closing.ts";
import { writeFiles } from "../helpers/fixtures.ts";
import { evidence, gateCli } from "../helpers/gates.ts";
import { read } from "../helpers/install.ts";
import { firstDifference, snapshot } from "../helpers/snapshot.ts";
import { storyPath } from "../helpers/stories.ts";
import { atTerminal } from "../helpers/terminal.ts";

const status = (root: string) => parseStory(read(root, storyPath()), storyPath()).status;

// Done is refused, and nothing changes: not the story file, not the local state.
function refused(root: string, ...expected: RegExp[]): string[] {
  const before = snapshot(root);
  const result = done(root);
  assert.equal(result.status, 1, result.stdout);
  assert.match(result.stderr, /^doggo-stack story done: S-001 cannot be Done yet\.\n/);
  const said = reasons(result);
  for (const pattern of expected)
    assert.ok(
      said.some((line) => pattern.test(line)),
      `no reason matches ${pattern}:\n${said.join("\n")}`,
    );
  assert.equal(firstDifference(before, snapshot(root)), null);
  assert.equal(status(root), "Approved");
  return said;
}

function allowed(root: string): void {
  const result = done(root);
  assert.equal(result.status, 0, result.stderr);
  assert.equal(
    result.stdout,
    [
      "S-001 is Done: verified on the current content, as its record says.",
      `${storyPath()} now holds the record. Commit it with the work.`,
      "",
    ].join("\n"),
  );
  assert.equal(status(root), "Done");
}

// ---------------------------------------------------------------- AC-1

test("AC-1: with every step taken, Done is written", async (t) => {
  const root = await startedProject(t);
  await takeSteps(root);
  allowed(root);
});

test("AC-1: the gate not run is refused, then allowed once it runs", async (t) => {
  const root = await startedProject(t);
  await takeSteps(root, ["gate"]);
  const said = refused(
    root,
    /^The gate was not run for S-001\. Run "node \.doggo-stack\/bin\/doggo-stack\.mjs gate"\.$/,
  );
  assert.equal(said.length, 1, said.join("\n"));
  steps.gate(root);
  allowed(root);
});

test("AC-1: a failed gate is refused, then allowed once it passes", async (t) => {
  const root = await startedProject(t);
  await takeSteps(root);
  // The code breaks, and the gate fails on it.
  writeFiles(root, { [CODE]: code(false) });
  assert.equal(runCli(root, ["gate"]).status, 1);
  refused(
    root,
    /^The gate failed: story tests\. Fix the cause, then run "node \.doggo-stack\/bin\/doggo-stack\.mjs gate"\.$/,
  );
  // Fixed: the code is what the review and the sign off saw, and the gate passes on it.
  writeFiles(root, { [CODE]: code(true) });
  steps.gate(root);
  allowed(root);
});

test("AC-1: code changed after the gate is refused, then allowed once the gate runs on it", async (t) => {
  const root = await startedProject(t);
  await takeSteps(root);
  writeFiles(root, { [CODE]: `${code(true)}// tidied\n` });
  const said = refused(
    root,
    /^The gate's result is out of date: the code changed after it ran\. Run "node \.doggo-stack\/bin\/doggo-stack\.mjs gate"\.$/,
  );
  // What a person and a reviewer saw is out of date as well.
  assert.ok(said.some((line) => /^The review is out of date: the code changed after it\./.test(line)));
  assert.ok(
    said.some((line) => /A sign off was given, and the code changed after it, so it no longer counts\./.test(line)),
  );
  steps.gate(root);
  steps.review(root);
  assert.equal((await steps.signoff(root)).status, 0);
  allowed(root);
});

test("AC-1: criteria changed after approval are refused, then allowed once they are as approved", async (t) => {
  const root = await startedProject(t);
  await takeSteps(root);
  const approved = read(root, storyPath());
  writeFiles(root, { [storyPath()]: approved.replace("Signing in works", "Signing in works, mostly") });
  const result = done(root);
  assert.equal(result.status, 1);
  assert.match(
    result.stderr,
    /S-001's approval is out of date: its criteria, their kinds or its type changed after it was approved on \d{4}-\d\d-\d\d\. Approve it in a terminal/,
  );
  writeFiles(root, { [storyPath()]: approved });
  allowed(root);
});

test("AC-1: a criterion with no resolution is refused, then allowed once it has one", async (t) => {
  const root = await startedProject(t);
  await takeSteps(root, ["verify", "signoff"]);
  refused(
    root,
    /^AC-1 has no test named for it\. Map each to one of S-001's tests with "node \.doggo-stack\/bin\/doggo-stack\.mjs story verify S-001 AC-1:<test file>"\.$/,
    /^AC-2 is not signed off\. A person signs off in a terminal with "node \.doggo-stack\/bin\/doggo-stack\.mjs story signoff S-001"\.$/,
  );
  steps.verify(root);
  refused(root, /^AC-2 is not signed off\./);
  assert.equal((await steps.signoff(root)).status, 0);
  allowed(root);
});

test("AC-1: a story never started, a blocked one, a Draft and one Done already are each answered", async (t) => {
  const root = await startedProject(t);
  await takeSteps(root);
  assert.equal(runCli(root, ["story", "block", "S-001", "--reason", "Wait.", "--do", "Look."]).status, 0);
  assert.match(done(root).stderr, /S-001 is blocked: Wait\. What to do: Look\./);
  assert.equal((await atTerminal(root, ["story", "unblock", "S-001"], ["y"])).status, 0);
  allowed(root);
  const again = done(root);
  assert.equal(again.status, 0);
  assert.equal(again.stdout, "S-001 is Done already. Nothing to do.\n");

  const fresh = await startedProject(t);
  rmSync(join(fresh, ".doggo-stack/local/checkpoints/S-001.json"));
  assert.match(done(fresh).stderr, /S-001 is not started, so there is no start to compare its changes with\./);
  writeFiles(fresh, { [storyPath()]: read(fresh, storyPath()).replace("status: Approved", "status: Draft") });
  assert.match(done(fresh).stderr, /S-001 is in Draft, and only an approved story can be Done\./);
});

// ---------------------------------------------------------------- AC-2

test("AC-2: evidence recorded under gate settings that are not approved cannot close the story", async (t) => {
  const root = await startedProject(t);
  const approvals = read(root, ".doggo-stack/approvals.json");
  // The approval of the gates is taken away, and every step is taken on that content.
  rmSync(join(root, ".doggo-stack/approvals.json"));
  await takeSteps(root, ["signoff"]);
  // Taking it away is a change to a file of DOGGO Stack's, which the person confirms with the sign off.
  assert.equal((await steps.signoff(root, ["y", "y"])).status, 0);
  refused(root, /^The gate ran with settings that are not approved, so its result cannot close a story\. Approve them/);
  // Approved again, as they were: the content is what it was at the start, and the steps are taken on it.
  writeFiles(root, { ".doggo-stack/approvals.json": approvals });
  steps.gate(root);
  steps.review(root);
  assert.equal((await steps.signoff(root)).status, 0);
  allowed(root);
});

// ---------------------------------------------------------------- AC-3

test("AC-3: verify maps each test criterion to one of the story's tests, and records it", async (t) => {
  const root = await startedProject(t);
  steps.red(root);
  const result = steps.verify(root);
  assert.equal(result.stdout, `Mapped each test criterion of S-001 to a test:\n  AC-1  ${TEST_FILE}\n`);
  const record = evidence(root, "S-001", "verify");
  assert.deepEqual(record.detail, { map: { "AC-1": TEST_FILE } });
});

test("AC-3: a file that is not the story's, is not there, or was not seen failing is refused", async (t) => {
  const root = await startedProject(t, {
    fields: [`tests: [${TEST_FILE}, test/later.test.js, test/gone.test.js]`],
  });
  const verify = (...pairs: string[]) => runCli(root, ["story", "verify", "S-001", ...pairs]);
  // Before red is seen, no test of a feature can be mapped.
  writeFiles(root, { [TEST_FILE]: testSource });
  assert.match(verify(`AC-1=${TEST_FILE}`).stderr, /red has not been seen for S-001 with its criteria and gates/);
  writeFiles(root, { "test/later.test.js": testSource, "test/gone.test.js": testSource });
  assert.equal(runCli(root, ["gate", "--red"]).status, 0);
  rmSync(join(root, "test/gone.test.js"));
  const cases: [string[], RegExp][] = [
    [["AC-1=test/greet.test.js"], /test\/greet\.test\.js, named for AC-1, is not one of S-001's tests\./],
    [["AC-1=test/gone.test.js"], /test\/gone\.test\.js, named for AC-1, does not exist\./],
    [["AC-2=x.js", `AC-1=${TEST_FILE}`], /AC-2 is manual, so no test shows it\./],
    [["AC-9=x.js"], /S-001 has no criterion AC-9\./],
  ];
  for (const [pairs, message] of cases) {
    const result = verify(...pairs);
    assert.equal(result.status, 1, pairs.join(" "));
    assert.match(result.stderr, message);
  }
  // A test added after red was seen never failed, so it shows nothing.
  writeFiles(root, { "test/new.test.js": testSource });
  writeFiles(root, {
    [storyPath()]: read(root, storyPath()).replace("test/gone.test.js]", "test/gone.test.js, test/new.test.js]"),
  });
  assert.match(
    verify("AC-1=test/new.test.js").stderr,
    /test\/new\.test\.js, named for AC-1, was not among the tests seen failing\./,
  );
  assert.equal(verify("AC-1=test/later.test.js").status, 0);
});

test("AC-3: usage errors name the form a pair takes", async (t) => {
  const root = await startedProject(t);
  for (const [args, message] of [
    [
      [],
      /name a test for each test criterion, for example: node \.doggo-stack\/bin\/doggo-stack\.mjs story verify S-001 AC-1:test\/sign-in\.test\.ts/,
    ],
    [["AC-1"], /"AC-1" is not a criterion and a test file, such as AC-1:test\/sign-in\.test\.ts\./],
    [["AC-1=a.js", "AC-1=b.js"], /AC-1 is given twice\./],
  ] as const) {
    const result = runCli(root, ["story", "verify", "S-001", ...args]);
    assert.equal(result.status, 2, args.join(" "));
    assert.match(result.stderr, message);
  }
});

test("AC-3: a refactor needs no red, and maps its tests all the same", async (t) => {
  const root = await startedProject(t, { type: "refactor" });
  writeFiles(root, { [TEST_FILE]: testSource });
  steps.green(root);
  steps.gate(root);
  steps.verify(root);
  steps.review(root);
  assert.equal((await steps.signoff(root)).status, 0);
  allowed(root);
});

test("AC-3: a feature cannot reach Done without red, and a red seen once is kept", async (t) => {
  const root = await startedProject(t);
  writeFiles(root, { [TEST_FILE]: testSource });
  steps.green(root);
  // The tests were written with the code, so they never fail.
  assert.equal(runCli(root, ["gate", "--red"]).status, 1);
  assert.match(
    runCli(root, ["story", "verify", "S-001", `AC-1=${TEST_FILE}`]).stderr,
    /red has not been seen for S-001 with its criteria and gates as they are now/,
  );
  // A record of red not seen is not kept as if it were red.
  const second = runCli(root, ["gate", "--red"]);
  assert.equal(second.status, 1);
  assert.doesNotMatch(second.stdout, /that record is kept/);
  assert.match(second.stdout, /^Red not seen for S-001/m);
  steps.gate(root);
  steps.review(root);
  assert.equal((await steps.signoff(root)).status, 0);
  refused(root, /^Red was not seen for S-001: its tests did not fail\. A feature must show its tests failing/);

  // Seen once, before the code, red stays seen when the tests pass later.
  const other = await startedProject(t);
  steps.red(other);
  steps.green(other);
  const again = runCli(other, ["gate", "--red"]);
  assert.equal(again.status, 0, again.stderr);
  assert.match(
    again.stdout,
    /^Red was seen for S-001 on \S+, and that record is kept\. Its tests pass now, which is green\.\n$/,
  );
  assert.equal(evidence(other, "S-001", "red").outcome, "pass");
});

test("AC-3: a red kept from before only counts as green when the tests pass", async (t) => {
  const root = await startedProject(t);
  steps.red(root);
  // The code now hangs, so the run stops at its time limit: red is still kept, and the run is not green.
  writeFiles(root, { [CODE]: "while (true) {}\n" });
  const hung = gateCli(root, ["--red"], { DOGGO_STACK_TEST_MINUTE_MS: "400" });
  assert.equal(hung.status, 1, hung.stdout);
  assert.match(hung.stdout, /^Red was seen for S-001 on \S+, and that record is kept\. Its tests stopped at/m);
  assert.equal(evidence(root, "S-001", "red").outcome, "pass");
});

test("AC-3: red seen before the criteria changed counts for nothing, even once they are approved again", async (t) => {
  const root = await startedProject(t);
  steps.red(root);
  steps.green(root);
  writeFiles(root, {
    [storyPath()]: read(root, storyPath()).replace("Signing in works", "Signing in works, with a password"),
  });
  const approved = await atTerminal(root, ["story", "approve", "S-001"], ["y"]);
  assert.equal(approved.status, 0, approved.stderr);
  const verify = runCli(root, ["story", "verify", "S-001", `AC-1=${TEST_FILE}`]);
  assert.equal(verify.status, 1);
  assert.match(verify.stderr, /red has not been seen for S-001 with its criteria and gates as they are now/);
  refused(root, /^Red is out of date: the criteria changed after it was seen\./);
  // The tests pass now, and the red before the change is not kept for the new criteria.
  const again = runCli(root, ["gate", "--red"]);
  assert.equal(again.status, 1);
  assert.doesNotMatch(again.stdout, /that record is kept/);
  assert.equal(evidence(root, "S-001", "red").outcome, "fail");
});

test("AC-3: every test criterion is named in one call", async (t) => {
  const root = await startedProject(t, {
    criteria: [
      ["AC-1", "Signing in works", "test"],
      ["AC-2", "Signing out works", "test"],
    ],
  });
  steps.red(root);
  const partial = runCli(root, ["story", "verify", "S-001", `AC-1=${TEST_FILE}`]);
  assert.equal(partial.status, 1);
  assert.match(partial.stderr, /AC-2 has no test named\. Name a test for every test criterion of S-001 in one call\./);
  const whole = runCli(root, ["story", "verify", "S-001", `AC-1=${TEST_FILE}`, `AC-2=${TEST_FILE}`]);
  assert.equal(whole.status, 0, whole.stderr);
  // S-032: the agent is shown ":", since Claude Code asks before a command with a word such as AC-1=x. Both are taken.
  const colons = runCli(root, ["story", "verify", "S-001", `AC-1:${TEST_FILE}`, `AC-2=${TEST_FILE}`]);
  assert.equal(colons.status, 0, colons.stderr);
});

test("AC-1: a test file added to the story after the gate ran is refused, then allowed once the gate runs it", async (t) => {
  const root = await startedProject(t);
  writeFiles(root, { "test/sign-out.test.js": testSource });
  await takeSteps(root);
  writeFiles(root, {
    [storyPath()]: read(root, storyPath()).replace(
      `tests: [${TEST_FILE}]`,
      `tests: [${TEST_FILE}, test/sign-out.test.js]`,
    ),
  });
  refused(
    root,
    /^The gate did not run test\/sign-out\.test\.js, which S-001 lists now\. Run "node \.doggo-stack\/bin\/doggo-stack\.mjs gate"\.$/,
  );
  steps.gate(root);
  allowed(root);
});

test("AC-1: Done reads every file, so a cache that hides a change cannot close the story", async (t) => {
  const root = await startedProject(t);
  await takeSteps(root);
  const before = takeFingerprint(root).files.get(CODE);
  writeFiles(root, { [CODE]: `${code(true)}// changed after the gate\n` });
  // A cache that trusts the new file, with the hash of the old one, as a hand edit could make it.
  const cache = JSON.parse(String(takeFingerprint(root, { now: Date.now() + 10_000 }).cache.content));
  cache.files[CODE][1] = before;
  writeFiles(root, { ".doggo-stack/local/fingerprint.json": `${JSON.stringify(cache)}\n` });
  assert.equal(takeFingerprint(root).fingerprint, evidence(root, "S-001", "gate").bindings.fingerprint);
  refused(root, /^The gate's result is out of date: the code changed after it ran\./);
});

test("AC-3: each record is written with the fingerprint's cache", async (t) => {
  const root = await startedProject(t);
  steps.red(root);
  const cache = join(root, ".doggo-stack/local/fingerprint.json");
  for (const command of [() => steps.verify(root), () => steps.review(root)]) {
    rmSync(cache);
    command();
    assert.equal(existsSync(cache), true);
  }
});

// ---------------------------------------------------------------- AC-4

test("AC-4: without a terminal, sign off is refused and nothing is recorded", async (t) => {
  const root = await startedProject(t);
  await takeSteps(root, ["signoff"]);
  const before = snapshot(root);
  const result = runCli(root, ["story", "signoff", "S-001", "--note", "AC-2=Read it"], { input: "y\n" });
  assert.equal(result.status, 1);
  assert.equal(
    result.stderr,
    'doggo-stack story signoff: signing off a story needs a person at a terminal, and this is not one. Nothing was changed. Run "node .doggo-stack/bin/doggo-stack.mjs story signoff S-001" yourself, in a terminal.\n',
  );
  assert.equal(firstDifference(before, snapshot(root)), null);
});

test("AC-4: a person signs off each manual criterion, with a note and the evidence the agent gathered", async (t) => {
  const root = await startedProject(t, {
    criteria: [
      ["AC-1", "Signing in works", "test"],
      ["AC-2", "The page reads well", "manual"],
      ["AC-3", "It looks right on a phone", "manual"],
    ],
  });
  await takeSteps(root, ["signoff"]);
  writeFiles(root, { "shots/phone.png": "png" });
  steps.gate(root);
  steps.review(root);
  const result = await atTerminal(
    root,
    ["story", "signoff", "S-001", "--evidence", "AC-3=shots/phone.png", "--note", "AC-3=Checked on a phone"],
    ["Read the page twice", "y", "y"],
  );
  assert.equal(result.status, 0, result.stderr);
  assert.deepEqual(result.asked, ["  What did you check? ", "  Sign off AC-2? [y/N] ", "  Sign off AC-3? [y/N] "]);
  assert.equal(
    result.stdout,
    [
      "",
      "AC-2  The page reads well",
      "",
      "AC-3  It looks right on a phone",
      "  Evidence the agent gathered: shots/phone.png",
      "  Note: Checked on a phone",
      "",
      "Signed off AC-2 and AC-3 on the current content.",
    ].join("\n"),
  );
  assert.deepEqual(evidence(root, "S-001", "signoff").detail, {
    criteria: {
      "AC-2": { note: "Read the page twice", evidence: [] },
      "AC-3": { note: "Checked on a phone", evidence: ["shots/phone.png"] },
    },
    protected: [],
  });
  allowed(root);
  const record = read(root, storyPath());
  assert.match(record, /\| AC-3 \| manual \| signed off: Checked on a phone \(evidence: shots\/phone\.png\) \|/);
});

test("AC-4: a criterion with no note, or not confirmed, is not signed off", async (t) => {
  const root = await startedProject(t);
  await takeSteps(root, ["signoff"]);
  const noNote = await atTerminal(root, ["story", "signoff", "S-001"], [""]);
  assert.equal(noNote.status, 1);
  assert.match(noNote.stdout, /AC-2 is not signed off: a sign off needs a note of what was checked/);
  assert.match(noNote.stdout, /\nNothing was signed off\.$/);
  const declined = await steps.signoff(root, ["n"]);
  assert.equal(declined.status, 1);
  refused(root, /^AC-2 is not signed off\./);
});

test("AC-4: files changed while the sign off is on screen mean nothing is recorded", async (t) => {
  const root = await startedProject(t);
  await takeSteps(root, ["signoff"]);
  const result = await steps.signoff(root, [
    () => {
      writeFiles(root, { [CODE]: `${code(true)}// later\n` });
      return "y";
    },
  ]);
  assert.equal(result.status, 1);
  assert.match(result.stderr, /files changed while the sign off was on screen\. Nothing was recorded\./);

  // The story file is not part of the content, so its criteria are checked on their own.
  const criteria = await steps.signoff(root, [
    () => {
      writeFiles(root, { [storyPath()]: read(root, storyPath()).replace("The page reads well", "The page reads") });
      return "y";
    },
  ]);
  assert.equal(criteria.status, 1);
  assert.match(criteria.stderr, /files changed while the sign off was on screen\. Nothing was recorded\./);
  assert.equal(existsSync(join(root, ".doggo-stack/local/evidence/S-001/signoff.json")), false);
});

test("AC-4: evidence must be there, and a note or evidence must name a manual criterion", async (t) => {
  const root = await startedProject(t);
  const signoff = (...args: string[]) => atTerminal(root, ["story", "signoff", "S-001", ...args], ["y"]);
  assert.match(
    (await signoff("--evidence", "AC-2=shots/none.png")).stderr,
    /shots\/none\.png, the evidence for AC-2, does not exist\./,
  );
  assert.match((await signoff("--note", "AC-1=Looked")).stderr, /AC-1 is a test criterion\. A test shows it/);
  assert.match((await signoff("--note", "AC-9=Looked")).stderr, /S-001 has no criterion AC-9\./);
  const long = await signoff("--note", `AC-2=${"x".repeat(501)}`);
  assert.equal(long.status, 2);
  assert.match(long.stderr, /the note for AC-2 .*500/);
  assert.match(
    (await signoff("--evidence", "AC-2=../outside.png")).stderr,
    /the evidence "\.\.\/outside\.png" cannot be used/,
  );
});

test("AC-4: a story with no manual criterion and nothing protected changed needs no sign off", async (t) => {
  const root = await startedProject(t, { criteria: [["AC-1", "Signing in works", "test"]] });
  await takeSteps(root, ["signoff"]);
  const result = await atTerminal(root, ["story", "signoff", "S-001"], []);
  assert.equal(result.status, 0);
  assert.deepEqual(result.asked, []);
  assert.equal(
    result.stdout,
    "S-001 has no manual criterion and changed nothing protected, so there is nothing to sign off.",
  );
  allowed(root);
});

// ---------------------------------------------------------------- AC-6

test("AC-6: no review, or a stale one, is refused", async (t) => {
  const root = await startedProject(t);
  await takeSteps(root, ["review"]);
  refused(
    root,
    /^No review of S-001 is recorded\. Record a review of the current code with "node \.doggo-stack\/bin\/doggo-stack\.mjs story review S-001 <findings>", where <findings> is --finding "<severity>: <what>" for each one, or --clean for none\.$/,
  );
  steps.review(root);
  allowed(root);
});

test("AC-6: an open critical or high finding stops Done, and a later review of fixed code clears it", async (t) => {
  const root = await startedProject(t);
  await takeSteps(root, ["review"]);
  const result = steps.review(root, "high: the token is logged", "low: a name could be clearer");
  assert.equal(
    result.stdout,
    "Recorded a review of S-001 on the current content: 1 high, 1 low.\nA finding at critical or high stops Done. Fix it, run the gate, and record a review of the new code.\n",
  );
  refused(
    root,
    /^The review has 1 open finding at critical or high: the token is logged Fix it, run the gate, and record a new review\.$/,
  );
  // Fixed, gated, reviewed and signed off again on the new content.
  writeFiles(root, { [CODE]: `${code(true)}// no token in the log\n` });
  steps.gate(root);
  steps.review(root, "low: a name could be clearer");
  assert.equal((await steps.signoff(root)).status, 0);
  allowed(root);
  assert.match(read(root, storyPath()), /^Review: no open finding at critical or high, and 1 lower\.$/m);
});

test("AC-6: a review needs a severity on each finding, or --clean", async (t) => {
  const root = await startedProject(t);
  for (const [args, message] of [
    [[], /say what the review found: --finding "high: what is wrong" for each finding, or --clean/],
    [["--clean", "--finding", "low: x"], /give --clean or --finding, not both\./],
    [
      ["--finding", "the token is logged"],
      /"the token is logged" does not start with a severity\. Start each finding with critical, high, medium, low/,
    ],
    [["--finding", "urgent: x"], /does not start with a severity/],
    [["--finding", "high: "], /a finding is empty\./],
    [["--clean=yes"], /--clean takes no value\./],
  ] as const) {
    const result = runCli(root, ["story", "review", "S-001", ...args]);
    assert.equal(result.status, 2, args.join(" "));
    assert.match(result.stderr, message);
  }
  const mixed = runCli(root, ["story", "review", "S-001", "--finding", "HIGH : shouting"]);
  assert.equal(mixed.status, 0, mixed.stderr);
  assert.deepEqual(evidence(root, "S-001", "review").detail, { findings: [{ severity: "high", text: "shouting" }] });
});

// ---------------------------------------------------------------- AC-7

test("AC-7: Done writes the record block and the status, and nothing else in the file", async (t) => {
  const root = await startedProject(t);
  await takeSteps(root);
  const before = read(root, storyPath());
  allowed(root);
  const after = read(root, storyPath());
  const gate = evidence(root, "S-001", "gate");
  const record = [
    `Done on ${today()}. Verified on the content with fingerprint ${gate.bindings.fingerprint}.`,
    "",
    "| Check | Result | Exit | Time |",
    "|---|---|---|---|",
    ...(gate.detail.checks as { name: string; ms: number }[]).map(
      (check) => `| ${check.name} | pass | 0 | ${(check.ms / 1000).toFixed(1)}s |`,
    ),
    "",
    "| Criterion | Kind | Result |",
    "|---|---|---|",
    `| AC-1 | test | ${TEST_FILE}, in a run seen failing, then in one that passed |`,
    "| AC-2 | manual | signed off: Read the page on a phone |",
    "",
    "Review: no open finding at critical or high.",
  ].join("\n");
  const expected = before
    .replace("status: Approved\n", "status: Done\n")
    .concat(`\n${RECORD_START}\n${RECORD_NOTICE}\n${record}\n${RECORD_END}\n`);
  assert.equal(after, expected);
  assert.equal(parseStory(after, storyPath()).record, record);
  // The story file is outside the fingerprint, so writing Done leaves the evidence current.
  assert.equal(readFileSync(join(root, CODE), "utf8"), code(true));
});
