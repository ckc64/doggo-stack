// S-016: `doggo-stack next` gives one action, who takes it and why, worked out from the files alone. The router's
// rules are a table in test/unit/router.test.ts. These tests run the command on real projects.
import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync, rmSync, statSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { checkpointPath } from "../../src/core/evidence.ts";
import { runCli } from "../helpers/cli.ts";
import { CODE, code, done, GATES, startedProject, steps } from "../helpers/closing.ts";
import { writeFiles } from "../helpers/fixtures.ts";
import { gateRepo, setGates } from "../helpers/gates.ts";
import { read } from "../helpers/install.ts";
import { firstDifference, snapshot } from "../helpers/snapshot.ts";
import { markDone, storyPath, writeStory } from "../helpers/stories.ts";
import { atTerminal } from "../helpers/terminal.ts";

const next = (root: string, ...args: string[]) => runCli(root, ["next", ...args]);
const json = (root: string, ...args: string[]) => {
  const result = next(root, "--json", ...args);
  assert.equal(result.status, 0, result.stderr);
  return JSON.parse(result.stdout) as Record<string, unknown>;
};
const actionOf = (root: string, ...args: string[]) => json(root, ...args).action;

// A project with approved gates and the stories given, each approved at a terminal unless it is in Draft.
async function project(
  t: Parameters<typeof gateRepo>[0],
  stories: { id: string; fields: string[]; draft?: boolean }[],
) {
  const root = gateRepo(t, GATES);
  for (const story of stories)
    writeStory(root, {
      id: story.id,
      fields: story.fields,
      status: "Draft",
      criteria: [["AC-1", "It works", "test"]],
    });
  for (const story of stories.filter((item) => !item.draft)) {
    const approved = await atTerminal(root, ["story", "approve", story.id], ["y"]);
    assert.equal(approved.status, 0, approved.stderr);
  }
  return root;
}

test("AC-7 and S-023 AC-4: with no stories at all, next is to plan, with a command a person can run too", (t) => {
  const root = gateRepo(t, GATES);
  const result = next(root);
  assert.equal(result.status, 0, result.stderr);
  assert.equal(
    result.stdout,
    [
      "Next: plan",
      "Who: the agent",
      "Why: There are no stories yet.",
      "Do: Draft stories, each with criteria that can be checked, from the idea or the requirements. They start in Draft, for a person to approve.",
      'Run: node .doggo-stack/bin/doggo-stack.mjs story new "<title>"',
      "",
    ].join("\n"),
  );
  assert.equal(actionOf(root), "plan");
});

test("AC-1 and AC-8: the JSON carries schema 1 and exactly the fields it promises", (t) => {
  const root = gateRepo(t, GATES);
  writeStory(root, { status: "Draft" });
  const data = json(root);
  // Schema 1 promises these fields, with these kinds of value. A change to them raises the schema number.
  assert.deepEqual(Object.keys(data), [
    "schema",
    "action",
    "who",
    "story",
    "reason",
    "do",
    "command",
    "waitingFor",
    "mode",
    "goal",
  ]);
  assert.deepEqual(data, {
    schema: 1,
    action: "approve",
    who: "person",
    story: "S-001",
    reason: "S-001 is in Draft.",
    do: "A person reads its criteria and approves them in a terminal.",
    command: "node .doggo-stack/bin/doggo-stack.mjs story approve S-001",
    waitingFor: null,
    mode: "hitl",
    goal: { kind: "project", name: null },
  });
  assert.deepEqual(json(root, "--feature", "auth").goal, { kind: "feature", name: "auth" });
  assert.deepEqual(json(root, "--story", "S-001").goal, { kind: "story", name: "S-001" });
});

test("AC-1: the same files always give the same answer, as text and as JSON", async (t) => {
  const root = await startedProject(t);
  for (const args of [[], ["--json"], ["--mode", "unattended"]]) {
    const first = next(root, ...args);
    const second = next(root, ...args);
    assert.equal(first.status, 0, first.stderr);
    assert.equal(second.stdout, first.stdout);
  }
});

