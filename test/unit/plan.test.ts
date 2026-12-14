// S-005: the install plan. What would be created, merged, adopted, skipped or refused, worked out by reading only.
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, realpathSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { claudeCode } from "../../src/adapters/claude-code/index.ts";
import type { TaggedOp } from "../../src/core/adapter.ts";
import { buildBundle, coreOps, desiredOps, RUNTIME_PATH } from "../../src/core/bundle.ts";
import { hashContent } from "../../src/core/hash.ts";
import type { MergedEntry } from "../../src/core/manifest.ts";
import { type Plan, planInstall } from "../../src/core/plan.ts";
import { POLICY_DEFAULTS } from "../../src/core/policy.ts";
import { type FixtureName, makeRepo, writeFiles } from "../helpers/fixtures.ts";
import { firstDifference, snapshot } from "../helpers/snapshot.ts";

type T = { after(fn: () => void): void };

// A sample of the content, one rule and one skill, so that what the planner does is tested apart from what ships.
// What ships is checked in content.test.ts.
const content = {
  "rules/doggo-stack.md": "# DOGGO Stack\n\nA rule.\n",
  "skills/doghouse/SKILL.md": "---\nname: doghouse\ndescription: A skill.\n---\n\nSteps.\n",
};
const runtime = Buffer.from("#!/usr/bin/env node\n// a stand in for the runtime\n");
const ops = () => desiredOps([claudeCode], content, runtime);

const RULE = ".claude/rules/doggo-stack.md";
const SKILL = ".claude/skills/doghouse/SKILL.md";
const SETTINGS = ".claude/settings.json";
const CONFIG = ".doggo-stack/config.json";

const actions = (plan: Plan) => Object.fromEntries(plan.items.map((item) => [item.path, item.action]));
const written = (plan: Plan) => (plan.tx.writes ?? []).map((change) => change.path).sort();

// Puts a plan on disk the plain way, to build the state "installed" without the installer.
function apply(root: string, plan: Plan): void {
  for (const change of plan.tx.writes ?? []) {
    mkdirSync(join(root, change.path, ".."), { recursive: true });
    writeFileSync(join(root, change.path), change.content);
  }
}

function installed(name: FixtureName, t: T): { root: string; plan: Plan } {
  const root = makeRepo(name, t);
  const plan = planInstall(root, ops(), null);
  apply(root, plan);
  return { root, plan };
}

test("the Claude Code adapter turns the bundle into a plan of operations and writes nothing", (t) => {
  const root = makeRepo("node-agent", t);
  const before = snapshot(root);
  const plan = claudeCode.render(buildBundle(content));
  assert.deepEqual(
    plan.map((op) => [op.kind, op.path, op.kind === "file" ? op.class : "merged"]),
    [
      ["file", RULE, "managed"],
      ["file", SKILL, "managed"],
      ["merge", SETTINGS, "merged"],
      ["merge", SETTINGS, "merged"],
      ["merge", SETTINGS, "merged"],
    ],
  );
  const [hook, guard, stop] = plan.filter((op) => op.kind === "merge");
  assert.ok(hook?.kind === "merge" && hook.op.format === "json-array-entry");
  assert.deepEqual(hook.op.pointer, ["hooks", "SessionStart"]);
  assert.equal(hook.op.marker, RUNTIME_PATH, "the entry is recognised by the runtime path in its command");
  assert.ok(JSON.stringify(hook.op.value).includes(RUNTIME_PATH));
  // The guard is called before the shell and the tools that change files only (S-029).
  assert.ok(guard?.kind === "merge" && guard.op.format === "json-array-entry");
  assert.deepEqual(guard.op.pointer, ["hooks", "PreToolUse"]);
  assert.equal((guard.op.value as { matcher: string }).matcher, "Bash|Edit|Write|MultiEdit|NotebookEdit");
  // The stop gate (S-030) has no matcher: a stop is a stop.
  assert.ok(stop?.kind === "merge" && stop.op.format === "json-array-entry");
  assert.deepEqual(stop.op.pointer, ["hooks", "Stop"]);
  assert.ok(!("matcher" in (stop.op.value as object)));
  assert.equal(firstDifference(before, snapshot(root)), null);
});

test("S-026: a subagent in the content becomes a managed file in .claude/agents", () => {
  const plan = claudeCode.render(buildBundle({ ...content, "agents/watchdog.md": "---\nname: watchdog\n---\n" }));
  const agent = plan.find((op) => op.path === ".claude/agents/watchdog.md");
  assert.ok(agent?.kind === "file" && agent.class === "managed", "the subagent is DOGGO Stack's own file");
  assert.equal(agent.content, "---\nname: watchdog\n---\n");
});

