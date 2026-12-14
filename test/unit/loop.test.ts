// S-017: the armed loop's record, and the arithmetic of its limits. The commands that use them are tested in
// test/e2e/loop.test.ts and test/e2e/limits.test.ts.
import assert from "node:assert/strict";
import { test } from "node:test";
import { LOOP_DEFAULTS, type LoopSettings } from "../../src/core/config.ts";
import { applyTransaction, withProject } from "../../src/core/fsx.ts";
import type { CheckRun } from "../../src/core/gates.ts";
import {
  armLoop,
  changedCount,
  countGateRun,
  failureSignature,
  LOOP_PATH,
  type Loop,
  limitReached,
  loopChange,
  readLoop,
} from "../../src/core/loop.ts";
import { exitOf, limitUse, workedOn } from "../../src/core/run.ts";
import { loopAssumptions } from "../../src/core/story.ts";
import { makeRepo, writeFiles } from "../helpers/fixtures.ts";

const hash = (char: string) => `sha256:${char.repeat(64)}`;
const ARMED_AT = "2026-12-11T09:00:00.000Z";
const at = (minutes: number) => Date.parse(ARMED_AT) + minutes * 60_000;
const base = new Map([
  ["a.js", hash("a")],
  ["b.js", hash("b")],
]);
const fresh = (): Loop => armLoop("hitl", { kind: "story", story: "S-001" }, "S-001", base, ARMED_AT);
const settings = (changes: Partial<LoopSettings> = {}): LoopSettings => ({ ...LOOP_DEFAULTS, ...changes });

const run = (output: string, exit = 1): CheckRun => ({
  exit,
  signal: null,
  timedOut: false,
  interrupted: false,
  error: null,
  ms: 10,
  output: Buffer.from(output),
});

test("the record reads back as it was written", (t) => {
  const root = makeRepo("empty", t);
  assert.deepEqual(readLoop(root), { state: "none" });
  const loop: Loop = {
    ...fresh(),
    gateRuns: 3,
    failing: new Map([
      ["lint", 2],
      ["story tests", 1],
    ]),
    lastFailure: hash("f"),
    done: ["S-000"],
    ended: { why: "stall", reason: "lint failed twice.", at: ARMED_AT },
  };
  withProject(root, "test", () => applyTransaction(root, "test", { writes: [loopChange(loop)] }));
  assert.deepEqual(readLoop(root), { state: "armed", loop });
});

test("a record that DOGGO Stack would not have written reads as unreadable, with the reason", (t) => {
  const root = makeRepo("empty", t);
  const written = JSON.parse(loopChange(fresh()).content as string);
  const cases: [Record<string, unknown>, RegExp][] = [
    [{ extra: 1 }, /holds "extra"/],
    [{ mode: "yolo" }, /mode is not hitl or unattended/],
    [{ armedAt: "yesterday" }, /no ISO timestamp for when it was armed/],
    [{ story: "S-1" }, /story is not a story id/],
    [{ goal: { kind: "story", story: "nope" } }, /goal names no story id/],
    [{ goal: { kind: "feature", feature: "Auth" } }, /goal names no feature/],
    [{ goal: { kind: "project" } }, /goal is not a story or a feature/],
    [{ goal: { kind: "story", story: "S-001", extra: 1 } }, /holds "extra"/],
    [{ base: { "a.js": "nope" } }, /base has no hash for a\.js/],
    [{ base: [] }, /base is not a list of files/],
    [{ gateRuns: -1 }, /gate runs is not a whole number/],
    [{ gateRuns: 1.5 }, /gate runs is not a whole number/],
    [{ failing: { Lint: 1 } }, /failing checks name no check/],
    [{ failing: { [`a${"b".repeat(40)}`]: 1 } }, /failing checks name no check/],
    [{ failing: { lint: 0 } }, /count for lint is not a whole number above 0/],
    [{ failing: [] }, /failing checks are not a record/],
    [{ lastFailure: "f" }, /last failure is not a hash/],
    [{ done: ["S-1"] }, /stories Done are not story ids/],
    [{ ended: { why: "boredom", reason: "x", at: ARMED_AT } }, /end names no limit/],
    [{ ended: { why: "minutes", reason: "two\nlines", at: ARMED_AT } }, /end gives no reason on one line/],
    [{ ended: { why: "minutes", reason: "x", at: "now" } }, /end has no ISO timestamp/],
    [{ ended: "yes" }, /end is not a record/],
  ];
  for (const [change, why] of cases) {
    writeFiles(root, { [LOOP_PATH]: JSON.stringify({ ...written, ...change }) });
    const read = readLoop(root);
    assert.equal(read.state, "unreadable", JSON.stringify(change));
    assert.match((read as { why: string }).why, why, JSON.stringify(change));
  }
});