test("AC-3: with nothing in progress, the next eligible story is named: approved, after lists Done, by priority then id", async (t) => {
  const root = await project(t, [
    { id: "S-001", fields: ["priority: 1", "after: [S-004]"] },
    { id: "S-002", fields: ["priority: 2"] },
    { id: "S-003", fields: ["priority: 2"] },
    { id: "S-004", fields: ["priority: 1"], draft: true },
  ]);
  const data = json(root);
  assert.equal(data.action, "start");
  assert.equal(data.story, "S-002");
  assert.equal(data.command, "node .doggo-stack/bin/doggo-stack.mjs story start S-002");
  assert.match(String(data.reason), /^S-002 is approved, every story it comes after is Done/);
});

test("AC-4: a person's action says so, and in unattended mode it is a wait that says what the person must do", async (t) => {
  const root = await project(t, [{ id: "S-001", fields: [], draft: true }]);
  const hitl = next(root);
  assert.match(hitl.stdout, /^Next: approve S-001\nWho: a person\n/);
  assert.match(hitl.stdout, /\nRun: node \.doggo-stack\/bin\/doggo-stack\.mjs story approve S-001\n$/);
  const unattended = next(root, "--mode", "unattended");
  assert.equal(
    unattended.stdout,
    [
      "Next: wait, for a person to approve S-001",
      "Who: a person",
      "Why: S-001 is in Draft.",
      "Do: End the run, and report what a person must do: A person reads its criteria and approves them in a terminal.",
      "Run: node .doggo-stack/bin/doggo-stack.mjs story approve S-001",
      "",
    ].join("\n"),
  );
  const data = json(root, "--mode=unattended");
  assert.equal(data.action, "wait");
  assert.equal(data.waitingFor, "approve");
  assert.equal(data.mode, "unattended");
});

test("AC-5: with a feature as the goal, its eligible stories come in dependency order, and it waits when none is", async (t) => {
  const root = await project(t, [
    { id: "S-001", fields: ["priority: 1", "feature: billing"] },
    { id: "S-002", fields: ["priority: 2", "feature: auth", "after: [S-003]"] },
    { id: "S-003", fields: ["priority: 3", "feature: auth"] },
    { id: "S-004", fields: ["priority: 4", "feature: search", "after: [S-001]"] },
  ]);
  assert.equal(json(root).story, "S-001");
  const auth = json(root, "--feature", "auth");
  assert.equal(auth.action, "start");
  assert.equal(auth.story, "S-003");
  const search = json(root, "--feature", "search");
  assert.equal(search.action, "wait");
  assert.equal(search.story, "S-004");
  assert.equal(search.reason, "S-004 comes after S-001, which is not Done, and S-001 is not part of the goal.");
});

test("AC-6: next changes nothing, takes no lock, and reads git without its lock", async (t) => {
  const root = await startedProject(t);
  steps.red(root);
  const index = join(root, ".git/index");
  const before = snapshot(root);
  const indexBefore = { bytes: readFileSync(index), mtime: statSync(index).mtimeMs };
  for (const args of [[], ["--json"], ["--mode", "unattended"], ["--feature", "auth"]]) {
    const result = next(root, ...args);
    assert.equal(result.status, 0, result.stderr);
  }
  assert.equal(firstDifference(before, snapshot(root)), null);
  assert.deepEqual(readFileSync(index), indexBefore.bytes);
  assert.equal(statSync(index).mtimeMs, indexBefore.mtime);
  assert.equal(existsSync(join(root, ".git/index.lock")), false);
});

