// S-018: `doggo-stack status` shows every story with its phase, what blocks it and what needs a person, and progress
// for each feature and for the project. `--brief` is the session digest and `--json` the versioned board.
import assert from "node:assert/strict";
import { test } from "node:test";
import { CHECKPOINTS_DIR } from "../../src/core/evidence.ts";
import { estimateTokens } from "../../src/core/gates.ts";
import { LOOP_PATH } from "../../src/core/loop.ts";
import { runCli } from "../helpers/cli.ts";
import { GATES, startedProject, steps, takeSteps } from "../helpers/closing.ts";
import { writeFiles } from "../helpers/fixtures.ts";
import { gateCli, gateRepo, setGates } from "../helpers/gates.ts";
import { arm, editLoop, loopProject, minutesAgo, ok } from "../helpers/loop.ts";
import { firstDifference, snapshot } from "../helpers/snapshot.ts";
import { storyPath, storyText, writeStory } from "../helpers/stories.ts";
import { atTerminal } from "../helpers/terminal.ts";

const status = (root: string, ...args: string[]) => ok(runCli(root, ["status", ...args]));
const lines = (root: string, ...args: string[]) => status(root, ...args).stdout.split("\n");
const json = (root: string) => JSON.parse(status(root, "--json").stdout) as Record<string, unknown>;
const row = (root: string, id: string) => lines(root).find((line) => line.startsWith(`  ${id} `)) ?? "";

// A story file of the test's choosing, Approved at a terminal unless it says Draft or Done.
async function story(root: string, id: string, fields: string[], status = "Approved") {
  writeStory(root, {
    id,
    fields: ["tests: []", ...fields],
    status: status === "Done" ? "Done" : "Draft",
    criteria: [["AC-1", "It works", "test"]],
  });
  if (status === "Approved") ok(await atTerminal(root, ["story", "approve", id], ["y"]));
}

test("AC-1: status lists every story with its phase, any blocker, and what needs a person", async (t) => {
  const root = await startedProject(t);
  await story(root, "S-002", ["feature: auth"], "Done");
  await story(root, "S-003", []);
  ok(runCli(root, ["story", "block", "S-003", "--reason", "The API key is missing.", "--do", "Add it to .env."]));
  await story(root, "S-004", [], "Draft");
  await story(root, "S-005", []);
  // S-005's criteria change after it was approved.
  writeFiles(root, { [storyPath("S-005")]: storyText({ id: "S-005", fields: ["tests: []"], status: "Approved" }) });

  // The columns: id, phase, title, feature, and what stands out.
  assert.equal(row(root, "S-001"), "  S-001  red       Sign in with email        started");
  assert.equal(row(root, "S-002"), "  S-002  done      Sign in with email  auth");
  assert.equal(row(root, "S-003"), "  S-003  approved  Sign in with email        BLOCKED, needs you");
  assert.equal(row(root, "S-004"), "  S-004  draft     Sign in with email        needs you");
  assert.match(row(root, "S-005"), /needs you$/);
  const text = status(root).stdout;
  assert.match(text, /^5 stories, 1 Done\.\n/);
  assert.ok(
    text.includes(
      "  - S-003: It is blocked: The API key is missing. What to do: Add it to .env. Then unblock it. Run: node .doggo-stack/bin/doggo-stack.mjs story unblock S-003",
    ),
    text,
  );
  assert.ok(
    text.includes(
      "  - S-004: Read its criteria and approve them. Run: node .doggo-stack/bin/doggo-stack.mjs story approve S-004",
    ),
    text,
  );
  assert.ok(text.includes("  - S-005: Its approval is out of date. Read its criteria and approve them again."), text);
  assert.match(
    text,
    /\nLoop: none armed\.\nNext: red S-001, by the agent\. Run: node \.doggo-stack\/bin\/doggo-stack\.mjs gate --red\n$/,
  );
});

test("AC-1: stories are listed by number, and one whose checkpoint is damaged stays on the board and needs a person", async (t) => {
  const root = gateRepo(t, GATES);
  await story(root, "S-1000", []);
  assert.match(status(root).stdout, /\n {2}project {2}0 of 1 story Done \(0%\)\n/);
  await story(root, "S-999", []);
  const ids = () => lines(root).flatMap((line) => /^ {2}(S-\d+) /.exec(line)?.[1] ?? []);
  assert.deepEqual(ids(), ["S-999", "S-1000"]);

  writeFiles(root, { [`${CHECKPOINTS_DIR}/S-999.json`]: "{ not json" });
  const text = status(root).stdout;
  assert.match(text, /^2 stories, 0 Done\.\n/);
  assert.deepEqual(ids(), ["S-999", "S-1000"]);
  assert.match(text, /\nNeeds you:\n {2}- The checkpoint of S-999 cannot be read \(it is not valid JSON\)\. /);
  assert.match(text, /\n {2}project {2}0 of 2 stories Done \(0%\)\n/);
  assert.match(text, /\nNext: repair, by a person\.\n$/);
});

