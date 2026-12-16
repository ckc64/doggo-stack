// S-017: `story start --loop` arms a loop with its mode and its goal, `loop pause` disarms it, one loop runs at a time,
// a run ends after as many stories as it may close, and uninstall refuses while a loop is armed. The limits that end
// or block a run are in limits.test.ts.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, readFileSync, rmSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { CAPABILITIES } from "../../src/adapters/claude-code/capabilities.ts";
import { checkpointPath } from "../../src/core/evidence.ts";
import { LOOP_PATH } from "../../src/core/loop.ts";
import { compareVersions } from "../../src/core/version.ts";
import { currentClaude, fakeClaude } from "../helpers/agent.ts";
import { runCli } from "../helpers/cli.ts";
import { git, writeFiles } from "../helpers/fixtures.ts";
import { gateCli } from "../helpers/gates.ts";
import { CONFIG, MANIFEST, RUNTIME, read, SETTINGS } from "../helpers/install.ts";
import { arm, commitAll, loopFile, loopProject, nextJson, ok, pause, says } from "../helpers/loop.ts";
import { firstDifference, snapshot } from "../helpers/snapshot.ts";
import { checkpointFile, storyPath } from "../helpers/stories.ts";

// A chore taken to Done the way the agent would: the gate, the test named for its criterion, a clean review.
function close(root: string, id: string) {
  closeReady(root, id);
  return runCli(root, ["story", "done", id]);
}

// Every step before Done.
function closeReady(root: string, id: string) {
  writeFiles(root, { [`test/${id}.test.js`]: "// it works\n" });
  ok(gateCli(root));
  ok(runCli(root, ["story", "verify", id, `AC-1=test/${id}.test.js`]));
  ok(runCli(root, ["story", "review", id, "--clean"]));
}

const testsOf = (id: string) => ({ id, fields: [`tests: [test/${id}.test.js]`, "feature: auth"] });

test("AC-1: story start --loop arms a loop in hitl mode with the story as its goal, and loop pause disarms it", async (t) => {
  const root = await loopProject(t);
  const armed = ok(arm(root));
  assert.match(armed.stdout, /^Started S-001\./);
  assert.match(armed.stdout, /Armed a loop in hitl mode, with the goal the story S-001\./);
  assert.match(armed.stdout, /Disarm it with "node \.doggo-stack\/bin\/doggo-stack\.mjs loop pause"\./);
  const record = loopFile(root) as Record<string, unknown>;
  assert.equal(record.mode, "hitl");
  assert.deepEqual(record.goal, { kind: "story", story: "S-001" });
  assert.equal(record.story, "S-001");
  assert.equal(record.gateRuns, 0);
  assert.equal(record.ended, null);
  assert.ok(Date.now() - Date.parse(record.armedAt as string) < 60_000);
  // The start is recorded as always, and the loop's base is the content the start saw.
  const checkpoint = checkpointFile(root) as { start: { files: Record<string, string> } };
  assert.deepEqual(record.base, checkpoint.start.files);

  // next works towards the loop's goal, in its mode.
  const next = nextJson(root);
  assert.equal(next.mode, "hitl");
  assert.deepEqual(next.goal, { kind: "story", name: "S-001" });

  const paused = ok(pause(root));
  assert.match(
    paused.stdout,
    /^Disarmed the loop armed at \S+ in hitl mode, with the goal the story S-001, on S-001\./,
  );
  assert.match(paused.stdout, /It ran for 0 minutes, and closed no story\./);
  assert.match(paused.stdout, /It had reached no limit\./);
  assert.equal(existsSync(join(root, LOOP_PATH)), false);
  // The story stays started: pausing changes only the loop.
  assert.deepEqual(checkpointFile(root), checkpoint);
  assert.deepEqual(nextJson(root).goal, { kind: "project", name: null });

  const again = ok(pause(root));
  assert.equal(again.stdout, "No loop is armed. Nothing to do.\n");
});

test("AC-1: the mode and the goal can be given, the config's loop.mode is the default, and next can override both", async (t) => {
  const root = await loopProject(t, {
    loop: { mode: "unattended" },
    stories: [{ fields: ["tests: []", "feature: auth"] }, { id: "S-002", fields: ["tests: []", "feature: auth"] }],
  });
  commitAll(root);
  ok(arm(root));
  assert.equal(loopFile(root)?.mode, "unattended");
  ok(pause(root));

  const armed = ok(arm(root, "S-001", "--mode", "hitl", "--feature=auth"));
  assert.match(armed.stdout, /S-001 is started already, since \S+, and its start is kept\./);
  assert.match(armed.stdout, /Armed a loop in hitl mode, with the goal every story of the feature auth\./);
  assert.deepEqual(loopFile(root)?.goal, { kind: "feature", feature: "auth" });
  const next = nextJson(root);
  assert.equal(next.mode, "hitl");
  assert.deepEqual(next.goal, { kind: "feature", name: "auth" });
  const overridden = nextJson(root, "--mode", "unattended", "--story", "S-002");
  assert.equal(overridden.mode, "unattended");
  assert.deepEqual(overridden.goal, { kind: "story", name: "S-002" });
});