test("the time limit is reached at loop.maxMinutes, and not a minute before", () => {
  assert.equal(limitReached(fresh(), settings({ maxMinutes: 60 }), at(59.9), null), null);
  assert.deepEqual(limitReached(fresh(), settings({ maxMinutes: 60 }), at(60), null), {
    limit: "minutes",
    reason: "The run has gone on for 60 minutes since it was armed, and loop.maxMinutes is 60.",
  });
  assert.match(limitReached(fresh(), settings({ maxMinutes: 1 }), at(1), null)?.reason ?? "", /for 1 minute since/);
});

test("the story limit is reached once as many stories are Done as the run may close", () => {
  const loop = { ...fresh(), done: ["S-001"] };
  assert.equal(limitReached(loop, settings({ maxStoriesPerRun: 2 }), at(0), null), null);
  assert.equal(
    limitReached(loop, settings({ maxStoriesPerRun: 1 }), at(0), null)?.reason,
    "1 story is Done in this run (S-001), and loop.maxStoriesPerRun is 1.",
  );
  const many = { ...fresh(), done: ["S-001", "S-002", "S-003", "S-004", "S-005", "S-006"] };
  assert.match(
    limitReached(many, settings(), at(0), null)?.reason ?? "",
    /\(S-001, S-002, S-003, S-004, S-005 and more\)/,
  );
});

test("fix attempts are counted per check, and the limit is passed only by a failure after the last attempt", () => {
  const two = { ...fresh(), failing: new Map([["lint", 2]]) };
  assert.equal(limitReached(two, settings({ maxFixAttempts: 2 }), at(0), null), null);
  assert.equal(limitReached(two, settings({ maxFixAttempts: 1 }), at(0), null)?.limit, "fix-attempts");
  const one = { ...fresh(), failing: new Map([["lint", 1]]) };
  assert.equal(limitReached(one, settings({ maxFixAttempts: 0 }), at(0), null)?.limit, "fix-attempts");
  assert.equal(limitReached(one, settings({ maxFixAttempts: 1 }), at(0), null), null);
});

test("the gate run limit stops a run that needs another gate run, and not one whose last run passed", () => {
  const used = { ...fresh(), gateRuns: 3 };
  assert.equal(limitReached(used, settings({ maxGateRuns: 3 }), at(0), null), null);
  assert.equal(limitReached(used, settings({ maxGateRuns: 3 }), at(0), null, true)?.limit, "gate-runs");
  assert.equal(
    limitReached({ ...used, lastFailure: hash("f") }, settings({ maxGateRuns: 3 }), at(0), null)?.limit,
    "gate-runs",
  );
  assert.equal(limitReached(used, settings({ maxGateRuns: 4 }), at(0), null, true), null);
});

test("the changed file limit counts files changed, added and removed since the base, and allows the number set", () => {
  const files = new Map([
    ["a.js", hash("1")],
    ["c.js", hash("c")],
  ]);
  assert.equal(changedCount(base, base), 0);
  // a.js changed, b.js removed, c.js added.
  assert.equal(changedCount(base, files), 3);
  assert.equal(limitReached(fresh(), settings({ maxChangedFiles: 3 }), at(0), files), null);
  assert.equal(
    limitReached(fresh(), settings({ maxChangedFiles: 2 }), at(0), files)?.reason,
    "3 files have changed since S-001's part of the run began, and loop.maxChangedFiles is 2.",
  );
  // Without the files now, or between stories, nothing is counted.
  assert.equal(limitReached(fresh(), settings({ maxChangedFiles: 1 }), at(0), null), null);
  assert.equal(limitReached({ ...fresh(), base: null }, settings({ maxChangedFiles: 1 }), at(0), files), null);
});

test("a gate run counts its passes and failures, and sees the same failure twice", () => {
  const signature = failureSignature("lint", run("lint failed: took 12 ms"));
  const first = countGateRun(fresh(), {
    checks: [
      { name: "story tests", result: "pass" },
      { name: "lint", result: "fail" },
      { name: "test", result: "not-run" },
    ],
    failure: signature,
  });
  assert.equal(first.repeated, false);
  assert.equal(first.loop.gateRuns, 1);
  assert.deepEqual([...first.loop.failing], [["lint", 1]]);
  const second = countGateRun(first.loop, {
    checks: [{ name: "lint", result: "fail" }],
    failure: failureSignature("lint", run("lint failed: took 15 ms")),
  });
  assert.equal(second.repeated, true);
  assert.deepEqual([...second.loop.failing], [["lint", 2]]);
  // A check that failed as in the baseline is not the story's failure, and a pass takes a check off the list.
  const third = countGateRun(second.loop, {
    checks: [
      { name: "lint", result: "pass" },
      { name: "test", result: "baseline" },
    ],
    failure: null,
  });
  assert.equal(third.repeated, false);
  assert.deepEqual([...third.loop.failing], []);
  assert.equal(third.loop.lastFailure, null);
  // gate --red is a run, and is not a failure to fix.
  const red = countGateRun(second.loop, null);
  assert.equal(red.repeated, false);
  assert.equal(red.loop.gateRuns, 3);
  assert.deepEqual([...red.loop.failing], [["lint", 2]]);
  assert.equal(red.loop.lastFailure, second.loop.lastFailure);
});