test("AC-1: a story file that does not read is named, and is not counted", async (t) => {
  const root = gateRepo(t, GATES);
  await story(root, "S-001", []);
  writeFiles(root, { [storyPath("S-002")]: "This is not a story.\n" });
  const text = status(root).stdout;
  assert.match(text, /^1 story, 0 Done\.\nA story file does not read, so it is not counted: \S/);
  assert.match(text, /\nNext: fix-story S-002, by /);
});

test("AC-1: a story at sign off needs a person, and so do gates that are not approved", async (t) => {
  const root = await startedProject(t);
  await takeSteps(root, ["signoff"]);
  assert.match(row(root, "S-001"), /signoff .*started, needs you$/);
  assert.match(
    status(root).stdout,
    /- S-001: Check each manual criterion, and any changes listed, and sign off\. Run: node \.doggo-stack\/bin\/doggo-stack\.mjs story signoff S-001/,
  );
  assert.ok((await steps.signoff(root)).status === 0);
  assert.match(row(root, "S-001"), /close .*started$/);
  assert.match(status(root).stdout, /Nothing needs you now\./);
  setGates(root, GATES.slice(0, 1), { approved: false });
  assert.match(
    status(root).stdout,
    /- The gates are not the ones a person approved\..*Run: node \.doggo-stack\/bin\/doggo-stack\.mjs gate approve/,
  );
});

test("AC-2: progress per feature and for the project, by points only where every story in scope has them, and says which", async (t) => {
  const root = gateRepo(t, GATES);
  await story(root, "S-001", ["feature: users", "points: 3"], "Done");
  await story(root, "S-002", ["feature: users", "points: 5"]);
  await story(root, "S-003", ["feature: billing"], "Done");
  await story(root, "S-004", ["feature: billing", "points: 2"]);
  await story(root, "S-005", [], "Draft");
  const text = status(root).stdout;
  assert.ok(
    text.includes(
      [
        "Progress:",
        "  billing  1 of 2 stories Done (50%)",
        "  users    3 of 8 points Done (37%)",
        "  project  2 of 5 stories Done (40%)",
      ].join("\n"),
    ),
    text,
  );
  const progress = json(root).progress;
  assert.deepEqual(progress, {
    project: { done: 2, total: 5, by: "stories" },
    features: [
      { name: "billing", done: 1, total: 2, by: "stories" },
      { name: "users", done: 3, total: 8, by: "points" },
    ],
  });
});

test("AC-3: progress is worked out from the story files each time, and status writes nothing", async (t) => {
  const root = gateRepo(t, GATES);
  await story(root, "S-001", ["feature: auth"]);
  await story(root, "S-002", ["feature: auth"]);
  const before = snapshot(root);
  const first = [status(root).stdout, status(root, "--brief").stdout, status(root, "--json").stdout];
  assert.deepEqual([status(root).stdout, status(root, "--brief").stdout, status(root, "--json").stdout], first);
  assert.equal(firstDifference(before, snapshot(root)), null);
  assert.match(first[0] as string, /project {2}0 of 2 stories Done \(0%\)/);
  // A story set Done in its file shows at once: nothing was kept from the last run.
  writeFiles(root, {
    [storyPath("S-002")]: storyText({
      id: "S-002",
      fields: ["tests: []", "feature: auth"],
      status: "Done",
      criteria: [["AC-1", "It works", "test"]],
    }),
  });
  assert.match(status(root).stdout, /project {2}1 of 2 stories Done \(50%\)/);
});

