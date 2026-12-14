// S-025: `doggo-stack handoff` keeps a short note for the next session in the local state, which only the CLI writes.
// It holds what the files do not say: the step in progress, what was learned, and the first thing to do.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { HANDOFF_LIMIT, HANDOFF_PATH } from "../../src/core/handoff.ts";
import { runCli } from "../helpers/cli.ts";
import { git, makeRepo } from "../helpers/fixtures.ts";
import { installedRepo, read, SETTINGS } from "../helpers/install.ts";
import { arm, loopProject, nextJson, ok, pause } from "../helpers/loop.ts";
import { firstDifference, snapshot } from "../helpers/snapshot.ts";

const handoff = (root: string, ...args: string[]) => runCli(root, ["handoff", ...args]);
const NOTE = [
  "--step",
  "Half way through the retry in src/sync.ts:40, after the timeout case.",
  "--learned",
  "The API returns 429 with no Retry-After header, so the wait is ours to choose.",
  "--first",
  "Finish the backoff in src/sync.ts:40, then run the gate.",
];

test("AC-1: handoff keeps the note in .doggo-stack/local/HANDOFF.md, in three parts, out of git", (t) => {
  const root = installedRepo("node-agent", t);
  const result = handoff(root, ...NOTE);
  assert.equal(result.status, 0, result.stderr);
  assert.equal(HANDOFF_PATH, ".doggo-stack/local/HANDOFF.md");
  const note = read(root, HANDOFF_PATH);
  assert.match(note, /^Handoff note from the last session, written \d{4}-\d{2}-\d{2}T[\d:.]+Z\.$/m);
  assert.match(note, /^In progress: Half way through the retry in src\/sync\.ts:40, after the timeout case\.$/m);
  assert.match(note, /^Learned: The API returns 429 with no Retry-After header, so the wait is ours to choose\.$/m);
  assert.match(note, /^First: Finish the backoff in src\/sync\.ts:40, then run the gate\.$/m);
  assert.match(
    result.stdout,
    /^Saved the handoff note in \.doggo-stack\/local\/HANDOFF\.md\. The next session's digest shows it once\.$/m,
  );
  assert.equal(git(root, "check-ignore", HANDOFF_PATH).trim(), HANDOFF_PATH, "git ignores it");

  // What was learned may be left out, when nothing was.
  const short = handoff(root, "--step", "Nothing half done.", "--first", "Start S-002.");
  assert.equal(short.status, 0, short.stderr);
  assert.doesNotMatch(read(root, HANDOFF_PATH), /^Learned:/m);
});

test("AC-1: the step and the first thing to do are needed, and anything else is a usage error that writes nothing", (t) => {
  const root = installedRepo("node-agent", t);
  const before = snapshot(root);
  for (const args of [
    [],
    ["--step", "Half done."],
    ["--first", "Run the gate."],
    ["--step", "", "--first", "Run the gate."],
    [...NOTE, "--when", "now"],
    [...NOTE, "extra words"],
    [...NOTE, "--step", "Twice."],
  ]) {
    const result = handoff(root, ...args);
    assert.equal(result.status, 2, `${JSON.stringify(args)}: ${result.stdout}`);
    assert.match(result.stderr, /^doggo-stack handoff: /);
  }
  assert.equal(firstDifference(before, snapshot(root)), null);
});

test("AC-2: a note over the size limit is refused, and a second note replaces the first", (t) => {
  const root = installedRepo("node-agent", t);
  const long = handoff(root, "--step", "x".repeat(HANDOFF_LIMIT), "--first", "Run the gate.");
  assert.equal(long.status, 2);
  assert.match(
    long.stderr,
    new RegExp(
      `the note is \\d+ characters, over its limit of ${HANDOFF_LIMIT}\\. Point to files rather than copy them`,
    ),
  );
  assert.ok(!existsSync(join(root, HANDOFF_PATH)));

  assert.equal(handoff(root, ...NOTE).status, 0);
  const second = handoff(root, "--step", "All done.", "--first", "Start S-002.");
  assert.equal(second.status, 0, second.stderr);
  assert.match(second.stdout, /It replaces the earlier note\./);
  const note = read(root, HANDOFF_PATH);
  assert.match(note, /^In progress: All done\.$/m);
  assert.doesNotMatch(note, /retry/);
});

test("uninstall takes the note out with the rest of the local records", (t) => {
  const root = installedRepo("node-agent", t);
  assert.equal(handoff(root, ...NOTE).status, 0);
  assert.equal(runCli(root, ["uninstall", "--yes"]).status, 0);
  assert.ok(!existsSync(join(root, ".doggo-stack")));
});

test("handoff where DOGGO Stack is not set up says so and writes nothing", (t) => {
  const root = makeRepo("node-agent", t);
  const before = snapshot(root);
  const result = handoff(root, ...NOTE);
  assert.equal(result.status, 1);
  assert.match(result.stderr, /DOGGO Stack is not set up in this project/);
  assert.equal(firstDifference(before, snapshot(root)), null);
});

// ---------------------------------------------------------------- S-042: the context budget of an unattended run

// What the stop gate that init installed says when the session would end: null when it lets the session end.
function stopGate(root: string): string | null {
  const settings = JSON.parse(read(root, SETTINGS)) as { hooks: { Stop: { hooks: { command: string }[] }[] } };
  const entry = settings.hooks.Stop.find((item) => item.hooks[0]?.command.includes(".doggo-stack/bin"));
  const result = spawnSync("sh", ["-c", entry?.hooks[0]?.command ?? ""], {
    cwd: root,
    env: { ...process.env, CLAUDE_PROJECT_DIR: root },
    encoding: "utf8",
    input: JSON.stringify({ hook_event_name: "Stop", cwd: root, last_assistant_message: "The note is saved." }),
  });
  return result.stdout === "" ? null : result.stdout;
}

test("S-042 AC-1: in an armed unattended run, handoff ends the run at the context budget, and the run's record says Budget", async (t) => {
  const root = await loopProject(t);
  ok(arm(root, "S-001", "--mode", "unattended"));
  assert.notEqual(stopGate(root), null, "with the story to build, the stop gate holds the stop");
  const saved = ok(handoff(root, ...NOTE));
  assert.match(
    saved.stdout,
    /\nThe context budget was reached: the agent saved a handoff note, and the next session carries on from it\. The unattended run has ended there, as Budget: "node \.doggo-stack\/bin\/doggo-stack\.mjs next" says what is left, then disarm the loop with "node \.doggo-stack\/bin\/doggo-stack\.mjs loop pause"\.\n$/,
  );
  const next = nextJson(root);
  assert.equal(next.action, "stop");
  assert.match(String(next.reason), /The context budget was reached/);
  assert.equal(stopGate(root), null, "the stop gate lets the session end");
  ok(pause(root));
  const record = JSON.parse(read(root, ".doggo-stack/local/run.json"));
  assert.equal(record.exit, "Budget");
  assert.equal(
    record.why,
    "The context budget was reached: the agent saved a handoff note, and the next session carries on from it.",
  );
  // A note saved again, with no loop armed, ends nothing.
  ok(handoff(root, ...NOTE));
  assert.equal(JSON.parse(read(root, ".doggo-stack/local/run.json")).exit, "Budget");
});

test("S-042 AC-1: with a person in the loop, handoff saves the note and the run goes on", async (t) => {
  const root = await loopProject(t);
  ok(arm(root));
  const saved = ok(handoff(root, ...NOTE));
  assert.doesNotMatch(saved.stdout, /context budget/);
  assert.notEqual(nextJson(root).action, "stop");
});
