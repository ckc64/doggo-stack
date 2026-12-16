// S-014: `story approve` shows a story's criteria by kind and, when a person confirms at a terminal, writes the
// approval into the story file. The approval lapses when the criteria, their kinds, the type or the gates change.
import assert from "node:assert/strict";
import { test } from "node:test";
import { gatesHash } from "../../src/core/approvals.ts";
import { today } from "../../src/core/clock.ts";
import { checkApproval, parseStory, specHash } from "../../src/core/story.ts";
import { runCli } from "../helpers/cli.ts";
import { writeFiles } from "../helpers/fixtures.ts";
import { gate, gateRepo, setGates, step } from "../helpers/gates.ts";
import { CONFIG, read } from "../helpers/install.ts";
import { differences, firstDifference, snapshot } from "../helpers/snapshot.ts";
import { storyPath, storyText, writeStory } from "../helpers/stories.ts";
import { type Answer, atTerminal } from "../helpers/terminal.ts";

type T = Parameters<typeof gateRepo>[0];

const GATES = [gate("lint", step("lint")), gate("test", step("test"))];
const QUESTION = "Approve S-001? [y/N] ";
const NO_TERMINAL =
  'doggo-stack story approve: approving a story needs a person at a terminal, and this is not one. Nothing was changed. Run "node .doggo-stack/bin/doggo-stack.mjs story approve S-001" yourself, in a terminal.\n';

// A project whose gates are approved, holding one Draft story.
function project(t: T, options: Parameters<typeof writeStory>[1] = {}): string {
  const root = gateRepo(t, GATES);
  writeStory(root, options);
  return root;
}

const configWith = (gates: object[]) =>
  `${JSON.stringify({ schema: 1, gates, paths: { workspace: "docs" } }, null, 2)}\n`;
const approve = (root: string, answers: Answer[] = ["y"], id = "S-001") =>
  atTerminal(root, ["story", "approve", id], answers);
const story = (root: string, id = "S-001") => parseStory(read(root, storyPath(id)), storyPath(id));
const approvalNow = (root: string) => checkApproval(story(root), gatesHash(GATES));

// ---------------------------------------------------------------- AC-1

test("AC-1: without a terminal it refuses, and changes nothing", (t) => {
  const root = project(t);
  const before = snapshot(root);
  // A yes piped in by an agent is not a person's.
  const result = runCli(root, ["story", "approve", "S-001"], { input: "y\n" });
  assert.equal(result.status, 1);
  assert.equal(result.stdout, "");
  assert.equal(result.stderr, NO_TERMINAL);
  assert.equal(firstDifference(before, snapshot(root)), null);
});

test("AC-1: at a terminal, anything but a yes approves nothing", async (t) => {
  const root = project(t);
  const before = snapshot(root);
  for (const answer of ["n", "", "yes please", null]) {
    const result = await approve(root, [answer]);
    assert.equal(result.status, 1);
    assert.deepEqual(result.asked, [QUESTION]);
    assert.match(result.stdout, /\nNothing was approved\.$/);
  }
  assert.equal(firstDifference(before, snapshot(root)), null);
});

// ---------------------------------------------------------------- AC-2

test("AC-2: in a terminal it prints the criteria by kind, with a count of each", async (t) => {
  const root = project(t);
  const result = await approve(root, ["n"]);
  assert.equal(
    result.stdout,
    [
      "S-001, a feature: Sign in with email",
      "",
      "3 acceptance criteria: 2 test, 1 manual.",
      "",
      "2 test: each must be shown by a test that passes.",
      "  AC-1   A known email and the right password sign in",
      "  AC-2   A wrong password is refused, and says so",
      "",
      "1 manual: a person must sign each one off, in a terminal.",
      "  AC-10  The sign in page looks right on a phone",
      "",
      "Approving locks these criteria, their kinds and the type, with the gates approved on 2026-12-10. Changing any of them later needs a new approval.",
      "",
      "Nothing was approved.",
    ].join("\n"),
  );
  assert.equal(result.stderr, "");
});

