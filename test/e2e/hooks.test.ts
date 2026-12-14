// S-029: the policy rendered into Claude Code's own permission rules, and the guard hook that `init` installs.
// S-030: the stop gate. Like every hook, both fail open: on an error of their own they print nothing and exit 0.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, rmSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { estimateTokens } from "../../src/core/gates.ts";
import { POLICY_DEFAULTS } from "../../src/core/policy.ts";
import { ACTIONS, type Action, WHO } from "../../src/core/router.ts";
import { asksPerson, holdReason, STOP_REASON_TOKENS } from "../../src/core/stop.ts";
import { currentClaude } from "../helpers/agent.ts";
import { runCli } from "../helpers/cli.ts";
import { makeRepo, writeFiles } from "../helpers/fixtures.ts";
import { CONFIG, installedRepo, MANIFEST, read, SETTINGS } from "../helpers/install.ts";
import { arm, commitAll, editLoop, loopProject, minutesAgo, nextJson, ok, pause } from "../helpers/loop.ts";
import { snapshot } from "../helpers/snapshot.ts";
import { storyPath, writeStory } from "../helpers/stories.ts";
import { assertWithinHookBudget } from "../helpers/timing.ts";

interface Settings {
  permissions: { deny: string[]; ask: string[]; allow: string[] };
  hooks: {
    PreToolUse: { matcher?: string; hooks: { command: string }[] }[];
    Stop: { matcher?: string; hooks: { command: string }[] }[];
  };
}
const settings = (root: string) => JSON.parse(read(root, SETTINGS)) as Settings;

const bash = (command: string) => ({ tool_name: "Bash", tool_input: { command } });
const editing = (file_path: string, old_string = "a", new_string = "b") => ({
  tool_name: "Edit",
  tool_input: { file_path, old_string, new_string },
});

// Calls the guard as the entry init installed calls it, with the tool call on standard input.
function guard(root: string, call: object) {
  const entry = settings(root).hooks.PreToolUse.find((item) => item.hooks[0]?.command.includes(".doggo-stack/bin"));
  const command = entry?.hooks[0]?.command ?? "";
  const result = spawnSync("sh", ["-c", command], {
    cwd: root,
    env: { ...process.env, CLAUDE_PROJECT_DIR: root },
    encoding: "utf8",
    input: JSON.stringify({ hook_event_name: "PreToolUse", cwd: root, ...call }),
  });
  return { status: result.status, stdout: result.stdout, stderr: result.stderr };
}

const decision = (stdout: string) =>
  stdout === ""
    ? null
    : (JSON.parse(stdout) as { hookSpecificOutput: { permissionDecision: string; permissionDecisionReason: string } })
        .hookSpecificOutput;

test("AC-1: init writes the policy into the config and renders it as Claude Code's own deny and ask rules", (t) => {
  const root = installedRepo("node-agent", t);
  assert.deepEqual(JSON.parse(read(root, CONFIG)).policy, POLICY_DEFAULTS);
  const { permissions, hooks } = settings(root);
  // The local state is the guard's alone: a deny rule would keep the agent's sandbox from letting the CLI write it.
  assert.ok(!permissions.deny.some((rule) => rule.includes(".doggo-stack/local")), "S-032: no rule on the local state");
  for (const rule of [
    "Edit(/.doggo-stack/manifest.json)",
    "Edit(/.doggo-stack/approvals.json)",
    "Edit(/.doggo-stack/bin/**)",
    "Bash(gh pr merge *)",
    "Bash(git push --force*)",
    "Bash(git push * main)",
  ])
    assert.ok(permissions.deny.includes(rule), rule);
  for (const rule of [
    "Bash(rm -r*)",
    "Bash(git reset --hard*)",
    "Bash(npm publish*)",
    "Bash(terraform apply*)",
    "Bash(pnpm add *)",
    "Edit(/.doggo-stack/config.json)",
    "Edit(/.github/workflows/**)",
    "Edit(/.claude/settings.json)",
    "Edit(/.claude/settings.local.json)",
  ])
    assert.ok(permissions.ask.includes(rule), rule);
  // The user's own rule and hook stay where they were, first.
  assert.deepEqual(permissions.allow, ["Bash(npm test:*)", "Bash(node .doggo-stack/bin/doggo-stack.mjs *)"]);
  assert.equal(hooks.PreToolUse[0]?.matcher, "Bash");
  assert.equal(hooks.PreToolUse[1]?.matcher, "Bash|Edit|Write|MultiEdit|NotebookEdit");
  assert.match(hooks.PreToolUse[1]?.hooks[0]?.command ?? "", /hook claude-code PreToolUse$/);
});