test("AC-6: an interrupted command is reported, and left for doctor --repair to put right", (t) => {
  const root = gateRepo(t, GATES);
  writeStory(root);
  const journal = ".doggo-stack/local/journal.json";
  writeFiles(root, {
    [journal]: `${JSON.stringify({ schema: 1, id: "abcd1234", command: "story done", startedAt: "2026-12-11T09:00:00.000Z", steps: [] })}\n`,
  });
  const before = snapshot(root);
  const data = json(root);
  assert.equal(data.action, "recover");
  assert.equal(data.who, "agent");
  assert.equal(data.command, "node .doggo-stack/bin/doggo-stack.mjs doctor --repair");
  assert.equal(firstDifference(before, snapshot(root)), null);
});

test("AC-1: next names each step of a started story before it is taken, until Done", async (t) => {
  const root = await startedProject(t);
  const expect = (action: string, who = "agent") => {
    const data = json(root);
    assert.equal(data.action, action, String(data.reason));
    assert.equal(data.who, who);
    assert.equal(data.story, "S-001");
  };
  expect("red");
  steps.red(root);
  expect("build");
  steps.green(root);
  expect("build");
  steps.gate(root);
  expect("verify");
  assert.equal(json(root).command, "node .doggo-stack/bin/doggo-stack.mjs story verify S-001 AC-1:<test file>");
  steps.verify(root);
  expect("review");
  steps.review(root, "high: the token is logged");
  expect("fix");
  // The finding goes with a change to the code, which the gate and a new review then see (F-60).
  writeFiles(root, { [CODE]: `${code(true)}// no token in the log\n` });
  expect("gate");
  steps.gate(root);
  expect("review");
  steps.review(root);
  expect("signoff", "person");
  assert.equal((await steps.signoff(root)).status, 0);
  expect("done");
  assert.equal(done(root).status, 0);
  assert.equal(actionOf(root), "plan");
});

test("AC-1: the gates come first: none set, or not approved", (t) => {
  const root = gateRepo(t, GATES, { approved: false });
  writeStory(root);
  const unapproved = json(root);
  assert.equal(unapproved.action, "approve-gates");
  assert.equal(unapproved.who, "person");
  assert.equal(unapproved.command, "node .doggo-stack/bin/doggo-stack.mjs gate approve");
  setGates(root, []);
  assert.equal(actionOf(root), "add-gates");
});

test("AC-1: a blocked story is for a person to unblock, with its reason and what to do", async (t) => {
  const root = await project(t, [{ id: "S-001", fields: [] }]);
  const blocked = runCli(root, [
    "story",
    "block",
    "S-001",
    "--reason",
    "The API key is missing.",
    "--do",
    "Add it to .env.",
  ]);
  assert.equal(blocked.status, 0, blocked.stderr);
  const data = json(root);
  assert.equal(data.action, "unblock");
  assert.equal(data.reason, "S-001 is blocked: The API key is missing.");
  assert.equal(data.do, "Add it to .env. Then a person unblocks it in a terminal.");
});

test("AC-1: a story file that does not read is fixed first, even the started story's, and other files are left alone", async (t) => {
  const root = await startedProject(t);
  writeFiles(root, { "docs/stories/README.md": "# Stories\n", "docs/stories/notes.txt": "x\n" });
  assert.equal(actionOf(root), "red");
  writeFiles(root, {
    [storyPath()]: read(root, storyPath()).replace("type: feature", "type: feat"),
    "docs/stories/S-002-later.md": "not a story\n",
  });
  const data = json(root);
  assert.equal(data.action, "fix-story");
  assert.equal(data.story, "S-001");
  assert.match(String(data.reason), /^docs\/stories\/S-001-the-story\.md:\d+: /);
});

test("AC-1: local state that cannot be read is for a person to put right", async (t) => {
  const root = await project(t, [{ id: "S-001", fields: [] }]);
  writeFiles(root, { [checkpointPath("S-001")]: "{ not json" });
  const damaged = json(root);
  assert.equal(damaged.action, "repair");
  assert.equal(damaged.who, "person");
  assert.match(String(damaged.reason), /^The checkpoint of S-001 cannot be read/);

  // A start recorded for a story whose file is gone.
  const other = await startedProject(t);
  rmSync(join(other, storyPath()));
  const orphan = json(other);
  assert.equal(orphan.action, "repair");
  assert.match(String(orphan.reason), /^There is no story S-001/);
});