test("AC-2: a story whose criteria are all test is marked, and one with a manual criterion is not", async (t) => {
  const root = project(t, {
    criteria: [
      ["AC-1", "One", "test"],
      ["AC-2", "Two", "test"],
    ],
  });
  const allTest = await approve(root, ["n"]);
  assert.match(allTest.stdout, /^2 acceptance criteria: 2 test, 0 manual\.$/m);
  assert.match(allTest.stdout, /^Every criterion is a test, so no person looks at the result before Done\.$/m);
  assert.doesNotMatch(allTest.stdout, /manual:/);

  writeStory(root, { criteria: [["AC-1", "Looks right", "manual"]] });
  const oneManual = await approve(root, ["n"]);
  assert.match(oneManual.stdout, /^1 acceptance criterion: 0 test, 1 manual\.$/m);
  assert.doesNotMatch(oneManual.stdout, /Every criterion is a test/);
  assert.doesNotMatch(oneManual.stdout, /test:/);
});

// ---------------------------------------------------------------- AC-3

test("AC-3: it refuses while the gates are not approved, names gate approve, and changes nothing", async (t) => {
  const root = gateRepo(t, GATES, { approved: false });
  writeStory(root);
  const before = snapshot(root);
  const result = await approve(root);
  assert.equal(result.status, 1);
  assert.deepEqual(result.asked, []);
  assert.equal(
    result.stderr,
    'doggo-stack story approve: no gates are approved in this project yet, and a story\'s approval binds the approved gates. Approve them first, in a terminal, with "node .doggo-stack/bin/doggo-stack.mjs gate approve".',
  );
  // The check comes before the terminal's, so an agent is told the same.
  assert.match(
    runCli(root, ["story", "approve", "S-001"]).stderr,
    /"node \.doggo-stack\/bin\/doggo-stack\.mjs gate approve"/,
  );
  assert.equal(firstDifference(before, snapshot(root)), null);
});

test("AC-3: gates changed since their approval are not approved either", async (t) => {
  const root = project(t);
  setGates(root, [gate("test", step("test"))], { approved: false });
  const result = await approve(root);
  assert.equal(result.status, 1);
  assert.match(
    result.stderr,
    /the gates in \.doggo-stack\/config\.json differ from the ones approved on 2026-12-10, .*"node \.doggo-stack\/bin\/doggo-stack\.mjs gate approve"/,
  );
  assert.equal(story(root).status, "Draft");
});

test("AC-3: with no gates at all it says to add them", async (t) => {
  const root = project(t);
  writeFiles(root, { [CONFIG]: `${JSON.stringify({ schema: 1, gates: [], paths: { workspace: "docs" } })}\n` });
  const result = await approve(root);
  assert.equal(result.status, 1);
  assert.match(result.stderr, /there are no gates in \.doggo-stack\/config\.json.*Add them under "gates"/);
});

// ---------------------------------------------------------------- AC-4

test("AC-4: confirming writes status Approved and the approval, and changes nothing else in the file", async (t) => {
  const root = project(t);
  const before = snapshot(root);
  const result = await approve(root);
  assert.equal(result.status, 0, result.stderr);
  assert.match(
    result.stdout,
    /\nApproved S-001\. docs\/stories\/S-001-the-story\.md now records the approval: commit it with the story\.\nNext: start it with "node \.doggo-stack\/bin\/doggo-stack\.mjs story start S-001"\.$/,
  );
  const spec = specHash(parseStory(storyText(), "x"));
  const expected = storyText({ status: "Approved" }).replace(
    "status: Approved\n",
    `status: Approved\napproval: { spec: "${spec}", gates: "${gatesHash(GATES)}", date: "${today()}" }\n`,
  );
  assert.equal(read(root, storyPath()), expected);
  assert.deepEqual(story(root).approval, { spec, gates: gatesHash(GATES), date: today() });
  assert.equal(approvalNow(root).state, "current");
  // The story file is the only change: no checkpoint, evidence or approval of the gates.
  assert.deepEqual(differences(before, snapshot(root)), { added: [], removed: [], changed: [storyPath()] });
});

test("AC-4: a story approved already, and still current, is left as it is", async (t) => {
  const root = project(t);
  await approve(root);
  const before = snapshot(root);
  const result = await approve(root);
  assert.equal(result.status, 0);
  assert.deepEqual(result.asked, []);
  assert.equal(result.stdout, `S-001 is approved already, since ${today()}. Nothing to do.`);
  // An agent may ask too: nothing needs a person.
  assert.equal(runCli(root, ["story", "approve", "S-001"]).status, 0);
  assert.equal(firstDifference(before, snapshot(root)), null);
});