test("AC-1: uninstall takes every rule out again, and the settings file is as it was, byte for byte", (t) => {
  const root = makeRepo("node-agent", t);
  const before = read(root, SETTINGS);
  ok(runCli(root, ["init", "--yes"]));
  ok(runCli(root, ["uninstall", "--yes"]));
  assert.equal(read(root, SETTINGS), before);
});

test("AC-1: a rule the user already had is theirs: init adds no second copy, and uninstall leaves it", (t) => {
  const root = makeRepo("node-agent", t);
  const own = read(root, SETTINGS).replace(
    '"allow": ["Bash(npm test:*)"]',
    '"allow": ["Bash(npm test:*)"],\n        "deny": ["Bash(gh pr merge *)"]',
  );
  writeFiles(root, { [SETTINGS]: own });
  const init = ok(runCli(root, ["init", "--yes"]));
  assert.match(init.stdout, /Skipped \.claude\/settings\.json: already in it, as yours; left as it is\./);
  assert.equal(settings(root).permissions.deny.filter((rule) => rule === "Bash(gh pr merge *)").length, 1);
  ok(runCli(root, ["uninstall", "--yes"]));
  assert.equal(read(root, SETTINGS), own);
});

test("AC-1: the policy in force decides the rules: a rule taken off the lists is not rendered", (t) => {
  const root = makeRepo("node-agent", t);
  const approval = POLICY_DEFAULTS.approval.filter((id) => id !== "deploy" && id !== "publish");
  writeFiles(root, {
    [CONFIG]: JSON.stringify({ schema: 1, policy: { never: [...POLICY_DEFAULTS.never, "publish"], approval } }),
  });
  ok(runCli(root, ["init", "--yes"]));
  const { permissions } = settings(root);
  assert.ok(!permissions.ask.some((rule) => rule.startsWith("Bash(firebase")), "deploy is off");
  assert.ok(permissions.deny.includes("Bash(npm publish*)"), "publish is never");
  assert.ok(!permissions.ask.includes("Bash(npm publish*)"));
});

test("AC-1: the plan shows the rules a line per kind, not one line each", (t) => {
  const root = makeRepo("node-agent", t);
  const plan = ok(runCli(root, ["init", "--dry-run"])).stdout;
  assert.match(
    plan,
    /merge +\.claude\/settings\.json +merged +adds a deny rule from the DOGGO Stack policy \(\d+ entries\)/,
  );
  assert.match(plan, /adds an ask rule from the DOGGO Stack policy \(\d+ entries\)/);
  assert.match(plan, /adds an allow rule for the DOGGO Stack runtime$/m);
  assert.ok(plan.split("\n").length < 60, "the plan stays short");
});

test("AC-2: the runtime is allowed, and the CLI still refuses an approval with no terminal", (t) => {
  const root = installedRepo("node-agent", t);
  assert.ok(settings(root).permissions.allow.includes("Bash(node .doggo-stack/bin/doggo-stack.mjs *)"));
  ok(runCli(root, ["story", "new", "Sign in with email"]));
  const approve = runCli(root, ["story", "approve", "S-001"]);
  assert.notEqual(approve.status, 0);
  assert.match(approve.stderr, /terminal/);
});

test("AC-3: through the installed entry, an edit to a record is denied with the command to use instead", (t) => {
  const root = installedRepo("node-agent", t);
  for (const path of [MANIFEST, ".doggo-stack/local/loop.json", `${root}/.doggo-stack/bin/doggo-stack.mjs`]) {
    const result = guard(root, editing(path));
    assert.equal(result.status, 0, result.stderr);
    assert.equal(decision(result.stdout)?.permissionDecision, "deny", path);
  }
  const denied = decision(guard(root, bash("node .doggo-stack/bin/doggo-stack.mjs story approve S-001")).stdout);
  assert.equal(denied?.permissionDecision, "deny");
  assert.match(denied?.permissionDecisionReason ?? "", /in their own terminal/);
});

test("AC-3: an approved story's criteria are locked against an edit, and its notes are not", async (t) => {
  const root = await loopProject(t, { stories: [{ id: "S-001" }] });
  const path = `${root}/${storyPath("S-001")}`;
  assert.equal(
    decision(guard(root, editing(path, "| It works |", "| It mostly works |")).stdout)?.permissionDecision,
    "deny",
  );
  assert.equal(guard(root, editing(path, "Nothing yet.", "Built.")).stdout, "");
});

