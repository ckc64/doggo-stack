// S-016: the router's table of cases, written from DOGGO Stack's own design (AC-2). Each row is a state of the
// files and the one action `next` must give for it. Every action the router can return has a row, and so does each
// rule that puts one action before another. The rows are run in both modes.
import assert from "node:assert/strict";
import { test } from "node:test";
import type { DoneInput } from "../../src/core/closing.ts";
import type { RunMode } from "../../src/core/config.ts";
import type { EndName } from "../../src/core/loop.ts";
import {
  ACTIONS,
  type ActionName,
  type Goal,
  type RouterState,
  route,
  type StoryState,
  WHO,
  type Who,
} from "../../src/core/router.ts";
import type { Story } from "../../src/core/story.ts";
import { BINDINGS, current, readyInput, stale, storyOf } from "../helpers/verdict.ts";

const APPROVAL = { spec: BINDINGS.spec, gates: BINDINGS.gates, date: "2026-12-11" };
const BLOCKER = { reason: "The fix did not work twice.", do: "Read the log and decide.", at: "2026-12-11T09:00:00Z" };

interface Entry {
  approval?: "current" | "stale" | "none";
  blocked?: boolean;
}

function entry(story: Story, options: Entry = {}): StoryState {
  const kind = options.approval ?? (story.status === "Draft" ? "none" : "current");
  const approval =
    kind === "current"
      ? { state: "current" as const, approval: APPROVAL }
      : kind === "stale"
        ? { state: "stale" as const, approval: APPROVAL, changed: ["spec" as const] }
        : { state: "none" as const };
  return { story, approval, blocker: options.blocked ? BLOCKER : null };
}

const s = (id: string, fields: Partial<Story> = {}, options: Entry = {}) => entry(storyOf(id, fields), options);

function state(stories: StoryState[], extra: Partial<RouterState> = {}): RouterState {
  return {
    interrupted: null,
    loop: { state: "none" },
    broken: null,
    damaged: null,
    stories,
    gates: { count: 2, approved: true },
    started: null,
    fixesLeft: null,
    unguarded: null,
    commit: null,
    ...extra,
  };
}

// S-001 started, with Done's evidence as `change` leaves it.
function started(change: (input: DoneInput) => void = () => {}, fields: Partial<Story> = {}, options: Entry = {}) {
  const story = storyOf("S-001", fields);
  return state([entry(story, options), s("S-002")], {
    started: { id: "S-001", done: readyInput(change, story) },
  });
}

interface Case {
  name: string;
  state: RouterState;
  goal?: Goal;
  expect: { action: ActionName; story: string | null; reason?: RegExp };
}

const FEATURE = (feature: string): Goal => ({ kind: "feature", feature });

// A loop armed on S-001 (S-017), its run stopped for the reason given, or going on.
const armed = (stopped: LoopStopped | null = null): RouterState["loop"] => ({
  state: "armed",
  mode: "hitl",
  goal: { kind: "story", story: "S-001" },
  story: "S-001",
  stopped,
});
type LoopStopped = { why: EndName; reason: string };
const TIME_UP: LoopStopped = { why: "minutes", reason: "The run has gone on for 61 minutes since it was armed." };
const UNREADABLE: RouterState["loop"] = { state: "unreadable", why: "it is not valid JSON" };