test("a failure's signature is its check, how it ended and its failing lines, with digits left out", () => {
  const same = (a: string, b: string) => failureSignature("lint", run(a)) === failureSignature("lint", run(b));
  assert.ok(same("not ok 1 - fails in 12ms", "not ok 2 - fails in 15ms"));
  assert.ok(!same("not ok 1 - the token is wrong", "not ok 1 - the date is wrong"));
  assert.notEqual(failureSignature("lint", run("x fails")), failureSignature("test", run("x fails")));
  assert.notEqual(
    failureSignature("lint", run("x fails", 1)),
    failureSignature("lint", { ...run("x fails"), timedOut: true }),
  );
  // A run that ended without failing lines is told apart by its last lines.
  assert.ok(!same("crashed here", "crashed there"));
});

// ---------------------------------------------------------------- S-037: the run record

test("S-037 AC-1: a run's end is one of four words: the goal met is Done, a limit of the run Budget, of the story Blocked", () => {
  assert.equal(exitOf("goal"), "Done");
  for (const limit of ["minutes", "stories"] as const) assert.equal(exitOf(limit), "Budget");
  for (const limit of ["gate-runs", "fix-attempts", "stall", "changed-files"] as const)
    assert.equal(exitOf(limit), "Blocked");
});

test("S-037 AC-2: each limit is given with the most one story used of it and what was allowed", () => {
  let loop = fresh();
  loop = countGateRun(loop, { checks: [{ name: "lint", result: "fail" }], failure: hash("1") }).loop;
  loop = countGateRun(loop, { checks: [{ name: "lint", result: "fail" }], failure: hash("2") }).loop;
  loop = countGateRun(loop, { checks: [{ name: "lint", result: "pass" }], failure: null }).loop;
  assert.deepEqual(loop.most, { gateRuns: 3, fixAttempts: 1, changedFiles: 0 });
  // The story is Done and the run moves on: what it counts for a story starts again, and the most it used stays.
  const next = { ...loop, done: ["S-001"], story: "S-002", gateRuns: 1, failing: new Map(), base };
  const files = new Map([...base, ["c.js", hash("c")]]);
  assert.deepEqual(limitUse(next, settings(), at(25), files), [
    { setting: "loop.maxMinutes", used: 25, allowed: LOOP_DEFAULTS.maxMinutes },
    { setting: "loop.maxStoriesPerRun", used: 1, allowed: LOOP_DEFAULTS.maxStoriesPerRun },
    { setting: "loop.maxGateRuns", used: 3, allowed: LOOP_DEFAULTS.maxGateRuns },
    { setting: "loop.maxFixAttempts", used: 1, allowed: LOOP_DEFAULTS.maxFixAttempts },
    { setting: "loop.maxChangedFiles", used: 1, allowed: LOOP_DEFAULTS.maxChangedFiles },
  ]);
  assert.deepEqual(workedOn(next), ["S-001", "S-002"]);
  assert.deepEqual(workedOn({ ...next, story: null }), ["S-001"]);
});

test("S-037: a loop's record written before the run counted its use reads as having used nothing yet", (t) => {
  const root = makeRepo("empty", t);
  const record = JSON.parse(loopChange(fresh()).content as string);
  delete record.most;
  writeFiles(root, { [LOOP_PATH]: JSON.stringify(record) });
  const read = readLoop(root);
  assert.equal(read.state, "armed");
  assert.deepEqual(read.state === "armed" && read.loop.most, { gateRuns: 0, fixAttempts: 0, changedFiles: 0 });
});

const notes = (...lines: string[]) =>
  ["# S-001: A story", "", "## Story", "Loop assumptions: not these", "", "## Notes", ...lines].join("\n");

test("S-037 AC-3: the assumptions are read from the Loop assumptions in a story's notes", () => {
  // Under a heading, every item of the list after it.
  assert.deepEqual(
    loopAssumptions(
      notes(
        "- Milestone M3b.",
        "",
        "### Loop assumptions",
        "- Took the default port.",
        "",
        "* Kept the old name.",
        "",
        "Then text.",
      ),
    ),
    ["Took the default port.", "Kept the old name."],
  );
  // Under a list item, the items nested under it, and the text after the label.
  assert.deepEqual(
    loopAssumptions(
      notes(
        "- Milestone M3b.",
        "- **Loop assumptions:** Took the default port.",
        "  - Kept the old name.",
        "    1. Wrote the test first.",
        "- Built on 2026-12-11.",
      ),
    ),
    ["Took the default port.", "Kept the old name.", "Wrote the test first."],
  );
  // The list ends at the next section or the record, and a story without the label has none.
  assert.deepEqual(
    loopAssumptions(notes("Loop assumptions:", "- One.", "<!-- doggo-stack:record:start -->", "- Not one.")),
    ["One."],
  );
  assert.deepEqual(loopAssumptions(notes("- The run took Loop assumptions as it went.")), []);
  assert.deepEqual(loopAssumptions("# S-001\n\nLoop assumptions:\n- Outside the notes."), []);
});
