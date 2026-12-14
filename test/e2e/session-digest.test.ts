// S-028: the session start hook gives the agent the digest, `status --brief`, with the handoff note once and a word
// after a compaction. Like every hook it fails open: on an error of its own it prints nothing and exits 0.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { BRIEF_TOKENS } from "../../src/cli/commands/status.ts";
import { estimateTokens } from "../../src/core/gates.ts";
import { HANDOFF_PATH } from "../../src/core/handoff.ts";
import { runCli } from "../helpers/cli.ts";
import { makeRepo, writeFiles } from "../helpers/fixtures.ts";
import { CONFIG, installedRepo, read, SETTINGS } from "../helpers/install.ts";
import { plantLock } from "../helpers/lock.ts";
import { arm, loopProject, ok } from "../helpers/loop.ts";
import { assertWithinHookBudget } from "../helpers/timing.ts";

const start = (root: string, source = "startup") =>
  runCli(root, ["hook", "claude-code", "SessionStart"], {
    input: JSON.stringify({ hook_event_name: "SessionStart", source }),
  });
const brief = (root: string) => runCli(root, ["status", "--brief"]).stdout;
const note = (root: string) =>
  runCli(root, ["handoff", "--step", "Half way through src/sync.ts:40.", "--first", "Finish src/sync.ts:40."]);

test("AC-1: the session start entry that init installed prints the digest, within its budget", (t) => {
  const root = installedRepo("node-agent", t);
  assert.equal(runCli(root, ["story", "new", "Sign in with email"]).status, 0);
  const settings = JSON.parse(read(root, SETTINGS)) as { hooks: { SessionStart: { hooks: { command: string }[] }[] } };
  const command = settings.hooks.SessionStart[0]?.hooks[0]?.command ?? "";
  const out = execFileSync("sh", ["-c", command], {
    cwd: root,
    env: { ...process.env, CLAUDE_PROJECT_DIR: root },
    encoding: "utf8",
    input: JSON.stringify({ hook_event_name: "SessionStart", source: "startup" }),
  });
  assert.equal(out, brief(root));
  assert.match(out, /^Active: no story is started\.$/m);
  assert.ok(estimateTokens(out) <= BRIEF_TOKENS, `${estimateTokens(out)} tokens`);
});

test("AC-2: a handoff note is shown with the digest once, and then it is gone", (t) => {
  const root = installedRepo("node-agent", t);
  assert.equal(note(root).status, 0);
  const first = start(root, "clear");
  assert.equal(first.status, 0, first.stderr);
  assert.ok(first.stdout.startsWith(brief(root)), "the digest comes first");
  assert.match(
    first.stdout,
    /\n\nHandoff note from the last session, written .*\nIn progress: Half way through src\/sync\.ts:40\.\n/,
  );
  assert.ok(!existsSync(join(root, HANDOFF_PATH)), "read once: the note is deleted");
  assert.equal(start(root, "clear").stdout, brief(root));
});

test("AC-2: the note waits through a resumed or compacted session, which may have written it, for the next one", (t) => {
  const root = installedRepo("node-agent", t);
  assert.equal(note(root).status, 0);
  for (const source of ["resume", "compact"]) {
    const result = start(root, source);
    assert.equal(result.status, 0, result.stderr);
    assert.doesNotMatch(result.stdout, /Handoff note/, source);
    assert.ok(existsSync(join(root, HANDOFF_PATH)), `${source}: the note is kept`);
  }
  assert.match(start(root, "startup").stdout, /\n\nHandoff note from the last session/);
  assert.ok(!existsSync(join(root, HANDOFF_PATH)));
});

test("AC-2: while another command holds the lock the note is kept for later, and the digest is still given", (t) => {
  const root = installedRepo("node-agent", t);
  assert.equal(note(root).status, 0);
  plantLock(root, { pid: process.pid, command: "gate" });
  const result = start(root);
  assert.equal(result.status, 0, result.stderr);
  assert.equal(result.stdout, brief(root));
  assert.ok(existsSync(join(root, HANDOFF_PATH)), "the note waits for a session that can take it");
});

test("AC-3: after a compaction the digest says so, routes from disk with next, and suggests a clear", (t) => {
  const root = installedRepo("node-agent", t);
  const result = start(root, "compact");
  assert.equal(result.status, 0, result.stderr);
  const [first] = result.stdout.split("\n");
  assert.match(first ?? "", /^The context was compacted\./);
  assert.match(first ?? "", /`node \.doggo-stack\/bin\/doggo-stack\.mjs next`/);
  assert.match(first ?? "", /clear/);
  assert.ok(estimateTokens(result.stdout) <= BRIEF_TOKENS, `${estimateTokens(result.stdout)} tokens`);
  assert.doesNotMatch(start(root, "startup").stdout, /compacted/);
});

test("AC-3: after a compaction with a loop armed, the digest says to hand over to /stay before the next action", async (t) => {
  const root = await loopProject(t);
  ok(arm(root));
  const [first] = start(root, "compact").stdout.split("\n");
  assert.match(first ?? "", /^The context was compacted\. Before the next action, hand over to \/stay/);
  assert.match(first ?? "", /`node \.doggo-stack\/bin\/doggo-stack\.mjs next`/);
});

test("AC-4: the hook fails open: on an error of its own it prints nothing and exits 0", (t) => {
  const broken = installedRepo("node-agent", t);
  writeFiles(broken, { [CONFIG]: "{ not json" });
  const notInstalled = makeRepo("node-agent", t);
  for (const root of [broken, notInstalled]) {
    const result = start(root);
    assert.deepEqual([result.status, result.stdout, result.stderr], [0, "", ""]);
  }
  // Input it cannot read is not an error: the digest is still given.
  const root = installedRepo("node-agent", t);
  const odd = runCli(root, ["hook", "claude-code", "SessionStart"], { input: "not json" });
  assert.equal(odd.stdout, brief(root));
});

test("AC-5: it returns in 200 ms or less on the fixtures", (t) => {
  const root = installedRepo("node-agent", t);
  assert.equal(runCli(root, ["story", "new", "Sign in with email"]).status, 0);
  assertWithinHookBudget(() => assert.equal(start(root).status, 0));
});