test("core adds the runtime, the project config and the ignore block", () => {
  const core = coreOps(runtime);
  assert.deepEqual(
    core.map((op) => [op.kind, op.path, op.kind === "file" ? op.class : "merged"]),
    [
      ["file", RUNTIME_PATH, "managed"],
      ["file", CONFIG, "seeded"],
      ["merge", ".gitignore", "merged"],
    ],
  );
  assert.equal(RUNTIME_PATH, ".doggo-stack/bin/doggo-stack.mjs");
  const [runtimeOp] = core;
  assert.ok(runtimeOp?.kind === "file" && runtimeOp.mode === 0o755, "the runtime can be run directly");
});

test("every operation says which adapter asked for it", () => {
  assert.deepEqual(
    ops().map((op) => op.adapter),
    ["core", "core", "core", "claude-code", "claude-code", "claude-code", "claude-code", "claude-code"],
  );
});

test("in an empty repo everything is created, and the plan lists the folders it makes", (t) => {
  const root = makeRepo("empty", t);
  const before = snapshot(root);
  const plan = planInstall(root, ops(), null);
  assert.deepEqual(actions(plan), {
    [RUNTIME_PATH]: "create",
    [CONFIG]: "create",
    ".gitignore": "create",
    [RULE]: "create",
    [SKILL]: "create",
    [SETTINGS]: "create",
  });
  assert.deepEqual(
    plan.items.map((item) => item.class),
    ["managed", "seeded", "merged", "managed", "managed", "merged", "merged", "merged"],
  );
  assert.deepEqual(written(plan), [RUNTIME_PATH, CONFIG, RULE, SETTINGS, SKILL, ".gitignore"].sort());
  assert.deepEqual(plan.manifest.dirs, [
    ".claude",
    ".claude/rules",
    ".claude/skills",
    ".claude/skills/doghouse",
    ".doggo-stack/bin",
  ]);
  assert.equal(plan.manifest.entries.length, 6);
  assert.deepEqual(plan.collisions, []);
  assert.equal(plan.changes, true);
  assert.equal(firstDifference(before, snapshot(root)), null, "planning only reads");
});

test("a file of the user's that takes an entry is merged into, not created", (t) => {
  const withSettings = planInstall(makeRepo("node-agent", t), ops(), null);
  assert.equal(actions(withSettings)[SETTINGS], "merge");
  assert.equal(actions(withSettings)[".gitignore"], "create");
  assert.deepEqual(withSettings.manifest.dirs, [".claude/rules", ".claude/skills/doghouse", ".doggo-stack/bin"]);
  const settings = withSettings.manifest.entries.find((entry) => entry.path === SETTINGS) as MergedEntry;
  assert.equal(settings.created, false);
  assert.equal(settings.adapter, "claude-code");
  const [part] = settings.parts;
  assert.ok(part && part.text.length > 0 && part.hash === hashContent(part.text) && part.depth === 1);

  const withIgnore = planInstall(makeRepo("gitignore", t), ops(), null);
  assert.equal(actions(withIgnore)[".gitignore"], "merge");
  const ignore = withIgnore.manifest.entries.find((entry) => entry.path === ".gitignore") as MergedEntry;
  assert.equal(ignore.created, false);
  assert.equal(ignore.adapter, "core");
});

test("a file of the user's at one of our paths is a collision", (t) => {
  const plan = planInstall(makeRepo("collision", t), ops(), null);
  assert.equal(actions(plan)[RULE], "collision");
  assert.deepEqual(
    plan.collisions.map((item) => item.path),
    [RULE],
  );
  assert.ok(!written(plan).includes(RULE));
  assert.ok(!plan.manifest.entries.some((entry) => entry.path === RULE), "it is not recorded as ours");
});

test("our own content that is already in place is adopted, not rewritten", (t) => {
  const root = makeRepo("empty", t);
  writeFiles(root, { [RULE]: content["rules/doggo-stack.md"] ?? "" });
  const plan = planInstall(root, ops(), null);
  assert.equal(actions(plan)[RULE], "adopt");
  assert.ok(!written(plan).includes(RULE));
  assert.ok(plan.manifest.entries.some((entry) => entry.path === RULE && entry.class === "managed"));
});