const CASES: Case[] = [
  // ---- what comes before any story
  {
    name: "an interrupted command is put right before anything else",
    state: state([], { interrupted: "story done" }),
    expect: { action: "recover", story: null, reason: /story done, was interrupted/ },
  },
  // ---- the armed loop (S-017)
  {
    name: "an interrupted command is put right before the loop's record is read",
    state: state([], { interrupted: "gate", loop: UNREADABLE }),
    expect: { action: "recover", story: null },
  },
  {
    name: "a loop's record that cannot be read is for a person, since its limits cannot be counted",
    state: { ...started(), broken: { path: "docs/stories/S-003-x.md", why: "bad" }, loop: UNREADABLE },
    expect: { action: "repair", story: null, reason: /loop's record, .*cannot be read \(it is not valid JSON\)/ },
  },
  {
    name: "a run that has reached a limit stops, before anything else is put right or worked on",
    state: { ...started(), broken: { path: "docs/stories/S-003-x.md", why: "bad" }, loop: armed(TIME_UP) },
    expect: { action: "stop", story: "S-001", reason: /^The loop's run has reached a limit\. The run has gone on/ },
  },
  {
    name: "a run that ended with its goal met is finished",
    state: state([s("S-001", { status: "Done" }), s("S-002")], {
      loop: armed({ why: "goal", reason: "The goal is met: the story S-001 is Done." }),
    }),
    expect: { action: "finished", story: null, reason: /^The goal is met/ },
  },
  {
    name: "an unattended run with the commit authorisation commits the story it closed, before its end (S-040)",
    state: state([s("S-001", { status: "Done" }), s("S-002")], {
      loop: {
        state: "armed",
        mode: "unattended",
        goal: { kind: "story", story: "S-001" },
        story: null,
        stopped: { why: "goal", reason: "The goal is met." },
      },
      commit: { story: "S-001", title: "Reset a password", failed: null },
    }),
    expect: { action: "commit", story: "S-001", reason: /^S-001 is Done, and the commit authorisation, / },
  },
  {
    name: "a run that ended for a commit a person makes stops (S-040)",
    state: state([s("S-001", { status: "Done" }), s("S-002")], {
      loop: armed({ why: "commit", reason: "S-001 is Done, and its work is not committed." }),
    }),
    expect: { action: "stop", story: "S-001", reason: /^S-001 is Done, and its work is not committed\.$/ },
  },
  {
    name: "an armed run that has reached no limit goes on with its story",
    state: { ...started(), loop: armed() },
    expect: { action: "done", story: "S-001" },
  },
  // ---- story files and local state
  {
    name: "a story file that does not read comes before the started story",
    state: { ...started(), broken: { path: "docs/stories/S-003-x.md", why: "docs/stories/S-003-x.md:4: bad" } },
    expect: { action: "fix-story", story: "S-003", reason: /:4: bad/ },
  },
  {
    name: "local state that cannot be read is for a person",
    state: state([s("S-001")], { damaged: "the checkpoint of S-001 cannot be read (it is not JSON)." }),
    expect: { action: "repair", story: null, reason: /^The checkpoint of S-001 cannot be read/ },
  },
  {
    name: "with no stories at all, the agent plans (AC-7)",
    state: state([], { gates: { count: 0, approved: false } }),
    expect: { action: "plan", story: null, reason: /no stories yet/ },
  },
  {
    name: "with every story Done, the agent plans the next ones",
    state: state([s("S-001", { status: "Done" })]),
    expect: { action: "plan", story: null, reason: /Every story is Done/ },
  },
  {
    name: "with no gates, they are added before any story starts",
    state: state([s("S-001")], { gates: { count: 0, approved: false } }),
    expect: { action: "add-gates", story: null },
  },
  {
    name: "gates that are not approved are approved before any story starts",
    state: state([s("S-001")], { gates: { count: 2, approved: false } }),
    expect: { action: "approve-gates", story: null },
  },
  // ---- the next story (AC-3)
  {
    name: "an approved story with nothing before it starts",
    state: state([s("S-001")]),
    expect: { action: "start", story: "S-001" },
  },
  {
    name: "the lowest priority number starts first",
    state: state([s("S-001", { priority: 2 }), s("S-002", { priority: 1 })]),
    expect: { action: "start", story: "S-002" },
  },
  {
    name: "with the same priority, the lowest id starts first, by number",
    state: state([s("S-1000", { priority: 1 }), s("S-999", { priority: 1 })]),
    expect: { action: "start", story: "S-999" },
  },
  {
    name: "a story with no priority comes after every story with one",
    state: state([s("S-001"), s("S-002", { priority: 9 })]),
    expect: { action: "start", story: "S-002" },
  },
  {
    name: "a story waits for every story in its after list to be Done",
    state: state([s("S-001", { status: "Done" }), s("S-002", { after: ["S-003"], priority: 1 }), s("S-003")]),
    expect: { action: "start", story: "S-003" },
  },
  {
    name: "a blocked story is passed over while another can start",
    state: state([s("S-001", { priority: 1 }, { blocked: true }), s("S-002", { priority: 2 })]),
    expect: { action: "start", story: "S-002" },
  },
  {
    name: "a story whose approval is out of date does not start",
    state: state([s("S-001", { priority: 1 }, { approval: "stale" }), s("S-002", { priority: 2 })]),
    expect: { action: "start", story: "S-002" },
  },
  // ---- when no story can start, what a person must do
  {
    name: "a story in Draft is approved by a person",
    state: state([s("S-001", { status: "Draft" })]),
    expect: { action: "approve", story: "S-001", reason: /in Draft/ },
  },
  {
    name: "a story set back to Draft by hand does not start, even with its approval line still in it",
    state: state([s("S-001", { status: "Draft" }, { approval: "current" })]),
    expect: { action: "approve", story: "S-001", reason: /in Draft/ },
  },
  {
    name: "a story whose criteria changed after approval is approved again",
    state: state([s("S-001", {}, { approval: "stale" })]),
    expect: { action: "approve", story: "S-001", reason: /approval is out of date: its criteria/ },
  },
  {
    name: "a story that says Approved with no approval in it is approved",
    state: state([s("S-001", {}, { approval: "none" })]),
    expect: { action: "approve", story: "S-001", reason: /no approval is recorded/ },
  },
  {
    name: "the story to approve is the first whose after list is Done, not one that would still wait",
    state: state([s("S-001", { status: "Draft", after: ["S-002"], priority: 1 }), s("S-002", { status: "Draft" })]),
    expect: { action: "approve", story: "S-002" },
  },
  {
    name: "a blocked story that nothing else can pass is unblocked by a person",
    state: state([s("S-001", {}, { blocked: true })]),
    expect: { action: "unblock", story: "S-001", reason: /blocked: The fix did not work twice\./ },
  },
  {
    name: "after lists that go round in a circle wait for a person",
    state: state([s("S-001", { after: ["S-002"] }), s("S-002", { after: ["S-001"] })]),
    expect: { action: "wait", story: "S-002", reason: /circle: S-001 after S-002 after S-001/ },
  },
  {
    name: "a story that comes after one that does not exist waits for a person",
    state: state([s("S-001", { after: ["S-009"] })]),
    expect: { action: "wait", story: "S-001", reason: /there is no story S-009/ },
  },
  // ---- the started story, step by step
  {
    name: "the started story is finished before another starts",
    state: started((input) => {
      input.gate = { state: "missing" };
    }),
    expect: { action: "build", story: "S-001" },
  },
  {
    name: "a started story that is blocked is unblocked first",
    state: started(() => {}, {}, { blocked: true }),
    expect: { action: "unblock", story: "S-001" },
  },
  {
    name: "a started story waits for gates that are no longer approved before any step",
    state: {
      ...started((input) => {
        input.gate = { state: "missing" };
      }),
      gates: { count: 2, approved: false },
    },
    expect: { action: "approve-gates", story: null },
  },
  {
    name: "a started story whose gates were all taken out needs gates again",
    state: {
      ...started((input) => {
        input.gate = { state: "missing" };
      }),
      gates: { count: 0, approved: false },
    },
    expect: { action: "add-gates", story: null },
  },
  {
    name: "a started story whose approval is out of date is approved again before any step",
    state: started(() => {}, {}, { approval: "stale" }),
    expect: { action: "approve", story: "S-001" },
  },
  {
    name: "a feature's tests are seen failing before anything else",
    state: started((input) => {
      input.red = { state: "missing" };
      input.gate = { state: "missing" };
    }),
    expect: { action: "red", story: "S-001", reason: /Red was never seen/ },
  },
  {
    name: "tests that never failed are a red step still to take",
    state: started((input) => {
      input.red = current("red", { files: [] }, "fail");
    }),
    expect: { action: "red", story: "S-001", reason: /did not fail/ },
  },
  {
    name: "a refactor needs no red, and builds first",
    state: started(
      (input) => {
        input.red = { state: "missing" };
        input.gate = { state: "missing" };
      },
      { type: "refactor" },
    ),
    expect: { action: "build", story: "S-001" },
  },
  {
    name: "code changed after the gate means the gate runs again",
    state: started((input) => {
      input.gate = stale(input.gate, "fingerprint");
    }),
    expect: { action: "gate", story: "S-001", reason: /the code changed after it ran/ },
  },
  {
    name: "a test file added to the story after the gate means the gate runs again",
    state: started((input) => {
      input.story.tests = [...input.story.tests, "test/other.test.js"];
    }),
    expect: { action: "gate", story: "S-001", reason: /did not run test\/other\.test\.js/ },
  },
  {
    name: "a failed gate is fixed",
    state: started((input) => {
      input.gate = current(
        "gate",
        { checks: [{ name: "lint", result: "fail" }], storyTests: ["test/sign-in.test.js"] },
        "fail",
      );
    }),
    expect: { action: "fix", story: "S-001", reason: /The gate failed: lint/ },
  },
  {
    name: "a passing gate is followed by naming the tests",
    state: started((input) => {
      input.verify = { state: "missing" };
      input.review = { state: "missing" };
      input.signoff = { state: "missing" };
    }),
    expect: { action: "verify", story: "S-001", reason: /AC-1 has no test named/ },
  },
  {
    name: "the review comes before the sign off, so that a person signs off the code as it ends",
    state: started((input) => {
      input.review = { state: "missing" };
      input.signoff = { state: "missing" };
    }),
    expect: { action: "review", story: "S-001" },
  },
  {
    name: "an open high finding is fixed",
    state: started((input) => {
      input.review = current("review", { findings: [{ severity: "high", text: "The token is logged." }] });
    }),
    expect: { action: "fix", story: "S-001", reason: /The token is logged\./ },
  },
  {
    name: "a manual criterion not signed off waits for a person",
    state: started((input) => {
      input.signoff = { state: "missing" };
    }),
    expect: { action: "signoff", story: "S-001", reason: /AC-2 is not signed off/ },
  },
  {
    name: "protected changes not confirmed wait for a person",
    state: started((input) => {
      input.changes = [{ path: "test/greet.test.js", change: "deleted", why: "test" }];
    }),
    expect: { action: "signoff", story: "S-001", reason: /test\/greet\.test\.js \(deleted\)/ },
  },
  {
    name: "with every piece of evidence current, the story is closed",
    state: started(),
    expect: { action: "done", story: "S-001" },
  },
  // ---- a goal (AC-5)
  {
    name: "with a feature as the goal, its story starts before a story of another feature",
    state: state([s("S-001", { priority: 1, feature: "billing" }), s("S-002", { priority: 2, feature: "auth" })]),
    goal: FEATURE("auth"),
    expect: { action: "start", story: "S-002" },
  },
  {
    name: "with a feature as the goal, its stories start in the order of their after lists",
    state: state([
      s("S-001", { feature: "auth", after: ["S-002"], priority: 1 }),
      s("S-002", { feature: "auth", priority: 2 }),
    ]),
    goal: FEATURE("auth"),
    expect: { action: "start", story: "S-002" },
  },
  {
    name: "with a feature as the goal, a story that waits on one outside the feature waits",
    state: state([
      s("S-001", { feature: "billing", status: "Draft" }),
      s("S-002", { feature: "auth", after: ["S-001"] }),
    ]),
    goal: FEATURE("auth"),
    expect: { action: "wait", story: "S-002", reason: /S-001 is not part of the goal/ },
  },
  {
    name: "with a feature as the goal, the run is finished once every story of it is Done",
    state: state([s("S-001", { feature: "auth", status: "Done" }), s("S-002", { feature: "billing" })]),
    goal: FEATURE("auth"),
    expect: { action: "finished", story: null, reason: /Every story of the feature auth is Done/ },
  },
  {
    name: "with a feature as the goal that no story has, the agent plans its stories",
    state: state([s("S-001")]),
    goal: FEATURE("auth"),
    expect: { action: "plan", story: null, reason: /No story has the feature auth/ },
  },
  {
    name: "with one story as the goal, it starts, whatever the priorities",
    state: state([s("S-001", { priority: 1 }), s("S-002", { priority: 2 })]),
    goal: { kind: "story", story: "S-002" },
    expect: { action: "start", story: "S-002" },
  },
  {
    name: "with one story as the goal, the run is finished once it is Done",
    state: state([s("S-001"), s("S-002", { status: "Done" })]),
    goal: { kind: "story", story: "S-002" },
    expect: { action: "finished", story: null, reason: /S-002 is Done, which was the goal/ },
  },
  {
    name: "a started story outside the goal is finished first, and says so",
    state: started(),
    goal: FEATURE("auth"),
    expect: { action: "done", story: "S-001", reason: /^S-001 is started, and one story is worked on at a time/ },
  },
];

const modes: RunMode[] = ["hitl", "unattended"];

for (const row of CASES) {
  test(`AC-2: ${row.name}`, () => {
    const goal = row.goal ?? { kind: "project" };
    const action = route(row.state, goal, "hitl");
    assert.equal(action.action, row.expect.action, action.reason);
    assert.equal(action.story, row.expect.story);
    assert.equal(action.who, WHO[row.expect.action]);
    if (row.expect.reason) assert.match(action.reason, row.expect.reason);
    // The same state always gives the same answer (AC-1).
    assert.deepEqual(route(row.state, goal, "hitl"), action);
  });
}

test("AC-2: every action the router can return has a case in the table", () => {
  const covered = new Set(CASES.map((row) => row.expect.action));
  assert.deepEqual(
    ACTIONS.filter((action) => !covered.has(action)),
    [],
  );
});

test("AC-4: every action says who takes it, and in unattended mode a person's action is a wait that names it", () => {
  for (const row of CASES)
    for (const mode of modes) {
      const action = route(row.state, row.goal ?? { kind: "project" }, mode);
      const who: Who = action.who;
      assert.ok(who === "agent" || who === "person", row.name);
      if (mode === "hitl") continue;
      if (WHO[row.expect.action] === "agent") assert.equal(action.action, row.expect.action, row.name);
      else {
        assert.equal(action.action, "wait", row.name);
        assert.equal(action.who, "person");
        assert.equal(action.waitingFor, row.expect.action === "wait" ? null : row.expect.action, row.name);
        if (row.expect.action !== "wait")
          assert.match(action.do, /^End the run, and report what a person must do: /, row.name);
      }
    }
});

test("S-024 AC-3: after a failed gate, fix says how many fix attempts the run allows, or that nothing counts them", () => {
  const failed = (extra: Partial<RouterState> = {}) => ({
    ...started((input) => {
      input.gate = current(
        "gate",
        { checks: [{ name: "lint", result: "fail" }], storyTests: ["test/sign-in.test.js"] },
        "fail",
      );
    }),
    ...extra,
  });
  const alone = route(failed(), { kind: "project" }, "hitl");
  assert.equal(alone.action, "fix");
  assert.match(alone.do, / No loop is armed, so nothing counts the fix attempts\.$/);
  for (const [left, said] of [
    [1, "1 more fix attempt"],
    [3, "3 more fix attempts"],
  ] as const) {
    const fix = route(failed({ loop: armed(), fixesLeft: left }), { kind: "project" }, "hitl");
    assert.match(fix.do, new RegExp(` This run allows ${said}, by loop\\.maxFixAttempts\\.$`));
  }
  // An open finding is fixed too, and no gate run counts it.
  const finding = started((input) => {
    input.review = current("review", { findings: [{ severity: "high", text: "The token is logged." }] });
  });
  assert.doesNotMatch(route({ ...finding, fixesLeft: 1 }, { kind: "project" }, "hitl").do, /fix attempt/);
});

test("S-023 AC-4: every plan carries the command a person can run too, in both modes", () => {
  const plans: [RouterState, Goal][] = [
    [state([], { gates: { count: 0, approved: false } }), { kind: "project" }],
    [state([s("S-001", { status: "Done" })]), { kind: "project" }],
    [state([s("S-001")]), FEATURE("auth")],
  ];
  for (const mode of modes)
    for (const [at, goal] of plans) {
      const plan = route(at, goal, mode);
      assert.equal(plan.action, "plan");
      assert.equal(plan.command, 'node .doggo-stack/bin/doggo-stack.mjs story new "<title>"');
    }
});

test("S-035: while an unattended run is armed, hooks that are not in place stop it, and a run with a person in it goes on", () => {
  const unguarded = "DOGGO Stack's entry is missing from a settings file. Put it back.";
  const unattended = (stopped: LoopStopped | null = null): RouterState["loop"] => ({
    state: "armed",
    mode: "unattended",
    goal: { kind: "story", story: "S-001" },
    story: "S-001",
    stopped,
  });
  const stop = route({ ...started(), loop: unattended(), unguarded }, { kind: "project" }, "unattended");
  assert.equal(stop.action, "stop");
  assert.equal(stop.story, "S-001");
  assert.equal(
    stop.reason,
    `The unattended run relies on DOGGO Stack's hooks, and they are not all in place. ${unguarded}`,
  );
  assert.equal(stop.command, "node .doggo-stack/bin/doggo-stack.mjs loop pause");
  // A limit that was reached first is the reason given.
  const limit = route({ ...started(), loop: unattended(TIME_UP), unguarded }, { kind: "project" }, "unattended");
  assert.match(limit.reason, /^The loop's run has reached a limit\./);
  assert.notEqual(route({ ...started(), loop: armed(), unguarded }, { kind: "project" }, "hitl").action, "stop");
  assert.notEqual(route({ ...started(), loop: unattended() }, { kind: "project" }, "unattended").action, "stop");
});

test("S-040 AC-2: the commit action is the agent's, with the git command that commits the story's work", () => {
  const loop = (stopped: LoopStopped | null): RouterState["loop"] => ({
    state: "armed",
    mode: "unattended",
    goal: { kind: "feature", feature: "accounts" },
    story: null,
    stopped,
  });
  const due = (title: string) =>
    state([s("S-001", { status: "Done" }), s("S-002")], {
      loop: loop(null),
      commit: { story: "S-001", title, failed: null },
    });
  const commit = route(due("Reset a password"), FEATURE("accounts"), "unattended");
  assert.equal(commit.action, "commit");
  assert.equal(commit.who, "agent");
  assert.equal(commit.story, "S-001");
  assert.equal(commit.command, 'git add -A && git commit -m "S-001: Reset a password"');
  assert.match(commit.do, /^Commit the story's work with this command, as it is, and nothing else\./);
  // What a shell reads inside double quotes is left out of the message.
  assert.equal(
    route(due('Say "hi" for $5 with `x` \\ y'), FEATURE("accounts"), "unattended").command,
    'git add -A && git commit -m "S-001: Say hi for 5 with x  y"',
  );
  // The commit comes before the end of a run that has reached a limit, or met its goal.
  for (const stopped of [TIME_UP, { why: "goal" as const, reason: "The goal is met." }])
    assert.equal(
      route({ ...due("Reset a password"), loop: loop(stopped) }, FEATURE("accounts"), "unattended").action,
      "commit",
    );
  // Without the hooks in place the run does not commit: it stops, and says the work is not committed.
  const unguarded = route(
    { ...due("Reset a password"), unguarded: "DOGGO Stack's entry is missing. Put it back." },
    FEATURE("accounts"),
    "unattended",
  );
  assert.equal(unguarded.action, "stop");
  assert.match(unguarded.do, /^End the run without committing: .*S-001 is Done and its work is not committed/);
  // Once it is committed, the run goes on as before.
  assert.notEqual(
    route({ ...due("Reset a password"), commit: null }, FEATURE("accounts"), "unattended").action,
    "commit",
  );
});

test("S-017: while a loop is armed, finished and stop carry the command that disarms it, in both modes", () => {
  for (const mode of modes) {
    const stop = route({ ...started(), loop: armed(TIME_UP) }, { kind: "project" }, mode);
    assert.equal(stop.action, "stop");
    assert.equal(stop.command, "node .doggo-stack/bin/doggo-stack.mjs loop pause");
    const met = route(
      state([s("S-001", { status: "Done" })], { loop: armed() }),
      { kind: "story", story: "S-001" },
      mode,
    );
    assert.equal(met.action, "finished");
    assert.equal(met.command, "node .doggo-stack/bin/doggo-stack.mjs loop pause");
    assert.match(met.do, /^Disarm the loop/);
    // With no loop armed there is nothing to disarm.
    const unarmed = route(state([s("S-001", { status: "Done" })]), { kind: "story", story: "S-001" }, mode);
    assert.equal(unarmed.command, null);
  }
});

test("AC-1: a goal that names no story is refused", () => {
  assert.throws(() => route(state([s("S-001")]), { kind: "story", story: "S-009" }, "hitl"), /there is no story S-009/);
});