test("AC-1: usage errors name what next takes", (t) => {
  const root = gateRepo(t, GATES);
  for (const [args, message] of [
    [["S-001"], /unknown option "S-001"\. It takes: --json, --mode, --feature, --story\./],
    [["--mode", "auto"], /--mode is hitl or unattended, and was given "auto"\./],
    [["--feature", "Auth"], /"Auth" is not a feature name/],
    [["--story", "7"], /"7" is not a story id/],
    [["--story", "S-001", "--feature", "auth"], /give --story or --feature, not both/],
    [["--json", "--json"], /--json is given twice/],
    [["--mode"], /--mode needs a value after it/],
    [["--json=yes"], /--json takes no value/],
  ] as const) {
    const result = next(root, ...args);
    assert.equal(result.status, 2, args.join(" "));
    assert.match(result.stderr, message);
  }
  const missing = next(root, "--story", "S-009");
  assert.equal(missing.status, 1);
  assert.match(missing.stderr, /^doggo-stack next: there is no story S-009\.$/m);
});

test("S-065: an approved story set Done by any program but the CLI does not read, so next sends it back, and its goal is not reached", async (t) => {
  // A story as story new makes it, with an empty record block, then approved.
  const root = gateRepo(t, GATES);
  assert.equal(runCli(root, ["story", "new", "Sign in"]).status, 0);
  const [path] = readdirSync(join(root, "docs/stories")).filter((name) => name.startsWith("S-001-"));
  const file = `docs/stories/${path}`;
  const criteria = "| AC-1 | It is shown on the page | manual |";
  writeFiles(root, { [file]: read(root, file).replace(/^\| AC-1 \|.*$/m, criteria) });
  assert.equal((await atTerminal(root, ["story", "approve", "S-001"], ["y"])).status, 0);
  const approved = read(root, file);
  assert.match(approved, /^<!-- doggo-stack:record:start -->$/m);
  // As python3 -c, node -e or sed would leave it: the status line alone.
  writeFiles(root, { [file]: approved.replace("status: Approved", "status: Done") });
  const data = json(root);
  assert.equal(data.action, "fix-story");
  assert.equal(data.story, "S-001");
  assert.match(
    String(data.reason),
    /^docs\/stories\/S-001-[\w-]+\.md:\d+: the status is Done, but the record that "story done" writes with it is not there\. Only the CLI marks an approved story Done: put back the status the story had before\./,
  );
  assert.notEqual(json(root, "--story", "S-001").action, "finished");
  // A story with no record block at all is held the same way, and so is a started one whose approval line was taken
  // out with it, since only an approved story is started.
  const started = await startedProject(t);
  writeFiles(started, { [storyPath()]: read(started, storyPath()).replace("status: Approved", "status: Done") });
  assert.equal(json(started).action, "fix-story");
  const unapproved = read(started, storyPath()).replace(/^approval:.*\n/m, "");
  assert.doesNotMatch(unapproved, /^approval:/m);
  writeFiles(started, { [storyPath()]: unapproved });
  assert.equal(json(started).action, "fix-story");
  // With the record that story done writes, it reads as Done.
  writeFiles(started, { [storyPath()]: markDone(unapproved) });
  assert.notEqual(json(started).action, "fix-story");
  // A story never approved that says Done is work done before or outside the loop, as DOGGO Stack's own first were.
  const before = gateRepo(t, GATES);
  writeStory(before, { status: "Approved" });
  writeFiles(before, { [storyPath()]: read(before, storyPath()).replace("status: Approved", "status: Done") });
  assert.notEqual(json(before).action, "fix-story");
});