test("once installed, every file is kept and nothing is left to do", (t) => {
  for (const name of ["empty", "node-agent", "gitignore", "mobile"] as const) {
    const { root, plan } = installed(name, t);
    const again = planInstall(root, ops(), plan.manifest);
    assert.deepEqual([...new Set(Object.values(actions(again)))], ["keep"], name);
    assert.deepEqual(written(again), []);
    assert.equal(again.changes, false);
    assert.deepEqual(again.manifest, plan.manifest, "the record does not change");
  }
});

test("when the manifest is lost, what is in place is recognised and nothing is added twice", (t) => {
  const { root, plan } = installed("node-agent", t);
  const again = planInstall(root, ops(), null);
  assert.deepEqual(actions(again), {
    [RUNTIME_PATH]: "adopt",
    [CONFIG]: "adopt",
    ".gitignore": "adopt",
    [RULE]: "adopt",
    [SKILL]: "adopt",
    [SETTINGS]: "adopt",
  });
  assert.deepEqual(written(again), []);
  assert.equal(again.changes, true, "the manifest itself is still to be written");
  const ignore = again.manifest.entries.find((entry) => entry.path === ".gitignore") as MergedEntry;
  assert.equal(ignore.created, true, "a file that holds only our entry is taken to be one we made");
  const settings = again.manifest.entries.find((entry) => entry.path === SETTINGS) as MergedEntry;
  assert.equal(settings.created, false);
  assert.deepEqual(
    settings.parts.map((part) => [part.text, part.depth]),
    [
      ["", null],
      ["", null],
      ["", null],
    ],
    "the exact text is no longer known",
  );
  for (const dir of plan.manifest.dirs) assert.ok(again.manifest.dirs.includes(dir), dir);
});

test("S-029: a permission rule found in place is the user's, unless the record is lost beside DOGGO Stack's own entry", (t) => {
  const withRules = () => desiredOps([claudeCode], content, runtime, undefined, null, POLICY_DEFAULTS);
  const merge = "permission:deny:Bash(gh pr merge *)";
  const itemOf = (plan: Plan) => plan.items.find((item) => item.part === merge);

  // Before any install, a rule the user wrote is theirs: not added twice, and not recorded.
  const root = makeRepo("node-agent", t);
  writeFiles(root, { [SETTINGS]: '{ "permissions": { "deny": ["Bash(gh pr merge *)"] } }\n' });
  const fresh = planInstall(root, withRules(), null);
  assert.equal(itemOf(fresh)?.action, "skip");
  assert.equal(itemOf(fresh)?.theirs, true);
  const parts = (plan: Plan) =>
    (plan.manifest.entries.find((entry) => entry.path === SETTINGS) as MergedEntry).parts.map((part) => part.id);
  assert.ok(!parts(fresh).includes(merge));

  // Installed, then the record is lost: DOGGO Stack's hook entry is still there, so the rules are recognised.
  const lost = makeRepo("node-agent", t);
  apply(lost, planInstall(lost, withRules(), null));
  const rebuilt = planInstall(lost, withRules(), null);
  assert.equal(itemOf(rebuilt)?.action, "adopt");
  assert.ok(parts(rebuilt).includes(merge));
  assert.deepEqual(written(rebuilt), [], "nothing is added twice");
});

test("a managed file the user edited is skipped and stays on record", (t) => {
  const { root, plan } = installed("empty", t);
  writeFiles(root, { [RULE]: "# changed by the user\n" });
  const again = planInstall(root, ops(), plan.manifest);
  assert.equal(actions(again)[RULE], "skip");
  assert.deepEqual(written(again), []);
  assert.deepEqual(
    again.manifest.entries.find((entry) => entry.path === RULE),
    plan.manifest.entries.find((entry) => entry.path === RULE),
  );
});

test("a managed file that went missing is created again", (t) => {
  const { root, plan } = installed("empty", t);
  rmSync(join(root, SKILL));
  const again = planInstall(root, ops(), plan.manifest);
  assert.equal(actions(again)[SKILL], "create");
  assert.deepEqual(written(again), [SKILL]);
});

