// S-014: `story start` records the start of an approved story, and `story block` and `unblock` set and clear a
// blocker without resetting anything else.
import assert from "node:assert/strict";
import { existsSync, rmSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { readCheckpoint } from "../../src/core/evidence.ts";
import { takeFingerprint } from "../../src/core/fingerprint.ts";
import { startedStory } from "../../src/core/ledger.ts";
import { runCli } from "../helpers/cli.ts";
import { git, writeFiles } from "../helpers/fixtures.ts";
import { gate, gateCli, gateRepo, nodeTest, step } from "../helpers/gates.ts";
import { read } from "../helpers/install.ts";
import { differences, firstDifference, snapshot } from "../helpers/snapshot.ts";
import { checkpointFile, markDone, type StoryOptions, storyPath, writeStory } from "../helpers/stories.ts";
import { type Answer, atTerminal } from "../helpers/terminal.ts";

type T = Parameters<typeof gateRepo>[0];

const GATES = [gate("test", step("test"), { files: "node --test {files}" })];

// A project with approved gates and one story, approved at a terminal as a person would, unless it stays a Draft.
async function project(t: T, options: StoryOptions & { approved?: boolean } = {}): Promise<string> {
  const root = gateRepo(t, GATES);
  writeStory(root, options);
  if (options.approved !== false) {
    const result = await atTerminal(root, ["story", "approve", options.id ?? "S-001"], ["y"]);
    assert.equal(result.status, 0, result.stderr);
  }
  return root;
}

const start = (root: string, id = "S-001") => runCli(root, ["story", "start", id]);
const block = (root: string, ...args: string[]) => runCli(root, ["story", "block", ...args]);
const unblock = (root: string, answers: Answer[] = ["y"], id = "S-001") =>
  atTerminal(root, ["story", "unblock", id], answers);
const checkpoint = (root: string, id = "S-001") => {
  const read = readCheckpoint(root, id);
  assert.equal(read.state, "ok");
  return read.state === "ok" ? read.checkpoint : null;
};

// ---------------------------------------------------------------- AC-6

test("AC-6: an approved story starts: the fingerprint, every file's hash and the phase are recorded", async (t) => {
  const root = await project(t);
  const before = takeFingerprint(root);
  const result = start(root);
  assert.equal(result.status, 0, result.stderr);
  assert.equal(
    result.stdout,
    [
      `Started S-001. The content of the project's ${before.files.size} files is recorded, so that Done can tell what the story changed.`,
      'Next: write its tests, name them in its "tests" field, and run "node .doggo-stack/bin/doggo-stack.mjs gate --red" to see them fail before the code is written.',
      "",
    ].join("\n"),
  );
  const saved = checkpoint(root);
  assert.equal(saved?.phase, "start");
  assert.equal(saved?.blocked, null);
  assert.equal(saved?.start?.fingerprint, before.fingerprint);
  assert.deepEqual(saved?.start?.files, before.files);
  assert.ok(
    saved?.start?.files.has(storyPath()) === false,
    "the story's own file is DOGGO Stack's record, not content",
  );
  assert.ok(saved?.start?.files.has("package.json"));
  assert.ok(Math.abs(Date.parse(saved?.start?.at ?? "") - Date.now()) < 60_000);
  assert.equal(startedStory(root)?.story.id, "S-001");
});

test("AC-6: the start is recorded with the fingerprint's cache, and nothing else changes", async (t) => {
  const root = await project(t);
  const before = snapshot(root);
  assert.equal(start(root).status, 0);
  assert.deepEqual(differences(before, snapshot(root)), {
    added: [
      ".doggo-stack/local",
      ".doggo-stack/local/checkpoints",
      ".doggo-stack/local/checkpoints/S-001.json",
      ".doggo-stack/local/fingerprint.json",
    ],
    removed: [],
    changed: [],
  });
});

test("AC-6: a story whose type needs no red is told to run the gate", async (t) => {
  const root = await project(t, { type: "refactor" });
  const result = start(root);
  assert.equal(result.status, 0, result.stderr);
  assert.match(
    result.stdout,
    /\nNext: make the change, then run "node \.doggo-stack\/bin\/doggo-stack\.mjs gate"\. A refactor needs no failing tests first\.\n$/,
  );
});

test("AC-6: a Draft, a Done story and one approved by hand are refused, and nothing is recorded", async (t) => {
  const cases: [StoryOptions & { approved?: boolean }, RegExp][] = [
    [
      { approved: false },
      /S-001 is in Draft, and only an approved story can start\. Approve it in a terminal with "node \.doggo-stack\/bin\/doggo-stack\.mjs story approve S-001"\./,
    ],
    [{ approved: false, status: "Approved" }, /S-001 says Approved, and no approval is recorded in it\./],
    [{ approved: false, status: "Done" }, /S-001 is Done\./],
  ];
  for (const [options, message] of cases) {
    const root = await project(t, options);
    const before = snapshot(root);
    const result = start(root);
    assert.equal(result.status, 1, JSON.stringify(options));
    assert.match(result.stderr, message);
    assert.equal(firstDifference(before, snapshot(root)), null);
  }
});

test("AC-6: a story whose approval went stale is refused (the cases are in story-approve.test.ts)", async (t) => {
  const root = await project(t);
  writeFiles(root, { [storyPath()]: read(root, storyPath()).replace("| manual |", "| test |") });
  const before = snapshot(root);
  const result = start(root);
  assert.equal(result.status, 1);
  assert.match(result.stderr, /S-001's approval is out of date: /);
  assert.equal(firstDifference(before, snapshot(root)), null);
});

test("AC-6: a start is never recorded twice, so what was there at the start cannot be moved", async (t) => {
  const root = await project(t);
  assert.equal(start(root).status, 0);
  const first = read(root, ".doggo-stack/local/checkpoints/S-001.json");
  writeFiles(root, { "src/new.js": "export const later = 1;\n" });
  const again = start(root);
  assert.equal(again.status, 0, again.stderr);
  assert.match(again.stdout, /^S-001 is started already, since \d{4}-\d\d-\d\dT[\d:.]+Z\. Nothing was changed\.\n$/);
  assert.equal(read(root, ".doggo-stack/local/checkpoints/S-001.json"), first);
});

test("AC-6: one story is started at a time", async (t) => {
  const root = await project(t);
  writeStory(root, { id: "S-002" });
  assert.equal((await atTerminal(root, ["story", "approve", "S-002"], ["y"])).status, 0);
  assert.equal(start(root).status, 0);
  const before = snapshot(root);
  const second = start(root, "S-002");
  assert.equal(second.status, 1);
  assert.match(
    second.stderr,
    /S-001 is started, and one story is worked on at a time\. Take it to Done before starting S-002\./,
  );
  assert.equal(firstDifference(before, snapshot(root)), null);
  // Once the first is Done, the next can start.
  writeFiles(root, { [storyPath()]: markDone(read(root, storyPath())) });
  assert.equal(start(root, "S-002").status, 0);
  assert.equal(startedStory(root)?.story.id, "S-002");
});

test("AC-6: a started story's own tests then run with the gate", async (t) => {
  const root = await project(t, { fields: ["tests: [test/sign-in.test.js]"] });
  writeFiles(root, { "test/sign-in.test.js": nodeTest(true) });
  assert.equal(start(root).status, 0);
  const result = gateCli(root);
  assert.equal(result.status, 0, result.stdout + result.stderr);
  assert.match(result.stdout, /^Gate passed for S-001\. 2 checks: 2 passed\.$/m);
});

test("AC-6: a checkpoint that cannot be read stops the start, and says what to do", async (t) => {
  const root = await project(t);
  writeFiles(root, { ".doggo-stack/local/checkpoints/S-001.json": "{" });
  const result = start(root);
  assert.equal(result.status, 1);
  assert.match(
    result.stderr,
    /the checkpoint of S-001 cannot be read \(it is not valid JSON\)\. Delete \.doggo-stack\/local\/checkpoints\/S-001\.json, which drops its start and any blocker, and start S-001 again\./,
  );
});

// ---------------------------------------------------------------- AC-7

const BLOCK = ["S-001", "--reason", "The API key is missing.", "--do", "Add API_KEY to .env."];

test("AC-7: block records the reason and what to do, and an agent may do it without a terminal", async (t) => {
  const root = await project(t);
  assert.equal(start(root).status, 0);
  const started = checkpoint(root);
  const result = block(root, ...BLOCK);
  assert.equal(result.status, 0, result.stderr);
  assert.equal(
    result.stdout,
    [
      "Blocked S-001: The API key is missing.",
      "What a person should do: Add API_KEY to .env.",
      'Once that is done, a person unblocks it in a terminal with "node .doggo-stack/bin/doggo-stack.mjs story unblock S-001".',
      "",
    ].join("\n"),
  );
  const saved = checkpoint(root);
  assert.equal(saved?.blocked?.reason, "The API key is missing.");
  assert.equal(saved?.blocked?.do, "Add API_KEY to .env.");
  assert.ok(Math.abs(Date.parse(saved?.blocked?.at ?? "") - Date.now()) < 60_000);
  // The start is kept as it was.
  assert.deepEqual({ ...saved, blocked: null }, started);
});

test("AC-7: block, then unblock, resets and deletes nothing else", async (t) => {
  const root = await project(t, { fields: ["tests: [test/sign-in.test.js]"] });
  writeFiles(root, { "test/sign-in.test.js": nodeTest(false) });
  assert.equal(start(root).status, 0);
  assert.equal(runCli(root, ["gate", "--red"]).status, 0);
  const before = snapshot(root);
  const checkpointBefore = read(root, ".doggo-stack/local/checkpoints/S-001.json");

  assert.equal(block(root, ...BLOCK).status, 0);
  // Only the checkpoint changed.
  assert.deepEqual(differences(before, snapshot(root)), {
    added: [],
    removed: [],
    changed: [".doggo-stack/local/checkpoints/S-001.json"],
  });

  const result = await unblock(root);
  assert.equal(result.status, 0, result.stderr);
  assert.deepEqual(result.asked, ["Is that done? Unblock S-001? [y/N] "]);
  assert.match(
    result.stdout,
    /^S-001 is blocked, since \S+: The API key is missing\.\nWhat a person should do: Add API_KEY to \.env\.\n/,
  );
  assert.match(result.stdout, /\nUnblocked S-001\. Nothing else was changed\.$/);
  // Everything is as it was before the block: the start, the red evidence and its log, the story file.
  assert.equal(read(root, ".doggo-stack/local/checkpoints/S-001.json"), checkpointBefore);
  assert.equal(firstDifference(before, snapshot(root)), null);
  assert.equal(startedStory(root)?.story.id, "S-001");
});

test("AC-7: a story can be blocked before it starts, and a blocked story does not start", async (t) => {
  const root = await project(t);
  assert.equal(block(root, ...BLOCK).status, 0);
  assert.deepEqual(checkpointFile(root), {
    schema: 1,
    story: "S-001",
    phase: null,
    start: null,
    blocked: checkpointFile(root)?.blocked,
  });
  assert.equal(startedStory(root), null);
  const refused = start(root);
  assert.equal(refused.status, 1);
  assert.match(
    refused.stderr,
    /S-001 is blocked: The API key is missing\. What to do: Add API_KEY to \.env\. Once that is done, a person unblocks it with "node \.doggo-stack\/bin\/doggo-stack\.mjs story unblock S-001"\./,
  );
  assert.equal(checkpoint(root)?.start, null);
  assert.equal((await unblock(root)).status, 0);
  assert.equal(start(root).status, 0);
});

test("AC-7: unblock needs a person at a terminal, and only a yes clears the blocker", async (t) => {
  const root = await project(t);
  assert.equal(block(root, ...BLOCK).status, 0);
  const before = snapshot(root);
  const piped = runCli(root, ["story", "unblock", "S-001"], { input: "y\n" });
  assert.equal(piped.status, 1);
  // It says why the story is blocked, so an agent can pass it on.
  assert.match(piped.stdout, /^S-001 is blocked, since \S+: The API key is missing\.\n/);
  assert.equal(
    piped.stderr,
    'doggo-stack story unblock: unblocking a story needs a person at a terminal, and this is not one. Nothing was changed. Run "node .doggo-stack/bin/doggo-stack.mjs story unblock S-001" yourself, in a terminal.\n',
  );
  for (const answer of ["n", "", null]) {
    const result = await unblock(root, [answer]);
    assert.equal(result.status, 1);
    assert.match(result.stdout, /\nNothing was changed\.$/);
  }
  assert.equal(firstDifference(before, snapshot(root)), null);
});

test("AC-7: a blocker is not replaced, and one changed while on screen is not cleared", async (t) => {
  const root = await project(t);
  assert.equal(block(root, ...BLOCK).status, 0);
  const again = block(root, "S-001", "--reason", "Something else.", "--do", "Ignore it.");
  assert.equal(again.status, 1);
  assert.match(
    again.stderr,
    /S-001 is blocked: The API key is missing\. .* A blocker is not replaced, so the first reason is kept\./,
  );
  assert.equal(checkpoint(root)?.blocked?.reason, "The API key is missing.");

  const swap = () => {
    const saved = checkpointFile(root) as { blocked: { reason: string } };
    saved.blocked.reason = "A different reason.";
    writeFiles(root, { ".doggo-stack/local/checkpoints/S-001.json": `${JSON.stringify(saved)}\n` });
    return "y";
  };
  const result = await unblock(root, [swap]);
  assert.equal(result.status, 1);
  assert.match(result.stderr, /the blocker of S-001 changed while it was on screen\. Nothing was changed\./);
  assert.equal(checkpoint(root)?.blocked?.reason, "A different reason.");
});

test("AC-7: a story that is not blocked needs no unblock, and a Done story is not blocked", async (t) => {
  const root = await project(t);
  const result = await unblock(root, []);
  assert.equal(result.status, 0);
  assert.equal(result.stdout, "S-001 is not blocked. Nothing to do.");
  assert.equal(checkpointFile(root), null);

  writeFiles(root, { [storyPath()]: markDone(read(root, storyPath())) });
  const done = block(root, ...BLOCK);
  assert.equal(done.status, 1);
  assert.match(done.stderr, /S-001 is Done, so there is nothing to block\./);
  assert.equal(checkpointFile(root), null);
});

test("AC-7: block needs one line of reason and one of what to do", async (t) => {
  const root = await project(t);
  const cases: [string[], RegExp][] = [
    [
      ["S-001", "--reason", "Why."],
      /say why, and what a person should do, for example: node \.doggo-stack\/bin\/doggo-stack\.mjs story block S-001 --reason/,
    ],
    [["S-001", "--do", "What."], /say why, and what a person should do/],
    [["S-001", "--reason", " ", "--do", "What."], /--reason is empty\./],
    [["S-001", "--reason", "Why.\nAnd more.", "--do", "What."], /--reason must be one line\./],
    [["S-001", "--reason", "Why.", "--do", "x".repeat(501)], /--do is longer than 500 characters\./],
    [["S-001", "--reason", "Why.", "--reason", "Again.", "--do", "What."], /--reason is given twice\./],
    [["S-001", "--reason"], /--reason needs a value after it\./],
    [["S-001", "--because", "Why."], /unknown option "--because"\. It takes: --reason, --do\./],
  ];
  for (const [args, message] of cases) {
    const result = block(root, ...args);
    assert.equal(result.status, 2, args.join(" "));
    assert.match(result.stderr, message, args.join(" "));
  }
  // The --name=value form works too, and the text is kept without the spaces around it.
  const result = block(root, "S-001", "--reason= Why. ", "--do=What.");
  assert.equal(result.status, 0, result.stderr);
  assert.equal(checkpoint(root)?.blocked?.reason, "Why.");
  assert.equal(checkpoint(root)?.blocked?.do, "What.");
});

test("the story subcommands are listed when one is mistyped", (t) => {
  const root = gateRepo(t, GATES);
  const result = runCli(root, ["story", "begin", "S-001"]);
  assert.equal(result.status, 2);
  assert.match(
    result.stderr,
    /unknown subcommand "begin"\. It takes: new, approve, start, block, unblock, verify, signoff, review, set-aside, done\./,
  );
});

// ---------------------------------------------------------------- S-065: a change of branch

test("S-065: a started story whose file is not in this checkout is passed over, and a new story does not take its number", async (t) => {
  const root = await project(t);
  assert.equal(start(root).status, 0);
  // S-001 is committed on its own branch, and the next story is begun from main, which does not hold it. The
  // checkpoint of S-001, which git ignores, stays.
  git(root, "add", "-A", "--", ".", `:!${storyPath()}`);
  git(root, "commit", "-q", "-m", "DOGGO Stack");
  git(root, "switch", "-q", "-c", "s-001");
  git(root, "add", "-A");
  git(root, "commit", "-q", "-m", "S-001");
  git(root, "switch", "-q", "main");
  assert.ok(!existsSync(join(root, storyPath())));
  assert.equal(startedStory(root), null);
  const next = runCli(root, ["next"]);
  assert.equal(next.status, 0, next.stderr);
  assert.doesNotMatch(next.stdout, /repair|there is no story S-001/);
  const drafted = runCli(root, ["story", "new", "Another"]);
  assert.equal(drafted.status, 0, drafted.stderr);
  assert.match(drafted.stdout, /, story S-002, in Draft\./);
  // Deleted here and not committed, it is for a person to put right, though another branch holds it.
  git(root, "switch", "-q", "s-001");
  git(root, "branch", "-q", "keep");
  rmSync(join(root, storyPath()));
  assert.match(runCli(root, ["next"]).stdout, /There is no story S-001/);
  // Taken out here and committed, it is worked on where another branch holds it, and lost where none does: a commit
  // that once held it, or the stash, does not count.
  git(root, "add", "-A");
  git(root, "commit", "-q", "-m", "no S-001");
  assert.doesNotMatch(runCli(root, ["next"]).stdout, /There is no story S-001/);
  git(root, "branch", "-q", "-D", "keep");
  assert.match(runCli(root, ["next"]).stdout, /There is no story S-001/);
});