test("AC-1: a second loop in the same working tree is refused, naming the first, and nothing changes", async (t) => {
  const root = await loopProject(t, { stories: [{}, { id: "S-002" }] });
  ok(arm(root, "S-001", "--mode", "unattended"));
  const before = snapshot(root);
  for (const id of ["S-001", "S-002"]) {
    const second = arm(root, id);
    assert.equal(second.status, 1);
    assert.match(
      second.stderr,
      /^doggo-stack story start: a loop is armed already in this working tree, armed at \S+ in unattended mode, with the goal the story S-001, on S-001\. One loop runs at a time\. Disarm it with "node \.doggo-stack\/bin\/doggo-stack\.mjs loop pause" first\.\n$/,
    );
  }
  assert.equal(firstDifference(before, snapshot(root)), null);
});

test("AC-1: arming on a story that is started already keeps its start, and its part of the run begins then", async (t) => {
  const root = await loopProject(t);
  ok(runCli(root, ["story", "start", "S-001"]));
  const checkpoint = checkpointFile(root);
  writeFiles(root, { "src/early.js": "// written before the loop\n" });
  ok(arm(root));
  assert.deepEqual(checkpointFile(root), checkpoint);
  // The file written before the loop is in its base, so it is not counted as changed by the run.
  assert.ok(Object.hasOwn(loopFile(root)?.base as object, "src/early.js"));
  // A plain start while the loop is on the story changes nothing.
  const before = snapshot(root);
  assert.match(ok(runCli(root, ["story", "start", "S-001"])).stdout, /Nothing was changed\./);
  assert.equal(firstDifference(before, snapshot(root)), null);
});

test("AC-1: while a loop is armed, a story outside its goal does not start, and one inside it moves the run on", async (t) => {
  const root = await loopProject(t, {
    loop: { maxStoriesPerRun: 5 },
    stories: [testsOf("S-001"), testsOf("S-002"), { id: "S-003", fields: ["tests: []", "feature: billing"] }],
  });
  ok(arm(root, "S-001", "--feature", "auth"));
  says(root, "lint", "fail: once");
  assert.equal(gateCli(root).status, 1);
  says(root, "lint", "ok");
  const done = close(root, "S-001");
  assert.equal(done.status, 0, done.stderr);
  const between = loopFile(root) as Record<string, unknown>;
  assert.deepEqual(between.done, ["S-001"]);
  // Between stories the run is on none, so nothing names the story that is Done as the one it is on.
  assert.equal(between.story, null);
  assert.equal(between.base, null);
  assert.equal(between.ended, null);
  assert.equal(nextJson(root).action, "start");

  const outside = runCli(root, ["story", "start", "S-003"]);
  assert.equal(outside.status, 1);
  assert.match(
    outside.stderr,
    /a loop is armed with the goal every story of the feature auth, and S-003 is not part of it\. Disarm the loop with "node \.doggo-stack\/bin\/doggo-stack\.mjs loop pause" first, or start a story of its goal\./,
  );
  assert.equal(checkpointFile(root, "S-003"), null);

  const moved = ok(runCli(root, ["story", "start", "S-002"]));
  assert.match(moved.stdout, /The loop moves on to S-002\./);
  const record = loopFile(root) as Record<string, unknown>;
  assert.equal(record.story, "S-002");
  // What the run counts for a story starts again with the next story.
  assert.equal(record.gateRuns, 0);
  assert.deepEqual(record.failing, {});
  assert.equal(record.lastFailure, null);
  assert.deepEqual(record.base, (checkpointFile(root, "S-002") as { start: { files: unknown } }).start.files);
});