test("AC-4: status --brief gives the active story, its phase, the last gate, the next action and any blocker", async (t) => {
  const root = await startedProject(t);
  await story(root, "S-002", [], "Draft");
  steps.red(root);
  // The gate fails at the check that failed, before the code is written.
  assert.equal(gateCli(root).status, 1);
  const failed = json(root).lastGate as { state: string; outcome: string; at: string };
  assert.deepEqual(failed, { state: "current", outcome: "fail", at: failed.at });
  assert.match(status(root, "--brief").stdout, /\nLast gate: failed at story tests, on the code as it is, at \S+\.\n/);
  steps.green(root);
  steps.gate(root);
  const brief = status(root, "--brief").stdout;
  const next = JSON.parse(ok(runCli(root, ["next", "--json"])).stdout);
  const passed = json(root).lastGate as { state: string; outcome: string; at: string };
  assert.deepEqual(passed, { state: "current", outcome: "pass", at: passed.at });
  assert.equal(
    brief,
    [
      "Active: S-001, phase verify: Sign in with email",
      `Last gate: passed, on the code as it is, at ${passed.at}.`,
      `Next: verify S-001, by the agent: ${next.reason} Run: node .doggo-stack/bin/doggo-stack.mjs story verify S-001 AC-1:<test file>`,
      // S-002's approval is counted, not spelled out: status lists it.
      'Needs a person: 1 thing. "node .doggo-stack/bin/doggo-stack.mjs status" lists them.',
      "",
    ].join("\n"),
  );
  writeFiles(root, { "src/sign-in.js": "exports.works = 1;\n" });
  assert.match(status(root, "--brief").stdout, /Last gate: passed, on code that has changed since, at /);
});

test("AC-4: with no story started, the digest gives the project's last gate, and a gate with nothing to run", async (t) => {
  const root = gateRepo(t, GATES);
  await story(root, "S-001", []);
  assert.match(
    status(root, "--brief").stdout,
    /^Active: no story is started\.\nLast gate outside a story: not run yet\.\nNext: start S-001, /,
  );
  ok(gateCli(root));
  assert.match(
    status(root, "--brief").stdout,
    /^Active: no story is started\.\nLast gate outside a story: passed, on the code as it is, at \S+\.\nNext: start S-001, /,
  );
  // With no gates, the gate runs nothing, which is not a pass (TD-21).
  const empty = gateRepo(t, []);
  assert.equal(gateCli(empty).status, 1);
  assert.match(
    status(empty, "--brief").stdout,
    /\nLast gate outside a story: ran no checks, on the code as it is, at \S+\.\n/,
  );
});

test("AC-4: the digest stays within 300 tokens, with a long title, a long blocker and a loop", async (t) => {
  const long = (word: string) =>
    Array.from({ length: 60 }, () => word)
      .join(" ")
      .slice(0, 499);
  const root = await loopProject(t, { stories: [{ title: long("title") }] });
  ok(arm(root));
  ok(runCli(root, ["story", "block", "S-001", "--reason", long("reason"), "--do", long("todo")]));
  const brief = status(root, "--brief").stdout;
  assert.ok(estimateTokens(brief) <= 300, `${estimateTokens(brief)} tokens:\n${brief}`);
  assert.match(brief, /^Active: S-001, phase build: title title/);
  assert.match(brief, /\nBlocked: reason reason.*\.\.\. What to do: todo todo/);
  assert.match(brief, /\nLoop: armed in hitl mode, with the goal the story S-001, on S-001\./);
  assert.match(brief, /\nNext: unblock S-001, by a person: /);
  // The blocker is the active story's, and is on its own line, so it is not counted again.
  assert.doesNotMatch(brief, /Needs a person/);
  // On the board, a title is clipped to 48 characters.
  assert.equal(row(root, "S-001"), `  S-001  build     ${long("title").slice(0, 45)}...  started, BLOCKED, needs you`);
});

test("AC-6: status --json carries schema 1 and exactly the fields it promises", async (t) => {
  const root = await startedProject(t);
  await story(root, "S-002", ["feature: auth", "points: 2"], "Draft");
  const data = json(root);
  // lastRun was added by S-037. Adding a field keeps the schema (TD-48 item 7).
  assert.deepEqual(Object.keys(data), [
    "schema",
    "stories",
    "needs",
    "progress",
    "lastGate",
    "loop",
    "next",
    "lastRun",
  ]);
  assert.equal(data.schema, 1);
  const stories = data.stories as Record<string, unknown>[];
  assert.deepEqual(
    stories.map((entry) => Object.keys(entry)),
    stories.map(() => ["id", "title", "type", "status", "feature", "points", "phase", "started", "blocked", "needs"]),
  );
  assert.deepEqual(stories[1], {
    id: "S-002",
    title: "Sign in with email",
    type: "feature",
    status: "Draft",
    feature: "auth",
    points: 2,
    phase: "draft",
    started: false,
    blocked: null,
    needs: {
      action: "approve",
      do: "Read its criteria and approve them.",
      command: "node .doggo-stack/bin/doggo-stack.mjs story approve S-002",
    },
  });
  assert.deepEqual(data.needs, [
    {
      action: "approve",
      story: "S-002",
      do: "Read its criteria and approve them.",
      command: "node .doggo-stack/bin/doggo-stack.mjs story approve S-002",
    },
  ]);
  assert.deepEqual(data.lastGate, { state: "missing", outcome: null, at: null });
  assert.deepEqual(data.loop, { state: "none" });
  // The next action is the one `next --json` gives, in the same shape.
  assert.deepEqual(data.next, JSON.parse(ok(runCli(root, ["next", "--json"])).stdout));
});