test("a seeded file that is already there is left as it is, with or without a record", (t) => {
  const mine = '{ "schema": 1, "mine": true }\n';
  const fresh = makeRepo("empty", t);
  writeFiles(fresh, { [CONFIG]: mine });
  const plan = planInstall(fresh, ops(), null);
  assert.equal(actions(plan)[CONFIG], "skip");
  assert.ok(!written(plan).includes(CONFIG));
  const entry = plan.manifest.entries.find((item) => item.path === CONFIG);
  assert.ok(entry?.class === "seeded" && entry.hash !== hashContent(mine), "recorded, and known to be edited");
  assert.deepEqual(plan.collisions, []);

  const { root, plan: first } = installed("empty", t);
  writeFiles(root, { [CONFIG]: mine });
  assert.equal(actions(planInstall(root, ops(), first.manifest))[CONFIG], "keep");
});

test("a settings file that cannot be parsed is skipped, and the rest of the plan stands", (t) => {
  const root = makeRepo("empty", t);
  writeFiles(root, { [SETTINGS]: "{ not json" });
  const plan = planInstall(root, ops(), null);
  const item = plan.items.find((entry) => entry.path === SETTINGS);
  assert.equal(item?.action, "skip");
  assert.match(item?.note ?? "", /not valid JSON/);
  assert.ok(!written(plan).includes(SETTINGS));
  assert.deepEqual(plan.collisions, []);
  assert.equal(actions(plan)[RULE], "create");
  assert.ok(!plan.manifest.entries.some((entry) => entry.path === SETTINGS));
});

test("an entry of ours that the user changed is skipped and stays on record", (t) => {
  const { root, plan } = installed("node-agent", t);
  const settings = (plan.tx.writes ?? []).find((change) => change.path === SETTINGS);
  writeFiles(root, {
    [SETTINGS]: String(settings?.content).replace(
      "hook claude-code SessionStart",
      "hook claude-code SessionStart --mine",
    ),
  });
  const again = planInstall(root, ops(), plan.manifest);
  assert.equal(again.items.find((item) => item.part === "hook:session.start")?.action, "skip");
  assert.deepEqual(written(again), []);
  assert.deepEqual(
    again.manifest.entries.find((entry) => entry.path === SETTINGS),
    plan.manifest.entries.find((entry) => entry.path === SETTINGS),
  );
});

test("two entries for one file are added one after the other, in one write", (t) => {
  const root = makeRepo("empty", t);
  const entry = (id: string): TaggedOp => ({
    kind: "merge",
    adapter: "test",
    path: "tool.json",
    id,
    note: "",
    op: { format: "json-array-entry", pointer: ["hooks", id], value: { run: `ckf ${id}` }, marker: "ckf " },
  });
  const plan = planInstall(root, [entry("first"), entry("second")], null);
  assert.deepEqual(written(plan), ["tool.json"]);
  const text = String((plan.tx.writes ?? [])[0]?.content);
  assert.deepEqual(JSON.parse(text), { hooks: { first: [{ run: "ckf first" }], second: [{ run: "ckf second" }] } });
  const [recorded] = plan.manifest.entries as MergedEntry[];
  assert.deepEqual(
    recorded?.parts.map((part) => part.id),
    ["first", "second"],
  );
  assert.equal(recorded?.created, true);
  assert.equal(plan.items.length, 2);
});

test("a symbolic link at a target path, or on the way to it, is never written through", (t) => {
  const outside = realpathSync(mkdtempSync(join(tmpdir(), "doggo-stack-outside-")));
  t.after(() => rmSync(outside, { recursive: true, force: true }));
  const linkedFile = makeRepo("empty", t);
  mkdirSync(join(linkedFile, ".claude/rules"), { recursive: true });
  symlinkSync(join(outside, "elsewhere.md"), join(linkedFile, RULE));
  assert.equal(actions(planInstall(linkedFile, ops(), null))[RULE], "collision");

  const linkedFolder = makeRepo("empty", t);
  symlinkSync(outside, join(linkedFolder, ".claude"));
  const plan = planInstall(linkedFolder, ops(), null);
  assert.equal(actions(plan)[RULE], "collision");
  assert.equal(actions(plan)[SKILL], "collision");
  assert.equal(actions(plan)[SETTINGS], "skip");
  assert.deepEqual(
    written(plan).filter((path) => path.startsWith(".claude")),
    [],
  );
});

test("a file that is not text is not merged into", (t) => {
  const root = makeRepo("empty", t);
  writeFileSync(join(root, ".gitignore"), Buffer.from([0xff, 0xfe, 0x41, 0x0a]));
  const plan = planInstall(root, ops(), null);
  assert.equal(actions(plan)[".gitignore"], "skip");
  assert.ok(!written(plan).includes(".gitignore"));
});