test("AC-4: a story set back to Draft by hand is approved again, though its approval line still matches", async (t) => {
  const root = project(t);
  await approve(root);
  writeFiles(root, { [storyPath()]: read(root, storyPath()).replace("status: Approved", "status: Draft") });
  assert.equal(approvalNow(root).state, "current");
  const result = await approve(root);
  assert.equal(result.status, 0, result.stderr);
  assert.deepEqual(result.asked, [QUESTION]);
  assert.equal(story(root).status, "Approved");
});

test("AC-4: a story edited while it was on screen is not approved", async (t) => {
  const root = project(t);
  const edit = () => {
    writeStory(root, { criteria: [["AC-1", "Something else", "test"]] });
    return "y";
  };
  const result = await approve(root, [edit]);
  assert.equal(result.status, 1);
  assert.match(
    result.stderr,
    /docs\/stories\/S-001-the-story\.md changed while it was on screen\. Nothing was approved\./,
  );
  assert.equal(story(root).status, "Draft");
  assert.equal(story(root).approval, null);
});

test("AC-4: gates changed while the story was on screen are not approved against", async (t) => {
  const root = project(t);
  const edit = () => {
    setGates(root, [gate("test", step("test"))]);
    return "y";
  };
  const result = await approve(root, [edit]);
  assert.equal(result.status, 1);
  assert.match(result.stderr, /the gates changed while the story was on screen\. Nothing was approved\./);
  assert.equal(story(root).approval, null);
});

test("AC-4: gates whose approval is taken back while the story is on screen are not approved against", async (t) => {
  const root = project(t);
  const edit = () => {
    // The config is unchanged, and its gates are no longer the approved ones.
    setGates(root, [gate("test", step("test"))]);
    writeFiles(root, { [CONFIG]: configWith(GATES) });
    return "y";
  };
  const result = await approve(root, [edit]);
  assert.equal(result.status, 1);
  assert.match(result.stderr, /the gates changed while the story was on screen\. Nothing was approved\./);
  assert.equal(story(root).approval, null);
});

test("AC-4: a Done story, a story with no criteria and a story that is not there are refused", async (t) => {
  const root = project(t, { status: "Done" });
  const done = await approve(root);
  assert.equal(done.status, 1);
  assert.match(done.stderr, /S-001 is Done, and a story that is Done is not approved again\./);

  writeStory(root, { criteria: [] });
  const empty = await approve(root);
  assert.equal(empty.status, 1);
  assert.match(empty.stderr, /S-001 has no acceptance criteria, so there is nothing to approve\./);

  const missing = await approve(root, ["y"], "S-002");
  assert.equal(missing.status, 1);
  assert.match(missing.stderr, /there is no story S-002 in docs\/stories\./);
});

test("AC-4: an id that is not one, a second id or an option is a usage error", (t) => {
  const root = project(t);
  for (const [args, message] of [
    [[], /say which story, for example: node \.doggo-stack\/bin\/doggo-stack\.mjs story approve S-001/],
    [["s-1"], /"s-1" is not a story id\./],
    [["S-001", "S-002"], /it takes one story id, and was given S-001, S-002\./],
    [["S-001", "--yes"], /unknown option "--yes"\./],
  ] as const) {
    const result = runCli(root, ["story", "approve", ...args]);
    assert.equal(result.status, 2, args.join(" "));
    assert.match(result.stderr, message);
  }
});

// ---------------------------------------------------------------- AC-5

const FIELDS = ["after: []", "priority: 1", "feature: auth", "points: 3", "tests: []"];

test("AC-5: the title, the notes, the story text, priority, feature, points, tests and after can change", async (t) => {
  const root = project(t, { fields: FIELDS });
  await approve(root);
  const approved = read(root, storyPath());
  const changes: [string, string][] = [
    ['title: "Sign in with email"', 'title: "Sign in"'],
    ["- Nothing yet.", "- Talk to the security team first."],
    ["As a person I want", "As a returning person I want"],
    ["priority: 1", "priority: 4"],
    ["feature: auth", "feature: accounts"],
    ["points: 3", "points: 8"],
    ["tests: []", "tests: [test/sign-in.test.ts]"],
    ["after: []", "after: [S-002]"],
  ];
  for (const [from, to] of changes) {
    assert.ok(approved.includes(from), from);
    writeFiles(root, { [storyPath()]: approved.replace(from, to) });
    assert.equal(approvalNow(root).state, "current", to);
    const again = await approve(root, []);
    assert.equal(again.status, 0, to);
    assert.deepEqual(again.asked, [], to);
  }
});