test("AC-6: an armed loop is on the board, and its mode and goal are the next action's", async (t) => {
  const root = await loopProject(t, { stories: [{ fields: ["tests: []", "feature: auth"] }] });
  ok(arm(root, "S-001", "--mode", "unattended", "--feature", "auth"));
  const data = json(root);
  assert.deepEqual(data.loop, {
    state: "armed",
    mode: "unattended",
    goal: { kind: "feature", name: "auth" },
    story: "S-001",
    stopped: null,
  });
  assert.equal((data.next as { mode: string }).mode, "unattended");
  assert.match(
    status(root).stdout,
    /\nLoop: armed in unattended mode, with the goal every story of the feature auth, on S-001\.\n/,
  );
});

test("AC-6: the loop's goal picks the next story, and a run that reached a limit says so", async (t) => {
  const story = (id: string, feature: string | null) => ({
    id,
    fields: [`tests: [test/${id}.test.js]`, ...(feature ? [`feature: ${feature}`] : [])],
  });
  const root = await loopProject(t, {
    loop: { maxStoriesPerRun: 3 },
    stories: [story("S-001", "auth"), story("S-002", null), story("S-003", "auth")],
  });
  ok(arm(root, "S-001", "--feature", "auth"));
  writeFiles(root, { "test/S-001.test.js": "// it works\n" });
  ok(gateCli(root));
  ok(runCli(root, ["story", "verify", "S-001", "AC-1=test/S-001.test.js"]));
  ok(runCli(root, ["story", "review", "S-001", "--clean"]));
  ok(runCli(root, ["story", "done", "S-001"]));
  // S-002 comes first in the project, but it is not in the feature that is the loop's goal.
  const data = json(root);
  assert.deepEqual(data.next, JSON.parse(ok(runCli(root, ["next", "--json"])).stdout));
  assert.equal((data.next as { action: string; story: string }).story, "S-003");
  assert.match(
    status(root).stdout,
    /\nNext: start S-003, by the agent\. Run: node \.doggo-stack\/bin\/doggo-stack\.mjs story start S-003\n$/,
  );
  // The run is on no story between stories: S-001 is Done, and S-003 not yet started.
  assert.match(status(root).stdout, /\nLoop: armed in hitl mode, with the goal every story of the feature auth\.\n/);

  editLoop(root, (record) => {
    record.armedAt = minutesAgo(10_000);
  });
  assert.match(
    status(root).stdout,
    /\nLoop: armed in hitl mode, with the goal every story of the feature auth\. Stopped: The run has gone on for \d+ minutes since it was armed, and loop\.maxMinutes is 60\.\nNext: stop, by the agent\. Run: node \.doggo-stack\/bin\/doggo-stack\.mjs loop pause\n$/,
  );

  // A record that cannot be read is not "none armed": a run may be in progress.
  writeFiles(root, { [LOOP_PATH]: "{ not json" });
  assert.match(
    status(root).stdout,
    /\nLoop: its record cannot be read \(it is not valid JSON\)\.\nNext: repair, by a person\. Run: node \.doggo-stack\/bin\/doggo-stack\.mjs loop pause\n$/,
  );
  assert.deepEqual(json(root).loop, { state: "unreadable", why: "it is not valid JSON" });
});

test("usage errors name what status takes", (t) => {
  const root = gateRepo(t, GATES);
  const cases: [string[], RegExp][] = [
    [["--all"], /unknown option "--all"\. It takes: --brief, --json\./],
    [["--brief=yes"], /--brief takes no value\./],
    [["--json", "--json"], /--json is given twice\./],
    [["--brief", "--json"], /give --brief or --json, not both\./],
  ];
  for (const [args, message] of cases) {
    const result = runCli(root, ["status", ...args]);
    assert.equal(result.status, 2, args.join(" "));
    assert.match(result.stderr, message);
  }
  assert.equal(
    status(root).stdout,
    'No stories yet.\n\nNothing needs you now.\n\nLoop: none armed.\nNext: plan, by the agent. Run: node .doggo-stack/bin/doggo-stack.mjs story new "<title>"\n',
  );
});