test("AC-5: the run ends after loop.maxStoriesPerRun stories are Done, and next says stop", async (t) => {
  const root = await loopProject(t, {
    loop: { maxStoriesPerRun: 2 },
    stories: [testsOf("S-001"), testsOf("S-002"), testsOf("S-003")],
  });
  ok(arm(root, "S-001", "--feature", "auth"));
  assert.equal(close(root, "S-001").status, 0);
  assert.equal(nextJson(root).action, "start");
  ok(runCli(root, ["story", "start", "S-002"]));
  const second = close(root, "S-002");
  assert.equal(second.status, 0, second.stderr);
  assert.match(
    second.stdout,
    /A limit of the loop was reached\. 2 stories are Done in this run \(S-001, S-002\), and loop\.maxStoriesPerRun is 2\. The run has ended\./,
  );
  assert.deepEqual((loopFile(root) as { ended: { why: string } }).ended.why, "stories");

  const stop = nextJson(root);
  assert.equal(stop.action, "stop");
  assert.equal(stop.who, "agent");
  assert.equal(stop.command, "node .doggo-stack/bin/doggo-stack.mjs loop pause");
  assert.match(stop.reason as string, /2 stories are Done in this run/);
  // A stopped run starts nothing more, and no story is blocked: the run did what it was armed for.
  const third = runCli(root, ["story", "start", "S-003"]);
  assert.equal(third.status, 1);
  assert.match(third.stderr, /the loop's run has ended\. 2 stories are Done in this run/);
  assert.equal(checkpointFile(root, "S-003"), null);

  const paused = ok(pause(root));
  assert.match(paused.stdout, /closed S-001, S-002\./);
  assert.match(paused.stdout, /It ended at a limit\. 2 stories are Done in this run/);
  assert.doesNotMatch(paused.stdout, /blocked/);
  assert.equal(nextJson(root).action, "start");
});

test("AC-5: with one story as the goal, Done ends the run with the goal met, and next says finished", async (t) => {
  const root = await loopProject(t, { loop: { maxStoriesPerRun: 3 }, stories: [testsOf("S-001"), testsOf("S-002")] });
  ok(arm(root));
  const done = close(root, "S-001");
  assert.equal(done.status, 0, done.stderr);
  assert.match(done.stdout, /The goal is met: the story S-001 is Done\. The run has ended\./);
  const finished = nextJson(root);
  assert.equal(finished.action, "finished");
  assert.equal(finished.command, "node .doggo-stack/bin/doggo-stack.mjs loop pause");
  assert.match(ok(pause(root)).stdout, /It ended with its goal met: the story S-001\./);
});

test("AC-6: uninstall refuses while a loop is armed, says how to disarm it, and removes nothing", async (t) => {
  const root = await loopProject(t);
  ok(arm(root));
  const before = snapshot(root);
  const refused = runCli(root, ["uninstall", "--yes"]);
  assert.equal(refused.status, 1);
  assert.match(
    refused.stderr,
    /^doggo-stack uninstall: a loop is armed in this project, armed at \S+ in hitl mode, with the goal the story S-001, on S-001\. Nothing was removed\. Disarm it with "node \.doggo-stack\/bin\/doggo-stack\.mjs loop pause", then run "node \.doggo-stack\/bin\/doggo-stack\.mjs uninstall" again\.\n$/,
  );
  assert.equal(firstDifference(before, snapshot(root)), null);

  // A record that cannot be read is refused the same way, since it may be a run in progress.
  writeFiles(root, { [LOOP_PATH]: "{ not json" });
  const unreadable = runCli(root, ["uninstall", "--yes"]);
  assert.equal(unreadable.status, 1);
  assert.match(unreadable.stderr, /the loop's record, \.doggo-stack\/local\/loop\.json, is here and cannot be read/);
  assert.match(ok(pause(root)).stdout, /could not be read \(it is not valid JSON\), and was removed/);
  assert.match(ok(runCli(root, ["uninstall", "--yes"])).stdout, /DOGGO Stack was taken out of this project\./);
});

test("AC-1: a loop's record that cannot be read is for a person, and nothing works the story until it is removed", async (t) => {
  const root = await loopProject(t);
  ok(arm(root));
  writeFiles(root, { [LOOP_PATH]: `${JSON.stringify({ schema: 1, mode: "hitl" })}\n` });
  const next = nextJson(root);
  assert.equal(next.action, "repair");
  assert.equal(next.command, "node .doggo-stack/bin/doggo-stack.mjs loop pause");
  assert.match(next.reason as string, /cannot be read \(it has no "goal"\)/);
  const gate = gateCli(root);
  assert.equal(gate.status, 1);
  assert.match(
    gate.stderr,
    /its limits cannot be counted\. Remove it with "node \.doggo-stack\/bin\/doggo-stack\.mjs loop pause"/,
  );
  const second = arm(root);
  assert.equal(second.status, 1);
  assert.match(second.stderr, /is here and cannot be read/);
});

test("AC-1: the loop's options are refused where they do not belong", async (t) => {
  const root = await loopProject(t, { stories: [{ fields: ["tests: []", "feature: auth"] }] });
  const cases: [string[], RegExp][] = [
    [["--mode", "hitl"], /--mode and --feature arm a loop, and are given with --loop\./],
    [["--feature", "auth"], /--mode and --feature arm a loop, and are given with --loop\./],
    [["--loop", "--mode", "yolo"], /--mode is hitl or unattended, and was given "yolo"\./],
    [["--loop", "--feature", "Auth"], /"Auth" is not a feature name/],
    [["--loop=yes"], /--loop takes no value\./],
  ];
  for (const [options, message] of cases) {
    const result = runCli(root, ["story", "start", "S-001", ...options]);
    assert.equal(result.status, 2, options.join(" "));
    assert.match(result.stderr, message);
  }
  const other = arm(root, "S-001", "--feature", "billing");
  assert.equal(other.status, 1);
  assert.match(other.stderr, /S-001 is not part of the feature billing/);
  assert.equal(checkpointFile(root), null);
  const loop = runCli(root, ["loop"]);
  assert.equal(loop.status, 2);
  assert.match(loop.stderr, /doggo-stack loop: say what to do\. It takes: pause\./);
  assert.match(runCli(root, ["loop", "stop"]).stderr, /unknown subcommand "stop"\. It takes: pause\./);
  assert.match(runCli(root, ["loop", "pause", "--now"]).stderr, /unknown option/);
});

test("AC-1: a run that moves on to a story without Done, as after a damaged checkpoint is deleted, counts afresh", async (t) => {
  const root = await loopProject(t, {
    stories: [{ fields: ["tests: []", "feature: auth"] }, { id: "S-002", fields: ["tests: []", "feature: auth"] }],
  });
  ok(arm(root, "S-001", "--feature", "auth"));
  says(root, "lint", "fail: once");
  assert.equal(gateCli(root).status, 1);
  assert.deepEqual(loopFile(root)?.failing, { lint: 1 });
  // A person deletes S-001's checkpoint, as the CLI says to when one cannot be read, and the run moves on.
  rmSync(join(root, checkpointPath("S-001")));
  ok(runCli(root, ["story", "start", "S-002"]));
  const record = loopFile(root) as Record<string, unknown>;
  assert.equal(record.story, "S-002");
  assert.equal(record.gateRuns, 0);
  assert.deepEqual(record.failing, {});
  assert.equal(record.lastFailure, null);
});

// ---------------------------------------------------------------- S-034: the preconditions of an unattended run

const unattended = (root: string, env: Record<string, string>, id = "S-001") =>
  runCli(root, ["story", "start", id, "--loop", "--mode", "unattended"], { env });
const refusedWith = (result: { status: number; stderr: string }) => {
  assert.equal(result.status, 1, result.stderr);
  assert.match(result.stderr, /^doggo-stack story start: an unattended run cannot be armed here\. /);
  return result.stderr;
};

test("S-034 AC-1: an unattended run is not armed on changes that are not committed, which it names, and ignored files do not count", async (t) => {
  const root = await loopProject(t);
  commitAll(root);
  const env = currentClaude();
  writeFiles(root, { "checks/probe.js": "// changed\n", "notes/draft.md": "draft\n", "ran.txt": "lint\n" });
  const before = snapshot(root);
  const stderr = refusedWith(unattended(root, env));
  assert.match(
    stderr,
    /The working tree has changes that are not committed: checks\/probe\.js, notes\/draft\.md\. A person commits them or stashes them, so that everything the run changes is its own work\.\n$/,
  );
  assert.doesNotMatch(stderr, /ran\.txt/, "git ignores it");
  assert.equal(firstDifference(before, snapshot(root)), null);
  assert.equal(loopFile(root), null);
  commitAll(root);
  assert.match(ok(unattended(root, env)).stdout, /Armed a loop in unattended mode, with the goal the story S-001\./);
});

test("S-034 AC-2: an unattended run is not armed while another loop is, which it names", async (t) => {
  const root = await loopProject(t, { stories: [{}, { id: "S-002" }] });
  ok(arm(root, "S-001"));
  const before = snapshot(root);
  const second = unattended(root, currentClaude(), "S-002");
  assert.equal(second.status, 1);
  assert.match(
    second.stderr,
    /a loop is armed already in this working tree, armed at \S+ in hitl mode, with the goal the story S-001, on S-001\. One loop runs at a time\. Disarm it with "node \.doggo-stack\/bin\/doggo-stack\.mjs loop pause" first\./,
  );
  assert.equal(firstDifference(before, snapshot(root)), null);
});

test("S-034 AC-3: an unattended run is not armed on a Claude Code that lacks a capability, or does not say its version", async (t) => {
  const root = await loopProject(t);
  commitAll(root);
  const before = snapshot(root);
  const old = "2.0.30";
  const lacking = CAPABILITIES.filter((capability) => compareVersions(old, capability.since ?? "0") < 0);
  assert.ok(lacking.length > 1, "the old version lacks more than one");
  const stderr = refusedWith(unattended(root, fakeClaude(t, `${old} (Claude Code)`)));
  assert.match(stderr, new RegExp(`Claude Code ${old.replace(/\./g, "\\.")} lacks what unattended mode needs: `));
  for (const capability of lacking)
    assert.ok(stderr.includes(`${capability.name}, from ${capability.since}`), capability.id);
  const newest = lacking
    .map((capability) => capability.since ?? "")
    .sort(compareVersions)
    .at(-1);
  assert.ok(stderr.includes(`Update Claude Code to ${newest} or later.`), stderr);

  for (const env of [fakeClaude(t, "command not found", 127), fakeClaude(t, "Claude Code")]) {
    const silent = refusedWith(unattended(root, env));
    assert.match(
      silent,
      /Claude Code was not found, or did not say its version, so what it can do cannot be checked\. Check that Claude Code runs here and says its version\./,
    );
  }
  assert.equal(firstDifference(before, snapshot(root)), null);
});

test("S-034 AC-4: an unattended run is not armed on an approval that no longer matches the criteria or the gates", async (t) => {
  const root = await loopProject(t);
  const story = readFileSync(join(root, storyPath("S-001")), "utf8");
  writeFiles(root, { [storyPath("S-001")]: story.replace("| It works |", "| It works, and fast |") });
  commitAll(root);
  const before = snapshot(root);
  const stale = unattended(root, currentClaude());
  assert.equal(stale.status, 1);
  assert.match(
    stale.stderr,
    /S-001's approval is out of date: .*Approve it in a terminal with "node \.doggo-stack\/bin\/doggo-stack\.mjs story approve S-001"\./,
  );
  assert.equal(firstDifference(before, snapshot(root)), null);

  const gates = await loopProject(t);
  const config = JSON.parse(readFileSync(join(gates, CONFIG), "utf8"));
  config.gates[0].timeoutMinutes = 3;
  writeFiles(gates, { [CONFIG]: `${JSON.stringify(config, null, 2)}\n` });
  commitAll(gates);
  const moved = unattended(gates, currentClaude());
  assert.equal(moved.status, 1);
  assert.match(
    moved.stderr,
    /S-001's approval is out of date: the gate settings changed after it was approved on \S+\. Approve it in a terminal with "node \.doggo-stack\/bin\/doggo-stack\.mjs story approve S-001"\./,
  );
});

test("S-034 AC-5: every failing precondition is named with what to do, nothing changes, and once they hold the loop is armed as before", async (t) => {
  const root = await loopProject(t);
  writeFiles(root, { "notes/draft.md": "draft\n" });
  const before = snapshot(root);
  const stderr = refusedWith(unattended(root, fakeClaude(t, "2.0.30 (Claude Code)")));
  assert.match(
    stderr,
    /The working tree has changes that are not committed: .* A person commits them or stashes them, .* Claude Code 2\.0\.30 lacks what unattended mode needs: .* Update Claude Code to \S+ or later\.\n$/,
  );
  assert.equal(firstDifference(before, snapshot(root)), null);
  commitAll(root);
  const armed = ok(unattended(root, currentClaude()));
  assert.match(armed.stdout, /^Started S-001\./m);
  assert.match(
    armed.stdout,
    /Armed a loop in unattended mode, with the goal the story S-001\. Its limits are counted from now\./,
  );
  assert.equal(loopFile(root)?.mode, "unattended");
});

test("S-034 AC-6: a loop armed with a person in it asks none of this: not the tree, and not the agent", async (t) => {
  const root = await loopProject(t);
  writeFiles(root, { "notes/draft.md": "draft\n" });
  const mark = join(root, "..", `${Date.now()}-asked.txt`);
  t.after(() => rmSync(mark, { force: true }));
  const armed = runCli(root, ["story", "start", "S-001", "--loop"], {
    env: fakeClaude(t, "2.0.30 (Claude Code)", 0, mark),
  });
  assert.match(ok(armed).stdout, /Armed a loop in hitl mode/);
  assert.ok(!existsSync(mark), "the agent's version is not asked");
});

// ---------------------------------------------------------------- S-035: the hook integrity check

const LOCAL_SETTINGS = ".claude/settings.local.json";
const literal = (text: string) => text.replace(/[.*+?^${}()|[\]\\/]/g, "\\$&");

interface Settings {
  hooks: Record<string, { matcher?: string }[]>;
  permissions: Record<string, string[]>;
  disableAllHooks?: boolean;
}

// Changes one of the project's Claude Code settings files as a person or a tool might.
function editSettings(root: string, change: (settings: Settings) => void, path = SETTINGS): void {
  const settings = existsSync(join(root, path)) ? JSON.parse(read(root, path)) : {};
  change(settings);
  writeFiles(root, { [path]: `${JSON.stringify(settings, null, 2)}\n` });
}

const STOP_MISSING =
  'DOGGO Stack\'s entry is missing from .claude/settings.json: the one in hooks.Stop. Run "node .doggo-stack/bin/doggo-stack.mjs init" to add it again.';

const WARNING = [
  "Warning: DOGGO Stack's hooks are not all in place, so this run is not guarded as it should be:",
  `  - ${STOP_MISSING}`,
  'Run "node .doggo-stack/bin/doggo-stack.mjs doctor" to see the install as a whole. An unattended run would refuse to start or go on.',
].join("\n");

test("S-035 AC-1: an unattended run is not armed without DOGGO Stack's hook entries, permission rules and runtime as doctor finds them, each named with what puts it right", async (t) => {
  const root = await loopProject(t);
  const [settings, runtime] = [read(root, SETTINGS), read(root, RUNTIME)];
  editSettings(root, (changed) => {
    delete changed.hooks.Stop;
    changed.permissions.deny = changed.permissions.deny?.filter((rule) => rule !== "Bash(gh pr merge *)") ?? [];
    const guard = changed.hooks.PreToolUse?.find((entry) => JSON.stringify(entry).includes(RUNTIME));
    if (guard) guard.matcher = "Bash";
  });
  // A changed skill is doctor's to report, and a run does not rely on it.
  writeFiles(root, { [RUNTIME]: `${runtime}// changed\n`, ".claude/skills/doghouse/SKILL.md": "mine\n" });
  commitAll(root);
  const before = snapshot(root);
  const stderr = refusedWith(unattended(root, currentClaude()));
  // The runtime was changed, so nobody is told to run it: the package puts each entry back.
  const { runtime: installed } = JSON.parse(read(root, MANIFEST)) as { runtime: string };
  const init = `Run "npx doggo-stack@${installed} init" to add it again.`;
  const missing = "DOGGO Stack's entry is missing from .claude/settings.json:";
  assert.ok(stderr.includes(`${missing} the one in hooks.Stop. ${init}`), stderr);
  assert.ok(stderr.includes(`${missing} "Bash(gh pr merge *)" in permissions.deny. ${init}`), stderr);
  assert.doesNotMatch(stderr, /node \.doggo-stack/);
  assert.ok(
    stderr.includes(
      "DOGGO Stack's entry in .claude/settings.json was changed: the one in hooks.PreToolUse. It is left as it is",
    ),
    stderr,
  );
  assert.ok(
    stderr.includes(`The runtime ${RUNTIME} does not match its recorded hash, and hooks run this file.`),
    stderr,
  );
  assert.doesNotMatch(stderr, /SKILL\.md/);
  assert.equal(firstDifference(before, snapshot(root)), null);

  // Each problem is doctor's, in doctor's words.
  const doctor = runCli(root, ["doctor"], { env: currentClaude() });
  const problems = [...doctor.stdout.matchAll(/^ {2}problem {2}(.*)\. Next: (.*)$/gm)].filter(
    ([, text]) => !text?.includes("SKILL.md"),
  );
  assert.equal(problems.length, 4, doctor.stdout);
  for (const [, text = "", next = ""] of problems) assert.ok(stderr.includes(`${text.slice(1)}. ${next}`), text);

  writeFiles(root, { [SETTINGS]: settings, [RUNTIME]: runtime });
  commitAll(root);
  assert.match(ok(unattended(root, currentClaude())).stdout, /Armed a loop in unattended mode/);
});

test("S-035 AC-2: an unattended run is not armed while either of the project's settings files turns every hook off", async (t) => {
  const root = await loopProject(t);
  for (const path of [SETTINGS, LOCAL_SETTINGS]) {
    editSettings(root, (settings) => Object.assign(settings, { disableAllHooks: true }), path);
    commitAll(root);
    const stderr = refusedWith(unattended(root, currentClaude()));
    assert.match(
      stderr,
      new RegExp(
        `${literal(path)} turns every hook off with "disableAllHooks", DOGGO Stack's guard and stop gate included\\. ` +
          `Take "disableAllHooks" out of ${literal(path)}\\.\\n$`,
      ),
    );
    assert.equal(loopFile(root), null);
    editSettings(root, (settings) => Object.assign(settings, { disableAllHooks: false }), path);
  }
  commitAll(root);
  assert.match(ok(unattended(root, currentClaude())).stdout, /Armed a loop in unattended mode/);
});

test("S-035 AC-3: while an unattended run is armed, next says stop and Done closes nothing for as long as a hook is not in place", async (t) => {
  const root = await loopProject(t, { stories: [testsOf("S-001")] });
  ok(arm(root, "S-001", "--mode", "unattended"));
  closeReady(root, "S-001");
  const settings = read(root, SETTINGS);
  editSettings(root, (changed) => delete changed.hooks.Stop);
  const stopped = nextJson(root);
  assert.equal(stopped.action, "stop");
  assert.equal(
    stopped.reason,
    `The unattended run relies on DOGGO Stack's hooks, and they are not all in place. ${STOP_MISSING}`,
  );
  assert.equal(stopped.command, "node .doggo-stack/bin/doggo-stack.mjs loop pause");
  const before = snapshot(root);
  const refused = runCli(root, ["story", "done", "S-001"]);
  assert.equal(refused.status, 1, refused.stdout);
  assert.equal(
    refused.stderr,
    "doggo-stack story done: S-001 is not closed: an unattended run is armed, and it relies on DOGGO Stack's hooks, " +
      `which are not all in place. ${STOP_MISSING}\n`,
  );
  assert.equal(firstDifference(before, snapshot(root)), null);

  // Every hook turned off is the same.
  writeFiles(root, { [SETTINGS]: settings });
  editSettings(root, (changed) => Object.assign(changed, { disableAllHooks: true }), LOCAL_SETTINGS);
  assert.match(String(nextJson(root).reason), /\.claude\/settings\.local\.json turns every hook off/);
  assert.match(runCli(root, ["story", "done", "S-001"]).stderr, /S-001 is not closed: /);

  rmSync(join(root, LOCAL_SETTINGS));
  assert.equal(nextJson(root).action, "done");
  const closed = ok(runCli(root, ["story", "done", "S-001"]));
  assert.match(closed.stdout, /^S-001 is Done/);
  assert.equal(closed.stderr, "");
});

test("S-035 AC-4: with a person in the loop, arming and Done go on, with a warning that names each problem and doctor", async (t) => {
  const root = await loopProject(t, { stories: [testsOf("S-001")] });
  editSettings(root, (changed) => delete changed.hooks.Stop);
  const armed = ok(arm(root));
  assert.match(armed.stdout, /Armed a loop in hitl mode/);
  assert.equal(armed.stderr, `${WARNING}\n`);
  assert.notEqual(nextJson(root).action, "stop");
  const closed = ok(close(root, "S-001"));
  assert.match(closed.stdout, /^S-001 is Done/);
  assert.equal(closed.stderr, `${WARNING}\n`);
});

// ---------------------------------------------------------------- S-040: the commit authorisation

// Sets the project's standing authorisations, as a person would in the config.
function setStanding(root: string, standing: { commit?: boolean; commitOnDefaultBranch?: boolean }): void {
  const config = JSON.parse(read(root, CONFIG));
  writeFiles(root, { [CONFIG]: `${JSON.stringify({ ...config, policy: { ...config.policy, standing } }, null, 2)}\n` });
}

// What the guard that init installed decides on a shell command, as Claude Code would call it.
function guardOn(root: string, command: string): string | null {
  const settings = JSON.parse(read(root, SETTINGS)) as { hooks: { PreToolUse: { hooks: { command: string }[] }[] } };
  const entry = settings.hooks.PreToolUse.find((item) => item.hooks[0]?.command.includes(".doggo-stack/bin"));
  const result = spawnSync("sh", ["-c", entry?.hooks[0]?.command ?? ""], {
    cwd: root,
    env: { ...process.env, CLAUDE_PROJECT_DIR: root },
    encoding: "utf8",
    input: JSON.stringify({
      hook_event_name: "PreToolUse",
      cwd: root,
      tool_name: "Bash",
      tool_input: { command },
      session_id: "session-1",
      permission_mode: "acceptEdits",
    }),
  });
  return result.stdout === "" ? null : JSON.parse(result.stdout).hookSpecificOutput.permissionDecision;
}

const shellIn = (root: string, command: string) => {
  const result = spawnSync("sh", ["-c", command], { cwd: root, encoding: "utf8" });
  assert.equal(result.status, 0, result.stdout + result.stderr);
};

test("S-040 AC-1: with the commit authorisation on, an unattended run is armed on a default branch only when the second setting is on too", async (t) => {
  const root = await loopProject(t);
  setStanding(root, { commit: true });
  commitAll(root);
  const refused = refusedWith(unattended(root, currentClaude()));
  assert.match(
    refused,
    /The commit authorisation, policy\.standing\.commit, is on, and the branch main is a default branch, and policy\.standing\.commitOnDefaultBranch is off\. Switch to a branch for the run's work, such as one made with "git switch -c <name>", or turn policy\.standing\.commitOnDefaultBranch on in \.doggo-stack\/config\.json\./,
  );
  assert.equal(loopFile(root), null, "nothing was armed");
  // A branch of its own.
  git(root, "switch", "-q", "-c", "story/s-001");
  ok(unattended(root, currentClaude()));
  ok(pause(root));
  // The default branch, with the second setting on.
  git(root, "switch", "-q", "main");
  setStanding(root, { commit: true, commitOnDefaultBranch: true });
  commitAll(root);
  ok(unattended(root, currentClaude()));
  ok(pause(root));
  // With the authorisation off, the run commits nothing, so the branch does not matter.
  setStanding(root, {});
  commitAll(root);
  ok(unattended(root, currentClaude()));
});

test("S-040 AC-2, AC-3: once a story is Done, next gives the commit, the guard lets it through, and denies any other", async (t) => {
  const root = await loopProject(t, { stories: [testsOf("S-001")] });
  setStanding(root, { commit: true });
  git(root, "switch", "-q", "-c", "story/s-001");
  ok(arm(root, "S-001", "--mode", "unattended"));
  // Before Done, a commit is denied.
  closeReady(root, "S-001");
  assert.equal(guardOn(root, 'git commit -am "early"'), "deny");
  ok(runCli(root, ["story", "done", "S-001"]));
  const next = nextJson(root);
  assert.equal(next.action, "commit");
  assert.equal(next.who, "agent");
  assert.equal(next.story, "S-001");
  assert.equal(next.command, 'git add -A && git commit -m "S-001: Sign in with email"');
  // Another commit than the one it gives is denied, and so is a push.
  for (const command of ["git commit --amend --no-edit", "git commit --no-verify -m x", "git merge main", "git push"])
    assert.equal(guardOn(root, command), "deny", command);
  assert.equal(guardOn(root, String(next.command)), null);
  shellIn(root, String(next.command));
  assert.equal(git(root, "status", "--porcelain"), "", "everything the run did is in the commit");
  assert.equal(git(root, "log", "-1", "--format=%s").trim(), "S-001: Sign in with email");
  // Once it is committed, the run goes on: here its goal is met.
  assert.equal(nextJson(root).action, "finished");
  assert.equal(guardOn(root, 'git commit --allow-empty -m "again"'), "deny");
});

test("S-040 AC-4: with the authorisation off, an unattended run ends after each story is Done, and says a commit is needed", async (t) => {
  const root = await loopProject(t, { loop: { maxStoriesPerRun: 5 }, stories: [testsOf("S-001"), testsOf("S-002")] });
  ok(arm(root, "S-001", "--mode", "unattended", "--feature", "auth"));
  closeReady(root, "S-001");
  const done = ok(runCli(root, ["story", "done", "S-001"]));
  const said =
    "S-001 is Done, and its work is not committed. The commit authorisation, policy.standing.commit, is off, so an unattended run ends after each story is Done: a person commits the work, then arms the next run.";
  assert.ok(done.stdout.includes(`${said} The run has ended.`), done.stdout);
  const next = nextJson(root);
  assert.equal(next.action, "stop");
  assert.equal(next.reason, said);
  assert.equal(guardOn(root, 'git commit -am "S-001"'), "deny");
  ok(pause(root));
  const record = JSON.parse(read(root, ".doggo-stack/local/run.json"));
  assert.equal(record.exit, "Waiting");
  assert.equal(record.why, said);
  // With a person in the loop, the run goes on as before: the agent asks before it commits.
  const hitl = await loopProject(t, { loop: { maxStoriesPerRun: 5 }, stories: [testsOf("S-001"), testsOf("S-002")] });
  ok(arm(hitl, "S-001", "--feature", "auth"));
  closeReady(hitl, "S-001");
  ok(runCli(hitl, ["story", "done", "S-001"]));
  assert.equal(nextJson(hitl).action, "start");
});

// ---------------------------------------------------------------- S-041: commit isolation

// A run of two stories of the feature auth, with the commit authorisation on, on a branch of its own, at S-001's Done.
async function atCommit(t: Parameters<typeof loopProject>[0], before: (root: string) => void = () => {}) {
  const root = await loopProject(t, { loop: { maxStoriesPerRun: 5 }, stories: [testsOf("S-001"), testsOf("S-002")] });
  setStanding(root, { commit: true });
  git(root, "switch", "-q", "-c", "story/auth");
  ok(arm(root, "S-001", "--mode", "unattended", "--feature", "auth"));
  before(root);
  closeReady(root, "S-001");
  ok(runCli(root, ["story", "done", "S-001"]));
  const next = nextJson(root);
  return { root, next };
}

// What the run's end and S-001's blocker say, once the loop is disarmed.
function endedBlocked(root: string): { why: string; blocker: { reason: string; do: string } } {
  ok(pause(root));
  const run = JSON.parse(read(root, ".doggo-stack/local/run.json"));
  assert.equal(run.exit, "Blocked");
  const checkpoint = JSON.parse(read(root, checkpointPath("S-001")));
  assert.equal(checkpoint.blocked?.reason, run.why, "the story is blocked with the run's reason");
  return { why: run.why, blocker: checkpoint.blocked };
}

test("S-041 AC-1: after the commit the tree is clean and holds what Done verified, and the run goes on to the next story", async (t) => {
  const { root, next } = await atCommit(t);
  assert.equal(next.action, "commit");
  shellIn(root, String(next.command));
  assert.equal(nextJson(root).action, "start");
  ok(runCli(root, ["story", "start", "S-002"]));
  assert.equal(loopFile(root)?.commit, null, "the check is over once the next story starts");
});

test("S-041 AC-1: a commit that leaves changes, or holds content Done did not verify, ends the run, and starts no further story", async (t) => {
  // Part of the work, committed.
  const part = await atCommit(t);
  shellIn(part.root, 'git add test && git commit -qm "S-001: part"');
  const left = nextJson(part.root);
  assert.equal(left.action, "stop");
  assert.match(
    String(left.reason),
    /^After the commit of S-001 the working tree still has changes, so the commit does not hold all that Done verified: .*S-001/,
  );
  const refused = runCli(part.root, ["story", "start", "S-002"]);
  assert.equal(refused.status, 1);
  assert.match(
    refused.stderr,
    /the loop's run has ended\. After the commit of S-001 the working tree still has changes/,
  );
  assert.match(
    refused.stderr,
    /S-001 is blocked for a person to look\. Nothing was pushed\. A person can undo the commit with "git reset --soft [0-9a-f]{12}"/,
  );
  assert.match(endedBlocked(part.root).why, /^After the commit of S-001 the working tree still has changes/);

  // A change made after Done, committed with the rest.
  const changed = await atCommit(t);
  writeFiles(changed.root, { "src/extra.js": "export const extra = 1;\n" });
  shellIn(changed.root, String(changed.next.command));
  const after = nextJson(changed.root);
  assert.equal(after.action, "stop");
  assert.match(
    String(after.reason),
    /^The content after the commit of S-001 is not the content its Done record verified: the fingerprint is sha256:[0-9a-f]{64}, and Done recorded sha256:[0-9a-f]{64}\.$/,
  );
  const { blocker } = endedBlocked(changed.root);
  assert.match(
    blocker.do,
    /A person can undo the commit with "git reset --soft [0-9a-f]{12}", which keeps the work in the tree\./,
  );
});

test("S-041 AC-2: a file that looks like a secret is never committed: the guard denies the commit, and the story is blocked naming it", async (t) => {
  const { root, next } = await atCommit(t, (at) => writeFiles(at, { ".env": "TOKEN=x\n" }));
  assert.equal(next.action, "stop");
  assert.equal(next.reason, "S-001's work holds .env, which matches paths.secrets, so the run does not commit it.");
  assert.equal(guardOn(root, 'git add -A && git commit -m "S-001: Sign in with email"'), "deny");
  const { why, blocker } = endedBlocked(root);
  assert.equal(why, next.reason);
  assert.match(
    blocker.do,
    /^A person takes it out of the work, or out of paths\.secrets in \.doggo-stack\/config\.json when it holds no secret, and commits the work\. Then unblock S-001 /,
  );
  assert.equal(git(root, "log", "-1", "--format=%s").trim(), "Ready for an unattended run", "nothing was committed");
});

test("S-041 AC-4: a secret that reached a commit anyway is found afterwards: the run ends, the story is blocked, and the message says how to undo it", async (t) => {
  const { root } = await atCommit(t, (at) => writeFiles(at, { "certs/dev.pem": "-----BEGIN PRIVATE KEY-----\n" }));
  // Committed where the guard was not asked, as a hook that is off would let it.
  shellIn(root, 'git add -A && git commit -qm "S-001: with a key"');
  const next = nextJson(root);
  assert.equal(next.action, "stop");
  assert.equal(next.reason, "The commit of S-001 holds certs/dev.pem, which matches paths.secrets.");
  assert.match(
    String(next.do),
    /Nothing was pushed\. A person can undo the commit with "git reset --soft [0-9a-f]{12}", which keeps the work in the tree, then take it out, and commit again\./,
  );
  assert.equal(guardOn(root, "git push origin story/auth"), "deny", "nothing is pushed");
  const refused = runCli(root, ["story", "start", "S-002"]);
  assert.equal(refused.status, 1);
  const { blocker } = endedBlocked(root);
  assert.match(blocker.reason, /^The commit of S-001 holds certs\/dev\.pem/);
  assert.match(blocker.do, /git reset --soft [0-9a-f]{12}/);
});

test("S-065: a commit that amends the one the run was on, or two commits, end the run, however the command was written", async (t) => {
  for (const command of [
    "git add -A && git commit -q --amen --no-edit",
    'git add test && git commit -qm "S-001: part" && git add -A && git commit -qm "S-001: rest"',
  ]) {
    const { root } = await atCommit(t);
    shellIn(root, command);
    const after = nextJson(root);
    assert.equal(after.action, "stop", command);
    assert.match(
      String(after.reason),
      /^The commit of S-001 is not one new commit on top of [0-9a-f]{12}, the commit the run was on when S-001 was Done: it was amended, or is more than one\.$/,
      command,
    );
    const { blocker } = endedBlocked(root);
    assert.match(
      blocker.do,
      /A person compares "git log" with [0-9a-f]{12}, and puts S-001's work in one commit on top of it\./,
    );
  }
});