test("AC-5: changing a criterion, its kind, its id, their order or the type makes the approval stale", async (t) => {
  const root = project(t);
  await approve(root);
  const approved = read(root, storyPath());
  const rows = (text: string) => text.split("\n").filter((line) => /^\| AC-/.test(line));
  const [first, second] = rows(approved);
  const changes: [string, string][] = [
    ["A wrong password is refused, and says so", "A wrong password is refused"],
    ["looks right on a phone | manual", "looks right on a phone | test"],
    ["| AC-10 |", "| AC-3 |"],
    ["type: feature", "type: fix"],
    [`${first}\n${second}`, `${second}\n${first}`],
    ["| manual |\n", "| manual |\n| AC-11 | It remembers the email | test |\n"],
    [`${second}\n`, ""],
  ];
  for (const [from, to] of changes) {
    assert.ok(approved.includes(from), from);
    writeFiles(root, { [storyPath()]: approved.replace(from, to) });
    const check = approvalNow(root);
    assert.equal(check.state, "stale", to);
    assert.deepEqual(check.state === "stale" && check.changed, ["spec"], to);
    const start = runCli(root, ["story", "start", "S-001"]);
    assert.equal(start.status, 1, to);
    assert.match(
      start.stderr,
      new RegExp(
        `S-001's approval is out of date: its criteria, their kinds or its type changed after it was approved on ${today()}\\. Approve it in a terminal with "node .doggo-stack/bin/doggo-stack.mjs story approve S-001"\\.`,
      ),
    );
  }
});

test("AC-5: changing the gate settings makes the approval stale, even once the new gates are approved", async (t) => {
  const root = project(t);
  await approve(root);
  const other = [gate("lint", step("lint")), gate("test", step("test"), { timeoutMinutes: 2 })];
  setGates(root, other);
  const check = checkApproval(story(root), gatesHash(other));
  assert.equal(check.state, "stale");
  assert.deepEqual(check.state === "stale" && check.changed, ["gates"]);
  const start = runCli(root, ["story", "start", "S-001"]);
  assert.equal(start.status, 1);
  assert.match(start.stderr, new RegExp(`the gate settings changed after it was approved on ${today()}\\.`));
});

test("AC-5: approving a stale story again says what changed, and replaces the approval", async (t) => {
  const root = project(t);
  await approve(root);
  writeFiles(root, { [storyPath()]: read(root, storyPath()).replace("type: feature", "type: fix") });
  const other = [gate("test", step("test"))];
  setGates(root, other);
  const result = await approve(root);
  assert.equal(result.status, 0, result.stderr);
  assert.match(
    result.stdout,
    new RegExp(
      `^S-001, a fix: Sign in with email\\nIts approval is out of date: its criteria, their kinds or its type changed, and the gate settings changed after it was approved on ${today()}\\.\\n`,
    ),
  );
  const text = read(root, storyPath());
  assert.equal(text.match(/^approval:/gm)?.length, 1);
  assert.equal(checkApproval(story(root), gatesHash(other)).state, "current");
});

test("AC-5: a status of Approved with no approval recorded is not an approval", async (t) => {
  const root = project(t, { status: "Approved" });
  const start = runCli(root, ["story", "start", "S-001"]);
  assert.equal(start.status, 1);
  assert.match(start.stderr, /S-001 says Approved, and no approval is recorded in it\./);
  const result = await approve(root);
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, /^Its status says Approved, and no approval is recorded in it\.$/m);
  assert.equal(approvalNow(root).state, "current");
});

test("S-065: a person's command refuses in a shell that Claude Code started, even at a terminal", async (t) => {
  for (const [args, label, doing, due] of [
    [["story", "approve", "S-001"], "story approve", "approving a story", false],
    [["gate", "approve"], "gate approve", "approving the gates", true],
  ] as const) {
    const root = project(t);
    // Gates that are not approved yet, so that approving them is due.
    if (due) setGates(root, [...GATES, gate("build", step("build"))], { approved: false });
    const before = snapshot(root);
    const result = await atTerminal(root, [...args], ["y"], { agentShell: true });
    assert.equal(result.status, 1, args.join(" "));
    assert.deepEqual(result.asked, []);
    assert.match(
      result.stderr,
      new RegExp(`^doggo-stack ${label}: ${doing} needs a person at a terminal, and Claude Code started this shell\\.`),
    );
    assert.equal(firstDifference(before, snapshot(root)), null);
    // At a person's own terminal, the same command asks.
    assert.notDeepEqual((await atTerminal(root, [...args], [null])).asked, [], args.join(" "));
  }
});