test("AC-4: through the installed entry, the guard asks before a command on the approval list and an edit to settings", (t) => {
  const root = installedRepo("node-agent", t);
  for (const call of [bash("rm -rf build"), bash("cd src && git clean -fd"), editing(`${root}/${SETTINGS}`)]) {
    const answer = decision(guard(root, call).stdout);
    assert.equal(answer?.permissionDecision, "ask", JSON.stringify(call));
    assert.match(answer?.permissionDecisionReason ?? "", /needs a person's approval first/);
  }
  const push = decision(guard(root, bash("git -C . push origin main")).stdout);
  assert.equal(push?.permissionDecision, "deny", "read as a push to the default branch");
});

test("AC-5: with no objection it prints nothing and exits 0, and it fails open on its own errors", (t) => {
  const root = installedRepo("node-agent", t);
  for (const call of [
    bash("npm test"),
    bash("git status"),
    editing(`${root}/src/greet.js`, "Hello", "Hi"),
    { tool_name: "Read", tool_input: { file_path: `${root}/${MANIFEST}` } },
    bash(`echo ${"$(".repeat(20)}x${")".repeat(20)}`),
  ])
    assert.deepEqual(guard(root, call), { status: 0, stdout: "", stderr: "" }, JSON.stringify(call));
  for (const input of ["not json", "", "[]", '{"tool_name": "Bash", "tool_input": "rm -rf /"}']) {
    const result = runCli(root, ["hook", "claude-code", "PreToolUse"], { input });
    assert.deepEqual([result.status, result.stdout, result.stderr], [0, "", ""], input);
  }
  const notInstalled = makeRepo("node-agent", t);
  const result = runCli(notInstalled, ["hook", "claude-code", "PreToolUse"], {
    input: JSON.stringify(bash("rm -rf x")),
  });
  assert.deepEqual([result.status, result.stdout, result.stderr], [0, "", ""]);
  // A config that cannot be read leaves the default policy in force.
  writeFiles(root, { [CONFIG]: "{ not json" });
  assert.equal(decision(guard(root, bash("rm -rf build")).stdout)?.permissionDecision, "ask");
});

test("AC-5: the guard leaves the project as it found it", (t) => {
  const root = installedRepo("node-agent", t);
  const before = snapshot(root);
  guard(root, bash("rm -rf build"));
  guard(root, editing(`${root}/${MANIFEST}`));
  assert.deepEqual(snapshot(root), before);
});

test("AC-6: with an unattended loop armed, what would be asked is denied, with the reason", async (t) => {
  const root = await loopProject(t);
  ok(arm(root, "S-001", "--mode", "unattended"));
  const answer = decision(guard(root, bash("rm -rf build")).stdout);
  assert.equal(answer?.permissionDecision, "deny");
  assert.match(answer?.permissionDecisionReason ?? "", /this run is unattended/);
  assert.match(
    answer?.permissionDecisionReason ?? "",
    /node \.doggo-stack\/bin\/doggo-stack\.mjs story block S-001 --reason/,
  );
  assert.equal(guard(root, bash("npm test")).stdout, "");
});

test("AC-6: with a loop armed in hitl mode, the guard still asks", async (t) => {
  const root = await loopProject(t);
  ok(arm(root, "S-001"));
  assert.equal(decision(guard(root, bash("rm -rf build")).stdout)?.permissionDecision, "ask");
});

test("AC-7: it returns in 200 ms or less on the fixtures", async (t) => {
  const root = await loopProject(t);
  writeStory(root, { id: "S-002" });
  const calls = [
    bash("cd src && npm install left-pad && git push origin feature"),
    editing(`${root}/${storyPath("S-002")}`, "Nothing yet.", "Built."),
  ];
  for (const call of calls) assertWithinHookBudget(() => assert.equal(guard(root, call).status, 0));
});

// ---------------------------------------------------------------- S-030: the stop gate

// Calls the stop gate as the entry init installed calls it.
function stopGate(root: string, input: object = {}) {
  const command = settings(root).hooks.Stop.find((item) => item.hooks[0]?.command.includes(".doggo-stack/bin"))
    ?.hooks[0]?.command;
  const result = spawnSync("sh", ["-c", command ?? "false"], {
    cwd: root,
    env: { ...process.env, CLAUDE_PROJECT_DIR: root },
    encoding: "utf8",
    input: JSON.stringify({ hook_event_name: "Stop", stop_hook_active: false, cwd: root, ...input }),
  });
  return { status: result.status, stdout: result.stdout, stderr: result.stderr };
}
// The reason the stop is held with, or null when the session may end (S-033: Claude Code's additionalContext).
const held = (stdout: string) => {
  if (stdout === "") return null;
  const output = JSON.parse(stdout).hookSpecificOutput as { hookEventName: string; additionalContext: string };
  assert.equal(output.hookEventName, "Stop");
  return { reason: output.additionalContext };
};
const quiet = { status: 0, stdout: "", stderr: "" };

test("S-030 AC-1: init registers a stop hook, and it is silent while no loop is armed", (t) => {
  const root = installedRepo("node-agent", t);
  const [entry] = settings(root).hooks.Stop;
  assert.match(entry?.hooks[0]?.command ?? "", /hook claude-code Stop$/);
  assert.equal(entry?.matcher, undefined);
  ok(runCli(root, ["story", "new", "Sign in with email"]));
  assert.deepEqual(stopGate(root), quiet);
});

test("S-030 AC-2: while a loop is armed and the agent has an action left, the stop is held, with the action and its command", async (t) => {
  const root = await loopProject(t);
  ok(arm(root, "S-001", "--mode", "unattended"));
  const result = stopGate(root, { last_assistant_message: "I have written the code." });
  assert.equal(result.status, 0, result.stderr);
  const hold = held(result.stdout);
  assert.ok(hold, "the stop is held");
  assert.match(hold?.reason ?? "", /^The armed loop has an action left: build S-001\. /);
  assert.match(hold?.reason ?? "", /Run: `node \.doggo-stack\/bin\/doggo-stack\.mjs gate`\./);
  assert.match(hold?.reason ?? "", /node \.doggo-stack\/bin\/doggo-stack\.mjs loop pause/);
  assert.ok(estimateTokens(hold?.reason ?? "") <= STOP_REASON_TOKENS);
});

test("S-030 AC-2: in human in the loop mode a stop that asks the person ends, and one that just stops is held", async (t) => {
  const root = await loopProject(t);
  ok(arm(root, "S-001"));
  assert.deepEqual(stopGate(root, { last_assistant_message: "The code is written. Shall I run the gate now?" }), quiet);
  assert.deepEqual(stopGate(root, {}), quiet, "with nothing said known, a person is there to say go on");
  const hold = held(stopGate(root, { last_assistant_message: "The code is written." }).stdout);
  assert.ok(hold, "the stop is held");
  assert.match(hold?.reason ?? "", /Ask the person before you go on/);
});

test("S-030 AC-3: stop, finished, wait and a person's action let the session end", () => {
  const action = (name: (typeof ACTIONS)[number]): Action => ({
    action: name,
    who: WHO[name],
    story: "S-001",
    reason: "Because.",
    do: "Do it.",
    command: null,
    waitingFor: null,
  });
  for (const name of ACTIONS) {
    const ends = ["stop", "finished", "wait"].includes(name) || WHO[name] === "person";
    for (const mode of ["hitl", "unattended"] as const)
      assert.equal(holdReason(action(name), mode, "Done for now.") === null, ends, `${name} in ${mode} mode`);
  }
  // A long reason is cut to its budget, and keeps its command.
  const long = { ...action("build"), do: "word ".repeat(200), command: "node .doggo-stack/bin/doggo-stack.mjs gate" };
  const reason = holdReason(long, "unattended", null) ?? "";
  assert.ok(estimateTokens(reason) <= STOP_REASON_TOKENS, `${estimateTokens(reason)} tokens`);
  assert.match(reason, /Run: `node \.doggo-stack\/bin\/doggo-stack\.mjs gate`\./);
  assert.ok(asksPerson("Go on to the review?\n"));
  assert.ok(asksPerson("**Shall I go on?**"));
  assert.ok(!asksPerson("Is it done? It is."));
});

test("S-030 AC-4: a run past a limit ends rather than goes on, as next says", async (t) => {
  const root = await loopProject(t, { loop: { maxMinutes: 30 } });
  ok(arm(root, "S-001", "--mode", "unattended"));
  assert.ok(held(stopGate(root).stdout));
  editLoop(root, (record) => {
    record.armedAt = minutesAgo(31);
  });
  assert.equal(nextJson(root).action, "stop");
  assert.deepEqual(stopGate(root), quiet);
});

test("S-035 AC-3: the stop gate answers as next does, and lets a run end whose hooks are not all in place", async (t) => {
  const root = await loopProject(t);
  ok(arm(root, "S-001", "--mode", "unattended"));
  assert.ok(held(stopGate(root).stdout));
  const text = read(root, SETTINGS);
  writeFiles(root, { [SETTINGS]: text.replace('      "Bash(gh pr merge *)",\n', "") });
  assert.equal(nextJson(root).action, "stop");
  assert.deepEqual(stopGate(root), quiet);
  writeFiles(root, { [SETTINGS]: text });
  assert.ok(held(stopGate(root).stdout));
});

test("S-030 AC-5: loop pause disarms it, and it fails open on its own errors", async (t) => {
  const root = await loopProject(t);
  ok(arm(root, "S-001", "--mode", "unattended"));
  for (const input of ["not json", "", "[]"]) {
    const result = runCli(root, ["hook", "claude-code", "Stop"], { input });
    assert.equal(result.status, 0);
    assert.ok(held(result.stdout), "input it cannot read does not change what the files say");
  }
  // A config that cannot be read, which the router cannot route past: the gate lets the session end.
  const gone = await loopProject(t);
  ok(arm(gone, "S-001", "--mode", "unattended"));
  writeFiles(gone, { [CONFIG]: "{ not json" });
  assert.deepEqual(stopGate(gone), quiet);
  ok(pause(root));
  assert.deepEqual(stopGate(root), quiet);
});

test("S-030 AC-6: it returns in 200 ms or less on the fixtures", async (t) => {
  const root = await loopProject(t);
  ok(arm(root, "S-001", "--mode", "unattended"));
  assertWithinHookBudget(() => assert.ok(held(stopGate(root).stdout)));
});

// ---------------------------------------------------------------- S-038: the guard in an unattended run

const RUNTIME_CALL = "node .doggo-stack/bin/doggo-stack.mjs";
const REFUSED = ".doggo-stack/local/refused.jsonl";
// A tool call as Claude Code passes it, with the session and its permission mode.
const inSession = (call: object, session = "session-1", mode: string | null = "acceptEdits") => ({
  ...call,
  session_id: session,
  ...(mode === null ? {} : { permission_mode: mode }),
});
const deniedWith = (root: string, call: object) => {
  const result = guard(root, call);
  const said = decision(result.stdout);
  assert.equal(said?.permissionDecision, "deny", result.stdout + result.stderr);
  return said?.permissionDecisionReason ?? "";
};
const silent = (root: string, call: object) => assert.equal(guard(root, call).stdout, "");
const unattendedArming = (id = "S-001") => bash(`${RUNTIME_CALL} story start ${id} --loop --mode unattended`);
const armUnattended = (root: string, id = "S-001") =>
  runCli(root, ["story", "start", id, "--loop", "--mode", "unattended"], { env: currentClaude() });

test("S-038 AC-1: in an unattended run the agent's loop pause is denied until next says stop or finished", async (t) => {
  const root = await loopProject(t, { loop: { maxMinutes: 30 } });
  ok(arm(root, "S-001", "--mode", "unattended"));
  const pausing = inSession(bash(`${RUNTIME_CALL} loop pause`));
  assert.match(
    deniedWith(root, pausing),
    /^In an unattended run the agent disarms the loop only when `node \.doggo-stack\/bin\/doggo-stack\.mjs next` says stop or finished, so that the limits the CLI counts are not reset\. It says \S+ now: do that\.$/,
  );
  editLoop(root, (record) => {
    record.armedAt = minutesAgo(31);
  });
  assert.equal(nextJson(root).action, "stop");
  silent(root, pausing);
  // With a person in the loop, the agent may pause at any time.
  const hitl = await loopProject(t);
  ok(arm(hitl));
  silent(hitl, pausing);
});

test("S-038 AC-2: a second arming from the session that armed an unattended run is denied, and one the CLI refused counts for nothing", async (t) => {
  const root = await loopProject(t, { stories: [{ id: "S-001" }, { id: "S-002" }] });
  commitAll(root);
  writeFiles(root, { "notes/draft.md": "draft\n" });
  silent(root, inSession(unattendedArming()));
  assert.equal(armUnattended(root).status, 1, "the CLI refuses an arming on a tree that is not clean");
  // It armed nothing, so the session may try again.
  silent(root, inSession(unattendedArming()));
  rmSync(join(root, "notes"), { recursive: true });
  ok(armUnattended(root));
  const again = inSession(bash(`${RUNTIME_CALL} story start S-002 --loop`));
  assert.match(
    deniedWith(root, again),
    /^This session armed an unattended run at \S+, and a session arms one, so that a run's limits cannot be reset from inside it\. End the session and report what the run did: a person arms the next run\.$/,
  );
  // Another session is not this one. The CLI refuses a second loop itself, so that arming leaves the note alone.
  silent(root, inSession(bash(`${RUNTIME_CALL} story start S-002 --loop`), "session-2"));
  assert.equal(JSON.parse(read(root, ".doggo-stack/local/armed-by.json")).session, "session-1");
  // Once the run ends and is disarmed, its record still tells the guard which session armed it.
  ok(pause(root));
  assert.match(deniedWith(root, again), /^This session armed an unattended run at /);
});

test("S-038 AC-3: every git push is denied in an unattended run, whatever the branch", async (t) => {
  const root = await loopProject(t);
  ok(arm(root, "S-001", "--mode", "unattended"));
  for (const command of ["git push", "git push origin feature", "git push -u origin HEAD:refs/heads/feature"])
    assert.match(
      deniedWith(root, inSession(bash(command), "session-2")),
      /^Nothing is pushed in an unattended run, to any branch/,
    );
  const hitl = await loopProject(t);
  ok(arm(hitl));
  silent(hitl, inSession(bash("git push origin feature"), "session-2"));
});

test("S-038 AC-4: an unattended loop is armed only in a permission mode in which the refusals were seen to hold", async (t) => {
  const root = await loopProject(t);
  // The modes are named as a person chooses them. S-039 saw no refusal in plan mode, and a mode it has not seen is
  // not on the list either.
  for (const mode of ["plan", "aNewMode"])
    assert.match(
      deniedWith(root, inSession(unattendedArming(), `in-${mode}`, mode)),
      new RegExp(
        `: acceptEdits, auto, bypassPermissions, manual, dontAsk\\. This session is in ${mode}\\. A person starts the session in one of those modes\\.$`,
      ),
    );
  assert.match(deniedWith(root, inSession(unattendedArming(), "no-mode", null)), /The agent did not say which mode/);
  // Claude Code gives the manual mode to its hooks as "default".
  for (const mode of ["acceptEdits", "auto", "bypassPermissions", "default", "dontAsk"])
    silent(root, inSession(unattendedArming(), `in-${mode}`, mode));
  silent(root, inSession(bash(`${RUNTIME_CALL} story start S-001 --loop`), "hitl-in-plan", "plan"));
});

test("S-038 AC-5: while a loop is armed, each denial goes into the run's record, and a write that fails changes nothing decided", async (t) => {
  const root = await loopProject(t);
  deniedWith(root, inSession(editing(join(root, MANIFEST))));
  assert.ok(!existsSync(join(root, REFUSED)), "with no loop armed, nothing is recorded");
  ok(arm(root, "S-001", "--mode", "unattended"));
  const push = deniedWith(root, inSession(bash("git push origin feature"), "session-2"));
  const manifest = deniedWith(root, inSession(editing(join(root, MANIFEST)), "session-2"));
  ok(pause(root));
  const record = JSON.parse(read(root, ".doggo-stack/local/run.json")) as { refused: Record<string, string>[] };
  assert.deepEqual(
    record.refused.map(({ command, reason }) => ({ command, reason })),
    [
      { command: "git push origin feature", reason: push },
      { command: `edit ${join(root, MANIFEST)}`, reason: manifest },
    ],
  );
  for (const refused of record.refused) assert.match(refused.at ?? "", /^\d{4}-\d\d-\d\dT[\d:.]+Z$/);

  // A record that cannot be written leaves the denial as it was.
  const broken = await loopProject(t);
  ok(arm(broken, "S-001", "--mode", "unattended"));
  mkdirSync(join(broken, REFUSED), { recursive: true });
  const result = guard(broken, inSession(bash("git push origin feature"), "session-2"));
  assert.equal(result.status, 0);
  assert.equal(decision(result.stdout)?.permissionDecision, "deny");
});

test("S-038 AC-6: it still returns in 200 ms or less on the fixtures, for a pause and an arming", async (t) => {
  const root = await loopProject(t);
  ok(arm(root, "S-001", "--mode", "unattended"));
  for (const call of [inSession(bash(`${RUNTIME_CALL} loop pause`)), inSession(unattendedArming("S-001"), "session-2")])
    assertWithinHookBudget(() => guard(root, call));
});
